import { getSyncAccount, hasSyncLibraryAccess, getSyncTransportAccount, scopedSyncKey, SyncAccountChanged } from './syncAccount.js';
import { getLegacyCultivationReview, recordLegacyCultivationReview } from './legacyCultivation.js';
import {
  logSyncEvent,
  recordSyncSuccess,
  recordSyncFailure,
  classifyErrorCode,
} from './syncLog.js';
import { setSyncStatus } from './autoSync.js';
import { notifyOtherDevices } from './realtimeSignal.js';
import { supabase } from '../supabaseClient.js';
import { mergeChapterSets } from './chapterMerge.js';

import {
  getSyncLedger,
  saveSyncLedger,
  getDeviceId,
  getDirtyNovels,
  clearNovelDirty,
  getTombstones,
  removeTombstone,
  setSyncBypassDirty,
  acquireSyncLock,
  releaseSyncLock,
  refreshSyncLock,
  getContentSyncPoint,
  recordContentPulled,
  recordContentPushed,
  setCultivationConflictState,
  clearCultivationConflictState,
  getPendingCultivationRequest,
  savePendingCultivationRequest,
  clearPendingCultivationRequest,
} from './syncLedger.js';
import {
  getNovel,
  getChapters,
  saveNovel,
  saveChaptersBulk,
  deleteNovelDB,
} from '../db.js';
import {
  getLibrary,
  addToLibrary,
  updateLibraryItem,
  removeFromLibrary,
  getReadingProgress,
  saveReadingProgress,
  getReadingSettings,
  saveReadingSettings,
  getVaultPasswordInfo,
  setVaultPasswordRaw,
} from '../storage.js';
import {
  getActiveProfile,
  getCultivationKey,
  getCultivationState,
} from '../cultivation.js';
import { makeCoverThumb } from '../coverImage.js';

const MAX_FILE_SIZE = 45 * 1024 * 1024; // 45MB
const BUCKET_NAME = 'novels';

/**
 * Lấy số lượng chương đã đọc chính xác (hỗ trợ cả chaptersReadCount và dict readChapterIds)
 */
/**
 * Chuẩn hóa tiêu đề dùng chung:
 * toLowerCase, bỏ dấu tiếng Việt (normalize NFD và bỏ combining marks, đ -> d),
 * bỏ ký tự không phải chữ/số, gộp khoảng trắng.
 */
export function normalizeTitle(title = '') {
  if (!title || typeof title !== 'string') return '';
  return title
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function getReadChaptersCount(cultivationState) {
  if (!cultivationState) return 0;
  const countFromField = typeof cultivationState.chaptersReadCount === 'number' ? cultivationState.chaptersReadCount : 0;
  let countFromDict = 0;
  if (cultivationState.readChapterIds && typeof cultivationState.readChapterIds === 'object') {
    if (Array.isArray(cultivationState.readChapterIds)) {
      countFromDict = cultivationState.readChapterIds.length;
    } else {
      countFromDict = Object.keys(cultivationState.readChapterIds).length;
    }
  }
  return Math.max(countFromField, countFromDict);
}

/**
 * Nén danh sách chương thành blob
 */
export async function compressChapters(chaptersJsonString) {
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([chaptersJsonString]).stream().pipeThrough(new CompressionStream('gzip'));
    const compressedBlob = await new Response(stream).blob();
    return {
      blob: compressedBlob,
      ext: '.json.gz',
      contentType: 'application/gzip',
    };
  } else {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    zip.file('chapters.json', chaptersJsonString);
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    return {
      blob: zipBlob,
      ext: '.zip',
      contentType: 'application/zip',
    };
  }
}

/**
 * Giải nén danh sách chương từ blob
 */
export async function decompressChapters(blob, path = '') {
  if (path.endsWith('.json.gz') || path.endsWith('.gz') || (!path.endsWith('.zip') && typeof CompressionStream !== 'undefined')) {
    if (typeof DecompressionStream !== 'undefined') {
      const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
      const text = await new Response(stream).text();
      return JSON.parse(text);
    } else if (typeof process !== 'undefined' && process.versions?.node) {
      const zlib = await import(/* @vite-ignore */ 'zlib');
      const arrayBuffer = await blob.arrayBuffer();
      const decompressed = zlib.gunzipSync(Buffer.from(arrayBuffer));
      return JSON.parse(decompressed.toString('utf8'));
    }
  }

  // Fallback to JSZip
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(blob);
  const chapterFile = zip.file('chapters.json') || Object.values(zip.files)[0];
  if (!chapterFile) throw new Error('Không tìm thấy dữ liệu chương trong file nén');
  const text = await chapterFile.async('text');
  return JSON.parse(text);
}

/**
 * Sao lưu Tu Vi cục bộ trước khi ghi đè (giữ tối đa 3 bản)
 */
export function backupCultivationState(state) {
  try {
    const ts = Date.now();
    const backupPrefix = scopedSyncKey('tcl_cultivation_backup') + '_';
    const backupKey = backupPrefix + ts;
    localStorage.setItem(backupKey, JSON.stringify(state));

    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(backupPrefix)) {
        keys.push(k);
      }
    }
    keys.sort();
    while (keys.length > 3) {
      const oldest = keys.shift();
      localStorage.removeItem(oldest);
    }
  } catch (e) {
    console.warn('Lỗi khi sao lưu tu vi:', e);
  }
}

/**
 * Kiểm tra điều kiện lần đầu đồng bộ khi cả hai bên đều có dữ liệu
 */
export function checkFirstSyncCondition({ cloudNovels = [], cloudCultivation = null, localLibrary = [], localCultivation = null, ledger = {} }) {
  const isFirstSync = !ledger?.lastSyncedAt && Object.keys(ledger?.novels || {}).length === 0 && (!ledger?.cultivation?.lastSyncedRev);

  const localHasNovels = localLibrary.length > 0;
  const localHasCultivation = (localCultivation?.totalExp || 0) > 0 || (localCultivation?._rev || 0) > 0;
  const localHasData = localHasNovels || localHasCultivation;

  const cloudActiveNovels = cloudNovels.filter(n => !n.deleted_at);
  const cloudHasNovels = cloudActiveNovels.length > 0;
  const cloudHasCultivation = (cloudCultivation?.rev || 0) > 0 || (cloudCultivation?.state?.totalExp || 0) > 0;
  const cloudHasData = cloudHasNovels || cloudHasCultivation;

  const bothHaveData = isFirstSync && localHasData && cloudHasData;

  const localExp = localCultivation?.totalExp || 0;
  const cloudExp = cloudCultivation?.state?.totalExp || 0;
  const localReadCount = getReadChaptersCount(localCultivation);
  const cloudReadCount = getReadChaptersCount(cloudCultivation?.state);
  const isLocalAhead = localExp > cloudExp || localReadCount > cloudReadCount;

  // Tìm các cặp truyện nghi trùng (cùng tiêu đề nhưng khác ID)
  const duplicatePairs = [];
  const localTitlesMap = new Map();
  for (const item of localLibrary) {
    const normTitle = normalizeTitle(item.title);
    if (normTitle) localTitlesMap.set(normTitle, item);
  }

  for (const cn of cloudActiveNovels) {
    const normTitle = normalizeTitle(cn.title);
    const localMatch = localTitlesMap.get(normTitle);
    if (localMatch && localMatch.id !== cn.id) {
      duplicatePairs.push({
        title: cn.title || localMatch.title,
        localId: localMatch.id,
        cloudId: cn.id,
      });
    }
  }

  return {
    isFirstSync,
    bothHaveData,
    isLocalAhead,
    duplicatePairs,
    localSummary: {
      novelCount: localLibrary.length,
      realm: localCultivation?.realm || 'ngung_khi',
      totalExp: localExp,
      readChapterCount: localReadCount,
      updatedAt: localCultivation?._updatedAt || 0,
    },
    cloudSummary: {
      novelCount: cloudActiveNovels.length,
      realm: cloudCultivation?.state?.realm || 'ngung_khi',
      totalExp: cloudExp,
      readChapterCount: cloudReadCount,
      updatedAt: cloudCultivation?.updated_at || 0,
    },
  };
}

/**
 * Đồng bộ Mật khẩu Mật Thất (user_settings.data.vault)
 */
export async function syncVaultPassword(supabase, userId, options = {}) {
  const account = getSyncTransportAccount(supabase);
  const { data: userSettings, error: fetchErr } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .single();

  const localVault = getVaultPasswordInfo();
  const cloudVault = userSettings?.data?.vault || null;

  if (options.mode === 'cloud_master') {
    if (cloudVault && cloudVault.hash) {
      setVaultPasswordRaw(cloudVault);
    }
    return;
  }

  if (options.mode === 'local_master') {
    if (localVault.hash) {
      const updatedData = { ...(userSettings?.data || {}), vault: localVault };
      const { error: upsertErr } = await supabase.from('user_settings').upsert({
        user_id: userId,
        data: updatedData,
        updated_at: Date.now(),
      }, { onConflict: 'user_id' });
      if (upsertErr) throw new Error(`Lỗi lưu mật khẩu Mật Thất: ${upsertErr.message}`);
      return { pushed: true };
    }
    return { pushed: false };
  }

  // Quy tắc chuẩn:
  // 1. Bên có updatedAt lớn hơn thắng
  // 2. Nếu một bên chưa có mật khẩu thì nhận của bên kia
  // 3. TUYỆT ĐỐI không ghi đè mật khẩu cục bộ bằng giá trị rỗng
  if (!cloudVault?.hash && localVault.hash) {
    // Đẩy lên cloud
    const updatedData = { ...(userSettings?.data || {}), vault: localVault };
    const { error: upsertErr } = await supabase.from('user_settings').upsert({
      user_id: userId,
      data: updatedData,
      updated_at: Date.now(),
    }, { onConflict: 'user_id' });
    if (upsertErr) throw new Error(`Lỗi lưu mật khẩu Mật Thất: ${upsertErr.message}`);
    return { pushed: true };
  } else if (cloudVault?.hash && !localVault.hash) {
    // Kéo từ cloud về
    setVaultPasswordRaw(cloudVault);
    return { pushed: false };
  } else if (cloudVault?.hash && localVault.hash) {
    if ((cloudVault.updatedAt || 0) > (localVault.updatedAt || 0)) {
      setVaultPasswordRaw(cloudVault);
      return { pushed: false };
    } else if ((localVault.updatedAt || 0) > (cloudVault.updatedAt || 0)) {
      const updatedData = { ...(userSettings?.data || {}), vault: localVault };
      const { error: upsertErr } = await supabase.from('user_settings').upsert({
        user_id: userId,
        data: updatedData,
        updated_at: Date.now(),
      }, { onConflict: 'user_id' });
      if (upsertErr) throw new Error(`Lỗi lưu mật khẩu Mật Thất: ${upsertErr.message}`);
      return { pushed: true };
    }
  }
  return { pushed: false };
}

/**
 * Đồng bộ Cài đặt đọc (user_settings.data.reading_settings)
 */
export async function syncReadingSettings(supabase, userId, options = {}) {
  const account = getSyncTransportAccount(supabase);
  const { data: userSettings, error: fetchErr } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .single();

  const localSettings = getReadingSettings();
  const cloudSettings = userSettings?.data?.reading_settings || null;
  const cloudUpdatedAt = cloudSettings?.updatedAt || userSettings?.updated_at || 0;
  const localUpdatedAt = localSettings?.updatedAt || 0;

  if (options.mode === 'cloud_master') {
    if (cloudSettings) saveReadingSettings(cloudSettings);
    return;
  }

  if (options.mode === 'local_master') {
    const updatedData = { ...(userSettings?.data || {}), reading_settings: localSettings };
    const { error: upsertErr } = await supabase.from('user_settings').upsert({
      user_id: userId,
      data: updatedData,
      updated_at: Date.now(),
    }, { onConflict: 'user_id' });
    if (upsertErr) throw new Error(`Lỗi lưu cài đặt đọc: ${upsertErr.message}`);
    return { pushed: true };
  }

  if (cloudSettings && cloudUpdatedAt > localUpdatedAt) {
    account?.assertCurrent();
    saveReadingSettings(cloudSettings);
    return { pushed: false };
  } else if (localUpdatedAt > cloudUpdatedAt || (!cloudSettings && localSettings)) {
    const updatedData = { ...(userSettings?.data || {}), reading_settings: localSettings };
    const { error: upsertErr } = await supabase.from('user_settings').upsert({
      user_id: userId,
      data: updatedData,
      updated_at: Date.now(),
    }, { onConflict: 'user_id' });
    if (upsertErr) throw new Error(`Lỗi lưu cài đặt đọc: ${upsertErr.message}`);
    return { pushed: true };
  }
  return { pushed: false };
}

