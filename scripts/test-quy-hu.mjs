import assert from 'node:assert/strict'
import {test,beforeEach} from 'node:test'
import {fixture} from './quy-hu-fixtures.mjs'
import {allowed,credit,enter,inherit,limits,costs,pairs,progress,summarize} from '../src/lib/quyHu.js'
import * as game from '../src/lib/cultivation.js'
import {applyRealmPreset} from '../src/lib/cultivationAdmin.js'

beforeEach(()=>{
  const memory=new Map()
  globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)}
})
const seed=state=>localStorage.setItem(game.getCultivationKey(),JSON.stringify(state))

test('all 1000 marks, cost bands, fractional thresholds and caps',()=>{
  let total=0,marks=0
  limits.forEach((n,i)=>{
    const bands=n===150?[37,38,38,37]:Array(4).fill(n/4)
    let amount=0,count=0
    for(const [j,size] of bands.entries()) for(let k=0;k<size;k++){
      const price=(j+1)*1000
      amount+=price
      assert.deepEqual(progress(amount-1,i),{marks:count,price,exp:price-1,rank:Math.floor(count*4/n)})
      count++
      assert.equal(progress(amount,i).marks,count)
    }
    assert.equal(progress(amount,i).rank,4)
    assert.equal(amount,n*2500)
    total+=amount;marks+=count
  })
  assert.equal(total,2500000)
  assert.equal(marks,1000)
  assert.equal(costs.reduce((a,b)=>a+b),1250000)
  assert.equal(summarize(fixture(12).quyHu).total,500)
})

test('exact inheritance by gate, no duplicate or unknown, no free reward',()=>{
  for(const id of [0,1,2,4]) assert.equal(enter(fixture(id)),false)
  for(const id of [24,25]){
    const s=fixture(id)
    const list=s.quyHu.bodies.origin.divine.sources
    assert.deepEqual(list.map(d=>d.id),s.linhTangs.map(g=>g.sourceDaoAnhId))
    s.linhTangs.reverse()
    assert.deepEqual(inherit(s),list)
    s.linhTangs[1].sourceDaoAnhId=s.linhTangs[0].sourceDaoAnhId
    assert.equal(inherit(s),null)
  }
  for(const invalid of [{type:'bi_tang'},{isGateOpen:false},{isThanLinhThai:false},{sourceDaoAnhId:'unknown'}]){
    const s=fixture(3)
    Object.assign(s.linhTangs[0],invalid)
    assert.equal(enter(s),false)
  }
  const s=fixture(3)
  const gates=structuredClone(s.linhTangs)
  assert(enter(s))
  assert(!enter(s))
  assert.deepEqual(s.linhTangs,gates)
  assert.equal(summarize(s.quyHu).total,0)
  assert.deepEqual(s.quyHu.bodies.origin.divine.exp,[0,0,0,0,0])
})

test('five pairs, round half up once, no leakage to another field or divine',()=>{
  for(const [a,b] of pairs){
    const q=fixture(6).quyHu
    for(const i of [a,b]){
      q.target=i
      const half=limits[i]===150?113000:limits[i]*750
      assert.equal(credit(q,half),half)
    }
    for(const i of [a,b]){
      q.target=i
      assert.equal(credit(q,410),431)
      assert.equal(credit(q,409),429)
    }
    q.target=limits.findIndex((_,i)=>i!==a&&i!==b)
    assert.equal(credit(q,410),410)
    q.target=10
    assert.equal(credit(q,410),410)
  }
})

test('one track per tick, remainders, overflow, stage two locked',()=>{
  const q=fixture(6).quyHu
  assert(!allowed(q,15))
  for(let i=0;i<10;i++){
    q.target=i
    credit(q,3456)
    assert.equal(summarize(q).fields[i].marks,3)
    assert.equal(summarize(q).fields[i].exp,456)
  }
  for(let i=0;i<10;i++){
    q.target=i
    assert.equal(summarize(q).fields[i].exp,456)
    credit(q,999999)
    assert.equal(credit(q,400),0)
  }
  assert.deepEqual(summarize(q).echoes,[2,2,2,2,2])
  assert.equal(summarize(q).core,'Đại Thành')
  q.target=15
  assert.equal(credit(q,400),400)
  assert.equal(credit(q,300000),199600)
  assert(summarize(q).ready)
  assert.equal(q.stage,1)
  assert(!allowed(q,16))
  for(let i=0;i<5;i++){
    q.target=10+i
    assert.equal(credit(q,999999),costs[i])
    assert.equal(credit(q,401),0)
  }
  assert.equal(summarize(q).total,1000)
})

