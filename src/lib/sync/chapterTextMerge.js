// Only combine changes against the same verified chapter snapshot.
// Treat each side's changed lines as one range. Ambiguous overlap stays manual.
function scalar(base, local, cloud) {
  if (local === cloud || cloud === base) return local;
  if (local === base) return cloud;
  return null;
}

function range(base, next) {
  let start = 0, end = base.length, stop = next.length;
  while (start < end && start < stop && base[start] === next[start]) start++;
  while (end > start && stop > start && base[end - 1] === next[stop - 1]) {
    end--;
    stop--;
  }
  return { start, end, lines: next.slice(start, stop) };
}

function mergeBody(base, local, cloud) {
  const simple = scalar(base, local, cloud);
  if (simple !== null) return simple;
  const lines = base.split('\n');
  const [left, right] = [local, cloud].map(text => range(lines, text.split('\n')))
    .sort((a, b) => a.start - b.start);
  // Do not guess where inserted/deleted or moved paragraphs belong.
  if (left.end > right.start || [left, right].some(edit =>
    !edit.lines.length || edit.end - edit.start !== edit.lines.length ||
    edit.lines.some((line, i) => Boolean(line.trim()) !== Boolean(lines[edit.start+i].trim())))) return null;
  return lines.slice(0, left.start).concat(left.lines, lines.slice(left.end, right.start),
    right.lines, lines.slice(right.end)).join('\n');
}

const lf = text => text.replaceAll('\r\n', '\n');
export function combineText(base, local, cloud) {
  if (!base || !local || !cloud || !base.id || [base, local, cloud].some(c =>
    c.id !== base.id || typeof c.title !== 'string' || typeof c.content !== 'string' ||
    c.order !== base.order || Boolean(c.isExtra) !== Boolean(base.isExtra) ||
    c.extraLabel !== base.extraLabel)) return null;
  const title = scalar(...[base, local, cloud].map(c => lf(c.title)));
  if (title === null) return null;
  const content = mergeBody(...[base, local, cloud].map(c => lf(c.content)));
  if (content === null) return null;
  return { ...local, title, content };
}

export function validateResolution(plan, userId, novelId, basePath, cloudPath, local, cloud, conflicts) {
  const stale = () => { throw new Error('Dữ liệu đã thay đổi. Hãy mở lại chi tiết và đối chiếu trước khi chọn.'); };
  if (!plan || plan.userId !== userId || plan.novelId !== novelId || !basePath ||
      plan.basePath !== basePath || !cloudPath || plan.cloudPath !== cloudPath ||
      !conflicts.size || conflicts.size !== plan.rows.length) stale();
  const current = new Map(local.map(c => [c.id, c]));
  const choices = new Map();
  for (const row of plan.rows) {
    if (conflicts.get(row.id) !== 'edit' || choices.has(row.id) ||
        !['local','cloud'].includes(row.side) ||
        JSON.stringify(current.get(row.id)) !== JSON.stringify(row.local) ||
        JSON.stringify(cloud.get(row.id)) !== JSON.stringify(row.cloud)) stale();
    choices.set(row.id, row.side);
  }
  return choices;
}
