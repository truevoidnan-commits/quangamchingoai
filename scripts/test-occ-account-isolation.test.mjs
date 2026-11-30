import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  claimSyncLibrary, fetchForSyncAccount, getSyncAccount, getSyncAccountVersion,
  hasSyncLibraryAccess, makeSyncScope, registerSyncClient, scopedSyncKey, SyncAccountChanged,
} from '../src/lib/sync/syncAccount.js';
import {
  commitCultivationOCC, performSync, reconcilePendingCultivationRequest, recoverLegacyCultivation, syncCultivation,
} from '../src/lib/sync/syncEngine.js';
import { getLegacyCultivationReview } from '../src/lib/sync/legacyCultivation.js';
import {
  CULTIVATION_CONFLICT_KEY, getCultivationConflictState, getPendingCultivationRequest,
  getSyncLedger, PENDING_CULTIVATION_REQUEST_KEY, savePendingCultivationRequest, saveSyncLedger,
} from '../src/lib/sync/syncLedger.js';
import { getCultivationKey, getCultivationState } from '../src/lib/cultivation.js';
import { getSyncStatus, runAutoSync, setSyncStatus } from '../src/lib/sync/autoSync.js';
import { setHostOverrideForTesting } from '../src/lib/sync/envProtection.js';

const endpoint = 'https://occ-account-test.invalid';
const pending = { expectedRev: 5, idempotencyKey: 'original-a', sentLocalSeq: 6,
  sentPendingSeconds: 15, payloadState: { totalExp: 100, _seq: 6 } };

function fixture(url = endpoint, firstUser = 'A') {
  let session;
  const observers = new Set();
  const rows = new Map();
  const journal = new Map();
  const calls = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (observer) => observers.add(observer),
    },
  };
  function signIn(userId, login = userId) {
    session = userId ? {
      user: { id: userId },
      access_token: 'header.' + Buffer.from(JSON.stringify({ sub: userId, session_id: login })).toString('base64url') + '.sig',
    } : null;
    for (const observer of observers) observer(userId ? 'SIGNED_IN' : 'SIGNED_OUT', session);
  }
  const server = {
    calls, rows, signIn, client,
    async read(userId) {
      const row = rows.get(userId);
      return row ? { data: structuredClone(row) } : { error: { code: 'PGRST116' } };
    },
    async rpc(userId, args) {
      calls.push({ userId, args });
      const key = JSON.stringify([userId, args.p_idempotency_key]);
      const row = rows.get(userId);
      if (journal.has(key)) return { data: { status: 'SUCCESS', rev: journal.get(key), idempotent_replay: true, current_cloud_rev: row.rev } };
      if (args.p_expected_rev !== (row?.rev || 0)) return { data: { status: 'CONFLICT', current_cloud: row } };
      const rev = args.p_expected_rev + 1;
      rows.set(userId, { rev, state: args.p_state });
      journal.set(key, rev);
      if (server.dropAck) throw new Error('lost ACK');
      return { data: { status: 'SUCCESS', rev } };
    },
  };
  signIn(firstUser);
  registerSyncClient(client, {
    endpoint: url,
    activate: true,
    initialSession: session,
    createTransport(account) {
      return {
        async rpc(_name, args) {
          await account.verify();
          account.assertCurrent();
          return server.rpc(account.userId, args);
        },
        from(table) {
          const result = table === 'cultivation' ? () => server.read(account.userId) : async () => ({ data: [] });
          const query = { select: () => query, eq: () => query, single: result, async maybeSingle() {
            const value = await result();
            return value.error?.code === 'PGRST116' ? { data: null } : value;
          }, then: (resolve) => result().then(resolve) };
          return query;
        },
      };
    },
  });
  return server;
}

beforeEach(() => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    get length() { return storage.size; },
    key: (i) => [...storage.keys()][i],
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, value: { onLine: true },
  });
  let claimOwner;
  globalThis.indexedDB = {
    open() {
      const opening = {};
      queueMicrotask(() => {
        opening.result = {
          close() {},
          transaction() {
            const tx = {
              abort() { tx.aborted = true; tx.onabort(); },
              objectStore() {
                return { put(value) { claimOwner = value; }, get() {
                  const turn = { result: claimOwner };
                  queueMicrotask(() => {
                    turn.onsuccess();
                    if (!tx.aborted) tx.oncomplete();
                  });
                  return turn;
                } };
              },
            };
            return tx;
          },
        };
        opening.onsuccess();
      });
      return opening;
    },
  };
  setHostOverrideForTesting('truevoidnan-commits.github.io');
});

