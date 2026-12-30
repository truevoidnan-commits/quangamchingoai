import { safeJourneyState, ownsProgress } from '../quyHu.js';
import {
  logSyncEvent,
  recordSyncSuccess,
  recordSyncFailure,
  classifyErrorCode,
} from './syncLog.js';
import { setSyncStatus } from './autoSync.js';
import { notifyOtherDevices } from './realtimeSignal.js';
import { supabase } from '../supabaseClient.js';
import { combineText, sameStructure, validateResolution } from './chapterTextMerge.js';
import { mergeChapterSets } from './chapterMerge.js';
import { NovelSnapshotError, snapshotDownloadFailure, createNovelSyncDiagnostic, addNovelContentComparison } from './novelSyncDiagnostics.js';

import {
  getLatestSyncLedger,
  needsLedgerAccountConfirmation,
  getLatestNovelConflictWarning,
  rememberNovelConflict,
  clearNovelConflictWarning,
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
  getNovelContentSnapshot,
  applySyncedNovelContent,
  acknowledgeSyncedNovelContent,
  applyNovelSourceMetadata,
  saveNovel,
  deleteNovelDB,
} from '../db.js';
import { parseNovelSourceUrl } from '../novelSourceUrl.js';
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
    const backupKey = `tcl_cultivation_backup_${ts}`;
    localStorage.setItem(backupKey, JSON.stringify(state));

    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('tcl_cultivation_backup_')) {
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
  const isFirstSync = needsLedgerAccountConfirmation(ledger) ||
    (!ledger?.lastSyncedAt && Object.keys(ledger?.novels || {}).length === 0 && !ledger?.cultivation?.lastSyncedRev);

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
  const client = customSupabase || supabase;
  if (!client || !client.auth) return { updated: false, reason: 'no_client' };

  let session = null;
  try {
    const { data } = await client.auth.getSession();
    session = data?.session;
  } catch {
    return { updated: false, reason: 'auth_error' };
  }
  if (!session?.user) return { updated: false, reason: 'not_logged_in' };
  if (getActiveProfile() !== 'real') return { updated: false, reason: 'sandbox_profile' };

  const userId = session.user.id;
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
      saveReadingProgress(novelId, localProg);
    }

    const cloudItem = cloudMap.get(novelId);
    const localUpdatedAt = localProg?.updatedAt || 0;
    const cloudUpdatedAt = cloudItem?.updated_at || 0;

    // 4. Chế độ cloud_master: chỉ ghi đè tiến độ local khi cloud có dòng cho truyện đó; nếu cloud không có dòng thì GIỮ tiến độ local
    if (options.mode === 'cloud_master') {
      if (cloudItem && cloudItem.data && cloudItem.data.chapterId) {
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
  if (!ownsProgress(state,userId)) return { status:'ERROR', code:'QUY_HU_OWNER_MISMATCH' };
  if (!safeJourneyState(state)) return { status:'ERROR', code:'INVALID_QUY_HU_STATE' };
  const payloadState = { ...state, __meta: { pendingSeconds: pendingSeconds || 0 } };
  const now = Date.now();

  try {
    const { data, error } = await supabase.rpc('sync_cultivation_occ', {
      p_expected_rev: typeof expectedRev === 'number' ? expectedRev : 0,
      p_state: payloadState,
      p_updated_at: now,
      p_device_id: deviceId || getDeviceId(),
      p_idempotency_key: key,
      p_request_fingerprint: requestFingerprint,
    });

    if (error) {
      return {
        status: 'ERROR',
        code: error.code || 'RPC_ERROR',
        message: error.message || 'Lỗi khi gọi RPC sync_cultivation_occ',
        details: error,
      };
    }

    return data || { status: 'ERROR', code: 'EMPTY_RESPONSE', message: 'RPC không trả về dữ liệu' };
  } catch (err) {
    return {
      status: 'ERROR',
      code: 'NETWORK_OR_EXCEPTION',
      message: err.message,
    };
  }
}

// Only a conversion performed on the last synced snapshot can be discarded automatically.
export function canAdoptLegacyPhoiConversion(local, cloud, ledger) {
  const receipt = local?.thienDaoPhoiLegacyConversion;
  const peerReceipt = cloud?.state?.thienDaoPhoiLegacyConversion;
  const cloudRev = ledger?.lastSyncedRev || 0;
  const localSeq = ledger?.lastSyncedLocalSeq ?? cloudRev;
  return Boolean(receipt?.id && peerReceipt?.id && receipt.id !== peerReceipt.id && cloud.rev > cloudRev
    && local._seq === receipt.localSeq && receipt.localSeq === localSeq + 1);
}

/**
 * Hòa giải pending cultivation request trước khi pull hoặc push
 * Đảm bảo: nếu có request đang dở dang (do rớt mạng hoặc crash trang),
 * client phải xác định chính xác trạng thái trên Cloud trước khi fast-forward hay ghi đè.
 */
export async function reconcilePendingCultivationRequest(supabase, userId) {
  if (!supabase || !userId) return { hasPending: false };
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

    const ledger = await getLatestSyncLedger(userId);

    if (occRes.status === 'SUCCESS') {
      clearPendingCultivationRequest();
      const committedRev = occRes.rev || occRes.committed_rev;
      const now = Date.now();
      ledger.cultivation = {
        ...ledger.cultivation,
        lastSyncedRev: committedRev,
        lastSyncedLocalSeq: pendingReq.sentLocalSeq,
        lastSyncedPending: pendingReq.sentPendingSeconds,
        lastCloudUpdatedAt: now,
        conflictPending: false,
      };
      await saveSyncLedger(ledger, userId);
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
          await saveSyncLedger(ledger, userId);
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
      if (canAdoptLegacyPhoiConversion(currentLocal, occRes.current_cloud, ledger.cultivation)) {
        return { hasPending: true, reconciled: true, committed: false };
      }
      backupCultivationState(currentLocal);
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      await saveSyncLedger(ledger, userId);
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
    return { hasPending: true, reconciled: false, networkError: true, error: err.message };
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

  // 0. Hòa giải pending request nếu tồn tại trước khi thực hiện kéo/đẩy
  if (getPendingCultivationRequest()) {
    const recRes = await reconcilePendingCultivationRequest(supabase, userId);
    if (!recRes.reconciled) {
      return { skipped: true, reason: 'pending_request_unreconciled' };
    }
    if (recRes.conflict) {
      return { skipped: true, conflict: true, currentCloudRev: recRes.currentCloudRev };
    }
    if (recRes.committed) {
      const freshLedger = await getLatestSyncLedger(userId);
      if (passedLedger) {
        Object.assign(passedLedger, freshLedger);
      }
      return { pushedToCloud: true, rev: recRes.rev, reconciled: true };
    }
  }

  const { data: cloudCultivation, error: fetchErr } = await supabase
    .from('cultivation')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (getActiveProfile() !== 'real') return { skipped: true, reason: 'Sandbox profile never synced' };
  const ledger = passedLedger || await getLatestSyncLedger(userId);
  const localState = getCultivationState('real');
  if (!safeJourneyState(localState) || !safeJourneyState(cloudCultivation?.state)) return { skipped:true, reason:'invalid_quy_hu' };
  if (!ownsProgress(localState,userId) || !ownsProgress(cloudCultivation?.state,userId)) {
    return { skipped:true, reason:'quy_hu_owner' };
  }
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


  const localPending = getLocalPendingSeconds();

  const applyCloudCultivation = async (cloudItem) => {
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

    } else {
      syncedPending = lastSyncedPending;
    }

    storeCultivationPull(cloudState, localPending === lastSyncedPending ? cloudPending : undefined);
    clearCultivationConflictState();

    ledger.cultivation = {
      lastSyncedRev: cloudItem.rev || 0,
      lastSyncedLocalSeq: cloudState._seq,
      lastSyncedPending: syncedPending,
      lastCloudUpdatedAt: cloudItem.updated_at || Date.now(),
      conflictPending: false,
    };
    await saveSyncLedger(ledger, userId);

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
    const cloudRebirthId = cloudCultivation?.state?.linhTangRebirthId;
    if (overrideExpectedRev !== null && cloudRev > lastSyncedRev && cloudRebirthId
      && cloudRebirthId !== localState.linhTangRebirthId) {
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      await saveSyncLedger(ledger, userId);
      backupCultivationState(localState);
      setCultivationConflictState({ local: localState, cloud: cloudCultivation, detectedAt: Date.now() });
      return { conflict: true, skipped: true, reason: 'linh_tang_rebirth_requires_reconciliation' };
    }

    const cloudReceipt = cloudCultivation?.state?.thienDaoPhoiLegacyConversion;
    if (cloudReceipt && cloudReceipt.id !== localState.thienDaoPhoiLegacyConversion?.id) {
      if (canAdoptLegacyPhoiConversion(getCultivationState('real'), cloudCultivation, ledger.cultivation)) {
        await applyCloudCultivation(cloudCultivation);
        return { updatedFromCloud: true };
      }
      return { conflict: true, skipped: true, reason: 'legacy_phoi_snapshot_requires_reconciliation' };
    }

    let pendingReq = getPendingCultivationRequest();

    // Nếu đã có pendingReq từ trước và không bị override thì tái sử dụng nguyên vẹn:
    // cùng idempotencyKey, cùng expectedRev, cùng sentLocalSeq, cùng sentPendingSeconds, cùng payloadState
    let inFlightSnapshot;
    if (pendingReq && overrideExpectedRev === null) {
      inFlightSnapshot = pendingReq;
    } else {
      const pendingSeconds = getLocalPendingSeconds();
      const sentLocalSeq = typeof localState._seq === 'number' ? localState._seq : (localState._rev || 0);
      const expectedRev = overrideExpectedRev !== null ? overrideExpectedRev : lastSyncedRev;

      inFlightSnapshot = {
        idempotencyKey: 'req_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9),
        expectedRev,
        sentLocalSeq,
        sentPendingSeconds: pendingSeconds,
        // Đóng băng bất biến payloadState
        payloadState: JSON.parse(JSON.stringify(localState)),
        createdAt: Date.now(),
      };
      savePendingCultivationRequest(inFlightSnapshot);
    }

    const occRes = await commitCultivationOCC(supabase, userId, {
      expectedRev: inFlightSnapshot.expectedRev,
      state: inFlightSnapshot.payloadState,
      pendingSeconds: inFlightSnapshot.sentPendingSeconds,
      deviceId: getDeviceId(),
      idempotencyKey: inFlightSnapshot.idempotencyKey,
    });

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
      await saveSyncLedger(ledger, userId);
      clearCultivationConflictState();

      // Kiểm tra: nếu là Idempotent Replay và Cloud đã có revision mới hơn từ thiết bị khác:
      if (occRes.idempotent_replay && occRes.current_cloud_rev && occRes.current_cloud_rev > committedRev) {
        const currentLocal = getCultivationState();
        const currentSeq = typeof currentLocal?._seq === 'number' ? currentLocal._seq : (currentLocal?._rev || 0);
        if (currentSeq > inFlightSnapshot.sentLocalSeq) {
          // Local có thay đổi mới phát sinh, đồng thời Cloud đã tiến lên revision mới hơn -> XUNG ĐỘT
          if (!ledger.cultivation) ledger.cultivation = {};
          ledger.cultivation.conflictPending = true;
          await saveSyncLedger(ledger, userId);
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
      if (canAdoptLegacyPhoiConversion(getCultivationState('real'), occRes.current_cloud, ledger.cultivation)) {
        return { skipped: true, retry: true };
      }
      backupCultivationState(localState);
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      await saveSyncLedger(ledger, userId);
      setCultivationConflictState({
        local: localState,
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
      if ((localState.thienDaoPhoiLegacyConversion || localState.linhTangRebirthId || localState.realm === 'quy_hu' || localState.quyHuEntry > 0) && cloudRev < lastSyncedRev) {
        return { skipped: true, reason: 'cloud_not_newer' };
      }
      await applyCloudCultivation(cloudCultivation);
      return { updatedFromCloud: true };
    }
    return { noop: true };
  }

  if (mode === 'local_master') {
    return pushLocalCultivation(cloudRev);
  }

  // Máy hoàn toàn trống mà cloud có -> lấy cloud
  const isLocalEmpty = !localState || (localRev === 0 && (localState.totalExp || 0) === 0);
  if (isLocalEmpty && cloudCultivation && (cloudRev > 0 || (cloudCultivation.state?.totalExp || 0) > 0)) {
    await applyCloudCultivation(cloudCultivation);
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

  if (canAdoptLegacyPhoiConversion(localState, cloudCultivation, ledger.cultivation)) {
    await applyCloudCultivation(cloudCultivation);
    return { updatedFromCloud: true };
  }

  const isLocalRevChanged = localSeq > lastSyncedLocalSeq;
  const isLocalPendingChanged = localPending !== lastSyncedPending;
  const isLocalChanged = isLocalRevChanged || isLocalPendingChanged;

  if (isCloudRevChanged && isLocalRevChanged) {
    // CẢ HAI CÙNG ĐỔI -> Hộp thoại chọn bản (mặc định 'skip' nếu không có handler)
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

    if (choice === 'cloud') {
      await applyCloudCultivation(cloudCultivation);
      return { updatedFromCloud: true, conflictResolved: true };
    } else if (choice === 'local') {
      // Người dùng chọn "Giữ bản trên máy này": Gửi expected_rev = cloudRev (Cloud rev mới nhất vừa hiển thị)!
      const res = await pushLocalCultivation(cloudRev);
      return { ...res, conflictResolved: !res.skipped && !res.conflict };
    } else {
      // Mặc định 'skip', lưu conflict state
      backupCultivationState(localState);
      if (!ledger.cultivation) ledger.cultivation = {};
      ledger.cultivation.conflictPending = true;
      await saveSyncLedger(ledger, userId);
      setCultivationConflictState({
        local: localState,
        cloud: cloudCultivation,
        detectedAt: Date.now(),
      });
      return { skipped: true, conflict: true };
    }
  }

  if (isCloudChanged && !isLocalChanged) {
    await applyCloudCultivation(cloudCultivation);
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
    return pushLocalCultivation();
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
  const novelId = cloudRow.id;
  const result = await mergeNovelWithCloud(supabase, userId, novelId, cloudRow, ledger, { allowUpload: false });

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
    await saveNovel({
      id: cloudRow.id,
      title: cloudRow.title,
      description: description || '',
      coverUrl: coverUrl || '',
      isHidden: Boolean(isHidden),
      chapterCount: result.merged,
      totalChapters: result.merged,
      updatedAt: cloudRow.updated_at,
    }, { skipDirty: true });

    await syncNovelSourceMetadata(supabase, userId, cloudRow, { pullOnly: true });

    addToLibrary({
      id: cloudRow.id,
      title: cloudRow.title,
      description: description || '',
      coverThumb,
      isHidden: Boolean(isHidden),
      chapterCount: result.merged,
      totalChapters: result.merged,
      updatedAt: cloudRow.updated_at,
    });
  } finally {
    setSyncBypassDirty(false);
  }

  const currentLedger = ledger || await getLatestSyncLedger(userId);
  currentLedger.novels[novelId].lastSyncedMetaAt = cloudRow.updated_at;
  await saveSyncLedger(currentLedger, userId);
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

const versionedContentName = /\.([0-9a-f-]{36})\.([0-9a-f]{64})\.(?:json\.gz|zip)$/;

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function chapterFingerprint({ id, title, content, updatedAt }) {
  return sha256(new TextEncoder().encode(JSON.stringify([id, title, content, updatedAt ?? null])));
}

function validateChapters(chapters, novelId) {
  const ids = new Set();
  for (const chapter of chapters) {
    if (typeof chapter?.id !== 'string' || !chapter.id || ids.has(chapter.id) ||
        chapter.novelId !== novelId || typeof chapter.title !== 'string' ||
        typeof chapter.content !== 'string' || !Number.isFinite(chapter.order)) {
      throw new NovelSnapshotError('invalid_payload', `Định danh, thứ tự hoặc nội dung chương không hợp lệ (${novelId}).`);
    }
    ids.add(chapter.id);
  }
  return ids;
}

async function downloadVerifiedNovelContent(supabase, userId, cloudRow, { historical = false } = {}) {
  const { id: novelId, content_path: storedPath, chapter_count: storedCount } = cloudRow;
  const contentPath = storedPath || `${userId}/${novelId}.json.gz`;
  const expectedCount = storedCount == null ? NaN : Number(storedCount);
  const version = contentPath.match(versionedContentName);
  if (historical ? !version : !Number.isSafeInteger(expectedCount) || expectedCount < 0) {
    throw new NovelSnapshotError(historical ? 'invalid_path' : 'invalid_payload',
      `Metadata số chương Cloud không hợp lệ (${novelId}).`);
  }

  const { data: blob, error } = await supabase.storage.from(BUCKET_NAME)
    .download(contentPath, {}, { cache: 'no-store' });
  if (error) {
    if (!storedPath && expectedCount === 0 && isStorageNotFoundError(error)) return { chapters: [], deletions: new Map() };
    throw new NovelSnapshotError(snapshotDownloadFailure(error),
      `Lỗi tải nội dung Cloud (${contentPath}): ${error.message || error}`);
  }
  if (!blob) throw new NovelSnapshotError('file_not_found', `Thiếu file nội dung Cloud (${contentPath}).`);
  if (version && await sha256(await blob.arrayBuffer()) !== version[2]) {
    throw new NovelSnapshotError('checksum_mismatch', `Checksum nội dung Cloud không khớp (${contentPath}).`);
  }
  let payload;
  try {
    payload = await decompressChapters(blob, contentPath);
  } catch (cause) {
    throw new NovelSnapshotError(cause instanceof SyntaxError ? 'invalid_payload' : 'decompression_failed',
      `Lỗi giải nén nội dung truyện từ Cloud (${contentPath}).`, { cause });
  }
  const usesDeletions = version && payload?.format === 1 && Array.isArray(payload.deletions);
  const chapters = usesDeletions ? payload.chapters : payload;
  if (!Array.isArray(chapters) || (!historical && chapters.length !== expectedCount)) {
    throw new NovelSnapshotError(version && payload?.format === 1 && Array.isArray(payload.chapters) && !Array.isArray(payload.deletions)
      ? 'invalid_tombstone' : 'invalid_payload',
    `Nội dung Cloud (${contentPath}) có ${chapters?.length ?? '?'} chương, metadata ghi ${expectedCount}.`);
  }

  const ids = validateChapters(chapters, novelId);
  const deletions = new Map();
  for (const entry of usesDeletions ? payload.deletions : []) {
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new NovelSnapshotError('invalid_tombstone', 'Dữ liệu xóa chương Cloud không hợp lệ.');
    }
    const [id, hash] = entry;
    if (typeof id !== 'string' || !id || ids.has(id) || deletions.has(id) ||
        typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) {
      throw new NovelSnapshotError('invalid_tombstone', 'Định danh hoặc checksum chương đã xóa không hợp lệ.');
    }
    deletions.set(id, hash);
  }
  return { chapters, deletions };
}

async function fetchNovelContentRow(client, userId, novelId) {
  const { data, error } = await client.from('novels')
    .select('id, user_id, title, chapter_count, content_path, content_updated_at, updated_at, deleted_at')
    .eq('user_id', userId).eq('id', novelId);
  if (error) throw error;
  if (!Array.isArray(data) || data.length > 1) throw new Error('Không xác minh được phiên bản truyện Cloud.');
  return data[0] || null;
}

const contentFields = ['content_path', 'content_updated_at', 'chapter_count', 'deleted_at'];

function sameContentVersion(first, second) {
  return Boolean(first) === Boolean(second) &&
    contentFields.every(field => (first?.[field] ?? null) === (second?.[field] ?? null));
}

function sameChapter(first, second, { ignoreLineEndings = false } = {}) {
  if (ignoreLineEndings && !sameChapterText(first, second)) return false;
  const keys = new Set([...Object.keys(first), ...Object.keys(second)]);
  if (ignoreLineEndings) {
    keys.delete('title');
    keys.delete('content');
  }
  return [...keys].every(key => JSON.stringify(first[key]) === JSON.stringify(second[key]));
}

function sameChapterText(first, second) {
  const normalized = value => typeof value === 'string' ? value.replaceAll('\r\n', '\n') : value;
  return Boolean(first && second) &&
    normalized(first.title) === normalized(second.title) &&
    normalized(first.content) === normalized(second.content);
}

async function reconcileChapterDeletions(local, cloud, dirty, conflicts, getBase) {
  if (!local.deletions.length && dirty?.reason === 'chapter_delete') {
    throw new NovelSnapshotError('missing_deletion_id', 'Thiếu định danh của chương đã xóa trước khi đồng bộ.');
  }
  const deleted = new Map(cloud.deletions);
  const localById = new Map(local.chapters.map(chapter => [chapter.id, chapter]));
  const cloudById = new Map(cloud.chapters.map(chapter => [chapter.id, chapter]));
  for (const entry of local.deletions) {
    if (localById.has(entry.id)) {
      throw new NovelSnapshotError('invalid_tombstone', `Chương đã xóa xuất hiện lại trên máy (${entry.id}).`);
    }
    const hash = await chapterFingerprint(entry);
    if (deleted.has(entry.id) && deleted.get(entry.id) !== hash) {
      conflicts.set(entry.id, 'delete');
    }
    deleted.set(entry.id, hash);
  }
  for (const [id, hash] of deleted) {
    for (const chapter of [localById.get(id), cloudById.get(id)]) {
      if (!chapter) continue;
      // The existing tombstone fingerprint omits order and extra labels.
      // Do not delete a surviving structural edit relative to a verified base.
      const original = (await getBase()).chapters?.get(id);
      if ((original && !sameStructure(original, chapter)) || await chapterFingerprint(chapter) !== hash) {
        conflicts.set(id, 'delete');
      }
    }
  }
  return deleted;
}

async function verifiedChapterBase(client, userId, novelId, path, cloudRow, cloud) {
  const prefix = `${userId}/${novelId}.`;
  if (path == null || path === '') return { status: 'missing_path' };
  if (path === `${prefix}json.gz` || path === `${prefix}zip`) return { status: 'legacy_path' };
  if (typeof path !== 'string' || !path.startsWith(prefix) ||
      path.match(versionedContentName)?.index !== prefix.length - 1) return { status: 'invalid_path' };
  try {
    const base = path === cloudRow?.content_path ? cloud :
      await downloadVerifiedNovelContent(client, userId, { id: novelId, content_path: path }, { historical: true });
    return { status: 'verified', chapters: new Map(base.chapters.map(chapter => [chapter.id, chapter])) };
  } catch (error) {
    return { status: error instanceof NovelSnapshotError ? error.code : snapshotDownloadFailure(error) };
  }
}

function reconcileChapterText(local, cloudById, base, conflicts) {
  return local.map(chapter => {
    const remote = cloudById.get(chapter.id);
    if (!remote) return chapter;
    const common = base?.get(chapter.id);
    if (!sameStructure(chapter, remote)) {
      // Order and extra labels must not be overwritten by a text-only edit.
      if (common && (sameStructure(chapter, common) || sameStructure(remote, common))) {
        const structure = sameStructure(chapter, common) ? remote : chapter;
        const align = value => ({ ...value, order: structure.order,
          isExtra: structure.isExtra, extraLabel: structure.extraLabel });
        const merged = combineText(align(common), align(chapter), align(remote));
        if (merged) return merged;
      }
      conflicts.set(chapter.id, common ? 'edit' : 'unknown');
      return chapter;
    }
    // Keep the published spelling/line endings for equivalent text.
    if (sameChapterText(chapter, remote)) {
      if (chapter.title !== remote.title || chapter.content !== remote.content) return remote;
      const equivalent = { ...remote, ...chapter, title: remote.title, content: remote.content };
      if ((Number(remote.updatedAt) || 0) > (Number(chapter.updatedAt) || 0)) equivalent.updatedAt = remote.updatedAt;
      return equivalent;
    }
    if (sameChapterText(chapter, common)) return remote;
    if (sameChapterText(remote, common)) return chapter;
    const combined = combineText(common, chapter, remote);
    if (combined) return combined;
    conflicts.set(chapter.id, common ? 'edit' : 'unknown');
    return chapter;
  });
}

function independentCloudChapters(local, cloud, base, conflicts) {
  const signature = chapter => JSON.stringify([chapter.title.trim().replaceAll('\r\n', '\n'),
    chapter.content.trim().replaceAll('\r\n', '\n')]);
  const ids = new Set(local.map(chapter => chapter.id));
  const signatures = new Set(local.map(signature));
  const cloudSignatures = new Set();
  const duplicateSignatures = new Set();
  for (const chapter of cloud) {
    const text = signature(chapter);
    if (cloudSignatures.has(text)) duplicateSignatures.add(text);
    cloudSignatures.add(text);
  }
  const occupiedOrders = new Set(local.map(chapter => chapter.order));
  let lastOrder = local.reduce((max, chapter) => Math.max(max, chapter.order), -1);
  lastOrder = cloud.reduce((max, chapter) => Math.max(max, chapter.order), lastOrder);
  const additions = [];
  for (const chapter of cloud) {
    const text = signature(chapter);
    if (ids.has(chapter.id) || signatures.has(text) || duplicateSignatures.has(text) ||
        base?.has(chapter.id) || conflicts.has(chapter.id)) continue;
    const order = occupiedOrders.has(chapter.order) ? ++lastOrder : chapter.order;
    occupiedOrders.add(order);
    signatures.add(text);
    additions.push({ ...chapter, order });
  }
  return additions;
}

async function analyzeNovelMerge(local, cloud, novelId, dirty, getBase, preferLocalOnTie, review) {
  const localIds = new Set(local.chapters.map(chapter => chapter.id));
  if (['unknown', 'backup_restore', 'snapshot_restore'].includes(dirty?.reason) && !local.deletions.length &&
      cloud.chapters.some(chapter => !localIds.has(chapter.id))) {
    throw new NovelSnapshotError('ambiguous_deletion', 'Không đủ thông tin để phân biệt chương thiếu và chương đã xóa trên máy.');
  }
  const conflicts = new Map();
  const deletions = await reconcileChapterDeletions(local, cloud, dirty, conflicts, getBase);
  const retained = cloud.chapters.filter(chapter => !deletions.has(chapter.id));
  const localRetained = local.chapters.filter(chapter => !deletions.has(chapter.id));
  const cloudById = new Map(cloud.chapters.map(chapter => [chapter.id, chapter]));
  const needsBase = localRetained.some(chapter =>
    cloudById.has(chapter.id) && (!sameChapterText(chapter, cloudById.get(chapter.id)) ||
      !sameStructure(chapter, cloudById.get(chapter.id))));
  const base = needsBase ? await getBase() : null;
  const reconciled = reconcileChapterText(localRetained, cloudById, base?.chapters, conflicts);
  if (review) {
    const { plan, userId, lastPath, cloudPath } = review;
    const choices = validateResolution(plan, userId, novelId, lastPath, cloudPath, localRetained, cloudById, conflicts);
    for (const [index, chapter] of reconciled.entries()) {
      if (choices.get(chapter.id) === 'cloud') reconciled[index] = cloudById.get(chapter.id);
    }
    conflicts.clear();
  }
  const reconciledById = new Map(reconciled.map(chapter => [chapter.id, chapter]));
  const result = mergeChapterSets(
    reconciled, retained.map(chapter => reconciledById.get(chapter.id) ?? chapter), { preferLocalOnTie },
  );
  const mergedIds = validateChapters(result.merged, novelId);
  for (const chapter of [...retained, ...localRetained]) {
    if (!mergedIds.has(chapter.id)) conflicts.set(chapter.id, 'identity');
  }
  return { ...result, conflicts, deletions, retained, localRetained, cloudById };
}

export async function readNovelDiagnosticHistory(file, expectedHash, novelId) {
  if (!file || !/\.(?:json\.gz|zip)$/i.test(file.name) || file.size > MAX_FILE_SIZE) {
    throw new Error('Chọn tệp .json.gz hoặc .zip của bản sao, tối đa 45 MB.');
  }
  const checksum = expectedHash.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(checksum) || await sha256(await file.arrayBuffer()) !== checksum) {
    throw new Error('SHA-256 của tệp lịch sử không khớp manifest.');
  }
  const payload = await decompressChapters(file, file.name.toLowerCase());
  const chapters = Array.isArray(payload) ? payload : payload?.format === 1 ? payload.chapters : null;
  if (!Array.isArray(chapters) || !chapters.length) throw new Error('Tệp lịch sử không có danh sách chương hợp lệ.');
  validateChapters(chapters, novelId);
  return { sha256: checksum, chapters: new Map(chapters.map(chapter => [chapter.id, chapter])) };
}

export async function inspectNovelSync(client, userId, novelId, title, { history, compareBodies = false, onReview } = {}) {
  const details = { novelId, title };
  try {
    const lastPath = (await getLatestSyncLedger(userId)).novels?.[novelId]?.lastSyncedContentPath;
    const dirty = getDirtyNovels()[novelId];
    details.local = await getNovelContentSnapshot(novelId);
    validateChapters(details.local.chapters, novelId);
    details.cloudRow = await fetchNovelContentRow(client, userId, novelId);
    if (!details.cloudRow || details.cloudRow.deleted_at) {
      return createNovelSyncDiagnostic({ ...details, issue: 'cloud_unavailable' });
    }
    details.cloud = await downloadVerifiedNovelContent(client, userId, details.cloudRow);
    details.base = await verifiedChapterBase(client, userId, novelId, lastPath, details.cloudRow, details.cloud);
    let conflicts;
    let mergeIssue = null;
    try {
      ({ conflicts } = await analyzeNovelMerge(details.local, details.cloud, novelId, dirty, () => details.base, true));
    } catch (error) {
      if (!(error instanceof NovelSnapshotError) || !compareBodies ||
          !['ambiguous_deletion', 'missing_deletion_id'].includes(error.code)) throw error;
      mergeIssue = error.code;
    }
    const latest = await fetchNovelContentRow(client, userId, novelId);
    if (!sameContentVersion(details.cloudRow, latest)) {
      return createNovelSyncDiagnostic({ ...details, issue: 'snapshot_changed' });
    }
    const report = createNovelSyncDiagnostic({ ...details, conflicts,
      issue: versionedContentName.test(lastPath || '') && !versionedContentName.test(details.cloudRow.content_path || '')
        ? 'cloud_reverted' : mergeIssue });
    if (!compareBodies) return report;
    const comparison = await addNovelContentComparison(report, { ...details, conflicts, history });
    const [cloudAfter, localAfter] = await Promise.all([
      fetchNovelContentRow(client, userId, novelId), getNovelContentSnapshot(novelId),
    ]);
    const currentDirty = getDirtyNovels()[novelId];
    const currentPath = (await getLatestSyncLedger(userId)).novels?.[novelId]?.lastSyncedContentPath;
    if (!sameContentVersion(details.cloudRow, cloudAfter) || currentPath !== lastPath ||
        dirty?.t !== currentDirty?.t || dirty?.reason !== currentDirty?.reason ||
        JSON.stringify(details.local) !== JSON.stringify(localAfter)) {
      return createNovelSyncDiagnostic({ ...details, issue: 'snapshot_changed' });
    }
    // Keep raw chapter bodies out of diagnostics, logs and JSON exports.
    if (onReview && !report.issue && details.base.status === 'verified' &&
        conflicts?.size && [...conflicts.values()].every(reason => reason === 'edit')) {
      const remote = new Map(details.cloud.chapters.map(c => [c.id, c]));
      const rows = details.local.chapters.filter(c => conflicts.has(c.id)).map(c => ({
        id: c.id, local: c, cloud: remote.get(c.id), base: details.base.chapters.get(c.id),
      }));
      if (rows.length === conflicts.size && rows.every(r => r.cloud && r.base))
        onReview({ userId, novelId,
          localDigest: await sha256(new TextEncoder().encode(JSON.stringify(details.local))),
          basePath: lastPath, cloudPath: details.cloudRow.content_path, rows });
    }
    return comparison;
  } catch (error) {
    return createNovelSyncDiagnostic({ ...details,
      issue: error instanceof NovelSnapshotError ? error.code : snapshotDownloadFailure(error) });
  }
}

async function publishNovelContent(client, userId, novelId, cloudRow, newNovel, chapters, deletions, beforePublish) {
  const payload = deletions.size ? { format: 1, chapters, deletions: [...deletions] } : chapters;
  const { blob, ext, contentType } = await compressChapters(JSON.stringify(payload));
  if (blob.size > MAX_FILE_SIZE) throw new Error('Dung lượng nội dung truyện vượt quá 45MB.');
  const hash = await sha256(await blob.arrayBuffer());
  const path = `${userId}/${novelId}.${crypto.randomUUID()}.${hash}${ext}`;
  const now = Math.max(Date.now(), (Number(cloudRow?.content_updated_at) || 0) + 1);
  const version = { content_path: path, chapter_count: chapters.length, content_updated_at: now };

  refreshSyncLock();
  const { error: uploadError } = await client.storage.from(BUCKET_NAME).upload(path, blob, { upsert: false, contentType });
  if (uploadError) throw new Error(`Lỗi tải lên phiên bản truyện: ${uploadError.message}`);
  refreshSyncLock();
  await downloadVerifiedNovelContent(client, userId, { id: novelId, ...version });
  refreshSyncLock();

  // Uploading a verified object can take seconds. Recheck before moving the live pointer.
  await beforePublish();
  const { data, error } = await client.rpc('publish_novel_content', {
    p_novel_id: novelId,
    p_expected_path: cloudRow?.content_path ?? null,
    p_expected_updated_at: cloudRow?.content_updated_at ?? null,
    p_expected_count: cloudRow?.chapter_count ?? null,
    p_new_path: version.content_path,
    p_new_updated_at: version.content_updated_at,
    p_new_count: version.chapter_count,
    p_create: cloudRow ? null : {
      title: newNovel.title, description: newNovel.description, cover: newNovel.cover,
      is_hidden: newNovel.is_hidden, updated_at: newNovel.updated_at,
    },
  });
  if (error) throw new Error(`Lỗi công bố phiên bản truyện: ${error.message}`);
  if (Array.isArray(data) && data.length === 0) return null;
  if (!Array.isArray(data) || data.length !== 1 || data[0].id !== novelId ||
      contentFields.slice(0, 3).some(field => data[0][field] !== version[field])) {
    throw new Error('Không xác minh được kết quả công bố phiên bản truyện.');
  }
  return { ...version, bytes: blob.size };
}

async function syncNovelContent(client, userId, novelId, initialRow, ledger, {
  newNovel = null, allowUpload = true, preferLocalOnTie = true, resolution = null,
} = {}) {
  async function checkAccount() {
    const auth = client.auth;
    const actor = resolution || !auth.getSession
      ? (await auth.getUser()).data?.user
      : (await auth.getSession()).data?.session?.user;
    if (actor?.id !== userId) throw new Error('Tài khoản đã đổi. Hãy mở lại chi tiết đồng bộ.');
  }
  await checkAccount();
  const currentLedger = ledger || await getLatestSyncLedger(userId);
  const lastPath = (await getLatestSyncLedger(userId)).novels?.[novelId]?.lastSyncedContentPath;
  const previousConflict = await getLatestNovelConflictWarning(userId, novelId);
  let cloudRow = initialRow;
  let base;
  for (let attempt = 0; attempt < 3; attempt++) {
    refreshSyncLock();
    if (attempt) cloudRow = await fetchNovelContentRow(client, userId, novelId);
    if (cloudRow?.deleted_at || (!cloudRow && !newNovel)) throw new Error('Phiên bản truyện Cloud không còn hoạt động.');
    if (versionedContentName.test(lastPath || '') && !versionedContentName.test(cloudRow?.content_path || '')) {
      throw new Error('Con trỏ Cloud đã quay về giao thức cũ. Dừng đồng bộ để bảo toàn nội dung.');
    }
    const dirty = getDirtyNovels()[novelId];
    const local = await getNovelContentSnapshot(novelId);
    validateChapters(local.chapters, novelId);
    const cloud = cloudRow ? await downloadVerifiedNovelContent(client, userId, cloudRow) :
      { chapters: [], deletions: new Map() };
    refreshSyncLock();
    const getBase = async () => (base ??= await verifiedChapterBase(client, userId, novelId, lastPath, cloudRow, cloud));
    const { merged, addedFromCloud, addedFromLocal, conflicts, deletions, retained, localRetained, cloudById } =
      await analyzeNovelMerge(local, cloud, novelId, dirty, getBase, preferLocalOnTie,
        resolution && { plan: resolution, userId, lastPath, cloudPath: cloudRow?.content_path });
    if (resolution?.localDigest && resolution.localDigest !== await sha256(new TextEncoder().encode(JSON.stringify(local))))
      throw new Error('Dữ liệu đã thay đổi. Hãy đối chiếu lại.');
    if (resolution && conflicts.size) throw new Error('Có xung đột khác. Hãy kiểm tra lại.');
    if (conflicts.size) {
      await getBase();
      if (!sameContentVersion(cloudRow, await fetchNovelContentRow(client, userId, novelId))) continue;
      const additions = independentCloudChapters(local.chapters, retained, base.chapters, conflicts);
      if (additions.length) {
        await checkAccount();
        if (!await applySyncedNovelContent(novelId, local, additions, [], { partial: true })) {
          throw new Error('Nội dung truyện trên máy đã thay đổi trong lúc đồng bộ.');
        }
        const count = local.chapters.length + additions.length;
        updateLibraryItem(novelId, { chapterCount: count, totalChapters: count }, { touch: false });
      }
      const includes = kind => [...conflicts.values()].includes(kind);
      const detail = includes('delete') ? 'Xung đột giữa sửa và xóa chương.' :
        includes('edit') ? 'Hai thiết bị đã sửa cùng một chương, chưa thể tự gộp. Mở chi tiết để đối chiếu từng chương.' :
          includes('unknown') ? 'Không xác minh được bản gốc cho chương có nội dung khác nhau. Bản trên máy vẫn còn nguyên.' :
            'Chương trùng nội dung có định danh khác nhau. Không thể gộp an toàn.';
      const error = new Error(detail + (additions.length ?
        ` Đã tải ${additions.length} chương an toàn về máy. Xung đột vẫn chưa được giải quyết.` : ''));
      error.addedFromCloud = additions.length;
      try { await rememberNovelConflict(userId, novelId); } catch (warningError) { console.warn(warningError); }
      error.novelDiagnostic = createNovelSyncDiagnostic({
        novelId, title: cloudRow?.title ?? newNovel?.title ?? novelId, local, cloudRow, cloud, base, conflicts,
        addedFromCloud: additions.length, source: 'sync_attempt',
      });
      throw error;
    }
    const checkSnapshot = async (published = false) => {
      await checkAccount();
      const [latestLedger, latestLocal] = await Promise.all([
        getLatestSyncLedger(userId), getNovelContentSnapshot(novelId),
      ]);
      const latestDirty = getDirtyNovels()[novelId];
      if (latestLedger.novels?.[novelId]?.lastSyncedContentPath !== lastPath ||
          latestDirty?.t !== dirty?.t || latestDirty?.reason !== dirty?.reason ||
          JSON.stringify(latestLocal) !== JSON.stringify(local))
        throw new Error(published
          ? 'Cloud đã nhận phiên bản trước. Máy này có thay đổi mới, cần đối chiếu lại.'
          : 'Nội dung hoặc phiên bản đồng bộ đã đổi. Bản mới chưa được công bố. Hãy thử lại.');
    };
    await checkSnapshot();
    const changed = !cloudRow || deletions.size !== cloud.deletions.size || merged.length !== cloud.chapters.length ||
      merged.some(chapter => !cloudById.has(chapter.id) || !sameChapter(chapter, cloudById.get(chapter.id)));
    let published;
    if (changed) {
      if (!allowUpload) throw new Error('Còn thay đổi nội dung local chưa được công bố.');
      published = await publishNovelContent(client, userId, novelId, cloudRow, newNovel, merged, deletions, checkSnapshot);
      if (!published) continue;
    } else if (!sameContentVersion(cloudRow, await fetchNovelContentRow(client, userId, novelId))) {
      continue;
    }

    await checkSnapshot(Boolean(published));
    const deletedIds = local.chapters.filter(chapter => deletions.has(chapter.id)).map(chapter => chapter.id);
    const localById = new Map(localRetained.map(chapter => [chapter.id, chapter]));
    const localMerged = merged.map(chapter => {
      const previous = localById.get(chapter.id);
      // Equivalent CRLF/LF text can keep the representation already stored on each side.
      return sameChapterText(chapter, previous) ? { ...chapter, title: previous.title, content: previous.content } : chapter;
    });
    if (!await applySyncedNovelContent(novelId, local, localMerged, deletedIds, { keepPending: true })) {
      throw new Error('Nội dung truyện trên máy đã thay đổi trong lúc đồng bộ.');
    }
    const currentDirty = getDirtyNovels()[novelId];
    if (dirty?.t !== currentDirty?.t || dirty?.reason !== currentDirty?.reason) {
      throw new Error('Có thay đổi mới trên máy trong lúc đồng bộ.');
    }
    await checkAccount();
    const version = published || cloudRow;
    const record = published ? recordContentPushed : recordContentPulled;
    record(currentLedger, novelId, version.content_updated_at);
    currentLedger.novels[novelId].lastSyncedContentPath = version.content_path ?? null;
    if (!cloudRow) currentLedger.novels[novelId].lastSyncedMetaAt = newNovel.updated_at;
    await saveSyncLedger(currentLedger, userId);
    await checkAccount();
    if (!await acknowledgeSyncedNovelContent(novelId, localMerged, local)) {
      throw new Error('Nội dung truyện trên máy đã thay đổi trước khi xác nhận đồng bộ.');
    }
    await checkAccount();
    const savedDirty = getDirtyNovels()[novelId];
    if (dirty?.t !== savedDirty?.t || dirty?.reason !== savedDirty?.reason) {
      throw new Error('Có thay đổi mới trên máy trong lúc lưu sổ đồng bộ.');
    }
    clearNovelDirty(novelId);
    try { await clearNovelConflictWarning(userId, novelId, previousConflict); } catch (warningError) { console.warn(warningError); }
    updateLibraryItem(novelId, { chapterCount: merged.length, totalChapters: merged.length }, { touch: false });
    return { success: true, merged: merged.length, addedFromCloud, addedFromLocal,
      uploaded: Boolean(published), contentUpdatedAt: version.content_updated_at, bytes: published?.bytes };
  }
  throw new Error('Phiên bản Cloud tiếp tục thay đổi. Hãy thử đồng bộ lại.');
}

export function cloudNovelContentChanged(ledger, row) {
  const entry = ledger.novels?.[row.id];
  return (row.content_updated_at || 0) > getContentSyncPoint(ledger, row.id) ||
    ((row.content_path ?? null) !== entry?.lastSyncedContentPath &&
      (entry?.lastSyncedContentPath !== undefined || versionedContentName.test(row.content_path || '')));
}

export async function compareNovelContent(client, userId, cloudRow, localChapters, localDeletions = []) {
  const { chapters, deletions } = await downloadVerifiedNovelContent(client, userId, cloudRow);
  if (!sameContentVersion(cloudRow, await fetchNovelContentRow(client, userId, cloudRow.id))) {
    throw new Error('Phiên bản Cloud đã thay đổi trong lúc quét.');
  }
  const sameDeletions = (await Promise.all(localDeletions.map(async item =>
    deletions.get(item.id) === await chapterFingerprint(item)))).every(Boolean);
  const cloudById = new Map(chapters.map(chapter => [chapter.id, chapter]));
  return {
    cloudCount: chapters.length,
    differs: !sameDeletions || localChapters.length !== chapters.length || localChapters.some(chapter =>
      deletions.has(chapter.id) || !cloudById.has(chapter.id) ||
      (!sameChapterText(chapter, cloudById.get(chapter.id)) || chapter.order !== cloudById.get(chapter.id).order ||
        Boolean(chapter.isExtra) !== Boolean(cloudById.get(chapter.id).isExtra))),
  };
}

export async function mergeNovelWithCloud(client, userId, novelId, cloudRow, ledger = null, options) {
  if (cloudRow?.id !== novelId) throw new Error('Thiếu metadata Cloud của truyện cần gộp.');
  return syncNovelContent(client, userId, novelId, cloudRow, ledger, options);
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

  const client = options.supabase || supabase;
  if (!client) return { success: false, error: 'Thiếu client Supabase' };

  let lockAcquired = false;
  if (!options.skipLock) {
    lockAcquired = acquireSyncLock();
    if (!lockAcquired) {
      return { success: false, error: 'Tiến trình đồng bộ khác đang chạy. Vui lòng thử lại sau.' };
    }
  }

  try {
    refreshSyncLock();
    let userId = options.userId;
    if (!userId) {
      const { data: { user } } = await client.auth.getUser();
      userId = user?.id;
    }
    if (!userId) {
      return { success: false, error: 'Chưa đăng nhập Supabase Cloud' };
    }

    // 1. Lấy thông tin truyện từ Cloud
    const cloudRow = await fetchNovelContentRow(client, userId, novelId);
    const ledger = await getLatestSyncLedger(userId);

    if (options.resolution && !cloudRow) throw new Error('Không còn bản Cloud để đối chiếu.');
    // 2. Nếu Cloud chưa có truyện này -> Đẩy từ local lên
    if (!cloudRow) {
      const localItem = getLibrary({ includeHidden: true }).find(item => item.id === novelId);
      if (!localItem) {
        return { success: false, error: 'Truyện không tồn tại ở cả Cloud lẫn Thư viện máy này' };
      }
      refreshSyncLock();
      const pushRes = await pushNovelToCloud(client, userId, novelId, localItem, ledger);
      await saveSyncLedger(ledger, userId);
      if (pushRes.uploaded) notifyOtherDevices(['content', 'library']);
      return {
        success: true,
        merged: pushRes.merged,
        addedFromCloud: pushRes.addedFromCloud,
        addedFromLocal: pushRes.addedFromLocal,
        uploaded: pushRes.uploaded,
      };
    }

    // 3. Nếu Cloud đã có -> Hợp nhất nội dung qua mergeNovelWithCloud
    refreshSyncLock();
    const mergeRes = await mergeNovelWithCloud(client, userId, novelId, cloudRow, ledger,
      { resolution: options.resolution });

    if (mergeRes.uploaded) notifyOtherDevices(['content', 'library']);

    return {
      success: true,
      merged: mergeRes.merged,
      addedFromCloud: mergeRes.addedFromCloud || 0,
      addedFromLocal: mergeRes.addedFromLocal || 0,
      uploaded: mergeRes.uploaded || false,
    };
  } catch (err) {
    console.error(`Lỗi resyncNovel("${novelId}"):`, err);
    return { success: false, error: err.message || 'Lỗi không xác định khi đồng bộ lại truyện',
      novelDiagnostic: err.novelDiagnostic };
  } finally {
    if (lockAcquired) {
      releaseSyncLock();
    }
  }
}

export async function pushNovelToCloud(supabase, userId, novelId, localItem, ledger = null) {
  const cloudRow = await fetchNovelContentRow(supabase, userId, novelId);
  if (cloudRow) return mergeNovelWithCloud(supabase, userId, novelId, cloudRow, ledger);
  const novel = await getNovel(novelId);
  const newNovel = {
    user_id: userId,
    title: localItem.title || novel?.title || '',
    description: localItem.description || novel?.description || '',
    cover: novel?.coverUrl || '',
    is_hidden: Boolean(localItem.isHidden),
    updated_at: localItem.updatedAt || Date.now(),
    deleted_at: null,
  };
  const result = await syncNovelContent(supabase, userId, novelId, null, ledger, { newNovel });
  if ((await getNovel(novelId))?.sourceUrlUpdatedAt) {
    const { data, error } = await supabase.from('novels').select('*')
      .eq('user_id', userId).eq('id', novelId).single();
    if (error) throw error;
    await syncNovelSourceMetadata(supabase, userId, data);
  }
  return result;
}

// Keep old deployments usable until the optional metadata columns are installed.
export async function fetchNovelMetadataList(client, userId, fields) {
  const fetch = columns => client.from('novels').select(columns).eq('user_id', userId);
  const result = await fetch(`${fields}, source_url, source_url_updated_at`);
  if (result.error?.code === '42703' && /source_url/i.test(result.error.message || '')) return fetch(fields);
  return result;
}

async function syncNovelSourceMetadata(client, userId, row, { pullOnly = false } = {}) {
  // Missing or unversioned metadata cannot represent an explicit clear.
  if (!row || row.deleted_at || !Object.hasOwn(row, 'source_url') ||
      !Number.isSafeInteger(row.source_url_updated_at) || row.source_url_updated_at < 0) return 'none';
  const novel = await getNovel(row.id);
  if (!novel) return 'none';
  const localAt = novel.sourceUrlUpdatedAt || 0;
  const cloudAt = row.source_url_updated_at;
  if (localAt > cloudAt && !pullOnly) {
    const { data, error } = await client.from('novels').update({
      source_url: novel.sourceUrl,
      source_url_updated_at: localAt,
    }).eq('user_id', userId).eq('id', row.id).eq('source_url_updated_at', cloudAt)
      .is('deleted_at', null).select('source_url_updated_at');
    if (error) throw error;
    return data?.length ? 'local' : 'none';
  }
  if (cloudAt > 0 && cloudAt >= localAt &&
      (row.source_url === null || (typeof row.source_url === 'string' && parseNovelSourceUrl(row.source_url) === row.source_url))) {
    const changed = await applyNovelSourceMetadata(row.id, row.source_url, cloudAt);
    return changed ? 'cloud' : 'none';
  }
  return 'none';
}

/**
 * Đồng bộ metadata hai chiều cho truyện đã có ở cả hai bên
 * (KHÔNG tải lại toàn bộ chương; chỉ đồng bộ title, description, cover, is_hidden, chapter_count, updated_at)
 */
export async function syncNovelMetadata(supabase, userId, novelId, localItem, cloudRow, ledger = null, options) {
  const sourceApplied = await syncNovelSourceMetadata(supabase, userId, cloudRow, options);
  const localMetaUpdatedAt = localItem?.updatedAt || 0;
  const cloudMetaUpdatedAt = cloudRow?.updated_at || 0;
  const currentLedger = ledger || await getLatestSyncLedger(userId);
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
        await saveNovel(n, { skipDirty: true });
      }
    } finally {
      setSyncBypassDirty(false);
    }

    currentLedger.novels[novelId].lastSyncedMetaAt = cloudRow.updated_at;
    return { applied: 'cloud', sourceApplied };
  } else if (!options?.pullOnly && localMetaUpdatedAt > cloudMetaUpdatedAt) {
    // Local metadata thắng -> đẩy lên cloud
    const n = await getNovel(novelId);
    const { error: metaUpdateErr } = await supabase.from('novels').update({
      title: localItem.title,
      description: localItem.description || n?.description || '',
      cover: n?.coverUrl || '',
      is_hidden: Boolean(localItem.isHidden),
      updated_at: localMetaUpdatedAt,
    }).eq('user_id', userId).eq('id', novelId);

    if (metaUpdateErr) {
      throw new Error(`Lỗi cập nhật metadata truyện lên cloud: ${metaUpdateErr.message}`);
    }

    currentLedger.novels[novelId].lastSyncedMetaAt = localMetaUpdatedAt;
    return { applied: 'local', sourceApplied };
  }

  return { applied: 'none', sourceApplied };
}

export async function performSync(supabase, {
  onProgress = () => {},
  onConflictNovel = null,
  onConflictCultivation = null,
  firstSyncChoice = null, // 'cloud_master' | 'local_master' | 'cancel'
  mode: optionsMode = null,
} = {}) {
  const lockAcquired = acquireSyncLock();
  if (!lockAcquired) {
    return {
      locked: true,
      success: false,
      message: 'Đang có một lần đồng bộ khác chạy, thử lại sau giây lát.',
    };
  }

  try {
    const { data: { session }, error: authErr } = await supabase.auth.getSession();
    if (authErr || !session?.user) {
      throw new Error('Chưa đăng nhập Supabase. Vui lòng đăng nhập trước khi đồng bộ.');
    }

    const userId = session.user.id;
    const ledger = await getLatestSyncLedger(userId);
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
    const novelInspections = [];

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
    let sourceMetadataPushed = false;
    for (const novelId of allNovelIds) {
      if (cloudNovelsMap.get(novelId)?.deleted_at || tombstones[novelId]) {
        continue;
      }
      const localItem = localMap.get(novelId);
      const cloudRow = activeCloudMap.get(novelId);
      if (localItem && cloudRow) {
        if (await syncNovelSourceMetadata(supabase, userId, cloudRow) === 'local') sourceMetadataPushed = true;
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
    await saveSyncLedger(ledger, userId);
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
    // Count novels, not chapters. Preserve conflicts as the number resolved.
    const detected = new Set();
    const resolved = new Set();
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
        const hasCloudContentChanged = cloudNovelContentChanged(ledger, cloudRow);
        const countMismatch = (localItem.chapterCount ?? localItem.totalChapters) !== cloudRow.chapter_count;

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
        } else if (hasCloudContentChanged || countMismatch) {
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
      refreshSyncLock();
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
          refreshSyncLock();
          onProgress({ stage: 'pulling_novel', novelTitle: isHidden ? `Truyện ẩn ${i + 1}/${totalHeavy}` : novelTitle, percent: progressPct, message: `Đang tải nội dung ${displayTitle} từ cloud...` });
          await pullNovelFromCloud(supabase, userId, item.cloudRow, ledger);
          refreshSyncLock();
          pulledNovels++;
          newlyPulledNovels.push(item.novelId);
          await saveSyncLedger(ledger, userId);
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
          const result = await pushNovelToCloud(supabase, userId, item.novelId, item.localItem, ledger);
          if (result.uploaded) pushedNovels++;
          else pulledNovels++;
          newlyPulledNovels.push(item.novelId);
          logSyncEvent({
            level: 'info', src: 'manual', evt: result.uploaded ? 'novel_push' : 'novel_pull',
            novelId: item.novelId, count: result.merged, bytes: result.bytes, ms: Date.now() - taskStartTime,
          });
          continue;
        }

        let choice = item.type === 'pull_master' ? 'cloud' : 'merge';
        if (item.type === 'conflict') {
          detected.add(item.novelId);
          logSyncEvent({ level: 'warn', src: 'manual', evt: 'novel_conflict', novelId: item.novelId });
          if (typeof onConflictNovel === 'function') {
            const localChapters = await getChapters(item.novelId);
            choice = await onConflictNovel({
              novelId: item.novelId,
              title: novelTitle,
              localUpdatedAt: item.localItem?.updatedAt,
              cloudUpdatedAt: item.cloudRow.content_updated_at || item.cloudRow.updated_at,
              localChapterCount: localChapters.length,
              cloudChapterCount: item.cloudRow.chapter_count || 0,
            });
            if (!['merge', 'local', 'cloud'].includes(choice)) {
              novelInspections.push({ errorIndex: errors.length, novelId: item.novelId, title: novelTitle });
              errors.push(`Truyện "${novelTitle}": Đã bỏ qua xung đột, chưa đồng bộ nội dung.`);
              continue;
            }
          }
        }

        const result = await mergeNovelWithCloud(supabase, userId, item.novelId, item.cloudRow, ledger, {
          allowUpload: choice !== 'cloud',
          preferLocalOnTie: choice !== 'cloud',
        });
        if (item.type === 'conflict' && result.success) resolved.add(item.novelId);
        if (result.uploaded) pushedNovels++;
        else pulledNovels++;
        newlyPulledNovels.push(item.novelId);
        logSyncEvent({
          level: 'info', src: 'manual', evt: result.uploaded ? 'novel_push' : 'novel_pull',
          novelId: item.novelId, count: result.merged, bytes: result.bytes, ms: Date.now() - taskStartTime,
        });
      } catch (err) {
        console.warn(`Lỗi khi xử lý truyện "${novelTitle}":`, err);
        if (err.novelDiagnostic?.conflictCount > 0) detected.add(item.novelId);
        novelInspections.push({ errorIndex: errors.length, novelId: item.novelId, title: novelTitle,
          report: err.novelDiagnostic });
        errors.push(`Truyện "${novelTitle}": ${err.message || 'Lỗi không xác định'}`);
      } finally {
        refreshSyncLock();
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

    // Lưu sổ đồng bộ hoàn tất: CHỈ ĐẶT lastSyncedAt KHI errors.length === 0
    const isAllSuccess = errors.length === 0;
    if (isAllSuccess) {
      ledger.lastSyncedAt = Date.now();
      await saveSyncLedger(ledger, userId);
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
      await saveSyncLedger(ledger, userId);
    }

    // Phát tín hiệu Realtime nếu có dữ liệu vừa được đẩy lên cloud
    const pushedScopes = new Set();
    if (sourceMetadataPushed) pushedScopes.add('library');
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
      pushedNovels,
      pulledNovels,
      progressPushed,
      progressPulled,
      conflicts: resolved.size,
      conflictsDetected: detected.size,
      conflictsUnresolved: detected.size - resolved.size,
      duplicateSkipped,
      localOnlySkipped,
      errors,
      novelInspections,
      cultivationUpdatedFromCloud: Boolean(cultivationRes?.updatedFromCloud),
      cultivationPushedToCloud: Boolean(cultivationRes?.pushedToCloud),
      lastSyncedAt: ledger.lastSyncedAt || 0,
    };
  } finally {
    releaseSyncLock();
  }
}

export async function scanNovelContentMismatches(client, userId, library) {
  let cloud;
  let listError = null;
  if (library.length) {
    try {
      const { data, error } = await client.from('novels')
        .select('id, title, chapter_count, content_path, content_updated_at, deleted_at')
        .eq('user_id', userId);
      if (error || !Array.isArray(data)) throw error ?? new Error('Không đọc được danh sách truyện Cloud.');
      cloud = new Map(data.map(row => [row.id, row]));
    } catch (error) {
      listError = typeof error?.message === 'string' ? error.message : 'Không đọc được danh sách truyện Cloud.';
    }
  }

  const items = [];
  for (const item of library) {
    const warning = await getLatestNovelConflictWarning(userId, item.id);
    const remote = cloud?.get(item.id);
    const result = {
      novelId: item.id, title: item.title || remote?.title || item.id, hidden: Boolean(item.isHidden),
      localCount: null, cloudCount: null, status: 'error', errorMsg: listError, warning: Boolean(warning),
    };
    items.push(result);
    if (listError) continue;
    if (!remote || remote.deleted_at) {
      result.status = 'skipped';
      result.errorMsg = remote ? 'Truyện đã xóa mềm trên Cloud.' : 'Chưa có bản truyện trên Cloud.';
      continue;
    }

    try {
      const before = await getNovelContentSnapshot(item.id);
      const compared = await compareNovelContent(client, userId, remote, before.chapters, before.deletions);
      const after = await getNovelContentSnapshot(item.id);
      if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Bản trên máy đã thay đổi trong lúc quét.');
      result.localCount = before.chapters.length;
      result.cloudCount = compared.cloudCount;
      result.status = result.localCount !== result.cloudCount ? 'count' : compared.differs ? 'content' : 'matched';
      if (result.status === 'matched' && warning) {
        await clearNovelConflictWarning(userId, item.id, warning);
        result.warning = Boolean(await getLatestNovelConflictWarning(userId, item.id));
      }
    } catch (error) {
      result.errorMsg = error.message;
      result.status = 'error';
    }
  }
  const totals = { total: items.length, checked: 0, matched: 0, count: 0, content: 0, skipped: 0, error: 0, warning: 0 };
  for (const item of items) {
    totals[item.status]++;
    if (['matched', 'count', 'content'].includes(item.status)) totals.checked++;
    if (item.warning) totals.warning++;
  }
  return { items, totals, listError };
}

// A failed write must not advance the OCC ledger or consume the local timer.
export function storeCultivationPull(state, pending) {
  const timer = getCultivationKey('pending_seconds','real');
  const previous = localStorage.getItem(timer);
  const json = JSON.stringify(state);
  if (pending !== undefined) localStorage.setItem(timer,String(pending));
  try {
    localStorage.setItem(getCultivationKey('state','real'),json);
  } catch (error) {
    if (pending !== undefined) {
      if (previous === null) localStorage.removeItem(timer);
      else localStorage.setItem(timer,previous);
    }
    throw error;
  }
}
