import { useEffect, useMemo, useRef, useState } from 'react'
import { analyzeChapterSequence, getChapterDisplayParts, headerKey } from '../lib/chapterHeader'
import Icon from './ui/Icon'
import s from './ChapterPreview.module.css'

const labels = {
  missing:'Thiếu chương', duplicate:'Trùng số chương', backward:'Đảo thứ tự', empty:'Chương rỗng',
  uncertain:'Cần đối chiếu', conflict:'Mâu thuẫn tiêu đề', structure:'Lỗi cấu trúc tệp'
}
const size = 40
const empty = []
const number = n => n.toLocaleString('vi-VN')
const fold = text => headerKey(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d')

function Title({parts}) {
  return <span className={parts.isExtra ? s.extra : s.title}>
    {parts.prefix && <b>{parts.prefix}{parts.name ? ': ' : ''}</b>}{parts.name}
  </span>
}

function Pages({page,count,change,label}) {
  const pages = Math.ceil(count/size)
  if (pages<2) return null
  return <nav aria-label={label} className={s.pages}>
    <button type="button" aria-label={label+' trước'} disabled={!page} onClick={()=>change(page-1)}><Icon name="arrow-left" size={16}/></button>
    <select aria-label={label} value={page} onChange={e=>change(+e.target.value)}>
      {Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1} / {pages}</option>)}
    </select>
    <button type="button" aria-label={label+' sau'} disabled={page===pages-1} onClick={()=>change(page+1)}><Icon name="arrow-right" size={16}/></button>
  </nav>
}

function ReadingSample({row,close}) {
  const ref=useRef(null)
  useEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog className={s.dialog} ref={ref} onCancel={close} aria-labelledby="sample-heading">
    <header><h3 id="sample-heading"><Title parts={row.parts}/></h3>
      <button type="button" aria-label="Đóng xem trước" onClick={close}><Icon name="x" size={20}/></button>
    </header>
    {row.parts.title!==row.ch.title && <details><summary>Tiêu đề gốc</summary>{row.ch.title}</details>}
    <article tabIndex={0}>{row.ch.content || 'Chương không có nội dung'}</article>
  </dialog>
}

