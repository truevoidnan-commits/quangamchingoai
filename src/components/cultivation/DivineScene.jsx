import {byPower} from '../../lib/divineRegistry'
import React,{useLayoutEffect,useRef} from 'react'
import {paintJourney} from './divineMotion'

export function DivineScene({power,stage,phase,seal,world,province,source,progress}){
  const ref=useRef(null)
  const [failure,setFailure]=React.useState(null)
  const identity=[power,stage,phase].join('/')

  const layers=stage===1?[seal]:stage===2?[seal,world]:stage===3?[world,province]:[province,source]
  useLayoutEffect(()=>{
    const root=ref.current
    const canvas=root.querySelector('canvas')
    const images=Array.from(root.querySelectorAll('img'))
    let disposed=false
    const draw=()=>{
      if(disposed||images.length!==layers.length||!byPower.has(power)||!images.every(im=>im.complete&&im.naturalWidth))return
      const width=Math.min(1800,Math.ceil(root.clientWidth*devicePixelRatio))
      if(!width)return
      if(root.dataset.ready && canvas.width===width)return
      canvas.width=width
      canvas.height=Math.round(width*9/16)
      canvas.renderFrame=paintJourney(canvas,images,power,stage,phase)
      canvas.renderFrame(canvas.clock)
      root.dataset.ready='true'
    }
    const observer=new ResizeObserver(draw)
    observer.observe(root)
    images.forEach(im=>im.addEventListener('load',draw))
    draw()
    return ()=>{
      disposed=true
      observer.disconnect()
      images.forEach(im=>im.removeEventListener('load',draw))
      delete root.dataset.ready
      delete canvas.renderFrame
      canvas.width=0
    }
  },[stage,phase,power,seal,world,province,source])
  const unavailable=!byPower.has(power)||layers.some(x=>!x)||failure===identity
  return <>
    {unavailable && <p role="status">Không tải được nội cảnh {byPower.get(power)?.name}. Tiến độ được giữ nguyên.</p>}
    <div ref={ref} className="dj-scene" data-stage={stage} data-phase={phase} aria-hidden="true">
    {!unavailable && layers.map((src,i)=><img hidden key={i} onError={()=>setFailure(identity)} src={src} alt=""/>)}
    <canvas data-progress={progress??1}/>
  </div></>
}
