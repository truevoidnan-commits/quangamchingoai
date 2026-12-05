import assert from 'node:assert/strict';
import { mockPublishNovelContent } from './fixtures/novel-content-rpc.mjs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash, randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { createServer as createViteServer } from 'vite';

const novelId = 'p0-novel';
const userId = 'p0-user';
const path = `${userId}/${novelId}.json.gz`;
const chapters = Array.from({ length: 2190 }, (_, order) => ({
  id: `chapter-${order + 1}`, novelId, order, title: `Chapter ${order + 1}`,
  content: `Original text ${order + 1}`, updatedAt: 1000,
}));
let row, objects, trace, downloadError, metadataError, onDownload, onStaged, beforePublish, enforceLegacyGuard;
function reset() {
  row = { id: novelId, user_id: userId, title: 'P0 novel', chapter_count: 2190,
    content_path: path, content_updated_at: 2000, updated_at: 2000, deleted_at: null };
  objects = new Map([[path, gzipSync(JSON.stringify(chapters))]]);
  trace = [];
  downloadError = metadataError = false;
  onDownload = onStaged = beforePublish = null;
  enforceLegacyGuard = false;
}
reset();

const vite = await createViteServer({
  configFile: false, appType: 'custom', cacheDir: 'node_modules/.vite-p0-sync',
  esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true, hmr: false, watch: null },
  plugins: [{
    name: 'p0-sync-page-fixture',
    resolveId(id) { if (id === '/p0-sync-page.js') return id; },
    load(id) {
      if (id !== '/p0-sync-page.js') return;
      return `
        import { createElement } from 'react';
        import { createRoot } from 'react-dom/client';
        import { MemoryRouter } from 'react-router-dom';
        import SyncPage from '/src/pages/SyncPage.jsx';
        export function mount() {
          createRoot(document.body.appendChild(document.createElement('div')))
            .render(createElement(MemoryRouter, null, createElement(SyncPage)));
        }
      `;
    },
  }],
});
const origin = 'http://127.0.0.1:4199';
let browser;
const failures = [];
const readPayload = key => JSON.parse(gunzipSync(objects.get(key)));
const readCloud = () => {
  const payload = readPayload(row.content_path);
  return payload.chapters || payload;
};
function storeVersion(payload, publish = true) {
  const bytes = gzipSync(JSON.stringify(payload));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const key = `${userId}/${novelId}.${randomUUID()}.${hash}.json.gz`;
  objects.set(key, bytes);
  if (publish) row = { ...row, content_path: key, chapter_count: (payload.chapters || payload).length,
    content_updated_at: row.content_updated_at + 100 };
  return key;
}

