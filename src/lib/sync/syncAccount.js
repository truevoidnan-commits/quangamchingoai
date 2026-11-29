const clients = new WeakMap();
const transports = new WeakMap();
const listeners = new Set();
const LIBRARY_OWNER_KEY = 'tcl_sync_library_owner_v1';
let activeScope = null;
let version = 0;

export class SyncAccountChanged extends Error {
  constructor() {
    super('Phiên đồng bộ đã thay đổi. Vui lòng thử lại với tài khoản đang đăng nhập.');
    this.name = 'SyncAccountChanged';
  }
}

export function makeSyncScope(endpoint, userId) {
  if (!userId) return null;
  const url = new URL(endpoint);
  return JSON.stringify([url.origin + url.pathname.replace(/\/+$/, ''), userId]);
}

export function getActiveSyncScope() {
  return activeScope;
}

export function scopedSyncKey(key, scope = activeScope) {
  return scope ? `${key}::occ::${encodeURIComponent(scope)}` : key;
}

export function subscribeSyncAccount(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSyncAccountVersion() {
  return version;
}

function tokenClaims(session) {
  try {
    const payload = session?.access_token?.split('.')[1];
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

function observe(record, session) {
  const scope = makeSyncScope(record.endpoint, session?.user?.id);
  const nextSessionId = tokenClaims(session)?.session_id ?? null;
  const changed = record.scope !== scope || record.sessionId !== nextSessionId;
  if (changed) {
    record.scope = scope;
    record.sessionId = nextSessionId;
    record.epoch++;
  }
  if (record.activate && (activeScope !== scope || changed)) {
    activeScope = scope;
    version++;
    for (const listener of listeners) listener();
  }
}

// Registration supplies the environment and the transport that pins requests
// to the verified session. Identity is never inferred from local game data.
export function registerSyncClient(client, { endpoint, createTransport, activate = false, initialSession } = {}) {
  const existing = clients.get(client);
  if (existing) return;
  const record = { endpoint, activate, createTransport, scope: null, sessionId: null, epoch: 0 };
  clients.set(client, record);
  if (initialSession) observe(record, initialSession);
  client.auth?.onAuthStateChange?.((_event, session) => {
    observe(record, session);
  });
}

export async function getSyncAccount(client, expectedUserId) {
  const existing = transports.get(client);
  if (existing) {
    await existing.verify();
    if (expectedUserId && expectedUserId !== existing.userId) throw new SyncAccountChanged();
    return existing;
  }
  const record = clients.get(client);
  if (!record || !client.auth?.getSession || !record.createTransport) return null;
  const observedEpoch = record.epoch;
  const observedVersion = version;
  const { data, error } = await client.auth.getSession();
  if (error || record.epoch !== observedEpoch || version !== observedVersion) return null;
  const session = data?.session;
  observe(record, session);
  const userId = session?.user?.id;
  if (!userId || (expectedUserId && userId !== expectedUserId)) return null;
  const { scope, epoch } = record;
  const uiVersion = version;
  const account = {
    userId,
    scope,
    isCurrent: () => record.epoch === epoch && (activeScope === scope && version === uiVersion),
    assertCurrent() {
      if (!account.isCurrent()) throw new SyncAccountChanged();
    },
    async verify() {
      account.assertCurrent();
      const { data: latest, error: sessionError } = await client.auth.getSession();
      account.assertCurrent();
      if (!sessionError) observe(record, latest?.session);
      account.assertCurrent();
      if (sessionError || latest?.session?.user?.id !== userId) throw new SyncAccountChanged();
      return latest.session;
    },
  };
  account.client = record.createTransport(account, session);
  transports.set(account.client, account);
  return account.isCurrent() ? account : null;
}

export function hasSyncLibraryAccess(account) {
  try {
    return Boolean(account?.isCurrent() && localStorage.getItem(LIBRARY_OWNER_KEY) === account.scope);
  } catch {
    return false;
  }
}

// The library, bookmarks and other existing IndexedDB data are a shared
// browser dataset. A second account must use a separate browser profile.
export async function claimSyncLibrary(account) {
  if (!globalThis.navigator?.locks) return false;
  return navigator.locks.request(LIBRARY_OWNER_KEY, async () => {
    await account.verify();
    account.assertCurrent();
    const owner = localStorage.getItem(LIBRARY_OWNER_KEY);
    if (owner && owner !== account.scope) return false;
    localStorage.setItem(LIBRARY_OWNER_KEY, account.scope);
    return hasSyncLibraryAccess(account);
  });
}

export function getSyncTransportAccount(client) {
  return transports.get(client);
}

export function getSyncLibraryState(scope = activeScope) {
  try {
    const owner = localStorage.getItem(LIBRARY_OWNER_KEY);
    return !owner ? 'unlinked' : scope === owner ? 'linked' : 'other_account';
  } catch {
    return 'unavailable';
  }
}

export async function fetchForSyncAccount(account, fetcher, input, init) {
  const session = await account.verify();
  account.assertCurrent();
  if (tokenClaims(session)?.sub !== account.userId) throw new SyncAccountChanged();
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set('Authorization', `Bearer ${session.access_token}`);
  const response = await fetcher(input, { ...init, headers });
  await account.verify();
  account.assertCurrent();
  return response;
}
