import { getActiveSyncScope, scopedSyncKey } from './syncAccount.js';
import { PENDING_CULTIVATION_REQUEST_KEY } from './syncLedger.js';

const legacyKeys = ['tcl_cultivation_state_v3', 'cultivation_pending_seconds', PENDING_CULTIVATION_REQUEST_KEY];
const reviewKey = 'tcl_cultivation_legacy_review_v1';
let cachedValues;
let cachedLegacy;

function parse(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function signature(values) {
  // Detect edits by a rolled-back client without duplicating the legacy data in localStorage.
  let first = 2166136261;
  let second = 5381;
  const text = JSON.stringify(values);
  for (let i = 0; i < text.length; i++) {
    first = Math.imul(first ^ text.charCodeAt(i), 16777619);
    second = Math.imul(second, 33) ^ text.charCodeAt(i);
  }
  return `${text.length}:${first}:${second}`;
}

export function readLegacyCultivation() {
  const values = legacyKeys.map((key) => localStorage.getItem(key));
  if (cachedValues && values.every((value, index) => value === cachedValues[index])) return cachedLegacy;
  const [rawState, rawSeconds, rawPending] = values;
  const snapshot = parse(rawState);
  const pending = parse(rawPending);
  const seconds = Number(rawSeconds);
  const candidates = {};
  if (isRecoverableState(snapshot)) {
    candidates.snapshot = { state: snapshot, seconds: Number.isFinite(seconds) && seconds >= 0 ? seconds : 0 };
  }
  if (isRecoverableState(pending?.payloadState)) {
    candidates.pending = { state: pending.payloadState, seconds: Number.isFinite(pending.sentPendingSeconds) ? Math.max(0, pending.sentPendingSeconds) : 0 };
  }
  cachedValues = values;
  cachedLegacy = {
    archive: Object.fromEntries(legacyKeys.map((key, i) => [key, values[i]])),
    exists: Boolean(rawState || Number(rawSeconds) || rawPending),
    signature: signature(values),
    candidates,
  };
  return cachedLegacy;
}

function isRecoverableState(state) {
  return typeof state?.realm === 'string' && Number.isFinite(state.totalExp)
    && (state.totalExp > 0 || Number(state._seq ?? state._rev) > 0);
}

export function getLegacyCultivationReview(scope = getActiveSyncScope()) {
  if (!scope) return { blocked: false };
  try {
    const legacy = readLegacyCultivation();
    return { ...legacy, blocked: legacy.exists && localStorage.getItem(scopedSyncKey(reviewKey, scope)) !== legacy.signature };
  } catch {
    return { blocked: true, storageError: true };
  }
}

export function recordLegacyCultivationReview(account, signature) {
  account.assertCurrent();
  localStorage.setItem(scopedSyncKey(reviewKey, account.scope), signature);
}