test('B has the same expected revision; A journal and snapshot survive sign-out, reload, and return', async () => {
  const a = fixture();
  a.rows.set('A', { rev: 5, state: { totalExp: 40 } });
  assert.equal(await claimSyncLibrary(await getSyncAccount(a.client)), true);
  savePendingCultivationRequest(pending);
  localStorage.setItem(getCultivationKey(), JSON.stringify(pending.payloadState));
  a.signIn(null);
  const b = fixture(endpoint, 'B');
  b.rows.set('B', { rev: 5, state: { totalExp: 200 } });
  assert.equal(await claimSyncLibrary(await getSyncAccount(b.client)), false);
  assert.equal(getPendingCultivationRequest(), null);
  assert.equal(getCultivationState().totalExp, 0);
  assert.deepEqual(await reconcilePendingCultivationRequest(b.client, 'B'), { hasPending: false });
  assert.equal((await runAutoSync(b.client, { force: true })).reason, 'library_account_unavailable');
  assert.equal(b.calls.length, 0);
  assert.equal(b.rows.get('B').rev, 5);
  a.signIn('A', 'new-login');
  assert.deepEqual(getPendingCultivationRequest(), pending);
  assert.equal(getCultivationState().totalExp, 100);
  const result = await reconcilePendingCultivationRequest(a.client, 'A');
  assert.equal(result.rev, 6);
  assert.equal(a.calls[0].args.p_idempotency_key, pending.idempotencyKey);
  assert.equal(getPendingCultivationRequest(), null);
});

test('Late A acknowledgment cannot touch B pending, ledger, conflict or status', async () => {
  const server = fixture();
  server.rows.set('A', { rev: 5, state: { totalExp: 40 } });
  savePendingCultivationRequest(pending);
  const dispatched = Promise.withResolvers();
  const ack = Promise.withResolvers();
  const rpc = server.rpc;
  server.rpc = async (...args) => {
    const result = await rpc(...args);
    dispatched.resolve();
    await ack.promise;
    return result;
  };
  const attempt = reconcilePendingCultivationRequest(server.client, 'A');
  await dispatched.promise;
  server.signIn('B');
  const bJournal = { ...pending, idempotencyKey: 'only-b' };
  savePendingCultivationRequest(bJournal);
  saveSyncLedger({ cultivation: { lastSyncedRev: 50 } });
  localStorage.setItem(scopedSyncKey(CULTIVATION_CONFLICT_KEY), JSON.stringify({ onlyB: true }));
  setSyncStatus({ state: 'attention', message: 'B' });
  ack.resolve();
  await assert.rejects(attempt, SyncAccountChanged);
  assert.equal(getSyncLedger().cultivation.lastSyncedRev, 50);
  assert.deepEqual(getPendingCultivationRequest(), bJournal);
  assert.deepEqual(getCultivationConflictState(), { onlyB: true });
  assert.equal(getSyncStatus().message, 'B');
  server.signIn('A', 'return-a');
  assert.deepEqual(getPendingCultivationRequest(), pending);
  const recovered = await reconcilePendingCultivationRequest(server.client, 'A');
  assert.equal(recovered.rev, 6);
  assert.equal(server.rows.get('A').rev, 6);
  assert.deepEqual(server.calls.map((call) => call.args.p_idempotency_key), ['original-a', 'original-a']);
});

