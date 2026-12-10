import { openDB } from 'idb';
import { logSyncEvent } from './syncLog.js';
/**
 * Quản lý sổ đồng bộ (Ledger), cờ bẩn (Dirty flags) và bia mộ (Tombstones) cho local-first sync
 */

export const LEDGER_KEY = 'tcl_sync_ledger';
export const DIRTY_KEY = 'tcl_sync_dirty';
export const TOMBSTONES_KEY = 'tcl_sync_tombstones';
export const DEVICE_ID_KEY = 'tcl_device_id';
export const CULTIVATION_CONFLICT_KEY = 'tcl_cultivation_conflict_state';
export const PENDING_CULTIVATION_REQUEST_KEY = 'tcl_cultivation_pending_request';

let _syncBypassDirty = false;

export function setSyncBypassDirty(bypass) {
  _syncBypassDirty = Boolean(bypass);
}

export function isSyncBypassDirty() {
  return _syncBypassDirty;
}

export function getDeviceId() {
  try {
    let deviceId = localStorage.getItem(DEVICE_ID_KEY);
    if (!deviceId) {
      deviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
      localStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
    return deviceId;
  } catch {
    return 'dev_unknown';
  }
}

const ledgerBaselines = new WeakMap();
const ledgerAccounts = new WeakMap();
const LEGACY_ARCHIVE_KEY = 'legacy:v1';
const nodeStorage = typeof process !== 'undefined' && Boolean(process.versions?.node);
let ledgerDatabase;

function getLedgerDatabase() {
  ledgerDatabase ??= openDB(LEDGER_KEY, 1, {
    upgrade(db) { db.createObjectStore('state'); },
    terminated() { ledgerDatabase = null; },
  }).catch(error => {
    ledgerDatabase = null;
    throw error;
  });
  return ledgerDatabase;
}

async function getExistingLedgerDatabase() {
  if (ledgerDatabase) return ledgerDatabase;
  let absent = false;
  const db = await openDB(LEDGER_KEY, 1, {
    upgrade(_db, _oldVersion, _newVersion, transaction) {
      absent = true;
      transaction.done.catch(() => {});
      transaction.abort();
    },
    terminated() { ledgerDatabase = null; },
  }).catch(error => {
    if (absent && error?.name === 'AbortError') return null;
    throw error;
  });
  if (db) {
    if (ledgerDatabase) db.close();
    else ledgerDatabase = Promise.resolve(db);
  }
  return ledgerDatabase ?? null;
}

function normalizeLedger(ledger) {
  ledger ??= {};
  ledger.novels ??= {};
  ledger.cultivation ??= { lastSyncedRev: 0, lastSyncedLocalSeq: 0, lastCloudUpdatedAt: 0 };
  if (typeof ledger.cultivation.lastSyncedLocalSeq !== 'number') {
    ledger.cultivation.lastSyncedLocalSeq = ledger.cultivation.lastSyncedRev || 0;
  }
  return ledger;
}

function readLegacyLedger() {
  const raw = localStorage.getItem(LEDGER_KEY);
  return normalizeLedger(raw ? JSON.parse(raw) : null);
}

function trackLedger(ledger, userId) {
  if (userId) ledgerAccounts.set(ledger, userId);
  ledgerBaselines.set(ledger, JSON.parse(JSON.stringify(ledger)));
  return ledger;
}

export function getSyncLedger() {
  if (!nodeStorage) throw new Error('Cần đọc ledger theo tài khoản qua IndexedDB.');
  try {
    return trackLedger(readLegacyLedger());
  } catch {
    return trackLedger(normalizeLedger(null));
  }
}

function accountLedgerKey(userId) {
  if (typeof userId !== 'string' || !userId) throw new Error('Thiếu tài khoản để đọc sổ đồng bộ.');
  return 'account:' + userId;
}

function projectLegacyLedger(raw, userId) {
  const projected = normalizeLedger(null);
  if (!raw) return projected;
  let legacy;
  try { legacy = JSON.parse(raw); } catch {
    projected.legacyOwnershipUnverified = true;
    return projected;
  }
  projected.legacyOwnershipUnverified = Boolean(legacy?.lastSyncedAt ||
    Object.keys(legacy?.novels ?? {}).length || legacy?.cultivation?.lastSyncedRev ||
    legacy?.cultivation?.lastSyncedPending || legacy?.cultivation?.conflictPending);
  projected.novels = Object.fromEntries(Object.entries(legacy?.novels ?? {}).flatMap(([id, entry]) => {
    const path = entry?.lastSyncedContentPath;
    const prefix = userId + '/' + id + '.';
    if (id.includes('/') || typeof path !== 'string' || !path.startsWith(prefix) ||
        !/^(?:[0-9a-f-]{36}\.[0-9a-f]{64}\.)?(?:json\.gz|zip)$/.test(path.slice(prefix.length))) {
      return [];
    }
    // The path identifies the owner of the content version, not of legacy metadata, progress or Tu Vi.
    const scoped = { lastSyncedContentPath: path };
    for (const field of ['lastPulledContentAt', 'lastPushedContentAt']) {
      if (Number.isFinite(entry[field])) scoped[field] = entry[field];
    }
    return [[id, scoped]];
  }));
  return projected;
}

export function needsLedgerAccountConfirmation(ledger) {
  return ledger?.legacyOwnershipUnverified === true && !ledger.lastSyncedAt;
}

export async function getLatestSyncLedger(userId) {
  if (nodeStorage) return getSyncLedger();
  const key = accountLedgerKey(userId);
  const db = await getExistingLedgerDatabase();
  if (db) {
    const tx = db.transaction('state');
    const [scoped, archive] = await Promise.all([tx.store.get(key), tx.store.get(LEGACY_ARCHIVE_KEY)]);
    await tx.done;
    if (scoped) return trackLedger(normalizeLedger(scoped), userId);
    if (archive) return trackLedger(projectLegacyLedger(archive.raw, userId), userId);
  }
  return trackLedger(projectLegacyLedger(localStorage.getItem(LEDGER_KEY), userId), userId);
}

const monotonicLedgerFields = new Set([
  'lastSyncedAt', 'lastPulledContentAt', 'lastPushedContentAt', 'lastSyncedMetaAt', 'lastSyncedProgressAt',
]);

function mergeLedgerFields(latest, baseline, draft, section) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [key, next] of Object.entries(draft ?? {})) {
    if (next === undefined || same(next, baseline?.[key])) continue;
    if (monotonicLedgerFields.has(key) && typeof next === 'number') {
      latest[key] = Math.max(latest[key] || 0, next);
    } else {
      // Two writers of the same version or OCC field must read again before committing.
      const current = latest[key];
      if (baseline && !same(current, baseline[key]) && !same(current, next)) {
        throw new Error('Sổ đồng bộ đã đổi trong lúc lưu (' + section + '). Hãy đồng bộ lại.');
      }
      Object.defineProperty(latest, key, { value: next, writable: true, enumerable: true, configurable: true });
    }
  }
}

