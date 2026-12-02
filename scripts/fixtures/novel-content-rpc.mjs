// In-memory fixture for application regressions. PostgreSQL and Storage RLS are tested separately.
export function mockPublishNovelContent(params, { actor, find, save, hasObject, failure }) {
  const { p_novel_id: id, p_new_path: path, p_new_count: chapterCount,
    p_new_updated_at: time, p_create: create } = params;
  if (failure) return { data: null, error: { message: failure } };
  if (!actor || !path.startsWith(`${actor}/${id}.`) || !hasObject(path)) {
    return { data: null, error: { code: '22023', message: 'Invalid staged object' } };
  }
  const current = find(id);
  if (create ? Boolean(current) : (!current || current.deleted_at ||
    (current.content_path ?? null) !== params.p_expected_path ||
    (current.content_updated_at ?? null) !== params.p_expected_updated_at ||
    (current.chapter_count ?? null) !== params.p_expected_count)) {
    return { data: [], error: null };
  }
  const version = { id, content_path: path, content_updated_at: time, chapter_count: chapterCount };
  save(id, { ...(current || create), ...version, user_id: actor });
  return { data: [version], error: null };
}