test('migration, saved session, stale revision, account, profile and replay',()=>{
  const state=fixture(3)
  delete state.quyHuEntry
  seed({...state,totalThienMenh:900000,assignedHuyenLo:{1:'test'},pityReadingCycles:0})
  const before=game.getCultivationState()
  assert.deepEqual(game.getCultivationState(),before)
  assert.equal(before.quyHuEntry,0)
  assert(!game.mutateQuyHu(before,'real','enter'))
  seed({...before,quyHuEntry:299999})
  const read=(tick,user='userA')=>game.addReadingProgress('book','chapter',2000,tick,user)
  assert.equal(read(100).gainedExp,1)
  const ready=game.getCultivationState()
  assert(!game.mutateQuyHu(ready,'real','enter','userB'))
  assert(game.mutateQuyHu(ready,'real','enter','userA'))
  assert(!game.mutateQuyHu(ready,'real','enter','userA'))
  assert.equal(read(100).gainedExp,0)
  assert.equal(read(200,'userB').gainedExp,0)
  const gain=read(200).gainedExp
  assert(gain>=400 && gain<=500)
  const after=game.getCultivationState()
  assert.equal(after.totalThienMenh,900000)
  assert.deepEqual(after.linhTangs,ready.linhTangs)
  assert.equal(after.quyHu.bodies.origin.orthodox.exp[0],gain)
  assert(game.mutateQuyHu(after,'real',11,'userA'))
  assert(!game.mutateQuyHu(after,'real',12,'userA'))
  assert.equal(read(200).gainedExp,0)
  assert.equal(game.addReadingProgress(100000).gainedExp,0)
  assert.equal(game.addReadingProgress('debug_novel','a').gainedExp,0)
  game.setActiveProfile('sandbox')
  seed(fixture(6))
  assert(!game.mutateQuyHu(after,'real',1,'userA'))
  assert.equal(game.getCultivationState().quyHu.target,0)
  game.setActiveProfile('real')
  assert.equal(game.getCultivationState().quyHu.target,11)
  assert.equal(read(100).gainedExp,0)
})

test('failed save cannot grant entry',()=>{
  seed({...fixture(3),pityReadingCycles:0})
  const before=game.getCultivationState()
  localStorage.setItem=()=>{throw Error('quota')}
  assert.equal(game.mutateQuyHu(before,'real','enter'),false)
  assert.deepEqual(game.getCultivationState(),before)
})

for(const preset of ['ngung_khi_1','truc_co_so_ky','kim_dan_so_ky','nguyen_anh_so_ky','linh_tang_so_ky','linh_tang_dai_vien_man']){
  test('legacy reading · '+preset,()=>{
    game.setActiveProfile('sandbox')
    const state=applyRealmPreset(preset)
    const res=game.addReadingProgress('book','chapter')
    assert.equal(res.state.realm,state.realm)
    assert.equal(res.state.quyHu,undefined)
    const low=state.realm==='linh_tang'?300:state.realm==='nguyen_anh'?200:50
    assert(res.gainedExp>=low && res.gainedExp<=(low===50?100:low+100))
    if (preset==='linh_tang_dai_vien_man') assert.equal(res.state.quyHuEntry,res.gainedExp)
  })
}

test('invalid tracks fail closed without rewriting progress or selecting a substitute',()=>{
  for(const value of [-1, '7',null,{}, 999999999]){
    const s=fixture(6)
    s.quyHu.bodies.origin.orthodox.exp[0]=value
    seed(s)
    assert.equal(game.addReadingProgress('book','chapter').gainedExp,0)
    assert(!game.mutateQuyHu(game.getCultivationState(),'real',2))
    assert.deepEqual(JSON.parse(localStorage.getItem(game.getCultivationKey())),s)
  }
  const s=fixture(3)
  delete s.linhTangs[1].sourceDaoAnhName
  delete s.linhTangs[1].sourceDaoAnhId
  seed(s)
  assert.equal(inherit(game.getCultivationState()),null)
  assert(!game.mutateQuyHu(game.getCultivationState(),'real','enter'))
})

test('invalid numbers are rejected and a large credit cannot escape the selected track',()=>{
  const q=fixture(6).quyHu
  for(const n of [-1,0,Infinity,NaN,1.5,Number.MAX_SAFE_INTEGER+1])assert.equal(credit(q,n),0)
  assert.equal(credit(q,Number.MAX_SAFE_INTEGER),375000)
  assert.equal(credit(q,1),0)
  assert.equal(q.breakthrough,0)
  assert.equal(q.bodies.origin.orthodox.exp[1],0)
})
