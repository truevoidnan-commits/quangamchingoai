// Display only. Never use this alignment to write chapter content.
// Resynchronise on matching words after insertions without a quadratic
// matrix for long chapters. Whitespace and punctuation remain verbatim.
export function changedWords(text, original) {
  const tokenize = s => s.match(/[\p{L}\p{M}\p{N}]+|[ \t]+|./gsu) || [];
  const a = tokenize(text), b = tokenize(original);
  const runs = [];
  function push(value, changed, removed = '') {
    if (runs.at(-1)?.changed === changed) {
      runs.at(-1).value += value;
      runs.at(-1).removed += removed;
    } else runs.push({ value, changed, removed });
  }
  let i = 0, j = 0;
  let end = a.length, tail = b.length;
  while (i < end && a[i] === b[j]) { push(a[i++], false); j++; }
  while (end > i && tail > j && a[end-1] === b[tail-1]) { end--; tail--; }
  while (i < end && j < tail) {
    if (a[i] === b[j] && !(/^[ \t]+$/.test(a[i]) && runs.at(-1)?.changed && a[i+1] !== b[j+1])) {
      push(a[i++], false);
      j++;
      continue;
    }
    // Prefer a consecutive matching pair over isolated spaces.
    let skip = 1, advance = 1, distance = Infinity;
    const next = new Map();
    for (let k = j; k < Math.min(j + 64, tail); k++) {
      const token = JSON.stringify([b[k], b[k+1]]);
      if (!next.has(token)) next.set(token, k);
    }
    for (let k = i; k < Math.min(i + 64, end); k++) {
      const match = next.get(JSON.stringify([a[k], a[k+1]]));
      if (match !== undefined && k-i + match-j < distance) {
        skip = k-i;
        advance = match-j;
        distance = skip + advance;
      }
    }
    push(a.slice(i,i+skip).join(''), true, b.slice(j,j+advance).join(''));
    i += skip;
    j += advance;
  }
  if (i < end || j < tail) push(a.slice(i,end).join(''), true, b.slice(j,tail).join(''));
  if (end < a.length) push(a.slice(end).join(''),false);
  return runs;
}
