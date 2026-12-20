import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {registry} from '../src/lib/divineRegistry.js'
import * as Q from '../src/lib/quyHu.js'
const base='http://127.0.0.1:41903',url=base+'/quy-hu-play.html'
const browser=await chromium.launch()
const dir=process.env.QH_EVIDENCE
const errors=[],requests=new Set(),trace=[]
const key='qh.play.local.v1'
async function journey(late){
 const p=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'})
 p.setDefaultTimeout(22000)
 await p.route('**/*',route=>{
  const u=new URL(route.request().url())
  if(u.protocol.startsWith('http')&&u.origin!==base){errors.push(u.origin);return route.abort()}
  requests.add(u.pathname)
  return route.continue()
 })
 p.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text().slice(0,300))})
 p.on('pageerror',e=>errors.push(e.message))
 p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
 await p.addInitScript(key=>{
  window.audit=[]
  for(const name of ['getItem','setItem','removeItem','clear','key']){
   const fn=Storage.prototype[name]
   Storage.prototype[name]=function(k,...args){
    if(k!==key){window.audit.push([name,k]);throw Error('Foreign storage')}
    return fn.call(this,k,...args)
   }
  }
  indexedDB.open=()=>{window.audit.push('IDB');throw Error('IDB')}
 },key)
 const shot=async name=>{if(dir&&!late)await p.screenshot({path:dir+'/'+name+'.jpg',quality:88})}
 const by=text=>p.getByRole('button',{name:text,exact:true}).first()
 const click=name=>by(name).click()
 const state=()=>p.evaluate(async key=>(await import('/scripts/quy-hu-play.mjs')).unpack(JSON.parse(localStorage.getItem(key)).now),key)
 const open=async()=>{await p.locator('.dock').waitFor();if(!await p.locator('.dock.open').count())await p.keyboard.press('F2');await p.locator('.dock.open').waitFor()}
 const select=async t=>{
  await open()
  const list=p.locator('[aria-label="Mục tiêu thử"]')
  if(await list.inputValue()!==String(t))await list.selectOption(String(t))
  assert.equal((await state()).quyHu.target,t)
 }
 const grant=async (t,btn='Xong mục tiêu')=>{
  await select(t)
  const a=await state()
  await click(btn)
  const b=await state()
  assert(b.spent>a.spent,'no gain '+t)
  const expected=a.quyHu
  let xp=0
  for(const n of b.events.at(-1))xp+=Q.credit(expected,n)
  assert.equal(b.spent-a.spent,xp)
  assert.deepEqual(b.quyHu,expected)
  trace.push([late,b.quyHu.stage,t,b.issued-a.issued,xp,b.spent])
 }
 const film=async (name,full=false)=>{
  const video=p.locator('.tk-genesis video')
  await video.waitFor()
  await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.05)
  await shot(name)
  if(!full)await p.locator('.tk-genesis button').click()
  await video.waitFor({state:'detached',timeout:90000})
 }
 try{
 await p.goto(url)
 await p.locator('.origins button').first().waitFor()
 assert.equal(await p.locator('.origins button').count(),42)
 const checked=await p.evaluate(async()=>{
  const {start,presets}=await import('/scripts/quy-hu-play.mjs')
  const {enter}=await import('/src/lib/quyHu.js')
  const ids=Array.from(document.querySelectorAll('[data-source]'),el=>el.dataset.source)
  await Promise.all([...document.images].map(i=>i.decode()))
  return [...presets.map(x=>x[1].split(' ')),...ids.map((_,i)=>ids.concat(ids).slice(i,i+5))].every(group=>{
   const s=start(group)
   s.quyHuEntry=300000
   return s.daoAnhs.length===13&&s.absorbedLamps.length===5&&Object.keys(s.palaceAnchors).length===8&&enter(s)&&s.quyHu.bodies.origin.divine.sources.every((x,j)=>x.power===group[j])
  })
 })
 assert(checked&&registry.length===42)
 if(late)await click('Tự tại')
 await p.locator('.tray .gold').click()
 await p.locator('.lt-play').waitFor()
 await shot('linhtang')
 await click('Sát mốc')
 assert.equal((await state()).quyHuEntry,299999)
 assert.equal(await p.locator('.threshold button').count(),0)
 await click('Đủ EXP đột phá')
 await p.locator('.threshold button').evaluate(b=>{b.click();b.click()})
 await film('intro',!late)
 let s=await state()
 assert.deepEqual(s.quyHu.bodies.origin.divine.sources.map(x=>x.power),s.ids)
 assert.equal(s.spent,300000)
 await open()
 if(!late){
  await p.locator('.dock summary').nth(1).click()
  await click('Phá Giới Nhập Hư')
  await film('replay')
  assert.deepEqual(await state(),s)
  await open()
 }
 await grant(0,'Đủ mốc kế')
 await grant(1,'Đủ mốc kế')
 await grant(0,'Đủ mốc kế')
 await grant(1,'Đủ mốc kế')
 assert.equal(Q.summarize((await state()).quyHu).echoes[3],0)
 if(!late){
  await grant(10,'Đủ mốc kế')
  await grant(11)
  await grant(12,'Sát mốc')
  await click('Dị Tiên Lưu')
  await p.locator('.divine-court button').first().click()
  await p.locator('.dj-scene[data-ready]').waitFor()
  await shot('divine')
  await p.locator('.dock summary').nth(2).click()
  await p.locator('[placeholder="Tên mốc"]').fill('Thử')
  await click('Lưu mốc')
  const saved=await state()
  await grant(12)
  await click('Khôi phục')
  assert.deepEqual(await state(),saved)
  assert.deepEqual(await p.evaluate(()=>window.audit),[])
  await p.reload()
  await open()
  assert.deepEqual(await state(),saved)
 }
 const divine=async offset=>{
  for(let i=0;i<5;i++){
   const t=offset+i
   while(Q.allowed((await state()).quyHu,t))await grant(t)
  }
 }
 for(let stage=1;stage<=3;stage++){
  console.log('path',late,'stage',stage)
  if(stage===3){
   for(let i=0;i<9;i++){
    await p.locator('.tk-atlas button').nth(i).click()
    await p.locator('.tk-begin').click()
    await p.locator('.tk-lock').click()
    await grant(i)
    await p.locator('.pv-nav button').first().click()
   }
  }else for(let i=0;i<10;i++)await grant(i)
  if(stage===1)assert.deepEqual(Q.summarize((await state()).quyHu).echoes,[2,2,2,2,2])
  if(!late)await divine([10,16,21][stage-1])
  await grant(15)
  await shot('stage'+stage)
  await p.locator('.book .vh-action').last().click()
  if(stage===1){await p.locator('.vh-birth button').click();await p.locator('.vh-birth[data-motion=settled]').waitFor({state:'attached'})}
  if(stage===2)await film('creation')
  assert.equal((await state()).quyHu.stage,stage+1)
 }
 for(let i=26;i<=28;i++)await grant(i)
 await film('unity')
 for(let i=29;i<=32;i++)await grant(i)
 await film('complete')
 s=await state()
 assert.equal(s.spent,late?17200000:22450000)
 assert(Q.unity(s.quyHu).complete)
 if(late)for(const t of [10,16,21])await divine(t)
 await divine(33)
 s=await state()
 assert(Q.unity(s.quyHu).eligible.dualFoundation)
 assert.equal(s.spent,25200000)
 assert.equal(s.issued,25200000)
 if(!late){
  for(const title of ['Vạn Hóa Hư Thực','Khai Thiên','Cửu Giới Quy Nguyên','Vạn Pháp Quy Nhất']){
   await open()
   await p.locator('.dock summary').nth(1).click()
   await p.locator('.dock').getByRole('button',{name:title,exact:true}).click()
   if(title==='Vạn Hóa Hư Thực'){
    await p.locator('.vh-birth button').click()
    await p.locator('.vh-birth[data-motion=settled]').waitFor({state:'attached'})
   }else await film('review-'+title.split(' ')[0])
   assert.deepEqual(await state(),s)
  }
  await open()
 }
 await click('Dị Tiên Lưu')
 await p.keyboard.press('F2')
 await p.waitForTimeout(2900)
 await shot('final')
 await p.setViewportSize({width:390,height:844})
 await p.waitForTimeout(600)
 await shot('mobile-final')
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 assert.deepEqual(await p.evaluate(()=>window.audit),[])
 console.log('COMPLETE',late,s.spent,s.issued)
 }catch(e){console.log('body',(await p.innerText('body')).slice(-980));await shot('failure');throw e}
 finally{await p.close()}
}
try{
 for(const late of [false,true])await journey(late)
 assert(![...requests].some(x=>/autoSync|syncEngine|supabase|ReaderPage/i.test(x)))
 assert.deepEqual(errors,[])
}finally{
 console.log('errors',errors.slice(0,6))
 if(dir)fs.writeFileSync(dir+'/ui.json',JSON.stringify({errors,requests:[...requests],trace},null,2))
 await browser.close()
}
