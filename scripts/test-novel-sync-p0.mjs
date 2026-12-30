import assert from 'node:assert/strict';
import { mockPublishNovelContent } from './fixtures/novel-content-rpc.mjs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer as createViteServer } from 'vite';

const novelId = 'p0-novel';
const userId = 'p0-user';
const path = `${userId}/${novelId}.json.gz`;
const chapters = Array.from({ length: 2190 }, (_, order) => ({
  id: `chapter-${order + 1}`, novelId, order, title: `Chapter ${order + 1}`,
  content: `Original text ${order + 1}`, updatedAt: 1000,
}));
let loseReply;
let row, objects, trace, downloadError, metadataError, onDownload, onStaged, beforePublish, enforceLegacyGuard;
let baseReadErrors, otherRows, cloudProgress, cloudCultivation;
function reset() {
  row = { id: novelId, user_id: userId, title: 'P0 novel', chapter_count: 2190,
    content_path: path, content_updated_at: 2000, updated_at: 2000, deleted_at: null };
  loseReply = false;
  objects = new Map([[path, gzipSync(JSON.stringify(chapters))]]);
  trace = [];
  downloadError = metadataError = false;
  onDownload = onStaged = beforePublish = null;
  enforceLegacyGuard = false;
  baseReadErrors = new Map();
  otherRows = [];
  cloudProgress = [];
  cloudCultivation = null;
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
        import '/src/styles/globals.css';
        import '/src/styles/animations.css';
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
  const key = storeVersionBytes(bytes);
  if (publish) row = { ...row, content_path: key, chapter_count: (payload.chapters || payload).length,
    content_updated_at: row.content_updated_at + 100 };
  return key;
}

function storeVersionBytes(bytes) {
  const hash = createHash('sha256').update(bytes).digest('hex');
  const key = `${userId}/${novelId}.${randomUUID()}.${hash}.json.gz`;
  objects.set(key, bytes);
  return key;
}

