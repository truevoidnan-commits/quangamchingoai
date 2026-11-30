import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startUpgradePreview } from './occ-upgrade-preview.mjs';

const tls = process.env.OCC_TEST_TLS_CERT && {
  cert: await readFile(process.env.OCC_TEST_TLS_CERT), key: await readFile(process.env.OCC_TEST_TLS_KEY),
};
const fixture = await startUpgradePreview({ host: process.env.OCC_TEST_HOST || '127.0.0.1', tls });
const app = fixture.url + fixture.base;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: tls ? ['--ignore-certificate-errors'] : [] });
const legacyKeys = ['tcl_cultivation_state_v3', 'cultivation_pending_seconds', 'tcl_cultivation_pending_request',
  'tcl_library', 'tcl_progress_upgrade-novel-0', 'scroll_pos_upgrade-novel-0_upgrade-novel-0-7'];

async function context(options) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...options });
  await ctx.route('**/*', (route) => route.request().url().startsWith(fixture.url + '/') ? route.continue() : route.abort());
  await ctx.routeWebSocket('**/*', (socket) => socket.close());
  return ctx;
}

async function seed(ctx) {
  const page = await ctx.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(fixture.url + '/seed');
  await Promise.all([page.waitForURL('**/quangamchingoai/?build=old#/sync'), page.locator('#seed').click()]);
  await page.waitForFunction(() => window.__TCL_TEST_HARNESS__);
  return page;
}

const inspect = (page) => page.evaluate(async (keys) => {
  const values = keys.map((key) => localStorage.getItem(key));
  const { novels, chapters } = await new Promise((resolve, reject) => {
    const opening = indexedDB.open('thien-co-lau', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(['novels', 'chapters']);
      const novels = tx.objectStore('novels').count();
      const chapters = tx.objectStore('chapters').count();
      tx.oncomplete = () => { db.close(); resolve({ novels: novels.result, chapters: chapters.result }); };
    };
  });
  return { values, novels, chapters };
}, legacyKeys);

async function exerciseClaim(page, userId) {
  await page.waitForFunction(() => window.__TCL_TEST_HARNESS__?.account);
  return page.evaluate(async (id) => {
    const { account, supa } = window.__TCL_TEST_HARNESS__;
    await new Promise((resolve) => {
      const { data: { subscription } } = supa.supabase.auth.onAuthStateChange((event) => {
        if (event === 'INITIAL_SESSION') {
          subscription.unsubscribe();
          resolve();
        }
      });
    });
    return account.claimSyncLibrary(await account.getSyncAccount(supa.supabase, id));
  }, userId);
}

function installTabSession(page, id) {
  return page.addInitScript((userId) => {
    // Simulate two live tab-specific login sessions, with real shared IndexedDB
    // and localStorage for everything except the Supabase auth cache.
    const key = 'sb-' + location.hostname.split('.')[0] + '-auth-token';
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const token = btoa(JSON.stringify({ sub: userId, session_id: userId, exp: expires_at })).replace(/=+$/, '');
    let session = JSON.stringify({ user: { id: userId }, expires_at,
      access_token: 'eyJhbGciOiJIUzI1NiJ9.' + token + '.fixture', refresh_token: 'fixture-refresh' });
    const { getItem, setItem, removeItem } = Storage.prototype;
    Storage.prototype.getItem = function (name) { return name === key ? session : getItem.call(this, name); };
    Storage.prototype.setItem = function (name, value) { if (name === key) session = value; else setItem.call(this, name, value); };
    Storage.prototype.removeItem = function (name) { if (name === key) session = null; else removeItem.call(this, name); };
    setItem.call(localStorage, 'tcl_auto_sync', 'false');
  }, id);
}

