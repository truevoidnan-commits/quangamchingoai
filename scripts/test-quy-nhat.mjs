import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stageThree,stageFour} from './quy-hu-fixtures.mjs'
import {allowed,credit,unite,unity,foundWorld,takeUnityFilm,costs,powers} from '../src/lib/quyHu.js'
import * as game from '../src/lib/cultivation.js'
const ready=()=>stageThree(new URLSearchParams('tk=ready')).state
const start=()=>stageFour(new URLSearchParams('qn=start')).state.quyHu
test('requires all nine founded worlds and full reserve, never refounds',()=>{
  const q=ready().quyHu
  q.creation.breakthrough--
  assert(!unite(q))
  q.creation.breakthrough++
  const w=q.bodies.origin.orthodox.worlds
  w[8].exp--
  assert(!unite(q))
  w[8].exp++
  const saved=structuredClone(w)
  assert(unite(q))
  assert(!unite(q))
  assert(!foundWorld(q,{id:0,support:[3,4]}))
  assert.deepEqual(w,saved)
  assert.equal(credit(q,800),0)
})
for(const order of ['012','021','120','102','201','210'])test('independent regions '+order,()=>{
  const q=start()
  let sum=0
  for(const i of order){
    assert(!allowed(q,29))
    q.target=26+Number(i)
    sum+=credit(q,749900)
    assert.equal(credit(q,900),100)
    sum+=100
    assert.equal(credit(q,700),0)
    assert.equal(unity(q).regions.reduce((a,b)=>a+b),sum)
  }
  for(const [i,c] of [500000,750000,1000000,1000000].entries()){
    assert(!allowed(q,30+i))
    q.target=29+i
    assert.equal(credit(q,c+20),c)
    assert.equal(credit(q,500),0)
    sum+=c
  }
  assert.equal(sum,5500000)
  assert.deepEqual(unity(q).eligible,{immortal:true,god:false,dualFoundation:false})
  for(const t of [0,8,9,15,38,1.5,-1]) assert(!allowed(q,t))
  let total=0
  for(let i=0;i<5;i++){
    for(const [t,n] of [[10,costs[i]],[16,350000],[21,450000]]){
      assert(!allowed(q,33+i))
      q.target=t+i
      assert.equal(credit(q,n),n)
    }
    q.target=i+33
    for(const cap of [150000,200000,200000]){
      assert.equal(credit(q,cap+500),cap)
      total+=cap
    }
    assert(!allowed(q,q.target))
  }
  assert.equal(total,2750000)
  assert.deepEqual(unity(q).eligible,{immortal:true,god:true,dualFoundation:true})
  assert.equal(q.stage,4)
})
test('13 mappings, 39 states',()=>{
  Object.keys(powers).forEach((id,i)=>{
    for(let n=0;n<3;n++){
      const q=stageFour(new URLSearchParams('qn=power&power='+i+'&phase='+n)).state.quyHu
      assert.equal(unity(q).divine.sources[0].power,id)
      assert.equal(unity(q).divine.origins[0],[75000,230000,550000][n])
    }
  })
})
test('profile, retry, save, reload and local film delivery once per milestone',()=>{
  const mem=new Map()
  globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}
  game.setActiveProfile('real')
  const save=s=>localStorage.setItem(game.getCultivationKey(),JSON.stringify({...s,pityReadingCycles:0}))
  save(ready())
  const get=game.getCultivationState
  const mutate=(t,s=get())=>game.mutateQuyHu(s,'real',t,'A')
  const read=(tick,user='A')=>game.addReadingProgress('book','chapter',2000,tick,user).gainedExp
  const snap=get()
  assert.deepEqual(snap,get())
  assert.equal(snap.quyHu.unification,undefined)
  assert(mutate('unite',snap))
  assert(!mutate('unite',snap))
  assert(mutate(27))
  const gain=read(1)
  assert(gain>=700 && gain<=800)
  assert(mutate(10))
  assert.equal(read(1),0)
  assert.equal(read(2,'B'),0)
  assert.deepEqual(unity(get().quyHu).regions,[0,gain,0])
  const s=get(),v=unity(s.quyHu)
  v.regions.splice(0,3,750000,750000,749999)
  s.quyHu.target=28
  save(s)
  assert.equal(read(2),1)
  assert.equal(read(3),0)
  const take=()=>takeUnityFilm('real','A',get().quyHu)
  assert.equal(take(),'cuu-gioi')
  assert.equal(take(),null)
  const end=get()
  unity(end.quyHu).great.splice(0,4,500000,750000,1000000,999999)
  end.quyHu.target=32
  save(end)
  assert.equal(read(4),1)
  assert.equal(take(),'van-phap')
  assert.equal(take(),null)
  const result=get()
  game.setActiveProfile('sandbox')
  assert(!mutate(10,result))
  game.setActiveProfile('real')
  assert.deepEqual(get(),result)
})
