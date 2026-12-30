// Keep source text separate from the key used for matching.
export function headerKey(value) {
  return String(value ?? '').normalize('NFC').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '')
    .replace(/&(?:nbsp|#160|#x0*a0);/gi, ' ').replace(/\s+/g, ' ').trim()
}

function chineseNumber(token) {
  if (!token) return null
  if (/^\d+$/.test(token)) return Number(token)
  const digit = c => c === '两' ? 2 : '零一二三四五六七八九'.indexOf(c === '〇' ? '零' : c)
  if (!/[十百千万]/.test(token)) return Number(Array.from(token, digit).join(''))
  let sum = 0, group = 0, n = 0
  for (const c of token) {
    const unit = {十:10, 百:100, 千:1000, 万:10000}[c]
    if (!unit) n = digit(c)
    else {
      if (unit === 10000) { sum += (group+n || 1)*unit; group = 0 }
      else group += (n || 1)*unit
      n = 0
    }
  }
  return sum + group + n
}

export function tryMatchChapterHeader(line, source = 'text') {
  const raw = String(line ?? '').trim()
  const title = headerKey(raw)
  const text = title.replace(/^\*\*(.+)\*\*$/, '$1').replace(/^[【[(]\s*/, '')
  const main = /^(chương|chuong|chapter|chap)\s+(?:(?:thứ|đệ|thu|de)\s+)?(\d+)(.*)$/iu.exec(text)
  const reverse = !main && /^(?:thứ|đệ|thu|de)\s+(\d+)\s+(chương|chuong|chapter|chap)(.*)$/iu.exec(text)
  const extra = /^(phiên\s*ngoại|phien\s*ngoai|ngoại\s*truyện|ngoai\s*truyen|extra|side\s*story)(?:\s*(\d+))?(.*)$/iu.exec(text)
  const cn = /^(?:第([0-9零〇一二三四五六七八九十百千万两]+)章|番外([0-9零〇一二三四五六七八九十百千万两]*))(.*)$/u.exec(text)
  const m = main || reverse || extra || cn
  if (!m) return null
  const isExtra = Boolean(extra || (cn && !cn[1]))
  const num = (reverse ? m[1] : cn ? m[1] || m[2] : m[2]) || ''
  const number = chineseNumber(num)
  if (num && !Number.isSafeInteger(number)) return null
  let tail = m[3]
  if (!cn && tail && !/^[\s:：.．\-–—·(】\])]/u.test(tail)) return null
  const sub = /^[.-](\d+)(?=$|[\s:：.．\-–—】\])])/u.exec(tail)
  if (sub) tail = tail.slice(sub[0].length)
  const prefix = /^\s*\((\d+|thượng|trung|hạ)\)/iu.exec(tail)
  if (prefix) tail = tail.slice(prefix[0].length)
  const partPrefix = (sub?.[0] || '') + (prefix ? ' (' + prefix[1] + ')' : '')
  const delimiter = /^\s*·(?=\s*(?:chương|phiên ngoại)\s+\d)|^\s*[】\])]\s*[:：.．\-–—]?|^\s*[:：.．\-–—]/iu.exec(tail)
  const name = tail.slice(delimiter?.[0].length || 0).trim()
  const suffix = /\((\d+|thượng|trung|hạ)\)$/iu.exec(name)
  const part = (sub?.[1] || prefix?.[1] || suffix?.[1] || '').toLowerCase()
  const structured = source === 'heading' || source === 'toc'
  const explicit = Boolean(delimiter || prefix || cn)
  if ((!structured || (extra && !num)) && !explicit && name &&
      ((!num && !extra) || title.length > 140 || /[.。…;]$/u.test(name) || /^\p{Ll}/u.test(name))) return null
  if (cn && !structured && /[。；]$/u.test(name)) return null
  if (extra && !num && !explicit && name && !/^\s/.test(tail)) return null
  return { raw, title:raw, normalized:title, number, num, part, partPrefix, name, source,
    label:isExtra ? 'Phiên ngoại' : 'Chương', isExtra, extra:isExtra,
    confidence: structured || explicit ? 'strong' : 'context' }
}

export const isExtraChapter = title => Boolean(tryMatchChapterHeader(title, 'heading')?.isExtra)

