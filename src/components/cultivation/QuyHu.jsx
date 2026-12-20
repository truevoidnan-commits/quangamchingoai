import {validSlot,resolveSlots,verifiedSource} from '../../lib/divineRegistry'
import React, { useState } from 'react'
import { allowed, costs, domains, inherit, limits, pairs, powers, ranks, stages, summarize } from '../../lib/quyHu'
import './QuyHu.css'
import QuyNhat from './QuyNhat'
import PhapVuc from './PhapVuc'

import {DivinePath,DivineBook} from './DivinePath'
import ThienKhai, {currentGoal, RealmFilm} from './ThienKhai'
import { VanBook, Interior, Destiny, FormMark, Birth, targetInfo } from './VanHoa'
import { manifestations, phaseOf, finalExp } from '../../lib/quyHu'
const format = n => n.toLocaleString('vi-VN')
const roman = ['I','II','III','IV','V']
const positions = [[14,12],[38,12],[63,12],[86,12],[14,44],[86,44],[14,80],[38,80],[63,80],[86,80]]

export function Threshold({state,onEnter}) {
  const sources = inherit(state)
  const complete = state.linhTangs?.length===5 && state.linhTangs.every(g=>g.type==='than_tang' && g.isThanLinhThai && g.isGateOpen)
  return <section className="qh threshold">
    <h2>Ngũ Tàng Hóa Khư</h2>
    {sources ? <>
      <p>EXP đột phá · {format(state.quyHuEntry || 0)} / 300.000</p>
      <progress max="300000" value={state.quyHuEntry || 0}/>
      {state.quyHuEntry===300000 && <button onClick={onEnter}>Đột phá Quy Hư</button>}
    </> : complete ? <p>Chưa xác định được nguồn tại tàng {resolveSlots(state).flatMap((x,i)=>x?[]:[i+1]).join(', ')}. Tiến trình được giữ nguyên.</p> : <p>Hoàn thành năm Thần Tàng và năm Thần Linh Thái để tích lũy EXP đột phá.</p>}
  </section>
}

