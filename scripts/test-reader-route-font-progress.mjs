import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4199';
const devMode = process.env.READER_TEST_DEV === '1';
const basePath = devMode ? '/' : '/quangamchingoai/';
const appUrl = origin + basePath;
const mockSupabase = 'https://reader-mock.invalid';
const directory = path.resolve(process.env.READER_TEST_DIST || 'dist');
const chapterUrl = appUrl + '#/novel/review/read/ch1';
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain',
};
const initialTime = Date.now() - 60_000;
const savedAnchor = { paraIndex: 8, charOffset: 600, textOffsetY: 0, percent: 0.5, time: initialTime };
const savedProgress = { ...savedAnchor, chapterId: 'ch1', updatedAt: initialTime };
const indexHtml = devMode ? null : await readFile(path.join(directory, 'index.html'));
const server = devMode ? await (await import('vite')).createServer({
  server: { host: '127.0.0.1', port: 4199, strictPort: true, hmr: false },
}) : null;
await server?.listen();
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser = await chromium.launch({
  channel: executablePath ? undefined : (process.env.PLAYWRIGHT_CHANNEL || 'chrome'),
  executablePath, headless: true,
  ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar'],
});

async function device(width, { font = 'serif', slowFont = 0, anchor = savedAnchor, cloud = null, failFont = false } = {}) {
  const mobile = width !== 1280;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? (width === 320 ? 568 : 844) : 800 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  let fontRequests = 0;
  let blockedFont = null;
  let unblockFont;
  const json = (route, value, status = 200) => route.fulfill({
    status, contentType: 'application/json', body: JSON.stringify(value),
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS' },
  });

  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (cloud && url.origin === mockSupabase) {
      if (method === 'OPTIONS') return json(route, {});
      if (url.pathname === '/rest/v1/progress') {
        if (method === 'GET') {
          const single = route.request().headers().accept?.includes('vnd.pgrst.object');
          const snapshot = structuredClone(cloud.row);
          cloud.onRead?.();
          await cloud.holdRead;
          return json(route, single ? snapshot : [snapshot]);
        }
        const row = route.request().postDataJSON();
        if (method === 'POST') {
          cloud.inserts = (cloud.inserts || 0) + 1;
          return json(route, { code: '23505', message: 'duplicate key' }, 409);
        }
        cloud.writes.push(row);
        const condition = url.searchParams.get('updated_at');
        if (!condition || cloud.row.updated_at < Number(condition.replace('lt.', ''))) {
          cloud.row = { ...cloud.row, ...row };
          return json(route, [cloud.row]);
        }
        return json(route, []);
      }
      if (url.pathname.startsWith('/auth/v1/')) return json(route, { id: 'reader-test-user' });
      return json(route, []);
    }
    if (url.origin !== origin || !url.pathname.startsWith(basePath)) return route.abort();
    const assetPath = url.pathname.slice(basePath.length);
    if (assetPath === 'seed') return route.fulfill({ contentType: 'text/html', body: '<title>Seed</title>' });
    if (/literata.*\.woff2$/i.test(url.pathname)) {
      fontRequests++;
      if (blockedFont) await blockedFont;
      else if (slowFont) await delay(slowFont);
      if (failFont) return route.abort();
    }
    if (devMode) return route.continue();
    if (!assetPath) return route.fulfill({ contentType: 'text/html', body: indexHtml });
    const file = path.resolve(directory, decodeURIComponent(assetPath));
    assert.ok(file.startsWith(directory + path.sep));
    try {
      return await route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: await readFile(file) });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return route.fulfill({ status: 404 });
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (cloud) {
    await page.addInitScript((url) => {
      window.__ALLOW_LOCAL_SYNC__ = true;
      window.__SUPABASE_URL__ = url;
      window.__SUPABASE_ANON_KEY__ = 'reader-local-test-public-key';
    }, mockSupabase);
  }
  await page.addInitScript(() => {
    window.readerProgressWrites = [];
    window.addEventListener('tcl_reading_progress_changed', ({ detail }) => window.readerProgressWrites.push(detail.progress));
  });

  await page.goto(appUrl + 'seed');
  await page.evaluate(async ({ font, anchor, savedProgress, hasCloud }) => {
    const sentence = 'Ánh trăng 🌙 soi qua hàng cây, tiếng gió vọng lại trong hành lang, rồi chìm vào màn mưa. '.normalize('NFD');
    const text = Array.from({ length: 16 }, (_, i) =>
      'Đoạn ' + i + ' ' + Array.from({ length: 24 }, (_, j) => 'Dòng ' + j + ' ' + sentence).join(''),
    ).join('\n\n');
    const request = indexedDB.open('thien-co-lau', 1);
    await new Promise((resolve, reject) => {
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('novels', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        const chapters = db.createObjectStore('chapters', { keyPath: 'id' });
        chapters.createIndex('novelId', 'novelId');
        chapters.createIndex('novelId_order', ['novelId', 'order']);
      };
      request.onerror = reject;
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['novels', 'chapters'], 'readwrite');
        tx.objectStore('novels').put({ id: 'review', title: 'Reader test', chapterCount: 2 });
        tx.objectStore('chapters').put({ id: 'ch1', novelId: 'review', order: 1, title: 'Ch1', content: text });
        tx.objectStore('chapters').put({ id: 'ch2', novelId: 'review', order: 2, title: 'Ch2', content: 'Chương ngắn.' });
        tx.onerror = reject;
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
    localStorage.setItem('tcl_reading_settings', JSON.stringify({ fontFamily: font, fontSize: 18, lineHeight: 1.85, theme: 'dark' }));
    localStorage.setItem('tcl_library', JSON.stringify([{ id: 'review', title: 'Reader test', chapterCount: 2 }]));
    localStorage.setItem('tcl_auto_sync', 'false');
    localStorage.setItem('tcl_realtime_enabled', 'false');
    if (hasCloud) {
      localStorage.setItem('tcl_sync_ledger', JSON.stringify({
        novels: { review: { lastSyncedProgressAt: savedProgress.updatedAt } },
      }));
      localStorage.setItem('sb-reader-mock-auth-token', JSON.stringify({
        access_token: 'reader-fake-token', refresh_token: 'reader-fake-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'reader-test-user' },
      }));
    }
    localStorage.setItem('tcl_progress_review', JSON.stringify(savedProgress));
    if (anchor) localStorage.setItem('scroll_pos_review_ch1', JSON.stringify(anchor));
  }, { font, anchor, savedProgress, hasCloud: Boolean(cloud) });

  return {
    context, page, errors,
    get fontRequests() { return fontRequests; },
    holdFont() { blockedFont = new Promise(resolve => { unblockFont = resolve; }); },
    releaseFont() { unblockFont?.(); blockedFont = null; },
  };
}

