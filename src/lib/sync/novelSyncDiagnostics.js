export class NovelSnapshotError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.code = code;
  }
}

export function snapshotDownloadFailure(error) {
  const statuses = [Number(error?.statusCode), Number(error?.status)];
  const description = String(error?.message || '');
  if (statuses.some(status => status === 401 || status === 403) ||
      /unauthorized|forbidden|access denied|row.level security/i.test(description)) return 'access_denied';
  if (statuses.includes(404) || /not found|not_found|does not exist|no such object/i.test(description)) return 'file_not_found';
  if ([error, error?.originalError, error?.cause].some(item =>
    ['TypeError', 'NetworkError', 'AbortError', 'TimeoutError'].includes(item?.name) ||
    /failed to fetch|network|load failed|timed?\s*out/i.test(item?.message || ''))) return 'network_error';
  return 'download_failed';
}

export function createNovelSyncDiagnostic({ novelId, title, local, cloudRow, cloud, base, conflicts,
  issue = null, addedFromCloud = 0, source = 'inspection' }) {
  const byId = chapters => new Map((chapters || []).map(chapter => [chapter.id, chapter]));
  const number = value => Number.isFinite(value) ? value : null;
  const localChapters = byId(local?.chapters);
  const cloudChapters = byId(cloud?.chapters);
  const localDeleted = byId(local?.deletions);
  const describe = chapter => chapter ? {
    title: typeof chapter.title === 'string' ? chapter.title : null,
    order: number(chapter.order),
    updatedAt: number(chapter.updatedAt),
  } : null;
  return {
    schemaVersion: 1,
    source,
    observedAt: new Date().toISOString(),
    novelId,
    title: typeof title === 'string' ? title : novelId,
    localCount: local ? local.chapters.length + addedFromCloud : null,
    cloudCount: cloud?.chapters.length ?? number(cloudRow?.chapter_count),
    cloudUpdatedAt: number(cloudRow?.content_updated_at),
    baseStatus: base?.status ?? 'not_checked',
    issue,
    conflictCount: conflicts?.size ?? null,
    chapters: [...(conflicts ?? [])].map(([id, reason]) => ({
      id,
      reason: reason === 'unknown' ? (base?.status === 'verified' ? 'base_chapter_missing' : base?.status) : reason,
      local: describe(localChapters.get(id) ?? localDeleted.get(id)),
      cloud: describe(cloudChapters.get(id)),
      localDeleted: localDeleted.has(id),
      cloudDeleted: cloud?.deletions.has(id) ?? false,
    })),
    protection: { resolutionApplied: false, cloudPublished: false, addedFromCloud },
  };
}

const diagnosticTransforms = {
  unicode_nfc: text => text.normalize('NFC'),
  bom: text => text.replace(/^\uFEFF/u, ''),
  invisible: text => text.replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/gu,
    (value, index) => value === '\uFEFF' && index === 0 ? value : ''),
  edge_spaces: text => text.replace(/^[\p{Zs}\t]+|[\p{Zs}\t]+$/gmu, ''),
  internal_spaces: text => text.replace(/(\S)[\p{Zs}\t]+(?=\S)/gu, '$1 '),
  blank_lines: text => text.split('\n').filter(line => !/^[\p{Zs}\t]*$/u.test(line)).join('\n'),
  lone_cr: text => text.replace(/\r(?!\n)/g, '\n'),
  line_endings: text => text.replace(/\r\n/g, '\n'),
};
const transformEntries = Object.entries(diagnosticTransforms);

function classifyBodies(first, second) {
  if (first === second) return { group: 'identical', matches: [] };
  const matches = transformEntries.filter(([, transform]) => transform(first) === transform(second)).map(([key]) => key);
  if (matches.length) return { group: matches[0], matches };
  const combined = text => [
    diagnosticTransforms.line_endings, diagnosticTransforms.lone_cr, diagnosticTransforms.bom,
    diagnosticTransforms.invisible, diagnosticTransforms.unicode_nfc, diagnosticTransforms.edge_spaces,
    diagnosticTransforms.internal_spaces, diagnosticTransforms.blank_lines,
  ].reduce((value, transform) => transform(value), text);
  return { group: combined(first) === combined(second) ? 'mixed_format' : 'text', matches };
}

function differingSpan(first, second) {
  if (first === second) return { local: 0, cloud: 0 };
  const local = Array.from(first);
  const cloud = Array.from(second);
  const sharedLimit = Math.min(local.length, cloud.length);
  let prefix = 0;
  while (prefix < sharedLimit && local[prefix] === cloud[prefix]) prefix++;
  let suffix = 0;
  while (prefix + suffix < sharedLimit &&
    local[local.length - 1 - suffix] === cloud[cloud.length - 1 - suffix]) suffix++;
  return { local: local.length - prefix - suffix, cloud: cloud.length - prefix - suffix };
}

