import {DivineScene} from './DivineScene'
import {useRealmMotion} from './useRealmMotion'
import React,{useLayoutEffect,useRef,useState} from 'react'
import {gsap} from 'gsap'
import {useGSAP} from '@gsap/react'
import {allowed,costs,domains,fieldLevels,finalExp,greatCosts,greatNames,originLevels,originNames,
  powerThresholds,phaseOf,powers,regionCost,takeUnityFilm,unity,worldGroups,worldNames} from '../../lib/quyHu'
import {RealmFilm} from './ThienKhai'
import {art,spirits} from './VanHoa'

import './QuyNhat.css'

const files=import.meta.glob('../../assets/images/quy-nhat/*.webp',{eager:true,import:'default'})
const image=name=>files['../../assets/images/quy-nhat/'+name+'.webp']
const filmSource=name=>name==='cuu-gioi'
  ?new URL('../../assets/images/quy-nhat/cuu-gioi-hop-nhat.mp4',import.meta.url).href
  :new URL('../../assets/images/quy-nhat/van-phap.mp4',import.meta.url).href
const old=name=>new URL(`../../assets/images/thien-khai/${name}.webp`,import.meta.url).href
const fmt=n=>n.toLocaleString('vi-VN')
const films={'cuu-gioi':'Cửu Giới Quy Nguyên','van-phap':'Vạn Pháp Quy Nhất'}
const regionStages=['Sơ Khởi','Giao Dung','Hợp Nhất Hoàn Chỉnh']
const stories=[
  'Từ Hỗn Độn, Ngũ Hành kết thành địa mạch. Thái Hư mở ra khoảng trời đầu tiên.',
  'Tuế Nguyệt chảy qua Vạn Linh. Một cành khô trở lại mùa xuân, một kiếp người lại vào Luân Hồi.',
  'Nhân Quả kết thành định số. Giữa muôn ngả Túc Mệnh, vạn vật vẫn đi về Chung Yên.'
]
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const stageOf=n=>n===regionCost?2:n>0?1:0
function tasks(v){
  const d=v.divine
  const list=v.regions.map((value,i)=>({
    value,cap:regionCost,target:26+i,name:worldGroups[i]+' Đại Vực',
    step:regionStages[stageOf(value)],picture:image('land-'+(3*i+stageOf(value)))
  }))
  const n=v.complete?3:v.step
  list.push({name:'Đại Thế Giới',step:greatNames[n],target:29+n,value:v.great[n],cap:greatCosts[n],picture:image('great-'+n)})
  d.sources.forEach(({power},i)=>{
    const values=[d.exp[i],d.powers[i],d.fields[i],d.origins[i]]
    const caps=[costs[i],finalExp,fieldLevels[2],originLevels[2]]
    const level=[0,1,2].find(j=>values[j]<caps[j])??3
    const phase=Math.min(2,phaseOf(values[3],originLevels))
    const kind=['Thần Ngân','Thần Quyền','Thần Vực','Bản Nguyên'][level]
    const picture=power && image('source-'+power)
    list.push({power,level,name:powers[power]??('Tàng '+(i+1)+' · Lỗi nguồn'),kind,picture,step:level<3?'Bổ tu '+kind:originNames[phase],
      target:[10,16,21,33][level]+i,value:values[level],cap:caps[level]})
  })
  return list
}

const shapes=import.meta.glob('../../assets/images/quy-nhat/entities/*.webp',{eager:true,import:'default'})
const shape=id=>shapes['../../assets/images/quy-nhat/entities/'+id+'.webp']
const continents=['root','life','fate']
const sphere=['#f6b273','#7de4ab','#d09bfe']

function Region({i,value}){
  const phase=stageOf(value)
  return <span className="qn-mass" data-phase={phase} style={{'--glow':sphere[i],'--join':value/regionCost}}>
    {phase>0 && <img className="qn-crust" src={shape(continents[i])} alt=""/>}
    {phase===1 && <Currents/>}
    {phase<2 && [0,1,2].map(j=>
      <img key={j} className={'qn-shard shard-'+j} src={old('isle-'+(3*i+j))} alt={worldNames[3*i+j]}/>)}
  </span>
}

