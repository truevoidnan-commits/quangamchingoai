import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import JSZip from 'jszip'
import {parseTxtFile,analyzeChapterSequence} from '../src/lib/chapterParser.js'

const base=process.env.CHAPTER_URL || 'http://127.0.0.1:41904'
const browser=await chromium.launch({args:['--enable-precise-memory-info']})
const page=await browser.newPage()
const client=await page.context().newCDPSession(page)
await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort())
await page.goto(base)
await page.evaluate(()=>{const el=document.createElement('input');el.type='file';el.id='fixture';document.body.append(el)})
const title=i=>'Chương '+i+': Mốc '+i

function fixture(n,mode) {
  let manifest=[],spine='',ncx='',nav='',chunk=''
  const zip=new JSZip()
  zip.file('META-INF/container.xml','<container><rootfile full-path="OPS/book.opf"/></container>')
  let k=0
  function file(body) {
    const id='s'+(++k)
    zip.file('OPS/'+id+'.xhtml','<html><body>'+body+'</body></html>')
    manifest.push('<item id="'+id+'" href="'+id+'.xhtml" media-type="application/xhtml+xml"/>')
    spine+='<itemref idref="'+id+'"/>'
  }
  for(let i=1;i<=n;i++){
    const path='../OPS/s'+(k+1)+'.xhtml#c'+i
    nav+='<a href="'+path+'">'+title(i)+'</a>'
    ncx+='<navPoint><navLabel><text>'+title(i)+'</text></navLabel><content src="'+path+'"/></navPoint>'
    chunk+='<h2 id="c'+i+'">'+title(i)+'</h2><p>START-'+i+'</p>'
    if(mode==='split' && i%5===0){file(chunk);chunk=''}
    chunk+='<div>END-'+i+'</div>'
    if(mode==='single'||i%100===0){file(chunk);chunk=''}
  }
  if(chunk)file(chunk)
  zip.file('TOC/nav.xhtml','<nav epub:type="toc">'+nav+'</nav>')
  zip.file('TOC/book.ncx','<ncx><navMap>'+ncx+'</navMap></ncx>')
  zip.file('OPS/book.opf','<package><manifest>'+manifest.reverse().join('')+'<item id="nav" href="../TOC/nav.xhtml" properties="nav"/><item id="ncx" href="../TOC/book.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine>'+spine+'</spine></package>')
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})
}

try {
  for(const n of [4495,10000]){
    const input=Array.from({length:n},(_,i)=>title(i+1)+'\nSTART-'+(i+1)+'\n\nEND-'+(i+1)).join('\n')
    const initial=process.memoryUsage().heapUsed
    const start=performance.now()
    const {chapters}=parseTxtFile(input)
    const ms=performance.now()-start
    assert.equal(chapters.length,n)
    assert(analyzeChapterSequence(chapters).isPerfect)
    chapters.forEach((c,j)=>assert.deepEqual(c,{order:j,isExtra:false,title:title(j+1),content:'START-'+(j+1)+'\n\nEND-'+(j+1)}))
    console.log('Node TXT',n,Math.round(ms),process.memoryUsage().heapUsed-initial)
    for(const mode of n===4495?['single','multi','split']:['multi']){
      const buffer=await fixture(n,mode)
      await page.locator('#fixture').setInputFiles({name:'sample.epub',mimeType:'application/epub+zip',buffer})
      await client.send('HeapProfiler.collectGarbage')
      const result=await page.evaluate(async n=>{
        const mod=await import('/src/lib/chapterParser.js')
        const initial=performance.memory.usedJSHeapSize
        const start=performance.now()
        const {chapters,timing}=await mod.parseNovelFile(document.querySelector('#fixture').files[0])
        const ms=performance.now()-start
        const a=mod.analyzeChapterSequence(chapters)
        const bad=chapters.findIndex((c,j)=>c.title!=='Chương '+(j+1)+': Mốc '+(j+1) || c.order!==j || c.isExtra ||
          c.content!=='START-'+(j+1)+'\n\nEND-'+(j+1))
        return {ms,bytes:performance.memory.usedJSHeapSize-initial,timing,bad,count:chapters.length,counts:a.counts}
      },n)
      console.log('Chromium',mode,JSON.stringify(result))
      assert.equal(result.count,n)
      assert.equal(result.bad,-1)
      assert.equal(result.counts.empty+result.counts.duplicate+result.counts.missing+result.counts.backward,0)
    }
  }
}finally{await browser.close()}
