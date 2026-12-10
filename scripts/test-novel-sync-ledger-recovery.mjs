
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { getSyncLedger, saveSyncLedger, LEDGER_KEY } from '../src/lib/sync/syncLedger.js';
import { addNovelContentComparison, previewNovelRecovery } from '../src/lib/sync/novelSyncDiagnostics.js';

let values;
beforeEach(() => {
  values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
});

test('stale metadata and progress writers preserve the verified version and every unrelated ledger field', async () => {
  values.set(LEDGER_KEY, JSON.stringify({ novels: { legacy: { lastPulledContentAt: 25, unknown: 3 } },
    cultivation: { lastSyncedRev: 4 }, extension: { enabled: true } }));
  const metadata = getSyncLedger();
  const progress = getSyncLedger();
  const content = getSyncLedger();
  content.novels.legacy = { ...content.novels.legacy, lastSyncedContentPath: 'verified', lastPulledContentAt: 100, lastPushedContentAt: 100 };
  await saveSyncLedger(content);
  metadata.novels.legacy.lastSyncedMetaAt = 250;
  progress.novels.legacy.lastSyncedProgressAt = 500;
  await Promise.all([saveSyncLedger(metadata), saveSyncLedger(progress)]);
  metadata.novels.another = { lastSyncedMetaAt: 300 };
  metadata.novels.legacy.lastSyncedMetaAt = 200;
  await saveSyncLedger(metadata);
  const ledger = getSyncLedger();
  assert.deepEqual(ledger.novels.legacy, { lastPulledContentAt: 100, lastPushedContentAt: 100, unknown: 3,
    lastSyncedContentPath: 'verified', lastSyncedMetaAt: 250, lastSyncedProgressAt: 500 });
  assert.equal(ledger.novels.another.lastSyncedMetaAt, 300);
  assert.equal(ledger.cultivation.lastSyncedLocalSeq, 4);
  assert.deepEqual(ledger.extension, { enabled: true });
});

test('concurrent incompatible content paths reject without replacing the published marker; storage failures propagate', async () => {
  const a = getSyncLedger();
  const b = getSyncLedger();
  a.novels.n = { lastSyncedContentPath: 'a' };
  b.novels.n = { lastSyncedContentPath: 'b', lastPulledContentAt: 500 };
  await saveSyncLedger(a);
  await assert.rejects(saveSyncLedger(b), /Sổ đồng bộ đã đổi/);
  assert.deepEqual(getSyncLedger().novels.n, { lastSyncedContentPath: 'a' });
  const latest = getSyncLedger();
  latest.novels.n.lastSyncedMetaAt = 200;
  globalThis.localStorage.setItem = () => { throw new Error('fixture quota'); };
  await assert.rejects(saveSyncLedger(latest), /fixture quota/);
  assert.deepEqual(getSyncLedger().novels.n, { lastSyncedContentPath: 'a' });
});

test('format classifications remain independent and untrusted history never becomes a common base', async () => {
  const cases = [
    ['a\u0301', '\u00E1', 'unicode_nfc'], ['\uFEFFtext', 'text', 'bom'], ['a\u200Bb', 'ab', 'invisible'],
    [' text ', 'text', 'edge_spaces'], ['a  b', 'a b', 'internal_spaces'], ['a\n\nb', 'a\nb', 'blank_lines'],
    ['a\rb', 'a\nb', 'lone_cr'], ['a\r\nb', 'a\nb', 'line_endings'], [' a\u0301 ', '\u00E1', 'mixed_format'],
    ['changed', 'different', 'text'],
  ];
  const chapter = (id, content) => ({ id: String(id), title: 'T' + id, content, order: Number(id) });
  const left = [...cases.map(([first], id) => chapter(id, first)), chapter(11, 'new local'), chapter(13, 'changed against deletion')];
  const right = [...cases.map(([, second], id) => chapter(id, second)), chapter(12, 'new cloud')];
  const history = { sha256: 'fixture-hash', chapters: new Map([['9', left[9]], ['14', chapter(14, 'historical')]]) };
  const report = await addNovelContentComparison({ baseStatus: 'missing_path' }, {
    local: { chapters: left, deletions: [] }, cloud: { chapters: right, deletions: new Map([['13', 'fingerprint']]) },
    conflicts: new Map([['13', 'delete']]), history,
  });
  const rows = new Map(report.comparison.chapters.map(row => [row.id, row]));
  cases.forEach(([, , expected], index) => assert.equal(rows.get(String(index)).group, expected));
  assert.deepEqual(['11', '12', '13', '14'].map(id => rows.get(id).group), ['local_only', 'cloud_only', 'delete_conflict', 'historical_only']);
  assert.equal(rows.get('9').historicalMatches.local, true);
  assert.equal(rows.get('9').historicalMatches.cloud, false);
  assert.ok(rows.get('9').local.hash.match(/^[0-9a-f]{64}$/));
  assert.equal(rows.get('9').baseStatus, 'missing_path');
  assert.deepEqual(rows.get('9').differingSpan, { local: 7, cloud: 9 });
  assert.deepEqual(rows.get('1').matches, ['bom']);
  assert.ok(report.comparison.chapters.every(row => row.suggested === 'keep'));
  const plan = previewNovelRecovery(report.comparison.chapters, { text: 'cloud', delete_conflict: 'cloud' });
  assert.deepEqual(plan.filter(item => item.change).map(item => [item.id, item.change]), [['9', 'local']]);
  assert.doesNotMatch(JSON.stringify(report), /new cloud|changed against deletion|fixture secret body/);

  const verified = await addNovelContentComparison({ baseStatus: 'verified' }, {
    local: { chapters: [left[9]], deletions: [] }, cloud: { chapters: [right[9]], deletions: new Map() },
    base: { status: 'verified', chapters: new Map([['9', left[9]]]) }, conflicts: new Map(),
  });
  assert.equal(verified.comparison.chapters[0].suggested, 'cloud');
});