async function device(name, mobile) {
  const context = await browser.newContext({ isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  context.setDefaultTimeout(12000);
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
        return route.fulfill({ contentType: 'text/html',
          body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Novel sync fixture</title>' });
      }
      try {
        const module = await vite.transformRequest(decodeURI(url.pathname) + url.search);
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
        const failure = baseReadErrors.get(key);
        if (failure === 'network') return route.abort('internetdisconnected');
        if (failure) return json({ statusCode: failure, message: 'Fixture read failed' }, failure);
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
      if (loseReply) { loseReply=false; return route.abort('timedout'); }
      if (!data.length) trace.push([name, 'condition rejected', 'rpc']);
      return json(data);
    }
    if (url.pathname === '/rest/v1/novels') {
      if (method === 'GET') {
        if (metadataError === 'list' && !url.searchParams.has('id')) return json({ message: 'Fixture list unavailable' }, 503);
        trace.push([name, 'metadata read', row?.chapter_count, row?.content_updated_at]);
        const filter = url.searchParams.get('deleted_at');
        const match = url.searchParams.get('id');
        return json(filter === 'not.is.null' ? [] : [row, ...otherRows]
          .filter(item => item && (!match || match === `eq.${item.id}`)));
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
    if (url.pathname === '/rest/v1/progress' && method === 'GET') {
      trace.push([name, 'progress read']);
      return json(cloudProgress);
    }
    if (url.pathname === '/rest/v1/cultivation' && method === 'GET') {
      trace.push([name, 'cultivation read']);
      return json(cloudCultivation);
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
      const actor = () => Object.hasOwn(window,'actor') ? window.actor : userId;
      supabase.auth.getUser = async()=>({data:{user:actor()?{id:actor()}:null}});
      supabase.auth.getSession = async()=>({data:{session:actor()?{user:{id:actor()}}:null}});
      if(action==='replace') return (await db.replaceTextInNovel(novelId,input.from,input.to)).modifiedChaptersCount;
      if(action==='review') {
        let plan;
        await sync.inspectNovelSync(supabase,userId,novelId,'P0',{compareBodies:true,onReview:value=>{plan=value}});
        return plan;
      }
      if(action==='resolve') return sync.resyncNovel(novelId,{supabase,userId,resolution:input});
      if (action === 'seed') {
        const item = { id: novelId, title: 'P0 novel', isHidden: Boolean(input.hidden), updatedAt: input.meta ?? 2000,
          chapterCount: input.chapters.length };
        await db.saveNovel(item, { skipDirty: true });
        await db.saveChaptersBulk(input.chapters, { skipDirty: true });
        storage.addToLibrary(item, { touch: false });
        const seedLedger = await ledger.getLatestSyncLedger(userId);
        seedLedger.novels[novelId] = { lastPulledContentAt: input.point ?? 1000, lastSyncedContentPath: input.base, lastSyncedMetaAt: 2000 };
        seedLedger.lastSyncedAt = 1000;
        await new Promise((resolve, reject) => {
          const open = indexedDB.open(ledger.LEDGER_KEY, 1);
          open.onupgradeneeded = () => open.result.createObjectStore('state');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const database = open.result;
            const transaction = database.transaction('state', 'readwrite');
            transaction.objectStore('state').put(seedLedger, 'account:' + userId);
            transaction.oncomplete = () => { database.close(); resolve(); };
            transaction.onabort = () => { database.close(); reject(transaction.error); };
          };
        });
        if (input.dirty) ledger.markNovelDirty(novelId, 1100, input.dirty);
      } else if (action === 'auto') {
        return auto.runAutoSync(supabase, { force: true });
      } else if (action === 'manual') {
        return sync.performSync(supabase, { userId, mode: 'normal',
          onConflictNovel: input.choice ? () => input.choice : null });
      } else if (action === 'ledger-failure') {
        const original = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === 'state' && key === 'account:' + userId) throw new DOMException('fixture ledger full', 'QuotaExceededError');
          return original.call(this, value, key);
        };
        try { return await sync.resyncNovel(novelId, { supabase, userId }); }
        finally { IDBObjectStore.prototype.put = original; }
      } else if (action === 'merge') {
        return sync.resyncNovel(novelId, { supabase, userId });
      } else if (action === 'compare') {
        return sync.compareNovelContent(supabase, userId, input.row, await db.getChapters(novelId));
      } else if (action === 'inspect') {
        return sync.inspectNovelSync(supabase, userId, novelId, 'P0 novel', input);
      } else if (action === 'device-state') {
        const cultivation = await import('/src/lib/cultivation.js');
        return { localStorage: { ...localStorage }, otherChapters: await db.getChapters('other-novel'),
          progress: storage.getReadingProgress('other-novel'), cultivation: cultivation.getCultivationState() };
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
        supabase.auth.onAuthStateChange = notify => {
          window.fixtureChangeAccount = id => notify('SIGNED_IN', { user: { id } });
          return { data: { subscription: { unsubscribe() {} } } };
        };
        const { mount } = await import('/p0-sync-page.js');
        mount();
      } else if (action === 'local') {
        const snapshot = await db.getNovelContentSnapshot(novelId);
        const state = await ledger.getLatestSyncLedger(userId);
        return { chapters: await db.getChapters(novelId), dirty: ledger.getDirtyNovelDetails(novelId),
          point: ledger.getContentSyncPoint(state, novelId), base: state.novels[novelId]?.lastSyncedContentPath,
          edits: snapshot.edits, deletions: snapshot.deletions, pendingDeletions: snapshot.deletions.map(entry => entry.id),
          lastSyncedAt: state.lastSyncedAt };
      }
    }, { action, input, novelId, userId }),
  };
}