function Regions({items,open,view}){
  return <div className="qn-vault qn-sky" style={{'--sky':'url("'+old('void')+'")'}}>
    {items.slice(0,3).map(({value,name,step},i)=>
      <button key={i} className="qn-region" data-level={stageOf(value)} onClick={()=>open(i)}
        title={worldNames.slice(i*3,i*3+3).join(' · ')}>
        <Region i={i} value={value}/>
        <strong>{name}</strong><small>{step} · {Math.floor(100*value/regionCost)}%</small>
      </button>)}
    <div className="qn-heart"><img src={old('seed-3')} alt=""/>Bản Mệnh Giới Chủng
      <small>Viên Mãn · {view.count}/3 Đại Vực</small>
    </div>
  </div>
}

function Court({items,open}){
  return <div className="qn-vault qn-court" style={{'--sky':'url("'+old('divine')+'")'}}>
    {items.slice(4).map((item,i)=>!item.power?<button key={i} disabled>{item.name}</button>:
      <button key={i} style={{'--tone':spirits[item.power][0]}} onClick={()=>open(10+i)}>
        <span className="qn-seal" style={{'--echo':'url("'+item.picture+'")'}}><img src={art('seal-'+item.power)} alt=""/></span>
        <strong>{item.name}</strong><small>{item.value===item.cap?'Viên mãn':item.step} · {Math.floor(100*item.value/item.cap)}%</small>
      </button>)}
  </div>
}

function Cosmos({view}){
  const n=view.complete?3:view.step
  return <span className="qn-cosmos" data-cycle={n} data-whole={view.complete}>
    {n>0 && <img className="qn-planet" src={shape('cosmos')} alt="Đại Thế Giới"/>}
    {n<2 && continents.map(id=><img className={'qn-tier '+id} key={id} src={shape(id)} alt=""/>)}
    {n===0 && <Currents/>}
    {!view.complete && <img className="qn-seed" src={old('seed-3')} alt="Bản Mệnh Giới Chủng"/>}
    {n>=2 && <img className="qn-canopy" src={shape('mist')} alt=""/>}
  </span>
}

function Currents(){
  return <>{[0,1].map(i=><img key={i} className={'qn-stream stream-'+i} src={shape('current')} alt=""/>)}</>
}

function Universe({view,open}){
  return <div className="qn-vault qn-universe" style={{'--sky':'url("'+old('void')+'")'}}>
    <button onClick={()=>open(3)}>
      <Cosmos view={view}/>
      <strong>{view.complete?'Quy Hư Đại Viên Mãn':greatNames[view.step]}</strong>
      <small>Tiến vào Đại Thế Giới</small>
    </button>
  </div>
}

function Interior({index,item,v,worlds,goal,select,q}){
  const [focus,setFocus]=useState(null)
  const great=index===3
  const divine=Boolean(item.power)
  const local=great?worlds:worlds.slice(3*index,3*index+3)
  const w=worlds[focus]
  const pair=w?.support
  const title=v.complete && great?'Quy Hư Đại Viên Mãn':item.step
  const phase=divine?item.level===3?Math.min(2,phaseOf(item.value,originLevels)):-1:great?v.complete?4:v.step:stageOf(item.value)
  const hue=divine?spirits[item.power][0]:sphere[index] || '#f7d99f'
  const ref=useRef(null)
  const tier=divine?item.level+1:0
  const step=!divine?0:tier===4?phase+1:tier===1?Math.min(3,1+Math.floor(item.value*3/item.cap)):
    phaseOf(item.value,tier===2?powerThresholds:fieldLevels)
  useRealmMotion(ref,divine?['','seal','power','province','origin'][tier]:null,item.power,step)
  return <section ref={ref} className="qn-beyond"  style={{'--tone':hue,'--accent':hue}} data-domain={divine?'divine':great?'cosmos':continents[index]} data-step={phase}>
    <div className="qn-depth" data-power={item.power}>
      {divine?<DivineScene power={item.power} stage={tier} phase={step} progress={item.value/item.cap}
        seal={art('seal-'+item.power)} world={art('world-'+item.power)} province={old('province-'+item.power)} source={item.picture}/>:<>
      <img className="qn-art" src={item.picture} alt={item.name+' · '+item.step}/>
      <div className="qn-distance"/>
      <img className="qn-mist" src={shape('mist')} alt=""/>
      <img className="qn-wing" src={shape('ledge')} alt=""/>
      <img className="qn-near" src={shape('mist')} alt=""/>
      </>}
    </div>
    <div className="qn-caption">
      <h2>{title}</h2>
      {index<3 && <p>{stories[index]}</p>}
      {divine && <p>{v.divine.sources[index-10].name} · {item.name}</p>}
      {great && <p>{v.complete?'Giới Chủng đã dung nhập thiên địa.':'Bản Mệnh Giới Chủng · Đang dung hợp'}</p>}
      {item===goal?<small>Đang tu luyện · {fmt(item.value)} / {fmt(item.cap)} EXP</small>:allowed(q,item.target) &&
        <button className="vh-action" onClick={()=>select(item.target)}>Tu luyện {item.step}</button>}
    </div>
    {!divine?<div className="qn-laws">
      <div>{local.map(({id})=><button key={id} aria-pressed={focus===id} onClick={()=>setFocus(focus===id?null:id)}>
        {worldNames[id]}</button>)}</div>
      {w?<p>{domains[w.primary]} chủ đạo · {pair.map(id=>domains[id]).join(' và ')} bổ trợ</p>:
        <small>Chọn một giới để xem pháp tắc đã dung nhập</small>}
    </div>:item.level===3 && <div className="qn-steps">{originNames.map((s,i)=>
      <span key={s} data-earned={item.value>=originLevels[i]}>{s}<small>{fmt(originLevels[i])}</small></span>)}</div>}
  </section>
}

