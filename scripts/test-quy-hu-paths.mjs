import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const browser=await chromium.launch()
const url='http://127.0.0.1:41903/quy-hu.html'
const errors=[]
const desktop={width:1649,height:927}, mobile={width:390,height:844}
async function page(){
  const p=await browser.newPage({viewport:desktop,reducedMotion:'reduce'})
  p.on('pageerror',e=>errors.push([p.url(),e.message]))
  p.setDefaultTimeout(16000)
  return p
}
try{
  const p=await page()
  await p.goto(url)
  await p.waitForSelector('a')
  const links=await p.locator('a').evaluateAll(as=>as.map(a=>a.href))
  let count=0,worlds=0,legacy=0,current=0
  assert(links.length>=230)
  await Promise.all([0,1,2,3].map(async worker=>{
    const tab=await page()
    for(const link of links.filter((_,i)=>i%4===worker)){
      const response=await tab.goto(link,{waitUntil:'domcontentloaded'})
      assert.equal(response.status(),200)
      await tab.waitForSelector('.qh')
      const atlasCase=/[?]tk=(start|3|6|9)$/.test(link)
      const sizes=atlasCase?[[1649,927],[1920,1080],[1366,768],[1024,844],[768,940],[390,844],[360,780]].map(([width,height])=>({width,height})):[desktop,mobile]
      for(const size of sizes){
        await tab.setViewportSize(size)
        const issue=await tab.evaluate(async()=>{
          await document.fonts.ready
          await Promise.all([...document.images].map(i=>i.decode()))
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
          if(document.querySelector('.land>header'))return 'duplicate title'
          if(document.documentElement.scrollWidth>innerWidth+1)return 'overflow'
          const atlas=document.querySelector('.tk-atlas')
          if(atlas){
            const seed=atlas.querySelector('.tk-seed img'),a=atlas.getBoundingClientRect(),s=seed.getBoundingClientRect()
            if(getComputedStyle(seed).objectFit!=='contain'||Math.abs(a.left+a.width/2-s.left-s.width/2)>1||Math.abs(a.top+a.height/2-s.top-s.height/2)>1)return 'center'
            const labels=[...atlas.querySelectorAll('span')].map(n=>n.getBoundingClientRect())
            if(labels.some((r,i)=>labels.slice(i+1).some(b=>b.left<r.right&&r.left<b.right&&r.bottom>b.top&&b.bottom>r.top)))return 'labels'
            const buttons=[...atlas.querySelectorAll('button')]
            if(buttons.length!==9 || labels.length!==10 || atlas.querySelectorAll('.tk-seed').length!==1)return 'missing subject'
            const groups=[...buttons,atlas.querySelector('.tk-seed')].map(group=>
              [...group.querySelectorAll('img,svg,span')].map(el=>el.getBoundingClientRect()))
            for(let i=0;i<groups.length;i++){
              if(groups[i].length!==2)return 'missing art or label'
              for(const box of groups[i]){
                if(box.width===0||box.height===0||box.top<a.top-1||box.bottom>a.bottom+1||box.left<a.left-1||box.right>a.right+1)return 'bounds '+i
                for(let j=i+1;j<groups.length;j++)for(const other of groups[j]){
                  if(box.left<other.right&&box.right>other.left&&box.top<other.bottom&&box.bottom>other.top)return 'overlap '+i+' '+j
                }
              }
            }
            if(atlas.querySelectorAll('svg>g>path').length!==9)return 'links'
            const holes=atlas.querySelectorAll('mask rect[data-label]')
            if(labels.some((box,i)=>{
              const r=holes[i].getBBox()
              return a.left+r.x*a.width/100>box.left || a.top+r.y*a.height/100>box.top ||
                a.left+(r.x+r.width)*a.width/100<box.right || a.top+(r.y+r.height)*a.height/100<box.bottom
            }))return 'link mask'
          }
          if(document.querySelector('.divine-court') && (atlas||document.querySelector('.map')||document.querySelectorAll('.divine-court button').length!==5))return 'paths'
          if(document.querySelector('.tk-scene:not([data-power]) :is(svg,.tk-aspect,.tk-line,.tk-sign,.tk-source,.vh-dust,img:not(.tk-ground,.tk-sky))'))return 'world overlay'
        })
        assert(!issue,link+' '+size.width+' '+issue)
      }
      if(atlasCase){
        const target=await tab.locator('.book h3').first().textContent()
        await tab.locator('.path-tabs button').last().click()
        assert.equal(await tab.locator('.book h3').first().textContent(),target)
        await tab.locator('.path-tabs button').first().click()
        assert.equal(await tab.locator('.book h3').first().textContent(),target)
      }
      count++
      if(count%40===0)console.log('Checked',count)
      if(link.includes('tk=world')){
        assert.equal(await tab.locator('.tk-scene').getAttribute('data-level'),new URL(link).searchParams.get('phase'))
        worlds++
      }
    }
    await tab.close()
  }))
  console.log('Gallery desktop + mobile',count,'world states',worlds)
  assert(worlds>=54)
  const go=async query=>{await p.goto(url+'?'+query);await p.waitForSelector('.land')}
  const click=selector=>p.locator(selector).first().click()
  const none=async selector=>assert.equal(await p.locator(selector).count(),0)
  const replay='.tk-film'
  await go('tk=birth')
  await none('video')
  assert(!await p.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('creation.mp4'))))
  await p.emulateMedia({reducedMotion:'no-preference'})
  for(const width of [1649,390]){
    await p.setViewportSize(width===390?mobile:desktop)
    await click(replay)
    await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.25)
    assert(await p.locator('video').evaluate(v=>v.playsInline&&v.muted&&v.videoWidth===1280))
    if(width===390)await click('.tk-curtain button')
    await p.waitForSelector('video',{state:'detached',timeout:25000})
    assert.equal(await p.locator('[data-gate]').count(),9)
  }
  let blocked=false
  await p.route('**/*creation.mp4*',r=>{blocked=true;return r.abort()})
  await click(replay)
  await p.waitForSelector('video',{state:'detached'})
  assert(blocked)
  await p.unroute('**/*creation.mp4*')
  await click('[data-gate="0"]')
  await p.waitForSelector('.tk-begin')
  console.log('Video end, replay, skip, reduced motion and failure PASS')
  await p.setViewportSize(desktop)
  for(const [query,n] of [['vh=form&domain=',10],['vh=power&power=',13],['tk=world&world=',9],['tk=field&power=',13]]){
    for(let i=0;i<n;i++){
      await go(query+i+'&phase='+(n===9?5:3))
      const root=p.locator('.vh-inside,.tk-inside')
      await root.locator('.pv-nav button').last().click()
      await p.waitForSelector('article[data-motion=settled]')
      if(n===9){
        await none('.tk-scene :is(svg,.tk-aspect,.tk-line,.tk-sign,.vh-dust)')
        await click('.tk-replay')
        await p.waitForSelector('article[data-motion=entering]')
        await click('.tk-replay')
        await p.waitForSelector('article[data-motion=settled]')
        await none('.tk-scene :is(svg,.tk-aspect,.tk-line,.tk-sign,.vh-dust)')
      }
      if(query.startsWith('vh'))legacy++
      else current++
    }
  }
  console.log('Animation',legacy,current)
  await go('tk=field&phase=1')
  for(const n of [1,2]){
    await click('.tk-reviews button:nth-child('+n+')')
    await p.waitForSelector('.vh-inside')
    await none('.pv-more button')
    await click('.pv-nav button')
    await p.waitForSelector('.tk-inside')
  }
  assert.deepEqual(errors,[])
  console.log('PASS')
}finally{await browser.close()}
