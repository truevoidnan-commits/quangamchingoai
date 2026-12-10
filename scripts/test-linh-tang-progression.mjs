import assert from 'node:assert/strict';
import { test, beforeEach, afterEach } from 'node:test';
import * as game from '../src/lib/cultivation.js';

const costs = [
  [100000, 150000, 20000], [150000, 225000, 30000], [225000, 337500, 45000],
  [337500, 506250, 60000], [500000, 750000, 80000],
];
const makeGates = () => costs.map((_, index) => ({
  id: index + 1,
  name: 'Tòa thử nghiệm Bí Tàng',
  originName: 'Mẫu',
  sourceDaoAnhId: 'dao-'+index,
  sourceDaoAnhName: 'Đạo Anh Mẫu '+index,
  isInitialized: true, type: 'bi_tang', isGateOpen: false, hasThienDao: false,
  exp: 0, maxExp: 50000, diTienLuuExp: 0, maxDiTienLuuExp: 50000,
  thanHuyetNhuc: 0, maxThanHuyetNhuc: 10000,
}));
const draft = () => ({
  realm: 'linh_tang', linhTangs: makeGates(), totalExp: 1000, totalThienMenh: 135000,
  inventoryThienDaoPhoi: 12, storedExp: 200, targetLinhTangIndex: 2,
  daoAnhs: Array.from({ length: 13 }, (_, i) => ({ id: 'dao-'+i, name: 'Đạo Anh Mẫu '+i, currentKiep: 5 })),
  assignedHuyenLo: {}, inventoryLamps: ['thien_dao_chi_ton'], pityReadingCycles: 0, logs: [], _seq: 7, _rev: 7, _updatedAt: 1000,
});
const opened = (gate, patches={}) => Object.assign(gate, { isGateOpen: true, hasThienDao: true, exp: 50000, ...patches });
const configured = () => {
  const state = draft();
  opened(state.linhTangs[0], { type: 'than_tang' });
  return state;
};
const seed = (state, profile = 'real') => localStorage.setItem(game.getCultivationKey('state', profile), JSON.stringify(state));
const raw = (profile = 'real') => JSON.parse(localStorage.getItem(game.getCultivationKey('state',profile)));
const rng = Math.random;
beforeEach(() => {
  const stores = new Map();
  globalThis.localStorage = {
    getItem: key => stores.get(key) ?? null,
    setItem: (key,value) => stores.set(key,String(value)),
  };
  Math.random = () => 0;
});
afterEach(() => { Math.random = rng; });
function cycle(label, expected, chapter = 'ch1', story = 'story1') {
  const before = game.getCultivationState();
  const res = game.addReadingProgress(story,chapter,2000);
  const delta = res.state.linhTangs.map((g,i) => [g.exp-before.linhTangs[i].exp,g.diTienLuuExp-before.linhTangs[i].diTienLuuExp]);
  assert.deepEqual(delta, costs.map((_,i)=>expected[i+1] || [0,0]));
  assert.equal(res.gainedExp,300);
  assert.equal(res.gainedThienMenh,100);
  assert.equal(res.state.totalExp,before.totalExp+300);
  assert.equal(res.state.totalThienMenh,before.totalThienMenh+100);
  assert.equal(res.state.inventoryThienDaoPhoi,before.inventoryThienDaoPhoi);
  assert.equal(res.state._rev,before._rev+1);
  console.log(label, JSON.stringify({delta, baseExp:res.gainedExp, thienMenh:res.gainedThienMenh}));
  return res.state;
}

test('All five caps and exact conversion costs, with insufficient TM and no second debit', () => {
  for (const [index, [training, soul, blood]] of costs.entries()) {
    const state = draft();
    assert.deepEqual(game.getLinhTangCosts(index+1),{maxExp:training,maxDiTienLuuExp:soul,maxThanHuyetNhuc:blood});
    state.totalThienMenh = blood-1;
    seed(state);
    assert.throws(()=>game.convertBiTangToThanTang(index+1), /Thiên Mệnh/);
    assert.equal(raw().totalThienMenh,blood-1);
    state.totalThienMenh = blood+25;
    seed(state);
    const converted = game.convertBiTangToThanTang(index+1);
    assert.equal(converted.totalThienMenh,25);
    assert.equal(converted.linhTangs[index].thanHuyetNhuc,blood);
    assert.throws(()=>game.convertBiTangToThanTang(index+1), /đã là Thần Tàng/);
    assert.equal(raw().totalThienMenh,25);
  }
  const totals = costs.reduce(([a,b,c],[x,y,z])=>[a+x,b+y,c+z],[0,0,0]);
  assert.deepEqual(totals,[1312500,1968750,235000]);
});

