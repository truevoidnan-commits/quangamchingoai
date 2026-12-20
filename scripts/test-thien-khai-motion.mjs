import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {stageTwo,stageThree} from './quy-hu-fixtures.mjs'

const browser=await chromium.launch()
const url='http://127.0.0.1:41903/'
const key='tcl_cultivation_state_v3'
try{
  const p=await browser.newPage({viewport:{width:1649,height:927}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(12000)
  await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
  await p.addInitScript(([k,state])=>{
    performance.setResourceTimingBufferSize(5000)
    if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify(state))
    const watches=new Set()
    const add=document.addEventListener.bind(document),remove=document.removeEventListener.bind(document)
    document.addEventListener=(t,f,...args)=>{
      if(t==='visibilitychange')watches.add(f)
      return add(t,f,...args)
    }
    document.removeEventListener=(t,f,...args)=>{
      if(t==='visibilitychange')watches.delete(f)
      return remove(t,f,...args)
    }
    window.watchCount=()=>watches.size
  },[key,{...stageTwo(new URLSearchParams('vh=ready')).state,pityReadingCycles:0}])
  const click=s=>p.locator(s).first().click()
  const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).quyHu,key)
  const gate=i=>click('[data-gate="'+i+'"]')
  const back=()=>click('.tk-inside .pv-nav button')
  const settled=()=>p.waitForSelector('.tk-inside[data-motion=settled]')
  await p.goto(url+'#/cultivation')
  await p.waitForSelector('.vh-action')
  assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.includes('/thien-khai/')&&e.initiatorType==='img').length),0)
  await click('.book .vh-action')
  await p.waitForSelector('.tk-genesis')
  await click('.tk-curtain button')
  const initial=await get()
  assert.equal(initial.stage,3)
  assert.equal(initial.target,-1)
  await click('.tk-film')
  await click('.tk-curtain button')
  assert.deepEqual(await get(),initial)
  await gate(4)
  await p.locator('select').nth(0).selectOption('2')
  await p.locator('select').nth(1).selectOption('5')
  await click('.tk-begin')
  assert.deepEqual(await get(),initial)
  await click('.tk-lock')
  await p.waitForSelector('.tk-record ol')
  const saved=await get()
  assert.deepEqual(saved.bodies.origin.orthodox.worlds[4].support,[2,5])
  assert.equal(saved.target,4)
  await back()
  await gate(8)
  await back()
  await click('.tk-history button')
  await click('[data-entry="5"]')
  await click('.pv-nav button')
  await click('.tk-history button')
  await click('.path-tabs button:last-child')
  await click('[data-entry="10"]')
  assert.equal(await p.locator('.pv-more button').count(),0)
  await p.locator('.tk-history button').last().click()
  assert.deepEqual(await get(),saved)
  await p.reload()
  await p.waitForSelector('.tk-atlas')
  assert.deepEqual(await get(),saved)

  const sample=stageThree(new URLSearchParams('tk=6')).state
  await p.evaluate(([k,s])=>localStorage.setItem(k,JSON.stringify(s)),[key,{...sample,pityReadingCycles:0}])
  await p.reload()
  await p.waitForSelector('.tk-atlas')
  const before=await p.evaluate(()=>window.watchCount())
  await gate(2)
  await settled()
  const result=await p.evaluate(async()=>{
    const el=document.querySelector('.tk-inside')
    const changes=[]
    const obs=new MutationObserver(m=>changes.push(...m))
    obs.observe(el,{attributes:true,attributeFilter:['data-motion']})
    const {addReadingProgress}=await import('/src/lib/cultivation.js')
    const xp=addReadingProgress('book','chapter',2000,Date.now()).gainedExp
    await new Promise(r=>setTimeout(r,250))
    obs.disconnect()
    return [xp,changes.length,el.isConnected,el.dataset.motion]
  })
  console.log('reading',result)
  assert(result[0]>=600&&result[0]<=700)
  assert.deepEqual(result.slice(1),[0,true,'settled'])
  await back()
  const progress=await get()
  assert.equal(progress.bodies.origin.orthodox.worlds[2].exp,225000+result[0])
  for(let n=0;n<20;n++){
    await click('.path-tabs button:'+(n%2?'last':'first')+'-child')
    await gate(n%2===0?4:10+n%5)
    await back()
  }
  await click(".path-tabs button:first-child")
  assert.deepEqual(await get(),progress)
  assert.equal(await p.evaluate(()=>window.watchCount()),before)
  assert.equal(await p.evaluate(async()=>{
    const {gsap}=await import(performance.getEntriesByType('resource').find(r=>r.name.includes('/deps/gsap.js')).name)
    return gsap.globalTimeline.getChildren().filter(t=>t.targets?.().some(x=>x instanceof Element&&!x.isConnected)).length
  }),0)
  await gate(4)
  await settled()
  await p.evaluate(()=>{
    const times=[]
    const start=performance.now()
    function frame(t){
      times.push(t)
      if(t-start<3200)requestAnimationFrame(frame)
      else window.intervals=times.slice(1).map((v,i)=>v-times[i])
    }
    requestAnimationFrame(frame)
  })
  await click('.tk-inside .tk-replay')
  await p.waitForFunction(()=>window.intervals)
  const times=await p.evaluate(()=>window.intervals)
  times.sort((a,b)=>a-b)
  console.log('rAF intervals ms · count, median, p95, max',times.length,times[Math.floor(times.length/2)],times[Math.floor(times.length*.95)],times.at(-1))
  await p.emulateMedia({reducedMotion:'reduce'})
  await settled()
  assert(!await p.locator('.tk-inside .tk-replay').isVisible())
  assert.deepEqual(await get(),progress)
  for(const mode of ['seal','power']){
    const fixture=stageThree(new URLSearchParams('tk='+mode)).state
    await p.evaluate(([k,s])=>localStorage.setItem(k,JSON.stringify(s)),[key,{...fixture,pityReadingCycles:0}])
    await p.reload()
    await p.waitForSelector('.tk-atlas')
    const previous=await get()
    await click('.path-tabs button:last-child')
    await gate(10)
    await back()
    await click('.path-tabs button:first-child')
    assert.deepEqual(await get(),previous)
    const gained=await p.evaluate(async()=>{
      const {addReadingProgress}=await import('/src/lib/cultivation.js')
      return addReadingProgress('book','chapter',2000,Date.now()).gainedExp
    })
    const after=await get()
    const keyName=mode==='seal'?'exp':'powers'
    assert.equal(after.bodies.origin.divine[keyName][0]-previous.bodies.origin.divine[keyName][0],400)
    assert.deepEqual(after.bodies.origin.orthodox,previous.bodies.origin.orthodox)
    console.log('Catch up',mode,gained)
  }
  assert.deepEqual(errors,[])
  console.log('PASS · isolated app, confirmation, history, reload, lifecycle, reduced motion')
}finally{await browser.close()}