function Book({v,path,items,goal,open,error}){
  const completed=v.eligible
  return <aside className="book qn-book">
    <h2>Quy Hư Đạo Quyển</h2>
    <div className="ledger"><strong>{path?v.finished:v.count}</strong>{path?' / 5 Bản Nguyên':' / 3 Đại Vực'}</div>
    <progress value={path?sum(v.divine.origins):sum(v.regions)+sum(v.great)} max={path?2750000:5500000}/>
    <h3>Mục tiêu tu luyện</h3>
    {goal?<><p>{goal.name} · {goal.step}</p><p>{fmt(goal.value)} / {fmt(goal.cap)} EXP</p></>:<p>Chọn mục tiêu trong nội cảnh</p>}
    {error && <p role="alert">{error}</p>}
    <h3>{path?'Ngũ Quyền':'Cửu Giới Quy Nguyên'}</h3>
    {(path?items.slice(4):items.slice(0,3)).map((item,i)=>
      <button className="qn-link" disabled={path&&!item.power} key={i} onClick={()=>open(path?10+i:i)}>
        <b>{Math.floor(item.value*100/item.cap)}%</b>{item.name}
        <small>{item.step}</small>
      </button>)}
    {!path && <>
      <h3>Đại Thế Giới</h3>
      {greatNames.map((s,i)=><p key={s}><b>{v.great[i]===greatCosts[i]?'Đã thành':fmt(v.great[i])}</b>{s}</p>)}
      {v.count===3?<button onClick={()=>open(3)}>Vào Đại Thế Giới</button>:<small>Hợp nhất đủ Tam Đại Vực để mở.</small>}
    </>}
    {v.complete && <>
      <h3>Quy Hư Đại Viên Mãn</h3>
      <p>Giới Chủng đã dung nhập Đại Thế Giới.</p>
      <p>Tiên Đạo <b>Đủ điều kiện</b></p>
      <p>Thần Đạo <b>{completed.god?'Đủ điều kiện':'Chưa đủ'}</b></p>
      <p>Tiên Thần Đồng Tu <b>{completed.dualFoundation?'Đủ nền tảng':'Chưa đủ'}</b></p>
      <small>Nhất Ngã, Lưỡng Thân, Song Đạo · Chờ Tiên Thần Phân Ly.</small>
    </>}
  </aside>
}