test('Legacy and completed profiles normalize idempotently without paying or producing rewards', () => {
  const state = configured();
  state.linhTangs[1].exp = 21234;
  state.linhTangs[1].diTienLuuExp = 12345;
  state.linhTangs[0].isThanLinhThai = true;
  state.linhTangs[0].isNurturingDiTienLuu = true;
  state.linhTangs[0].diTienLuuExp = 50000;
  state.assignedHuyenLo[2] = 'thien_dao_chi_ton';
  state.thienDaoPhoiLegacyConversion = { id:'existing-receipt', convertedExp: 8000 };
  seed(state);
  const first = game.getCultivationState();
  assert.deepEqual(first,game.getCultivationState());
  assert.deepEqual(raw(),state);
  assert.deepEqual(first.daoAnhs,state.daoAnhs);
  assert.equal(first.linhTangs[0].exp,100000);
  assert.equal(first.linhTangs[0].diTienLuuExp,150000);
  assert.equal(first.linhTangs[0].isNurturingDiTienLuu,false);
  assert.equal(first.linhTangs[0].type,'than_tang');
  assert.equal(first.linhTangs[0].thanHuyetNhuc,20000);
  assert.equal(first.linhTangs[1].exp,21234);
  assert.equal(first.linhTangs[1].diTienLuuExp,12345);
  assert.deepEqual(first.assignedHuyenLo,state.assignedHuyenLo);
  for(const field of ['totalExp','storedExp','totalThienMenh','inventoryThienDaoPhoi','logs','thienDaoPhoiLegacyConversion','_rev','_seq','_updatedAt']) assert.deepEqual(first[field],state[field]);
  for (const g of state.linhTangs) opened(g,{type:'than_tang',isThanLinhThai:true,diTienLuuExp:50000,thanHuyetNhuc:10000});
  seed(state);
  const final = game.getCultivationState();
  assert(final.linhTangs.every(g=>g.isGateOpen&&g.isThanLinhThai&&g.exp===g.maxExp&&g.diTienLuuExp===g.maxDiTienLuuExp&&g.thanHuyetNhuc===g.maxThanHuyetNhuc));
  assert.equal(game.getLinhTangReadingTarget(final),null);
});

test('An older gate missing its source label retains the assigned Đạo Anh and Hỏa Lò', () => {
  const state = configured();
  state.linhTangs[1].sourceDaoAnhId = state.daoAnhs.at(-1).id;
  delete state.linhTangs[1].sourceDaoAnhName;
  state.linhTangs[1].exp = 12000;
  state.assignedHuyenLo[2] = 'thien_dao_chi_ton';
  seed(state);
  const normalized = game.getCultivationState();
  assert.equal(normalized.linhTangs[1].sourceDaoAnhId,state.daoAnhs.at(-1).id);
  assert.equal(normalized.linhTangs[1].sourceDaoAnhName,state.daoAnhs.at(-1).name);
  assert.equal(normalized.linhTangs[1].exp,12000);
  assert.equal(normalized.assignedHuyenLo[2],'thien_dao_chi_ton');
  assert.deepEqual(normalized.daoAnhs,state.daoAnhs);
});

test('Dưỡng Đạo selects one eligible gate, including with a furnace', () => {
  const state = configured();
  state.targetLinhTangIndex = 4;
  seed(state);
  cycle('eligible gate, skip locked target',{2:[300,0]});
  game.assignLampHuyenLo(2,'thien_dao_chi_ton');
  assert.throws(()=>game.assignLampHuyenLo(3,'thien_dao_chi_ton'),/đã được ghép/);
  cycle('furnace 20%',{2:[360,0]});
  game.unassignLampHuyenLo(2);
  cycle('removed furnace',{2:[300,0]});
});

