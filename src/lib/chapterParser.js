import { headerKey, tryMatchChapterHeader } from './chapterHeader.js'
export { tryMatchChapterHeader, isExtraChapter, analyzeChapterSequence } from './chapterHeader.js'
export { resizeCoverImage, makeCoverThumb } from './coverImage.js'

const key = s => headerKey(s).toLowerCase()
const warning = (category, message) => ({category, message})
const tocHeader = title => tryMatchChapterHeader(title,'toc') || {
  title, name:title, isExtra:false, number:null, part:'', source:'toc'
}
const sameKind = (a,b) => a.isExtra===b.isExtra && a.part===b.part
const nameKey = value => key(value).replace(/[“”]/g, '"').replace(/[.,!?:…]+$/u,'')
const equivalent = (a,b) => sameKind(a,b) && a.number===b.number &&
  (nameKey(a.name)===nameKey(b.name) || (a.number!=null && (!a.name || !b.name)))

function collector(joiner) {
  const chapters=[], before=[], pending=[]
  let current
  function close() {
    if (!current) return
    const {header,lines,warnings}=current
    const chapter={title:header.title,content:lines.join(joiner).trim(),isExtra:header.isExtra,order:chapters.length}
    if (warnings.length) chapter.warnings=warnings
    chapters.push(chapter)
  }
  function body(line) {
    const target=current ? current.lines : before
    if (line || target.length) target.push(line)
    if (current && line) current.hasText=true
  }
  function warn(category,message) {
    (current?.warnings || pending).push(warning(category,message))
  }
  function start(header, distinct=false) {
    if (!distinct && current && !current.hasText) {
      const prev=current.header
      if (equivalent(prev,header)) {
        if (!prev.name || prev.source==='toc') current.header=header
        return
      }
      // A numbered heading independently confirmed by its TOC target can be
      // followed by a second, unanchored transcription before any body text.
      if (prev.confirmedHeading && header.source==='text' && prev.number!=null &&
          prev.number===header.number && prev.isExtra===header.isExtra &&
          (prev.part===header.part || (prev.part && !header.part &&
            nameKey(prev.name.replace(/\s*\([^()]+\)$/, ''))===nameKey(header.name)))) {
        warn('conflict','Tiêu đề theo mục lục “'+prev.title+'” khác dòng mở đầu “'+header.title+'”')
        return
      }
      if (sameKind(prev,header) && prev.number!=null && prev.number===header.number &&
          prev.source!=='text' && header.source==='text') {
        const a=nameKey(prev.name), b=nameKey(header.name)
        if (Math.min(a.length,b.length)>=10 && (a.startsWith(b) || b.startsWith(a) || a.slice(1)===b.slice(1))) {
          warn('conflict','Hai cách ghi tiêu đề: '+prev.title+' / '+header.title)
          return
        }
      }
      if (sameKind(prev,header) && prev.number!=null && header.number!=null &&
          prev.number!==header.number && prev.name && key(prev.name)===key(header.name)) {
        const strong=prev.source==='toc' || prev.source==='heading' || header.source==='heading'
        warn('conflict','Hai tiêu đề liền nhau khác số: '+prev.title+' / '+header.title)
        if (strong) {
          if (prev.source==='text') current.header=header
          return
        }
      }
    }
    close()
    current={header,lines:[],warnings:pending.splice(0),hasText:false}
  }
  function line(value,source='text',labels=[]) {
    const raw=value.trim()
    const match=tryMatchChapterHeader(raw,source)
    if (match && labels.length) match.source='toc'
    const toc=labels.length ? tocHeader(labels[0]) : null
    if (toc && match) {
      const conflict=!equivalent(toc,match) && key(toc.title)!==key(match.name)
      match.confirmedHeading=source==='heading' && equivalent(toc,match)
      start(match,true)
      if (conflict) warn('conflict','Mục lục “'+toc.title+'” khác tiêu đề “'+match.title+'”')
    } else if (toc) {
      start(toc,true)
      if (raw && key(raw)!==key(toc.title) && key(raw)!==key(toc.name)) body(raw)
    } else if (match) {
      start(match)
      if (match.confidence==='context' && !match.num) warn('uncertain','Nhãn phiên ngoại không số, cần kiểm tra')
    } else if (raw) {
      if (/^(?:chương|chuong|chapter|chap)\s+\d+/iu.test(headerKey(raw)) && !/[.。]$/.test(raw))
        warn('uncertain','Giữ trong nội dung: '+raw.slice(0,160))
      body(joiner==='\n' ? value : raw)
    } else if (joiner==='\n') body('')
    if (toc && labels.slice(1).some(t=>!equivalent(toc,tocHeader(t))))
      warn('conflict','Các mục lục khác nhau: '+labels.join(' / '))
  }
  function finish() {
    close()
    return {chapters,prelude:before.join(joiner).trim(),warnings:pending}
  }
  return {line,warn,finish,hasChapter:()=>Boolean(current),count:()=>chapters.length+Number(Boolean(current))}
}