test('Legacy pending and snapshot remain byte-for-byte intact across account and project changes', async () => {
  localStorage.setItem(PENDING_CULTIVATION_REQUEST_KEY, '  ' + JSON.stringify(pending));
  const legacyState = '{ "totalExp": 700, "_seq": 19 }';
  localStorage.setItem('tcl_cultivation_state_v3', legacyState);
  const a = fixture();
  savePendingCultivationRequest(pending);
  const staging = fixture('https://occ-staging-test.invalid/', 'A');
  assert.notEqual(makeSyncScope(endpoint, 'A'), makeSyncScope('https://occ-staging-test.invalid/', 'A'));
  assert.equal(getPendingCultivationRequest(), null);
  assert.equal(getCultivationState().totalExp, 0);
  assert.deepEqual(await reconcilePendingCultivationRequest(staging.client, 'A'), { hasPending: false });
  assert.equal(staging.calls.length, 0);
  assert.equal(localStorage.getItem(PENDING_CULTIVATION_REQUEST_KEY), '  ' + JSON.stringify(pending));
  assert.equal(localStorage.getItem('tcl_cultivation_state_v3'), legacyState);
  a.signIn(null);
  a.signIn('A');
  assert.deepEqual(getPendingCultivationRequest(), pending);
});

test('Upgrade fails closed while offline and resolves confirmed legacy snapshot through OCC without reusing the unknown key', async () => {
  const server = fixture();
  assert.equal(await claimSyncLibrary(await getSyncAccount(server.client)), true);
  const state = { realm: 'truc_co', totalExp: 700, _seq: 19, inventoryThienDaoPhoi: 2 };
  const raw = '{ "realm":"truc_co","totalExp":700,"_seq":19,"inventoryThienDaoPhoi":2 }';
  localStorage.setItem('tcl_cultivation_state_v3', raw);
  localStorage.setItem('cultivation_pending_seconds', '38');
  const journal = JSON.stringify({ ...pending, payloadState: state, sentPendingSeconds: 38 });
  localStorage.setItem(PENDING_CULTIVATION_REQUEST_KEY, journal);
  assert.equal((await syncCultivation(server.client, 'A', { mode: 'local_master' })).reason, 'legacy_review_required');
  assert.equal((await runAutoSync(server.client, { force: true })).reason, 'legacy_review_required');
  const read = server.read;
  server.read = async () => ({ error: { message: 'offline' } });
  await assert.rejects(recoverLegacyCultivation(server.client, 'A', 'snapshot', () => assert.fail('must read cloud first')), /offline/);
  assert.equal(server.calls.length, 0);
  server.read = read;
  server.rows.set('A', { rev: 50, state: { realm: 'kim_dan', totalExp: 900 } });
  const cancelled = await recoverLegacyCultivation(server.client, 'A', 'snapshot', () => false);
  assert.equal(cancelled.cancelled, true);
  server.dropAck = true;
  const lost = await recoverLegacyCultivation(server.client, 'A', 'snapshot', ({ cloud, candidate }) => {
    assert.equal(cloud.rev, 50);
    assert.equal(candidate.seconds, 38);
    return true;
  });
  assert.equal(lost.reconciled, false);
  assert.equal(getLegacyCultivationReview().blocked, true);
  assert.equal(server.rows.get('A').rev, 51);
  const key = getPendingCultivationRequest().idempotencyKey;
  assert.notEqual(key, pending.idempotencyKey);
  const restored = await recoverLegacyCultivation(server.client, 'A', 'snapshot', () => assert.fail('already confirmed'));
  assert.equal(restored.rev, 51);
  assert.deepEqual(server.calls.map((call) => call.args.p_idempotency_key), [key, key]);
  assert.equal(getLegacyCultivationReview().blocked, false);
  assert.equal(localStorage.getItem('tcl_cultivation_state_v3'), raw);
  assert.equal(localStorage.getItem('cultivation_pending_seconds'), '38');
  assert.equal(localStorage.getItem(PENDING_CULTIVATION_REQUEST_KEY), journal);
  assert.equal(JSON.parse(localStorage.getItem(getCultivationKey())).totalExp, 700);
  localStorage.setItem('cultivation_pending_seconds', '39');
  assert.equal(getLegacyCultivationReview().blocked, true, 'old frontend writes prompt again');
});