test('Soul selection overrides furnace; changing soul target disables the previous one', () => {
  const state = configured();
  opened(state.linhTangs[1],{type:'than_tang'});
  state.assignedHuyenLo = { 1:'some-lamp',3:'thien_dao_chi_ton' };
  state.targetLinhTangIndex=3;
  seed(state);
  game.toggleDiTienLuu(1,true);
  cycle('soul one, furnaces ignored',{1:[0,300]});
  game.toggleDiTienLuu(2,true);
  assert.equal(raw().linhTangs[0].isNurturingDiTienLuu,false);
  cycle('soul two',{2:[0,300]},'ch2');
  game.toggleDiTienLuu(2,false);
  cycle('training resumes',{3:[360,0]},'ch1','story2');
});

test('Completion caps never spill to a second gate in the same cycle', () => {
  const state = configured();
  state.linhTangs[0].isNurturingDiTienLuu=true;
  state.linhTangs[0].diTienLuuExp=149900;
  state.linhTangs[1].exp=149950;
  state.assignedHuyenLo={2:'thien_dao_chi_ton'};
  seed(state);
  const soul=cycle('soul caps',{1:[0,100]});
  assert.equal(soul.linhTangs[0].isThanLinhThai,true);
  const gate=cycle('training caps',{2:[50,0]});
  assert.equal(gate.linhTangs[1].isGateOpen,true);
  cycle('next cycle picks new target',{3:[300,0]});
});

test('Two isolated device snapshots, legacy rehydration and both profiles', () => {
  const a=configured();
  const b=configured();
  a.linhTangs[0].isNurturingDiTienLuu=true;
  seed(a,'real');
  seed(b,'sandbox');
  cycle('real device, soul',{1:[0,300]});
  const lastA=raw();
  game.setActiveProfile('sandbox');
  cycle('sandbox device, training',{2:[300,0]});
  const lastB=raw('sandbox');
  assert.deepEqual(raw(),lastA);
  game.setActiveProfile('real');
  seed({...lastA,linhTangs:lastA.linhTangs.map((g,i)=>({...g,maxExp:50000,maxDiTienLuuExp:50000,maxThanHuyetNhuc:10000}))});
  assert.equal(game.getCultivationState().linhTangs[0].maxDiTienLuuExp,150000);
  cycle('real after reload/old caps',{1:[0,300]},'ch3','story3');
  assert.deepEqual(raw('sandbox'),lastB);
});

test('No drop, use, or overflow conversion even when the old random draw would pass', () => {
  const state=configured();
  state.inventoryThienDaoPhoi=0;
  seed(state);
  cycle('no drop',{2:[300,0]});
  const overflow=raw();
  overflow.inventoryThienDaoPhoi=100;
  seed(overflow);
  cycle('no overflow reward',{2:[300,0]});
  assert(!('attachThienDaoFromInventory' in game));
  assert(!('normalizeLegacyThienDaoPhoi' in game));
  assert.equal(raw().linhTangs[0].isGateOpen,true);
});

test('Ngã Cảnh, exact breakthrough threshold, five sources and Thiên Đạo Chí Tôn on Tòa I', () => {
  const state=configured();
  state.daoAnhs[0].lampId='thien_dao_chi_ton';
  seed(state);
  const fallen=game.descendFromLinhTang();
  assert.equal(fallen.realm,'nguyen_anh');
  assert.deepEqual(fallen.linhTangs,[]);
  assert.equal(fallen.daoAnhs.length,13);
  assert.equal(fallen.inventoryThienDaoPhoi,12);
  assert.equal(fallen.totalThienMenh,state.totalThienMenh);
  const chosen=fallen.daoAnhs.slice(0,5).map(d=>d.id);
  fallen.linhTangBreakthroughExp=99999;
  seed(fallen);
  assert.throws(()=>game.breakthroughToLinhTang(chosen),/100.000 EXP/);
  fallen.linhTangBreakthroughExp=100000;
  seed(fallen);
  assert.throws(()=>game.breakthroughToLinhTang([chosen[0],...chosen.slice(0,4)]),/khác nhau/);
  const next=game.breakthroughToLinhTang(chosen).state;
  assert.deepEqual(next.linhTangs.map(g=>g.sourceDaoAnhId),chosen);
  assert.equal(next.linhTangs[0].exp,100000);
  assert.equal(next.linhTangs[0].isGateOpen,true);
  assert.equal(next.linhTangs[0].thienDaoName,'Chí Tôn Thiên Đạo');
  assert.equal(next.targetLinhTangIndex,2);
  assert.equal(next.inventoryThienDaoPhoi,12);
  assert.equal(next.linhTangs[4].maxDiTienLuuExp,750000);
});
