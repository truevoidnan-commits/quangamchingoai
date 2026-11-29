import { makeSyncScope, registerSyncClient } from '../src/lib/sync/syncAccount.js';

export function registerTestAccount(client, userId, endpoint = 'https://occ-fixture.invalid') {
  registerSyncClient(client, {
    endpoint,
    activate: true,
    initialSession: userId ? { user: { id: userId } } : undefined,
    createTransport: () => new Proxy(client, {
      get(target, property) {
        const value = target[property];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }),
  });
  if (userId) seedLibraryOwner(userId, endpoint);
}

export function seedLibraryOwner(userId, endpoint = 'https://occ-fixture.invalid') {
  localStorage.setItem('tcl_sync_library_owner_v1', makeSyncScope(endpoint, userId));
}
