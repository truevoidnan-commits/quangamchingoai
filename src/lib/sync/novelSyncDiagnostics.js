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