async function openReader(page, url = chapterUrl) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#para-0').waitFor();
  await page.bringToFront();
}

const scrollY = page => page.evaluate(() => window.scrollY);
const progress = page => page.evaluate(() => JSON.parse(localStorage.getItem('tcl_progress_review')));
const writes = page => page.evaluate(() => window.readerProgressWrites);
const waitForReading = (page, since = initialTime) => page.waitForFunction(
  timestamp => JSON.parse(localStorage.getItem('tcl_progress_review')).updatedAt > timestamp,
  since, { timeout: 8000 },
);
function textY(page, anchor = savedAnchor) {
  return page.locator(`#para-${anchor.paraIndex}`).evaluate((paragraph, offset) => {
    const range = document.createRange();
    range.setStart(paragraph.firstChild, offset);
    range.setEnd(paragraph.firstChild, offset + 1);
    return range.getBoundingClientRect().top;
  }, anchor.charOffset);
}
async function ready(page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function settings(page) {
  await page.getByRole('button', { name: 'Cài đặt đọc' }).evaluate(button => button.click());
}
async function choose(page, name) {
  await page.getByRole('button', { name, exact: true }).click();
}
async function swipe(page, pixels) {
  const cdp = await page.context().newCDPSession(page);
  const x = 145;
  const start = 440;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: start - pixels * i / 6 }] });
    await delay(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
async function verifyNoProgress(page, message) {
  // Exercise both the pending save and the tab-exit flush.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.deepEqual(await progress(page), savedProgress, message);
  assert.deepEqual(await writes(page), [], message);
}
function closeDevice(device) {
  assert.deepEqual(device.errors, []);
  return device.context.close();
}

async function verifyVietnameseShaping(page) {
  const accents = ['ề', 'ố', 'ầ', 'ế', 'ấ', 'ợ', 'ẵ'];
  const words = ['Huyền', 'tối', 'trầm', 'biết', 'lần', 'nhất', ...accents];
  const spans = await page.locator('#para-0').evaluate((paragraph, words) => {
    const container = document.createElement('span');
    container.id = 'vietnamese-font-probe';
    container.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none;white-space:nowrap';
    paragraph.append(container);
    const spans = [];
    for (const [index, word] of words.entries()) {
      for (const form of ['NFC', 'NFD']) {
        const span = document.createElement('span');
        span.id = `vietnamese-${index}-${form}`;
        span.style.display = 'inline-block';
        span.style.textIndent = '0';
        span.textContent = word.normalize(form);
        container.append(span);
        spans.push(span.id);
      }
    }
    // Force layout so the combining-mark fallback can start loading.
    container.getBoundingClientRect();
    return spans;
  }, words);
  const cdp = await page.context().newCDPSession(page);
  try {
    await ready(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const widths = await page.evaluate(ids => ids.map(id => {
      const span = document.getElementById(id);
      const range = document.createRange();
      range.selectNodeContents(span);
      return { width: range.getBoundingClientRect().width, text: range.toString() };
    }), spans);
    const stack = await page.locator('#para-0').evaluate(para => getComputedStyle(para).fontFamily);
    const used = new Set();
    for (const [index, word] of words.entries()) {
      const [nfc, nfd] = widths.slice(index * 2, index * 2 + 2);
      const isAccent = index >= words.length - accents.length;
      assert.equal(nfc.text, word.normalize('NFC'));
      assert.equal(nfd.text, word.normalize('NFD'), 'DOM Range must preserve stored Unicode form');
      // The boundary between a subset and its full face can change kerning.
      const tolerance = isAccent ? 0.2 : 0.75;
      assert.ok(Math.abs(nfc.width - nfd.width) <= tolerance,
        `${stack}: unexpected NFC/NFD advance for ${word} (${nfc.width}px / ${nfd.width}px)`);
      // For a single accented vowel, a spacing accent must not become a second glyph.
      if (!isAccent) continue;
      for (const selector of spans.slice(index * 2, index * 2 + 2)) {
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#' + selector });
        const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
        assert.equal(fonts.reduce((count, font) => count + font.glyphCount, 0), 1,
          `${stack}: ${selector} must not render a spacing accent (${JSON.stringify(fonts)})`);
        const [font] = fonts;
        const expected = stack.startsWith('Literata') ? 'Literata' : stack.startsWith('"Patrick Hand"') ? 'Patrick Hand' : null;
        if (expected) assert.equal(font.familyName, expected, `${stack} must shape the complete grapheme`);
        used.add(font.familyName);
      }
    }
    console.log('Vietnamese NFC/NFD', stack, [...used].join(', '));
  } finally {
    await cdp.detach();
    await page.locator('#vietnamese-font-probe').evaluate(probe => probe.remove());
  }
}

try {
  if (!devMode) {
    const dev = await device(1280);
    const { page } = dev;
    await openReader(page);
    await ready(page);
    const fonts = await page.evaluate(async () => {
      const files = new Set();
      for (const stylesheet of document.styleSheets) {
        if (!stylesheet.href || !stylesheet.href.startsWith(location.origin + '/quangamchingoai/')) continue;
        for (const rule of stylesheet.cssRules) {
          if (rule.type !== CSSRule.FONT_FACE_RULE || !/Literata|Patrick Hand/.test(rule.style.fontFamily)) continue;
          for (const [, asset] of rule.style.getPropertyValue('src').matchAll(/url\("([^"]+)"\)/g)) {
            files.add(new URL(asset, stylesheet.href).href);
          }
        }
      }
      // Load each URL directly, including TTF and subsets that the fixture may not use.
      await Promise.all(Array.from(files, async (file, index) => {
        await new FontFace(`ReaderAsset${index}`, `url("${file}")`).load();
      }));
      return [...files];
    });
    assert.equal(fonts.filter(url => url.endsWith('.woff2')).length, 9, 'All WOFF2 subsets must decode');
    assert.equal(fonts.filter(url => url.endsWith('.ttf')).length, 3, 'All TTF fallbacks must decode');
    assert.ok(fonts.every(url => url.startsWith(appUrl + 'assets/')), 'Fonts must load from the Pages project path');

    for (const family of ['literata', 'patrick-hand']) {
      const expected = await readFile(new URL(`../src/assets/fonts/${family}/OFL.txt`, import.meta.url), 'utf8');
      const shipped = await page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Missing license ${url}`);
        return response.text();
      }, appUrl + `fonts/${family}/OFL.txt`);
      assert.equal(shipped, expected);
    }
    await settings(page);
    for (const [label, family] of [
      ['Be Vietnam Pro', 'Be Vietnam Pro'], ['Serif', 'Noto Serif'], ['Literata', 'Literata'],
      ['Patrick Hand', 'Patrick Hand'], ['Sans', 'Noto Sans'], ['Mono', 'Courier New'],
    ]) {
      await choose(page, label);
      const rendered = await page.locator('#para-0').evaluate(para => getComputedStyle(para).fontFamily);
      assert.ok(rendered.includes(family), `${label} must apply the selected font stack`);
      await verifyVietnameseShaping(page);
    }
    await ready(page);
    await verifyNoProgress(page, 'Selecting each production font must preserve progress');
    await closeDevice(dev);
    console.log('GitHub Pages project path: 9 WOFF2, 3 TTF, 2 OFL and all 6 Reader options verified.');
  }
  for (const [width, slowFont] of [[1280, 650], [390, 1000], [320, 2200]]) {
    const dev = await device(width, { slowFont });
    const { page } = dev;
    await openReader(page);
    await ready(page);
    const before = await textY(page);
    assert.ok(Math.abs(before - 70) <= 2);
    await settings(page);
    await choose(page, 'Literata');
    await ready(page);
    assert.ok(dev.fontRequests > 0, 'Must request the delayed font');
    const after = await textY(page);
    assert.ok(Math.abs(after - before) <= 2, 'Font swap must preserve glyph position');
    await verifyNoProgress(page, 'Opening settings and switching font must preserve progress');

    for (const name of ['Patrick Hand', 'Serif', 'Literata', 'Serif', 'Literata']) await choose(page, name);
    await ready(page);
    const afterRapid = await textY(page);
    assert.ok(Math.abs(afterRapid - before) <= 2, 'Rapid font swaps must preserve the original glyph');
    await verifyNoProgress(page, 'Rapid switches must preserve progress');

    const requestsBeforeReload = dev.fontRequests;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#para-8').waitFor();
    await ready(page);
    assert.ok(dev.fontRequests > requestsBeforeReload, 'Reload must hit the delayed font route again');
    const reloaded = await textY(page);
    assert.ok(Math.abs(reloaded - before) <= 2, 'Reload after cold font load must preserve glyph');
    await verifyNoProgress(page, 'Cold restore must preserve progress');

    if (width === 1280) {
      await page.evaluate(() => {
        window.addEventListener('scroll', () => {
          window.dispatchEvent(new PageTransitionEvent('pagehide'));
        }, { once: true, passive: true });
      });
      await page.mouse.move(600, 280);
      await page.mouse.wheel(0, 540);
    } else {
      await swipe(page, 220);
    }
    await waitForReading(page);
    assert.ok(Number.isInteger((await progress(page)).charOffset), 'Native reading input must save a character anchor');
    if (width !== 1280) {
      await page.waitForTimeout(650);
      const stopped = await scrollY(page);
      assert.ok(Math.abs((await progress(page)).scrollTop - stopped) <= 1, 'Final inertial movement must be saved');
    }
    console.log(width, { slowFont, before, after, afterRapid, reloaded, maxDrift: Math.max(...[after, afterRapid, reloaded].map(y => Math.abs(y - before))) });
    await closeDevice(dev);
  }

  {
    const dev = await device(1280);
    const { page } = dev;
    await openReader(page);
    await ready(page);
    for (const [key, direction] of [
      ['ArrowDown', 1], ['ArrowUp', -1], ['PageDown', 1], ['PageUp', -1],
      ['Space', 1], ['Shift+Space', -1], ['End', 1], ['Home', -1],
    ]) {
      const previous = await progress(page);
      const y = await scrollY(page);
      await page.keyboard.press(key);
      await waitForReading(page, previous.updatedAt).catch(async error => {
        throw new Error(`${key} did not save progress (scrollY ${y} → ${await scrollY(page)})`, { cause: error });
      });
      await page.waitForTimeout(250); // Includes keyboard smooth scroll and its final save.
      assert.ok(((await scrollY(page)) - y) * direction > 0, key);
      const saved = await progress(page);
      assert.ok((saved.scrollTop - y) * direction > 0, `${key} must persist movement`);
      if (key === 'Home') assert.equal(saved.isAtTop, true);
      if (key === 'End') assert.equal(saved.isNearBottom, true);
    }
    const beforeTrackpad = await progress(page);
    await page.mouse.move(600, 280);
    for (const delta of [6, 13, 26, 48, 25, 12, 5]) await page.mouse.wheel(0, delta);
    await waitForReading(page, beforeTrackpad.updatedAt);
    await page.waitForTimeout(250);
    const beforeDrag = await progress(page);
    const { x, y } = await page.evaluate(() => ({
      x: innerWidth - 3,
      y: Math.floor(scrollY * innerHeight / document.scrollingElement.scrollHeight) + 8,
    }));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 180, { steps: 10 });
    await page.mouse.up();
    await waitForReading(page, beforeDrag.updatedAt);
    assert.ok((await progress(page)).scrollTop > beforeDrag.scrollTop, 'Native scrollbar drag must save');
    await page.waitForTimeout(250);
    const previous = await progress(page);
    await page.evaluate(() => window.scrollBy({ top: 300, behavior: 'instant' }));
    await page.waitForTimeout(250);
    assert.deepEqual(await progress(page), previous, 'Bare scrollTo must not record progress');

    await page.evaluate(() => {
      window.addEventListener('scroll', () => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        try {
          document.dispatchEvent(new Event('visibilitychange'));
          window.readerHiddenProgress = JSON.parse(localStorage.getItem('tcl_progress_review'));
        } finally {
          delete document.visibilityState;
        }
      }, { once: true });
    });
    await page.mouse.move(600, 280);
    await page.mouse.wheel(0, 120);
    await waitForReading(page, previous.updatedAt);
    const hidden = await page.evaluate(() => window.readerHiddenProgress);
    assert.ok(hidden.updatedAt > previous.updatedAt, 'Visibility loss must synchronously save pending progress');
    await closeDevice(dev);
  }

  for (const failFont of [true, false]) {
    const dev = await device(390, { failFont });
    const { page } = dev;
    await openReader(page);
    await ready(page);
    dev.holdFont();
    await settings(page);
    await choose(page, 'Literata');
    await page.waitForFunction(() => document.fonts.status === 'loading');
    if (!failFont) await delay(8300); // Cross the coordinator's real deadline.
    dev.releaseFont();
    await ready(page);
    assert.ok(Math.abs((await textY(page)) - 70) <= 2, 'Font failure or late success must preserve glyph');
    await page.setViewportSize({ width: 844, height: 390 });
    await ready(page);
    const rotatedY = await textY(page);
    assert.ok(Math.abs(rotatedY - 70) <= 2, `Rotation must preserve glyph (got ${rotatedY}px, failed font = ${failFont})`);
    await page.setViewportSize({ width: 320, height: 568 });
    await ready(page);
    assert.ok(Math.abs((await textY(page)) - 70) <= 2, 'Narrowing must preserve glyph');
    await verifyNoProgress(page, 'Font failure, late success and viewport changes must preserve progress');
    await closeDevice(dev);
  }

  for (const anchor of [
    { ...savedAnchor, paraIndex: 0, isAtTop: true },
    { ...savedAnchor, isNearBottom: true },
  ]) {
    const dev = await device(320, { anchor });
    const { page } = dev;
    await openReader(page);
    await settings(page);
    await choose(page, 'Literata');
    await ready(page);
    const limit = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight);
    assert.ok(Math.abs((await scrollY(page)) - (anchor.isAtTop ? 0 : limit)) <= 2);
    await verifyNoProgress(page, 'Chapter boundaries must preserve progress');
    await closeDevice(dev);
  }
  for (const anchor of [
    { paraIndex: 8, scrollY: 300, percent: 0.2, time: initialTime },
    { percent: 0.4, time: initialTime, fromCloud: true },
  ]) {
    const dev = await device(390, { anchor });
    const { page } = dev;
    await openReader(page);
    await ready(page);
    if (anchor.paraIndex !== undefined) {
      const top = await page.locator('#para-8').evaluate(para => para.getBoundingClientRect().top);
      assert.ok(Math.abs(top - 70) <= 2, 'Legacy paragraph anchor must keep priority');
    } else {
      const fraction = await page.evaluate(() => scrollY / (document.scrollingElement.scrollHeight - innerHeight));
      assert.ok(Math.abs(fraction - anchor.percent) < 0.001, 'Legacy percent-only anchor must restore');
    }
    await verifyNoProgress(page, 'Passive legacy restore must preserve progress');
    await closeDevice(dev);
  }
  {
    const dev = await device(390);
    const { page } = dev;
    await openReader(page, appUrl + '#/novel/review/read/ch2');
    await settings(page);
    await choose(page, 'Patrick Hand');
    await ready(page);
    assert.equal(await scrollY(page), 0, 'Short chapter must remain at start');
    await verifyNoProgress(page, 'Passive short chapter open and font change must not write progress');
    await closeDevice(dev);
  }

  for (const action of ['read', 'chapter', 'unmount']) {
    const dev = await device(390);
    const { page } = dev;
    await openReader(page);
    dev.holdFont();
    await settings(page);
    await choose(page, 'Literata');
    await page.waitForFunction(() => document.fonts.status === 'loading');
    await page.keyboard.press('Escape');
    if (action === 'read') {
      await swipe(page, 220);
      await waitForReading(page);
      // Let native touch momentum and its last captured progress complete before loading the font.
      await page.waitForTimeout(800);
      const beforeRelease = await progress(page);
      const beforeGlyph = await textY(page, beforeRelease);
      dev.releaseFont();
      await ready(page);
      assert.ok(Math.abs((await textY(page, beforeRelease)) - beforeGlyph) <= 2, 'Late font must preserve the glyph reached by native input');
      assert.deepEqual(await progress(page), beforeRelease);
    } else {
      // Go through React Router while the earlier font promise is unresolved.
      if (action === 'chapter') {
        await page.getByRole('button', { name: 'Chương sau' }).last().evaluate(button => button.click());
        await page.getByText('Chương ngắn.').waitFor();
        assert.equal((await progress(page)).chapterId, 'ch2', 'Explicit chapter nav must still save');
      } else {
        await page.evaluate(() => { location.hash = '#/'; });
        await page.locator('#para-0').waitFor({ state: 'detached' });
      }
      // ScrollRestorer scrolls home smoothly, independently of the held font request.
      await page.waitForFunction(() => window.scrollY === 0);
      await page.evaluate(() => {
        const scrollTo = window.scrollTo;
        window.readerScrollCommands = [];
        window.scrollTo = (...args) => {
          window.readerScrollCommands.push(args);
          return scrollTo.apply(window, args);
        };
      });
      dev.releaseFont();
      await ready(page);
      assert.equal(await scrollY(page), 0, 'Late callback from previous chapter must not scroll the new view');
      assert.deepEqual(await page.evaluate(() => window.readerScrollCommands), [], 'The previous font must not issue a scroll command');
      assert.ok((await writes(page)).every(entry => entry.chapterId !== 'ch1'));
    }
    await closeDevice(dev);
  }

  {
    const cloud = { row: { user_id: 'reader-test-user', novel_id: 'review', data: savedProgress, updated_at: initialTime }, writes: [] };
    const a = await device(1280, { cloud });
    const b = await device(390, { cloud });
    await Promise.all([openReader(a.page), openReader(b.page)]);
    await b.page.waitForFunction(() => window.__TCL_TEST_HARNESS__);
    await swipe(b.page, 220);
    await waitForReading(b.page);
    await b.page.evaluate(async () => {
      const { engine, supa } = window.__TCL_TEST_HARNESS__;
      await engine.syncReadingProgress(supa.supabase, 'reader-test-user', ['review']);
    });
    assert.equal(cloud.writes.length, 1, 'Device B must write its native reading position');
    const newer = structuredClone(cloud.row);
    await settings(a.page);
    await choose(a.page, 'Literata');
    await ready(a.page);
    await verifyNoProgress(a.page, 'Device A font change must not create progress');
    const flushed = await a.page.evaluate(async lastSyncedAt => {
      const { auto } = window.__TCL_TEST_HARNESS__;
      const { getLatestSyncLedger, saveSyncLedger } = window.__TCL_TEST_HARNESS__.ledger;
      const ledger = await getLatestSyncLedger('reader-test-user');
      ledger.lastSyncedAt = lastSyncedAt;
      ledger.novels.review = { lastSyncedProgressAt: lastSyncedAt };
      await saveSyncLedger(ledger, 'reader-test-user');
      localStorage.setItem('tcl_auto_sync', 'true');
      return auto.flushReadingProgress();
    }, savedProgress.updatedAt);
    assert.deepEqual(flushed, { flushed: 0 }, 'Flush must run with a valid mock session');
    assert.equal(cloud.writes.length, 1, 'Device A must not attempt a write on flush');
    assert.deepEqual(cloud.row, newer, 'Device B progress must survive Device A font change');
    await a.page.evaluate(() => localStorage.setItem('tcl_auto_sync', 'false'));
    await a.page.reload({ waitUntil: 'domcontentloaded' });
    await a.page.locator('#para-8').waitFor();
    await ready(a.page);
    assert.deepEqual(await progress(a.page), newer.data, 'Reload must restore the device B character anchor and timestamp');
    assert.equal(cloud.writes.length, 1, 'Cloud restore must not echo a write');
    assert.equal(cloud.inserts, undefined, 'Passive restore must not attempt an insert');
    await closeDevice(a);
    await closeDevice(b);
  }

  {
    const newer = { chapterId: 'ch2', percent: 0, paraIndex: 0, scrollTop: 0, updatedAt: initialTime + 1 };
    const cloud = { row: {
      user_id: 'reader-test-user', novel_id: 'review', data: newer, updated_at: newer.updatedAt,
    }, writes: [] };
    const dev = await device(390, { cloud });
    await dev.page.goto(chapterUrl, { waitUntil: 'domcontentloaded' });
    await dev.page.getByText('Chương ngắn.').waitFor();
    assert.ok(dev.page.url().endsWith('/ch2'), 'Initial pull must navigate even if effects are replayed');
    assert.deepEqual(await progress(dev.page), newer);
    assert.deepEqual(cloud.writes, []);
    await closeDevice(dev);
  }

  {
    const cloud = { row: {
      user_id: 'reader-test-user', novel_id: 'review',
      data: savedProgress, updated_at: initialTime,
    }, writes: [] };
    const dev = await device(1280, { cloud });
    const { page } = dev;
    await openReader(page);
    await ready(page);
    cloud.row.updated_at = initialTime + 1;
    let releaseRead;
    cloud.holdRead = new Promise(resolve => { releaseRead = resolve; });
    const started = new Promise(resolve => { cloud.onRead = resolve; });
    const pulling = page.evaluate(() => window.__TCL_TEST_HARNESS__.engine.pullNovelProgressNow('review'));
    await started;
    await page.keyboard.press('PageDown');
    await waitForReading(page);
    await page.waitForTimeout(300);
    const latest = await progress(page);
    releaseRead();
    assert.equal((await pulling).updated, false, 'A pull in flight must re-read local progress before applying');
    assert.deepEqual(await progress(page), latest);

    cloud.holdRead = new Promise(resolve => { releaseRead = resolve; });
    const syncStarted = new Promise(resolve => { cloud.onRead = resolve; });
    const syncing = page.evaluate(() => {
      const { engine, supa } = window.__TCL_TEST_HARNESS__;
      return engine.syncReadingProgress(supa.supabase, 'reader-test-user', ['review']);
    });
    await syncStarted;
    const newer = { ...cloud.row, data: { ...savedProgress, paraIndex: 10 }, updated_at: latest.updatedAt + 1 };
    cloud.row = newer;
    releaseRead();
    assert.deepEqual(await syncing, { progressPushed: 0, progressPulled: 0 });
    assert.deepEqual(cloud.row, newer, 'A cloud update between GET and PATCH must survive');
    assert.equal(cloud.inserts, 1, 'Insert against the existing row must be rejected');
    await closeDevice(dev);
  }
  {
    const cloud = { row: {
      user_id: 'reader-test-user', novel_id: 'review', data: savedProgress, updated_at: initialTime,
    }, writes: [] };
    const dev = await device(1280, { cloud });
    const { page } = dev;
    await openReader(page);
    await ready(page);
    const incoming = { ...savedProgress, charOffset: 900, updatedAt: Date.now() + 1000 };
    await page.evaluate(incoming => {
      window.addEventListener('scroll', () => {
        window.__TCL_TEST_HARNESS__.engine.applyCloudReadingProgress('review', incoming, incoming.updatedAt);
        window.dispatchEvent(new PageTransitionEvent('pagehide'));
      }, { once: true });
    }, incoming);
    await page.keyboard.press('PageDown');
    await waitForReading(page);
    await delay(650);
    assert.deepEqual(await progress(page), incoming, 'A pending write and the remaining scroll animation must yield to newly applied cloud progress');
    assert.deepEqual(await writes(page), [incoming]);
    await closeDevice(dev);
  }
  {
    const runs = Number(process.env.READER_TEST_RESIZE_RUNS || 4);
    const dev = await device(390);
    const { page, context } = dev;
    await openReader(page);
    await ready(page);
    const cdp = await context.newCDPSession(page);
    const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: y === undefined ? [] : [{ x: 145, y }],
    });
    let inertialRuns = 0;
    for (let run = 0; run < runs; run++) {
      const previousProgress = await progress(page);
      await page.setViewportSize({ width: 390, height: 844 });
      const startY = await page.evaluate(distance => {
        window.scrollTo({ top: document.scrollingElement.scrollHeight - innerHeight - distance, behavior: 'instant' });
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(scrollY))));
      }, 780 + (run % 4) * 290);
      await page.evaluate(() => {
        const listeners = new AbortController();
        const swipe = { listeners, samples: [], releaseY: null, lastMotionAt: performance.now() };
        window.resizeSwipe = swipe;
        const sample = () => {
          swipe.samples.push({ y: scrollY, limit: document.scrollingElement.scrollHeight - innerHeight });
          swipe.lastMotionAt = performance.now();
        };
        sample();
        for (const event of ['scroll', 'resize']) addEventListener(event, sample, { signal: listeners.signal });
        addEventListener('touchend', () => { swipe.releaseY = scrollY; }, { signal: listeners.signal });
      });
      await touch('touchStart', 620);
      for (const y of [570, 490, 380, 265]) {
        await touch('touchMove', y);
        if (y === 490 && run % 3 === 1) await page.setViewportSize({ width: 390, height: 825 });
        await delay(16 + (run % 5) * 3);
      }
      await touch('touchEnd');
      await page.setViewportSize({ width: 390, height: 806 + run % 7 });
      await delay(75 + (run % 7) * 8);
      await page.setViewportSize({ width: 390, height: 850 + run % 11 });
      await page.waitForFunction(() => performance.now() - window.resizeSwipe.lastMotionAt >= 180);
      const { samples, releaseY, stopped } = await page.evaluate(() => {
        const { listeners, samples, releaseY } = window.resizeSwipe;
        listeners.abort();
        return { samples, releaseY, stopped: scrollY };
      });
      assert.notEqual(releaseY, null, `Swipe ${run + 1} must release its touch`);
      assert.ok(stopped > startY + 250, `Swipe ${run + 1} must move down`);
      if (stopped > releaseY + 40) inertialRuns++;
      for (let i = 1; i < samples.length; i++) {
        const { y, limit } = samples[i];
        const expectedMinimum = Math.min(samples[i - 1].y, limit);
        assert.ok(y >= expectedMinimum - 2, `Swipe ${run + 1} jumped up ${expectedMinimum - y}px at limit ${limit}`);
      }
      await waitForReading(page, previousProgress.updatedAt);
      const savedY = (await progress(page)).scrollTop;
      // The final frame can be a native clamp or arrive after a resize-induced scrollend.
      assert.ok(savedY > startY && samples.some(({ y }) => Math.abs(y - savedY) <= 1),
        `Swipe ${run + 1} must save a position reached during the swipe`);
    }
    assert.ok(inertialRuns > 0, 'Height changes must also be exercised during native inertia');
    await cdp.detach();
    await closeDevice(dev);
    console.log(`Mobile Chrome: ${runs} near-end swipes with height changes and saved progress verified (${inertialRuns} with momentum after release).`);
  }
  console.log(`Reader route regression passed with outbound requests blocked (${devMode ? 'Vite dev / StrictMode' : 'production build'}).`);
} finally {
  await browser.close();
  await server?.close();
}
