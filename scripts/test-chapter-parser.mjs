import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tryMatchChapterHeader as match, parseTxtFile, analyzeChapterSequence as analyze} from '../src/lib/chapterParser.js'

const main = `Chương 1
Chương 1: Khởi đầu
Chương 1 : Khởi đầu
Chương 1. Khởi đầu
Chương 1 - Khởi đầu
Chương 1 – Khởi đầu
Chương 1 — Khởi đầu
Chương 1 Khởi đầu
Chương 001: Khởi đầu
Chương 0001: Khởi đầu
CHƯƠNG 1: KHỞI ĐẦU
Chuong 1: Khoi dau
Đệ 1 chương
Đệ 1 chương: Khởi đầu
Thứ 1 chương
Thứ 1 chương: Khởi đầu
Chapter 1
Chapter 1: Beginning
Chap 1: Beginning
[Chương 1] Khởi đầu
【Chương 1】Khởi đầu
Chương 1：Khởi đầu`.split('\n')
const extras = `Phiên ngoại 1
Phiên ngoại 1: Đại hôn
Phiên ngoại 1 - Đại hôn
Phiên ngoại 1. Đại hôn
Phiên ngoại 1 Đại hôn
Phiên ngoại: Đại hôn
Phiên ngoại - Đại hôn
Phiên ngoại
Ngoại truyện 1
Ngoại truyện 1: Đại hôn
Ngoại truyện: Đại hôn
Ngoại truyện - Đại hôn
Ngoại truyện
Phien ngoai 1
Ngoai truyen 1
Extra 1: Wedding
Side Story 1: Wedding`.split('\n')
const parts = `Chương 1.1: Khởi đầu
Chương 1.2: Tiếp diễn
Chương 1-1: Khởi đầu
Chương 1-2: Tiếp diễn
Chương 100 (1): Khởi đầu
Chương 100 (2): Tiếp diễn
Chương 100: Khởi đầu (1)
Chương 100: Khởi đầu (2)
Chương 100: Khởi đầu (Thượng)
Chương 100: Khởi đầu (Hạ)`.split('\n')
const prose = `Chương 3 của công pháp này vô cùng huyền diệu.
Chương 10 đã giải thích rõ vấn đề đó.
Chương 12 trong quyển bí tịch đã bị xé mất.
Chương 5 là phần quan trọng nhất.
Phiên ngoại của câu chuyện này vẫn chưa kết thúc.
Ngoại truyện này do hắn tự mình sáng tác.
Hắn mở Chương 100 của cuốn sách.
“Chương 15 đã ghi rõ rồi!” Hắn nói.`
const parse = text=>parseTxtFile(text).chapters

test('main, extra and original spelling',()=>{
  for(const title of [...main,...extras]){
    const h=match(title)
    assert.equal(h.raw,title)
    assert.equal(h.number,title.includes('1')?1:null)
    assert.equal(h.isExtra,extras.includes(title))
  }
  assert.equal(match('Chương 100: Phiên ngoại của cuộc đời hắn').isExtra,false)
  assert.equal(match('PHIÊN   NGOẠI 100: Cuộc đời hắn').isExtra,true)
})
test('Chinese',()=>{
  for(const [title,n,extra] of [['第1章',1,false],['第1章 开始',1,false],['第一章 开始',1,false],
    ['第十二章',12,false],['第一百零八章',108,false],['番外1',1,true],['番外：大婚',null,true]]){
    assert.equal(match(title).number,n)
    assert.equal(match(title).isExtra,extra)
  }
})
test('parts',()=>{
  assert.deepEqual(parts.map(t=>match(t).part),['1','2','1','2','1','2','1','2','thượng','hạ'])
  assert.equal(match('Chương 100. Khởi đầu').part,'')
  assert.equal(match('Chương 100.1: Khởi đầu').part,'1')
  for(let i=0;i<10;i+=2)assert.equal(parse(parts.slice(i,i+2).join('\n')).length,2)
})
test('prose and long title',()=>{
  const title='Chương 102: '+'Rất dài '.repeat(40).trim()
  const ch=parse('Chương 100: Đã đến lúc trở về!\n'+prose+'\nChương 101: Trong tay ta có một thanh kiếm\nA\n'+title+'\nB')
  assert.equal(ch.length,3)
  assert.equal(ch[0].content,prose)
  assert.equal(ch[2].title,title)
})
test('metadata, BOM, NFD, NBSP, zero width and line endings',()=>{
  const t='Chư\u200bơng\u00a0 1： Lời!'.normalize('NFD')
  const body=t+'\r\nA\rChương 2\nB'
  const a=parseTxtFile('\ufeffGiới thiệu\n'+body,'abc.txt')
  assert.deepEqual(a.chapters,parseTxtFile('Hoang Cổ\n'+body,'hoang co.txt').chapters)
  assert.equal(a.chapters[0].title,t)
  assert.equal(a.chapters[1].content,'B')
})
test('interleaving, duplicate titles, gaps, backward and existing chapters',()=>{
  for(const titles of [['Chương 100','Phiên ngoại 1','Phiên ngoại 2','Chương 101'],
    ['Chương 1','Phiên ngoại 1','Chương 2','Phiên ngoại 2','Chương 3'],
    ['Phiên ngoại: Một','Phiên ngoại: Hai']]){
    const ch=parse(titles.map((t,i)=>t+'\n'+i).join('\n'))
    assert.equal(ch.length,titles.length)
    assert.equal(analyze(ch).counts.extra,2)
    assert.equal(analyze(ch).isPerfect,true)
  }
  const ch=parse('Chương 100 - Mở\nChương 100: Mở\nA\nChương 100: Sau\nB\nChương 104\nC\nChương 102\nD')
  assert.deepEqual(ch.map(c=>c.content),['A','B','C','D'])
  const c=analyze(ch).counts
  assert.deepEqual([c.duplicate,c.missing,c.backward],[1,2,1])
  assert.equal(analyze(ch.slice(1),ch.slice(0,1)).counts.duplicate,1)
  assert.equal(analyze(parse('Chương 1\nChương 2\nB')).counts.empty,1)
})

