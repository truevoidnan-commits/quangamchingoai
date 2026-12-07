export function parseNovelSourceUrl(value) {
  const text = (value ?? '').trim();
  if (!text) return null;
  if (!/^https?:\/\/[^/\\]/i.test(text) || /[\s\p{Cc}\\]/u.test(text)) return undefined;
  try {
    const url = new URL(text);
    return url.hostname ? text : undefined;
  } catch {
    return undefined;
  }
}
