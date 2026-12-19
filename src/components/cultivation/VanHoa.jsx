import {spirits} from '../../lib/divineRegistry'
import {DivineScene} from './DivineScene'
import React, {useLayoutEffect, useRef} from 'react'
import {allowed, costs, domains, forms as symbols, finalExp, formSteps, formThresholds, pairs,
  phaseOf, powers, powerSteps, powerThresholds, stages} from '../../lib/quyHu'
import {landscapes} from './PhapVuc'
import {useRealmMotion} from './useRealmMotion'
import './VanHoa.css'

const forms=domains.map(name=>name+' Pháp Tướng')

// URL strings only. The browser fetches a painting when its scene mounts.
const files = import.meta.glob('../../assets/images/van-hoa/*.webp',{eager:true,import:'default'})
export const art = key => files['../../assets/images/van-hoa/'+key+'.webp']
const fmt = n=>n.toLocaleString('vi-VN')
export {spirits}

export function Seal({power,pct}) {
  return <img className="vh-seal" alt="" src={art('seal-'+power)}
    style={{'--clarity':pct===100?1:pct>=66?.82:pct>=33?.67:.5}}/>
}

export function targetInfo(q) {
  const t=q.target
  const second=q.stage===2
  const {divine,orthodox}=q.bodies.origin
  const active=allowed(q,t)
  if(!active)return {caption:'Chọn mục tiêu mới',detail:''}
  const name=t<10 ? (second?forms:domains)[t] : t===15 ? 'Đột phá' :
    (t<15?'Thần Ngân · ':'Thần Quyền · ')+powers[divine.sources[t<15?t-10:t-16].power]
  const value=t<10 ? (second?orthodox.forms:orthodox.exp)[t] : t<15 ? divine.exp[t-10] :
    t===15 ? (second?q.manifestation.breakthrough:q.breakthrough) : divine.powers[t-16]
  const cap=t===15 ? stages[q.stage-1].threshold : t>=10 && t<15 ? costs[t-10] : finalExp
  return {name,caption:active?'Đang tu luyện · '+name:'Chọn mục tiêu mới',
    detail:fmt(value)+' / '+fmt(cap)+' EXP'}
}

export function Dust(){
  return <div className="vh-dust" aria-hidden="true">{Array.from({length:12},(_,i)=>
    <i key={i} style={{left:(7+i*31%87)+'%',top:(9+i*19%72)+'%'}}/>)}</div>
}

export function FormMark({index,phase,ritual=false,miniature=false}) {
  const src=art((miniature?'mini-':'avatar-')+index)
  return <div className="vh-mark" data-index={index} data-step={phase} aria-hidden="true">
    {ritual && <img className="vh-orbit" src={art('form-11')} alt=""/>}
    {index===10 && phase===3 && <img className="vh-crown" src={art('avatar-11')} alt=""/>}
    {ritual && (phase===1 || [2,9].includes(index)) && [-1,1].map(side=>
      <img className="vh-projection" key={side} style={{left:side*13+'%'}} src={src} alt=""/>)}
    {ritual && index===5 ? <>
      <div className="vh-figure fate-body">
        <img src={src} alt=""/>
        <span className="fate-veil"/>
      </div>
      <svg className="fate-threads" viewBox="0 0 100 100" fill="none">
        <path pathLength="1" d="M-10 42 Q3 35 9 24 C30 32 36 38 57 37"/>
        <path pathLength="1" d="M110 28 C84 28 84 53 57 37"/>
        <path pathLength="1" d="M-8 72 C18 53 41 70 57 37"/>
        <path pathLength="1" d="M108 61 C86 38 80 52 57 37"/>
        <path pathLength="1" d="M-6 28 Q4 21 9 24 C32 49 42 28 57 37"/>
      </svg>
    </> : <img className="vh-figure" src={src} alt=""/>}
  </div>
}

export function Destiny({complete}){
  const ref=useRef(null)
  const phase=complete===10?3:1
  useRealmMotion(ref,'core',10,phase)
  return <div ref={ref} className="vh-destiny">
    <Dust/><FormMark index={10} phase={phase} ritual/>
  </div>
}

export function Birth() {
  const ref=useRef(null)
  const {control}=useRealmMotion(ref,'birth',10,1)
  return <div ref={ref} className="vh-birth" role="status">
    <Dust/><FormMark index={10} phase={1} ritual/>
    {['Đạo Ngân Hiển Hóa','Pháp Tắc Ngưng Hình','Vạn Hóa Hư Thực'].map(text=><strong key={text}>{text}</strong>)}
    <button onClick={control}>Bỏ qua</button>
  </div>
}

export function VanBook({readOnly,q,view,info,select,open}) {
  const {complete,unions,core,full,ready,reserve}=view
  return <>
    <div className="ledger"><strong>{complete}</strong> / 10 Pháp Tướng</div>
    <progress max={stages[1].orthodox} value={view.exp.reduce((a,b)=>a+b,0)}/>
    <p>{core}</p>
    <h3>{info.caption}</h3>
    {q.target<10 && allowed(q,q.target) && <p>Đang diễn hóa · {formSteps[phaseOf(view.exp[q.target])]}</p>}
    {allowed(q,q.target) && <p>{info.detail}</p>}
    <h3>Hợp Đạo Diễn Hóa · {unions.filter(Boolean).length} / 5</h3>
    {pairs.map(([a,b,label],i)=><button key={label} className="vh-union" data-entry={20+i}
      disabled={!unions[i]} onClick={()=>open(20+i)}>
      {label}<small>{domains[a]} · {domains[b]}</small>
    </button>)}
    <h3>Đột phá · {fmt(reserve)} / 300.000</h3>
    {ready ? readOnly ? <p>Đã khai thiên</p> : <><p>Sẵn Sàng Đột Phá Ức Tưởng Thiên Khai</p><button className="vh-action" onClick={()=>select('create')}>Đột phá Ức Tưởng Thiên Khai</button></> : !full ?
      <p>Hoàn thành mười Pháp Tướng và năm Hợp Đạo để tích lũy EXP đột phá.</p> :
      <button className="vh-action" disabled={q.target===15} onClick={()=>select(15)}>
        {q.target===15?'Đang tích lũy':'Tích lũy EXP đột phá'}</button>}
  </>
}