function fallback(result) {
  if (!result.chapters.length && result.prelude) {
    result.chapters.push({title:'Nội dung',order:0,isExtra:false,content:result.prelude,
      warnings:[...result.warnings,warning('uncertain','Không xác định được ranh giới chương')]})
    result.prelude=''
  }
  return result
}

// Infer a weak title only when body lines separate it from the surrounding
// headings. At a file edge require two matching candidates and one anchor.
function inferTitles(lines) {
  const inferred = new Set()
  let previous = null, pending = [], body = false
  function finish(next) {
    if (pending.length && body) {
      const first = pending[0].number
      const left = previous === first - 1
      const right = next === first + pending.length
      if ((left && right) || (pending.length >= 2 &&
          ((previous == null && right) || (left && next == null)))) {
        for (const item of pending) inferred.add(item.index)
      }
    }
    pending = []
  }
  for (let i=0; i<lines.length; i++) {
    const line=lines[i].trim()
    if (!line) continue
    if (!/^(?:ch|đệ\s|thứ\s|phiên\s*ngoại|ngoại\s*truyện|extra\s|side\s*story|第|番外)/iu.test(line)) {
      body=true
      continue
    }
    const header=tryMatchChapterHeader(line)
    if (header) {
      const number=header.isExtra || header.part ? null : header.number
      finish(number)
      previous=number
      body=false
      continue
    }
    const candidate=tryMatchChapterHeader(line,'heading')
    if (!candidate || candidate.isExtra || candidate.part || line.length>140 ||
        !/^\p{Ll}/u.test(candidate.name) || /[.。…;]$/u.test(line) ||
        /^(?:của|đã|là|trong|này|được|có|sẽ|vừa|nói về|kể về|đề cập|giải thích|nằm trong|cho biết|ghi rõ|kết thúc tại)(?:\s|$)/iu.test(candidate.name)) {
      body=true
      continue
    }
    const expected=pending.length ? pending.at(-1).number+1 : previous==null ? candidate.number : previous+1
    if (candidate.number!==expected || (!body && (previous!=null || pending.length))) {
      previous=null
      pending=[]
    } else pending.push({index:i, number:candidate.number})
    body=false
  }
  finish(null)
  return inferred
}

export function parseTxtFile(text,filename='') {
  const out=collector('\n')
  const lines=text.replace(/^\ufeff/,'').split(/\r\n?|\n/)
  const inferred=inferTitles(lines)
  lines.forEach((line,i)=>out.line(line,inferred.has(i)?'heading':'text'))
  const {chapters,prelude}=fallback(out.finish())
  return {title:filename.replace(/\.[^.]+$/,'').trim(),description:prelude,prelude,chapters}
}

