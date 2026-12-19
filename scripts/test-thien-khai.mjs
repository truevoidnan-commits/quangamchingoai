import assert from 'node:assert/strict'
import {test,beforeEach} from 'node:test'
import {stageTwo,stageThree} from './quy-hu-fixtures.mjs'
import {openHeavens,foundWorld,allowed,credit,heavens,phaseOf,worldLevels,worldLaws,fieldLevels,costs,powers} from '../src/lib/quyHu.js'
import * as game from '../src/lib/cultivation.js'

beforeEach(()=>{
  const memory=new Map()
  globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)}
  game.setActiveProfile('real')
})
const ready=()=>stageTwo(new URLSearchParams('vh=ready')).state
const start=()=>stageThree(new URLSearchParams('tk=start')).state.quyHu
const found=(q,id,support=worldLaws[id]?.slice(1))=>foundWorld(q,{id,support})

test('only complete stage II with its own 300k reserve may open once',()=>{
  const q=ready().quyHu
  q.manifestation.breakthrough--
  assert(!openHeavens(q))
  q.manifestation.breakthrough++
  q.bodies.origin.orthodox.forms[2]--
  assert(!openHeavens(q))
  q.bodies.origin.orthodox.forms[2]++
  const old=structuredClone(q)
  assert(openHeavens(q))
  const once=structuredClone(q)
  assert(!openHeavens(q))
  assert.deepEqual(q,once)
  const {worlds,divine,reserve}=heavens(q)
  assert.equal(reserve,0)
  assert.equal(worlds.length,9)
  assert(worlds.every(w=>!w.exp&&!w.support))
  assert.deepEqual(divine.fields,Array(5).fill(0))
  assert.deepEqual(divine.sources,old.bodies.origin.divine.sources)
  assert.deepEqual(q.bodies.origin.orthodox.forms,old.bodies.origin.orthodox.forms)
  assert.equal(credit(q,700),0)
})

test('validate both supports, reject duplicates, copied and locked once',()=>{
  const q=start()
  for(const s of [null,[],[2],[2,3,4],[7,0],[1,1],[-1,2],[2,10],[2,'3'],[0,1.5]]) assert(!found(q,4,s))
  for(const id of [-1,9,2.5,'4'])assert(!found(q,id,[2,5]))
  q.target=4
  assert.equal(credit(q,650),0)
  const forms=q.bodies.origin.orthodox.forms
  forms[5]--
  assert(!found(q,4,[2,5]))
  forms[5]++
  const choice=[2,5]
  assert(found(q,4,choice))
  choice[0]=1
  assert(!found(q,4,[6,3]))
  assert.deepEqual(heavens(q).worlds[4].support,[2,5])
  assert(found(q,8,[2,5]))
  assert.equal(credit(q,620),620)
  assert.equal(heavens(q).worlds[4].exp,0)
})

test('nine independent worlds, 45 boundaries, seed links, reserve, no stage IV',()=>{
  const q=start()
  let sum=0
  assert.deepEqual(worldLevels,[50000,125000,225000,350000,500000])
  for(const id of [8,0,6,4,7,5,3,2,1]){
    assert(!allowed(q,15))
    assert(found(q,id))
    const w=heavens(q).worlds[id]
    for(const [i,cost] of [50000,75000,100000,125000,150000].entries()){
      sum+=credit(q,cost-1)
      assert.equal(phaseOf(w.exp,worldLevels),i)
      sum+=credit(q,i===4?700:1)
      assert.equal(phaseOf(w.exp,worldLevels),i+1)
    }
    assert.equal(credit(q,600),0)
    assert.equal(heavens(q).seed,Math.floor(sum/1500000))
    assert(heavens(q).links[id])
  }
  assert.equal(sum,4500000)
  q.target=15
  assert.equal(credit(q,399999),399999)
  assert(!heavens(q).ready)
  assert.equal(credit(q,700),1)
  assert(heavens(q).ready)
  assert.equal(credit(q,666),0)
  assert(!openHeavens(q))
  assert.equal(q.stage,3)
})

test('catch up individual seals then powers, no automatic carry or sixth field',()=>{
  const q=start()
  let total=0
  assert.deepEqual(fieldLevels,[100000,250000,450000])
  for(let i=0;i<5;i++){
    assert(!allowed(q,21+i))
    assert(!allowed(q,16+i))
    q.target=10+i
    assert.equal(credit(q,500000),costs[i])
    assert.equal(credit(q,650),0)
    q.target=16+i
    assert.equal(credit(q,349999),349999)
    assert(!allowed(q,21+i))
    assert.equal(credit(q,690),1)
    assert.equal(heavens(q).divine.fields[i],0)
    q.target=21+i
    for(const [j,cost] of [100000,150000,200000].entries()){
      total+=credit(q,cost)
      assert.equal(heavens(q).divine.fields[i],fieldLevels[j])
    }
    assert.equal(credit(q,600),0)
  }
  assert.equal(total,2250000)
  assert(!allowed(q,26))
  assert.equal(heavens(q).complete,0)
  assert.equal(heavens(q).reserve,0)
})

test('all thirteen inherited paths limited to five active fields',()=>{
  Object.keys(powers).forEach((name,i)=>{
    const q=stageThree(new URLSearchParams('tk=field&power='+i+'&phase=2')).state.quyHu
    assert.equal(heavens(q).divine.sources[0].power,name)
    assert.equal(heavens(q).divine.fields.length,5)
    assert(allowed(q,21))
  })
})

test('save reload, profile, account and retry · exclusive reading at stage III',()=>{
  localStorage.setItem(game.getCultivationKey(),JSON.stringify({...ready(),pityReadingCycles:0}))
  const get=game.getCultivationState
  const mutate=(t,s=get())=>game.mutateQuyHu(s,'real',t,'A')
  const read=(tick,user='A')=>game.addReadingProgress('book','chapter',2000,tick,user).gainedExp
  const before=get()
  assert(mutate('create',before))
  assert(!mutate('create',before))
  assert.equal(read(1),0)
  const snap=get()
  const lock={type:'found',id:4,support:[2,5]}
  assert(mutate(lock,snap))
  assert(!mutate(lock,snap))
  assert(!mutate({...lock,support:[6,3]}))
  const first=read(2)
  assert(first>=600&&first<=700)
  assert(mutate(10))
  assert.equal(read(2),0)
  assert.equal(read(3,'B'),0)
  const second=read(3)
  assert(second>=600&&second<=700)
  const saved=get()
  const {worlds,divine}=heavens(saved.quyHu)
  assert.equal(worlds[4].exp,first)
  assert.deepEqual(worlds[4].support,[2,5])
  assert.equal(divine.exp[0],second)
  assert.deepEqual(divine.fields,Array(5).fill(0))
  game.setActiveProfile('sandbox')
  assert(!mutate(4,saved))
  game.setActiveProfile('real')
  assert.deepEqual(get(),saved)
  assert.deepEqual(get(),saved)
})

test('failed write never unlocks or consumes the previous reserve',()=>{
  localStorage.setItem(game.getCultivationKey(),JSON.stringify({...ready(),pityReadingCycles:0}))
  const state=game.getCultivationState()
  localStorage.setItem=()=>{throw Error('quota')}
  assert(!game.mutateQuyHu(state,'real','create','A'))
  assert.deepEqual(game.getCultivationState(),state)
})
