// Exercise the real gzip, SHA-256, reconciliation and publication path.
// Isolate browser storage, account and network dependencies in this Node test process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const url = new URL('../src/lib/sync/syncEngine.js', import.meta.url);
const source = readFileSync(url, 'utf8').replace(/import\s*\{([^}]+)\}\s*from\s*'([^']+)';/g,
  (_, names, path) => ['./chapterTextMerge.js','./chapterMerge.js','./novelSyncDiagnostics.js'].includes(path)
    ? 'import {' + names + '} from ' + JSON.stringify(new URL(path, url).href) + ';'
    : 'const {' + names + '} = globalThis.syncUploadFixture;');

let state;
const noop = () => {};
globalThis.syncUploadFixture = {
  refreshSyncLock: noop, getLatestNovelConflictWarning: noop, clearNovelConflictWarning: noop,
  getDirtyNovels: () => ({ n: { t: 1, reason: 'edit' } }),
  getLatestSyncLedger: () => structuredClone(state.ledger),
  getNovelContentSnapshot: () => structuredClone(state.local),
  applySyncedNovelContent: (id, before, chapters) => {
    assert.deepEqual(before, state.local);
    state.local.chapters = structuredClone(chapters);
    return true;
  },
  recordContentPushed: noop, recordContentPulled: noop,
  saveSyncLedger: ledger => { state.ledger = structuredClone(ledger); },
  acknowledgeSyncedNovelContent: () => true, clearNovelDirty: noop, updateLibraryItem: noop,
};
const engine = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
delete globalThis.syncUploadFixture;

async function fixture(overlap) {
  const files = new Map();
  const chapter = content => ({ id: 'c', novelId: 'n', title: 'Chương 1', order: 0, content });
  async function save(content) {
    const { blob } = await engine.compressChapters(JSON.stringify([chapter(content)]));
    const digest = createHash('sha256').update(new Uint8Array(await blob.arrayBuffer())).digest('hex');
    const path = 'u/n.' + crypto.randomUUID() + '.' + digest + '.json.gz';
    files.set(path, blob);
    return path;
  }
  const basePath = await save('A\nB\nC');
  const row = { id: 'n', chapter_count: 1, content_path: await save(overlap ? 'Y\nB\nC' : 'A\nB\nY'), content_updated_at: 1 };
  state = {
    ledger: { novels: { n: { lastSyncedContentPath: basePath } } },
    local: { chapters: [chapter('X\nB\nC')], edits: [], deletions: [] },
    uploads: 0, publications: 0,
  };
  const client = {
    auth: { getUser: () => ({ data: { user: { id: 'u' } } }) },
    storage: { from: () => ({
      download: path => ({ data: files.get(path) }),
      upload(path, blob) {
        files.set(path, blob);
        if (++state.uploads === 1) state.local.chapters[0].content = 'Z\nB\nC';
        return {};
      },
    }) },
    rpc(name, params) {
      assert.equal(name, 'publish_novel_content');
      state.publications++;
      return { data: [{ ...row, content_path: params.p_new_path, content_updated_at: params.p_new_updated_at }] };
    },
  };
  const resolution = overlap ? { userId: 'u', novelId: 'n', basePath, cloudPath: row.content_path,
    rows: [{ id: 'c', side: 'local', local: chapter('X\nB\nC'), cloud: chapter('Y\nB\nC') }] } : null;
  return () => engine.mergeNovelWithCloud(client, 'u', 'n', row, null, { resolution });
}

for (const manual of [false, true]) {
  test('edit during upload blocks stale publication: ' + (manual ? 'manual' : 'auto'), async () => {
    const sync = await fixture(manual);
    const ledger = structuredClone(state.ledger);
    await assert.rejects(sync, /chưa được công bố/);
    assert.equal(state.uploads, 1);
    assert.equal(state.publications, 0);
    assert.deepEqual(state.ledger, ledger);
    assert.equal(state.local.chapters[0].content, 'Z\nB\nC');
    if (manual) {
      await assert.rejects(sync, /Dữ liệu đã thay đổi/);
      assert.equal(state.uploads, 1);
    } else {
      assert.equal((await sync()).success, true);
      assert.equal(state.publications, 1);
      assert.equal(state.local.chapters[0].content, 'Z\nB\nY');
    }
  });
}