function decode(value) {
  try { return decodeURIComponent(value) } catch { return value }
}
const dir = path => path.slice(0,path.lastIndexOf('/')+1)
function resolvePath(base,href) {
  const parts=[]
  const path=decode(href.split(/[?#]/)[0])
  for (const part of ((path.startsWith('/')?'':base)+path).split('/')) {
    if (part==='..') parts.pop()
    else if (part && part!=='.') parts.push(part)
  }
  return parts.join('/').normalize('NFC')
}
const xml = text => new DOMParser().parseFromString(text,'application/xml')
const elements = (doc,name) => Array.from(doc.getElementsByTagNameNS('*',name))
const tokens = (el,name) => (el.getAttribute(name)||'').split(/\s+/)
const blocks=/^(?:p|div|h[1-6]|li|section|article|main|aside|header|footer|blockquote|pre|td|tr|figure|figcaption|nav|hr|dt|dd|address|center)$/i

// Traverse each text node once. Nested inline markup contributes to one logical line.
function consumeHtml(doc,entries,out) {
  const root=doc.body || doc
  const anchors=new Map()
  for (const {id,label} of entries) {
    if (!label) continue
    const k=decode(id||'')
    if (!anchors.has(k)) anchors.set(k,new Set())
    anchors.get(k).add(label.trim())
  }
  const links=Array.from(root.querySelectorAll('a[href]'))
  const chapterLinks=links.filter(a=>tryMatchChapterHeader(a.textContent,'toc') && !/^(?:\w+:|\/\/)/i.test(a.getAttribute('href')))
  const navigation=new Set()
  const tocTitle=/^(?:mục lục|contents|table of contents|document outline)$/iu
  const outline=links.length && Array.from(root.querySelectorAll('h1,h2,h3,p,b,strong,center')).some(h=>tocTitle.test(headerKey(h.textContent)))
  if (outline || chapterLinks.length>=2) {
    const rest=root.cloneNode(true)
    rest.querySelectorAll('a[href]').forEach(a=>a.remove())
    const residue=headerKey(rest.textContent)
    if (tocTitle.test(residue) || (!residue && chapterLinks.length>=2)) return
  }
  if (chapterLinks.length>=2) {
    const groups=new Map()
    for (const link of chapterLinks) {
      const parent=link.closest('p,li,div,section') || root
      if (!groups.has(parent)) groups.set(parent,[])
      groups.get(parent).push(link)
    }
    const standalone=[]
    for (const [parent,group] of groups) {
      if (group.length===1 && parent!==root && headerKey(parent.textContent)===headerKey(group[0].textContent))
        standalone.push(group[0])
      if (group.length<2) continue
      const size=group.reduce((n,a)=>n+headerKey(a.textContent).length,0)
      if (size>=headerKey(parent.textContent).length*0.65)
        for (const link of group) navigation.add(link)
    }
    // A linked heading followed by prose is not a navigation menu.
    const isolated=new Set(standalone.map(link=>link.closest('p,li,div,section')))
    for (const link of standalone) {
      const parent=link.closest('p,li,div,section')
      if (isolated.has(parent.previousElementSibling) || isolated.has(parent.nextElementSibling))
        navigation.add(link)
    }
  }
  const rows=[]
  let buffer='',labels=[...(anchors.get('')||[])],heading=false
  anchors.delete('')
  let anchored=false, semantic=false
  function flush() {
    const text=buffer.trim()
    buffer=''
    if (!text) return
    rows.push({text,source:heading?'heading':'text',labels,anchored,semantic})
    anchored=false
    labels=[]
  }
  function walk(el) {
    if (el.nodeType===3) {
      const lines=el.nodeValue.split(/\r\n?|\n/)
      for (let i=0;i<lines.length;i++) {
        if (i && (lines.length>2 || tryMatchChapterHeader(buffer))) flush()
        else if (i) buffer+=' '
        buffer+=lines[i]
      }
      return
    }
    if (el.nodeType!==1) return
    const tag=el.localName
    if (/^(?:script|style|template|head|noscript)$/i.test(tag) || navigation.has(el)) return
    if (tag==='nav' && (tokens(el,'epub:type').includes('toc') || el.getAttribute('role')==='doc-toc')) return
    const block=blocks.test(tag) || tag==='br'
    const id=el.id || el.getAttribute('name')
    if (block || anchors.has(id)) flush()
    if (anchors.has(id)) { anchored=true; labels.push(...anchors.get(id)); anchors.delete(id) }
    const prev=heading, previousSemantic=semantic
    if (/^h[1-6]$/i.test(tag) || el.getAttribute('role')==='heading') semantic=true
    if (semantic ||
        (tag==='p' && el.querySelector('b,strong') && el.getAttribute('align')==='center')) heading=true
    for(let child=el.firstChild;child;child=child.nextSibling) walk(child)
    if (block || (/^(b|strong)$/.test(tag) && el.nextSibling?.nodeType===3 &&
        el.nextSibling.textContent.trim() && tryMatchChapterHeader(buffer) && !/^\s*chương\s*\d+\s*[-:]*\s*$/iu.test(buffer))) flush()
    heading=prev
    semantic=previousSemantic
  }
  walk(root)
  flush()
  if (navigation.size) {
    for(let i=rows.length-1;i>=0;i--) if(tocTitle.test(headerKey(rows[i].text))) rows.splice(i,1)
    if (!rows.length || (navigation.size>1 && rows.every(row=>/^(?:introduction|giới thiệu)$/iu.test(row.text)))) return
  }
  if (!rows.length && (navigation.size || root.querySelector('nav'))) return
  const count=out.count()
  const hasNumbered=rows.some(row=>tryMatchChapterHeader(row.text,row.source))
  // Front matter may start with a TOC-linked book title above the link list.
  const frontIndex=!out.hasChapter() && !hasNumbered && navigation.size>0
  const headingOnly=!hasNumbered && !entries.length && !navigation.size
  const inferred=inferTitles(rows.map(row=>row.text))
  for(const [index,row] of rows.entries()) {
    if (inferred.has(index)) row.source='heading'
    // A semantic heading can establish a boundary even when the TOC only
    // supplies a volume label, or omits this heading entirely.
    const named = !frontIndex && (row.semantic || row.anchored || headingOnly)
    if (named && row.source==='heading' && !tryMatchChapterHeader(row.text,'heading') &&
        !tocTitle.test(headerKey(row.text))) {
      const next=rows[index+1]
      const group=/^(?:quyển|tập|phần|volume|part|book)\s+(?:\d+|[ivxlcdm]+)(?:$|[\s:.-])/iu.test(headerKey(row.text))
      if (group && next && (next.source==='heading' || tryMatchChapterHeader(next.text))) {
        out.line(row.text)
        continue
      }
      // A matching TOC name may be the only source of a number or extra label.
      const matching=row.labels.find(label=>{
        const header=tryMatchChapterHeader(label,'toc')
        return header && key(header.name)===key(row.text)
      })
      if (matching) {
        out.line(row.text,'heading',[matching,...row.labels.filter(label=>label!==matching)])
        continue
      }
      out.line(row.text,'heading',[row.text])
      if (row.labels.some(label=>key(label)!==key(row.text)))
        out.warn('conflict','Mục lục “'+row.labels.join(' / ')+'” khác tiêu đề “'+row.text+'”')
      else if (!row.labels.length)
        out.warn('uncertain','Dùng heading không có số làm tiêu đề, cần kiểm tra trang phụ')
      continue
    }
    // A package/volume label can point to the same file as a chapter.
    // Keep unmatched introductory text, not an invented empty chapter.
    if (frontIndex) row.labels=[]
    if (row.labels.length && (hasNumbered || navigation.size)) {
      const specific=row.labels.filter(label=>tryMatchChapterHeader(label,'toc') || key(label)===key(row.text))
      if (specific.length || !tryMatchChapterHeader(row.text,row.source)) row.labels=specific
    }
    out.line(row.text,row.source,row.labels)
  }
  if (labels.length && !navigation.size) {
    if (labels.some(label=>tryMatchChapterHeader(label,'toc'))) out.line('','toc',labels)
    else out.warn('uncertain','Mục lục trỏ tới vị trí không có văn bản: '+labels.join(' / '))
  }
  if (anchors.size) out.warn('structure','Không tìm thấy '+anchors.size+' điểm neo trong tài liệu')
  if (rows.length && out.count()===count && !rows.some(r=>r.labels.length))
    out.warn('uncertain',out.hasChapter()?'XHTML không có tiêu đề, đã nối vào chương trước':'Đã giữ phần mở đầu trước chương đầu tiên')
}

export function extractChaptersFromHtml(doc,defaultTocTitle='',fileTocItems=[]) {
  const out=collector('\n\n')
  const items=[...fileTocItems]
  if (defaultTocTitle && !items.length) items.push({id:'',label:defaultTocTitle})
  consumeHtml(doc,items,out)
  return out.finish()
}
async function extractEpubCover(zip, opfDir, opfDoc, manifest) {
  try {
    let coverHref = '';

    for (const [id, item] of Object.entries(manifest)) {
      if (item.properties?.includes('cover-image')) {
        coverHref = item.href;
        break;
      }
    }

    if (!coverHref) {
      const coverMeta = opfDoc.querySelector('metadata meta[name="cover"]');
      const coverId = coverMeta?.getAttribute('content');
      if (coverId && manifest[coverId]) {
        coverHref = manifest[coverId].href;
      }
    }

    if (!coverHref) {
      for (const [id, item] of Object.entries(manifest)) {
        if (/cover/i.test(id) || /cover/i.test(item.href)) {
          if (/image\//i.test(item.mediaType) || /\.(jpg|jpeg|png|webp)/i.test(item.href)) {
            coverHref = item.href;
            break;
          }
        }
      }
    }

    if (coverHref) {
      const fullPath = resolvePath(opfDir, coverHref);
      const imgFile = zip.file(fullPath) || zip.file(decodeURIComponent(fullPath));
      if (imgFile) {
        const base64 = await imgFile.async('base64');
        const ext = coverHref.split('.').pop().toLowerCase();
        const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        return `data:${mime};base64,${base64}`;
      }
    }
  } catch (e) {}
  return '';
}

async function tocIndex(files,manifest,base,out) {
  const index=new Map()
  for (const item of Object.values(manifest)) {
    const ncx=item.mediaType==='application/x-dtbncx+xml' || /\.ncx$/i.test(item.href)
    if (!ncx && !item.properties.split(/\s+/).includes('nav')) continue
    const path=resolvePath(base,item.href)
    const file=files.get(path)
    if (!file) { out.warn('structure','Thiếu tệp mục lục '+path); continue }
    const source=await file.async('string')
    const doc=ncx ? xml(source) : new DOMParser().parseFromString(source,'text/html')
    const nav=ncx ? null : Array.from(doc.querySelectorAll('nav')).find(el=>
      tokens(el,'epub:type').includes('toc') || el.getAttribute('role')==='doc-toc') || doc.querySelector('nav') || doc
    const entries=ncx ? elements(doc,'navPoint') : nav.querySelectorAll('a[href]')
    if (!entries.length) out.warn('structure','Mục lục không có liên kết hợp lệ: '+path)
    for (const entry of entries) {
      const link=ncx ? Array.from(entry.children).find(c=>c.localName==='content') : entry
      const label=(ncx ? Array.from(entry.children).find(c=>c.localName==='navLabel') : entry)?.textContent.trim()
      const href=link?.getAttribute(ncx?'src':'href')
      if (!href || !label || /^(?:\w+:|\/\/)/.test(href)) continue
      const target=href.startsWith('#') ? path : resolvePath(dir(path),href)
      if (!files.has(target)) { out.warn('structure','Đích mục lục không tồn tại: '+target); continue }
      const id=href.split('#')[1] || ''
      if (!index.has(target)) index.set(target,[])
      index.get(target).push({id,label})
    }
  }
  return index
}

export async function parseEpubFile(arrayBuffer, filename='') {
  const {default:JSZip}=await import('jszip')
  const start=performance.now()
  const zip=await JSZip.loadAsync(arrayBuffer)
  const files=new Map(Object.values(zip.files).filter(f=>!f.dir).map(f=>[f.name.normalize('NFC'),f]))
  const afterZip=performance.now()
  const out=collector('\n\n')
  const container=files.get('META-INF/container.xml')
  const root=container && elements(xml(await container.async('string')),'rootfile')[0]
  let path=resolvePath('',root?.getAttribute('full-path') || '')
  if (!files.has(path)) {
    path=[...files.keys()].find(name=>/\.opf$/i.test(name))
    out.warn('structure','Container không hợp lệ, đã tìm OPF trong gói')
  }
  const base=path ? dir(path) : ''
  const opf=xml(path ? await files.get(path).async('string') : '<package/>')
  const manifest=Object.create(null)
  for (const item of elements(opf,'item')) {
    const href=item.getAttribute('href')
    if (item.id && href) manifest[item.id]={href,mediaType:item.getAttribute('media-type') || '',properties:item.getAttribute('properties') || ''}
  }
  const spine=[]
  for(const ref of elements(opf,'itemref')) {
    const item=manifest[ref.getAttribute('idref')]
    if (!item) { out.warn('structure','Spine tham chiếu mục không tồn tại: '+ref.getAttribute('idref')); continue }
    if (!item.mediaType || /html/i.test(item.mediaType) || /\.x?html?$/i.test(item.href))
      spine.push(resolvePath(base,item.href))
  }
  if (!spine.length) {
    out.warn('structure','Không có Spine hợp lệ. Cần kiểm tra thứ tự tài liệu.')
    for(const item of elements(opf,'item')) {
      const href=item.getAttribute('href')
      if (href && /html/i.test(item.getAttribute('media-type') || href)) spine.push(resolvePath(base,href))
    }
    if (!spine.length) for(const name of files.keys()) if (/\.x?html?$/i.test(name)) spine.push(name)
  }
  const toc=await tocIndex(files,manifest,base,out)
  const afterIndex=performance.now()
  const parser=new DOMParser()
  let lastYield=afterIndex
  for (const name of spine) {
    const file=files.get(name)
    if (!file) { out.warn('structure','Thiếu tệp trong Spine: '+name); continue }
    const html=await file.async('string')
    consumeHtml(parser.parseFromString(html,'text/html'),toc.get(name)||[],out)
    if (performance.now()-lastYield>45) {
      await new Promise(resolve=>setTimeout(resolve,0))
      lastYield=performance.now()
    }
  }
  const result=fallback(out.finish())
  if (!result.chapters.length) throw new Error('EPUB không có văn bản đọc được. '+result.warnings.map(w=>w.message).join(' '))
  const description=elements(opf,'description')[0]?.textContent.trim() || ''
  const timing={zip:afterZip-start,index:afterIndex-afterZip,xhtml:performance.now()-afterIndex}
  return {title:elements(opf,'title')[0]?.textContent.trim() || filename.replace(/\.[^.]+$/,''),
    description:[...new Set([description,result.prelude].filter(Boolean))].join('\n\n'),
    prelude:result.prelude,coverUrl:await extractEpubCover(zip,base,opf,manifest),chapters:result.chapters,timing}
}

export async function parseNovelFile(file) {
  if (/\.txt$/i.test(file.name)) return parseTxtFile(await file.text(),file.name)
  if (/\.epub$/i.test(file.name)) return parseEpubFile(await file.arrayBuffer(),file.name)
  throw new Error('Định dạng file không được hỗ trợ. Vui lòng dùng .txt hoặc .epub')
}
