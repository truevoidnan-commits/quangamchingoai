const clients = new WeakMap();
const transports = new WeakMap();
const listeners = new Set();
const LIBRARY_OWNER_KEY = 'tcl_sync_library_owner_v1';
const LIBRARY_OWNER_CHANGED = 'tcl_sync_library_owner_changed';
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

export function subscribeSyncLibrary(listener) {
  const onStorage = (event) => {
    if (event.key === LIBRARY_OWNER_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(LIBRARY_OWNER_CHANGED, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(LIBRARY_OWNER_CHANGED, listener);
  };
}

// The library, bookmarks and other existing IndexedDB data are a shared
// browser dataset. A second account must use a separate browser profile.
export async function claimSyncLibrary(account) {
  await account.verify();
  if (!globalThis.indexedDB) throw new Error('Trình duyệt chưa cho phép mở IndexedDB. Hãy bật bộ nhớ trang rồi thử lại.');
  // All tabs use the same authoritative read/write transaction, including
  // HTTP LAN. Publish the localStorage mirror only after the claim commits.
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('tcl_sync_account', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('claims');
    opening.onerror = () => reject(opening.error);
    let blocked = false;
    opening.onblocked = () => {
      blocked = true;
      reject(new Error('Bộ nhớ đang bận. Hãy đóng các tab khác rồi thử lại.'));
    };
    opening.onsuccess = () => {
      const db = opening.result;
      if (blocked) {
        db.close();
        return;
      }
      try {
        const tx = db.transaction('claims', 'readwrite');
        let claimed = false;
        let failure;
        const store = tx.objectStore('claims');
        const turn = store.get(LIBRARY_OWNER_KEY);
        turn.onsuccess = () => {
          try {
            account.assertCurrent();
            const owner = turn.result ?? localStorage.getItem(LIBRARY_OWNER_KEY);
            if (!owner || owner === account.scope) {
              store.put(account.scope, LIBRARY_OWNER_KEY);
              claimed = true;
            }
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
        tx.onabort = () => { db.close(); reject(failure || tx.error); };
        tx.oncomplete = () => {
          db.close();
          if (!claimed) return resolve(false);
          try {
            account.assertCurrent();
            localStorage.setItem(LIBRARY_OWNER_KEY, account.scope);
            if (typeof window !== 'undefined') window.dispatchEvent(new Event(LIBRARY_OWNER_CHANGED));
            resolve(hasSyncLibraryAccess(account));
          } catch (error) {
            reject(error);
          }
        };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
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
