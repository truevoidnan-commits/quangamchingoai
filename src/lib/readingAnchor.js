/** A text anchor uses a UTF-16 offset in the rendered paragraph, including marked text. */
const READING_LINE = 70;
const EDGE_TOLERANCE = 2;
const FONT_WAIT_LIMIT_MS = 8000;

export function getScrollLimit(doc) {
  const height = (doc.scrollingElement || doc.documentElement)?.scrollHeight;
  return Number.isFinite(height) ? Math.max(0, height - (doc.defaultView?.innerHeight ?? 0)) : Infinity;
}

function textRects(doc, paragraph) {
  if (!doc.createTreeWalker || !doc.createRange) return null;
  const walker = doc.createTreeWalker(paragraph, 4); // SHOW_TEXT
  const nodes = [];
  let length = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.length) continue;
    nodes.push({ node, start: length });
    length += node.length;
  }
  const range = doc.createRange();
  return {
    length,
    at(offset) {
      if (offset < 0 || offset >= length) return null;
      let indexOfNode = nodes.length - 1;
      while (nodes[indexOfNode].start > offset) indexOfNode--;
      const entry = nodes[indexOfNode];
      const index = offset - entry.start;
      // Keep a surrogate pair together when measuring a glyph.
      const start = index > 0 && /[\uDC00-\uDFFF]/.test(entry.node.data[index]) ? index - 1 : index;
      const size = entry.node.data.codePointAt(start) > 0xffff ? 2 : 1;
      range.setStart(entry.node, start);
      range.setEnd(entry.node, start + size);
      const rect = range.getBoundingClientRect();
      return rect.height > 0 ? rect : null;
    },
  };
}

export function getReadingAnchor(doc = typeof document === 'undefined' ? null : document) {
  const scrollY = Math.max(0, doc?.defaultView?.scrollY ?? 0);
  const fallback = { paraIndex: 0, offsetY: 0, scrollY };
  const paragraphs = doc?.querySelectorAll('[data-para-index]');
  if (!paragraphs?.length) return fallback;

  const max = getScrollLimit(doc);
  const isAtTop = scrollY <= EDGE_TOLERANCE;
  const isNearBottom = !isAtTop && scrollY >= max - EDGE_TOLERANCE;
  let first = 0;
  let last = paragraphs.length - 1;
  while (first < last) {
    const middle = Math.floor((first + last) / 2);
    if (paragraphs[middle].getBoundingClientRect().bottom < READING_LINE) first = middle + 1;
    else last = middle;
  }
  const index = isNearBottom ? paragraphs.length - 1 : first;
  const paragraph = paragraphs[index];
  const anchor = {
    paraIndex: Number(paragraph.dataset?.paraIndex ?? index),
    offsetY: READING_LINE - paragraph.getBoundingClientRect().top,
    percent: max > 0 && Number.isFinite(max) ? Math.min(1, Math.max(0, scrollY / max)) : 0,
    scrollY,
    isAtTop,
    isNearBottom,
  };
  if (isAtTop || isNearBottom) return anchor;

  const text = textRects(doc, paragraph);
  if (!text?.length) return anchor;
  // Find the first glyph on the visual line that reaches the reading line.
  let left = 0;
  let right = text.length - 1;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    const rect = text.at(middle);
    if (!rect) return anchor;
    if (rect.bottom <= READING_LINE) left = middle + 1;
    else right = middle;
  }
  const rect = text.at(left);
  if (rect) {
    anchor.charOffset = left;
    anchor.textOffsetY = READING_LINE - rect.top;
  }
  return anchor;
}

export function calculateTargetScrollY(rectTop, currentScrollY, offsetY = 0, lineOffset = READING_LINE) {
  return Math.max(0, Math.round(currentScrollY + rectTop - (lineOffset - offsetY)));
}

export function restoreReadingAnchor(anchor, doc = typeof document === 'undefined' ? null : document) {
  if (!anchor || !doc) return null;
  const win = doc.defaultView;
  if (!win) return null;
  const max = getScrollLimit(doc);
  const paragraph = doc.getElementById(`para-${anchor.paraIndex}`);
  let targetY;
  if (anchor.isAtTop) targetY = 0;
  else if (anchor.isNearBottom && Number.isFinite(max)) targetY = max;
  else if (paragraph) {
    const textRect = Number.isInteger(anchor.charOffset) && textRects(doc, paragraph)?.at(anchor.charOffset);
    targetY = textRect
      ? calculateTargetScrollY(textRect.top, win.scrollY, anchor.textOffsetY)
      : calculateTargetScrollY(paragraph.getBoundingClientRect().top, win.scrollY, anchor.fromCloud ? 0 : anchor.offsetY);
  } else if (anchor.percent > 0 && Number.isFinite(max)) targetY = anchor.percent * max;
  else if (!anchor.fromCloud && Number.isFinite(anchor.scrollY) && doc.querySelector?.('[data-para-index]')) targetY = anchor.scrollY;
  else return null;

  targetY = Math.min(max, Math.max(0, targetY));
  if (win.scrollTo && Math.abs(win.scrollY - targetY) > 0.5) {
    win.scrollTo({ top: targetY, behavior: 'instant' });
  }
  return targetY;
}

export class FontChangeCoordinator {
  constructor({ onRealigned, onSessionEnd } = {}) {
    this.currentSessionId = 0;
    this.scheduledSessionId = null;
    this.activeAnchor = null;
    this.lastTargetY = null;
    this.onRealigned = onRealigned;
    this.onSessionEnd = onSessionEnd;
  }

  prepare(doc = document, anchor = getReadingAnchor(doc)) {
    this.cancel();
    this.activeAnchor = anchor;
    return anchor;
  }

  realign(doc = document, sessionId = this.currentSessionId) {
    if (!this.activeAnchor || sessionId !== this.currentSessionId) return null;
    const targetY = restoreReadingAnchor(this.activeAnchor, doc);
    if (targetY !== null) {
      this.lastTargetY = targetY;
      this.onRealigned?.({ ...this.activeAnchor, targetY, sessionId });
    }
    return targetY;
  }

  scheduleRealignments(doc = document, content = null) {
    if (!this.activeAnchor) return null;
    const sessionId = this.currentSessionId;
    if (this.scheduledSessionId === sessionId) return sessionId;
    this.scheduledSessionId = sessionId;
    const realign = () => this.realign(doc, sessionId);
    const finish = () => {
      if (sessionId !== this.currentSessionId) return;
      realign();
      this.cancel(sessionId);
      this.onSessionEnd?.();
    };

    realign(); // Measure the committed layout before reading fonts.ready.
    const ResizeObserver = doc.defaultView?.ResizeObserver;
    if (content && ResizeObserver) {
      this.observer = new ResizeObserver(realign);
      this.observer.observe(content);
    }
    this.deadline = setTimeout(finish, FONT_WAIT_LIMIT_MS);
    Promise.resolve(doc.fonts?.ready).then(finish, finish);
    return sessionId;
  }

  // Called by Reader on scroll input. Scroll events themselves have no provenance.
  handleUserScroll() {
    this.cancel();
  }

  cancel(sessionId = this.currentSessionId) {
    if (sessionId !== this.currentSessionId) return false;
    clearTimeout(this.deadline);
    this.observer?.disconnect();
    this.deadline = null;
    this.observer = null;
    this.currentSessionId++;
    this.scheduledSessionId = null;
    this.activeAnchor = null;
    this.lastTargetY = null;
    return true;
  }
}