/**
 * Đồng bộ Tiến độ đọc (progress table)
 */
/**
 * Ghi tiến độ nhận từ Cloud vào cả tcl_progress_<id> và scroll_pos_<novelId>_<chapterId>
 */
export function applyCloudReadingProgress(novelId, cloudData, cloudUpdatedAt) {
  if (!novelId || !cloudData) return;
  const updatedAt = cloudUpdatedAt || cloudData.updatedAt || Date.now();
  saveReadingProgress(novelId, { ...cloudData, updatedAt });
  if (cloudData.chapterId) {
    const posData = {
      percent: typeof cloudData.percent === 'number' ? cloudData.percent : 0,
      paraIndex: typeof cloudData.paraIndex === 'number' ? cloudData.paraIndex : undefined,
      charOffset: cloudData.charOffset,
      textOffsetY: cloudData.textOffsetY,
      offsetY: cloudData.offsetY,
      isAtTop: cloudData.isAtTop,
      isNearBottom: cloudData.isNearBottom,
      scrollY: typeof cloudData.scrollTop === 'number' ? cloudData.scrollTop : 0,
      time: updatedAt,
      fromCloud: true,
    };
    try {
      localStorage.setItem(`scroll_pos_${novelId}_${cloudData.chapterId}`, JSON.stringify(posData));
    } catch {}
  }
}

/**
 * Lấy nhanh 1 dòng progress cho 1 truyện từ Cloud (chờ tối đa 2.5s)
 */
