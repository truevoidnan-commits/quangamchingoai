import { getScrollLimit } from './readingAnchor.js';

const SCROLL_KEYS = { ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1, End: 1, Home: -1 };
const CONTROL = 'button, a, input, textarea, select, [contenteditable], [role="dialog"]';

// Native scroll events also fire for scrollTo, font reflow and scroll clamping.
// Track a native input gesture separately, and require actual viewport movement.
export function trackReaderScroll(win, { onIntent, onScroll }) {
  const doc = win.document;
  let direction = 0;
  let draggingScrollbar = false;
  let touch = null;
  let idleTimer;
  let moved = false;
  let lastY = win.scrollY;
  let lastLimit = getScrollLimit(doc);
  let viewportWidth = win.innerWidth;

  const reset = () => {
    direction = 0;
    draggingScrollbar = false;
    win.clearTimeout(idleTimer);
    moved = false;
    lastY = win.scrollY;
    lastLimit = getScrollLimit(doc);
  };
  const expireAfter = (delay) => {
    win.clearTimeout(idleTimer);
    if (!draggingScrollbar) idleTimer = win.setTimeout(reset, delay);
  };
  const begin = (nextDirection) => {
    if (!nextDirection) return;
    if (!direction) {
      // A passive wheel can move on the compositor before the input handler runs.
      // Compare against the last delivered scroll event.
      onIntent();
    }
    direction = nextDirection;
    moved = false;
    expireAfter(240);
  };
  const scroll = (event) => {
    const y = win.scrollY;
    const limit = getScrollLimit(doc);
    const delta = y - lastY;
    const matched = direction && (direction === 2 || direction === Math.sign(delta));
    const layoutChanged = limit !== lastLimit;
    lastY = y;
    lastLimit = limit;
    if (event.isTrusted && delta && matched && !layoutChanged) {
      moved = true;
      expireAfter(120);
      onScroll();
    }
  };
  const blocked = (event) => event.defaultPrevented || event.target?.closest?.(CONTROL);
  const wheel = (event) => {
    if (!event.isTrusted || event.defaultPrevented || event.ctrlKey || !event.deltaY) return;
    if (event.target?.closest?.('[role="dialog"], input, textarea, select, [contenteditable]')) return;
    begin(Math.sign(event.deltaY));
  };
  const keydown = (event) => {
    if (!event.isTrusted || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable], [role="dialog"]')) return;
    if (event.key === ' ' && event.target?.closest?.('button, a')) return;
    const step = event.key === ' ' ? (event.shiftKey ? -1 : 1) : SCROLL_KEYS[event.key];
    if (step) begin(step);
  };
  const touchstart = (event) => {
    touch = event.isTrusted && !blocked(event) && event.touches.length === 1 ? event.touches[0] : null;
  };
  const touchmove = (event) => {
    if (!touch || !event.isTrusted || event.defaultPrevented || event.touches.length !== 1) return;
    const { clientX, clientY } = event.touches[0];
    const delta = touch.clientY - clientY;
    if (Math.abs(delta) < 3 || Math.abs(delta) <= Math.abs(touch.clientX - clientX)) return;
    begin(Math.sign(delta));
    touch = event.touches[0];
  };
  const touchend = () => { touch = null; };
  const pointerdown = (event) => {
    if (!event.isTrusted || event.pointerType !== 'mouse' || event.button !== 0) return;
    reset();
    const width = doc.documentElement.clientWidth;
    if (event.clientX >= width && win.innerWidth > width) {
      draggingScrollbar = true;
      begin(2);
    }
  };
  const pointerup = () => {
    if (!draggingScrollbar) return;
    draggingScrollbar = false;
    expireAfter(120);
  };
  const resize = () => {
    // Keep tracking momentum. The scroll handler still filters changes to the scroll limit.
    if (win.innerWidth === viewportWidth) return;
    viewportWidth = win.innerWidth;
    reset();
  };
  const listeners = {
    // A previous scripted scroll can finish just after a new keydown.
    scroll, scrollend: () => { if (!draggingScrollbar && moved) reset(); },
    wheel, keydown, touchstart, touchmove, touchend, touchcancel: touchend,
    pointerdown, pointerup, pointercancel: pointerup, blur: reset, resize,
  };
  for (const [type, handler] of Object.entries(listeners)) win.addEventListener(type, handler, { passive: true });
  return {
    reset,
    start: begin,
    dispose() {
      reset();
      for (const [type, handler] of Object.entries(listeners)) win.removeEventListener(type, handler);
    },
  };
}