function mergeLedger(latest, ledger) {
  const baseline = ledgerBaselines.get(ledger);
  const { novels, cultivation, ...rest } = ledger;
  const { novels: baseNovels, cultivation: baseCultivation, ...baseRest } = baseline ?? {};
  mergeLedgerFields(latest, baseline && baseRest, rest, 'trạng thái');
  mergeLedgerFields(latest.cultivation, baseCultivation, cultivation, 'Tu Vi');
  for (const [id, draft] of Object.entries(novels ?? {})) {
    const entry = Object.hasOwn(latest.novels, id) ? latest.novels[id] : {};
    mergeLedgerFields(entry, baseline && (Object.hasOwn(baseNovels ?? {}, id) ? baseNovels[id] : {}), draft, 'truyện');
    if (Object.keys(entry).length) {
      Object.defineProperty(latest.novels, id, { value: entry, writable: true, enumerable: true, configurable: true });
    }
  }
  return latest;
}

export async function saveSyncLedger(ledger, userId) {
  let latest;
  if (nodeStorage) {
    latest = mergeLedger(readLegacyLedger(), ledger);
    localStorage.setItem(LEDGER_KEY, JSON.stringify(latest));
  } else {
    const key = accountLedgerKey(userId);
    if (ledgerAccounts.get(ledger) !== userId) throw new Error('Sổ đồng bộ không thuộc tài khoản đang xử lý.');
    const db = await getLedgerDatabase();
    const tx = db.transaction('state', 'readwrite');
    const completion = tx.done;
    completion.catch(() => {});
    // The transaction is also the cross-tab serialization boundary.
    try {
      const [stored, archive] = await Promise.all([tx.store.get(key), tx.store.get(LEGACY_ARCHIVE_KEY)]);
      const legacy = archive ?? { raw: localStorage.getItem(LEDGER_KEY) };
      if (!archive) await tx.store.put(legacy, LEGACY_ARCHIVE_KEY);
      latest = mergeLedger(stored ? normalizeLedger(stored) : projectLegacyLedger(legacy.raw, userId), ledger);
      await tx.store.put(latest, key);
      await completion;
    } catch (error) {
      try { tx.abort(); } catch {}
      await completion.catch(() => {});
      throw error;
    }
  }
  Object.assign(ledger, latest);
  trackLedger(ledger, userId);
}