async function device(name, mobile) {
  const context = await browser.newContext({ isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    window.__SUPABASE_URL__ = 'https://p0-cloud.invalid';
    window.__SUPABASE_ANON_KEY__ = 'p0-fixture-key';
    window.__ALLOW_LOCAL_SYNC__ = true;
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) {
      if (url.pathname === '/fixture') {
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Novel sync fixture</title>' });
      }
      try {
        const module = await vite.transformRequest(url.pathname + url.search);
        if (module) return route.fulfill({ contentType: 'text/javascript', body: module.code });
      } catch (error) {
        console.error(url.pathname, error.message);
      }
      return route.abort();
    }
    if (url.origin !== 'https://p0-cloud.invalid') return route.abort();
    const method = request.method();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' };
    const json = (data, status = 200) => route.fulfill({ status, headers, json: data });
    if (method === 'OPTIONS') return json({});
    if (url.pathname.startsWith('/storage/v1/object/')) {
      const key = url.pathname.split('/novels/').at(-1);
      if (method === 'GET') {
        trace.push([name, 'download', key]);
        if (downloadError) return json({ statusCode: 500, message: 'Injected download failure' }, 500);
        const snapshot = objects.get(key);
        await onDownload?.(name);
        if (!snapshot) return json({ statusCode: 404, message: 'Missing object' }, 404);
        return route.fulfill({ headers, contentType: 'application/octet-stream', body: snapshot });
      }
      assert.equal(method, 'POST');
      const requestBody = request.postDataBuffer();
      const contentType = request.headers()['content-type'];
      const parts = contentType.startsWith('multipart/') ?
        await new Response(requestBody, { headers: { 'content-type': contentType } }).formData() : null;
      const part = parts && [...parts.values()].find(value => value instanceof Blob);
      const body = part ? Buffer.from(await part.arrayBuffer()) : requestBody;
      const payload = JSON.parse(gunzipSync(body));
      trace.push([name, 'upload', key, (payload.chapters || payload).length]);
      if (enforceLegacyGuard && (key === path || objects.has(key))) return json({ message: 'Object is read-only' }, 403);
      if (objects.has(key) && request.headers()['x-upsert'] !== 'true') {
        return json({ statusCode: 409, message: 'Object already exists' }, 409);
      }
      objects.set(key, body);
      await onStaged?.(name, key);
      return json({ Key: key });
    }
    if (url.pathname === '/rest/v1/rpc/publish_novel_content') {
      assert.equal(method, 'POST');
      const params = request.postDataJSON();
      trace.push([name, 'metadata write', params.p_new_count, params.p_new_updated_at]);
      await beforePublish?.(name);
      const { data, error } = mockPublishNovelContent(params, {
        actor: userId, find: () => row, save: (_id, value) => { row = value; },
        hasObject: key => objects.has(key), failure: metadataError && 'Injected metadata failure',
      });
      if (error) return json(error, metadataError ? 500 : 400);
      if (!data.length) trace.push([name, 'condition rejected', 'rpc']);
      return json(data);
    }
    if (url.pathname === '/rest/v1/novels') {
      if (method === 'GET') {
        trace.push([name, 'metadata read', row?.chapter_count, row?.content_updated_at]);
        const filter = url.searchParams.get('deleted_at');
        return json(!row || filter === 'not.is.null' ? [] : [row]);
      }
      const update = request.postDataJSON();
      trace.push([name, 'metadata write', update.chapter_count ?? null, update.content_updated_at ?? null]);
      if (enforceLegacyGuard && ['content_path', 'content_updated_at', 'chapter_count'].some(key => key in update)) {
        return json({ message: 'Direct publication denied' }, 403);
      }
      if (method === 'POST' && row) return json({ code: '23505', message: 'Duplicate novel key' }, 409);
      if (method === 'PATCH' && !row) return json([]);
      for (const [column, filter] of url.searchParams) {
        const failed = (filter.startsWith('eq.') && String(row?.[column]) !== filter.slice(3)) ||
          (filter.startsWith('lt.') && !(row?.[column] < Number(filter.slice(3)))) ||
          (filter === 'is.null' && row?.[column] != null);
        if (failed) {
          trace.push([name, 'condition rejected', column]);
          return json([]);
        }
      }
      row = { ...row, ...update };
      return json([row]);
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      return json(request.headers().accept?.includes('vnd.pgrst.object') ? null : []);
    }
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto(origin + '/fixture');
  return {
    close: () => context.close(),
    reload: () => page.reload(),
    page,
    call: (action, input = {}) => page.evaluate(async ({ action, input, novelId, userId }) => {
      const db = await import('/src/lib/db.js');
      const storage = await import('/src/lib/storage.js');
      const sync = await import('/src/lib/sync/syncEngine.js');
      const ledger = await import('/src/lib/sync/syncLedger.js');
      const auto = await import('/src/lib/sync/autoSync.js');
      const { supabase } = await import('/src/lib/supabaseClient.js');
      supabase.auth.getSession = async () => ({ data: { session: { user: { id: userId } } } });
      supabase.auth.getUser = async () => ({ data: { user: { id: userId } } });
      if (action === 'seed') {
        const item = { id: novelId, title: 'P0 novel', updatedAt: input.meta ?? 2000,
          chapterCount: input.chapters.length };
        await db.saveNovel(item, { skipDirty: true });
        await db.saveChaptersBulk(input.chapters, { skipDirty: true });
        storage.addToLibrary(item, { touch: false });
        ledger.saveSyncLedger({ novels: { [novelId]: { lastPulledContentAt: input.point ?? 1000,
          lastSyncedContentPath: input.base,
          lastSyncedMetaAt: 2000 } }, lastSyncedAt: 1000 });
        if (input.dirty) ledger.markNovelDirty(novelId, 1100, input.dirty);
      } else if (action === 'auto') {
        return auto.runAutoSync(supabase, { force: true });
      } else if (action === 'manual') {
        return sync.performSync(supabase, { userId, mode: 'normal',
          onConflictNovel: input.choice ? () => input.choice : null });
      } else if (action === 'merge') {
        return sync.resyncNovel(novelId, { supabase, userId });
      } else if (action === 'compare') {
        return sync.compareNovelContent(supabase, userId, input.row, await db.getChapters(novelId));
      } else if (action === 'metadata') {
        return auto.quickPushLibraryMetadata(supabase);
      } else if (action === 'delete') {
        await db.deleteChapterDB(input.id, novelId);
      } else if (action === 'edit') {
        await db.saveChapter(input.chapter);
      } else if (action === 'legacy-write') {
        const chapters = await db.getChapters(novelId);
        const { blob, ext, contentType } = await sync.compressChapters(JSON.stringify(chapters));
        const path = `${userId}/${novelId}${ext}`;
        const { error } = await supabase.storage.from('novels').upload(path, blob, { upsert: true, contentType });
        if (!error) {
          await supabase.from('novels').update({ content_path: path, chapter_count: chapters.length,
            content_updated_at: Date.now() }).eq('user_id', userId).eq('id', novelId);
        }
        return { success: !error };
      } else if (action === 'legacy-meta') {
        const { error } = await supabase.from('novels').update(input).eq('user_id', userId).eq('id', novelId);
        return { success: !error };
      } else if (action === 'open-sync-page') {
        supabase.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
        const { mount } = await import('/p0-sync-page.js');
        mount();
      } else if (action === 'local') {
        const snapshot = await db.getNovelContentSnapshot(novelId);
        const state = ledger.getSyncLedger();
        return { chapters: await db.getChapters(novelId), dirty: ledger.getDirtyNovelDetails(novelId),
          point: ledger.getContentSyncPoint(state, novelId), base: state.novels[novelId]?.lastSyncedContentPath,
          edits: snapshot.edits, deletions: snapshot.deletions, pendingDeletions: snapshot.deletions.map(entry => entry.id),
          lastSyncedAt: state.lastSyncedAt };
      }
    }, { action, input, novelId, userId }),
  };
}

async function scenario(name, run, b = {}) {
  reset();
  let desktop, phone;
  try {
    desktop = await device('A', false);
    phone = await device('B', true);
    await Promise.all([
      desktop.call('seed', { chapters, point: 2000 }),
      phone.call('seed', { chapters: chapters.slice(0, 2130), ...b }),
    ]);
    await run(desktop, phone);
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}: ${error.message}`);
  } finally {
    console.log(JSON.stringify({ name, trace, metadataCount: row?.chapter_count,
      payloadCount: trace.length ? (() => { try { return readCloud().length; } catch { return null; } })() : undefined }));
    await Promise.all([desktop?.close(), phone?.close()]);
  }
}

try {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  for (const action of ['auto', 'manual']) {
    await scenario(`${action}: dirty subset with current ledger`, async (a, b) => {
      const result = await b.call(action);
      assert.equal(readCloud().length, 2190, JSON.stringify(result));
      assert.deepEqual(readCloud(), chapters, JSON.stringify(result));
      assert.equal(row.chapter_count, 2190);
      assert.deepEqual((await a.call('local')).chapters, chapters);
      assert.deepEqual((await b.call('local')).chapters, chapters);
    }, { point: 2000, dirty: 'bulk_add' });
  }
  await scenario('merge: complete Cloud and two reloads', async (a, b) => {
    assert.equal((await b.call('local')).chapters.length, 2130);
    assert.equal(row.chapter_count, 2190);
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await b.call('merge');
      assert.equal(result.success, true, JSON.stringify(result));
      await b.reload();
      assert.deepEqual((await b.call('local')).chapters, chapters);
    }
    assert.deepEqual((await a.call('local')).chapters, chapters);
    assert.deepEqual(readCloud(), chapters);
    assert.equal(trace.some(event => event[1] === 'upload'), false);
  });
  await scenario('SyncPage: scan, merge, rescan after reload', async (_a, b) => {
    await b.call('open-sync-page');
    await b.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click({ timeout: 5000 });
    await b.page.getByText('Máy này: 2130 chương · Cloud: 2190 chương').waitFor({ timeout: 5000 });
    await b.page.getByRole('button', { name: 'Gộp ngay' }).click({ timeout: 5000 });
    await b.page.getByText('Đã gộp (2190 chương)').waitFor({ timeout: 5000 });
    await b.reload();
    await b.call('open-sync-page');
    await b.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click({ timeout: 5000 });
    await b.page.getByText('Tất cả truyện trong Thư viện đều khớp số chương với Cloud!').waitFor({ timeout: 5000 });
    assert.deepEqual((await b.call('local')).chapters, chapters);
    assert.deepEqual(readCloud(), chapters);
  });
  await scenario('SyncPage: equal chapter counts with different contents still show a discrepancy', async (_a, b) => {
    const base = storeVersion(chapters);
    await b.call('seed', { chapters, base });
    await b.call('edit', { chapter: { ...chapters[0], content: 'Edited locally', updatedAt: 2500 } });
    await b.call('open-sync-page');
    await b.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click({ timeout: 5000 });
    await b.page.getByText('Máy này: 2190 chương · Cloud: 2190 chương').waitFor({ timeout: 5000 });
    await b.page.getByRole('button', { name: 'Gộp ngay' }).click({ timeout: 5000 });
    await b.page.getByText('Đã gộp (2190 chương)').waitFor({ timeout: 5000 });
    assert.equal(readCloud()[0].content, 'Edited locally');
    assert.equal(row.chapter_count, 2190);
  }, { chapters });
  await scenario('SyncPage: a corrupt Cloud file with a matching metadata count reports an error', async (_a, b) => {
    objects.set(path, Buffer.from('NOT_A_VALID_GZIP_CONTENT'));
    await b.call('open-sync-page');
    await b.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click({ timeout: 5000 });
    await b.page.getByText(/Lỗi giải nén nội dung truyện từ Cloud/).waitFor({ timeout: 5000 });
    assert.equal(await b.page.getByText('Tất cả truyện trong Thư viện đều khớp số chương với Cloud!').count(), 0);
    assert.equal(trace.some(event => event[1] === 'upload'), false);
  }, { chapters });
  await scenario('auto: pull from the path published in Cloud metadata', async (_a, b) => {
    const publishedPath = `${userId}/published-content.json.gz`;
    objects.set(publishedPath, objects.get(path));
    objects.set(path, gzipSync(JSON.stringify(chapters.slice(0, 2130))));
    row.content_path = publishedPath;
    const result = await b.call('auto');
    assert.equal(result.success, true, JSON.stringify(result));
    assert.deepEqual((await b.call('local')).chapters, chapters);
    assert.deepEqual(trace.filter(event => event[1] === 'download'), [['B', 'download', publishedPath]]);
  });
  for (const action of ['auto', 'manual', 'merge']) {
    for (const fault of ['short', 'duplicate ID', 'corrupt', 'download failure']) {
      await scenario(`${action}: ${fault} Cloud must leave the content ledger untouched`, async (a, b) => {
        if (fault === 'short') objects.set(path, gzipSync(JSON.stringify(chapters.slice(0, 2130))));
        if (fault === 'duplicate ID') objects.set(path, gzipSync(JSON.stringify([...chapters.slice(0, -1), chapters[0]])));
        if (fault === 'corrupt') objects.set(path, objects.get(path).subarray(0, -30));
        if (fault === 'download failure') downloadError = true;
        const before = await b.call('local');
        const result = await b.call(action);
        assert.equal(result.success, false, JSON.stringify(result));
        assert.deepEqual(await b.call('local'), before);
        assert.deepEqual((await a.call('local')).chapters, chapters);
        assert.equal(trace.some(event => event[1] === 'upload'), false);
        assert.equal(row.chapter_count, 2190);
      }, action === 'merge' ? { dirty: 'bulk_add' } : {});
    }
  }
  for (const action of ['manual', 'auto', 'metadata']) {
    await scenario(`${action}: metadata-only edit preserves Cloud chapter count`, async (_a, b) => {
      const result = await b.call(action);
      if (action !== 'metadata') assert.equal(result.success, true, JSON.stringify(result));
      assert.equal(row.updated_at, 2500);
      assert.equal(row.chapter_count, 2190);
      assert.deepEqual(readCloud(), chapters);
    }, { point: 2000, meta: 2500 });
  }
  const aChapter = { ...chapters.at(-1), id: 'a-add', order: 2190, title: 'A addition', content: 'Text from A' };
  const bChapter = { ...aChapter, id: 'b-add', order: 2191, title: 'B addition', content: 'Text from B' };
  await scenario('merge: Cloud changes while another device has already downloaded it', async (a, b) => {
    await a.call('seed', { chapters: [...chapters, aChapter], dirty: 'bulk_add' });
    const downloaded = Promise.withResolvers();
    const release = Promise.withResolvers();
    onDownload = async name => {
      if (name === 'A') {
        downloaded.resolve();
        await release.promise;
      }
    };
    const aResult = a.call('merge');
    try {
      await Promise.race([downloaded.promise, aResult.then(result => assert.fail(JSON.stringify(result)))]);
      const bResult = await b.call('merge');
      assert.equal(bResult.success, true, JSON.stringify(bResult));
    } finally {
      release.resolve();
    }
    const result = await aResult;
    assert.equal(result.success, true, JSON.stringify(result));
    assert.equal(readCloud().length, 2192);
    assert.deepEqual(readCloud(), [...chapters, aChapter, bChapter]);
    assert.equal(row.chapter_count, 2192);
    assert.ok(trace.some(event => event[0] === 'A' && event[1] === 'condition rejected'));
    assert.deepEqual(readPayload(path), chapters);
    assert.equal(objects.size, 4);
    assert.deepEqual((await a.call('local')).chapters, [...chapters, aChapter, bChapter]);
    assert.equal((await b.call('auto')).success, true);
    assert.deepEqual((await b.call('local')).chapters, [...chapters, aChapter, bChapter]);
  }, { chapters: [...chapters, bChapter], dirty: 'bulk_add' });
  await scenario('merge: metadata failure must leave the published file untouched', async (_a, b) => {
    metadataError = true;
    const before = await b.call('local');
    const result = await b.call('merge');
    assert.equal(result.success, false, JSON.stringify(result));
    assert.equal(row.chapter_count, 2190);
    assert.equal(row.content_updated_at, 2000);
    const after = await b.call('local');
    assert.equal(after.point, before.point);
    assert.deepEqual(after.dirty, before.dirty);
    assert.equal(readCloud().length, 2190);
    assert.deepEqual(readCloud(), chapters);
    assert.equal(row.content_path, path);
    const staged = [...objects.keys()].filter(key => key !== path);
    assert.equal(staged.length, 1);
    assert.deepEqual(readPayload(staged[0]), [...chapters, bChapter]);
  }, { chapters: [...chapters, bChapter], dirty: 'bulk_add' });
  await scenario('CAS exhaustion retains the dirty state and published bytes', async (_a, b) => {
    beforePublish = () => { row.content_updated_at++; };
    const before = await b.call('local');
    const result = await b.call('merge');
    assert.equal(result.success, false, JSON.stringify(result));
    assert.deepEqual(await b.call('local'), before);
    assert.equal(row.content_path, path);
    assert.deepEqual(readCloud(), chapters);
    assert.equal(objects.size, 4);
    assert.equal(trace.filter(event => event[1] === 'condition rejected').length, 3);
  }, { chapters: [...chapters, bChapter], dirty: 'bulk_add' });
  await scenario('concurrent creation uses insert uniqueness then reconciles both devices', async (a, b) => {
    row = null;
    await a.call('edit', { chapter: aChapter });
    const staged = Promise.withResolvers();
    const release = Promise.withResolvers();
    onStaged = async name => {
      if (name === 'A') { staged.resolve(); await release.promise; }
    };
    const creating = a.call('manual');
    try {
      await Promise.race([staged.promise, creating.then(result => assert.fail(JSON.stringify(result)))]);
      assert.equal((await b.call('manual')).success, true);
    } finally {
      release.resolve();
    }
    assert.equal((await creating).success, true);
    assert.deepEqual(readCloud(), [...chapters, aChapter, bChapter]);
    assert.equal(row.chapter_count, 2192);
    assert.deepEqual(readPayload(path), chapters);
  }, { chapters: [...chapters, bChapter], dirty: 'bulk_add' });
  await scenario('older ledger with a future timestamp still pulls the new path', async (a, b) => {
    await a.call('edit', { chapter: aChapter });
    const result = await a.call('manual');
    assert.equal(result.success, true, JSON.stringify(result));
    assert.notEqual(row.content_path, path);
    const before = objects.size;
    assert.equal((await b.call('auto')).success, true);
    assert.deepEqual((await b.call('local')).chapters, [...chapters, aChapter]);
    assert.deepEqual(readCloud(), [...chapters, aChapter]);
    assert.equal(objects.size, before);
  }, { chapters, point: Number.MAX_SAFE_INTEGER, dirty: 'bulk_add' });
  await scenario('staged upload checksum mismatch cannot publish', async (_a, b) => {
    onStaged = (_name, key) => objects.set(key, gzipSync(JSON.stringify([...chapters, aChapter])));
    const before = await b.call('local');
    const result = await b.call('merge');
    assert.equal(result.success, false, JSON.stringify(result));
    assert.match(result.error, /Checksum/);
    assert.deepEqual(await b.call('local'), before);
    assert.equal(row.content_path, path);
    assert.deepEqual(readCloud(), chapters);
    assert.ok(!trace.some(event => event[1] === 'metadata write'));
  }, { chapters: [...chapters, bChapter], dirty: 'bulk_add' });
  await scenario('reload during staging leaves the old pointer and retries safely', async (_a, b) => {
    await b.page.clock.install();
    const staged = Promise.withResolvers();
    const release = Promise.withResolvers();
    onStaged = async () => { staged.resolve(); await release.promise; };
    const running = b.call('merge').then(result => ({ result }), error => ({ error }));
    try {
      await Promise.race([staged.promise, running.then(result => assert.fail(JSON.stringify(result)))]);
      await b.reload();
    } finally {
      release.resolve();
    }
    assert.ok((await running).error);
    assert.equal(row.content_path, path);
    assert.deepEqual(readCloud(), chapters);
    assert.equal(objects.size, 2);
    assert.ok((await b.call('local')).dirty);
    onStaged = null;
    let result = await b.call('merge');
    if (!result.success) {
      assert.match(result.error, /đồng bộ khác đang chạy/);
      await b.page.clock.fastForward(121_000);
      result = await b.call('merge');
    }
    assert.equal(result.success, true, JSON.stringify(result));
    assert.deepEqual(readCloud(), [...chapters, bChapter]);
    assert.equal(row.chapter_count, 2191);
    assert.equal(objects.size, 3);
  }, { chapters: [...chapters, bChapter], dirty: 'bulk_add' });
  await scenario('same chapter edited on both devices while publishing', async (a, b) => {
    const base = storeVersion(chapters);
    await Promise.all([a.call('seed', { chapters, base }), b.call('seed', { chapters, base })]);
    const olderEdit = { ...chapters[0], content: 'Edit from A', updatedAt: 2500 };
    const newerEdit = { ...chapters[0], content: 'Edit from B', updatedAt: 2600 };
    await a.call('edit', { chapter: olderEdit });
    await b.call('edit', { chapter: newerEdit });
    const staged = Promise.withResolvers();
    const release = Promise.withResolvers();
    onStaged = async name => {
      if (name === 'A') { staged.resolve(); await release.promise; }
    };
    const combined = a.call('merge');
    try {
      await Promise.race([staged.promise, combined.then(result => assert.fail(JSON.stringify(result)))]);
      assert.equal((await b.call('merge')).success, true);
    } finally {
      release.resolve();
    }
    const result = await combined;
    assert.equal(result.success, false, JSON.stringify(result));
    assert.match(result.error, /cùng một chương/);
    assert.deepEqual(readCloud(), [newerEdit, ...chapters.slice(1)]);
    assert.deepEqual((await a.call('local')).chapters, [olderEdit, ...chapters.slice(1)]);
    assert.ok((await a.call('local')).dirty);
    assert.equal((await a.call('merge')).success, false);
    assert.ok([...objects.keys()].some(key => readPayload(key)[0].content === olderEdit.content));
    assert.equal(row.chapter_count, chapters.length);
  }, { chapters });

  const complete = Array.from({ length: 2640 }, (_, order) => ({
    id: `chapter-${order + 1}`, novelId, order, title: `Chapter ${order + 1}`,
    content: `Original text ${order + 1}`, updatedAt: 1000,
  }));
  const short = complete.slice(0, 2520);
  const replaceFirst = (list, patch) => [{ ...list[0], ...patch }, ...list.slice(1)];
  const syncCases = [
    { name: '2520 to 2640 without conflicts', cloud: complete, local: short, resolved: true },
    { name: 'legacy chapter_edit with one Cloud edit', cloud: replaceFirst(complete, { content: 'Cloud edit' }),
      local: short, dirty: 'chapter_edit', resolved: true },
    { name: 'local-only edit with an older timestamp', cloud: complete,
      local: replaceFirst(short, { content: 'Phone edit', updatedAt: 10 }), edit: true, publishes: true, resolved: true },
    { name: 'same edit on both sides', cloud: replaceFirst(complete, { content: 'Same edit' }),
      local: replaceFirst(short, { content: 'Same edit' }), edit: true, resolved: true },
    { name: 'different edits with 120 independent new chapters', cloud: replaceFirst(complete, { content: 'Cloud edit' }),
      local: replaceFirst(short, { content: 'Phone edit' }), edit: true },
    { name: 'line endings differ without changing either stored representation',
      cloud: replaceFirst(complete, { content: 'one\ntwo' }), local: replaceFirst(short, { content: 'one\r\ntwo' }),
      edit: true, resolved: true, keepLocalText: true },
    { name: 'missing verified base keeps both distinct variants', cloud: replaceFirst(complete, { content: 'Cloud edit' }),
      local: replaceFirst(short, { content: 'Phone edit' }), edit: true, missingBase: true },
    { name: 'corrupt historical file cannot authorize either variant', cloud: replaceFirst(complete, { content: 'Cloud edit' }),
      local: replaceFirst(short, { content: 'Phone edit' }), edit: true, corruptBase: true },
    { name: 'unresolved edit retains a pending tombstone', cloud: replaceFirst(complete, { content: 'Cloud edit' }),
      local: replaceFirst(short, { content: 'Phone edit' }), edit: true, remove: true },
  ];
  for (const test of syncCases) {
    await scenario(`verified base: ${test.name}`, async (_a, b) => {
      const base = storeVersion(short, false);
      if (test.missingBase) objects.delete(base);
      if (test.corruptBase) objects.set(base, gzipSync(JSON.stringify(complete)));
      const current = storeVersion(test.cloud);
      await b.call('seed', { chapters: test.local, base, dirty: test.dirty });
      if (test.edit) await b.call('edit', { chapter: test.local[0] });
      if (test.remove) await b.call('delete', { id: short[1].id });
      const before = await b.call('local');
      if (test.edit) {
        const skipped = await b.call('manual', { choice: 'skip' });
        assert.equal(skipped.conflicts, 0);
        assert.equal(skipped.success, false);
        assert.deepEqual(await b.call('local'), before);
      }
      const result = await b.call('manual');
      assert.equal(result.success, Boolean(test.resolved), JSON.stringify(result));
      assert.equal(result.conflicts, test.resolved && before.dirty ? 1 : 0);
      const actual = await b.call('local');
      const expectedCloud = test.publishes ? replaceFirst(test.cloud, test.local[0]) : test.cloud;
      const expectedLocal = test.resolved && !test.keepLocalText ? expectedCloud : [...before.chapters, ...complete.slice(2520)];
      assert.deepEqual(actual.chapters, expectedLocal);
      assert.deepEqual(readCloud(), expectedCloud);
      if (!test.publishes) assert.equal(row.content_path, current);
      if (test.keepLocalText) assert.equal((await b.call('compare', { row })).differs, false);
      if (!test.resolved) {
        assert.equal(result.pulledNovels, 0);
        assert.equal(result.pushedNovels, 0);
        assert.match(result.errors[0], /120 chương an toàn/);
        assert.match(result.errors[0], test.missingBase || test.corruptBase ? /Không xác minh được bản gốc/ : /cùng một chương/);
        assert.deepEqual(actual.dirty, before.dirty);
        assert.deepEqual(actual.edits, before.edits);
        assert.deepEqual(actual.deletions, before.deletions);
        assert.equal(actual.base, before.base);
        assert.equal(actual.lastSyncedAt, before.lastSyncedAt);
      }
      await b.reload();
      const repeated = await b.call('merge');
      assert.equal(repeated.success, Boolean(test.resolved));
      assert.deepEqual((await b.call('local')).chapters, expectedLocal);
      assert.deepEqual(readCloud(), expectedCloud);
      assert.equal(new Set(expectedLocal.map(chapter => chapter.id)).size, expectedLocal.length);
    }, { chapters: [] });
  }

  await scenario('CAS retry keeps both edits and still pulls the 120 independent chapters', async (_a, b) => {
    const base = storeVersion(short, false);
    storeVersion(complete);
    await b.call('seed', { chapters: short, base });
    const phone = { ...short[0], content: 'Unpublished phone edit' };
    await b.call('edit', { chapter: phone });
    const oldBytes = [...objects.values()];
    let winningPath;
    const winningCloud = replaceFirst(complete, { content: 'Concurrent Cloud edit' });
    beforePublish = () => {
      beforePublish = null;
      winningPath = storeVersion(winningCloud);
    };
    const result = await b.call('manual');
    assert.equal(result.success, false);
    assert.equal(result.conflicts, 0);
    assert.equal(result.pushedNovels, 0);
    assert.match(result.errors[0], /120 chương an toàn/);
    assert.equal(trace.filter(event => event[1] === 'condition rejected').length, 1);
    assert.equal(row.content_path, winningPath);
    assert.deepEqual(readCloud(), winningCloud);
    assert.deepEqual((await b.call('local')).chapters, replaceFirst(complete, phone));
    assert.equal((await b.call('local')).base, base);
    assert.deepEqual([...objects.values()].slice(0, oldBytes.length), oldBytes);
  }, { chapters: [] });
  await scenario('explicit deletion propagates without a stale device republishing it', async (a, b) => {
    const deleted = chapters[25];
    const expected = chapters.filter(chapter => chapter.id !== deleted.id);
    await a.call('delete', { id: deleted.id });
    await a.reload();
    const result = await a.call('manual');
    assert.equal(result.success, true, JSON.stringify(result));
    assert.equal(row.chapter_count, expected.length);
    assert.deepEqual(readCloud(), expected);
    assert.deepEqual(readPayload(path), chapters);
    assert.equal(readPayload(row.content_path).deletions[0][0], deleted.id);
    assert.equal((await b.call('auto')).success, true);
    assert.deepEqual((await b.call('local')).chapters, expected);
    const published = row.content_path;
    assert.equal((await b.call('merge')).success, true);
    assert.equal(row.content_path, published);
  }, { chapters });
  await scenario('legacy deletion flag alone is insufficient to publish or restore', async (_a, b) => {
    const before = await b.call('local');
    const result = await b.call('merge');
    assert.equal(result.success, false, JSON.stringify(result));
    assert.deepEqual(await b.call('local'), before);
    assert.equal(row.content_path, path);
    assert.deepEqual(readCloud(), chapters);
    assert.equal(objects.size, 1);
  }, { dirty: 'chapter_delete' });
  await scenario('deletion and a concurrent edit of the same ID stop safely', async (a, b) => {
    const base = storeVersion(chapters);
    await Promise.all([a.call('seed', { chapters, base }), b.call('seed', { chapters, base })]);
    const deleted = chapters[25];
    await a.call('delete', { id: deleted.id });
    await b.call('edit', { chapter: { ...deleted, content: 'Edited remotely', updatedAt: 2500 } });
    assert.equal((await b.call('merge')).success, true);
    const published = row.content_path;
    const before = await a.call('local');
    const result = await a.call('merge');
    assert.equal(result.success, false, JSON.stringify(result));
    assert.match(result.error, /Xung đột/);
    assert.deepEqual(await a.call('local'), before);
    assert.equal(row.content_path, published);
    assert.equal(readCloud()[25].content, 'Edited remotely');
  }, { chapters });
  await scenario('old client can still revert the pointer without server guards', async (a, b) => {
    await a.call('edit', { chapter: aChapter });
    assert.equal((await a.call('merge')).success, true);
    const published = row.content_path;
    assert.equal((await b.call('legacy-write')).success, true);
    assert.equal(row.content_path, path);
    assert.deepEqual(readCloud(), chapters.slice(0, 2130));
    assert.deepEqual(readPayload(published), [...chapters, aChapter]);
    const result = await a.call('merge');
    assert.equal(result.success, false);
    assert.match(result.error, /quay về giao thức cũ/);
    assert.deepEqual((await a.call('local')).chapters, [...chapters, aChapter]);
  });
  await scenario('simulated server guard rejects old clients and preserves the published content', async (a, b) => {
    enforceLegacyGuard = true;
    await a.call('edit', { chapter: aChapter });
    assert.equal((await a.call('merge')).success, true);
    const published = row.content_path;
    assert.equal((await b.call('legacy-write')).success, false);
    assert.equal(row.content_path, published);
    assert.deepEqual(readCloud(), [...chapters, aChapter]);
    assert.deepEqual(readPayload(path), chapters);
  });
  await scenario('simulated guard rejects each direct content field but accepts metadata', async (a, b) => {
    enforceLegacyGuard = true;
    for (const update of [{ content_path: null }, { chapter_count: 2130 }, { content_updated_at: 100 }]) {
      assert.equal((await b.call('legacy-meta', update)).success, false);
    }
    assert.equal((await a.call('legacy-meta', { title: 'Renamed', description: 'New description',
      cover: 'New cover', is_hidden: true })).success, true);
    assert.equal(row.title, 'Renamed');
    assert.equal(row.description, 'New description');
    assert.equal(row.cover, 'New cover');
    assert.equal(row.is_hidden, true);
    assert.deepEqual([row.content_path, row.chapter_count, row.content_updated_at], [path, 2190, 2000]);
    assert.deepEqual(readCloud(), chapters);
  });
  await scenario('failed RPC preserves deletion journal and dirty state through reload', async (a, b) => {
    const deleted = chapters[25];
    await a.call('delete', { id: deleted.id });
    const pending = await a.call('local');
    assert.deepEqual(pending.pendingDeletions, [deleted.id]);
    assert.ok(pending.dirty);
    metadataError = true;
    const failure = await a.call('merge');
    assert.equal(failure.success, false, JSON.stringify(failure));
    assert.equal(row.content_path, path);
    assert.deepEqual(readCloud(), chapters);
    await a.reload();
    assert.deepEqual(await a.call('local'), pending);
    metadataError = false;
    assert.equal((await a.call('merge')).success, true);
    assert.equal((await b.call('auto')).success, true);
    const expected = chapters.filter(chapter => chapter.id !== deleted.id);
    const settled = await a.call('local');
    assert.deepEqual(settled.pendingDeletions, []);
    assert.equal(settled.dirty, null);
    assert.equal(settled.point, row.content_updated_at);
    assert.deepEqual(settled.chapters, expected);
    assert.deepEqual((await b.call('local')).chapters, expected);
    assert.deepEqual(readCloud(), expected);
    assert.deepEqual(readPayload(path), chapters);
  }, { chapters });
} finally {
  await browser?.close();
  await vite.close();
}
assert.deepEqual(failures, []);