function Vision({replay}) {
  const [playing,setPlaying]=useState(()=>Boolean(replay) || !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const close=React.useCallback(()=>setPlaying(false),[])
  if (!playing) return null
  return <RealmFilm close={close} title="Phá Giới Nhập Hư"
    src={new URL('../../assets/images/pha-gioi.mp4',import.meta.url).href}
    poster={new URL('../../assets/images/pha-gioi.webp',import.meta.url).href}/>
}

function soulRank(percent) {
  return percent===100?'Đã khắc Thần Ngân':percent>=66?'Thần Ngân Khắc Khư':percent>=33?'Thần Quyền Ngưng Hình':'Hồn Ti Ngưng Tụ'
}

// Project a safe render model without writing missing slots into the snapshot.
export default function QuyHu({q,...props}){
  const body=q.bodies.origin
  const sources=costs.map((_,i)=>validSlot(q,i)?verifiedSource(q,i):{power:null})
  const view={...q,bodies:{...q.bodies,origin:{...body,divine:{...body.divine,sources}}}}
  return <Realm {...props} q={view}/>
}

function Realm({q:actual,profile,owner,initialFilm,select,vision,replay,tools,back,error,preview,initialDomain=null,initialDivine=false}) {
  const [seenGenesis,markSeen]=useState(false)
  const [archive,setArchive]=useState(0)
  const fourth=actual.stage===4
  const third=actual.stage===3 || fourth
  const q=third?{...actual,stage:2,target:15}:actual
  const [first,setHistory] = useState(false)
  const history=third?archive===1:first
  const second = q.stage===2 && !history
  const [requested,setInside] = useState(initialDomain)
  const inside=requested>=10 && requested<15 && !validSlot(actual,requested-10)?null:requested
  const [path,setPath]=useState(initialDivine || initialDomain>=10 && initialDomain<15)
  const stage=fourth&&!archive?4:third&&!archive?3:second?2:1
  const tabs=<nav className="path-tabs" aria-label="Không gian tu luyện">
    {['Chính Thống','Dị Tiên Lưu'].map((label,i)=><button key={label} aria-pressed={path===!!i}
      onClick={()=>{if(path!==!!i){setInside(null);setPath(!!i)}}}>{label}</button>)}
  </nav>
  const returnIndex = React.useRef(null)
  const mapRef = React.useRef(null)
  React.useLayoutEffect(()=>{
    if (inside === null && returnIndex.current !== null) {
      mapRef.current?.querySelector('[data-entry="'+returnIndex.current+'"]')?.focus()
      returnIndex.current = null
    }
  },[inside])
  function leaveDomain() {
    returnIndex.current = inside
    setInside(null)
  }
  const {total,fields,core,divine,echoes,full,ready,complete} = summarize(q)
  const t = q.target
  const info = fourth?{caption:'Triệu Pháp Quy Nhất'}:third?currentGoal(actual):targetInfo(q)
  const view = second ? manifestations(q) : null
  const field = fields[t]
  const source = divine.sources[t-10]
  const name = !allowed(q,t)?'Chọn mục tiêu mới':field ? domains[t] : source ? powers[source.power] : 'Đột phá'
  const percent = i=>Math.floor(100*divine.exp[i]/costs[i])
  const exp = field ? field.exp : source ? divine.exp[t-10] : q.breakthrough
  const price = field ? field.price : source ? costs[t-10] : 200000
  const status = !allowed(q,t)?(ready?'Sẵn Sàng Đột Phá':''):field ? ranks[field.rank] : source ? soulRank(percent(t-10)) : ready?'Sẵn Sàng Đột Phá':'Tích lũy'
  const detail = allowed(q,t) ? format(exp)+' / '+format(price)+' EXP' : 'Chọn mục tiêu khác'
  const goal={caption:info.caption,detail:allowed(actual,actual.target)?(actual.stage===1?detail:info.detail):''}

  return <div className="qh scroll" data-stage={stage} ref={mapRef}>
    <aside className="path">
      {back}
      <h2>Cảnh giới tu luyện</h2>
      <ol className="ancestors">
        {['Ngưng Khí','Trúc Cơ','Kim Đan','Nguyên Anh','Linh Tàng'].map(realm=><li key={realm}>{realm}</li>)}
      </ol>
      <h1><i className="mountain" aria-hidden="true"/>Quy Hư</h1>
      <div className="stages">
      {stages.map((stage,i)=><p key={stage.name} aria-current={i===actual.stage-1?'step':undefined}>
        <em>{roman[i]}</em>{stage.name}{i >= actual.stage && <small>Khóa</small>}
      </p>)}
      </div>
      {third ? <div className="tk-history">{(fourth?[1,2,3,0]:[1,2,0]).filter(n=>n!==archive).map(n=>
        <button className="vh-history" key={n} onClick={()=>{markSeen(true);setArchive(n);setInside(null)}}>
          {n?'Xem lại '+stages[n-1].name:fourth?'↩ Về Triệu Pháp Quy Nhất':'↩ Về Cửu Giới'}
        </button>)}</div> : q.stage===2 && <button className="vh-history" onClick={()=>{setHistory(!history);setInside(null)}}>
        {history?'↩ Về Vạn Hóa Hư Thực':'Xem lại Toái Không Thiên Đạo'}
      </button>}
      <div className="qh-tools">{tools}</div>
    </aside>
    {fourth && !archive ? <QuyNhat q={actual} select={select} profile={profile} owner={owner} initialFilm={initialFilm}
      inside={inside} open={setInside} path={path} tabs={tabs} error={error}/> :
    third && (!archive || archive===3) ? <ThienKhai path={path} tabs={tabs} q={fourth?{...actual,stage:3,target:-1}:actual} select={select} initial={inside} vision={seenGenesis?false:vision} error={error}
      leave={()=>setInside(null)} open={setInside}/> : <>
    <main className={path && inside===null?'land divine-land':'land'}>
      {tabs}
      {(history || third) && inside!==null && <div className="vh-readonly">Tham quan · {info.caption}</div>}
      {inside !== null && (second || inside>=10) ?
        <Interior readOnly={third} preview={preview} key={inside} index={inside} q={q} history={history} select={select}
          onBack={leaveDomain} info={info} error={error}/> :
        inside !== null ? (
        <><PhapVuc index={inside} stage={1} field={fields[inside]}
          current={allowed(actual,actual.target) ? info.name : null} onBack={leaveDomain} error={error}/>
        {actual.stage===1 && t!==inside && allowed(q,inside) &&
          <button className="vh-action" onClick={()=>select(inside)}>Tu luyện {domains[inside]}</button>}</>
      ) : path?<DivinePath q={actual} stage={stage} goal={goal} open={setInside}/>:<>
      <div className="map" style={{'--awakening':total/1000}}>
        {fields.map(({rank,marks},i)=>{
          const [x,y]=positions[i]
          const row=second ? (y===12?17:y===44?49:82) : y
          const formExp=view?.exp[i]
          const value=second?formExp/finalExp:marks/limits[i]
          const title=second ? domains[i]+' Pháp Tướng · '+format(formExp)+' EXP' : domains[i]+' · '+ranks[rank]+' · '+marks+'/'+limits[i]
          return <button data-entry={i} key={i} title={title} aria-label={title+' · Vào nội cảnh'} aria-pressed={!history && t===i}
            style={{left:x+'%',top:row+'%','--rank':second?phaseOf(formExp):rank}}
            data-complete={value===1} onClick={()=>setInside(i)}>
            {second && formExp>0 && <FormMark miniature index={i} phase={phaseOf(formExp)}/>}
            <span>{domains[i]}<small>{second ? Math.floor(100*value)+'%' : marks+' / '+limits[i]}</small>
              <i aria-hidden="true" style={{'--marks':value}}/>
            </span>
          </button>
        })}
        {second && view.complete>=5 && <Destiny complete={view.complete}/>}
        {second ? <div className="core vh-core">{view.core}</div> : <div className="core" data-core={core}>Bản Mệnh Đạo Ngân<small>{core}</small></div>}
      </div>
      <section className="goal" aria-live="polite">
        <b>{goal.caption}</b>
      </section>
      {error && <p role="alert">{error}</p>}
      </>}
    </main>
    {path?<DivineBook q={actual} goal={goal} stage={stage} error={error}/>:<aside className="book">
      <h2>Quy Hư Đạo Quyển</h2>
      {second ? <VanBook readOnly={third} q={q} view={view} select={select} info={info} open={setInside}/> : <>
      <div className="ledger"><strong>{format(total)}</strong> / 1.000 Đạo Ngân</div>
      <progress value={total} max="1000"/>
      <p>Pháp Vực Đại Thành <b>{complete} / 10</b></p>
      <p>Bản Mệnh Đạo Ngân <b>{core}</b></p>
      {history ? <p>{info.caption}</p> : <><h3>Mục tiêu · {name}</h3>
      {source && allowed(q,t) && <p>{source.name}</p>}
      <p>{status}</p>
      {field && price>0 && <p>Đạo Ngân thứ {field.marks+1}</p>}
      {allowed(q,t) && <p>{detail}</p>}</>}
      <h3>Pháp Tắc Cộng Minh</h3>
      {pairs.map(([a,b,label],i)=><p className="echo" data-level={echoes[i]} key={label} title={domains[a]+' + '+domains[b]}>
        {label}<b>{['Chưa đạt','+5%','Viên Mãn'][echoes[i]]}</b>
        <small>{domains[a]} · {domains[b]}{echoes[i]===1?' · Sơ Thành':''}</small>
      </p>)}
      <h3>{ready?'Sẵn Sàng Đột Phá':'Đột phá · '+format(q.breakthrough)+' / 200.000'}</h3>
      {!full && <p>Viên mãn mười Pháp Vực và năm Cộng Minh để tích lũy EXP đột phá.</p>}
      {full && !ready && <button disabled={t===15} onClick={()=>select(15)}>{t===15?'Đang tích lũy':'Tích lũy EXP đột phá'}</button>}
      {ready && !history && <button className="vh-action" onClick={()=>select('ascend')}>Đột phá Vạn Hóa Hư Thực</button>}
      </>}
    </aside>}
    </>}
    {q.stage===2 && vision==='ascend' ? <Birth/> : actual.stage===1 && (vision===true || vision==='enter') ? <Vision key={replay} replay={replay}/> : null}
  </div>
}