export async function pullNovelProgressNow(novelId, customSupabase = null) {
  if (!novelId) return { updated: false, reason: 'missing_novel_id' };
  const account = await getSyncAccount(customSupabase || supabase);
  if (!hasSyncLibraryAccess(account)) return { updated: false, reason: 'library_account_unavailable' };
  if (getActiveProfile() !== 'real') return { updated: false, reason: 'sandbox_profile' };

  const { client, userId } = account;
  let timeoutHandle;
  try {
    const fetchPromise = client
      .from('progress')
      .select('data, updated_at')
      .eq('user_id', userId)
      .eq('novel_id', novelId)
      .single();

    const timeoutPromise = new Promise((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error('Timeout 2.5s')), 2500);
    });

    const res = await Promise.race([fetchPromise, timeoutPromise]);
    account.assertCurrent();
    const { data: cloudRow, error: fetchErr } = res || {};
    const localProg = getReadingProgress(novelId);
    const localUpdatedAt = localProg?.updatedAt || 0;

    if (fetchErr || !cloudRow) {
      return { updated: false, data: localProg };
    }

    const cloudUpdatedAt = cloudRow.updated_at || 0;
    if (cloudRow.data && (cloudUpdatedAt > localUpdatedAt || !localProg?.chapterId)) {
      applyCloudReadingProgress(novelId, cloudRow.data, cloudUpdatedAt);
      return { updated: true, data: cloudRow.data, cloudUpdatedAt };
    }

    return { updated: false, data: localProg };
  } catch (err) {
    return { updated: false, data: getReadingProgress(novelId), error: err.message };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function pushReadingProgressIfNewer(client, userId, novelId, progress) {
  const row = { user_id: userId, novel_id: novelId, data: progress, updated_at: progress.updatedAt };
  const { data, error } = await client.from('progress')
    .update({ data: row.data, updated_at: row.updated_at })
    .eq('user_id', userId)
    .eq('novel_id', novelId)
    .lt('updated_at', row.updated_at)
    .select('novel_id');
  if (error) throw error;
  if (data?.length) return true;

  const { error: insertError } = await client.from('progress').insert(row);
  if (!insertError) return true;
  if (String(insertError.code) === '23505' || /23505|duplicate key|unique constraint/i.test(insertError.message)) return false;
  throw insertError;
}

export async function syncReadingProgress(supabase, userId, activeNovelIds = [], options = {}) {
  const account = getSyncTransportAccount(supabase);
  const { data: cloudProgressList, error: fetchErr } = await supabase
    .from('progress')
    .select('*')
    .eq('user_id', userId);

  if (fetchErr) throw new Error(`Lỗi tải tiến độ đọc: ${fetchErr.message}`);

  const cloudMap = new Map((cloudProgressList || []).map(p => [p.novel_id, p]));
  let progressPushed = 0;
  let progressPulled = 0;

  for (const novelId of activeNovelIds) {
    let localProg = getReadingProgress(novelId);

    // 1. Phục hồi updatedAt cho tiến độ cũ nếu chưa có
    if (localProg && localProg.chapterId && !localProg.updatedAt) {
      let fallbackTime = 0;
      try {
        const rawScroll = localStorage.getItem(`scroll_pos_${novelId}_${localProg.chapterId}`);
        if (rawScroll) {
          const parsedScroll = JSON.parse(rawScroll);
          if (typeof parsedScroll.time === 'number' && parsedScroll.time > 0) {
            fallbackTime = parsedScroll.time;
          }
        }
      } catch {}
      localProg.updatedAt = fallbackTime || Date.now();
      account?.assertCurrent();
      saveReadingProgress(novelId, localProg);
    }

    const cloudItem = cloudMap.get(novelId);
    const localUpdatedAt = localProg?.updatedAt || 0;
    const cloudUpdatedAt = cloudItem?.updated_at || 0;

    // 4. Chế độ cloud_master: chỉ ghi đè tiến độ local khi cloud có dòng cho truyện đó; nếu cloud không có dòng thì GIỮ tiến độ local
    if (options.mode === 'cloud_master') {
      if (cloudItem && cloudItem.data && cloudItem.data.chapterId) {
        account?.assertCurrent();
        applyCloudReadingProgress(novelId, cloudItem.data, cloudUpdatedAt);
        progressPulled++;
      }
      continue;
    }

    if (options.mode === 'local_master') {
      if (localProg && localProg.chapterId) {
        const { error: upsertErr } = await supabase.from('progress').upsert({
          user_id: userId,
          novel_id: novelId,
          data: localProg,
          updated_at: localUpdatedAt || Date.now(),
        }, { onConflict: 'user_id,novel_id' });
        if (upsertErr) throw new Error(`Lỗi lưu tiến độ truyện "${novelId}": ${upsertErr.message}`);
        progressPushed++;
      }
      continue;
    }

    // 2. Chế độ thường:
    // Nếu cloud chưa có dòng progress cho truyện đó mà local có chapterId thì luôn đẩy lên, không phụ thuộc vào so sánh thời gian.
    if (cloudItem && cloudUpdatedAt > localUpdatedAt) {
      if (cloudItem.data) {
        account?.assertCurrent();
        applyCloudReadingProgress(novelId, cloudItem.data, cloudUpdatedAt);
        progressPulled++;
      }
    } else if (localProg?.chapterId && (!cloudItem || localUpdatedAt > cloudUpdatedAt)) {
      try {
        if (await pushReadingProgressIfNewer(supabase, userId, novelId, localProg)) progressPushed++;
      } catch (error) {
        throw new Error(`Lỗi lưu tiến độ truyện "${novelId}": ${error.message}`);
      }
    }
  }

  return { progressPushed, progressPulled };
}

/**
 * Gọi RPC sync_cultivation_occ nguyên tử trên Supabase (Optimistic Concurrency Control)
 */
export async function commitCultivationOCC(supabase, userId, {
  expectedRev = 0,
  state,
  pendingSeconds = 0,
  deviceId,
  idempotencyKey,
  requestFingerprint = null,
} = {}) {
  if (!supabase) return { status: 'ERROR', code: 'NO_CLIENT', message: 'Thiếu Supabase client' };

  const key = idempotencyKey || ('req_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9));
  const payloadState = { ...state, __meta: { pendingSeconds: pendingSeconds || 0 } };
  const now = Date.now();

  try {
    const account = await getSyncAccount(supabase, userId);
    if (!account) return { status: 'ERROR', code: 'UNAUTHORIZED', message: 'Tài khoản không khớp với phiên đồng bộ.' };
    account.assertCurrent();
    const { data, error } = await account.client.rpc('sync_cultivation_occ', {
      p_expected_rev: typeof expectedRev === 'number' ? expectedRev : 0,
      p_state: payloadState,
      p_updated_at: now,
      p_device_id: deviceId || getDeviceId(),
      p_idempotency_key: key,
      p_request_fingerprint: requestFingerprint,
    });

    await account.verify();
    account.assertCurrent();
    if (error) {
      return {
        status: 'ERROR',
        code: error.code || 'RPC_ERROR',
        message: error.message || 'Lỗi khi gọi RPC sync_cultivation_occ',
        details: error,
      };
    }

    if (!data) return { status: 'ERROR', code: 'EMPTY_RESPONSE', message: 'RPC không trả về dữ liệu' };
    if (data.status === 'SUCCESS' && (!Number.isSafeInteger(data.rev || data.committed_rev) || (data.rev || data.committed_rev) <= 0)) {
      return { status: 'ERROR', code: 'INVALID_ACK', message: 'RPC chưa xác nhận revision đã ghi.' };
    }
    return data;
  } catch (err) {
    if (err instanceof SyncAccountChanged) throw err;
    return {
      status: 'ERROR',
      code: 'NETWORK_OR_EXCEPTION',
      message: err.message,
    };
  }
}

/**
 * Hòa giải pending cultivation request trước khi pull hoặc push
 * Đảm bảo: nếu có request đang dở dang (do rớt mạng hoặc crash trang),
 * client phải xác định chính xác trạng thái trên Cloud trước khi fast-forward hay ghi đè.
 */
export async function reconcilePendingCultivationRequest(supabase, userId) {
  if (!supabase || !userId) return { hasPending: false };
  const account = await getSyncAccount(supabase, userId);
  if (!account) throw new SyncAccountChanged();
  account.assertCurrent();
  supabase = account.client;
  const pendingReq = getPendingCultivationRequest();
  if (!pendingReq) return { hasPending: false };

  try {
    const occRes = await commitCultivationOCC(supabase, userId, {
      expectedRev: pendingReq.expectedRev,
      state: pendingReq.payloadState,
      pendingSeconds: pendingReq.sentPendingSeconds,
      deviceId: getDeviceId(),
      idempotencyKey: pendingReq.idempotencyKey,
    });

    account.assertCurrent();
    if (getPendingCultivationRequest()?.idempotencyKey !== pendingReq.idempotencyKey) {
      return { hasPending: true, reconciled: false };
    }
    const ledger = getSyncLedger();

    if (occRes.status === 'SUCCESS') {
      const committedRev = occRes.rev || occRes.committed_rev;
      const now = Date.now();
      if (pendingReq.legacySignature) {
        backupCultivationState(getCultivationState());
        localStorage.setItem(getCultivationKey('state', 'real'), JSON.stringify(pendingReq.payloadState));
        localStorage.setItem(getCultivationKey('pending_seconds', 'real'), String(pendingReq.sentPendingSeconds));
      }
      ledger.cultivation = {
        ...ledger.cultivation,
        lastSyncedRev: committedRev,
        lastSyncedLocalSeq: pendingReq.sentLocalSeq,
        lastSyncedPending: pendingReq.sentPendingSeconds,
        lastCloudUpdatedAt: now,
        conflictPending: false,
      };
      if (!saveSyncLedger(ledger)) throw new Error('Chưa thể lưu xác nhận OCC trên máy.');
      if (pendingReq.legacySignature) recordLegacyCultivationReview(account, pendingReq.legacySignature);
      clearPendingCultivationRequest();
      clearCultivationConflictState();

      // Kiểm tra: nếu Cloud đã có revision mới hơn từ thiết bị khác
      if (occRes.current_cloud_rev && occRes.current_cloud_rev > committedRev) {
        const currentLocal = getCultivationState();
        const currentSeq = typeof currentLocal?._seq === 'number' ? currentLocal._seq : (currentLocal?._rev || 0);
        const currentPending = parseInt(localStorage.getItem(getCultivationKey('pending_seconds', 'real')) || '0', 10) || 0;
        const hasLocalMutations = currentSeq > pendingReq.sentLocalSeq || currentPending !== pendingReq.sentPendingSeconds;

        if (hasLocalMutations) {
          if (!ledger.cultivation) ledger.cultivation = {};
          ledger.cultivation.conflictPending = true;
          saveSyncLedger(ledger);
          backupCultivationState(currentLocal);
          setCultivationConflictState({
            local: currentLocal,
            cloud: { rev: occRes.current_cloud_rev },
            detectedAt: Date.now(),
            reason: 'CONCURRENT_CLOUD_ADVANCE_AFTER_IDEMPOTENT_REPLAY',
          });
          return { hasPending: true, reconciled: true, committed: true, conflict: true, currentCloudRev: occRes.current_cloud_rev };
        }
      }

      return { hasPending: true, reconciled: true, committed: true, rev: committedRev, currentCloudRev: occRes.current_cloud_rev };
    } else if (occRes.status === 'CONFLICT') {
      clearPendingCultivationRequest();
      const currentLocal = getCultivationState();
      backupCultivationState(currentLocal);
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      saveSyncLedger(ledger);
      setCultivationConflictState({
        local: currentLocal,
        cloud: occRes.current_cloud,
        detectedAt: Date.now(),
      });
      return { hasPending: true, reconciled: true, committed: false, conflict: true, currentCloud: occRes.current_cloud };
    } else if (occRes.status === 'MAINTENANCE') {
      return { hasPending: true, reconciled: false, maintenance: true };
    } else {
      // Lỗi mạng hoặc server không xác định được kết quả -> GIỮ NGUYÊN pending request
      return { hasPending: true, reconciled: false, networkError: true, error: occRes.message || occRes.error };
    }
  } catch (err) {
    account.assertCurrent();
    return { hasPending: true, reconciled: false, networkError: true, error: err.message };
  }
}

function sameSnapshot(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object'
    || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.hasOwn(right, key) && sameSnapshot(left[key], right[key]));
}

export async function recoverLegacyCultivation(supabase, userId, source, confirm) {
  const account = await getSyncAccount(supabase, userId);
  if (!hasSyncLibraryAccess(account) || getActiveProfile() !== 'real') return { skipped: true };
  if (!acquireSyncLock(account.scope)) return { locked: true };
  try {
    if (getPendingCultivationRequest()) {
      return await reconcilePendingCultivationRequest(account.client, userId);
    }
    const review = getLegacyCultivationReview(account.scope);
    if (!review.blocked || review.storageError) return { skipped: true };
    const candidate = review.candidates[source];
    if (source !== 'cloud' && !candidate) return { skipped: true };
    const readCloud = () => account.client.from('cultivation').select('*').eq('user_id', userId).maybeSingle();
    const { data: cloud, error } = await readCloud();
    await account.verify();
    if (error) throw new Error(error.message || 'Chưa thể đọc bản Cloud.');
    if (cloud && (!cloud.state || !Number.isSafeInteger(cloud.rev) || cloud.rev < 1)) {
      throw new Error('Cloud chưa cung cấp bản tu vi có revision hợp lệ.');
    }
    const local = getCultivationState();
    if (!await confirm({ cloud, candidate, local })) return { cancelled: true };
    await account.verify();
    if (getLegacyCultivationReview(account.scope).signature !== review.signature || getPendingCultivationRequest()) {
      return { skipped: true };
    }
    const { __meta, ...cloudState } = cloud?.state || {};
    const cloudSeconds = __meta?.pendingSeconds ?? 0;
    if (source === 'cloud' || (cloud && candidate.seconds === cloudSeconds && sameSnapshot(candidate.state, cloudState))) {
      const latest = await readCloud();
      await account.verify();
      account.assertCurrent();
      if (latest.error) throw new Error(latest.error.message || 'Chưa thể xác minh lại bản Cloud.');
      if (!sameSnapshot(latest.data, cloud) || getLegacyCultivationReview(account.scope).signature !== review.signature
        || getPendingCultivationRequest()) return { conflict: true };
      // Empty Cloud is a deliberate choice to keep the archive and continue offline.
      if (cloud) {
        backupCultivationState(local);
        localStorage.setItem(getCultivationKey('state', 'real'), JSON.stringify({ ...cloudState, _rev: cloud.rev, _seq: cloud.rev, _updatedAt: cloud.updated_at }));
        localStorage.setItem(getCultivationKey('pending_seconds', 'real'), String(cloudSeconds));
        const ledger = getSyncLedger();
        ledger.cultivation = { lastSyncedRev: cloud.rev, lastSyncedLocalSeq: cloud.rev, lastSyncedPending: cloudSeconds, lastCloudUpdatedAt: cloud.updated_at };
        if (!saveSyncLedger(ledger)) throw new Error('Chưa thể lưu đối chiếu Cloud trên máy.');
        clearCultivationConflictState();
      }
      recordLegacyCultivationReview(account, review.signature);
      return { reviewed: true, updatedFromCloud: Boolean(cloud) };
    }
    const seq = Math.max(Number(local._seq) || 0, Number(candidate.state._seq ?? candidate.state._rev) || 0, 1);
    const pending = {
      idempotencyKey: 'legacy_' + Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
      expectedRev: cloud?.rev ?? 0,
      sentLocalSeq: seq,
      sentPendingSeconds: candidate.seconds,
      payloadState: { ...candidate.state, _seq: seq, _rev: seq },
      createdAt: Date.now(),
      legacySignature: review.signature,
    };
    if (!savePendingCultivationRequest(pending)) throw new Error('Chưa thể lưu yêu cầu khôi phục trên máy.');
    return await reconcilePendingCultivationRequest(account.client, userId);
  } finally {
    releaseSyncLock(account.scope);
  }
}

/**
 * Đồng bộ Tu Vi (cultivation table) - CHỈ HỒ SƠ THẬT (REAL)
 */
export async function syncCultivation(supabase, userId, { onConflictCultivation, mode = 'normal', ledger: passedLedger = null } = {}) {
  // KHẲNG ĐỊNH: Chỉ đồng bộ hồ sơ Thật!
  const currentProfile = getActiveProfile();
  if (currentProfile !== 'real') {
    return { skipped: true, reason: 'Sandbox profile never synced' };
  }

  const account = await getSyncAccount(supabase, userId);
  if (!account) throw new SyncAccountChanged();
  account.assertCurrent();
  supabase = account.client;

  // 0. Hòa giải pending request nếu tồn tại trước khi thực hiện kéo/đẩy
  if (getPendingCultivationRequest()) {
    const recRes = await reconcilePendingCultivationRequest(supabase, userId);
    account.assertCurrent();
    if (!recRes.reconciled) {
      return { skipped: true, reason: 'pending_request_unreconciled' };
    }
    if (recRes.conflict) {
      return { skipped: true, conflict: true, currentCloudRev: recRes.currentCloudRev };
    }
    if (recRes.committed) {
      const freshLedger = getSyncLedger();
      if (passedLedger) {
        Object.assign(passedLedger, freshLedger);
      }
      return { pushedToCloud: true, rev: recRes.rev, reconciled: true };
    }
  }

  if (getLegacyCultivationReview(account.scope).blocked) return { skipped: true, reason: 'legacy_review_required' };

  const { data: cloudCultivation, error: fetchErr } = await supabase
    .from('cultivation')
    .select('*')
    .eq('user_id', userId)
    .single();

  await account.verify();
  account.assertCurrent();
  if (fetchErr && fetchErr.code !== 'PGRST116') throw fetchErr;

  const ledger = passedLedger || getSyncLedger();
  const localState = getCultivationState();
  let localSeq = typeof localState?._seq === 'number' && !isNaN(localState._seq)
    ? localState._seq
    : (typeof localState?._rev === 'number' && !isNaN(localState._rev) ? localState._rev : 0);
  let localRev = localSeq;

  if (localRev === 0 && localState && (localState.totalExp || 0) > 0) {
    localRev = 1;
    localSeq = 1;
    localState._seq = 1;
    localState._rev = 1;
    localState._updatedAt = localState._updatedAt || Date.now();
    try {
      localStorage.setItem(getCultivationKey('state', 'real'), JSON.stringify(localState));
    } catch {}
  }

  const lastSyncedRev = ledger.cultivation?.lastSyncedRev || 0; // lastSyncedCloudRev
  const lastSyncedLocalSeq = typeof ledger.cultivation?.lastSyncedLocalSeq === 'number'
    ? ledger.cultivation.lastSyncedLocalSeq
    : lastSyncedRev;
  const lastSyncedPending = ledger.cultivation?.lastSyncedPending ?? 0;
  const cloudRev = cloudCultivation?.rev || 0;

  const getLocalPendingSeconds = () => {
    try {
      return parseInt(localStorage.getItem(getCultivationKey('pending_seconds', 'real')) || '0', 10) || 0;
    } catch {
      return 0;
    }
  };

  const setLocalPendingSeconds = (sec) => {
    try {
      localStorage.setItem(getCultivationKey('pending_seconds', 'real'), String(sec || 0));
    } catch {}
  };

  const localPending = getLocalPendingSeconds();

  const applyCloudCultivation = (cloudItem) => {
    backupCultivationState(localState);
    const cloudState = { ...(cloudItem.state || {}) };
    cloudState._rev = cloudItem.rev || cloudState._rev || 0;
    cloudState._seq = cloudState._rev;
    cloudState._updatedAt = cloudItem.updated_at || Date.now();
    const cloudPending = cloudState.__meta?.pendingSeconds ?? 0;
    delete cloudState.__meta;

    // Khi fast-forward từ cloud:
    // Nếu local pending chưa thay đổi (localPending === lastSyncedPending):
    // an toàn nhận pending_seconds từ Cloud và cập nhật lastSyncedPending = cloudPending.
    // Nếu local pending ĐÃ tăng (localPending !== lastSyncedPending):
    // BẢO LƯU localPending, và GIỮ NGUYÊN lastSyncedPending để cờ bẩn isLocalPendingChanged
    // tiếp tục bật, tuyệt đối không ghi nhận localPending vào lastSyncedPending khi Cloud chưa commit!
    let syncedPending = lastSyncedPending;
    if (localPending === lastSyncedPending) {
      syncedPending = cloudPending;
      setLocalPendingSeconds(cloudPending);
    } else {
      syncedPending = lastSyncedPending;
    }

    localStorage.setItem(getCultivationKey('state', 'real'), JSON.stringify(cloudState));
    clearCultivationConflictState();

    ledger.cultivation = {
      lastSyncedRev: cloudItem.rev || 0,
      lastSyncedLocalSeq: cloudState._seq,
      lastSyncedPending: syncedPending,
      lastCloudUpdatedAt: cloudItem.updated_at || Date.now(),
      conflictPending: false,
    };
    saveSyncLedger(ledger);

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('cultivation_updated', { detail: cloudState }));
      if (cloudItem.device_id && cloudItem.device_id !== getDeviceId()) {
        window.dispatchEvent(new CustomEvent('cultivation_cloud_applied', {
          detail: { rev: cloudItem.rev || 0, fromDeviceId: cloudItem.device_id }
        }));
      }
    }
  };

  const pushLocalCultivation = async (overrideExpectedRev = null) => {
    account.assertCurrent();
    const latestLocal = getCultivationState();
    const pendingReq = getPendingCultivationRequest();

    // Nếu đã có pendingReq từ trước và không bị override thì tái sử dụng nguyên vẹn:
    // cùng idempotencyKey, cùng expectedRev, cùng sentLocalSeq, cùng sentPendingSeconds, cùng payloadState
    let inFlightSnapshot;
    if (pendingReq && overrideExpectedRev === null) {
      inFlightSnapshot = pendingReq;
    } else {
      const pendingSeconds = getLocalPendingSeconds();
      const sentLocalSeq = typeof latestLocal._seq === 'number' ? latestLocal._seq : (latestLocal._rev || 0);
      const expectedRev = overrideExpectedRev !== null ? overrideExpectedRev : lastSyncedRev;

      inFlightSnapshot = {
        idempotencyKey: 'req_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9),
        expectedRev,
        sentLocalSeq,
        sentPendingSeconds: pendingSeconds,
        // Đóng băng bất biến payloadState
        payloadState: JSON.parse(JSON.stringify(latestLocal)),
        createdAt: Date.now(),
      };
      if (pendingReq || !savePendingCultivationRequest(inFlightSnapshot)) {
        return { skipped: true, reason: 'pending_request_unreconciled' };
      }
    }

    const occRes = await commitCultivationOCC(supabase, userId, {
      expectedRev: inFlightSnapshot.expectedRev,
      state: inFlightSnapshot.payloadState,
      pendingSeconds: inFlightSnapshot.sentPendingSeconds,
      deviceId: getDeviceId(),
      idempotencyKey: inFlightSnapshot.idempotencyKey,
    });

    account.assertCurrent();
    if (getPendingCultivationRequest()?.idempotencyKey !== inFlightSnapshot.idempotencyKey) {
      return { skipped: true, reason: 'pending_request_unreconciled' };
    }
    if (occRes.status === 'SUCCESS') {
      clearPendingCultivationRequest();
      const committedRev = occRes.rev || occRes.committed_rev;
      const now = Date.now();
      ledger.cultivation = {
        ...ledger.cultivation,
        lastSyncedRev: committedRev,
        lastSyncedLocalSeq: inFlightSnapshot.sentLocalSeq,
        lastSyncedPending: inFlightSnapshot.sentPendingSeconds,
        lastCloudUpdatedAt: now,
        lastPendingPushAt: now,
        conflictPending: false,
      };
      saveSyncLedger(ledger);
      clearCultivationConflictState();

      // Kiểm tra: nếu là Idempotent Replay và Cloud đã có revision mới hơn từ thiết bị khác:
      if (occRes.idempotent_replay && occRes.current_cloud_rev && occRes.current_cloud_rev > committedRev) {
        const currentLocal = getCultivationState();
        const currentSeq = typeof currentLocal?._seq === 'number' ? currentLocal._seq : (currentLocal?._rev || 0);
        if (currentSeq > inFlightSnapshot.sentLocalSeq) {
          // Local có thay đổi mới phát sinh, đồng thời Cloud đã tiến lên revision mới hơn -> XUNG ĐỘT
          if (!ledger.cultivation) ledger.cultivation = {};
          ledger.cultivation.conflictPending = true;
          saveSyncLedger(ledger);
          backupCultivationState(currentLocal);
          setCultivationConflictState({
            local: currentLocal,
            cloud: { rev: occRes.current_cloud_rev },
            detectedAt: Date.now(),
            reason: 'CONCURRENT_CLOUD_ADVANCE_AFTER_IDEMPOTENT_REPLAY',
          });
          return { conflict: true, skipped: true, currentCloudRev: occRes.current_cloud_rev };
        }
      }

      return { pushedToCloud: true, rev: committedRev, idempotentReplay: Boolean(occRes.idempotent_replay) };
    } else if (occRes.status === 'CONFLICT') {
      clearPendingCultivationRequest();
      const currentLocal = getCultivationState();
      backupCultivationState(currentLocal);
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      saveSyncLedger(ledger);
      setCultivationConflictState({
        local: currentLocal,
        cloud: occRes.current_cloud,
        detectedAt: Date.now(),
      });
      return { conflict: true, skipped: true, currentCloud: occRes.current_cloud };
    } else if (occRes.status === 'MAINTENANCE') {
      console.warn('Đồng bộ tu vi đang tạm bảo trì:', occRes.message);
      return { maintenance: true, skipped: true };
    } else {
      // Giữ pending request trong localStorage để lần retry tiếp theo dùng đúng idempotency key
      throw new Error(occRes.message || occRes.error || 'Lỗi OCC không xác định');
    }
  };

  if (mode === 'cloud_master') {
    if (cloudCultivation && cloudCultivation.state) {
      applyCloudCultivation(cloudCultivation);
      return { updatedFromCloud: true };
    }
    return { noop: true };
  }

  if (mode === 'local_master') {
    const res = await pushLocalCultivation(cloudRev);
    return { pushedToCloud: true, ...res };
  }

  // Máy hoàn toàn trống mà cloud có -> lấy cloud
  const isLocalEmpty = !localState || (localRev === 0 && (localState.totalExp || 0) === 0);
  if (isLocalEmpty && cloudCultivation && (cloudRev > 0 || (cloudCultivation.state?.totalExp || 0) > 0)) {
    applyCloudCultivation(cloudCultivation);
    return { updatedFromCloud: true };
  }

  // Cloud chưa có gì mà máy có -> đẩy lên cloud
  if (!cloudCultivation && !isLocalEmpty) {
    const res = await pushLocalCultivation(0);
    return { pushedToCloud: true, ...res };
  }

  if (!cloudCultivation) {
    return { noop: true };
  }

  const cloudPending = cloudCultivation?.state?.__meta?.pendingSeconds ?? 0;
  const isCloudRevChanged = cloudRev > lastSyncedRev;
  const isCloudPendingChanged = cloudRev === lastSyncedRev && (cloudCultivation?.updated_at || 0) > (ledger.cultivation?.lastCloudUpdatedAt || 0) && cloudPending !== lastSyncedPending;
  const isCloudChanged = isCloudRevChanged || isCloudPendingChanged;

  const isLocalRevChanged = localSeq > lastSyncedLocalSeq;
  const isLocalPendingChanged = localPending !== lastSyncedPending;
  const isLocalChanged = isLocalRevChanged || isLocalPendingChanged;

  if (isCloudRevChanged && isLocalRevChanged) {
    // CẢ HAI CÙNG ĐỔI -> Hộp thoại chọn bản (mặc định 'skip' nếu không có handler)
    setCultivationConflictState({ local: localState, cloud: cloudCultivation, detectedAt: Date.now() });
    let choice = 'skip';
    if (typeof onConflictCultivation === 'function') {
      choice = await onConflictCultivation({
        local: {
          realm: localState.realm,
          totalExp: localState.totalExp,
          readChapterCount: getReadChaptersCount(localState),
          updatedAt: localState._updatedAt || 0,
          rev: localSeq,
        },
        cloud: {
          realm: cloudCultivation.state?.realm,
          totalExp: cloudCultivation.state?.totalExp,
          readChapterCount: getReadChaptersCount(cloudCultivation.state),
          updatedAt: cloudCultivation.updated_at,
          rev: cloudRev,
        },
      });
    }

    await account.verify();
    account.assertCurrent();
    if (choice === 'cloud') {
      applyCloudCultivation(cloudCultivation);
      return { updatedFromCloud: true, conflictResolved: true };
    } else if (choice === 'local') {
      // Người dùng chọn "Giữ bản trên máy này": Gửi expected_rev = cloudRev (Cloud rev mới nhất vừa hiển thị)!
      const res = await pushLocalCultivation(cloudRev);
      return res.pushedToCloud ? { ...res, conflictResolved: true } : res;
    } else {
      // Mặc định 'skip', lưu conflict state
      backupCultivationState(localState);
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      saveSyncLedger(ledger);
      setCultivationConflictState({
        local: localState,
        cloud: cloudCultivation,
        detectedAt: Date.now(),
      });
      return { skipped: true, conflict: true };
    }
  }

  if (isCloudChanged && !isLocalChanged) {
    applyCloudCultivation(cloudCultivation);
    return { updatedFromCloud: true };
  }

  if (!isCloudChanged && isLocalChanged) {
    // Nếu chỉ có pending_seconds đổi (rev không đổi), áp dụng rate limit 60 giây
    if (!isLocalRevChanged && isLocalPendingChanged && mode !== 'local_master') {
      const now = Date.now();
      const lastPendingPushAt = ledger.cultivation?.lastPendingPushAt || 0;
      if (now - lastPendingPushAt < 60000) {
        return { noop: true, throttledPending: true };
      }
    }
    const res = await pushLocalCultivation();
    return { pushedToCloud: true, ...res };
  }

  return { noop: true };
}

