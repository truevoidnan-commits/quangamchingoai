import {byPower} from '../../lib/divineRegistry'
import React from 'react'
import {costs,finalExp,powers,fieldLevels,allowed} from '../../lib/quyHu'
import {art,Seal,spirits} from './VanHoa'
const province=id=>new URL(`../../assets/images/thien-khai/province-${id}.webp`,import.meta.url).href
import './DivinePath.css'

const titles=['Thần Ngân','Thần Quyền','Thần Vực']
const fmt=n=>n.toLocaleString('vi-VN')
function tracks(q,stage){
  const d=q.bodies.origin.divine
  return d.sources.map(({power},i)=>{
    const values=[d.exp[i],d.powers?.[i],d.fields?.[i]]
    const caps=[costs[i],finalExp,fieldLevels.at(-1)]
    const level=Math.min(stage-1,values[0]<caps[0]?0:values[1]<caps[1]?1:2)
    const value=values[level],cap=caps[level]
    const active=allowed(q,q.target) && [10+i,16+i,21+i].includes(q.target)
    return {power,active,value,cap,values,caps,level,pct:Math.floor(value*100/cap)}
  })
}

export function DivinePath({q,stage,goal,open}){
  return <>
    <div className="divine-court" data-tier={stage}>
      {tracks(q,stage).map(({power,active,value,pct,level},i)=>{
        const meta=byPower.get(power)
        if(!meta)return <button disabled key={i} data-entry={10+i}><strong>Tàng {i+1} · Lỗi nguồn</strong></button>
        const vista=stage===3||meta.backdrop===meta.assets[2]?province(power):art(meta.backdrop)
        return <button key={i} data-entry={10+i} data-gate={10+i} aria-pressed={active}
          data-state={pct===100?'full':value?'partial':'empty'} onClick={()=>open(10+i)}
          style={{'--amount':pct+'%','--light':spirits[power][0],'--vista':'url("'+vista+'")'}}>
          {stage===3?<span className="dj-province"/>:<Seal power={power} pct={pct}/>}
          <strong>{powers[power]}</strong>
          <small>{level<stage-1?titles[level]:pct===100?'Viên mãn':value?'Diễn hóa':'Chưa mở'} · {pct}%</small>
        </button>
      })}
    </div>
    <div className="goal" aria-live="polite"><b>{goal.caption}</b></div>
  </>
}

export function DivineBook({q,stage,goal,error}){
  const entries=tracks(q,stage)
  return <aside className="book divine-book">
    <h2>Quy Hư Đạo Quyển</h2>
    <h3>{goal.caption}</h3><p>{goal.detail}</p>
    {titles.slice(0,stage).map((name,j)=><p key={j}>{name}
      <b>{entries.filter(e=>e.values[j]===e.caps[j]).length} / 5</b></p>)}
    {entries.map(({power,active,value,cap,level},i)=><section key={i}>
      <h3>{powers[power]??('Tàng '+(i+1)+' · Lỗi nguồn')}{active?' · Đang tu luyện':''}</h3>
      <p>{titles[level]}<b>{fmt(value)} / {fmt(cap)}</b></p>
      <progress value={value} max={cap}/>
      {level<stage-1 && <small>Còn {fmt(cap-value)} EXP để mở {titles[level+1]}</small>}
    </section>)}
    {error && <p role="alert">{error}</p>}
  </aside>
}
