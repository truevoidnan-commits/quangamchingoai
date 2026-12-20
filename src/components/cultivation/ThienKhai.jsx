import {DivineScene} from './DivineScene'
import React,{useState,useLayoutEffect,useRef} from 'react'
import {allowed,costs,domains,worldNames,worldGroups,worldLaws,worldSteps,worldLevels,
  powers,powerSteps,powerThresholds,fieldSteps,fieldLevels,seedNames,phaseOf,heavens,legalLaws} from '../../lib/quyHu'
import {art,spirits,Dust,Interior as Legacy} from './VanHoa'
import {useRealmMotion} from './useRealmMotion'
import {DivinePath,DivineBook} from './DivinePath'
import './ThienKhai.css'

const images=import.meta.glob('../../assets/images/thien-khai/*.webp',{eager:true,import:'default'})
const image=name=>images['../../assets/images/thien-khai/'+name+'.webp']
const fmt=n=>n.toLocaleString('vi-VN')
const colors=['#ffdc9f','#92e9cb','#ddbaff','#a2dcff','#c1ec99','#ffc5bb','#ff9585','#ffda81','#ffab8e']
const sites=[[18,19],[50,14],[82,19],[13,48],[87,48],[13,77],[37,85],[63,85],[87,77]]
const narrowSites=[[17,19],[50,13],[83,19],[16,45],[84,45],[15,71],[36,89],[64,89],[85,71]]
const partial=['Thần Quyền Ngưng Hình','Thần Ngân Khắc Khư','Đã khắc Thần Ngân']

function divineTrack(d,i){
  const power=d.sources[i].power
  const seal=d.exp[i]<costs[i]
  const mastery=d.powers[i]===350000
  const levels=seal?[Math.ceil(costs[i]*.33),Math.ceil(costs[i]*.66),costs[i]]:mastery?fieldLevels:powerThresholds
  const value=seal?d.exp[i]:mastery?d.fields[i]:d.powers[i]
  const name=(seal?'Thần Ngân':mastery?'Thần Vực':'Thần Quyền')+' · '+powers[power]
  return {power,name,value,levels,steps:seal?partial:mastery?fieldSteps:powerSteps,
    target:(seal?10:mastery?21:16)+i,mastery}
}
function track(q,t){
  const {divine,orthodox}=q.bodies.origin
  if(t<0) return null
  if(t<9) return {name:worldNames[t],value:orthodox.worlds[t].exp,levels:worldLevels,steps:worldSteps,target:t}
  if(t===15) return {name:'Đột phá',value:q.creation.breakthrough,levels:[400000],steps:['Đủ EXP'],target:t}
  return divineTrack(divine,t<15?t-10:t<21?t-16:t-21)
}
export function currentGoal(q){
  if(q.unification) return {caption:'Triệu Pháp Quy Nhất',detail:''}
  const chosen=allowed(q,q.target)?track(q,q.target):null
  return chosen?{caption:'Đang tu luyện · '+chosen.name,detail:fmt(chosen.value)+' / '+fmt(chosen.levels.at(-1))+' EXP'}:
    {caption:heavens(q).ready?'Sẵn Sàng Đột Phá Triệu Pháp Quy Nhất':'Chọn mục tiêu tu luyện',detail:''}
}

