import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { fixture } from './quy-hu-fixtures.mjs'
import * as Q from '../src/lib/quyHu.js'
import fs from 'node:fs'

const key='tcl_cultivation_state_v3'
const browser=await chromium.launch()
const directory=process.env.QH_EVIDENCE
const built=process.argv.includes('--dist')
const server=built?await preview({preview:{host:'127.0.0.1',port:41904,strictPort:true}}):null
const base='http://127.0.0.1:'+(built?41904:41903)
const mode=built?'prod':'dev'
const stats={errors:[],warnings:[],ticks:[],network:{},sizes:[],cycles:[]}
const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block'})
await ctx.route('**/*',r=>{
 const url=new URL(r.request().url())
 if(url.origin===base)return url.pathname==='/seed'?r.fulfill({contentType:'text/html',body:'<title>Test</title>'}):r.continue()
 if(url.hostname==='fonts.googleapis.com')return r.fulfill({contentType:'text/css',body:''})
 return r.abort()
})
await ctx.routeWebSocket('**/*',ws=>ws.close())
const p=await ctx.newPage()
p.setDefaultTimeout(25000)
p.on('pageerror',e=>stats.errors.push(e.message))
p.on('response',r=>{if(r.status()>=400)stats.errors.push(r.status()+' '+r.url())})
p.on('console',m=>{if(m.type()==='error')stats.errors.push(m.text());if(m.type()==='warning')stats.warnings.push(m.text().slice(0,70))})
await ctx.addInitScript(()=>performance.setResourceTimingBufferSize(10000))
const read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
const save=s=>p.evaluate(([key,s])=>localStorage.setItem(key,JSON.stringify(s)),[key,s])
const shot=async n=>{if(directory)await p.screenshot({path:directory+'/'+mode+'-'+n+'.jpg',quality:88})}
const click=async sel=>p.locator(sel).first().click()
async function measure(label){
 await p.waitForTimeout(500)
 stats.network[label]=await p.evaluate(()=>{
  const entries=performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation'))
  const items=entries.filter(r=>['img','video','css'].includes(r.initiatorType))
  return {count:entries.length,bytes:entries.reduce((n,r)=>n+r.transferSize,0),media:items.map(x=>new URL(x.name).pathname)}
 })
}
async function workspace(){
 await p.goto(base+'/#/cultivation')
 await p.locator('.qh.scroll,.threshold').first().waitFor()
}
async function tick(stage,dual=false){
 const s=await read()
 if(stage===2)await ctx.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}))
 await p.evaluate(()=>localStorage.cultivation_pending_seconds='59')
 const other=dual?await ctx.newPage():null
 const url=base+'/index.html#/novel/review/read/ch1'
 await Promise.all([p.goto(url),other?.goto(url)])
 await p.waitForFunction(([k,t])=>JSON.parse(localStorage[k]).quyHuReadingCycle?.number>t,[key,s.quyHuReadingCycle?.number||0])
 if(stage===2){
  assert.equal(await p.evaluate(()=>navigator.locks),undefined)
  assert.equal(await other.evaluate(()=>navigator.locks),undefined)
  // The fallback must serialize seconds, not just the reward at 59.
  const sample=await p.evaluate(async()=>{
   const read=()=>Number(localStorage.cultivation_pending_seconds)
   const initial=read(),start=performance.now()
   await new Promise(resolve=>setTimeout(resolve,3400))
   return {seconds:read()-initial,elapsed:performance.now()-start}
  })
  assert(sample.seconds>=1 && sample.seconds<=Math.ceil(sample.elapsed/1000),JSON.stringify(sample))
 }else await p.waitForTimeout(1600)
 const next=await read()
 assert.equal(next.quyHuReadingCycle.number,(s.quyHuReadingCycle?.number??0)+1)
 if(other)await other.close()
 assert.equal(next._seq,(s._seq||0)+1,'one reading reward')
 if(stage===0){assert.equal(next.quyHuEntry,300000);await measure('reader')}
 else{
  const q=next.quyHu,t=q.target
  const value=x=>[null,x.bodies.origin.orthodox.exp[t],x.bodies.origin.orthodox.forms?.[t],x.bodies.origin.orthodox.worlds?.[t]?.exp,x.bodies.origin.orthodox.regions?.[t-26]][stage]
  const delta=value(q)-value(s.quyHu)
  assert(delta>=Q.stages[stage-1].rate[0]&&delta<=Q.stages[stage-1].rate[1])
  stats.ticks.push({stage,delta})
 }
 if(dual){
  await p.goto(base+'/index.html#/novel/review/read/ch2')
  await p.getByText('Chương thứ hai.',{exact:false}).first().waitFor()
  await p.reload()
  await p.waitForTimeout(900)
  assert.deepEqual((await read()).quyHu,next.quyHu)
 }
 await workspace()
}
async function layout(){
 const metrics=await ctx.newCDPSession(p)
 for(const [width,height,zoom=1] of [[360,800],[390,844],[412,915],[768,1024],[1024,768],[1366,768],[1536,864],[1920,1080],[1536,864,1.25],[1280,720,1.5]]){
  await p.setViewportSize({width,height})
  if(zoom!==1)await metrics.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:zoom,mobile:false})
  await p.waitForTimeout(450)
  const result=await p.evaluate(()=>{
   const root=document.querySelector('.qh.scroll')
   const nodes=[...root.querySelectorAll('.map button,.divine-court button,.qn-court button,.tk-atlas button')]
   const boxes=nodes.map(x=>x.getBoundingClientRect())
   return {overflow:Math.max(root.scrollWidth-root.clientWidth,document.documentElement.scrollWidth-innerWidth),
     clipped:boxes.some(b=>b.left< -1||b.right>innerWidth+1),count:nodes.length,
     overlap:boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+2&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+2))}
  })
  stats.sizes.push({width,height,zoom,...result})
  if(zoom!==1)await metrics.send('Emulation.clearDeviceMetricsOverride')
  if(width===390)await shot('mobile-'+stats.sizes.length)
 }
 await p.setViewportSize({width:1440,height:900})
}
try{
 await p.goto(base+'/seed')
 const s=fixture(3,['tien_thien','tha_hoa','luan_hoi','kiem_dao','van_menh'])
 s.quyHuLastTick=Date.now()+86400000; s.quyHuEntry=299999;s.pityReadingCycles=0;s._seq=1
 await save(s)
 await p.evaluate(async()=>{
  localStorage.setItem('sync_auto_enabled','false')
  const r=indexedDB.open('thien-co-lau',1)
  await new Promise((resolve,reject)=>{
   r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('novels',{keyPath:'id'}).createIndex('createdAt','createdAt');const chapters=db.createObjectStore('chapters',{keyPath:'id'});chapters.createIndex('novelId','novelId');chapters.createIndex('novelId_order',['novelId','order'])}
   r.onerror=reject;r.onsuccess=()=>{
    const db=r.result,tx=db.transaction(['novels','chapters'],'readwrite')
    tx.objectStore('novels').put({id:'review',title:'Thử Quy Hư',chapterCount:2,createdAt:1})
    for(let i=1;i<=2;i++)tx.objectStore('chapters').put({id:'ch'+i,novelId:'review',order:i,title:'Quy Hư '+i,content:i===1?'Chương thứ nhất. '.repeat(300):'Chương thứ hai.'})
    tx.oncomplete=()=>{db.close();resolve()};tx.onerror=reject
   }
  })
 })
 await p.goto(base+'/')
 await measure('home')
 await workspace()
 await p.waitForSelector('[class*=pantheonStage]')
 assert.equal(await p.locator('.threshold button').count(),0)
 await shot('linh-tang')
 await tick(0)
 await click('.threshold button')
 await p.locator('.qh.scroll').waitFor()
 const powers=Q.inherit(s).map(x=>x.power)
 assert.deepEqual((await read()).quyHu.bodies.origin.divine.sources.map(x=>x.power),powers)
 await p.reload()
 await p.waitForSelector('.map button')
 await measure('realm')
 await layout()
 await click('[data-entry="1"]')
 await click('.land .vh-action')
 assert.equal((await read()).quyHu.target,1)
 for(let stage=1;stage<=4;stage++){
  console.log(mode,'stage',stage)
  if(stage===3){
   for(let i=0;i<9;i++){
    await p.locator('.tk-atlas button').nth(i).click()
    await click('.tk-begin');await click('.tk-lock')
    await click('.pv-nav button')
   }
  }
  if(stage===4){await click('.qn-region');await click('.land .vh-action')}
  await tick(stage,stage===1||stage===2)
  const snapshot=await read(),q=snapshot.quyHu
  assert.equal(q.stage,stage)
  // Compress reading time only. Every gain uses the actual cap and unlock logic.
  const fill=t=>{q.target=t;while(Q.allowed(q,t))assert(Q.credit(q,Number.MAX_SAFE_INTEGER)>0)}
  const limits=[0,10,10,9,7]
  for(let i=0;i<limits[stage];i++)fill(stage===4?26+i:i)
  for(let i=0;i<5;i++)fill([0,10,16,21,33][stage]+i)
  if(stage<4)fill(15)
  await save(snapshot)
  await p.reload()
  await p.waitForSelector('.qh.scroll')
  await shot('stage'+stage)
  if(stage<4){
   await p.locator('.book .vh-action').last().click()
   await p.waitForFunction(([k,level])=>JSON.parse(localStorage[k]).quyHu.stage===level,[key,stage+1])
   await p.waitForTimeout(1300)
  }
 }
 assert(Q.unity((await read()).quyHu).eligible.dualFoundation)
 await click('.path-tabs button:last-child')
 await p.waitForSelector('.qn-court button')
 await measure('divine')
 await layout()
 await shot('dual')
 await click('.qn-court button')
 await p.locator('.dj-scene[data-ready]').waitFor({state:'attached'})
 await shot('origin')
 await click('.qn-nav button')
 if(process.env.QH_STRESS){
  const client=await ctx.newCDPSession(p)
  await client.send('Performance.enable')
  await p.emulateMedia({reducedMotion:'no-preference'})
  for(let i=0;i<=100;i++){
   if(i%20===0){
    console.log('cycles',i)
    await p.waitForTimeout(400)
    await client.send('HeapProfiler.collectGarbage')
    const {metrics}=await client.send('Performance.getMetrics')
    stats.cycles.push({i,...Object.fromEntries(metrics.filter(m=>['Nodes','JSEventListeners','JSHeapUsedSize','Documents'].includes(m.name)).map(m=>[m.name,m.value])),canvas:await p.locator('canvas').count(),animations:await p.evaluate(()=>document.getAnimations().length)})
   }
   if(i===100)break
   await p.locator('.qn-court button').nth(i%5).evaluate(el=>el.click())
   try{
    await p.locator('.dj-scene[data-ready]').waitFor({state:'attached'})
   }catch(error){
    console.log('cycle',i,await p.locator('.dj-scene').evaluateAll(nodes=>nodes.map(n=>[n.clientWidth,n.innerHTML.slice(0,500)])))
    throw error
   }
   await p.locator('.qn-nav button').first().evaluate(el=>el.click())
   await p.locator('.qn-court button').first().waitFor({state:'attached'})
  }
  for(let i=0;i<3;i++){await p.goto(base+'/');await workspace()}
  await client.send('Emulation.setCPUThrottlingRate',{rate:4})
  await client.send('Network.enable')
  await client.send('Network.setCacheDisabled',{cacheDisabled:true})
  await client.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:500000,uploadThroughput:125000})
  const start=Date.now()
  await p.reload({timeout:90000})
  await p.waitForSelector('.qh.scroll',{timeout:90000})
  stats.slowMs=Date.now()-start
  await client.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1})
  await client.send('Emulation.setCPUThrottlingRate',{rate:1})
 }
 const bad=await read()
 delete bad.quyHu.bodies.origin.orthodox.exp
 await save(bad)
 await p.reload()
 await p.waitForSelector('.threshold[role=alert]')
 assert.deepEqual(await read(),bad)
 assert.deepEqual(stats.errors,[])
 assert(stats.sizes.every(s=>!s.clipped&&!s.overflow&&!s.overlap),JSON.stringify(stats.sizes.filter(s=>s.clipped||s.overflow||s.overlap)))
 stats.complete=true
 console.log('PASS',mode,stats.ticks)
}catch(e){console.log((await p.innerText('body')).slice(-600),stats.errors.slice(0,4));await shot('failure');throw e}
finally{
 if(directory)fs.writeFileSync(directory+'/'+mode+'.json',JSON.stringify(stats,null,2))
 await browser.close()
 await server?.close()
}