import assert from 'node:assert/strict'
import {test,beforeEach} from 'node:test'
import {fixture} from './quy-hu-fixtures.mjs'
import {allowed,credit,ascend,costs,pairs,manifestations,phaseOf,powerThresholds,powers} from '../src/lib/quyHu.js'
import * as game from '../src/lib/cultivation.js'
import {stageTwo} from './quy-hu-fixtures.mjs'

beforeEach(()=>{
  const memory=new Map()
  globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)}
})
const seed=state=>localStorage.setItem(game.getCultivationKey(),JSON.stringify(state))

function start(){
  const q=fixture(16).quyHu
  assert(ascend(q))
  return q
}

test('atomic transition preserves stage I, no divine prerequisite or replay',()=>{
  for(const i of [13,14,15]){
    const q=fixture(i).quyHu
    const before=structuredClone(q)
    assert(!ascend(q))
    assert.deepEqual(q,before)
  }
  const q=fixture(16).quyHu
  const old=structuredClone(q.bodies.origin)
  assert(ascend(q))
  const once=structuredClone(q)
  assert(!ascend(q))
  assert.deepEqual(q,once)
  assert.equal(q.breakthrough,200000)
  assert.deepEqual(q.bodies.origin.orthodox.exp,old.orthodox.exp)
  assert.deepEqual(q.bodies.origin.divine.sources,old.divine.sources)
  assert.deepEqual(manifestations(q).exp,Array(10).fill(0))
  assert.deepEqual(manifestations(q).divine.powers,Array(5).fill(0))
})

test('all form thresholds, independent unions, core and separate reserve',()=>{
  const q=start()
  let sum=0
  assert.deepEqual(pairs.map(p=>p.slice(0,2)),[[2,3],[4,5],[7,8],[1,6],[0,9]])
  for(let i=0;i<10;i++){
    assert(!allowed(q,15))
    q.target=i
    for(const [j,cost] of [80000,120000,150000].entries()){
      sum+=credit(q,cost-1)
      assert.equal(phaseOf(manifestations(q).exp[i]),j)
      sum+=credit(q,1)
      assert.equal(phaseOf(manifestations(q).exp[i]),j+1)
    }
    assert.equal(credit(q,600),0)
    const view=manifestations(q)
    assert.equal(view.complete,i+1)
    assert.deepEqual(view.unions,pairs.map(([a,b])=>Math.max(a,b)<=i))
    assert.equal(view.core,i<4?'Bản Mệnh Đạo Ngân':i<9?'Bản Mệnh Pháp Tướng Sơ Hình':'Bản Mệnh Pháp Tướng Đại Thành')
  }
  assert.equal(sum,3500000)
  assert.equal(manifestations(q).reserve,0)
  q.target=15
  assert.equal(credit(q,299999),299999)
  assert(!manifestations(q).ready)
  assert.equal(credit(q,600),1)
  assert(manifestations(q).ready)
  assert(!ascend(q))
  assert.equal(q.stage,2)
})

test('individual seals, no overflow, power caps and switching',()=>{
  const q=start()
  const {divine,exp}=manifestations(q)
  assert.equal(credit(q,551),551)
  let total=0
  for(let i=0;i<5;i++){
    q.target=16+i
    assert.equal(credit(q,500),0)
    q.target=10+i
    credit(q,costs[i]-1)
    assert(!allowed(q,16+i))
    assert.equal(credit(q,550),1)
    assert.equal(credit(q,550),0)
    assert.equal(divine.powers[i],0)
    q.target=16+i
    for(const [j,cost] of [75000,125000,150000].entries()){
      total+=credit(q,cost-1)
      assert.equal(phaseOf(divine.powers[i],powerThresholds),j)
      total+=credit(q,1)
      assert.equal(phaseOf(divine.powers[i],powerThresholds),j+1)
    }
    assert.equal(credit(q,500),0)
  }
  assert.equal(total,1750000)
  assert(!allowed(q,21))
  assert.equal(exp[0],551)
  assert.equal(manifestations(q).reserve,0)
})

test('all gallery power scenes retain five inherited slots and original IDs',()=>{
  Object.keys(powers).forEach((id,i)=>{
    const {state}=stageTwo(new URLSearchParams('vh=power&power='+i))
    const {sources}=manifestations(state.quyHu).divine
    assert.equal(sources.length,5)
    assert.equal(sources[0].power,id)
  })
})

test('one reading tick per selected target, no retry, stale write or cross-account XP',()=>{
  game.setActiveProfile('real')
  seed({...fixture(16),pityReadingCycles:0})
  const get=game.getCultivationState
  const read=(tick,user='userA')=>game.addReadingProgress('book','chapter',2000,tick,user).gainedExp
  const snapshot=get()
  const select=(target,state=get())=>game.mutateQuyHu(state,'real',target,'userA')
  assert(select('ascend',snapshot))
  assert(!select('ascend',snapshot))
  const initial=get()
  assert.deepEqual(get(),initial)
  const amount=read(100)
  assert(amount>=500 && amount<=600)
  assert(!select(10,initial))
  assert(select(10))
  assert.equal(read(100),0)
  assert.equal(read(200,'userB'),0)
  const seal=read(200)
  assert(seal>=500 && seal<=600)
  assert(select(0))
  const {exp,divine,reserve}=manifestations(get().quyHu)
  assert.equal(exp[0],amount)
  assert.equal(divine.exp[0],seal)
  assert.deepEqual(divine.powers,Array(5).fill(0))
  assert.equal(reserve,0)
})