test('Old lost ACK with identical cloud payload is adopted after review without resending', async () => {
  const server = fixture();
  await claimSyncLibrary(await getSyncAccount(server.client));
  const payloadState = { realm: 'kim_dan', totalExp: 2200, _seq: 20 };
  localStorage.setItem(PENDING_CULTIVATION_REQUEST_KEY, JSON.stringify({ ...pending, payloadState }));
  server.rows.set('A', { rev: 51, state: { __meta: { pendingSeconds: pending.sentPendingSeconds }, ...payloadState } });
  const result = await recoverLegacyCultivation(server.client, 'A', 'pending', () => true);
  assert.equal(result.updatedFromCloud, true);
  assert.equal(server.calls.length, 0);
  assert.equal(getSyncLedger().cultivation.lastSyncedRev, 51);
  assert.equal(getLegacyCultivationReview().blocked, false);
});

test('Storage write failure during link is retryable without stealing the owner', async () => {
  const server = fixture();
  const account = await getSyncAccount(server.client);
  const write = localStorage.setItem;
  localStorage.setItem = () => { throw new Error('storage denied'); };
  await assert.rejects(claimSyncLibrary(account), /storage denied/);
  assert.equal(hasSyncLibraryAccess(account), false);
  localStorage.setItem = write;
  assert.equal(await claimSyncLibrary(account), true);
});

test('Missing IndexedDB fails closed without a non-atomic localStorage fallback', async () => {
  const server = fixture();
  const account = await getSyncAccount(server.client);
  const available = globalThis.indexedDB;
  globalThis.indexedDB = undefined;
  await assert.rejects(claimSyncLibrary(account), /IndexedDB/);
  assert.equal(hasSyncLibraryAccess(account), false);
  globalThis.indexedDB = available;
  assert.equal(await claimSyncLibrary(account), true);
});

test('Transport pins Authorization and rejects a stale response and same-account relogin', async () => {
  const server = fixture();
  const a = await getSyncAccount(server.client);
  const version = getSyncAccountVersion();
  server.signIn('A');
  assert.equal(getSyncAccountVersion(), version, 'A duplicate SIGNED_IN does not remount StrictMode subtree');
  const dispatch = Promise.withResolvers();
  const response = Promise.withResolvers();
  const res = fetchForSyncAccount(a, (url, init) => {
    dispatch.resolve(init.headers.get('authorization'));
    return response.promise;
  }, endpoint, { headers: { authorization: 'wrong-token' } });
  assert.equal(await dispatch.promise, 'Bearer ' + (await a.verify()).access_token);
  const original = server.client.auth.getSession;
  const { data } = await original();
  server.client.auth.getSession = async () => ({ data: { session: { ...data.session,
    access_token: 'header.' + Buffer.from(JSON.stringify({ sub: 'B', session_id: 'A' })).toString('base64url') + '.sig',
  } } });
  await assert.rejects(fetchForSyncAccount(a, () => assert.fail('wrong subject dispatched'), endpoint), SyncAccountChanged);
  server.client.auth.getSession = original;
  server.signIn(null);
  server.signIn('A', 'different-session');
  response.resolve(new Response('old ACK'));
  await assert.rejects(res, SyncAccountChanged);
  await assert.rejects(fetchForSyncAccount(a, () => assert.fail('stale request dispatched'), endpoint), SyncAccountChanged);
});

test('A stale session lookup and stale Realtime trigger cannot adopt B', async () => {
  const server = fixture();
  assert.equal(await claimSyncLibrary(await getSyncAccount(server.client)), true);
  const original = server.client.auth.getSession;
  const checkpoint = Promise.withResolvers();
  const captured = await original();
  server.client.auth.getSession = () => checkpoint.promise;
  const run = runAutoSync(server.client, { force: true, src: 'realtime', expectedUserId: 'A' });
  server.signIn('B');
  checkpoint.resolve(captured);
  assert.equal((await run).skipped, true);
  server.client.auth.getSession = original;
  assert.equal((await getSyncAccount(server.client)).userId, 'B');
  assert.equal(hasSyncLibraryAccess(await getSyncAccount(server.client)), false);
  assert.equal(server.calls.length, 0);
});