async function describeBody(chapter) {
  if (!chapter) return null;
  // Hash exact UTF-16 code units via JSON string encoding, including unpaired surrogates.
  const bytes = new TextEncoder().encode(JSON.stringify(chapter.content));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return {
    hash: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join(''),
    characters: Array.from(chapter.content).length,
  };
}

const indexChapters = chapters => new Map(chapters.map(chapter => [chapter.id, chapter]));

export async function addNovelContentComparison(report, { local, cloud, base, conflicts, history }) {
  if (!local || !cloud || (report.issue && !['ambiguous_deletion', 'missing_deletion_id'].includes(report.issue))) return report;
  const left = indexChapters(local.chapters);
  const right = indexChapters(cloud.chapters);
  const past = history?.chapters;
  const deletedHere = new Set(local.deletions.map(chapter => chapter.id));
  const ids = new Set([...left.keys(), ...right.keys(), ...deletedHere, ...cloud.deletions.keys(), ...(past?.keys() ?? [])]);
  const differences = [];
  const groups = {};
  // Work in small batches so a long novel does not queue a digest for every body at once.
  const ordered = [...ids];
  for (let i = 0; i < ordered.length; i += 16) {
    const batch = await Promise.all(ordered.slice(i, i + 16).map(async id => {
      const l = left.get(id);
      const r = right.get(id);
      const h = past?.get(id);
      const hasTombstone = deletedHere.has(id) || cloud.deletions.has(id);
      const deletionConflict = conflicts?.get(id) === 'delete';
      const { group, matches } = deletionConflict ? { group: 'delete_conflict', matches: [] } :
        hasTombstone ? { group: 'tombstone', matches: [] } :
        l && r ? classifyBodies(l.content, r.content) :
        { group: l ? 'local_only' : r ? 'cloud_only' : 'historical_only', matches: [] };
      const common = base?.chapters?.get(id);
      const sameText = (a, b) => Boolean(a && b && a.title === b.title && a.content === b.content);
      const [localBody, cloudBody, historicalBody] = await Promise.all([describeBody(l), describeBody(r), describeBody(h)]);
      const choiceAllowed = Boolean(!report.issue && l && r && !hasTombstone && (!sameText(l, r) || conflicts?.has(id)) &&
        conflicts?.get(id) !== 'identity');
      let suggested = 'keep';
      if (choiceAllowed && common) {
        if (sameText(l, common) && !sameText(r, common)) suggested = 'cloud';
        if (sameText(r, common) && !sameText(l, common)) suggested = 'local';
      }
      if (!hasTombstone && conflicts?.size === 0 && base?.status === 'verified' && !common && Boolean(l) !== Boolean(r)) {
        suggested = l ? 'local' : 'cloud';
      }
      return {
        id, title: (l ?? r ?? h)?.title ?? null, order: (l ?? r ?? h)?.order ?? null,
        group, matches, local: localBody, cloud: cloudBody, historical: historicalBody,
        lengthDelta: localBody && cloudBody ? cloudBody.characters - localBody.characters : null,
        differingSpan: l && r ? differingSpan(l.content, r.content) : null,
        historicalMatches: h ? { local: sameText(l, h), cloud: sameText(r, h) } : null,
        baseStatus: base?.status === 'verified' && !common ? 'base_chapter_missing' : report.baseStatus,
        choiceAllowed, suggested, conflict: conflicts?.has(id) ?? false,
      };
    }));
    for (const item of batch) {
      differences.push(item);
      groups[item.group] = (groups[item.group] ?? 0) + 1;
    }
  }
  return {
    ...report, schemaVersion: 2,
    comparison: { hashEncoding: 'SHA-256 of UTF-8 JSON string (exact chapter body)', groups, chapters: differences,
      history: history ? { sha256: history.sha256, status: 'checksum_verified_origin_unverified' } : null },
  };
}

export function previewNovelRecovery(chapters, decisions) {
  return chapters.map(chapter => {
    const selected = decisions[chapter.group];
    const side = chapter.choiceAllowed && ['local', 'cloud'].includes(selected) ? selected :
      selected === 'suggested' ? chapter.suggested : 'keep';
    const change = side === 'keep' ? null : side === 'local' ? 'cloud' : 'local';
    return { id: chapter.id, title: chapter.title, order: chapter.order, side, change };
  });
}
