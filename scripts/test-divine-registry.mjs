import * as C from '../src/lib/cultivation.js';
import { DAO_ANH_LIST as D } from '../src/lib/daoAnhData.js';
import * as Q from '../src/lib/quyHu.js';
import assert from 'node:assert/strict';
import { registry, reconcile, byPower } from '../src/lib/divineRegistry.js';
import { journey } from './quy-hu-fixtures.mjs';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { motifs } from '../src/components/cultivation/divineMotion.js';
const A = C.SUPPRESSING_ARTIFACTS,
  L = C.LIFE_LAMPS;
let raw;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: k => k === C.ACTIVE_PROFILE_KEY ? 'sandbox' : k === C.getCultivationKey('state', 'sandbox') ? raw : null,
    setItem(k, v) {
      assert.equal(k, 'tcl_cultivation_state_v3__sandbox');
      raw = v;
    }
  }
});
const save = s => assert(C.saveCultivationState(s)),
  read = () => C.getCultivationState();
function start(ids) {
  const sel = ids.map(i => D[i].sourceId),
    pick = (arr, n) => arr.slice().sort((x, y) => Number(sel.includes(y.id)) - Number(sel.includes(x.id))).slice(0, n);
  save({
    realm: 'kim_dan',
    phapKhieu: 121,
    has121st: true,
    selfMenhHoa: 4,
    absorbedLamps: pick(L, 5).map(x => x.id),
    palaceAnchors: Object.fromEntries(pick(A, 8).map((x, i) => [i, {
      ...x,
      palaceName: C.getPalaceNameFromArtifact(x, i, {})
    }])),
    daoAnhExp: 10000,
    logs: [],
    totalThienMenh: 500000
  });
  let s = C.manifestDaoAnh();
  assert.equal(s.daoAnhs.length, 13);
  s.realm = 'nguyen_anh';
  s.linhTangBreakthroughExp = 100000;
  s.daoAnhs.forEach(x => x.currentKiep = 5);
  save(s);
  C.breakthroughToLinhTang(sel.map(id => s.daoAnhs.find(x => (x.lampId || x.artifactId) === id).id));
  s = read();
  for (let t of s.linhTangs) {
    if (!t.isGateOpen) t.exp = t.maxExp - 1;
  }
  save(s);
  for (let i = 0; i < 5; i++) if (!read().linhTangs[i].isGateOpen) {
    C.addReadingProgress("audit", i);
    assert(read().linhTangs[i].isGateOpen);
  }
  for (let i = 1; i <= 5; i++) C.convertBiTangToThanTang(i);
  for (let i = 0; i < 5; i++) {
    s = read();
    let t = s.linhTangs[i];
    t.diTienLuuExp = t.maxDiTienLuuExp - 1;
    t.isNurturingDiTienLuu = true;
    save(s);
    C.addReadingProgress('audit', i + 5);
    assert(read().linhTangs[i].isThanLinhThai);
  }
  s = read();
  s.quyHuEntry = 299999;
  save(s);
  C.addReadingProgress('audit', 11, 2000, 50);
  assert.equal(read().quyHuEntry, 300000);
  return read();
}
const cases = [[0, 1, 3, 4, 9], [0, 1, 3, 4, 2], [14, 15, 16, 19, 20], [12, 41, 25, 6, 31], [8, 9, 10, 12, 17]];
function run(ids, n) {
  let s = start(ids);
  assert(C.mutateQuyHu(s, 'sandbox', 'enter'));
  s = read();
  let q = s.quyHu;
  const b = q.bodies.origin,
    div = b.divine,
    o = b.orthodox;
  assert.deepEqual(div.sources.map(x => x.definition), ids.map(i => D[i].id));
  if (n === 4) {
    div.exp = [12345, 20000, 0, 1, 2];
    save(s);
    assert.deepEqual(read().quyHu, q);
  }
  let snapshots = [];
  for (let j = 0; j < 4; j++) {
    const track = [div.exp, div.powers, div.fields, div.origins][j],
      caps = [Q.costs, Array(5).fill(350000), Array(5).fill(450000), Array(5).fill(550000)][j];
    snapshots.push(structuredClone(q));
    for (let i = 0; i < 5; i++) {
      const t = [10, 16, 21, 33][j] + i;
      assert(Q.allowed(q, t));
      save(s);
      assert(C.mutateQuyHu(read(), 'sandbox', t));
      let r = C.addReadingProgress('audit', i, 2000, 100 + j * 5 + i);
      assert(r.gainedExp >= Q.stages[j].rate[0] && r.gainedExp <= Q.stages[j].rate[1]);
      q.target = t;
      assert.equal(Q.credit(q, r.gainedExp), r.gainedExp);
      assert.deepEqual(read().quyHu, q);
      while (Q.allowed(q, t)) assert(Q.credit(q, 999999) > 0);
      assert.equal(track[i], caps[i]);
    }
    if (!j) {
      o.exp = Q.limits.map(x => x * 2500);
      q.breakthrough = 200000;
      assert(Q.ascend(q));
    }
    if (j === 1) {
      o.forms.fill(350000);
      q.manifestation.breakthrough = 300000;
      assert(Q.openHeavens(q));
    }
    if (j === 2) {
      Q.worldLaws.forEach((x, id) => {
        assert(Q.foundWorld(q, {
          id,
          support: x.slice(1)
        }));
        o.worlds[id].exp = 500000;
      });
      q.creation.breakthrough = 400000;
      assert(Q.unite(q));
    }
  }
  o.regions.fill(750000);
  o.great = [...Q.greatCosts];
  assert(Q.unity(q).eligible.dualFoundation);
  save(s);
  assert.deepEqual(read().quyHu, q);
  return snapshots;
}
test('42 distinct types in five actual slots', () => {
  for (const field of ['definitionId', 'powerId', 'sourceId', 'name']) assert.equal(new Set(registry.map(r => r[field])).size, 42);
  for (let i = 0; i < D.length; i++) for (let slot = 0; slot < 5; slot++) {
    const ids = Array.from({
      length: 4
    }, (_, j) => (i + j + 1) % D.length);
    ids.splice(slot, 0, i);
    const views = run(ids, slot);
    for (const q of views) {
      const src = q.bodies.origin.divine.sources[slot];
      assert.equal(byPower.get(src.power).sourceId, D[i].sourceId);
    }
  }
});
test('all pairs and 504 journeys', () => {
  for (let i = 0; i < 42; i++) {
    for (let j = i + 1; j < 42; j++) {
      const ids = [...new Set([i, j, 0, 1, 2, 3, 4])].slice(0, 5);
      const s = start(ids);
      assert.equal(new Set(Q.inherit(s).map(x => x.power)).size, 5);
    }
    for (let stage = 1; stage <= 4; stage++) for (let phase = 0; phase <= 3; phase++) {
      const powerId = registry[i].powerId;
      const view = journey(new URLSearchParams({
        journey: stage,
        powerId,
        phase
      }));
      assert.equal(view.state.quyHu.bodies.origin.divine.sources[0].power, powerId);
    }
  }
});
test('v1 preserves all progress including repeated old powers', () => {
  for (const ids of [...cases, [8, 11, 23, 27, 28]]) for (const q of run(ids, 4)) {
    const s = start(ids);
    for (const [i, x] of q.bodies.origin.divine.sources.entries()) x.id = s.linhTangs[i].sourceDaoAnhId;
    s.realm = 'quy_hu';
    s.quyHu = q;
    const expected = structuredClone(q);
    q.version = 1;
    q.bodies.origin.divine.sources.forEach(x => {
      x.power = byPower.get(x.power).legacy;
      delete x.slotId;
      delete x.sourceType;
      delete x.sourceId;
    });
    for (let n = 0; n < 3; n++) {
      save(s);
      s.quyHu = read().quyHu;
      assert.deepEqual(s.quyHu, expected);
    }
    for (const bad of [x => x.power = 'missing', x => x.sourceId = 'bad', x => x.id = 'missing', (_, a) => a[1] = null]) {
      const copy = structuredClone(s),
        a = copy.quyHu.bodies.origin.divine.sources;
      bad(a[1], a);
      const json = JSON.stringify(copy);
      reconcile(copy);
      assert.equal(JSON.stringify(copy), json);
      assert(!Q.allowed(copy.quyHu, 11));
    }
  }
});
test('swap before gate selection follows artifact identity', () => {
  let s = start(cases[0]);
  s.realm = 'nguyen_anh';
  s.linhTangs = [];
  s.inventoryArtifacts = ['de_kiem'];
  const old = s.daoAnhs.find(a => a.artifactId === s.palaceAnchors[0].id);
  save(s);
  C.swapAnchoredArtifact(0, 'de_kiem');
  s = read();
  assert.equal(s.daoAnhs.find(x => x.id === old.id).artifactId, 'de_kiem');
  s.linhTangBreakthroughExp = 100000;
  save(s);
  C.breakthroughToLinhTang([old.id, ...s.daoAnhs.slice(0, 4).map(x => x.id)]);
  s = read();
  for (const t of s.linhTangs) Object.assign(t, {
    isGateOpen: true,
    isThanLinhThai: true,
    type: 'than_tang'
  });
  assert.equal(Q.inherit(s)[0].power, 'vo_thuong');
  s.linhTangs[0].sourceArtifactId = 'tam_thu_dao';
  assert.equal(Q.inherit(s), null);
});
test('each power owns four images, three phases per stage and a motion profile', () => {
  const hashes = new Set();
  assert.equal(registry.length, D.length);
  for (const r of registry) {
    const def = D.find(x => x.id === r.definitionId);
    assert.deepEqual([def.sourceType, def.sourceId], [r.sourceType, r.sourceId]);
    assert(r.color && r.description && r.influence && r.origin);
    assert.deepEqual(r.phases.map(p => p.length), [3, 3, 3, 3]);
    const motif = motifs[r.motion];
    assert(Number.isFinite(motif.front(.5, .3, .58, 1)));
    for (const t of [0, .25, .5, .75, 1]) assert(motif.path(t, .38, 1).every(Number.isFinite));
    r.assets.forEach((file, j) => {
      const dir = ['van-hoa', 'van-hoa', 'thien-khai', 'quy-nhat'][j];
      const data = readFileSync(new URL('../src/assets/images/' + dir + '/' + file + '.webp', import.meta.url));
      assert.equal(data.toString('ascii', 8, 12), 'WEBP');
      hashes.add(createHash('sha256').update(data).digest('hex'));
    });
  }
  assert.equal(hashes.size, 168);
});
test('v1 at entry and at full completion, including a broken gate', () => {
  const ids = [14, 15, 16, 19, 20];
  const s = start(ids);
  assert(Q.enter(s));
  for (const completed of [false, true]) {
    const snapshot = structuredClone(s);
    if (completed) {
      run(ids, 1);
      Object.assign(snapshot, read());
    }
    const q = snapshot.quyHu;
    const expected = structuredClone(q);
    q.version = 1;
    for (const x of q.bodies.origin.divine.sources) {
      x.power = 'ma_dao';
      delete x.slotId;
      delete x.sourceType;
      delete x.sourceId;
    }
    const damaged = structuredClone(snapshot);
    damaged.linhTangs[0].sourceDaoAnhId = 'missing';
    const original = JSON.stringify(damaged);
    reconcile(damaged);
    assert.equal(JSON.stringify(damaged), original);
    assert(!Q.allowed(damaged.quyHu, 10));
    if (!completed) assert(Q.allowed(damaged.quyHu, 11));
    reconcile(snapshot);
    reconcile(snapshot);
    assert.deepEqual(q, expected);
    if (completed) assert(Q.unity(q).eligible.god);
  }
});