test('lowercase titles require consecutive numbers and reject prose',()=>{
  const chapters=parse('Chương 1: Mở\nA\nChương 2 thử thách\nB\nChương 3: Kết\nC')
  assert.deepEqual(chapters.map(c=>c.content),['A','B','C'])
  for (const sentence of ['Chương 2 của công pháp này vô cùng huyền diệu.', 'Chương 2 đã giải thích rõ vấn đề đó']) {
    const rows=parse('Chương 1\nA\n'+sentence+'\nB\nChương 3\nC')
    assert.equal(rows.length,2)
    assert.ok(rows[0].content.includes(sentence))
  }
  assert.equal(parse('Chương 1\nA\nChương 2 thử thách\nB').length,1)
})

test('manual and imported unnumbered extra titles agree',async()=>{
  const {isExtraChapter,formatChapterTitle}=await import('../src/lib/chapterHeader.js')
  for(const title of ['Phiên ngoại Mùa xuân','Ngoại truyện Mùa xuân']){
    assert.equal(isExtraChapter(title),true)
    assert.equal(formatChapterTitle(title),'Phiên ngoại: Mùa xuân')
    assert.equal(parse('Chương 1\nA\n'+title+'\nB')[1].isExtra,true)
  }
  assert.equal(match('Phiên ngoại của câu chuyện này vẫn chưa kết thúc.'),null)
})

test('weak titles require surrounding bodies, plausible wording and a supported run',()=>{
  for (const sentence of ['Chương 2 nói về cách luyện kiếm','Chương 2 giải thích bí quyết',
    'Chương 2 nằm trong tập đầu','Chương 2 kết thúc tại đây','Chương 2 thử thách.']){
    const rows=parse('Chương 1\nA\n'+sentence+'\nB\nChương 3\nC')
    assert.deepEqual(rows.map(c=>c.content),['A\n'+sentence+'\nB','C'])
  }
  for (const titles of [['Chương 1 mở đầu','Chương 2 thử thách?','Chương 3: Kết'],
    ['Chương 1: Mở','Chương 2 thử thách','Chương 3 kết thúc!'],
    ['Chương 1: Mở','Chương 2 bắt đầu','Chương 3 tiếp tục','Chương 4: Kết']]){
    const chapters=parse(titles.map((t,i)=>t+'\n'+i).join('\n'))
    assert.deepEqual(chapters.map(c=>c.title),titles)
    assert.deepEqual(chapters.map(c=>c.content),titles.map((_,i)=>String(i)))
  }
  for (const candidate of ['Chương 4 sai số','Chương 1 trùng','Chương 2 '+ 'a'.repeat(150)]){
    const rows=parse('Chương 1\nA\n'+candidate+'\nB\nChương 3\nC')
    assert.deepEqual(rows.map(c=>c.content),['A\n'+candidate+'\nB','C'])
  }
  assert.deepEqual(parse('Chương 3\nA\nChương 1.10: thử thách\nB\nChương 1.11: xong\nC').map(c=>c.content),['A','B','C'])
})

test('extra labels, ordinary sentences and explicit manual classification',async()=>{
  const {isExtraChapter,formatChapterTitle,formatManualTitle}=await import('../src/lib/chapterHeader.js')
  for (const title of ['Phiên ngoại Mùa xuân','Ngoại truyện Mùa xuân','Phiên ngoại 1: Mùa xuân',
    'Phiên ngoại: Mùa xuân','Phiên ngoại','Extra 1: Wedding','Side Story 1: Wedding','番外']){
    assert.equal(match(title).isExtra,true)
    assert.equal(isExtraChapter(title),true)
    assert.equal(parse(title+'\nA')[0].isExtra,true)
    assert.match(formatChapterTitle(title),/^Phiên ngoại/)
  }
  for (const sentence of ['Phiên ngoại của câu chuyện này vẫn chưa kết thúc.','Ngoại truyện này do hắn viết.']){
    assert.equal(match(sentence),null)
    assert.equal(isExtraChapter(sentence),false)
    assert.equal(formatChapterTitle(sentence),sentence)
    assert.equal(parse('Chương 1\n'+sentence)[0].content,sentence)
  }
  assert.equal(formatManualTitle('Chương 1.10: Mở',true),'Phiên ngoại 1.10: Mở')
  assert.equal(formatManualTitle('Extra 2: Spring',false),'Chương 2: Spring')
  assert.equal(formatManualTitle('Phiên ngoại Mùa xuân',false),'Mùa xuân')
})