try {
  const pc = await context({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const phone = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await seed(pc);
  const second = await seed(phone);
  const before = await inspect(page);
  const secondBefore = await inspect(second);
  assert.equal(before.novels, 36);
  assert.equal(before.chapters, 648);
  assert.equal(await page.evaluate(() => window.__TCL_TEST_HARNESS__.cult.getCultivationState().totalExp), 125000);
  const secure = await page.evaluate(() => ({ secure: isSecureContext, webLocks: Boolean(navigator.locks) }));
  assert.equal(secure.secure, Boolean(tls || new URL(fixture.url).hostname === '127.0.0.1'));
  console.log('Baseline origin/main', { ...secure, novels: before.novels, chapters: before.chapters, legacyExp: 125000 });
  await page.goto(app + '#/cultivation');
  await page.getByRole('heading', { name: 'Tu vi đang chờ đối chiếu' }).waitFor();
  assert.deepEqual(await inspect(page), before);
  await page.goto(app + '#/sync');
  await page.getByRole('heading', { name: 'Khôi phục tu vi' }).waitFor();
  await page.getByRole('link', { name: 'Tu vi chờ đối chiếu' }).waitFor();
  assert.ok(await page.getByText(/125000 EXP/).count());
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải bản sao tu vi cũ' }).click()]);
  assert.equal(backup.suggestedFilename(), 'thien-co-lau-tu-vi-cu.json');
  const archive = JSON.parse(await readFile(await backup.path(), 'utf8'));
  assert.deepEqual(legacyKeys.slice(0, 3).map((key) => archive[key]), before.values.slice(0, 3));
  const requestsBeforeLink = fixture.requests.length;
  await page.getByRole('button', { name: 'Liên kết thư viện', exact: true }).click();
  await page.getByRole('button', { name: 'Giữ bản Cloud' }).waitFor();
  assert.equal(fixture.requests.length, requestsBeforeLink, 'link does not read or write cloud');
  await page.reload();
  await page.getByRole('button', { name: 'Giữ bản Cloud' }).waitFor();
  fixture.controls.readFails = true;
  await page.getByRole('button', { name: 'Đối chiếu bản tu vi cũ' }).click();
  await page.getByText(/Mất kết nối giả lập/).waitFor();
  assert.deepEqual(fixture.writes, []);
  assert.deepEqual(await inspect(page), before);
  fixture.controls.readFails = false;
  await page.getByRole('button', { name: 'Đối chiếu bản tu vi cũ' }).click();
  await page.getByRole('heading', { name: 'Khôi phục tu vi' }).waitFor({ state: 'hidden' });
  assert.equal(fixture.getCloud().rev, 51);
  assert.equal(fixture.getCloud().state.totalExp, 125000);
  assert.deepEqual(fixture.getCloud().state.inventoryLamps, ['nguyen_thuy_thien_ma']);
  assert.deepEqual(fixture.getCloud().state.inventoryArtifacts, ['tao_hoa_ngoc_diep']);
  assert.equal(fixture.getCloud().state.inventoryThienDaoPhoi, 2);
  assert.equal(fixture.getCloud().state.__meta.pendingSeconds, 38);
  await page.getByRole('button', { name: 'Tải bản sao tu vi cũ' }).waitFor();
  assert.match(fixture.writes[0], /^legacy_[0-9a-f]{32}$/);
  await page.waitForFunction(() => window.__TCL_TEST_HARNESS__);
  const accountKey = await page.evaluate(async () => {
    const { supa, account, cult } = window.__TCL_TEST_HARNESS__;
    await supa.supabase.auth.getSession();
    return cult.getCultivationKey('state');
  });
  assert.notEqual(accountKey, legacyKeys[0]);
  assert.deepEqual(await inspect(page), before);
  assert.deepEqual(await inspect(second), secondBefore, 'other device still on the old build');
  fixture.controls.oldOnline = true;
  const oldWrite = await second.evaluate(async () => {
    const { engine, supa, cult } = window.__TCL_TEST_HARNESS__;
    const { data: { session } } = await supa.supabase.auth.getSession();
    return engine.commitCultivationOCC(supa.supabase, session.user.id, {
      expectedRev: 50, state: cult.getCultivationState(), idempotencyKey: 'stale-client-fixture',
    });
  });
  fixture.controls.oldOnline = false;
  assert.equal(oldWrite.status, 'CONFLICT');
  assert.equal(fixture.getCloud().rev, 51);
  await second.goto(app + '#/sync');
  await second.getByRole('button', { name: 'Liên kết thư viện', exact: true }).click();
  await second.getByRole('button', { name: 'Giữ bản Cloud' }).click();
  await second.getByRole('heading', { name: 'Khôi phục tu vi' }).waitFor({ state: 'hidden' });
  assert.equal(fixture.writes.length, 2, 'only the confirmed recovery and rejected legacy write reached the mock');
  assert.deepEqual(await inspect(second), secondBefore);
  await page.goto(app + '?build=old#/sync');
  await page.waitForFunction(() => window.__TCL_TEST_HARNESS__);
  assert.equal(await page.evaluate(() => window.__TCL_TEST_HARNESS__.cult.getCultivationState().totalExp), 125000);
  assert.ok(await page.evaluate((key) => localStorage.getItem(key), accountKey), 'rollback leaves scoped recovery intact');
  assert.deepEqual(await inspect(page), before);
  await page.goto(app + '#/sync');
  await page.waitForFunction(() => window.__TCL_TEST_HARNESS__?.account);
  await page.evaluate(async () => {
    const { supa } = window.__TCL_TEST_HARNESS__;
    await supa.supabase.auth.signOut();
  });
  const refreshCount = fixture.requests.filter((request) => request === 'refresh').length;
  await page.goto(fixture.url + '/seed?expire=1');
  await Promise.all([page.waitForURL('**/quangamchingoai/?build=old#/sync'), page.locator('#seed').click()]);
  await page.goto(app + '#/sync');
  await page.waitForFunction((key) => window.__TCL_TEST_HARNESS__?.cult.getCultivationKey('state') === key, accountKey);
  assert.ok(fixture.requests.filter((request) => request === 'refresh').length > refreshCount);
  assert.deepEqual(await inspect(page), before);
  console.log('Upgrade / recovery / staggered devices / offline rollback PASS');
  await pc.close();
  await phone.close();

  const concurrent = await context();
  const a = await concurrent.newPage();
  const b = await concurrent.newPage();
  await Promise.all([installTabSession(a, 'tab-A'), installTabSession(b, 'tab-B')]);
  await Promise.all([a.goto(app + '#/sync'), b.goto(app + '#/sync')]);
  const claims = await Promise.all([exerciseClaim(a, 'tab-A'), exerciseClaim(b, 'tab-B')]);
  assert.equal(claims.filter(Boolean).length, 1);
  const owner = await a.evaluate(() => JSON.parse(localStorage.getItem('tcl_sync_library_owner_v1'))[1]);
  assert.equal(owner, claims[0] ? 'tab-A' : 'tab-B');
  const winner = claims[0] ? a : b;
  const loser = claims[0] ? b : a;
  await loser.getByRole('heading', { name: 'Thư viện thuộc tài khoản khác' }).waitFor();
  await winner.reload();
  assert.equal(await exerciseClaim(winner, owner), true);
  console.log('Real IndexedDB concurrent claims and reload PASS');
  await concurrent.close();

  const queued = await context();
  const holder = await queued.newPage();
  const waiting = await queued.newPage();
  await Promise.all([installTabSession(holder, 'holder'), installTabSession(waiting, 'waiting')]);
  await Promise.all([holder.goto(app + '#/sync'), waiting.goto(app + '#/sync')]);
  await holder.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('tcl_sync_account', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('claims');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      window.keepClaimBusy = true;
      const db = opening.result;
      const tx = db.transaction('claims', 'readwrite');
      tx.oncomplete = () => db.close();
      const store = tx.objectStore('claims');
      const pump = () => {
        store.get('fixture').onsuccess = () => { if (window.keepClaimBusy) pump(); };
      };
      pump();
      resolve();
    };
  }));
  await waiting.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (this.name === 'tcl_sync_account') window.claimQueued = true;
      return transaction.apply(this, args);
    };
  });
  const obsoleteClaim = exerciseClaim(waiting, 'waiting').catch(() => false);
  await waiting.waitForFunction(() => window.claimQueued === true);
  await waiting.reload();
  assert.equal(await obsoleteClaim, false);
  await holder.evaluate(() => { window.keepClaimBusy = false; });
  assert.equal(await exerciseClaim(holder, 'holder'), true, 'reload during queued claim leaves a retryable owner record');
  console.log('Reload while a claim is waiting on IndexedDB PASS');
  await queued.close();
} finally {
  await browser.close();
  await new Promise((resolve) => fixture.server.close(resolve));
}