async function scenario(name, run, b = {}, desktopChapters = chapters) {
  if (process.env.NOVEL_P0_FILTER && !new RegExp(process.env.NOVEL_P0_FILTER).test(name)) return;
  reset();
  let desktop, phone;
  try {
    desktop = await device('A', false);
    phone = await device('B', true);
    await Promise.all([
      desktop.call('seed', { chapters:desktopChapters, point: 2000 }),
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
  await scenario('two tabs: stale bulk edit cannot overwrite a second tab',async (_,b)=>{
    const base=storeVersion(chapters);
    await b.call('seed',{base,chapters});
    const tab=await b.page.context().newPage();
    await tab.goto(origin+'/fixture');
    const stale=await tab.evaluate(async id=>(await import('/src/lib/db.js')).getChapters(id),novelId);
    await b.call('edit',{chapter:{...chapters[0],content:'Changed in tab one'}});
    const error=await tab.evaluate(async original=>{
      const db=await import('/src/lib/db.js');
      try {
        await db.saveChaptersBulk(original.map(c=>({...c,content:'Stale replacement'})),
          {expectedChapters:new Map(original.map(c=>[c.id,c]))});
      } catch (err) { return err.message; }
    },stale);
    assert.match(error,/đã thay đổi/);
    const saved=await b.call('local');
    assert.equal(saved.chapters[0].content,'Changed in tab one');
    assert.deepEqual(saved.chapters.slice(1),chapters.slice(1));
    assert.ok(saved.dirty);
    assert.equal(saved.base,base);
  },{chapters});
  await scenario('manual and auto lock while another upload is in flight',async (_,b)=>{
    const base=storeVersion(chapters);
    await b.call('seed',{base,chapters});
    await b.call('edit',{chapter:{...chapters[0],content:'My edit'}});
    let locked, auto, pending;
    onStaged=async()=>{
      locked=await b.call('manual');
      auto=await b.call('auto');
      pending=await b.call('local');
    };
    const result=await b.call('manual');
    assert.equal(locked.locked,true);
    assert.equal(auto.reason,'locked');
    assert.equal(pending.base,base);
    assert.ok(pending.dirty);
    assert.equal(result.success,true,result.error);
    assert.equal(trace.filter(t=>t[1]==='metadata write').length,1);
    const saved=await b.call('local');
    assert.equal(saved.base,row.content_path);
    assert.equal(saved.dirty,null);
    assert.deepEqual(saved.chapters,readCloud());
  },{chapters});
  for (const first of ['A','B']) {
    await scenario('4495: 163 differences, one conflict, first publisher '+first, async (a,b) => {
      const original = Array.from({length:4495}, (_,order) => ({
        ...chapters[0], order, id:'x'+order, title:'Chương '+(order+1), content:'Gốc '+order,
      }));
      const base = storeVersion(original);
      const [left,right] = first==='A' ? [a,b] : [b,a];
      const edit = (c,side) => ({...c, content:side+' '+c.order});
      const x = original.map(c => c.order<=81 ? edit(c,first) : c);
      const y = original.map(c => c.order>=81 && c.order<163 ? edit(c,first==='A'?'B':'A') : c);
      const expected = x.map((c,i) => i>=81 ? y[i] : c);
      assert.equal(x.filter((c,i)=>c.content!==y[i].content).length,163);
      await Promise.all([left.call('seed',{chapters:x,base,dirty:'chapter_edit'}),
        right.call('seed',{chapters:y,base,dirty:'chapter_edit'})]);
      assert.equal((await left.call('merge')).success,true);
      assert.equal((await right.call('merge')).success,false);
      const pending = await right.call('local');
      assert.ok(pending.dirty);
      assert.equal(pending.base,base);
      assert.deepEqual(pending.chapters,y);
      const plan = await right.call('review');
      assert.deepEqual(plan.rows.map(r=>r.id),['x81']);
      plan.rows[0].side='local';
      const result=await right.call('resolve',plan);
      assert.equal(result.success,true,result.error);
      assert.equal((await left.call('merge')).success,true);
      assert.deepEqual(readCloud(),expected);
      for(const device of [left,right]) {
        await device.reload();
        const saved=await device.call('local');
        assert.deepEqual(saved.chapters,expected);
        assert.equal(saved.base,row.content_path);
        assert.equal(saved.dirty,null);
      }
      console.log('4495 checked per device and Cloud, first '+first,createHash('sha256').update(JSON.stringify(expected)).digest('hex'));
    }, {chapters:[]}, []);
  }
  await scenario('verified deletion versus a reordered surviving chapter',async (_,b)=>{
    const base=storeVersion(chapters);
    await b.call('seed',{base,chapters});
    await b.call('delete',{id:chapters[0].id});
    const remote=chapters.map((c,i)=>i<2?{...c,order:1-i}:c);
    const published=storeVersion(remote);
    const before=await b.call('local');
    const result=await b.call('merge');
    assert.equal(result.success,false);
    assert.match(result.error,/Xung đột/);
    assert.deepEqual(await b.call('local'),before);
    assert.equal(row.content_path,published);
  },{chapters});
  await scenario('verified reorder on Cloud and local title survive together', async (_,b)=>{
    const base=storeVersion(chapters);
    const remote=chapters.map((c,i)=>i<2?{...c,order:1-i}:c);
    storeVersion(remote);
    await b.call('seed',{base,chapters,dirty:'chapter_edit'});
    await b.call('edit',{chapter:{...chapters[0],title:'Local title'}});
    const result=await b.call('merge');
    assert.equal(result.success,true,result.error);
    assert.equal(readCloud()[0].id,chapters[1].id);
    assert.equal(readCloud()[1].title,'Local title');
    assert.equal((await b.call('local')).dirty,null);
  },{chapters});
  for(const fault of ['logout','switch','logout during RPC','RPC edit','download edit','upload bulk','timeout','IDB failure']) {
    await scenario('guard: '+fault,async (_,b)=>{
      const base=storeVersion(chapters);
      await b.call('seed',{base,chapters});
      await b.call('edit',{chapter:{...chapters[0],content:'New local'}});
      const edit=()=>b.call('edit',{chapter:{...chapters[0],content:'Latest local'}});
      if (fault==='logout'||fault==='switch') onStaged=()=>b.page.evaluate(id=>{window.actor=id},fault==='logout'?null:'other');
      if (fault==='logout during RPC') beforePublish=()=>b.page.evaluate(()=>{window.actor=null});
      if (fault==='RPC edit') beforePublish=edit;
      if (fault==='download edit') onDownload=async()=>{onDownload=null;await edit()};
      if (fault==='upload bulk') onStaged=async()=>{
        await b.call('replace',{from:'Original text',to:'First'});
        await b.call('replace',{from:'First',to:'Second'});
      };
      if (fault==='timeout') beforePublish=()=>{loseReply=true};
      if (fault==='IDB failure') onStaged=()=>b.page.evaluate(()=>{
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(...args){
          if(this.name==='chapters'){this.transaction.abort();throw new Error('injected IDB failure')}
          return put.apply(this,args);
        };
      });
      const result=await b.call('merge');
      assert.equal(result.success,false,JSON.stringify(result));
      const saved=await b.call('local');
      assert.ok(saved.dirty);
      assert.equal(saved.base,base);
      assert.equal(saved.chapters[0].content,fault.endsWith('edit')?'Latest local':'New local');
      if (fault==='upload bulk') assert.equal(saved.chapters[1].content,'Second 2');
      if (['RPC edit','timeout','IDB failure','logout during RPC'].includes(fault)) {
        assert.notEqual(row.content_path,base);
        assert.equal(readCloud()[0].content,'New local');
      } else assert.equal(row.content_path,base);
      onStaged=beforePublish=null;
      await b.reload();
      const retry=await b.call('merge');
      if (fault==='RPC edit') {
        assert.match(result.error,/Cloud đã nhận/);
        assert.equal(retry.success,false);
        assert.ok((await b.call('local')).dirty);
      } else {
        assert.equal(retry.success,true,retry.error);
        const after=await b.call('local');
        assert.equal(after.dirty,null);
        assert.equal(after.base,row.content_path);
        assert.deepEqual(after.chapters,readCloud());
      }
    },{chapters});
  }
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
    await b.page.getByText('Nội dung khớp ở tất cả truyện đã quét.').waitFor({ timeout: 5000 });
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
    assert.equal(await b.page.getByText('Nội dung khớp ở tất cả truyện đã quét.').count(), 0);
    assert.equal(trace.some(event => event[1] === 'upload'), false);
  }, { chapters });
  await scenario('diagnostic separates missing, inaccessible, broken and valid historical snapshots', async (_a, b) => {
    const secretText = 'LOCAL_CHAPTER_BODY_MUST_NOT_EXPORT';
    const local = [{ ...chapters[0], content: secretText, updatedAt: 3100 }, ...chapters.slice(1)];
    storeVersion([{ ...chapters[0], content: 'CLOUD_CHAPTER_BODY_MUST_NOT_EXPORT', updatedAt: 3200 }, ...chapters.slice(1)]);
    const absent = storeVersion(chapters, false);
    objects.delete(absent);
    const forbidden = storeVersion(chapters, false);
    baseReadErrors.set(forbidden, 403);
    const offline = storeVersion(chapters, false);
    baseReadErrors.set(offline, 'network');
    const badHash = storeVersion(chapters, false);
    objects.set(badHash, gzipSync(JSON.stringify(local)));
    const bytes = storeVersionBytes(Buffer.from('not gzip'));
    const malformed = storeVersionBytes(gzipSync('not json'));
    const wrongChapter = storeVersion([chapters[0], chapters[0]], false);
    const tombstone = storeVersion({ format: 1, chapters, deletions: [['missing-id', 'bad hash']] }, false);
    const validMissing = storeVersion(chapters.slice(1), false);
    const validConflict = storeVersion(chapters, false);
    for (const [base, status, reason = status] of [
      [undefined, 'missing_path'], [path, 'legacy_path'], ['outside/file.json.gz', 'invalid_path'],
      [absent, 'file_not_found'], [forbidden, 'access_denied'], [offline, 'network_error'],
      [badHash, 'checksum_mismatch'], [bytes, 'decompression_failed'], [malformed, 'invalid_payload'],
      [wrongChapter, 'invalid_payload'], [tombstone, 'invalid_tombstone'],
      [validMissing, 'verified', 'base_chapter_missing'], [validConflict, 'verified', 'edit'],
    ]) {
      await b.call('seed', { chapters: local, base, dirty: 'chapter_edit' });
      const before = await b.call('local');
      const state = await b.call('device-state');
      const offset = trace.length;
      const report = await b.call('inspect');
      assert.equal(report.baseStatus, status, JSON.stringify(report));
      assert.equal(report.conflictCount, 1);
      assert.deepEqual(report.chapters[0], { id: chapters[0].id, reason,
        local: { title: chapters[0].title, order: 0, updatedAt: 3100 },
        cloud: { title: chapters[0].title, order: 0, updatedAt: 3200 }, localDeleted: false, cloudDeleted: false });
      assert.doesNotMatch(JSON.stringify(report), /CHAPTER_BODY_MUST_NOT_EXPORT|p0-fixture-key|p0-user\//);
      assert.deepEqual(await b.call('local'), before);
      assert.deepEqual(await b.call('device-state'), state);
      assert.ok(trace.slice(offset).every(event => ['download', 'metadata read'].includes(event[1])));
    }
  }, { chapters });

  await scenario('SyncPage opens and exports the read-only report after reload', async (a, b) => {
    const missing = storeVersion(chapters, false);
    objects.delete(missing);
    const observed = Date.UTC(2026, 11, 10, 14);
    storeVersion([{ ...chapters[0], content: 'Fixture Cloud conflict', updatedAt: observed }, ...chapters.slice(1)]);
    row.content_updated_at = observed;
    const deviceChapters = [{ ...chapters[0], updatedAt: observed - 3600000 }, ...chapters.slice(1)];
    for (const [device, size] of [[a, 'desktop'], [b, 'mobile']]) {
      await device.call('seed', { chapters: deviceChapters, base: missing });
      await device.reload();
      if (size === 'mobile') await device.page.setViewportSize({ width: 390, height: 844 });
      await device.call('open-sync-page');
      await device.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click();
      await device.page.getByRole('button', { name: 'Xem chi tiết đồng bộ' }).click();
      await device.page.getByRole('heading', { name: 'P0 novel', exact: true }).waitFor();
      await device.page.getByText('Chapter ID chapter-1', { exact: true }).waitFor();
      await device.page.getByText('Không tìm thấy tệp', { exact: true }).first().waitFor();
      if (size === 'mobile') {
        await device.page.evaluate(() => {
          Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }) => files?.length === 1 });
          Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files }) => {
            window.fixtureSharedFile = { name: files[0].name, report: JSON.parse(await files[0].text()) };
          } });
        });
      }
      const download = size === 'desktop' ? device.page.waitForEvent('download') : null;
      await device.page.getByRole('button', { name: 'Xuất báo cáo JSON' }).click();
      let report;
      if (download) {
        report = JSON.parse(await readFile(await (await download).path(), 'utf8'));
      } else {
        await device.page.waitForFunction(() => window.fixtureSharedFile);
        const shared = await device.page.evaluate(() => window.fixtureSharedFile);
        assert.equal(shared.name, 'chan-doan-dong-bo.json');
        report = shared.report;
      }
      assert.equal(report.chapters[0].id, chapters[0].id);
      assert.equal(report.protection.cloudPublished, false);
      assert.doesNotMatch(JSON.stringify(report), /Fixture Cloud conflict|Original text|p0-fixture-key/);
      if (process.env.NOVEL_DIAGNOSTIC_PREVIEW) {
        const card = device.page.locator('[class*="_novelDiagnostic_"]').filter({
          has: device.page.getByRole('button', { name: 'Xuất báo cáo JSON' }),
        });
        await card.screenshot({ path: `${process.env.NOVEL_DIAGNOSTIC_PREVIEW}/sync-diagnostic-${size}.png` });
      }
      await device.page.evaluate(() => window.fixtureChangeAccount('fixture-other-account'));
      await device.page.getByRole('button', { name: 'Xuất báo cáo JSON' }).waitFor({ state: 'hidden' });
      assert.equal(await device.page.getByText('Chapter ID chapter-1', { exact: true }).count(), 0);
    }
    assert.ok(trace.every(event => ['download', 'metadata read'].includes(event[1])));
  }, { chapters });

  await scenario('a diagnosed conflict does not stop another novel, reading progress or cultivation', async (_a, b) => {
    storeVersion([{ ...chapters[0], content: 'Cloud conflict' }, ...chapters.slice(1)]);
    await b.call('seed', { chapters, dirty: 'chapter_edit' });
    const other = { id: 'other-chapter', novelId: 'other-novel', order: 0, title: 'Other chapter',
      content: 'Independent novel content', updatedAt: 3000 };
    const otherPath = `${userId}/other-novel.json.gz`;
    objects.set(otherPath, gzipSync(JSON.stringify([other])));
    otherRows.push({ ...row, id: other.novelId, title: 'Other novel', content_path: otherPath, chapter_count: 1 });
    cloudProgress.push({ novel_id: other.novelId, updated_at: 3000, data: { chapterId: other.id } });
    const before = (await b.call('device-state')).cultivation;
    cloudCultivation = { rev: 2, updated_at: 3200, state: { ...before } };
    const result = await b.call('manual');
    assert.equal(result.success, false);
    assert.equal(result.pulledNovels, 1);
    assert.equal(result.pushedNovels, 0);
    assert.ok(result.progressPulled > 0);
    assert.equal(result.cultivationUpdatedFromCloud, true);
    assert.equal(result.novelInspections[0].report.chapters[0].reason, 'missing_path');
    const after = await b.call('device-state');
    assert.deepEqual(after.otherChapters, [other]);
    assert.equal(after.progress.chapterId, other.id);
    assert.equal(after.cultivation._rev, 2);
    assert.ok(trace.some(event => event[1] === 'cultivation read'));
  }, { chapters });

  await scenario('verified base combines edits on different chapter IDs', async (_a, b) => {
    const base = storeVersion(chapters, false);
    const cloudEdit = { ...chapters[1], content: 'Cloud chapter 2 edit' };
    const phoneEdit = { ...chapters[0], content: 'Phone chapter 1 edit' };
    storeVersion([chapters[0], cloudEdit, ...chapters.slice(2)]);
    await b.call('seed', { chapters, base });
    await b.call('edit', { chapter: phoneEdit });
    assert.equal((await b.call('inspect')).conflictCount, 0);
    assert.equal((await b.call('merge')).success, true);
    const expected = [phoneEdit, cloudEdit, ...chapters.slice(2)];
    assert.deepEqual(readCloud(), expected);
    assert.deepEqual((await b.call('local')).chapters, expected);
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



  await scenario('legacy migration on two startup tabs archives once and isolates account ledgers', async () => {
    const fresh = await device('migration', false);
    const peer = await fresh.page.context().newPage();
    try {
      await peer.goto(origin + '/fixture');
      const legacy = {
        lastSyncedAt: 4321,
        unknownField: { retained: true },
        cultivation: { lastSyncedRev: 17, lastSyncedPending: 20 },
        novels: {
          shared: { lastSyncedContentPath: 'account-a/shared.json.gz', lastPushedContentAt: 1234, lastSyncedProgressAt: 555 },
          other: { lastSyncedContentPath: 'account-b/other.json.gz', lastPulledContentAt: 2345 },
          noBase: { lastPulledContentAt: 3456 },
        },
      };
      await fresh.page.evaluate(value => localStorage.setItem('tcl_sync_ledger', JSON.stringify(value)), legacy);
      const reads = await Promise.all([fresh.page, peer].map(page => page.evaluate(async () => {
        const { getLatestSyncLedger } = await import('/src/lib/sync/syncLedger.js');
        window.fixtureMigrationLedger = await getLatestSyncLedger('account-a');
        return window.fixtureMigrationLedger;
      })));
      assert.deepEqual(reads[0], reads[1]);
      assert.deepEqual(reads[0].novels, {
        shared: { lastSyncedContentPath: 'account-a/shared.json.gz', lastPushedContentAt: 1234 },
      });
      assert.equal(reads[0].cultivation.lastSyncedRev, 0);
      assert.equal(reads[0].lastSyncedAt, undefined);
      await Promise.all([fresh.page, peer].map((page, side) => page.evaluate(async index => {
        const { saveSyncLedger } = await import('/src/lib/sync/syncLedger.js');
        const ledger = window.fixtureMigrationLedger;
        ledger.novels.shared[index ? 'lastSyncedProgressAt' : 'lastSyncedMetaAt'] = index ? 3333 : 2222;
        await saveSyncLedger(ledger, 'account-a');
      }, side)));
      const result = await peer.evaluate(async () => {
        const ledger = await import('/src/lib/sync/syncLedger.js');
        const a = await ledger.getLatestSyncLedger('account-a');
        localStorage.setItem(ledger.LEDGER_KEY, JSON.stringify({
          novels: { other: { lastSyncedContentPath: 'account-b/other.zip', lastPulledContentAt: 99999 } }, lastSyncedAt: 99999,
        }));
        const b = await ledger.getLatestSyncLedger('account-b');
        let wrongAccountRejected = false;
        try { await ledger.saveSyncLedger(a, 'account-b'); } catch { wrongAccountRejected = true; }
        await ledger.saveSyncLedger(b, 'account-b');
        const archive = await new Promise((resolve, reject) => {
          const open = indexedDB.open(ledger.LEDGER_KEY, 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const request = db.transaction('state').objectStore('state').get('legacy:v1');
            request.onerror = () => { db.close(); reject(request.error); };
            request.onsuccess = () => { db.close(); resolve(JSON.parse(request.result.raw)); };
          };
        });
        const engine = await import('/src/lib/sync/syncEngine.js');
        const firstSync = engine.checkFirstSyncCondition({
          ledger: a, cloudNovels: [{ id: 'shared' }], localLibrary: [{ id: 'shared' }],
        });
        return { a, b: await ledger.getLatestSyncLedger('account-b'), archive, wrongAccountRejected,
          requiresFirstSync: firstSync.bothHaveData };
      });
      assert.deepEqual(result.archive, legacy);
      assert.ok(result.wrongAccountRejected);
      assert.ok(result.requiresFirstSync);
      assert.deepEqual(result.a.novels.shared, {
        lastSyncedContentPath: 'account-a/shared.json.gz', lastPushedContentAt: 1234,
        lastSyncedMetaAt: 2222, lastSyncedProgressAt: 3333,
      });
      assert.deepEqual(result.b.novels, {
        other: { lastSyncedContentPath: 'account-b/other.json.gz', lastPulledContentAt: 2345 },
      });
      await fresh.reload();
      await fresh.page.evaluate(async () => {
        const { getLatestSyncLedger } = await import('/src/lib/sync/syncLedger.js');
        const after = await getLatestSyncLedger('account-a');
        if (after.novels.shared.lastSyncedMetaAt !== 2222) throw new Error('Migration was not idempotent');
      });
    } finally {
      await fresh.close();
    }
  }, { chapters: chapters.slice(0, 3) });


  await scenario('two tabs repeatedly serialize ledger patches through IndexedDB', async (_a, b) => {
    const sibling = await b.page.context().newPage();
    try {
      await sibling.goto(origin + '/fixture');
      for (let iteration = 0; iteration < 12; iteration++) {
        const novelKey = 'race-' + iteration;
        await Promise.all([b.page, sibling].map(page => page.evaluate(async currentUserId => {
          const { getLatestSyncLedger } = await import('/src/lib/sync/syncLedger.js');
          window.fixtureLedgerDraft = await getLatestSyncLedger(currentUserId);
        }, userId)));
        await Promise.all([b.page, sibling].map((page, index) => page.evaluate(async ({ novelKey, index, userId }) => {
          const { saveSyncLedger } = await import('/src/lib/sync/syncLedger.js');
          const draft = window.fixtureLedgerDraft;
          draft.novels[novelKey] = index === 0 ?
            { lastSyncedContentPath: 'fixture-version', lastPulledContentAt: 100 } : { lastSyncedMetaAt: 200 };
          await saveSyncLedger(draft, userId);
        }, { novelKey, index, userId })));
        const saved = await b.page.evaluate(async ({ novelKey, userId }) => {
          const { getLatestSyncLedger } = await import('/src/lib/sync/syncLedger.js');
          return (await getLatestSyncLedger(userId)).novels[novelKey];
        }, { novelKey, userId });
        assert.deepEqual(saved, { lastSyncedContentPath: 'fixture-version', lastPulledContentAt: 100, lastSyncedMetaAt: 200 });
      }
    } finally {
      await sibling.close();
    }
  }, { chapters: chapters.slice(0, 3) });

  await scenario('ledger failure preserves edit and deletion evidence through reload and retry', async (_a, b) => {
    const initial = chapters.slice(0, 3);
    const base = storeVersion(initial);
    await b.call('seed', { chapters: initial, base });
    await b.call('edit', { chapter: { ...initial[0], content: 'Kept fixture edit', updatedAt: 9000 } });
    await b.call('delete', { id: initial[1].id });
    const pending = await b.call('local');
    const failed = await b.call('ledger-failure');
    assert.equal(failed.success, false);
    assert.match(failed.error, /fixture ledger full/);
    await b.reload();
    const after = await b.call('local');
    assert.deepEqual(after.dirty, pending.dirty);
    assert.deepEqual(after.edits, pending.edits);
    assert.deepEqual(after.deletions, pending.deletions);
    assert.equal(after.base, base);
    assert.equal(readCloud()[0].content, 'Kept fixture edit');
    const retry = await b.call('merge');
    assert.equal(retry.success, true, JSON.stringify(retry));
    assert.deepEqual((await b.call('local')).chapters, readCloud());
    assert.equal((await b.call('local')).dirty, null);
  }, { chapters: chapters.slice(0, 3) });

  await scenario('150 chapters, 85 differences: hidden scan, history, recovery preview and failed refresh', async (_a, b) => {
    const original = chapters.slice(0, 150);
    const cloud = original.map((chapter, index) => index === 0 ?
      { ...chapter, content: 'M\u1EB9' } : index < 85 ? { ...chapter, content: 'CLOUD_PREVIEW_SECRET_' + index } : chapter);
    const local = original.map((chapter, index) => index === 0 ? { ...chapter, content: 'Me\u0323' } : chapter);
    storeVersion(cloud);
    await b.call('seed', { chapters: local, hidden: true });
    await b.page.setViewportSize({ width: 390, height: 844 });
    const failedMerge = await b.call('merge');
    assert.equal(failedMerge.novelDiagnostic.conflictCount, 85);
    assert.equal(failedMerge.novelDiagnostic.baseStatus, 'missing_path');
    await b.reload();
    const before = await b.call('device-state');
    const offset = trace.length;
    await b.call('open-sync-page');
    await b.page.getByText('Xung đột đã phát hiện · Chưa xác nhận đã giải quyết.').waitFor();
    await b.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click();
    await b.page.getByText('Lệch số chương 0 · Lệch nội dung dù cùng số chương 1').waitFor();
    await b.page.getByText('P0 novel · Đang ẩn').waitFor();
    await b.page.getByRole('button', { name: 'Xem chi tiết đồng bộ' }).click();
    await b.page.getByText('Unicode NFC/NFD · 1 chương', { exact: true }).waitFor();
    await b.page.getByRole('heading', { name: 'Nhóm khác biệt thân chương' }).waitFor();
    if (process.env.NOVEL_DIAGNOSTIC_PREVIEW) {
      await b.page.getByRole('heading', { name: 'P0 novel', exact: true })
        .evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await b.page.screenshot({ path: process.env.NOVEL_DIAGNOSTIC_PREVIEW + '/sync-classification-p0.png' });
    }
    await b.page.getByText('Đối chiếu tệp lịch sử', { exact: true }).click();
    const historical = gzipSync(JSON.stringify(original));
    await b.page.getByLabel('Tệp lịch sử').setInputFiles({ name: 'fixture.json.gz', mimeType: 'application/gzip', buffer: historical });
    await b.page.getByLabel('SHA-256 trong manifest').fill('0'.repeat(64));
    await b.page.getByRole('button', { name: 'Đối chiếu lịch sử' }).click();
    await b.page.getByText('SHA-256 của tệp lịch sử không khớp manifest.').waitFor();
    // Reopen the input with the correct hash and verify only evidence is added.
    await b.page.getByLabel('Tệp lịch sử').setInputFiles({ name: 'fixture.json.gz', mimeType: 'application/gzip', buffer: historical });
    await b.page.getByLabel('SHA-256 trong manifest').fill(createHash('sha256').update(historical).digest('hex'));
    await b.page.getByRole('button', { name: 'Đối chiếu lịch sử' }).click();
    await b.page.getByText(/Đã đối chiếu bản lịch sử/).waitFor();
    await b.page.getByLabel('Phương án cho nhóm Văn bản còn khác sau đối chiếu định dạng').selectOption('cloud');
    await b.page.getByRole('button', { name: 'Xem trước phương án phục hồi' }).click();
    await b.page.getByText('Chỉ xem trước · 84 chương dự kiến thay đổi · 66 chương giữ nguyên.').waitFor();
    if (process.env.NOVEL_DIAGNOSTIC_PREVIEW) {
      await b.page.getByRole('heading', { name: 'Xem trước phương án phục hồi' })
        .evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await b.page.screenshot({ path: process.env.NOVEL_DIAGNOSTIC_PREVIEW + '/sync-recovery-p0.png' });
    }
    const download = b.page.waitForEvent('download');
    await b.page.getByRole('button', { name: 'Xuất báo cáo JSON' }).click();
    const report = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    assert.equal(report.conflictCount, 85);
    assert.equal(report.baseStatus, 'missing_path');
    assert.equal(report.comparison.history.status, 'checksum_verified_origin_unverified');
    assert.equal(report.comparison.chapters.length, 150);
    assert.doesNotMatch(JSON.stringify(report), /CLOUD_PREVIEW_SECRET|Original text|p0-fixture-key/);
    assert.deepEqual(await b.call('device-state'), before);
    assert.deepEqual((await b.call('local')).chapters, local);
    assert.deepEqual(readCloud(), cloud);
    assert.ok(trace.slice(offset).every(event => ['download', 'metadata read'].includes(event[1])));
    metadataError = 'list';
    await b.page.getByRole('button', { name: 'Quét kiểm tra độ lệch' }).click();
    await b.page.getByText('Bỏ qua 0 · Chưa kiểm tra được 1').waitFor();
    await b.page.getByText('Xung đột đã phát hiện · Chưa xác nhận đã giải quyết.').waitFor();
    assert.equal(await b.page.getByText('Lệch số chương 0 · Lệch nội dung dù cùng số chương 1').count(), 0);
  }, { chapters: chapters.slice(0, 150) });

} finally {
  await browser?.close();
  await vite.close();
}
assert.deepEqual(failures, []);