export async function getNovelLastSyncedProgressAt(novelId, userId) {
  if (!novelId) return 0;
  const ledger = await getLatestSyncLedger(userId);
  return ledger.novels?.[novelId]?.lastSyncedProgressAt || 0;
}

export async function setNovelLastSyncedProgressAt(novelId, timestamp, userId) {
  if (!novelId) return;
  const ledger = await getLatestSyncLedger(userId);
  if (!ledger.novels) ledger.novels = {};
  if (!ledger.novels[novelId]) ledger.novels[novelId] = {};
  ledger.novels[novelId].lastSyncedProgressAt = timestamp;
  await saveSyncLedger(ledger, userId);
}

/**
 * Lấy điểm mốc đồng bộ nội dung chuẩn cho một truyện:
 * Trả về giá trị lớn nhất giữa lastPulledContentAt và lastPushedContentAt.
 */
export function getContentSyncPoint(ledger, novelId) {
  if (!ledger || !novelId) return 0;
  const novelEntry = ledger.novels?.[novelId];
  if (!novelEntry) return 0;
  return Math.max(novelEntry.lastPulledContentAt || 0, novelEntry.lastPushedContentAt || 0);
}

/**
 * Ghi nhận nội dung đã được PULL thành công từ Cloud.
 * Cập nhật lastPulledContentAt và NÂNG CẢ lastPushedContentAt để không ngộ nhận cần push.
 * Tuyệt đối KHÔNG bao giờ reset trường còn lại về 0.
 */
export function recordContentPulled(ledger, novelId, cloudContentUpdatedAt) {
  if (!ledger || !novelId) return;
  if (!ledger.novels) ledger.novels = {};
  if (!ledger.novels[novelId]) ledger.novels[novelId] = {};
  const entry = ledger.novels[novelId];
  const ts = typeof cloudContentUpdatedAt === 'number' && cloudContentUpdatedAt > 0
    ? cloudContentUpdatedAt
    : Date.now();
  entry.lastPulledContentAt = Math.max(entry.lastPulledContentAt || 0, ts);
  entry.lastPushedContentAt = Math.max(entry.lastPushedContentAt || 0, ts);
}

/**
 * Ghi nhận nội dung đã được PUSH thành công lên Cloud.
 * Cập nhật lastPushedContentAt và NÂNG CẢ lastPulledContentAt.
 * Tuyệt đối KHÔNG bao giờ reset trường còn lại về 0.
 */
export function recordContentPushed(ledger, novelId, timestamp) {
  if (!ledger || !novelId) return;
  if (!ledger.novels) ledger.novels = {};
  if (!ledger.novels[novelId]) ledger.novels[novelId] = {};
  const entry = ledger.novels[novelId];
  const ts = typeof timestamp === 'number' && timestamp > 0
    ? timestamp
    : Date.now();
  entry.lastPushedContentAt = Math.max(entry.lastPushedContentAt || 0, ts);
  entry.lastPulledContentAt = Math.max(entry.lastPulledContentAt || 0, ts);
}