export default function QuyNhat({q,profile,owner,initialFilm,inside,open,path,tabs,select,error}){
  const v=unity(q)
  const items=tasks(v)
  const goal=allowed(q,q.target)?items.find(item=>item.target===q.target):null
  const great=inside===3 || !path && inside===null && v.count===3
  const index=inside
  const item=items[index>=10?index-6:index]
  const [film,setFilm]=useState(null)
  const close=React.useCallback(()=>setFilm(null),[])
  const root=useRef(null)
  useLayoutEffect(()=>{
    const name=profile?takeUnityFilm(profile,owner,q):Object.hasOwn(films,initialFilm)?initialFilm:null
    if(name && !matchMedia('(prefers-reduced-motion: reduce)').matches)setFilm(name)
  },[profile,owner,q,initialFilm])
  const state=items.map(t=>t.step+(t.value===t.cap?'!':'')).join('/')
  useGSAP(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const scene=root.current
    const tl=gsap.timeline({defaults:{ease:'power3.out',duration:1}})
    function appear(selector,from,at=0){
      const targets=scene.querySelectorAll(selector)
      if(targets.length)tl.from(targets,{...from,clearProps:'transform,opacity'},at)
    }
    appear('.qn-shard',{xPercent:i=>[ -28,0,28 ][i%3],yPercent:i=>[12,-14,12][i%3],opacity:0,stagger:.045})
    appear('.qn-crust,.qn-planet',{yPercent:7,opacity:0,duration:1.5},.18)
    appear('.qn-tier',{xPercent:i=>[0,-28,28][i],yPercent:i=>i?14:-16,opacity:0,duration:1.7})
    appear('.qn-heart,.qn-seed',{opacity:0,scale:.8},.12)
    appear('.qn-seal',{opacity:0,stagger:.07})
    appear('.stream-0',{xPercent:-25,opacity:0,duration:1.5})
    appear('.stream-1',{xPercent:25,opacity:0,duration:1.5})
    appear('.qn-mist,.qn-canopy',{xPercent:-11,opacity:0,duration:3.6})
    appear('.qn-near',{xPercent:12,opacity:0,duration:3.2})
    appear('.qn-wing',{yPercent:10,duration:1.55})
    const stage=scene.querySelector('.qn-depth')
    if(stage?.dataset.power)return
    if(!stage || !matchMedia('(pointer:fine)').matches)return
    const layers=Array.from(stage.querySelectorAll('.qn-wing,.qn-near'),(node,i)=>{
      return {move:gsap.quickTo(node,'x',{duration:.85,ease:'power2.out'}),depth:[19,12][i]}
    })
    const glide=event=>{
      const rect=stage.getBoundingClientRect()
      const bias=event.type==='pointerleave'?0:(event.clientX-rect.left)/rect.width-.5
      layers.forEach(({move,depth})=>move(-bias*depth))
    }
    stage.addEventListener('pointermove',glide)
    stage.addEventListener('pointerleave',glide)
    return ()=>{
      stage.removeEventListener('pointermove',glide)
      stage.removeEventListener('pointerleave',glide)
    }
  },{scope:root,dependencies:[inside,path,state],revertOnUpdate:true})
  useLayoutEffect(()=>{
    root.current.scrollTop=0
    if(inside!==null)root.current.scrollIntoView({block:'nearest',behavior:'instant'})
  },[inside,path])
  const worlds=q.bodies.origin.orthodox.worlds
  return <>
    <main className="land qn" ref={root} onKeyDown={e=>{if(e.key==='Escape'&&!film)open(null)}}>
      {tabs}
      {inside===null?great?<Universe view={v} open={open}/>:path?<Court items={items} open={open}/>:<Regions items={items} view={v} open={open}/>:<>
        {inside!==null && <nav className="qn-nav"><button onClick={()=>open(null)}>← {path?'Ngũ Quyền':'Đại cảnh'}</button>
          <span>{item.name}</span></nav>}
        <Interior key={index} index={index} item={item} v={v} worlds={worlds} goal={goal} select={select} q={q}/>
      </>}
      <div className="qn-foot">
        {goal && <p>Đang tu luyện · {goal.name} · {goal.step}</p>}
        {v.count===3 && <button onClick={()=>setFilm('cuu-gioi')}>Xem lại Cửu Giới Quy Nguyên</button>}
        {v.complete && <button onClick={()=>setFilm('van-phap')}>Xem lại Vạn Pháp Quy Nhất</button>}
      </div>
      {film && <RealmFilm title={films[film]} src={filmSource(film)} poster={image(film)} close={close}/>}
    </main>
    <Book v={v} path={path} items={items} goal={goal} open={open} error={error}/>
  </>
}