/**
 * Hàm điều phối đồng bộ chính (Manual Sync)
 */
/**
 * Tải và lưu trọn vẹn một truyện mới từ Cloud về máy
 */
export async function pullNovelFromCloud(supabase, userId, cloudRow, ledger = null) {
  const account = getSyncTransportAccount(supabase);
  const novelId = cloudRow.id;
  const contentPath = cloudRow.content_path || `${userId}/${novelId}.json.gz`;
  const { data: blob, error: downloadErr } = await supabase.storage
    .from(BUCKET_NAME)
    .download(contentPath);

  if (downloadErr) throw new Error(`Lỗi tải nội dung truyện "${cloudRow.title}": ${downloadErr.message}`);

  account?.assertCurrent();
  refreshSyncLock(account?.scope);
  const chapters = await decompressChapters(blob, contentPath);
  account?.assertCurrent();
  refreshSyncLock(account?.scope);

  let coverUrl = cloudRow.cover;
  let description = cloudRow.description;
  let isHidden = cloudRow.is_hidden;
  if (coverUrl === undefined || description === undefined || isHidden === undefined) {
    const { data: fullMeta } = await supabase
      .from('novels')
      .select('cover, description, is_hidden')
      .eq('user_id', userId)
      .eq('id', novelId)
      .single();
    if (fullMeta) {
      coverUrl = fullMeta.cover;
      description = fullMeta.description;
      isHidden = fullMeta.is_hidden;
    }
  }

  const coverThumb = await makeCoverThumb(coverUrl);

  setSyncBypassDirty(true);
  try {
    account?.assertCurrent();
    await saveNovel({
      id: cloudRow.id,
      title: cloudRow.title,
      description: description || '',
      coverUrl: coverUrl || '',
      isHidden: Boolean(isHidden),
      chapterCount: cloudRow.chapter_count,
      totalChapters: cloudRow.chapter_count,
      updatedAt: cloudRow.updated_at,
    }, { skipDirty: true });

    account?.assertCurrent();
    refreshSyncLock(account?.scope);
    account?.assertCurrent();
    await saveChaptersBulk(chapters, { skipDirty: true });
    account?.assertCurrent();
    refreshSyncLock(account?.scope);

    account?.assertCurrent();
    addToLibrary({
      id: cloudRow.id,
      title: cloudRow.title,
      description: description || '',
      coverThumb,
      isHidden: Boolean(isHidden),
      chapterCount: cloudRow.chapter_count,
      totalChapters: cloudRow.chapter_count,
      updatedAt: cloudRow.updated_at,
    });
  } finally {
    setSyncBypassDirty(false);
  }

  const currentLedger = ledger || getSyncLedger();
  recordContentPulled(currentLedger, novelId, cloudRow.content_updated_at);
  currentLedger.novels[novelId].lastSyncedMetaAt = cloudRow.updated_at;
  account?.assertCurrent();
  clearNovelDirty(novelId);
  return { success: true };
}

/**
 * Đẩy trọn vẹn một truyện mới (hoặc truyện có nội dung cập nhật) từ Local lên Cloud
 */
/**
 * Kiểm tra xem lỗi tải từ Supabase Storage có phải là lỗi "không tìm thấy file" (404) hay không.
 *
 * @param {any} err - Lỗi từ supabase.storage.download
 * @returns {boolean}
 */
export function isStorageNotFoundError(err) {
  if (!err) return false;
  const status = Number(err.status || err.statusCode || err.code || err.status_code);
  if (status === 404) return true;
  const msg = (err.message || err.error || err.error_description || String(err)).toLowerCase();
  return (
    msg.includes('not found') ||
    msg.includes('not_found') ||
    msg.includes('does not exist') ||
    msg.includes('no such object')
  );
}

/**
 * Hợp nhất an toàn nội dung một truyện giữa Cloud và Local.
 * Đảm bảo dữ liệu chương là CỘNG DỒN, tuyệt đối không làm mất chương.
 *
 * @param {Object} supabase - Client Supabase
 * @param {string} userId - ID người dùng
 * @param {string} novelId - ID bộ truyện
 * @param {Object} cloudRow - Dòng dữ liệu của truyện trên bảng novels Cloud
 * @param {Object} [ledger] - Sổ cái đồng bộ (tùy chọn)
 * @returns {Promise<{ merged: number, addedFromCloud: number, addedFromLocal: number, uploaded: boolean }>}
 */