test('Keep local returns a second CONFLICT without success flags or revision advance', async () => {
  const server = fixture();
  server.rows.set('A', { rev: 7, state: { totalExp: 400 } });
  saveSyncLedger({ cultivation: { lastSyncedRev: 5, lastSyncedLocalSeq: 5 } });
  localStorage.setItem(getCultivationKey(), JSON.stringify(pending.payloadState));
  const result = await syncCultivation(server.client, 'A', {
    onConflictCultivation: ({ cloud }) => {
      assert.equal(cloud.rev, 7);
      server.rows.set('A', { rev: 8, state: { totalExp: 500 } });
      return 'local';
    },
  });
  assert.equal(result.conflict, true);
  assert.equal(result.pushedToCloud, undefined);
  assert.equal(result.conflictResolved, undefined);
  assert.equal(getSyncLedger().cultivation.lastSyncedRev, 5);
  assert.equal(getCultivationConflictState().cloud.rev, 8);
  assert.equal(getCultivationState().totalExp, 100);
});

test('Manual sync reports the unresolved conflict in its result and leaves last success unchanged', async () => {
  const server = fixture();
  assert.equal(await claimSyncLibrary(await getSyncAccount(server.client)), true);
  server.rows.set('A', { rev: 7, state: { totalExp: 400 } });
  saveSyncLedger({ lastSyncedAt: 100, cultivation: { lastSyncedRev: 5, lastSyncedLocalSeq: 5 } });
  localStorage.setItem(getCultivationKey(), JSON.stringify(pending.payloadState));
  const result = await performSync(server.client, {
    onConflictCultivation: () => {
      server.rows.set('A', { rev: 8, state: { totalExp: 500 } });
      return 'local';
    },
  });
  assert.equal(result.success, false);
  assert.equal(result.cultivationPushedToCloud, false);
  assert.equal(result.cultivationConflict, true);
  assert.ok(result.errors.some((error) => error.includes('Xung đột tu vi chưa được giải quyết')));
  assert.equal(getSyncLedger().lastSyncedAt, 100);
  assert.equal(getSyncLedger().cultivation.lastSyncedRev, 5);
});

test('Failed cloud read leaves conflict intact; a lost ACK keeps the journal and replays once', async () => {
  const server = fixture();
  server.rows.set('A', { rev: 7, state: { totalExp: 400 } });
  saveSyncLedger({ cultivation: { lastSyncedRev: 5, lastSyncedLocalSeq: 5 } });
  localStorage.setItem(getCultivationKey(), JSON.stringify(pending.payloadState));
  const read = server.read;
  server.read = async () => ({ error: new Error('cloud unavailable') });
  await assert.rejects(syncCultivation(server.client, 'A', { mode: 'local_master' }), /cloud unavailable/);
  assert.equal(server.calls.length, 0);
  server.read = read;
  server.dropAck = true;
  await assert.rejects(syncCultivation(server.client, 'A', { onConflictCultivation: () => 'local' }), /lost ACK/);
  assert.equal(getSyncLedger().cultivation.lastSyncedRev, 5);
  assert.equal(getCultivationConflictState().cloud.rev, 7);
  const key = getPendingCultivationRequest().idempotencyKey;
  const replay = await reconcilePendingCultivationRequest(server.client, 'A');
  assert.equal(replay.rev, 8);
  assert.equal(server.rows.get('A').rev, 8);
  assert.deepEqual(server.calls.map((call) => call.args.p_idempotency_key), [key, key]);
});

test('Auth change while conflict dialog is open prevents sending the selected snapshot', async () => {
  const server = fixture();
  server.rows.set('A', { rev: 5, state: { totalExp: 100 } });
  server.rows.set('B', { rev: 5, state: { totalExp: 20 } });
  localStorage.setItem(getCultivationKey(), JSON.stringify(pending.payloadState));
  const result = syncCultivation(server.client, 'A', { onConflictCultivation: () => {
    server.signIn('B');
    return 'local';
  } });
  await assert.rejects(result, SyncAccountChanged);
  assert.equal(server.calls.length, 0);
  assert.equal(server.rows.get('B').rev, 5);
  assert.equal(getCultivationConflictState(), null);
  assert.equal((await commitCultivationOCC(server.client, 'A', { state: pending.payloadState })).code, 'UNAUTHORIZED');
});