export function getDirtyNovels() {
  try {
    const raw = localStorage.getItem(DIRTY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const result = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number') {
        const item = { t: val, reason: 'unknown' };
        Object.defineProperty(item, 'valueOf', { value: () => item.t });
        result[key] = item;
      } else if (val && typeof val === 'object') {
        const item = { t: val.t || Date.now(), reason: val.reason || 'unknown' };
        Object.defineProperty(item, 'valueOf', { value: () => item.t });
        result[key] = item;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function getDirtyNovelDetails(novelId) {
  if (!novelId) return null;
  const dirty = getDirtyNovels();
  return dirty[novelId] || null;
}

export function markNovelDirty(novelId, timestamp = Date.now(), reason = 'unknown', { userEdit = false } = {}) {
  if ((_syncBypassDirty && !userEdit) || !novelId) return;
  try {
    const raw = localStorage.getItem(DIRTY_KEY);
    const dirtyMap = raw ? JSON.parse(raw) : {};
    const ts = typeof timestamp === 'number' && timestamp > 0 ? timestamp : Date.now();
    const finalReason = String(reason || 'unknown');
    dirtyMap[novelId] = {
      t: ts,
      reason: finalReason,
    };
    localStorage.setItem(DIRTY_KEY, JSON.stringify(dirtyMap));

    try {
      logSyncEvent({
        level: 'info',
        src: 'local',
        evt: 'dirty_marked',
        novelId,
        reason: finalReason,
      });
    } catch {}
  } catch (e) {}
}

export function clearNovelDirty(novelId) {
  try {
    const raw = localStorage.getItem(DIRTY_KEY);
    if (!raw) return;
    const dirtyMap = JSON.parse(raw);
    if (novelId) {
      delete dirtyMap[novelId];
    }
    localStorage.setItem(DIRTY_KEY, JSON.stringify(dirtyMap));
  } catch (e) {}
}

export function getTombstones() {
  try {
    const raw = localStorage.getItem(TOMBSTONES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function recordNovelTombstone(novelId, timestamp = Date.now()) {
  if (_syncBypassDirty || !novelId) return;
  try {
    const tombstones = getTombstones();
    tombstones[novelId] = timestamp;
    localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(tombstones));
    clearNovelDirty(novelId);
  } catch (e) {}
}

export function removeTombstone(novelId) {
  try {
    const tombstones = getTombstones();
    if (tombstones[novelId]) {
      delete tombstones[novelId];
      localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(tombstones));
    }
  } catch (e) {}
}

export const SYNC_LOCK_KEY = 'tcl_sync_lock_ts';

export function acquireSyncLock() {
  try {
    const lockRaw = localStorage.getItem(SYNC_LOCK_KEY);
    const lockTs = parseInt(lockRaw || '0', 10);
    const now = Date.now();
    if (lockTs > 0 && now - lockTs < 120000) {
      return false;
    }
    localStorage.setItem(SYNC_LOCK_KEY, String(now));
    return true;
  } catch {
    return true;
  }
}

export function refreshSyncLock() {
  const now = Date.now();
  try {
    localStorage.setItem(SYNC_LOCK_KEY, String(now));
  } catch {}
  try {
    const raw = localStorage.getItem('tcl_sync_status');
    if (raw) {
      const s = JSON.parse(raw);
      if (s.state === 'syncing') {
        s.heartbeatAt = now;
        localStorage.setItem('tcl_sync_status', JSON.stringify(s));
      }
    }
  } catch {}
}

export function releaseSyncLock() {
  try {
    localStorage.removeItem(SYNC_LOCK_KEY);
  } catch {}
}

export function getCultivationConflictState() {
  try {
    const raw = localStorage.getItem(CULTIVATION_CONFLICT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCultivationConflictState(data) {
  try {
    if (data) {
      localStorage.setItem(CULTIVATION_CONFLICT_KEY, JSON.stringify(data));
    } else {
      localStorage.removeItem(CULTIVATION_CONFLICT_KEY);
    }
  } catch (e) {
    console.warn('Lỗi lưu cultivation conflict state:', e);
  }
}

export function clearCultivationConflictState() {
  try {
    localStorage.removeItem(CULTIVATION_CONFLICT_KEY);
  } catch {}
}

export function getPendingCultivationRequest() {
  try {
    const raw = localStorage.getItem(PENDING_CULTIVATION_REQUEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function savePendingCultivationRequest(req) {
  try {
    if (req) {
      localStorage.setItem(PENDING_CULTIVATION_REQUEST_KEY, JSON.stringify(req));
    } else {
      localStorage.removeItem(PENDING_CULTIVATION_REQUEST_KEY);
    }
  } catch (e) {
    console.warn('Lỗi lưu pending cultivation request:', e);
  }
}

export function clearPendingCultivationRequest() {
  try {
    localStorage.removeItem(PENDING_CULTIVATION_REQUEST_KEY);
  } catch {}
}

function novelConflictWarningKey(userId, novelId) {
  return 'tcl_novel_conflict:' + JSON.stringify([userId, novelId]);
}

export function getNovelConflictWarning(userId, novelId) {
  try {
    return localStorage.getItem(novelConflictWarningKey(userId, novelId));
  } catch {
    return null;
  }
}

export async function rememberNovelConflict(userId, novelId) {
  const key = novelConflictWarningKey(userId, novelId);
  const value = crypto.randomUUID();
  if (!nodeStorage) await (await getLedgerDatabase()).put('state', value, key);
  localStorage.setItem(key, value);
}

export async function getLatestNovelConflictWarning(userId, novelId) {
  if (nodeStorage) return getNovelConflictWarning(userId, novelId);
  const db = await getExistingLedgerDatabase();
  return db?.get('state', novelConflictWarningKey(userId, novelId));
}

export async function clearNovelConflictWarning(userId, novelId, expected) {
  if (!expected) return;
  const key = novelConflictWarningKey(userId, novelId);
  if (!nodeStorage) {
    const db = await getLedgerDatabase();
    const tx = db.transaction('state', 'readwrite');
    if (await tx.store.get(key) === expected) await tx.store.delete(key);
    await tx.done;
  }
  if (getNovelConflictWarning(userId, novelId) === expected) localStorage.removeItem(key);
}