export async function mergeNovelWithCloud(supabase, userId, novelId, cloudRow, ledger = null) {
  const account = getSyncTransportAccount(supabase);
  if (!supabase || !userId || !novelId) {
    throw new Error('mergeNovelWithCloud: thiếu tham số bắt buộc.');
  }

  account?.assertCurrent();
  refreshSyncLock(account?.scope);

  // 1. Tải nội dung từ Cloud (nếu có content_path)
  let cloudChapters = [];
  const contentPath = cloudRow?.content_path || `${userId}/${novelId}.json.gz`;
  const cloudChapterCount = Number(cloudRow?.chapter_count) || 0;

  const { data: blob, error: downloadErr } = await supabase.storage
    .from(BUCKET_NAME)
    .download(contentPath);

  if (downloadErr) {
    const isNotFound = isStorageNotFoundError(downloadErr);
    const isCloudEmptyAllowed = (!cloudRow || cloudChapterCount === 0) && isNotFound;

    if (isCloudEmptyAllowed) {
      cloudChapters = [];
    } else {
      throw new Error(`[mergeNovelWithCloud] Không tải được nội dung truyện từ Cloud (${contentPath}): ${downloadErr.message || downloadErr}`);
    }
  } else if (blob) {
    account?.assertCurrent();
    refreshSyncLock(account?.scope);
    try {
      cloudChapters = await decompressChapters(blob, contentPath);
      if (!Array.isArray(cloudChapters)) {
        throw new Error('Dữ liệu chương từ Cloud không phải mảng hợp lệ');
      }
    } catch (decompressErr) {
      throw new Error(`[mergeNovelWithCloud] Lỗi giải nén nội dung truyện từ Cloud (${contentPath}): ${decompressErr.message || decompressErr}`);
    }
    account?.assertCurrent();
    refreshSyncLock(account?.scope);
  } else {
    if (!cloudRow || cloudChapterCount === 0) {
      cloudChapters = [];
    } else {
      throw new Error(`[mergeNovelWithCloud] Không nhận được dữ liệu nội dung từ Cloud (${contentPath})`);
    }
  }

  // 2. Lấy danh sách chương Local
  account?.assertCurrent();
  refreshSyncLock(account?.scope);
  let localChapters = [];
  try {
    localChapters = await getChapters(novelId);
  } catch (err) {
    console.warn('[mergeNovelWithCloud] Lỗi đọc chương local:', err.message);
    localChapters = [];
  }

  // 3. Hợp nhất hai tập chương bằng hàm mergeChapterSets thuần
  const {
    merged,
    addedFromCloud,
    addedFromLocal,
    updatedFromCloud,
    updatedFromLocal,
    conflictsResolved,
  } = mergeChapterSets(localChapters, cloudChapters, { preferLocalOnTie: true });

  account?.assertCurrent();
  refreshSyncLock(account?.scope);

  // 4. Lưu hợp nhất vào IndexedDB với setSyncBypassDirty(true)
  setSyncBypassDirty(true);
  try {
    account?.assertCurrent();
    await saveChaptersBulk(merged, { skipDirty: true });

    // Đồng bộ lại novel record và library item với số chương thực tế
    const localNovel = await getNovel(novelId);
    if (localNovel) {
      account?.assertCurrent();
      await saveNovel({
        ...localNovel,
        chapterCount: merged.length,
        totalChapters: merged.length,
      }, { skipDirty: true });
    }
  } finally {
    setSyncBypassDirty(false);
  }

  // 5. Nếu hợp nhất có chương khác với Cloud thì nén và upload bản hợp nhất
  let needUpload = addedFromLocal > 0 || updatedFromLocal > 0 || merged.length !== (cloudChapters?.length || 0);

  // Chốt an toàn thứ hai: nếu cloudRow.chapter_count > số chương cục bộ và cloudChapters đọc được ít hơn cloudRow.chapter_count
  // thì KHÔNG upload (chỉ gộp về local), ghi cảnh báo.
  const safetyGateTriggered = cloudChapterCount > localChapters.length && (cloudChapters?.length || 0) < cloudChapterCount;
  if (safetyGateTriggered) {
    console.warn(`[mergeNovelWithCloud] Chốt an toàn: Cloud có ${cloudChapterCount} chương nhưng file chỉ đọc được ${cloudChapters?.length || 0} chương (local có ${localChapters.length}). Không upload để bảo vệ dữ liệu Cloud.`);
    needUpload = false;
  }

  let wasUploaded = false;
  let newContentUpdatedAt = cloudRow?.content_updated_at || Date.now();

  if (needUpload) {
    account?.assertCurrent();
    refreshSyncLock(account?.scope);
    const { blob, ext, contentType } = await compressChapters(JSON.stringify(merged));
    account?.assertCurrent();
    refreshSyncLock(account?.scope);

    if (blob.size > MAX_FILE_SIZE) {
      const mbSize = (blob.size / (1024 * 1024)).toFixed(1);
      throw new Error(`Dung lượng nội dung sau khi gộp (${mbSize}MB) vượt quá 45MB.`);
    }

    const uploadPath = `${userId}/${novelId}${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(uploadPath, blob, { upsert: true, contentType });
    if (uploadErr) {
      throw new Error(`Lỗi upload nội dung sau khi gộp lên Cloud: ${uploadErr.message}`);
    }

    const nowTime = Date.now();
    newContentUpdatedAt = nowTime;
    const { error: updateErr } = await supabase
      .from('novels')
      .update({
        content_path: uploadPath,
        content_updated_at: nowTime,
        chapter_count: merged.length,
      })
      .eq('user_id', userId)
      .eq('id', novelId);

    if (updateErr) {
      throw new Error(`Lỗi cập nhật bảng novels sau khi gộp: ${updateErr.message}`);
    }

    wasUploaded = true;
  }

  // 6. Cập nhật ledger: lastPulledContentAt và lastPushedContentAt đều = content_updated_at mới
  const currentLedger = ledger || getSyncLedger();
  if (!currentLedger.novels) currentLedger.novels = {};
  currentLedger.novels[novelId] = {
    ...(currentLedger.novels[novelId] || {}),
    lastPulledContentAt: newContentUpdatedAt,
    ...(wasUploaded ? { lastPushedContentAt: newContentUpdatedAt } : {}),
    lastSyncedMetaAt: cloudRow?.updated_at || Date.now(),
  };
  if (!safetyGateTriggered) {
    account?.assertCurrent();
    clearNovelDirty(novelId);
  }
  account?.assertCurrent();
  saveSyncLedger(currentLedger);

  // 7. Cập nhật metadata thư viện (số chương thật)
  const existingLibItem = getLibrary({ includeHidden: true }).find(item => item.id === novelId);
  const preservedUpdatedAt = cloudRow?.updated_at || existingLibItem?.updatedAt;
  updateLibraryItem(novelId, {
    chapterCount: merged.length,
    totalChapters: merged.length,
    ...(preservedUpdatedAt !== undefined ? { updatedAt: preservedUpdatedAt } : {}),
  }, { touch: false });

  // 8. Log sync event
  logSyncEvent({
    level: 'info',
    src: 'merge',
    evt: 'novel_merge',
    novelId,
    localCount: localChapters.length,
    cloudCount: cloudChapters.length,
    mergedCount: merged.length,
    addedFromCloud,
    addedFromLocal,
    updatedFromCloud,
    updatedFromLocal,
    conflictsResolved,
    uploaded: wasUploaded,
  });

  return {
    merged: merged.length,
    addedFromCloud,
    addedFromLocal,
    uploaded: wasUploaded,
  };
}


/**
 * Đồng bộ lại riêng một bộ truyện: Hợp nhất (merge) nội dung giữa Cloud và Local
 * để cứu dữ liệu đã bị ghi đè hoặc kẹt ở local do không có cờ dirty.
 *
 * @param {string} novelId - ID truyện cần đồng bộ lại
 * @param {Object} [options] - Tùy chọn: supabase, userId, skipLock
 * @returns {Promise<{ success: boolean, merged?: number, addedFromCloud?: number, addedFromLocal?: number, uploaded?: boolean, error?: string }>}
 */
export async function resyncNovel(novelId, options = {}) {
  if (!novelId) return { success: false, error: 'Thiếu novelId' };

  const account = await getSyncAccount(options.supabase || supabase, options.userId);
  if (!hasSyncLibraryAccess(account)) return { success: false, error: 'Thư viện chưa được liên kết với tài khoản này.' };
  const { client, userId } = account;

  let lockAcquired = false;
  if (!options.skipLock) {
    lockAcquired = acquireSyncLock(account.scope);
    if (!lockAcquired) {
      return { success: false, error: 'Tiến trình đồng bộ khác đang chạy. Vui lòng thử lại sau.' };
    }
  }

  try {
    refreshSyncLock(account.scope);
    // 1. Lấy thông tin truyện từ Cloud
    const { data: cloudRows, error: fetchErr } = await client
      .from('novels')
      .select('id, user_id, title, chapter_count, content_path, content_updated_at, updated_at, is_hidden, description')
      .eq('user_id', userId)
      .eq('id', novelId);

    account.assertCurrent();
    if (fetchErr) {
      throw fetchErr;
    }

    const cloudRow = cloudRows?.[0] || null;
    const ledger = getSyncLedger();

    // 2. Nếu Cloud chưa có truyện này -> Đẩy từ local lên
    if (!cloudRow) {
      const localItem = getLibrary().find(item => item.id === novelId);
      if (!localItem) {
        return { success: false, error: 'Truyện không tồn tại ở cả Cloud lẫn Thư viện máy này' };
      }
      refreshSyncLock(account.scope);
      const pushRes = await pushNovelToCloud(client, userId, novelId, localItem, ledger);
      account.assertCurrent();
    saveSyncLedger(ledger);
      notifyOtherDevices(['content', 'library']);
      return {
        success: true,
        merged: localItem.chapterCount || localItem.totalChapters || 0,
        addedFromCloud: 0,
        addedFromLocal: localItem.chapterCount || localItem.totalChapters || 0,
        uploaded: true,
      };
    }

    // 3. Nếu Cloud đã có -> Hợp nhất nội dung qua mergeNovelWithCloud
    refreshSyncLock(account.scope);
    const mergeRes = await mergeNovelWithCloud(client, userId, novelId, cloudRow, ledger);

    const cloudCount = Number(cloudRow?.chapter_count) || 0;
    const resyncSafetyBlocked = !mergeRes.uploaded && cloudCount > mergeRes.merged;
    if (resyncSafetyBlocked) {
      console.warn(`[resyncNovel] Chốt an toàn: Cloud có ${cloudCount} chương nhưng chỉ hợp nhất được ${mergeRes.merged} chương. Không upload để bảo vệ dữ liệu Cloud.`);
    }

    // Cập nhật lại số chương thực tế vào Library item
    const existingLibItem = getLibrary({ includeHidden: true }).find(item => item.id === novelId);
    const preservedUpdatedAt = cloudRow?.updated_at || existingLibItem?.updatedAt;
    updateLibraryItem(novelId, {
      chapterCount: mergeRes.merged,
      totalChapters: mergeRes.merged,
      ...(preservedUpdatedAt !== undefined ? { updatedAt: preservedUpdatedAt } : {}),
    }, { touch: false });

    if (!resyncSafetyBlocked) {
      clearNovelDirty(novelId);
    }
    account.assertCurrent();
    saveSyncLedger(ledger);
    notifyOtherDevices(['content', 'library']);

    return {
      success: true,
      merged: mergeRes.merged,
      addedFromCloud: mergeRes.addedFromCloud || 0,
      addedFromLocal: mergeRes.addedFromLocal || 0,
      uploaded: mergeRes.uploaded || false,
    };
  } catch (err) {
    console.error(`Lỗi resyncNovel("${novelId}"):`, err);
    return { success: false, error: err.message || 'Lỗi không xác định khi đồng bộ lại truyện' };
  } finally {
    if (lockAcquired) {
      releaseSyncLock(account.scope);
    }
  }
}

export async function pushNovelToCloud(supabase, userId, novelId, localItem, ledger = null) {
  const account = getSyncTransportAccount(supabase);
  const novel = await getNovel(novelId);
  account?.assertCurrent();
  refreshSyncLock(account?.scope);
  const chapters = await getChapters(novelId);
  
  const { blob, ext, contentType } = await compressChapters(JSON.stringify(chapters || []));
  account?.assertCurrent();
  refreshSyncLock(account?.scope);

  if (blob.size > MAX_FILE_SIZE) {
    const mbSize = (blob.size / (1024 * 1024)).toFixed(1);
    throw new Error(`Truyện "${localItem.title}" có dung lượng nén (${mbSize}MB) vượt quá 45MB.`);
  }

  const contentPath = `${userId}/${novelId}${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(contentPath, blob, { upsert: true, contentType });

  if (uploadErr) {
    throw new Error(`Lỗi upload nội dung truyện "${localItem.title}": ${uploadErr.message}`);
  }

  const now = Date.now();
  const { error: upsertErr } = await supabase.from('novels').upsert({
    user_id: userId,
    id: novelId,
    title: localItem.title || novel?.title || '',
    description: localItem.description || novel?.description || '',
    cover: novel?.coverUrl || '',
    is_hidden: Boolean(localItem.isHidden),
    chapter_count: (chapters || []).length,
    content_path: contentPath,
    content_updated_at: now,
    updated_at: localItem.updatedAt || now,
    deleted_at: null,
  }, { onConflict: 'user_id,id' });

  if (upsertErr) {
    throw new Error(`Lỗi lưu thông tin truyện "${localItem.title}" lên cloud: ${upsertErr.message}`);
  }

  const currentLedger = ledger || getSyncLedger();
  recordContentPushed(currentLedger, novelId, now);
  currentLedger.novels[novelId].lastSyncedMetaAt = localItem.updatedAt || now;
  account?.assertCurrent();
  clearNovelDirty(novelId);
  return { success: true, contentUpdatedAt: now, bytes: blob.size };
}

/**
 * Đồng bộ metadata hai chiều cho truyện đã có ở cả hai bên
 * (KHÔNG tải lại toàn bộ chương; chỉ đồng bộ title, description, cover, is_hidden, chapter_count, updated_at)
 */
export async function syncNovelMetadata(supabase, userId, novelId, localItem, cloudRow, ledger = null) {
  const account = getSyncTransportAccount(supabase);
  const localMetaUpdatedAt = localItem?.updatedAt || 0;
  const cloudMetaUpdatedAt = cloudRow?.updated_at || 0;
  const currentLedger = ledger || getSyncLedger();
  if (!currentLedger.novels) currentLedger.novels = {};
  if (!currentLedger.novels[novelId]) currentLedger.novels[novelId] = {};

  if (cloudMetaUpdatedAt > localMetaUpdatedAt) {
    // Cloud metadata thắng -> lấy cover/description đầy đủ nếu cần
    let coverUrl = cloudRow.cover;
    let description = cloudRow.description;
    let isHidden = cloudRow.is_hidden;
    if (coverUrl === undefined || description === undefined || isHidden === undefined) {
      const { data: fullMeta, error: metaFetchErr } = await supabase
        .from('novels')
        .select('title, description, cover, is_hidden, chapter_count, updated_at')
        .eq('user_id', userId)
        .eq('id', novelId)
        .single();
      if (metaFetchErr) throw new Error(`Lỗi tải metadata truyện: ${metaFetchErr.message}`);
      if (fullMeta) {
        coverUrl = fullMeta.cover;
        description = fullMeta.description;
        isHidden = fullMeta.is_hidden;
      }
    }

    const coverThumb = await makeCoverThumb(coverUrl);
    let realChapterCount = cloudRow.chapter_count;
    try {
      const localChapters = await getChapters(novelId);
      if (localChapters && localChapters.length > 0) {
        realChapterCount = localChapters.length;
      }
    } catch {}

    setSyncBypassDirty(true);
    try {
      updateLibraryItem(novelId, {
        title: cloudRow.title,
        description: description || '',
        coverThumb,
        isHidden: Boolean(isHidden),
        chapterCount: realChapterCount,
        totalChapters: realChapterCount,
        updatedAt: cloudRow.updated_at,
      });
      const n = await getNovel(novelId);
      if (n) {
        n.title = cloudRow.title;
        n.description = description || '',
        n.coverUrl = coverUrl || '';
        n.isHidden = Boolean(isHidden);
        account?.assertCurrent();
        await saveNovel(n, { skipDirty: true });
      }
    } finally {
      setSyncBypassDirty(false);
    }

    currentLedger.novels[novelId].lastSyncedMetaAt = cloudRow.updated_at;
    return { applied: 'cloud' };
  } else if (localMetaUpdatedAt > cloudMetaUpdatedAt) {
    // Local metadata thắng -> đẩy lên cloud
    const n = await getNovel(novelId);
    const { error: metaUpdateErr } = await supabase.from('novels').update({
      title: localItem.title,
      description: localItem.description || n?.description || '',
      cover: n?.coverUrl || '',
      is_hidden: Boolean(localItem.isHidden),
      chapter_count: localItem.chapterCount || (localItem.totalChapters || 0),
      updated_at: localMetaUpdatedAt,
    }).eq('user_id', userId).eq('id', novelId);

    if (metaUpdateErr) {
      throw new Error(`Lỗi cập nhật metadata truyện lên cloud: ${metaUpdateErr.message}`);
    }

    currentLedger.novels[novelId].lastSyncedMetaAt = localMetaUpdatedAt;
    return { applied: 'local' };
  }

  return { applied: 'none' };
}

export async function performSync(supabase, {
  onProgress = () => {},
  onConflictNovel = null,
  onConflictCultivation = null,
  firstSyncChoice = null, // 'cloud_master' | 'local_master' | 'cancel'
  mode: optionsMode = null,
} = {}) {
  const account = await getSyncAccount(supabase);
  if (!hasSyncLibraryAccess(account)) {
    return { success: false, errors: ['Thư viện chưa được liên kết với tài khoản đang đăng nhập.'] };
  }
  if (getLegacyCultivationReview(account.scope).blocked) {
    return { success: false, errors: ['Hãy đối chiếu bản tu vi cũ trước khi đồng bộ.'] };
  }
  supabase = account.client;
  const reportProgress = onProgress;
  onProgress = (progress) => {
    account.assertCurrent();
    reportProgress(progress);
  };
  const lockAcquired = acquireSyncLock(account.scope);
  if (!lockAcquired) {
    return {
      locked: true,
      success: false,
      message: 'Đang có một lần đồng bộ khác chạy, thử lại sau giây lát.',
    };
  }

  try {
    const userId = account.userId;
    const ledger = getSyncLedger();
    const dirty = getDirtyNovels();
    const tombstones = getTombstones();
    const localLibrary = getLibrary({ includeHidden: true });
    const localCultivation = getCultivationState();

    onProgress({ stage: 'fetch_cloud', percent: 5, message: 'Đang kết nối Cloud và tải thông tin đồng bộ...' });

    // 1. Tải metadata truyện & tu vi từ cloud
    const { data: cloudNovels, error: novelsErr } = await supabase
      .from('novels')
      .select('*')
      .eq('user_id', userId);

    if (novelsErr) throw new Error(`Lỗi tải dữ liệu cloud: ${novelsErr.message}`);

    const { data: cloudCultivation } = await supabase
      .from('cultivation')
      .select('*')
      .eq('user_id', userId)
      .single();

    // 2. Kiểm tra nếu là LẦN ĐẦU ĐỒNG BỘ và CẢ HAI BÊN ĐỀU CÓ DỮ LIỆU
    const firstSyncCheck = checkFirstSyncCondition({
      cloudNovels: cloudNovels || [],
      cloudCultivation,
      localLibrary,
      localCultivation,
      ledger,
    });

    if (firstSyncCheck.bothHaveData && !firstSyncChoice) {
      return {
        requireFirstSyncChoice: true,
        firstSyncData: firstSyncCheck,
      };
    }

    if (firstSyncChoice === 'cancel') {
      return { cancelled: true, message: 'Đã hủy đồng bộ theo lựa chọn của người dùng.' };
    }

    const mode = firstSyncChoice || optionsMode || 'normal';
    const syncStartTime = Date.now();
    setSyncStatus({ state: 'syncing', message: 'Đang đồng bộ tiến độ và tu vi...' });
    logSyncEvent({ level: 'info', src: 'manual', evt: 'sync_started' });

    const errors = [];

    // =========================================================
    // GIAI ĐOẠN 1: VIỆC NHẸ TRƯỚC (Light Phase - percent 0-25%)
    // 1. Tombstones (xóa truyện)
    // 2. Metadata truyện nhẹ đã có ở 2 bên
    // 3. Tiến độ đọc
    // 4. Cài đặt đọc
    // 5. Mật thất
    // 6. Tu vi (hồ sơ Thật)
    // =========================================================
    const lightStartTime = Date.now();
    logSyncEvent({ level: 'info', src: 'manual', evt: 'light_phase_started' });

    // 1.1 Xử lý Bia Mộ (Tombstones) - PHẢI CHẠY TRƯỚC TIẾN ĐỘ ĐỌC
    onProgress({ stage: 'tombstones', percent: 10, message: 'Đang đồng bộ trạng thái xóa truyện...' });
    const cloudNovelsMap = new Map((cloudNovels || []).map(n => [n.id, n]));

    // Đẩy bia mộ cục bộ lên cloud
    for (const [tombNovelId, deletedAtMs] of Object.entries(tombstones)) {
      const cloudRow = cloudNovelsMap.get(tombNovelId);
      let tombSuccess = true;
      if (cloudRow) {
        if (!cloudRow.deleted_at || cloudRow.deleted_at < deletedAtMs) {
          const { error: tombUpdateErr } = await supabase
            .from('novels')
            .update({ deleted_at: deletedAtMs })
            .eq('user_id', userId)
            .eq('id', tombNovelId);

          if (tombUpdateErr) {
            errors.push(`Lỗi cập nhật bia mộ cho truyện "${tombNovelId}": ${tombUpdateErr.message}`);
            tombSuccess = false;
          }
        }

        // Xóa file nén trong bucket
        if (tombSuccess) {
          try {
            const { error: removeErr } = await supabase.storage.from(BUCKET_NAME).remove([
              `${userId}/${tombNovelId}.json.gz`,
              `${userId}/${tombNovelId}.zip`,
            ]);
            if (removeErr) {
              errors.push(`Lỗi xóa file storage của truyện "${tombNovelId}": ${removeErr.message}`);
              tombSuccess = false;
            }
          } catch (e) {
            errors.push(`Lỗi xóa file storage của truyện "${tombNovelId}": ${e.message}`);
            tombSuccess = false;
          }
        }
      }

      if (tombSuccess) {
        removeTombstone(tombNovelId);
      }
    }

    // Nhận bia mộ từ cloud xuống cục bộ
    setSyncBypassDirty(true);
    try {
      for (const cn of cloudNovels || []) {
        if (cn.deleted_at) {
          const localItem = localLibrary.find(l => l.id === cn.id);
          if (localItem && cn.deleted_at > (localItem.updatedAt || 0)) {
            await deleteNovelDB(cn.id, { skipDirty: true });
            removeFromLibrary(cn.id);
          }
        }
      }
    } finally {
      setSyncBypassDirty(false);
    }

    // Danh sách truyện active (đã trừ tombstones)
    const localMap = new Map(getLibrary({ includeHidden: true }).map(l => [l.id, l]));
    const activeCloudNovels = (cloudNovels || []).filter(n => !n.deleted_at);
    const activeCloudMap = new Map(activeCloudNovels.map(n => [n.id, n]));
    const allNovelIds = Array.from(new Set([...localMap.keys(), ...activeCloudMap.keys()]));

    // 1.2 Đồng bộ metadata truyện nhẹ hai chiều cho truyện đã có ở cả hai bên
    onProgress({ stage: 'syncing_metadata', percent: 15, message: 'Đang đồng bộ thông tin truyện...' });
    for (const novelId of allNovelIds) {
      if (cloudNovelsMap.get(novelId)?.deleted_at || tombstones[novelId]) {
        continue;
      }
      const localItem = localMap.get(novelId);
      const cloudRow = activeCloudMap.get(novelId);
      if (localItem && cloudRow) {
        const localMetaUpdatedAt = localItem.updatedAt || 0;
        const cloudMetaUpdatedAt = cloudRow.updated_at || 0;

        if (mode === 'cloud_master' || (mode !== 'local_master' && cloudMetaUpdatedAt > localMetaUpdatedAt)) {
          // Cloud metadata thắng
          const coverThumb = await makeCoverThumb(cloudRow.cover);
          setSyncBypassDirty(true);
          try {
            updateLibraryItem(novelId, {
              title: cloudRow.title,
              description: cloudRow.description,
              coverThumb,
              isHidden: cloudRow.is_hidden,
              chapterCount: cloudRow.chapter_count,
              totalChapters: cloudRow.chapter_count,
              updatedAt: cloudRow.updated_at,
            });
            const n = await getNovel(novelId);
            if (n) {
              n.title = cloudRow.title;
              n.description = cloudRow.description;
              n.coverUrl = cloudRow.cover;
              n.isHidden = cloudRow.is_hidden;
              await saveNovel(n, { skipDirty: true });
            }
          } finally {
            setSyncBypassDirty(false);
          }
          if (!ledger.novels[novelId]) ledger.novels[novelId] = {};
          ledger.novels[novelId].lastSyncedMetaAt = cloudRow.updated_at;
        } else if (mode === 'local_master' || localMetaUpdatedAt > cloudMetaUpdatedAt) {
          // Local metadata thắng
          const n = await getNovel(novelId);
          const { error: metaUpdateErr } = await supabase.from('novels').update({
            title: localItem.title,
            description: localItem.description,
            cover: n?.coverUrl || '',
            is_hidden: Boolean(localItem.isHidden),
            chapter_count: localItem.chapterCount,
            updated_at: localMetaUpdatedAt,
          }).eq('user_id', userId).eq('id', novelId);

          if (metaUpdateErr) {
            throw new Error(`Lỗi cập nhật metadata truyện lên cloud: ${metaUpdateErr.message}`);
          }
          if (!ledger.novels[novelId]) ledger.novels[novelId] = {};
          ledger.novels[novelId].lastSyncedMetaAt = localMetaUpdatedAt;
        }
      }
    }

    // 1.3 Đồng bộ Tiến độ đọc
    onProgress({ stage: 'syncing_progress', percent: 18, message: 'Đang đồng bộ tiến độ đọc...' });
    let progressPushed = 0;
    let progressPulled = 0;
    try {
      const progRes = await syncReadingProgress(supabase, userId, allNovelIds, { mode });
      if (progRes) {
        progressPushed = progRes.progressPushed || 0;
        progressPulled = progRes.progressPulled || 0;
      }
    } catch (err) {
      errors.push(`Lỗi đồng bộ tiến độ đọc: ${err.message}`);
    }

    // 1.4 Đồng bộ Cài đặt đọc
    onProgress({ stage: 'syncing_settings', percent: 20, message: 'Đang đồng bộ cài đặt đọc...' });
    let settingsRes = null;
    try {
      settingsRes = await syncReadingSettings(supabase, userId, { mode });
    } catch (err) {
      errors.push(`Lỗi đồng bộ cài đặt đọc: ${err.message}`);
    }

    // 1.5 Đồng bộ Mật khẩu Mật Thất
    onProgress({ stage: 'syncing_vault', percent: 22, message: 'Đang đồng bộ mật khẩu Mật Thất...' });
    let vaultRes = null;
    try {
      vaultRes = await syncVaultPassword(supabase, userId, { mode });
    } catch (err) {
      errors.push(`Lỗi đồng bộ mật khẩu Mật Thất: ${err.message}`);
    }

    // 1.6 Đồng bộ Tu Vi (Chỉ hồ sơ Thật)
    onProgress({ stage: 'syncing_cultivation', percent: 24, message: 'Đang đồng bộ tu vi (hồ sơ Thật)...' });
    let cultivationRes = { noop: true };
    try {
      cultivationRes = await syncCultivation(supabase, userId, { onConflictCultivation, mode, ledger });
    } catch (err) {
      errors.push(`Lỗi đồng bộ tu vi: ${err.message}`);
    }

    // LƯU SỔ ĐỒNG BỘ NGAY SAU GIAI ĐOẠN NHẸ
    account.assertCurrent();
    saveSyncLedger(ledger);
    logSyncEvent({
      level: 'info',
      src: 'manual',
      evt: 'light_phase_completed',
      ms: Date.now() - lightStartTime,
    });

    // =========================================================
    // GIAI ĐOẠN 2: TRUYỆN NẶNG (Heavy Phase - percent 25-100%)
    // Kéo/đẩy nội dung chương tuần tự, truyện nhỏ trước truyện lớn
    // =========================================================
    const heavyStartTime = Date.now();

    // Map chuẩn hóa tiêu đề active trên cloud
    const cloudActiveNormMap = new Map();
    for (const cn of activeCloudNovels) {
      const norm = normalizeTitle(cn.title);
      if (norm && !cloudActiveNormMap.has(norm)) {
        cloudActiveNormMap.set(norm, cn);
      }
    }

    const heavyNovels = [];
    let pushedNovels = 0;
    let pulledNovels = 0;
    let conflicts = 0;
    const duplicateSkipped = [];
    let localOnlySkipped = 0;

    for (const novelId of allNovelIds) {
      if (cloudNovelsMap.get(novelId)?.deleted_at || tombstones[novelId]) {
        continue;
      }
      const localItem = localMap.get(novelId);
      const cloudRow = activeCloudMap.get(novelId);

      // TRƯỜNG HỢP 1: Chỉ có ở Cloud -> Kéo về máy
      if (cloudRow && !localItem) {
        heavyNovels.push({
          type: 'pull_new',
          novelId,
          cloudRow,
          localItem: null,
          chapterCount: cloudRow.chapter_count || 0,
          title: cloudRow.title || novelId,
          isHidden: Boolean(cloudRow.is_hidden),
        });
        continue;
      }

      // TRƯỜNG HỢP 2: Chỉ có ở Local -> Đẩy lên Cloud
      if (localItem && !cloudRow) {
        const normLocalTitle = normalizeTitle(localItem.title);
        const matchingCloud = normLocalTitle ? cloudActiveNormMap.get(normLocalTitle) : null;
        if (matchingCloud && matchingCloud.id !== novelId) {
          duplicateSkipped.push({
            title: localItem.title || matchingCloud.title,
            localId: novelId,
            cloudId: matchingCloud.id,
          });
          logSyncEvent({ level: 'warn', src: 'manual', evt: 'duplicate_skipped', novelId });
          continue;
        }

        if (mode === 'cloud_master') {
          localOnlySkipped++;
          continue;
        }

        heavyNovels.push({
          type: 'push_new',
          novelId,
          cloudRow: null,
          localItem,
          chapterCount: localItem.chapterCount || localItem.totalChapters || 0,
          title: localItem.title || novelId,
          isHidden: Boolean(localItem.isHidden),
        });
        continue;
      }

      // TRƯỜNG HỢP 3: Cả hai bên đều có
      if (localItem && cloudRow) {
        if (mode === 'cloud_master') {
          heavyNovels.push({
            type: 'pull_master',
            novelId,
            cloudRow,
            localItem,
            chapterCount: cloudRow.chapter_count || 0,
            title: cloudRow.title || localItem.title || novelId,
            isHidden: Boolean(localItem.isHidden || cloudRow.is_hidden),
          });
          continue;
        }

        if (mode === 'local_master') {
          heavyNovels.push({
            type: 'push_master',
            novelId,
            cloudRow,
            localItem,
            chapterCount: localItem.chapterCount || localItem.totalChapters || 0,
            title: localItem.title || cloudRow.title || novelId,
            isHidden: Boolean(localItem.isHidden || cloudRow.is_hidden),
          });
          continue;
        }

        // Chế độ Normal
        const isLocalContentDirty = Boolean(dirty[novelId]);
        const lastSyncPoint = getContentSyncPoint(ledger, novelId);
        const hasCloudContentChanged = (cloudRow.content_updated_at || 0) > lastSyncPoint;

        if (isLocalContentDirty && hasCloudContentChanged) {
          heavyNovels.push({
            type: 'conflict',
            novelId,
            cloudRow,
            localItem,
            chapterCount: Math.max(localItem.chapterCount || 0, cloudRow.chapter_count || 0),
            title: localItem.title || cloudRow.title || novelId,
            isHidden: Boolean(localItem.isHidden || cloudRow.is_hidden),
          });
        } else if (isLocalContentDirty && !hasCloudContentChanged) {
          heavyNovels.push({
            type: 'push_dirty',
            novelId,
            cloudRow,
            localItem,
            chapterCount: localItem.chapterCount || localItem.totalChapters || 0,
            title: localItem.title || novelId,
            isHidden: Boolean(localItem.isHidden),
          });
        } else if (!isLocalContentDirty && hasCloudContentChanged) {
          heavyNovels.push({
            type: 'pull_changed',
            novelId,
            cloudRow,
            localItem,
            chapterCount: cloudRow.chapter_count || 0,
            title: localItem.title || cloudRow.title || novelId,
            isHidden: Boolean(localItem.isHidden || cloudRow.is_hidden),
          });
        }
      }
    }

    // Sắp xếp: Truyện nhỏ trước, truyện lớn sau (theo số chương)
    heavyNovels.sort((a, b) => a.chapterCount - b.chapterCount);
    logSyncEvent({
      level: 'info',
      src: 'manual',
      evt: 'heavy_phase_started',
      count: heavyNovels.length,
    });

    const totalHeavy = heavyNovels.length;
    const newlyPulledNovels = [];

    for (let i = 0; i < totalHeavy; i++) {
      refreshSyncLock(account.scope);
      const item = heavyNovels[i];
      const taskStartTime = Date.now();
      const progressPct = totalHeavy === 0 ? 95 : 25 + Math.round(((i + 1) / totalHeavy) * 70);
      const isHidden = item.isHidden;
      const novelTitle = item.title;
      const displayTitle = isHidden ? `truyện ẩn ${i + 1}/${totalHeavy}` : `truyện [${i + 1}/${totalHeavy}]: "${novelTitle}"`;
      const displayMsg = `Đang xử lý ${displayTitle} (${progressPct}%)`;

      onProgress({
        stage: 'syncing_novels',
        current: i + 1,
        total: totalHeavy,
        percent: progressPct,
        novelTitle: isHidden ? `Truyện ẩn ${i + 1}/${totalHeavy}` : novelTitle,
        message: displayMsg,
      });

      setSyncStatus({
        state: 'syncing',
        message: isHidden ? `Đang tải truyện ẩn ${i + 1}/${totalHeavy}...` : `Đang tải truyện [${i + 1}/${totalHeavy}]: "${novelTitle}"...`,
      });

      try {
        if (item.type === 'pull_new') {
          refreshSyncLock(account.scope);
          onProgress({ stage: 'pulling_novel', novelTitle: isHidden ? `Truyện ẩn ${i + 1}/${totalHeavy}` : novelTitle, percent: progressPct, message: `Đang tải nội dung ${displayTitle} từ cloud...` });
          await pullNovelFromCloud(supabase, userId, item.cloudRow, ledger);
          refreshSyncLock(account.scope);
          pulledNovels++;
          newlyPulledNovels.push(item.novelId);
          account.assertCurrent();
          saveSyncLedger(ledger);
          logSyncEvent({
            level: 'info',
            src: 'manual',
            evt: 'novel_pull',
            novelId: item.novelId,
            count: item.chapterCount,
            ms: Date.now() - taskStartTime,
          });
          continue;
        }

        if (item.type === 'push_new') {
          onProgress({ stage: 'pushing_novel', novelTitle: isHidden ? `Truyện ẩn ${i + 1}/${totalHeavy}` : novelTitle, percent: progressPct, message: `Đang tải lên ${displayTitle} lên cloud...` });
          const novel = await getNovel(item.novelId);
          refreshSyncLock(account.scope);
          const chapters = await getChapters(item.novelId);
          
          const { blob, ext, contentType } = await compressChapters(JSON.stringify(chapters));
          refreshSyncLock(account.scope);

          if (blob.size > MAX_FILE_SIZE) {
            const mbSize = (blob.size / (1024 * 1024)).toFixed(1);
            errors.push(`Truyện "${novelTitle}" có dung lượng nén (${mbSize}MB) vượt quá 45MB. Bỏ qua truyện này.`);
            continue;
          }

          const contentPath = `${userId}/${item.novelId}${ext}`;
          refreshSyncLock(account.scope);
          const { error: uploadErr } = await supabase.storage
            .from(BUCKET_NAME)
            .upload(contentPath, blob, { upsert: true, contentType });
          refreshSyncLock(account.scope);

          if (uploadErr) {
            throw new Error(`Lỗi upload nội dung truyện: ${uploadErr.message}`);
          }

          const nowTime = Date.now();
          const { error: upsertErr } = await supabase.from('novels').upsert({
            user_id: userId,
            id: item.novelId,
            title: item.localItem.title || '',
            description: item.localItem.description || '',
            cover: novel?.coverUrl || '',
            is_hidden: Boolean(item.localItem.isHidden),
            chapter_count: chapters.length,
            content_path: contentPath,
            content_updated_at: nowTime,
            updated_at: item.localItem.updatedAt || nowTime,
            deleted_at: null,
          }, { onConflict: 'user_id,id' });

          if (upsertErr) {
            throw new Error(`Lỗi lưu thông tin truyện lên cloud: ${upsertErr.message}`);
          }

          recordContentPushed(ledger, item.novelId, nowTime);
          ledger.novels[item.novelId].lastSyncedMetaAt = item.localItem.updatedAt || nowTime;
          clearNovelDirty(item.novelId);
          account.assertCurrent();
          saveSyncLedger(ledger);
          pushedNovels++;
          logSyncEvent({
            level: 'info',
            src: 'manual',
            evt: 'novel_push',
            novelId: item.novelId,
            count: chapters.length,
            bytes: blob.size,
            ms: Date.now() - taskStartTime,
          });
          continue;
        }

        if (item.type === 'pull_master') {
          refreshSyncLock(account.scope);
          onProgress({ stage: 'pulling_novel', novelTitle: isHidden ? `Truyện ẩn ${i + 1}/${totalHeavy}` : novelTitle, percent: progressPct, message: `Đang cập nhật nội dung ${displayTitle} từ cloud...` });
          const { data: blob, error: downloadErr } = await supabase.storage
            .from(BUCKET_NAME)
            .download(item.cloudRow.content_path);
          refreshSyncLock(account.scope);
          if (downloadErr) throw downloadErr;

          refreshSyncLock(account.scope);
          const chapters = await decompressChapters(blob, item.cloudRow.content_path);
          refreshSyncLock(account.scope);
          setSyncBypassDirty(true);
          try {
            refreshSyncLock(account.scope);
    await saveChaptersBulk(chapters, { skipDirty: true });
    refreshSyncLock(account.scope);
          } finally {
            setSyncBypassDirty(false);
          }
          recordContentPulled(ledger, item.novelId, item.cloudRow.content_updated_at);
          clearNovelDirty(item.novelId);
          account.assertCurrent();
          saveSyncLedger(ledger);
          pulledNovels++;
          newlyPulledNovels.push(item.novelId);
          logSyncEvent({
            level: 'info',
            src: 'manual',
            evt: 'novel_pull',
            novelId: item.novelId,
            count: chapters.length,
            ms: Date.now() - taskStartTime,
          });
          continue;
        }

        if (item.type === 'push_master') {
          onProgress({ stage: 'pushing_novel', novelTitle: isHidden ? `Truyện ẩn ${i + 1}/${totalHeavy}` : novelTitle, percent: progressPct, message: `Đang ghi đè nội dung ${displayTitle} lên cloud...` });
          refreshSyncLock(account.scope);
          const chapters = await getChapters(item.novelId);
          
          const { blob, ext, contentType } = await compressChapters(JSON.stringify(chapters));
          refreshSyncLock(account.scope);

          if (blob.size > MAX_FILE_SIZE) {
            errors.push(`Truyện "${novelTitle}" vượt quá 45MB. Bỏ qua.`);
            continue;
          }

          const contentPath = `${userId}/${item.novelId}${ext}`;
          const { error: uploadErr } = await supabase.storage.from(BUCKET_NAME).upload(contentPath, blob, { upsert: true, contentType });
          if (uploadErr) throw new Error(`Lỗi upload nội dung truyện: ${uploadErr.message}`);

          const nowTime = Date.now();
          const { error: updateErr } = await supabase.from('novels').update({
            content_path: contentPath,
            content_updated_at: nowTime,
            chapter_count: chapters.length,
          }).eq('user_id', userId).eq('id', item.novelId);

          if (updateErr) throw new Error(`Lỗi cập nhật dòng truyện lên cloud: ${updateErr.message}`);

          recordContentPushed(ledger, item.novelId, nowTime);
          clearNovelDirty(item.novelId);
          account.assertCurrent();
          saveSyncLedger(ledger);
          pushedNovels++;
          logSyncEvent({
            level: 'info',
            src: 'manual',
            evt: 'novel_push',
            novelId: item.novelId,
            count: chapters.length,
            bytes: blob.size,
            ms: Date.now() - taskStartTime,
          });
          continue;
        }

        if (item.type === 'conflict') {
          conflicts++;
          logSyncEvent({ level: 'warn', src: 'manual', evt: 'novel_conflict', novelId: item.novelId });
          let choice = 'merge';
          if (typeof onConflictNovel === 'function') {
            let localChapterCount = item.localItem?.chapterCount || item.localItem?.totalChapters || 0;
            try {
              const localChs = await getChapters(item.novelId);
              localChapterCount = localChs.length;
            } catch {}

            choice = await onConflictNovel({
              novelId: item.novelId,
              title: novelTitle,
              localUpdatedAt: item.localItem?.updatedAt,
              cloudUpdatedAt: item.cloudRow?.content_updated_at || item.cloudRow?.updated_at,
              localChapterCount,
              cloudChapterCount: item.cloudRow?.chapter_count || 0,
            });
          }

          if (!choice || choice === 'merge') {
            refreshSyncLock(account.scope);
            const mergeResult = await mergeNovelWithCloud(supabase, userId, item.novelId, item.cloudRow, ledger);
            if (mergeResult.uploaded) {
              pushedNovels++;
            } else {
              pulledNovels++;
            }
            newlyPulledNovels.push(item.novelId);
          } else if (choice === 'local') {
            refreshSyncLock(account.scope);
          const chapters = await getChapters(item.novelId);
          
          const { blob, ext, contentType } = await compressChapters(JSON.stringify(chapters));
          refreshSyncLock(account.scope);
            const contentPath = `${userId}/${item.novelId}${ext}`;
            const { error: uploadErr } = await supabase.storage.from(BUCKET_NAME).upload(contentPath, blob, { upsert: true, contentType });
            if (uploadErr) throw new Error(`Lỗi upload giải quyết xung đột: ${uploadErr.message}`);

            const nowTime = Date.now();
            const { error: updateErr } = await supabase.from('novels').update({
              content_path: contentPath,
              content_updated_at: nowTime,
              chapter_count: chapters.length,
            }).eq('user_id', userId).eq('id', item.novelId);

            if (updateErr) throw new Error(`Lỗi cập nhật giải quyết xung đột: ${updateErr.message}`);

            ledger.novels[item.novelId] = {
              ...(ledger.novels[item.novelId] || {}),
              lastPushedContentAt: nowTime,
            };
            clearNovelDirty(item.novelId);
            account.assertCurrent();
            saveSyncLedger(ledger);
            pushedNovels++;
            logSyncEvent({
              level: 'info',
              src: 'manual',
              evt: 'novel_push',
              novelId: item.novelId,
              count: chapters.length,
              bytes: blob.size,
              ms: Date.now() - taskStartTime,
            });
          } else if (choice === 'cloud') {
            const { data: blob, error: downloadErr } = await supabase.storage
              .from(BUCKET_NAME)
              .download(item.cloudRow.content_path);
            if (downloadErr) throw downloadErr;

            refreshSyncLock(account.scope);
          const chapters = await decompressChapters(blob, item.cloudRow.content_path);
          refreshSyncLock(account.scope);
            setSyncBypassDirty(true);
            try {
              refreshSyncLock(account.scope);
    await saveChaptersBulk(chapters, { skipDirty: true });
    refreshSyncLock(account.scope);
            } finally {
              setSyncBypassDirty(false);
            }
            ledger.novels[item.novelId] = {
              ...(ledger.novels[item.novelId] || {}),
              lastPulledContentAt: item.cloudRow.content_updated_at || Date.now(),
            };
            clearNovelDirty(item.novelId);
            account.assertCurrent();
            saveSyncLedger(ledger);
            pulledNovels++;
            newlyPulledNovels.push(item.novelId);
            logSyncEvent({
              level: 'info',
              src: 'manual',
              evt: 'novel_pull',
              novelId: item.novelId,
              count: chapters.length,
              ms: Date.now() - taskStartTime,
            });
          }
          continue;
        }

        if (item.type === 'push_dirty') {
          refreshSyncLock(account.scope);
          const chapters = await getChapters(item.novelId);
          
          const { blob, ext, contentType } = await compressChapters(JSON.stringify(chapters));
          refreshSyncLock(account.scope);
          if (blob.size > MAX_FILE_SIZE) {
            errors.push(`Truyện "${novelTitle}" vượt quá 45MB. Bỏ qua.`);
            continue;
          }
          const contentPath = `${userId}/${item.novelId}${ext}`;
          const { error: uploadErr } = await supabase.storage.from(BUCKET_NAME).upload(contentPath, blob, { upsert: true, contentType });
          if (uploadErr) throw new Error(`Lỗi upload nội dung truyện: ${uploadErr.message}`);

          const nowTime = Date.now();
          const { error: updateErr } = await supabase.from('novels').update({
            content_path: contentPath,
            content_updated_at: nowTime,
            chapter_count: chapters.length,
          }).eq('user_id', userId).eq('id', item.novelId);

          if (updateErr) throw new Error(`Lỗi cập nhật dòng truyện lên cloud: ${updateErr.message}`);

          recordContentPushed(ledger, item.novelId, nowTime);
          clearNovelDirty(item.novelId);
          account.assertCurrent();
          saveSyncLedger(ledger);
          pushedNovels++;
          logSyncEvent({
            level: 'info',
            src: 'manual',
            evt: 'novel_push',
            novelId: item.novelId,
            count: chapters.length,
            bytes: blob.size,
            ms: Date.now() - taskStartTime,
          });
          continue;
        }

        if (item.type === 'pull_changed') {
          refreshSyncLock(account.scope);
          const { data: blob, error: downloadErr } = await supabase.storage
            .from(BUCKET_NAME)
            .download(item.cloudRow.content_path);
          refreshSyncLock(account.scope);
          if (downloadErr) throw downloadErr;

          refreshSyncLock(account.scope);
          const chapters = await decompressChapters(blob, item.cloudRow.content_path);
          refreshSyncLock(account.scope);
          setSyncBypassDirty(true);
          try {
            refreshSyncLock(account.scope);
    await saveChaptersBulk(chapters, { skipDirty: true });
    refreshSyncLock(account.scope);
          } finally {
            setSyncBypassDirty(false);
          }
          recordContentPulled(ledger, item.novelId, item.cloudRow.content_updated_at);
          clearNovelDirty(item.novelId);
          account.assertCurrent();
          saveSyncLedger(ledger);
          pulledNovels++;
          newlyPulledNovels.push(item.novelId);
          logSyncEvent({
            level: 'info',
            src: 'manual',
            evt: 'novel_pull',
            novelId: item.novelId,
            count: chapters.length,
            ms: Date.now() - taskStartTime,
          });
          continue;
        }
      } catch (err) {
        console.warn(`Lỗi khi xử lý truyện "${novelTitle}":`, err);
        errors.push(`Truyện "${novelTitle}": ${err.message || 'Lỗi không xác định'}`);
      } finally {
        refreshSyncLock(account.scope);
      }
    }

    // Lượt bổ sung: Đồng bộ lại tiến độ đọc cho các truyện vừa kéo về ở giai đoạn nặng
    if (newlyPulledNovels.length > 0) {
      onProgress({ stage: 'syncing_progress_supplementary', percent: 98, message: 'Đang hoàn tất tiến độ đọc...' });
      try {
        const suppRes = await syncReadingProgress(supabase, userId, newlyPulledNovels, { mode });
        if (suppRes) {
          progressPulled += suppRes.progressPulled || 0;
          progressPushed += suppRes.progressPushed || 0;
        }
      } catch (err) {
        errors.push(`Lỗi đồng bộ tiến độ đọc bổ sung: ${err.message}`);
      }
    }

    logSyncEvent({
      level: 'info',
      src: 'manual',
      evt: 'heavy_phase_completed',
      ms: Date.now() - heavyStartTime,
      count: heavyNovels.length,
    });

    account.assertCurrent();
    // Lưu sổ đồng bộ hoàn tất: CHỈ ĐẶT lastSyncedAt KHI errors.length === 0
    if (cultivationRes.conflict || (cultivationRes.skipped && getActiveProfile() === 'real')) {
      errors.push(cultivationRes.conflict
        ? 'Xung đột tu vi chưa được giải quyết. Bản tu vi trên máy vẫn được giữ.'
        : cultivationRes.reason === 'legacy_review_required'
          ? 'Hãy xử lý bản tu vi cũ trong mục Khôi phục tu vi trước khi đồng bộ tu vi.'
          : 'Chưa thể xác nhận đồng bộ tu vi. Vui lòng thử lại.');
    }
    const isAllSuccess = errors.length === 0;
    if (isAllSuccess) {
      ledger.lastSyncedAt = Date.now();
      recordSyncSuccess();
      setSyncStatus({ state: 'idle', message: 'Đã đồng bộ', lastSyncedAt: ledger.lastSyncedAt });
      logSyncEvent({
        level: 'info',
        src: 'manual',
        evt: 'sync_completed',
        ms: Date.now() - syncStartTime,
        count: pushedNovels + pulledNovels,
      });
    } else {
      recordSyncFailure(errors);
      setSyncStatus({ state: 'error', message: errors[0] });
      logSyncEvent({
        level: 'error',
        src: 'manual',
        evt: 'sync_failed',
        code: classifyErrorCode(errors[0]),
        msg: errors[0],
        ms: Date.now() - syncStartTime,
      });
    }
    account.assertCurrent();
    saveSyncLedger(ledger);

    // Phát tín hiệu Realtime nếu có dữ liệu vừa được đẩy lên cloud
    const pushedScopes = new Set();
    if (pushedNovels > 0) {
      pushedScopes.add('content');
      pushedScopes.add('library');
    }
    if (progressPushed > 0) {
      pushedScopes.add('progress');
    }
    if (cultivationRes?.pushedToCloud) {
      pushedScopes.add('cultivation');
    }
    if (settingsRes?.pushed || vaultRes?.pushed) {
      pushedScopes.add('settings');
    }
    if (pushedScopes.size > 0) {
      notifyOtherDevices(Array.from(pushedScopes));
    }

    try {
      const { reconcileLibraryChapterCounts } = await import('../db.js');
      await reconcileLibraryChapterCounts();
    } catch {}

    return {
      success: isAllSuccess,
      cultivationConflict: Boolean(cultivationRes.conflict),
      pushedNovels,
      pulledNovels,
      progressPushed,
      progressPulled,
      conflicts,
      duplicateSkipped,
      localOnlySkipped,
      errors,
      cultivationUpdatedFromCloud: Boolean(cultivationRes?.updatedFromCloud),
      cultivationPushedToCloud: Boolean(cultivationRes?.pushedToCloud),
      lastSyncedAt: ledger.lastSyncedAt || 0,
    };
  } finally {
    releaseSyncLock(account.scope);
  }
}
