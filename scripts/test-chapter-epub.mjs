import {chromium} from 'playwright'
import JSZip from 'jszip'
import assert from 'node:assert/strict'

const base=process.env.CHAPTER_URL || 'http://127.0.0.1:41904'
const browser=await chromium.launch()
try {
  const page=await browser.newPage()
  await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort())
  await page.goto(base)
  const long='Chương 3: '+'Nắng '.repeat(40).trim()
  async function run({dir='OPS',opf='book.opf',file='test.epub',book='Sách',author='Tác giả',intro='Lời đầu',toc='both'}={}){
    const zip=new JSZip()
    const target='../'+dir+'/H%E1%BB%93%20s%C6%A1.xhtml#%C4%91'
    const menu=Array.from({length:1200},(_,i)=>'<p><a href="a.xhtml#'+i+'">Chương '+i+'</a></p>').join('')
    const files=[
      ['intro.xhtml','<p>'+intro+'</p>'+menu],
      ['a.xhtml','<h1>Chương 1</h1><p>Đầu <a href="#note">chú thích</a>.</p>'],
      ['b.xhtml','Cuối<div><span><b>Phiên ngoại: Mưa</b></span><br>B</div><p><strong>Chương&nbsp;2</strong><br>C</p>'],
      ['Hồ sơ.xhtml','<a id="đ"></a>'+(toc==='none'?'<h2>'+long+'</h2>':'')+'D<p>Chương 3 của công pháp này vô cùng huyền diệu.</p>'],
      ['z.xhtml','<h3>Phiên ngoại: Gió</h3>E<h2>Chương 4 - Sau</h2><p>Chương 4: Sau</p>F'],
      ['toc.xhtml','<center>Table of Contents</center><a href="intro.xhtml">Introduction</a>'+menu]
    ]
    zip.file('META-INF/container.xml','<container><rootfile full-path="'+dir+'/'+opf+'"/></container>')
    let manifest='',spine=''
    files.forEach(([href,body],i)=>{
      zip.file(dir+'/'+href,'<html><body>'+body+'</body></html>')
      manifest='<item id="f'+i+'" href="'+encodeURIComponent(href)+'" media-type="application/xhtml+xml"/>'+manifest
      spine+='<itemref idref="f'+i+'"/>'
    })
    if(['nav','both'].includes(toc)){
      zip.file('n/t.xhtml','<nav epub:type="toc"><a href="'+target+'">'+long+'</a></nav>')
      manifest+='<item id="map" properties="nav" href="../n/t.xhtml"/>'
    }
    if(['ncx','both'].includes(toc)){
      zip.file('n/t.ncx','<ncx><navMap><navPoint><navLabel><text>'+long+'</text></navLabel><content src="'+target+'"/></navPoint></navMap></ncx>')
      manifest+='<item id="ncx" media-type="application/x-dtbncx+xml" href="../n/t.ncx"/>'
    }
    zip.file(dir+'/'+opf,'<package><metadata><title>'+book+'</title><creator>'+author+'</creator></metadata><manifest>'+manifest+'</manifest><spine>'+spine+'</spine></package>')
    const data=await zip.generateAsync({type:'base64'})
    const result=await page.evaluate(async ([data,file])=>{
      const mod=await import('/src/lib/chapterParser.js')
      return mod.parseNovelFile(new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],file))
    },[data,file])
    assert.equal(result.prelude,intro)
    return result.chapters
  }
  const ch=await run()
  assert.deepEqual(ch.map(c=>c.content),['Đầu chú thích.\n\nCuối','B','C','D\n\nChương 3 của công pháp này vô cùng huyền diệu.','E','F'])
  assert.equal(ch[3].title,long)
  assert.deepEqual(ch.map(c=>c.isExtra),[false,true,false,false,true,false])
  for(const opts of [{dir:'Other'},{opf:'new.opf'},{book:'Hoang Cổ'},{file:'Hoang Co.epub'},
    {author:'Hoang Cổ'},{intro:'Hoang Cổ'},{toc:'nav'},{toc:'ncx'},{toc:'none'}]){
    assert.deepEqual(await run(opts),ch,JSON.stringify(opts))
  }
  const plain=await page.evaluate(async()=>{
    const {extractChaptersFromHtml}=await import('/src/lib/chapterParser.js')
    function parse(html){return extractChaptersFromHtml(new DOMParser().parseFromString(html,'text/html')).chapters}
    return [parse('<h2>Bình minh</h2>A<h2>Hoàng hôn</h2>B'),
      parse('<p><a href="#a">Chương 1</a></p><p>A</p><p><a href="#b">Chương 2</a></p><p>B</p>')]
  })
  for(const rows of plain)assert.deepEqual(rows.map(c=>c.content),['A','B'])
  const mixed=await page.evaluate(async()=>{
    const {extractChaptersFromHtml}=await import('/src/lib/chapterParser.js')
    const doc=new DOMParser().parseFromString(
      '<h2 id="a">Bình minh</h2><p>A</p><h2 id="b">Hoàng hôn</h2><p>B</p><h2>Chương 3: Kết</h2><p>C</p>','text/html')
    return extractChaptersFromHtml(doc,'',[{id:'a',label:'Mở đầu'},{id:'b',label:'Kết thúc'}])
  })
  assert.equal(mixed.prelude,'')
  assert.deepEqual(mixed.chapters.map(c=>c.title),['Bình minh','Hoàng hôn','Chương 3: Kết'])
  assert.deepEqual(mixed.chapters.map(c=>c.content),['A','B','C'])
  assert.ok(mixed.chapters.slice(0,2).every(c=>c.warnings.some(w=>w.category==='conflict')))
  const cases=await page.evaluate(async()=>{
    const {extractChaptersFromHtml}=await import('/src/lib/chapterParser.js')
    const parse=(text,labels=[])=>extractChaptersFromHtml(
      new DOMParser().parseFromString(text,'text/html'),'',labels)
    const titles=['Phiên ngoại Mùa xuân','Ngoại truyện Mùa xuân','Phiên ngoại 1: Mùa xuân',
      'Phiên ngoại: Mùa xuân','Phiên ngoại','Extra 1: Wedding','Side Story 1: Wedding','番外']
    return [
      parse('<h2>Đầu</h2>A<h2>Chương 2</h2>B<h2>Giữa</h2>C<h2>Chương 4</h2>D',[{id:'',label:'Quyển I'}]),
      parse('<h1>Phần I</h1><a id="a"></a><h2>Mở</h2>A<h2 id="b">Chương 2</h2>B',
        [{id:'a',label:'Lời mở đầu'},{id:'b',label:'Hồi hai'}]),
      parse('<span id="a"></span><p align="center"><b>Tên sách</b></p><p>Giới thiệu sách</p>'+
        '<p><a href="a">Chương 1</a></p><p><a href="b">Chương 2</a></p>',[{id:'a',label:'Tên quyển'}]),
      parse(titles.map(t=>'<p>'+t+'</p>A').join('')),
      parse('<p>Chương 1</p>A<p>Chương 2 thử thách</p>B<p>Chương 3</p>C'),
      parse('<h2 id="a">Xuân</h2>A<h2 id="b">Thu</h2>B',
        [{id:'a',label:'Phiên ngoại: Xuân'},{id:'b',label:'Chương 2: Thu'}])
    ]
  })
  assert.equal(cases[0].prelude,'')
  assert.deepEqual(cases[0].chapters.map(c=>c.content),['A','B','C','D'])
  assert.deepEqual(cases[1].chapters.map(c=>c.content),['A','B'])
  assert.equal(cases[1].chapters[0].title,'Mở')
  assert.equal(cases[2].chapters.length,0)
  assert.equal(cases[2].prelude,'Tên sách\n\nGiới thiệu sách')
  assert.equal(cases[3].chapters.length,8)
  assert.ok(cases[3].chapters.every(c=>c.isExtra && c.content==='A'))
  assert.deepEqual(cases[4].chapters.map(c=>c.content),['A','B','C'])
  assert.deepEqual(cases[5].chapters.map(c=>[c.title,c.isExtra,c.content]),
    [['Phiên ngoại: Xuân',true,'A'],['Chương 2: Thu',false,'B']])
  const pairs=await page.evaluate(async()=>{
    const {extractChaptersFromHtml}=await import('/src/lib/chapterParser.js')
    function pair(first,next){
      const doc=new DOMParser().parseFromString('<h2 id="a">'+first+'</h2><p>'+next+'</p><p>Body</p>','text/html')
      return extractChaptersFromHtml(doc,'',[{id:'a',label:first}]).chapters
    }
    return [pair('Chương 7 - Mở (2)','Chương 7: Mở'),pair('Chương 8 - Một','Chương 8: Hai'),
      pair('Chương 9 (1): A','Chương 9 (2): B')]
  })
  for(const chapters of pairs.slice(0,2)){
    assert.deepEqual(chapters.map(c=>c.content),['Body'])
    assert.equal(chapters[0].warnings[0].category,'conflict')
  }
  assert.equal(pairs[2].length,2)
  const result=await page.evaluate(async()=>{
    const mod=await import('/src/lib/chapterParser.js')
    const doc=new DOMParser().parseFromString('<h2 id="s">Chương 1900 - Trùng tên</h2><p>Chương 1990: Trùng tên</p>A<h2>Chương 1901</h2>B','text/html')
    return mod.extractChaptersFromHtml(doc,'',[{id:'s',label:'Chương 1900'},{id:'bad',label:'Chương 9'}])
  })
  assert.deepEqual(result.chapters.map(c=>c.content),['A','B'])
  assert.equal(result.chapters[0].warnings[0].category,'conflict')
  assert.equal(result.chapters[1].warnings[0].category,'structure')
  console.log('PASS EPUB metadata, links, mixed markup, NCX/NAV, continuity, conflicts, missing anchors')
}finally{await browser.close()}
