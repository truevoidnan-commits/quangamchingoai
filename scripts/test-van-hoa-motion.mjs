import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const browser=await chromium.launch()
try {
  const p=await browser.newPage({viewport:{width:1649,height:927}})
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  await p.addInitScript(()=>{
    performance.setResourceTimingBufferSize(5000)
    const handlers=new Set()
    const timers=new Set()
    const add=document.addEventListener.bind(document)
    const remove=document.removeEventListener.bind(document)
    document.addEventListener=(type,fn,...args)=>{
      if(type==='visibilitychange') handlers.add(fn)
      return add(type,fn,...args)
    }
    document.removeEventListener=(type,fn,...args)=>{
      if(type==='visibilitychange') handlers.delete(fn)
      return remove(type,fn,...args)
    }
    const schedule=window.setTimeout.bind(window)
    const clear=window.clearTimeout.bind(window)
    window.setTimeout=(fn,ms,...args)=>{
      if(typeof fn!=='function') return schedule(fn,ms,...args)
      const id=schedule(()=>{timers.delete(id);fn(...args)},ms)
      timers.add(id)
      return id
    }
    window.clearTimeout=id=>{timers.delete(id);clear(id)}
    window.counts=()=>[handlers.size,timers.size]
  })
  const go=id=>p.goto('http://127.0.0.1:41903/quy-hu.html?vh='+id)
  const click=sel=>p.locator(sel).first().click({timeout:4000})
  const settled=()=>p.waitForSelector('.vh-inside[data-motion="settled"]',{timeout:6000})
  const back=()=>click('.pv-nav button')
  const counts=()=>p.evaluate(()=>window.counts())
  const goal=()=>p.locator('.goal b').textContent()
  await go('form&domain=5&phase=3')
  await settled()
  assert.equal(await p.locator('.vh-orbit').isVisible(),false)
  await p.evaluate(()=>{
    const frames=[]
    const start=performance.now()
    function sample(now){
      frames.push(now)
      if(now-start<2900)requestAnimationFrame(sample)
      else window.framesDone=frames.slice(1).map((t,i)=>t-frames[i])
    }
    requestAnimationFrame(sample)
  })
  await click('.vh-replay')
  await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.vh-orbit')).opacity)>.33)
  await settled()
  assert.equal(await p.locator('.vh-orbit').isVisible(),false)
  await p.waitForFunction(()=>window.framesDone)
  const times=await p.evaluate(()=>window.framesDone)
  times.sort((a,b)=>a-b)
  console.log('Chromium rAF intervals ms',times.length,times[Math.floor(times.length/2)],times[Math.floor(times.length*.95)],times.at(-1))
  await click('.vh-replay')
  await click('.vh-replay')
  await settled()
  await back()
  await p.waitForTimeout(350)
  const before=await counts()
  const target=await goal()
  for(let i=0;i<22;i++){
    await click('.path-tabs button:'+(i%2?'last':'first')+'-child')
    await click('[data-entry="'+(i%2?10+i%5:5)+'"]')
    await p.waitForSelector('.vh-inside')
    await back()
    assert.equal(await goal(),target)
  }
  await p.waitForTimeout(500)
  const after=await counts()
  console.log('listeners and timers',before,after)
  assert.equal(after[0],before[0])
  assert(after[1]<=before[1])
  assert.equal(await p.evaluate(async()=>{ const url=performance.getEntriesByType('resource').find(r=>r.name.includes('/deps/gsap.js')).name
    const {gsap}=await import(url)
    return gsap.globalTimeline.getChildren().filter(t=>t.targets?.().some(x=>x instanceof Element&&!x.isConnected)).length
  }),0)
  await click('.path-tabs button:first-child')
  await p.emulateMedia({reducedMotion:'reduce'})
  await click('[data-entry="5"]')
  await settled()
  assert.equal(await p.locator('.vh-orbit').isVisible(),false)
  await back()
  assert.equal(await goal(),target)
  assert.deepEqual(errors,[])
  console.log('PASS')
} finally {
  await browser.close()
}