function Steps({value,labels,levels}) {
  const phase=phaseOf(value,levels)
  return <>
    <div className="pv-state">
      <h2>{phase?labels[phase-1]:value?'Đang '+labels[0]:'Chưa diễn hóa'}</h2>
      <span>{fmt(value)} / {fmt(levels[2])} EXP</span>
    </div>
    <ol className="pv-path">
      {labels.map((label,i)=><li key={label} data-open={phase>i} aria-current={i===phase?'step':undefined}>
        <span>{label}</span><small>{i<phase?'Đã đạt':i===phase?'Kế tiếp':'Chưa mở'} · {fmt(levels[i])}</small>
      </li>)}
    </ol>
    {phase<3 && <p>Còn {fmt(levels[phase]-value)} EXP để hoàn thành {labels[phase]}.</p>}
  </>
}

export function Interior({readOnly,q,preview,index,select,history,info,onBack,error}) {
  const ref=useRef(null)
  useLayoutEffect(()=>{
    ref.current.focus({preventScroll:true})
    ref.current.querySelector('button').scrollIntoView({block:'nearest',behavior:'instant'})
  },[])
  const {divine,orthodox}=q.bodies.origin
  const union=index>=20 ? pairs[index-20] : null
  const gate=index-10
  const source=divine.sources[gate]
  const second=q.stage===2 && !history
  const unlocked=source && second && divine.exp[gate]===costs[gate]
  const target=unlocked?16+gate:index
  const [image,color,desc,...base]=landscapes[1][union?union[0]:source?0:index]
  const [accent,description]=source?spirits[source.power]:[color,desc]
  const background=image
  const title=union?union[2]:source?powers[source.power]:forms[index]
  const value=union?finalExp:source?unlocked?divine.powers[gate]:divine.exp[gate]:orthodox.forms[index]
  const pct=source ? Math.floor(divine.exp[gate]*100/costs[gate]) : 0
  const phase=source ? unlocked?phaseOf(value,powerThresholds):pct>=66?3:pct>=33?2:1 : phaseOf(value)
  const kind=union?'union':source?(unlocked?'power':'seal'):phase>0?'form':null
  const {playing,control}=useRealmMotion(ref,kind,source?.power??index,phase,preview)
  return <article ref={ref} tabIndex={-1} className="pv vh-inside" style={{'--accent':accent}}
    onKeyDown={e=>{if(e.key==='Escape')onBack()}}>
    <div className="pv-nav">
      <button onClick={onBack}>← {source?'Dị Tiên Lưu':'Quay lại Khư Thổ'}</button>
      {kind && preview!=='reduce' ? <button className="vh-replay" onClick={control}>
        {playing?'Bỏ qua':'Xem lại dị tượng'}</button> : <small>{second?stages[1].name:stages[0].name}</small>}
    </div>
    <div className="vh-art" data-phase={phase} data-power={source?.power} data-pair={union?index-20:undefined}>
      {source ? <DivineScene power={source.power} stage={unlocked?2:1} phase={phase} progress={pct/100}
        seal={art('seal-'+source.power)} world={art('world-'+source.power)}/> : <img className="vh-bg" src={background} alt=""/>}
      {union ? <>
        <img className="vh-bg vh-half" src={landscapes[1][union[1]][0]} alt=""/>
        <FormMark index={union[0]} phase={2}/><FormMark index={union[1]} phase={2}/>
      </> : source ? null : <>
        <img className="vh-witness" src={art('form-'+index)} alt=""/>
        {phase>0 && <FormMark index={index} phase={phase} ritual/>}
      </>}
      {kind && !source && <Dust/>}
      <div className="vh-heading">
        <small>{union?'Hợp Đạo Diễn Hóa':source?'Thần Quyền · '+source.name:'Đạo Tượng · '+symbols[index]}</small>
        <h1>{title}</h1>
        <p>{union?forms[union[0]]+' × '+forms[union[1]]:source?description:domains[index]+' Pháp Vực · '+description}</p>
      </div>
    </div>
    <div className="pv-record">
      {union ? <h2>Hợp Đạo Viên Mãn</h2> : source ? <>
        <p>Thần Ngân · {fmt(divine.exp[gate])} / {fmt(costs[gate])} EXP</p>
        {unlocked ? <Steps value={value} levels={powerThresholds} labels={powerSteps}/> :
          <p>{pct===100?'Đã khắc Thần Ngân · Thần Quyền mở ở đệ nhị giai':
            (pct>=66?'Thần Ngân Khắc Khư':pct>=33?'Thần Quyền Ngưng Hình':'Hồn Ti Ngưng Tụ')+' · '+pct+'%'}</p>}
      </> : <>
        <small>{base.join(' · ')}</small>
        <Steps value={value} levels={formThresholds} labels={formSteps}/>
      </>}
      <div className="pv-more" aria-live="polite">
        <small>{info.caption}</small>
        {!readOnly && !history && !union && allowed(q,target) && q.target!==target &&
          <button className="vh-action" onClick={()=>select(target)}>{source&&!unlocked?'Tu luyện Thần Ngân':'Tu luyện '+title}</button>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  </article>
}