export function RealmFilm({close,src,poster,title}){
  const creation=new URL('../../assets/images/thien-khai/creation.mp4',import.meta.url).href
  const ref=useRef(null)
  useLayoutEffect(()=>{
    const video=ref.current
    video.src=src || creation
    let active=true,timeout,previous=-1
    const watchdog=()=>{
      clearTimeout(timeout)
      if(!document.hidden) timeout=setTimeout(close,12000)
    }
    const resume=()=>{
      watchdog()
      if(document.hidden) video.pause()
      else video.play().catch(()=>{if(active && !document.hidden && video.paused)close()})
    }
    const progress=()=>{
      if(video.currentTime!==previous) watchdog()
      previous=video.currentTime
      if(video.duration-video.currentTime<.8)video.dataset.ending=''
    }
    document.addEventListener('visibilitychange',resume)
    video.addEventListener('timeupdate',progress)
    resume()
    return ()=>{
      active=false
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange',resume)
      video.removeEventListener('timeupdate',progress)
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  },[close,src,creation])
  return <div className="tk-genesis" role="dialog" aria-label={title || 'Khai Thiên'} onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <div className="tk-curtain">
      <video ref={ref} muted playsInline poster={poster || image('poster')} onEnded={close} onError={close}/>
      <button autoFocus onClick={close}>Bỏ qua</button>
    </div>
  </div>
}

function Atlas({view,q,open}){
  const {worlds,links,seed}=view
  const ref=useRef(null)
  const mask=React.useId()
  // Follow the rendered artwork and cut out the actual text bounds, including wrapped labels.
  useLayoutEffect(()=>{
    const root=ref.current
    const labels=root.querySelectorAll('span')
    const holes=root.querySelectorAll('mask rect[data-label]')
    const marks=root.querySelectorAll('button img,button svg')
    const paths=root.querySelectorAll('svg>g>path')
    function align(){
      const box=root.getBoundingClientRect()
      if(!box.width || !box.height)return
      const x=n=>100*(n-box.left)/box.width
      const y=n=>100*(n-box.top)/box.height
      labels.forEach((label,i)=>{
        const r=label.getBoundingClientRect()
        const hole=holes[i]
        hole.setAttribute('x',x(r.left-6))
        hole.setAttribute('y',y(r.top-4))
        hole.setAttribute('width',100*(r.width+12)/box.width)
        hole.setAttribute('height',100*(r.height+8)/box.height)
      })
      marks.forEach((mark,i)=>{
        const r=mark.getBoundingClientRect()
        const a=x(r.left+r.width/2),b=y(r.top+r.height/2)
        paths[i].setAttribute('d','M50 50 Q'+((50+a)/2+(50-b)*.12)+' '+((50+b)/2+(a-50)*.12)+' '+a+' '+b)
      })
    }
    const observer=new ResizeObserver(align)
    ;[root,...marks,...labels].forEach(node=>observer.observe(node))
    align()
    return ()=>observer.disconnect()
  },[seed,worlds.map(w=>phaseOf(w.exp,worldLevels)).join()])
  useRealmMotion(ref,'seed',0,seed)
  return <div className="tk-atlas" ref={ref}>
    <Dust/>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
        <rect width="100" height="100" fill="white"/>
        {Array.from({length:10},(_,i)=><rect key={i} data-label={i} fill="black"/>)}
      </mask></defs>
      <g mask={'url(#'+mask+')'}>
        {sites.map((_,i)=><path key={i} className={links[i]?'tk-link':''} pathLength="1"/>)}
      </g>
    </svg>
    <div className="tk-seed"><img src={seed?image('seed-'+seed):art('avatar-10')} alt=""/>
      <span>{seedNames[seed]}</span></div>
    {worlds.map(({exp,support},i)=>{
      const phase=phaseOf(exp,worldLevels)
      return <button key={i} data-gate={i} data-level={phase} style={{'--x':sites[i][0]+'%','--y':sites[i][1]+'%',
          '--nx':narrowSites[i][0]+'%','--ny':narrowSites[i][1]+'%','--tint':colors[i]}}
        aria-pressed={q.target===i && allowed(q,i)} onClick={()=>open(i)}>
        {phase>=2?<img src={image('isle-'+i)} alt=""/>:phase===1?
          <img src={art('form-'+worldLaws[i][0])} alt=""/>:<svg className="tk-voidmark" viewBox="0 0 900 350" aria-hidden="true">
            <path d={signs[i]}/><path transform="translate(0 350) scale(1 -1)" d={signs[i]}/>
          </svg>}
        <span>{worldNames[i]}<small>{phase?worldSteps[phase-1]:support?'Đang tụ nguyên':'Chưa kiến tạo'}</small></span>
      </button>
    })}
  </div>
}

const effects=['thiên văn giữ các tầng trời đúng trật tự','khí hỗn mang kết thành vật chất','các thời đại cùng chảy qua một dòng sông',
  'sinh tử nối nhau trong vòng tuần hoàn','tơ nhân quả nối liền vạn vật','mệnh tinh dẫn đường cho muôn loài',
  'năm hành luân chuyển nuôi dưỡng sơn hà','mầm sống bén rễ giữa đất trời','vật chất rã thành tro bụi','cảnh thật đan xen với bóng phản chiếu']
const stories=['Nguyên khí tách đôi, sóng cuộn giữa đất trời mới sinh.','Kim mạch xuyên núi, rừng cổ vươn lên từ dòng lửa ngầm.',
  'Bên dưới đảo nổi là một bầu trời khác.','Một dòng sông đi qua ngàn năm thịnh suy.','Linh tuyền chảy từ rễ cổ mộc, nuôi dưỡng muôn loài.',
  'Qua cầu là một đời khác, hoa nở bên bờ tịch lặng.','Một sợi chỉ lay động, vạn đỉnh núi cùng ngân vang.',
  'Dưới mệnh tinh, từng sợi kim tuyến phân định vô vàn ngả rẽ.','Sao tắt trên những tầng đất vỡ, tro tàn tan vào hư vô.']
const signs=['M0 120Q150 280 300 120T600 120T900 120','M0 180L120 210L204 80L280 200L430 170L590 85L730 240L900 140',
  'M0 100L300 225L470 70L670 220L900 110','M0 232C220 52 345 360 560 168S750 233 900 77',
  'M64 55Q455 504 823 88M312 228Q330 90 260 40','M55 95Q391 390 813 95Q458 -44 55 95',
  'M12 224L340 71L838 260L664 30L366 241L195 44L812 170','M0 100Q160 270 390 80T900 100M24 260Q398 -14 900 214',
  'M12 108L247 188L366 85L385 160L470 90L483 177L670 155L880 274']
const lawColors=['#ffe2a9','#b9acff','#92dcff','#e8aaf1','#ff8277','#ffca63','#ade8cd','#9ffd97','#fc926e','#93bcff']
function WorldArt({w,phase,laws}){
  const i=w.id
  return <>
    {phase>=2 && <img className="tk-sky" src={image('realm-'+i)} alt=""/>}
    {phase>=4 && <img className="tk-ground" src={image('realm-'+i)} alt=""/>}
    <i className="tk-weather" aria-hidden="true" style={{'--east':lawColors[laws[0]],'--west':lawColors[laws[1]]}}/>
  </>
}

import {influence} from '../../lib/divineRegistry'
function Interior({q,index,select,back,error,review}){
  const ref=useRef(null)
  const {orthodox:{worlds},divine}=q.bodies.origin
  const w=worlds[index]
  const id=index-10
  const item=w?track(q,index):divineTrack(divine,id)
  const {name,target,value,levels,steps,power,mastery}=item
  const phase=phaseOf(value,levels)
  const [draft,setDraft]=useState(()=>w && worldLaws[index].slice(1))
  const [confirm,setConfirm]=useState(false)
  const laws=w?.support || draft
  const description=w?stories[index]:influence[power]
  const tier=mastery?3:target<15?1:2
  const active=w?phase:true
  const {playing,control}=useRealmMotion(ref,w?(active?'world':null):['','seal','power','province'][tier],w?index:power,phase)
  useLayoutEffect(()=>{
    ref.current.focus({preventScroll:true})
    ref.current.querySelector('button').scrollIntoView({block:'nearest',behavior:'instant'})
  },[])
  return <article tabIndex={-1} className="tk-inside" ref={ref} style={{'--accent':w?colors[index]:spirits[power][0]}}
    onKeyDown={e=>{if(e.key==='Escape') confirm && !w?.support?setConfirm(false):back()}}>
    <div className="pv-nav"><button onClick={back}>← {w?'Cửu Giới':'Dị Tiên Lưu'}</button>
      {!!active && <button className="tk-replay" onClick={control}>{playing?'Bỏ qua':'Xem lại dị tượng'}</button>}</div>
    <div className="tk-scene" data-level={phase} data-power={power}>
      {w?<WorldArt w={w} phase={phase} laws={laws}/>:<DivineScene power={power} stage={tier} phase={tier===1?Math.min(3,phase+1):phase}
        progress={value/levels[2]} seal={art('seal-'+power)} world={art('world-'+power)} province={image('province-'+power)}/>}
      <div className="tk-title">
        <small>{w?worldGroups[w.group]+' · '+domains[w.primary]+' chủ đạo':divine.sources[id].name}</small>
        <h1>{name}</h1>
        <p>{description}</p>
      </div>
    </div>
    <div className="tk-record">
      {w && <p className="tk-poem">{laws.map(n=>domains[n]+' · '+effects[n]).join('. ')}.</p>}
      {!w && <div className="tk-reviews">
        <button onClick={()=>review(1)}>Xem Thần Ngân</button>
        {divine.exp[id]===costs[id] && <button onClick={()=>review(2)}>Xem Thần Quyền</button>}
      </div>}
      {!w && <p>Thần Ngân {fmt(divine.exp[id])} / {fmt(costs[id])} · Thần Quyền {fmt(divine.powers[id])} / 350.000</p>}
      {w && !w.support ? <>
        <h2>Chọn hai pháp tắc bổ trợ</h2>
        <div className="tk-pick">{laws.map((n,j)=><label key={j}>Bổ trợ {j+1}
          <select value={n} disabled={confirm} onChange={e=>setDraft(laws.map((m,k)=>k===j?Number(e.target.value):m))}>
            {domains.map((d,k)=><option value={k} key={k} disabled={k===w.primary||k===laws[1-j]}>{d}</option>)}
          </select></label>)}</div>
        {confirm?<><p>Khóa {laws.map(n=>domains[n]).join(' và ')} cho {name} và chuyển mục tiêu tu luyện sang giới này? Sau khi xác nhận, không thể đổi pháp tắc.</p>
          <button className="tk-edit" onClick={()=>setConfirm(false)}>Chọn lại</button>
          <button className="vh-action tk-lock" onClick={()=>select({type:'found',id:index,support:laws})}>Xác nhận kiến tạo</button></>:
          <button className="vh-action tk-begin" disabled={!legalLaws(q,index,laws)} onClick={()=>setConfirm(true)}>Bắt đầu kiến tạo</button>}
      </>:<>
        <h2>{phase?steps[phase-1]:w?'Đang ngưng tụ':mastery?'Chưa mở thần vực':target<15?'Hồn Ti Ngưng Tụ':'Đang tu luyện'} · {fmt(value)} / {fmt(levels.at(-1))} EXP</h2>
        <ol>{levels.map((l,i)=><li key={l} data-done={l<=value} aria-current={phase===i?'step':undefined}>{steps[i]}<small>{fmt(l)}</small></li>)}</ol>
        {phase<levels.length && <p>Còn {fmt(levels[phase]-value)} EXP tới {steps[phase]}.</p>}
        {target!==q.target && allowed(q,target) && <button className="vh-action tk-train" onClick={()=>select(target)}>Tu luyện {name}</button>}
      </>}
      <p className="tk-current">{currentGoal(q).caption}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </article>
}

function Scroll({q,view,select,error}){
  const {worlds,complete,seed,ready,reserve}=view
  const goal=currentGoal(q)
  const item=track(q,q.target)
  const w=worlds[q.target]
  return <aside className="book tk-book">
    <h2>Quy Hư Đạo Quyển</h2>
    <div className="ledger"><strong>{complete}</strong> / 9 Tiểu Thế Giới</div>
    <progress max={4500000} value={worlds.reduce((s,w)=>s+w.exp,0)}/>
    <p>{seedNames[seed]}</p>
    {seed<3 && <small>Còn {(seed+1)*3-complete} giới tới {seedNames[seed+1]}</small>}
    <h3>{goal.caption}</h3>
    {goal.detail && <><p>{goal.detail}</p><small>{q.target===15?'Tích lũy riêng':item.steps[phaseOf(item.value,item.levels)]}</small></>}
    {w && <><p>Chủ đạo · {domains[w.primary]}</p><small>Bổ trợ · {w.support.map(n=>domains[n]).join(' và ')}</small></>}
    <h3>Thiên Đạo · Trật tự Cửu Giới</h3>
    {worldGroups.map((name,i)=><p key={name}>{name}<b>{view.links.slice(3*i,3*i+3).filter(Boolean).length} / 3</b></p>)}
    <h3>Đột phá · {fmt(reserve)} / 400.000</h3>
    {complete<9?<p>Kiến tạo đủ chín giới để Giới Chủng viên mãn và bắt đầu tích lũy.</p>:ready?
      q.unification?<p>Đã bước vào Triệu Pháp Quy Nhất</p>:<button className="vh-action" onClick={()=>select('unite')}>Sẵn Sàng Đột Phá Triệu Pháp Quy Nhất</button>:
      <button className="vh-action" disabled={q.target===15} onClick={()=>select(15)}>{q.target===15?'Đang tích lũy':'Tích lũy EXP đột phá'}</button>}
    {error && <p role="alert">{error}</p>}
  </aside>
}

export default function ThienKhai({q,select,initial:inside,vision,error,leave,open,path,tabs}){
  const view=heavens(q)
  const [intro,setIntro]=useState(()=>vision==='create' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const close=React.useCallback(()=>setIntro(false),[])
  const [review,setReview]=useState(0)
  useLayoutEffect(()=>setReview(0),[inside,path])
  const land=useRef(null)
  const last=useRef(null)
  useLayoutEffect(()=>{
    if(inside===null && last.current!==null){
      land.current.querySelector('[data-gate="'+last.current+'"]')?.focus()
      last.current=null
    }
  },[inside])
  return <>
    <main className={'land tk'+(path && inside===null?' divine-land':'')} ref={land} style={{'--void':'url("'+image('void')+'")'}}>
      {tabs}
      {inside!==null && review && path?<Legacy readOnly history={review===1} q={{...q,stage:2}} index={inside}
        info={currentGoal(q)} onBack={()=>setReview(0)}/>:
      inside!==null?<Interior review={setReview} index={inside} q={q} error={error} select={select} back={()=>{last.current=inside;leave()}}/>:path?<DivinePath q={q} stage={3} goal={currentGoal(q)} open={open}/>:<>
        <Atlas view={view} q={q} open={open}/>
        <div className="goal"><b>{currentGoal(q).caption}</b></div>
        <button className="tk-replay tk-film" onClick={()=>setIntro(true)}>Xem lại Khai Thiên</button>
      </>}
      {intro && <RealmFilm close={close}/>}
    </main>
    {path?<DivineBook q={q} stage={3} goal={currentGoal(q)} error={error}/>:<Scroll q={q} view={view} select={select} error={error}/>}
  </>
}
