import {journeyMotion} from './divineMotion'
import {createScene} from './worldMotion'
import {useRef,useState} from 'react'
import {gsap} from 'gsap'
import {useGSAP} from '@gsap/react'

gsap.registerPlugin(useGSAP)

// Only the entrance moves the projection. The stable figure is never stretched.
const origins = [
  {y:-35}, {rotation:-12,scale:.74}, {x:-70}, {y:32,scale:.87},
  {y:-48,scale:1.12}, {x:28,y:-30}, {x:-44,y:15}, {y:48,scale:.8},
  {scale:1.25}, {x:48}, {scale:.63,y:24}
]

function manifestation(tl,find,index) {
  tl.fromTo(find('.vh-orbit'),{autoAlpha:0,scale:.5,rotation:-42},
    {autoAlpha:.8,scale:.96,rotation:-10,duration:.68},.46)
    .to(find('.vh-orbit'),{autoAlpha:0,rotation:10,scale:1.16,duration:.79},1.14)
    .from(find('.vh-figure'),{...origins[index],opacity:0,duration:1.35},.81)
  if(index===5) {
    tl.fromTo(find('.fate-threads path'),{strokeDashoffset:1,opacity:0},
      {strokeDashoffset:0,opacity:.86,stagger:.085,duration:1.23,ease:'sine.inOut'},0)
      .fromTo(find('.fate-veil'),{opacity:1},{opacity:0,duration:.36,ease:'sine.inOut'},1.94)
  }
  const echoes=find('.vh-projection')
  if(echoes.length) tl.from(echoes,{x:i=>i?85:-85,opacity:0,stagger:.18,duration:1.2},.54)
  const witness=find('.vh-witness')
  if(witness.length) tl.from(witness,{y:index%2?26:-16,opacity:.1,duration:1.15},.2)
}

function fusion(tl,find) {
  tl.from(find('.vh-figure'),{x:i=>i?94:-94,opacity:0,stagger:.16,duration:1.55},.1)
    .from(find('.vh-half'),{opacity:0,duration:1.4},.3)
}

function breakthrough(tl,find) {
  manifestation(tl,find,10)
  const words=find('strong')
  if(words.length) words.forEach((word,i)=>{
    tl.fromTo(word,{autoAlpha:0},{autoAlpha:1,duration:.28},i*.92)
      .to(word,{autoAlpha:0,duration:.21},i*.92+.71)
  })
}

function ambient(find,phase) {
  const idle=gsap.timeline({paused:true,repeat:-1,yoyo:true})
  const body=find('.vh-figure')
  if(body.length) idle.to(body,{y:-5,opacity:phase===3?.79:.94,duration:4.6,ease:'sine.inOut'},0)
  const threads=find('.fate-threads path')
  if(threads.length) idle.to(threads,{rotation:i=>i%2?1.8:-1.6,svgOrigin:'57 37',
    opacity:.38,stagger:.23,duration:3.6,ease:'sine.inOut'},0)
  idle.to(find('.vh-dust i'),{y:-12,opacity:.2,stagger:.13,duration:3.2,ease:'sine.inOut'},0)
  return idle
}

export function useRealmMotion(scope,kind,index,phase,preview) {
  const main=useRef(null)
  const [playing,setPlaying]=useState(false)
  const [replay,setReplay]=useState(0)
  useGSAP(()=>{
    if(!kind) return
    const root=scope.current
    const find=gsap.utils.selector(root)
    const media=gsap.matchMedia()
    media.add({all:'all',reduce:'(prefers-reduced-motion: reduce)'},ctx=>{
      const reduced=ctx.conditions.reduce || preview==='reduce'
      const still=!replay && ['circle','fade','end'].includes(preview)
      const divine=['seal','power','province','origin'].includes(kind)
      let idle=divine||['birth','world'].includes(kind)?null:ambient(find,phase)
      const tl=gsap.timeline({paused:true,defaults:{ease:'power2.out'}})
      main.current=tl
      const visibility=()=>{
        if(document.hidden){tl.pause();idle?.pause()}
        else if(!still && !reduced){
          if(tl.progress()<1) tl.play()
          else idle?.play()
        }
      }
      if(!divine && kind!=='world') tl.from(find('.vh-dust i'),{x:i=>Math.cos(i*2)*52,y:i=>Math.sin(i*2)*56,
        opacity:0,stagger:.035,duration:.76},0)
      if(divine){
        const clock=journeyMotion(tl,find)
        if(!reduced && !still && phase<3){
          const canvas=find('.dj-scene canvas')[0]
          let last=0
          idle=gsap.to(clock,{idle:1,duration:14,ease:'none',repeat:-1,paused:true,onUpdate:()=>{
            const now=performance.now()
            if(now-last>=50){canvas.renderFrame?.(clock);last=now}
          }})
        }
      }else if(['seed','world'].includes(kind)) createScene(tl,find,kind,phase)
      else if(kind==='birth'||kind==='core') breakthrough(tl,find)
      else if(kind==='union') fusion(tl,find)
      else manifestation(tl,find,index)
      tl.to({}, {duration:.3})
      tl.eventCallback('onComplete',()=>{
        root.dataset.motion='settled'
        setPlaying(false)
        if(!document.hidden && !reduced && !still) idle?.play()
      })
      root.dataset.motion='entering'
      setPlaying((!reduced || kind==='birth') && !still)
      if(reduced && kind==='birth') {
        tl.seek(2.25)
        gsap.delayedCall(1,()=>tl.progress(1))
      } else if(reduced || still) {
        tl.seek(!reduced && preview==='circle'?1.1:!reduced && preview==='fade'?1.49:tl.duration(),false)
        if(tl.progress()<1) root.dataset.motion='still'
      } else {
        document.addEventListener('visibilitychange',visibility)
        visibility()
      }
      return ()=>{
        document.removeEventListener('visibilitychange',visibility)
        main.current=null
      }
    })
    return ()=>media.revert()
  },{scope,dependencies:[kind,index,phase,replay,preview],revertOnUpdate:true})
  return {playing,control:()=>playing?main.current?.progress(1):setReplay(n=>n+1)}
}