// Missing numbers are counted once, even if a later out-of-order chapter fills a gap.
export function analyzeChapterSequence(chapters, existingChapters = []) {
  const anomalies = [], seen = new Set(), numbers = new Set()
  const counts = { main:0, extra:0, missing:0, duplicate:0, backward:0, empty:0, uncertain:0, conflict:0, structure:0 }
  let last = null, high = null
  const gaps = []
  function visit(ch, index) {
    const old = index < 0
    const h = tryMatchChapterHeader(ch.title, 'heading')
    const extra = ch.isExtra ?? h?.isExtra ?? false
    const number = h?.number ?? null
    const add = (type, category, message) => {
      if (old) return
      counts[category]++
      anomalies.push({type, category, index, message, fromNum:last?.number, fromTitle:last?.title,
        toNum:number, toTitle:ch.title, diff:last && number != null ? number-last.number : null})
    }
    if (!old) {
      counts[extra ? 'extra' : 'main']++
      if (typeof ch.content === 'string' && !ch.content.trim()) add('empty','empty','Nội dung nguồn trống')
      for (const w of ch.warnings || []) add(w.category,w.category,w.message)
    }
    if (number == null) return
    const key = [extra,number,h.part].join('/')
    const duplicate = seen.has(key)
    if (duplicate) add('duplicate','duplicate','Trùng số ' + number + (h.part ? ' · phần ' + h.part : ''))
    seen.add(key)
    if (extra) return
    numbers.add(number)
    if (last && !old) {
      if (number < last.number) add('jump_backward','backward','Đảo thứ tự từ ' + last.number + ' về ' + number)
      if (number > high.number + 1) gaps.push({index,from:high,number,title:ch.title})
    }
    last = {number,title:ch.title}
    if (!high || high.number<number) high=last
  }
  existingChapters.forEach(ch => visit(ch,-1))
  chapters.forEach(visit)
  const sorted = [...numbers].sort((a,b)=>a-b)
  const byStart = new Map(gaps.map(g=>[g.from.number,g]))
  // Associate each missing range with a forward transition spanning it.
  const ordered = gaps.sort((a,b)=>a.from.number-b.from.number)
  let j = 0, widest
  for (let i=1; i<sorted.length; i++) {
    const a=sorted[i-1], b=sorted[i]
    while (j<ordered.length && ordered[j].from.number<=a) {
      const g=ordered[j++]
      if (!widest || g.number>widest.number) widest=g
    }
    if (b-a<=1 || !widest || widest.number<b) continue
    const g=byStart.get(a) || widest
    counts.missing+=b-a-1
    anomalies.push({type:'jump_forward',missingStart:a+1,missingEnd:b-1,category:'missing',index:g.index,fromNum:g.from.number,
      fromTitle:g.from.title,toNum:g.number,toTitle:g.title,diff:g.number-g.from.number,
      message:'Thiếu chương ' + (a+1) + (b>a+2 ? '–'+(b-1) : '')})
  }
  anomalies.sort((a,b)=>a.index-b.index)
  return { anomalies, counts, isPerfect: !anomalies.length }
}

// Use the same grammar for preview, new records and read-only views of legacy records.
export function getChapterDisplayParts(value) {
  const h = tryMatchChapterHeader(value, 'heading')
  if (!h) return {prefix:'', name:value ?? '', title:value ?? '', number:null, isExtra:false}
  const prefix = h.label + (h.number == null ? '' : ' ' + h.number) + h.partPrefix
  let name = h.name

  // Only unwrap a repeated numbered label with exactly the same type and part.
  while (h.number != null && name) {
    const nested = tryMatchChapterHeader(name, 'heading')
    if (!nested || nested.number !== h.number || nested.isExtra !== h.isExtra ||
        nested.partPrefix !== h.partPrefix || nested.name === name) break
    name = nested.name
  }
  if (/^[.．:：\s–—-]*$/u.test(name)) name = ''
  return {prefix, name, number:h.number, isExtra:h.isExtra, title:prefix + (name ? ': ' + name : '')}
}

export const formatChapterTitle = value => getChapterDisplayParts(value).title

// Explicit classification wins in the new-chapter form. Do not invent a
// number when the user turns an unnumbered extra into a regular chapter.
export function formatManualTitle(value, isExtra) {
  const parts=getChapterDisplayParts(value)
  if (!parts.prefix || parts.isExtra===isExtra) return parts.title
  if (parts.number==null) return parts.name || value
  const label=isExtra ? 'Phiên ngoại' : 'Chương'
  return label + parts.title.slice((parts.isExtra ? 'Phiên ngoại' : 'Chương').length)
}
