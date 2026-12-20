import assert from 'node:assert/strict'
import { test, beforeEach, afterEach } from 'node:test'
import { fixture, stageTwo, stageThree, stageFour } from './quy-hu-fixtures.mjs'
import { addReadingProgress, getCultivationState, getCultivationKey, setActiveProfile } from '../src/lib/cultivation.js'
import { storeCultivationPull } from '../src/lib/sync/syncEngine.js'
import { finishReadingCycle } from '../src/lib/readingCycle.js'
import { limits } from '../src/lib/quyHu.js'

const start = 1700000000000
const timer = 'cultivation_pending_seconds'
const key = getCultivationKey('state', 'real')
const original = { now: Date.now, random: Math.random, storage: globalThis.localStorage }
let time
function device(state, seconds = 59) {
  const memory = new Map()
  globalThis.localStorage = {
    getItem: k => memory.get(k) ?? null,
    setItem: (k,v) => memory.set(k,String(v)),
    removeItem: k => memory.delete(k)
  }
  storeCultivationPull(structuredClone(state),seconds)
}
beforeEach(() => {
  time = start
  Date.now = () => time
  Math.random = () => 0
  device(fixture(6))
})
afterEach(() => {
  Date.now = original.now
  Math.random = original.random
  globalThis.localStorage = original.storage
})
const grant = (cycle, user = 'A') => addReadingProgress('novel','c1',2000,cycle,user)
const finish = (user = 'A') => finishReadingCycle('real',user,cycle => grant(cycle,user))
const exp = () => getCultivationState().quyHu.bodies.origin.orthodox.exp[0]
const ready = () => localStorage.setItem(timer,'59')

for (const offset of [0,30,-30,1440,-1440]) {
  test('400 EXP per cycle across devices, clock offset in minutes ' + offset, () => {
    for (const legacy of [false,true]) {
      device(fixture(6))
      time = start + offset*60000
      const read = () => legacy ? grant(Date.now()) : finish()
      assert.equal(read().gainedExp,400)
      device(getCultivationState(),0)
      for(let minute=1; minute<=31; minute++) {
        time = start + minute*60000
        ready()
        assert.equal(read().gainedExp,400)
        assert.equal(exp(),400*(minute+1))
        if (minute === 30) assert.equal(exp(),12400)
      }
      assert.equal(exp(),12800)
      assert.equal(getCultivationState().quyHuReadingCycle.number,32)
    }
  })
}

test('old future snapshot and same-session backward, forward and frozen clock', () => {
  device({...fixture(6),quyHuLastTick:start+86400000})
  for(const delta of [0,-86400000,86400000,0,0]) {
    time = start+delta
    ready()
    assert.equal(finish().gainedExp,400)
    assert.equal(finish(),null)
  }
  assert.equal(exp(),2000)
})

test('two tabs at 59 and replay after reload or later cycles', () => {
  const first = finish().state.quyHuReadingCycle
  assert.equal(finish(),null)
  device(getCultivationState(),0)
  assert.equal(grant(first).cycleStatus,'duplicate')
  ready()
  assert.equal(finish().gainedExp,400)
  assert.equal(grant(first).cycleStatus,'duplicate')
  assert.equal(grant({id:'skipped',number:4}).cycleStatus,'rejected')
  assert.equal(exp(),800)
})

test('state write fails at 59, reload before retry retains the entire cycle', () => {
  const save = localStorage.setItem
  localStorage.setItem = (k,v) => { if(k === key) throw Error('quota'); save(k,v) }
  for(let i=0;i<3;i++)assert.equal(finish(),null)
  assert.equal(localStorage.getItem(timer),'59')
  assert.equal(exp(),0)
  localStorage.setItem = save
  assert.equal(finish().gainedExp,400)
  assert.equal(finish(),null)
  assert.equal(exp(),400)
})

test('reload between state write and timer reset only acknowledges committed reward', () => {
  assert.throws(() => finishReadingCycle('real','A',cycle => {
    assert.equal(grant(cycle).gainedExp,400)
    throw Error('interrupted')
  }),/interrupted/)
  assert.equal(localStorage.getItem(timer),'59')
  assert.equal(finish().cycleStatus,'duplicate')
  assert.equal(localStorage.getItem(timer),'0')
  assert.equal(exp(),400)
})

test('cloud arrives mid-cycle and preserves locally advanced seconds', () => {
  const incoming = finish().state
  device(fixture(6),38)
  storeCultivationPull(incoming,undefined)
  assert.equal(localStorage.getItem(timer),'38')
  assert.equal(finish(),null)
  ready()
  assert.equal(finish().state.quyHuReadingCycle.number,2)
  assert.equal(exp(),800)
})

test('logout, changed account and profile do not consume the pending reward', () => {
  device({...fixture(6),quyHuOwner:'A'})
  assert.equal(finish(null),null)
  assert.equal(finish('B'),null)
  setActiveProfile('sandbox')
  assert.equal(finish(),null)
  setActiveProfile('real')
  assert.equal(localStorage.getItem(timer),'59')
  assert.equal(finish().gainedExp,400)
})

test('Linh Tang reserve is capped and a failed write does not consume a cycle', () => {
  device({...fixture(3),quyHuEntry:299999,pityReadingCycles:0,quyHuLastTick:start+86400000})
  const save = localStorage.setItem
  localStorage.setItem = (k,v) => { if(k === key) throw Error('quota'); save(k,v) }
  assert.equal(finish(),null)
  localStorage.setItem = save
  assert.equal(finish().gainedExp,1)
  ready()
  assert.equal(finish().cycleStatus,'capped')
  assert.equal(getCultivationState().quyHuEntry,300000)
})

test('four stages accept a fresh cycle independent of prior device time', () => {
  const states = [fixture(6),stageTwo(new URLSearchParams('vh=start')).state,
    stageThree(new URLSearchParams('tk=field')).state,
    stageFour(new URLSearchParams('qn=region')).state]
  for(const [i,s] of states.entries()) {
    s.quyHu.target = [0,0,21,26][i]
    device({...s,quyHuLastTick:start+86400000})
    const reward = finish()
    assert.equal(reward.gainedExp,400+100*i)
    assert.equal(grant(reward.state.quyHuReadingCycle).cycleStatus,'duplicate')
  }
})

test('completed target consumes a cycle, technical rejection does not', () => {
  const state = fixture(6)
  state.quyHu.bodies.origin.orthodox.exp[0] = limits[0]*2500
  device(state)
  assert.equal(finish().cycleStatus,'capped')
  assert.equal(localStorage.getItem(timer),'0')
  delete state.quyHu.bodies.origin.orthodox.exp
  device(state)
  assert.equal(finish(),null)
  assert.equal(localStorage.getItem(timer),'59')
})