export default function ChapterPreview({chapters,existing=empty,remove,clear}) {
  const {counts,anomalies}=useMemo(()=>analyzeChapterSequence(chapters,existing),[chapters,existing])
  const [query,setQuery]=useState('')
  const [kind,setKind]=useState('all')
  const [page,setPage]=useState(0)
  const [warningPage,setWarningPage]=useState(0)
  const [expanded,expand]=useState(false)
  const [preview,open]=useState(null)
  const [jump,setJump]=useState(null)
  const list=useRef(null)
  const rows=useMemo(()=>{
    const flagged=new Set(anomalies.map(a=>a.index))
    return chapters.map((ch,index)=>{
      const parts=getChapterDisplayParts(ch.title)
      return {ch,index,parts,flag:flagged.has(index),text:fold(parts.title+' '+ch.title)}
    })
  },[chapters,anomalies])
  const filtered=useMemo(()=>{
    const q=fold(query)
    return rows.filter(({ch,index,parts,text,flag})=>{
      if (kind==='main' && ch.isExtra || kind==='extra' && !ch.isExtra ||
          kind==='warning' && !flag || kind==='empty' && ch.content.trim()) return false
      if (/^#\d+$/.test(q)) return index+1===Number(q.slice(1))
      return /^\d+$/.test(q) ? parts.number===Number(q) : text.includes(q)
    })
  },[rows,query,kind])
  const data=jump ? rows : filtered
  const current=Math.min(jump ? Math.floor(jump.index/size) : page,Math.max(0,Math.ceil(data.length/size)-1))
  const start=current*size
  const wp=Math.min(warningPage,Math.max(0,Math.ceil(anomalies.length/size)-1))
  function change(next) {
    setJump(null)
    setPage(next)
    if (list.current) list.current.scrollTop=0
  }
  useEffect(()=>{
    if (!jump) return
    const el=document.getElementById('import-row-'+jump.index)
    el?.scrollIntoView({block:'center'})
    el?.querySelector('button')?.focus({preventScroll:true})
  },[jump])
  const stats=[
    ['library','Tổng chương',rows.length],['book-open','Chính văn',counts.main],
    ['star-outline','Phiên ngoại',counts.extra],['alert-triangle','Cảnh báo',anomalies.length]
  ]
  return <section aria-label="Đối chiếu chương" className={s.panel}>
    <div className={s.top}>
      <header><Icon name="scroll" size={24}/><h3>Kết quả phân tích</h3>
        {clear && <button type="button" onClick={clear}>Xóa danh sách</button>}
      </header>
      <div className={s.stats}>{stats.map(([icon,label,value])=>
        <div key={label}><span><Icon name={icon} size={15}/>{label}</span><strong>{number(value)}</strong></div>)}
      </div>
      <div className={s.range}>
        <span>Chương đầu</span><Title parts={rows[0].parts}/>
        <span>Chương cuối</span><Title parts={rows.at(-1).parts}/>
      </div>
      <details className={s.diagnostics}>
        <summary>Chi tiết phân tích</summary>
        {Object.entries(labels).map(([key,label])=><div key={key}>{label}<b>{number(counts[key])}</b></div>)}
      </details>
      {!anomalies.length ? <div className={s.ok}><Icon name="check-circle" size={17}/>Không phát hiện bất thường về thứ tự chương.</div> :
        <div className={s.notices}>
          {anomalies.slice(expanded?wp*size:0,expanded?(wp+1)*size:1).map((a,i)=>{
            const gap=a.category==='missing'
            return <div key={i} className={a.category==='structure'?s.error:s.notice}>
              <Icon name="alert-triangle" size={18}/>
              <div><strong>{gap?'Thiếu '+number(a.missingEnd-a.missingStart+1)+' chương':labels[a.category]}</strong>
                <div>{gap ? 'Chương '+a.missingStart+(a.missingEnd>a.missingStart?' – '+a.missingEnd:'')+
                  ' · Giữa chương '+a.fromNum+' và '+a.toNum : a.message}</div>
                {!gap && <small>{rows[a.index].parts.title}</small>}
              </div>
              <button type="button" onClick={()=>setJump({index:a.index})}>Xem vị trí</button>
            </div>
          })}
          {anomalies.length>1 && <button type="button" onClick={()=>expand(!expanded)}>{expanded?'Thu gọn':'Xem thêm '+number(anomalies.length-1)+' cảnh báo'}</button>}
          {expanded && <Pages label="Trang cảnh báo" page={wp} count={anomalies.length} change={setWarningPage}/>}
        </div>}
    </div>
    <div className={s.tools}>
      <label><Icon name="search" size={17}/><input type="search" aria-label="Lọc chương nhập" placeholder="Tìm số hoặc tên chương" value={query} onChange={e=>{setQuery(e.target.value);change(0)}}/></label>
      <select aria-label="Loại chương" value={kind} onChange={e=>{setKind(e.target.value);change(0)}}>
        <option value="all">Tất cả</option><option value="main">Chính văn</option><option value="extra">Phiên ngoại</option>
        <option value="warning">Có cảnh báo</option><option value="empty">Chương rỗng</option>
      </select>
      <Pages label="Trang chương" page={current} count={data.length} change={change}/>
    </div>
    {jump && <button className={s.back} type="button" onClick={()=>setJump(null)}>Trở lại danh sách trước</button>}
    <div className={s.list} ref={list}>
      {!data.length && <p>Không tìm thấy chương phù hợp.</p>}
      {data.slice(jump ? Math.max(0,Math.min(start,jump.index-1)) : start,
        jump ? Math.max(start+size,jump.index+2) : start+size).map(row=>{
        const {index,ch,parts,flag}=row
        return <div id={'import-row-'+index} key={index} className={s.row} data-active={preview===row || jump?.index===index}>
          <button className={s.read} type="button" aria-expanded={preview===row} onClick={()=>open(row)}>
            <Title parts={parts}/>
            {!ch.content.trim()?<small>Rỗng</small>:flag && <Icon name="alert-triangle" size={15}/>}
            <Icon name="eye" size={17}/>
          </button>
          {remove && <button type="button" title="Bỏ chương này" onClick={()=>{setJump(null);remove(index)}}>Bỏ</button>}
        </div>
      })}
    </div>
    {preview && <ReadingSample row={preview} close={()=>open(null)}/>}
  </section>
}
