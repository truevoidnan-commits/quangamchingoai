const {abs,sin,cos,atan2,hypot,PI,floor}=Math
const tau=PI*2
const clamp=x=>Math.min(1,Math.max(0,x))
const noise=i=>{const r=sin(i*126.71+31.7)*43758.54;return r-floor(r)}

// The first function orders the deposition of pigment. The second describes
// paths through the local material, in coordinates relative to its source.
export const motifs={
  hong_mong: {
    front:(x,y)=>abs(x-.12*sin(9*y))+.32*(y+1),
    path:(u,a,s)=>[s*a*(1-u)*.82+.09*sin(12*u),.78-1.55*u+.1*cos(a*8)]
  },
  sang_the:{
    front:(x,y)=>abs(y+.1*cos(4*x))+.18*abs(x),
    path:(u,a,s)=>[(a-.5)*u*2.6,s*(u*u*.87+.04*sin(8*u+a*5))]
  },
  tien_ma:{
    front:(x,y)=>abs(x+.32*sin(y*4))+.28*(1-y),
    path:(u,a,s)=>[s*((u-.5)*1.9+.3*cos(6*u)),s*(sin(u*6)*.48+a*.4)]
  },
  am_duong:{
    front:(x,y,r,a)=>abs(sin(a+r*3))*.34+r*.55,
    path:(u,a,s)=>[s*(.25+a*.58)*cos(u*PI),s*(.43+a*.32)*sin(u*PI)-s*.29]
  },
  tieu_dao:{
    front:(x,y)=>abs(y+.5*x*x-.23)+.22*abs(x),
    path:(u,a,s)=>[s*u*1.52,.41-u*u*a-.27*sin(5*u)]
  },
  vo_thuong:{
    front:(x,y)=>abs(x)*.74+(y+1)*.3+.11*abs(sin(13*x)),
    path:(u,a,s)=>[s*a*1.44*(1-u),.81-u*(.7+a)+.18*abs(a-.45)]
  },
  van_menh:{
    front:(x,y)=>abs(x-.38*sin(4*y))*(1.1-y*.55)+.25*(y+1),
    path:(u,a,s)=>[s*a*(1-u)**2*1.7+.25*sin(u*6),.8-1.62*u]
  },
  nhan_qua:{
    front:(x,y)=>Math.min(hypot(x+.38,y),.28+hypot(x-.38,y)),
    path:(u,a,s)=>[(u<.5?-.38:.38)+cos(tau*a)*(u%.5),s*sin(tau*a)*(u%.5)]
  },
  thien_menh:{
    front:(x,y)=>abs(x)+.08*floor((y+1)*6)+.04*sin(32*x),
    path:(u,a,s)=>[s*(.08+floor(a*9)*.106),1.65*u-.82+.06*sin(PI*u)]
  },
  thai_co:{
    front:(x,y)=>floor(6*(1-y+abs(.25*sin(5*x))))/8+.2*abs(x),
    path:(u,a,s)=>[s*(a+.04*sin(u*11)),.82-u*(1.6-.76*a)]
  },
  cam_ky:{
    front:(x,y)=>Math.max(abs(x+.13*y),abs(y))+.16*cos(14*y),
    path:(u,a,s)=>[s*(1.4-Math.min(.83,u*1.4)),(a-.5)*1.6*(1-.31*u)]
  },
  phe_than:{
    front:(x,y,r,a)=>1-r*.49+.13*cos(5*a+r*7),
    path:(u,a,s)=>[(1-u)*1.42*cos(8*u+tau*a),(1-u)*sin(8*u+tau*a)+.23*u]
  },
  thien_ma:{
    front:(x,y)=>.6*(1-y)+.14*cos(14*x+y*6)+.07*sin(x*31-y*9),
    path:(u,a,s)=>[s*(a+.15*sin(11*u+a*4))*u,.83-1.68*u]
  },
  dao_menh:{
    front:(x,y)=>abs(x-.24*sin(y*5))+.28*floor((1-y)*3),
    path:(u,a,s)=>[.28*sin(8*u)+s*a*u*.52,.78-1.58*u+.04*floor(7*u)]
  },
  ngu_hanh:{
    front:(x,y,r,a)=>.61*r+.21*sin(5*a+4*r),
    path:(u,a,s)=>{const p=tau*(floor(a*5)+u)/5,r=.78-.38*sin(PI*u)+.06*s;return [r*cos(p),r*sin(p)]}
  },
  mac_sat:{
    front:(x,y)=>.5*(1+x)+.14*sin(11*y+x*4)+.09*cos(22*y),
    path:(u,a,s)=>[1.25-2.5*u,s*a*.86+.08*cos(5*u+a*4)]
  },
  thien_khuynh:{
    front:(x,y)=>.52*(1+y+.46*x)+.06*floor((x+1)*6),
    path:(u,a,s)=>[s*a*1.22-.24*u,.97*u*u-.64-s*.39*a]
  },
  tam_sinh:{
    front:(x,y)=>abs(x-Math.round(x*1.65)/1.65)+.19*(1+y)+.12*abs(x),
    path:(u,a,s)=>[(floor(a*3)-1)*.71*(1-u)+s*.07*sin(tau*u),.83-1.6*u]
  },
  tran_nguc:{
    front:(x,y)=>1-Math.max(abs(x),abs(y))+.06*floor(7*y),
    path:(u,a,s)=>[s*1.38*(1-u),.24*floor(a*7)-.8+u*.18]
  },
  thai_so:{
    front:(x,y,r,a)=>r+.18*cos(3*a)*r,
    path:(u,a,s)=>[s*.67*a*sin(PI*u),.28*cos(PI*u)-u*.53]
  },
  tien_thien:{
    // The seam forks around the hollow in the jade and reconnects at the tip.
    front:(x,y,r,a,stage)=>{
      if(stage===4)return .54*r+.65*abs(y-.72*x+.12*sin(5*x))
      if(stage===3)return .45*abs(y+.22*sin(5*x))+.42*abs(x)+.08*sin(12*y+4*x)
      const rib=.39*sin(PI*clamp(.5-y*.56))
      return .47*(1-y)+.69*abs(abs(x)-rib)+.06*sin(15*(y+abs(x)))
    },
    path:(u,a,s)=>[s*(.32+.24*a)*sin(PI*u)**1.6,.87-1.74*u]
  },
  tha_hoa:{
    // A single current branches into scales and plumage, then narrows to a stroke.
    front:(x,y,r,a,stage)=>{
      const flow=x+.43*sin(3.8*y)+.58*y
      if(stage===4)return .74*abs(flow)+.27*(1-abs(y))
      if(stage===3)return .45*(x+1)+.29*abs(y-.24*sin(6*x))
      return .42*(1-y)+.44*abs(flow)+.08*cos(14*x+7*y)
    },
    path:(u,a,s)=>[.94*(u-.5)+.34*sin(PI*2*u)+s*a*.21*sin(PI*u),.83-1.66*u]
  },
  nghich_menh:{
    front:(x,y)=>abs(x-.5*abs(y)+.1)+.24*(1+y),
    path:(u,a,s)=>[s*a*.25+1.46*abs(u-.54)-.42,.84-1.75*u+.2*a]
  },
  dong_chan:{
    front:(x,y)=>abs(y)*.73+x*x*.41+.09*sin(17*x),
    path:(u,a,s)=>[2.34*(u-.5),s*sin(PI*u)*a*.48]
  },
  cuu_kiep:{
    front:(x,y)=>floor((1-y)*4.5)/9+.2*abs(x),
    path:(u,a,s)=>[s*(1-u)*(.51+a*.77),.73-floor(9*a)*.18-.18*u]
  },
  kinh_tuong:{
    front:(x,y)=>abs(y+.04*sin(16*x))+.27*abs(x),
    path:(u,a,s)=>[s*(a+.09*sin(u*19)*(1-u)),.73-1.46*u]
  },
  tue_nguyet:{
    front:(x,y,r)=>.63*(x+1)+.13*sin(19*r),
    path:(u,a,s)=>[1.23*(u-a)+.22*sin(12*u+a*5),1.7*u-.83+s*.09*cos(16*u)]
  },
  hac_huyet:{
    front:(x,y)=>abs(x-.22*sin(7*y)-.07*sin(21*y))+.32*(1+y),
    path:(u,a,s)=>[s*a*u*1.18+.16*sin(10*u+a*8)+.05*cos(35*u),1.6*u-.72]
  },
  kiep_viem:{
    front:(x,y,r,a)=>.68*r+.21*abs(sin(8*a+sin(24*r))),
    path:(u,a,s)=>[u*1.34*cos(tau*a)+s*.04*sin(39*u),u*sin(tau*a)-.23*u*u+.04*cos(53*u)]
  },
  luan_hoi:{
    // The two streams cross beneath the bridge, then diverge towards the gates.
    front:(x,y)=>abs(x-.22*sin(5*y+.6))+.18*(1-y)+.035*cos(11*y),
    path:(t,a,s)=>{
      const flow=s>0?t:1-t
      const y=.93-1.84*flow
      const branch=.26*sin(PI*(flow*2-.35))
      const x=.29*sin(y*5+.6)+s*branch+(a-.5)*(.12+.33*abs(y))
      return [x,y]
    }
  },
  hu_vo:{
    front:(x,y,r)=>1.2-r*.84+.06*sin(16*x+7*y),
    path:(t,a,s)=>[s*a*(1-t)+sin(16*t+a*21)*.03,.95-1.24*t-a*.43]
  },
  thoi_khong:{
    front:(x,y)=>.23*abs(floor(x*4+.5))+.37*abs(y)+.09*sin(y*7),
    path:(t,a,s)=>[(floor(a*9)-4)*.21+.06*sin(PI*t),s*(1.8*t-.9)]
  },
  than_the:{
    front:(x,y)=>.5+.44*y+.25*abs(x)+.12*sin(15*y+5*x),
    path:(t,a,s)=>[s*(1-t*.87)*(.81+.26*cos(a*13)),a*1.52-.78+.16*cos(3*PI*t)]
  },
  tran_phap:{
    front:(x,y)=>.79*abs(y+.26*sin(x*4))+.31*abs(x),
    path:(t,a,s)=>{const b=t*tau;return [(a+.27)*cos(b),(.08+a*.38)*sin(b)-.23*cos(b)]}
  },
  tao_hoa:{
    front:(x,y,r,b)=>.45+.43*y+.39*abs(x)-.11*cos(b*7),
    path:(t,a,s)=>[s*t*(.15+a*.67)+.045*sin(8*t),.84-t*(1.65-.63*a)]
  },
  thai_duong:{
    front:(x,y)=>.47+.43*y+.12*sin(15*x+3*y)+.18*abs(x),
    path:(t,a,s)=>[s*(.12+a*.82)*(1-t*.54)+.05*sin(11*t+18*a),.86-1.72*t]
  },
  hoang_tuyen:{
    front:(x,y)=>.66*abs(x-.31*sin(y*4))+.27*(1+y),
    path:(t,a,s)=>[.4*sin(t*8)+s*a*.27,1-2*t]
  },
  loi_dinh:{
    front:(x,y)=>.36*(y+1)+.58*abs(x+.29*y+.09*sin(y*23)),
    path:(t,a,s)=>[.27-.55*t+.05*sin(43*t)+s*a*Math.max(0,t-.28)*.8,1.8*t-.9]
  },
  thien_dao:{
    front:(x,y)=>.18*floor(abs(x)*5)+.31*abs(y)+.12,
    path:(t,a,s)=>[s*(.98-.78*t),Math.round((a-.5)*8)/5+(a-.5)*(1-t)*sin(PI*t)]
  },

  ma_dao:{
    front:(x,y)=>abs(y)*1.6/Math.max(.27,1.12-x*x*.72)+x*x*.54,
    path:(t,a,s)=>[s*(1-t)*.88,(a-.5)*sin(PI*t)*.51+sin(t*9)*.018]
  },
  hon_don:{
    front:(x,y,r,angle)=>r*.83+.17*sin(angle*4+r*14),
    path:(t,a,s)=>{const b=a*tau+5*t*s;return [cos(b)*(1-t),sin(b)*(1-t)*.74]}
  },
  kiem_dao:{
    front:(x,y)=>abs(x)*1.13+y*.23,
    path:(t,a,s)=>[s*(.015+a*.49*t*t),t*1.55-.7]
  },
}
const make=(w,h)=>{
  const node=document.createElement('canvas')
  node.width=w
  node.height=h
  return node.getContext('2d')
}

// Bake the material boundaries once. Only the alpha channel changes during a stroke.
function inkMask(motif,stage,art){
  const ctx=make(320,180)
  const pixels=ctx.createImageData(320,180)
  const order=new Float32Array(320*180)
  for(let i=0;i<order.length;i++){
    const x=(i%320-160)/160,y=(floor(i/320)-90)/90
    const grain=.038*sin(x*34+sin(y*22)*2)+.017*cos(y*57+x*13)+.024*noise(i)
    const u=stage<3?x*1.67:x
    const v=stage===4?y+.32:y
    const r=hypot(u,v)
    const distance=motif.front(u,v,r,atan2(v,u))+grain
    order[i]=stage===4?Math.max(.03,distance*.83):distance
  }
  // Calibrate the visible area using the actual seal silhouette. A blade and
  // a hollow wheel have very different amounts of ink near their centres.
  ctx.drawImage(art,0,0,320,180)
  const alpha=ctx.getImageData(0,0,320,180).data
  const occupied=order.filter((_,i)=>alpha[i*4+3]>80).sort()
  const threshold=f=>occupied[Math.floor(f*(occupied.length-1))]+.13
  const levels=stage===1?[.16,.54]:stage===2?[.24,.65]:stage===3?[.37,.73]:[.16,.51]
  const marks=[occupied[0]-.04,...levels.map(threshold),occupied.at(-1)+.36]
  function mask(extent){
    for(let i=0;i<order.length;i++)pixels.data[i*4+3]=(extent-order[i])*920
    ctx.putImageData(pixels,0,0)
    return ctx.canvas
  }
  return {mask,marks}
}

function cover(ctx,img,square){
  const {width:w,height:h}=ctx.canvas
  const scale=square?h/img.height:Math.max(w/img.width,h/img.height)
  const width=img.width*scale
  ctx.drawImage(img,(w-width)/2,0,width,img.height*scale)
  if(square){
    const edge=ctx.createLinearGradient((w-h)/2,0,(w+h)/2,0)
    for(const [p,c] of [[0,'transparent'],[.19,'black'],[.81,'black'],[1,'transparent']])edge.addColorStop(p,c)
    ctx.globalCompositeOperation='destination-in'
    ctx.fillStyle=edge
    ctx.fillRect(0,0,w,h)
    ctx.globalCompositeOperation='source-over'
  }
}

export function paintJourney(canvas,images,power,stage,phase){
  const ctx=canvas.getContext('2d')
  const {width:w,height:h}=canvas
  const motif=Object.hasOwn(motifs,power) && motifs[power]
  if(!motif || !images.length)return ()=>{}
  const tint=getComputedStyle(canvas).getPropertyValue('--accent').trim()||'#fff2c5'
  const base=make(w,h),paint=make(w,h)
  if(stage===2)base.drawImage(images[0],(w-h*.63)/2,h*.185,h*.63,h*.63)
  if(stage>=3)cover(base,images[0],stage===3)
  if(stage===1)paint.drawImage(images[0],(w-h*.79)/2,h*.105,h*.79,h*.79)
  else cover(paint,images[1],stage===2)
  if(motif===motifs.tien_thien || motif===motifs.tha_hoa)return traceMaterial(ctx,base.canvas,paint.canvas,motif,stage,phase)
  const blend=make(w,h)
  const {marks,mask}=inkMask(motif,stage,paint.canvas)
  const end=marks[phase],start=marks[Math.max(0,phase-1)]
  let previous=-1
  return ({t=1,idle=0}={})=>{
    const value=stage===1?Number(canvas.dataset.progress):1
    const carve=stage===1&&phase<3?.72+.28*clamp(value*3-phase+1):1
    const extent=start+(end-start)*t*carve
    if(previous!==extent){
      previous=extent
      blend.clearRect(0,0,w,h)
      blend.globalAlpha=stage===3?clamp(1-(phase-1+t)*1.1):stage===2?clamp(1-(phase-1+t)*.77):1
      if(stage===4 && phase<3){
        // Draw the edges of the old province back towards the new source.
        const pull=phase===1?t:1-t
        const inset=power==='kiem_dao'?pull*.14:pull*.066
        const edge=blend.createLinearGradient(0,0,w,0)
        edge.addColorStop(0,'transparent')
        edge.addColorStop(.002+inset,'black')
        edge.addColorStop(.998-inset,'black')
        edge.addColorStop(1,'transparent')
        blend.drawImage(base.canvas,0,0)
        blend.globalCompositeOperation='destination-in'
        blend.fillStyle=edge
        blend.fillRect(0,0,w,h)
        blend.globalCompositeOperation='source-over'
      }else blend.drawImage(base.canvas,0,0)
      blend.globalAlpha=1
      if(phase===3&&t===1)blend.clearRect(0,0,w,h)
      if(phase>0||stage===1){
        const layer=ctx
        layer.clearRect(0,0,w,h)
        transformMatter(layer,paint.canvas,power,stage,phase,t)
        if(phase!==3||t<1){
          layer.globalCompositeOperation='destination-in'
          layer.drawImage(mask(extent),0,0,w,h)
          layer.globalCompositeOperation='source-over'
          if((stage===2||stage===3)&&extent<1.2){
            blend.globalCompositeOperation='destination-out'
            blend.drawImage(mask(extent+.045),0,0,w,h)
            blend.globalCompositeOperation='source-over'
          }
        }
        blend.drawImage(canvas,0,0)
      }
    }
    ctx.clearRect(0,0,w,h)
    ctx.drawImage(blend.canvas,0,0)
    ctx.save()
    ctx.translate(w/2,h*(stage===4?.34:.5))
    ctx.scale(h*.61,h*.55)
    ctx.globalCompositeOperation='lighter'
    ctx.strokeStyle=tint
    ctx.fillStyle=tint
    const force=sin(t*PI)
    const count=stage===1?120:power==='loi_dinh'?14:58
    for(let i=0;i<count;i++){
      const a=noise(i),s=i%2?-1:1
      let u=(noise(i+72)+t*.96+idle)%1
      if(stage===3||stage===2&&phase===2)u=1-u
      if(stage===4&&phase===1)u=.3+.7*u
      const length=(stage===1?.19:.025)+force*.2
      ctx.globalAlpha=((stage===1?.49:.26)+force*.47)*sin(u*PI)*(phase===3?force:1)
      ctx.lineWidth=.0015+.003*noise(i+14)
      if(stage>1 && power==='loi_dinh'){
        u=clamp(t*2.2-a)
        ctx.globalAlpha*=force
      }
      // Moving matter follows the same boundary as its painted counterpart.
      const [px,py]=motif.path(u,a,s)
      if(stage>1){
        const size=.005+noise(i+83)*.012
        ctx.save()
        ctx.translate(px,py)
        switch(power){
          case 'hon_don':
          case 'thoi_khong':
            ctx.rotate(power==='hon_don'?t*tau+i:PI/4)
            ctx.beginPath()
            ctx.moveTo(-size,0)
            ctx.lineTo(size,-size*2)
            ctx.lineTo(size*.6,size)
            ctx.fill()
            break
          case 'than_the':
          case 'thien_dao':
            ctx.rotate(power==='than_the'?s*(1-u):0)
            ctx.fillRect(-size,-size*.32,size*2,size*.64)
            break
          case 'tao_hoa':
          case 'thai_duong':
          case 'hoang_tuyen':
            ctx.beginPath()
            ctx.ellipse(0,0,size*.45,size*1.6,s*(power==='tao_hoa'?u:.21),0,tau)
            ctx.fill()
            break
          case 'tran_phap':
          case 'luan_hoi':
          case 'hu_vo':
            ctx.beginPath()
            ctx.arc(0,0,size*.52,0,tau)
            ctx.fill()
            break
        }
        ctx.restore()
      }
      ctx.beginPath()
      for(let j=0;j<=10;j++){
        const [x,y]=motif.path(Math.max(0,u-(stage>1&&power==='loi_dinh'?u:length)*j/10),a,s)
        ctx.lineTo(x,y)
      }
      ctx.stroke()
    }
    ctx.restore()
  }
}

export function journeyMotion(tl,find){
  const canvas=find('.dj-scene canvas')[0]
  const clock={t:0,idle:0}
  const draw=()=>{canvas.clock=clock;canvas.renderFrame?.(clock)}
  draw()
  tl.to(clock,{t:1,duration:2.45,ease:'sine.inOut',onUpdate:draw},0)
  return clock
}

// Traverse the revealed material in strips. The stable frame always returns
// to the intact artwork, including reduced motion and interrupted playback.
function transformMatter(ctx,art,power,stage,phase,t){
  const w=art.width,h=art.height
  const amount=sin(PI*t)*(.45+phase*.18)*(stage===4?-1:1)
  if(stage===1 || !amount || t===1){ctx.drawImage(art,0,0);return}
  const vertical=['thien_khuynh','thai_co','cuu_kiep','hong_mong','tieu_dao','vo_thuong','kiep_viem','tue_nguyet'].includes(power)
  const length=vertical?w:h
  const step=Math.ceil(length/112)
  for(let i=0;i<length;i+=step){
    const z=i/length*2-1
    let offset
    switch(power){
      case 'hong_mong':offset=.085*cos(9*z+3*t)*(1-abs(z));break
      case 'sang_the':offset=.13*z;break
      case 'van_menh':offset=.13*sin(z*5+t*3)*(1-z)*.5;break
      case 'nhan_qua':offset=.06*cos(22*abs(z)-12*t);break
      case 'thien_menh':offset=.08*floor(6*z)/6;break
      case 'thai_co':offset=.1*abs(sin(6*z));break
      case 'cam_ky':offset=.11*Math.sign(z)*Math.max(0,1-t*2);break
      case 'tien_ma':offset=.13*sin(4*z-PI*t);break
      case 'phe_than':offset=.085*cos(7*z+t*4);break
      case 'thien_ma':offset=.06*sin(19*z+sin(7*z+t*5));break
      case 'dao_menh':offset=.09*sin(7*z)*abs(z);break
      case 'ngu_hanh':offset=.08*sin(floor((z+1)*2.5)*tau/5-tau*t);break
      case 'mac_sat':offset=.12*noise(i);break
      case 'thien_khuynh':offset=.22*z;break
      case 'am_duong':offset=.12*z*cos(t*PI);break
      case 'tam_sinh':offset=.12*Math.round(z*1.5);break
      case 'tran_nguc':offset=.16*Math.sign(z)*(1-t);break
      case 'thai_so':offset=.08*sqrtArc(z);break
      case 'nghich_menh':offset=.2*abs(z-.2);break
      case 'tieu_dao':offset=.22*z*z;break
      case 'dong_chan':offset=.13*sqrtArc(z)*Math.sign(z);break
      case 'cuu_kiep':offset=.09*cos(floor((z+1)*4.5)-9*t);break
      case 'kinh_tuong':offset=z>0?.075*sin(z*42-t*10):0;break
      case 'tue_nguyet':offset=.09*sin(3*z+t*5);break
      case 'hac_huyet':offset=.06*sin(18*z+t*5)*sin(7*z);break
      case 'kiep_viem':offset=.065*(noise(i)-.5);break
      case 'vo_thuong':offset=.21*abs(z);break
      default:ctx.drawImage(art,0,0);return
    }
    const shift=Math.round(offset*h*amount)
    if(vertical)ctx.drawImage(art,i,0,step,h,i,shift,step,h)
    else ctx.drawImage(art,0,i,w,step,shift,i,w,step)
  }
}
const sqrtArc=z=>Math.sqrt(Math.max(0,1-z*z))

// Two material studies use the existing GSAP clock. The transition follows
// contours sampled from the actual art, including the seal's transparent cuts.
function traceMaterial(ctx,base,paint,motif,stage,phase){
  const jade=motif===motifs.tien_thien
  const {width:w,height:h}=ctx.canvas
  const mask=make(384,216),mw=mask.canvas.width,mh=mask.canvas.height
  mask.drawImage(paint,0,0,mw,mh)
  const layer=mask.getImageData(0,0,mw,mh)
  const arrival=new Float32Array(mw*mh)
  const visible=[]
  for(let i=0;i<arrival.length;i++){
    const x=((i%mw)*2/mw-1)*(stage===1?2.25:stage===2?16/9:1)
    const y=(floor(i/mw)*2/mh-1)*(stage===1?1.266:1)
    const k=4*i
    const light=(layer.data[k]+2*layer.data[k+1]+layer.data[k+2])/1020
    const relief=sin(18*x+6*sin(y*5))+cos(31*y-4*sin(11*x))
    arrival[i]=motif.front(x,y,hypot(x,y),atan2(y,x),stage)
      +.026*relief-.24*light+.018*noise(i)
    if(layer.data[k+3]>70)visible.push(arrival[i])
  }
  visible.sort((a,b)=>a-b)
  const at=f=>visible[floor(f*(visible.length-1))]
  const marks=[at(0)-.12,at(stage===1?.27:.32),at(.68),at(1)+.14]
  const blended=make(w,h)
  const progress=Number(ctx.canvas.dataset.progress)
  let last
  return ({t=1,idle=0}={})=>{
    const time=jade?t*t*(3-2*t):t+.048*sin(4*PI*t)
    const fraction=stage===1 && phase<3 ? .67+.33*clamp(progress*3-phase+1) : 1
    const u=phase?phase-1+time*fraction:0
    if(last!==u){
      last=u
      blended.clearRect(0,0,w,h)
      if(stage>1 && u<3){
        // The seal dissipates before the landscape develops. No icon overlay.
        blended.globalAlpha=stage===2?clamp(1-u*2):stage===3?clamp(1.1-.45*u):clamp(3-u)
        blended.drawImage(base,0,0)
        blended.globalAlpha=1
      }
      if(u>0){
        ctx.clearRect(0,0,w,h)
        ctx.drawImage(paint,0,0)
        if(u<3){
          const step=floor(u)
          const edge=marks[step]+(marks[step+1]-marks[step])*(u-step)
          for(let i=0;i<arrival.length;i++){
            const delta=edge-arrival[i]
            layer.data[4*i+3]=128+delta*(jade?1250:1670)
          }
          mask.putImageData(layer,0,0)
          ctx.globalCompositeOperation='destination-in'
          ctx.drawImage(mask.canvas,0,0,w,h)
          ctx.globalCompositeOperation='source-over'
        }
        blended.drawImage(ctx.canvas,0,0)
      }
    }
    ctx.clearRect(0,0,w,h)
    ctx.drawImage(blended.canvas,0,0)
    if(!phase || (phase===3 && t===1))return
    ctx.save()
    ctx.translate(w*.5,h*.5)
    ctx.scale(stage===1?h*.395:stage===2?h*.5:w*.5,stage===1?h*.395:h*.5)
    ctx.globalCompositeOperation='lighter'
    const pulse=sin(PI*t)
    if(jade)jadeSprings(ctx,stage,u,idle,pulse)
    else changingCurrent(ctx,stage,u,idle,pulse)
    ctx.restore()
  }
}

function jadeSprings(ctx,stage,u,idle,pulse){
  // Each branch starts on the parent seam, extending in the direction of growth.
  const nodes=stage===1?22:34
  for(let i=0;i<nodes;i++){
    const a=noise(i+93),side=i%2?-1:1
    const p=(a+u*.4+idle)%1
    const v=stage===4?1-p:p
    let [x,y]=motifs.tien_thien.path(v,noise(i),side)
    if(stage===3){x=side*v;y=-.22*sin(5*x)+.15*(a-.5)}
    if(stage===4){x=side*v;y=.72*x-.12*sin(5*x)}
    if(stage===1){
      x+=side*(1-p)**3*.56
      y+=.07*sin(a*12+p*5)
    }
    const len=(.08+.18*noise(i+30))*sin(PI*p)
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(side,stage===4?-1:1)
    ctx.globalAlpha=(.10+.46*pulse)*sin(PI*p)
    ctx.fillStyle=i%4?'#77e0cf':'#ffe7b0'
    ctx.beginPath()
    ctx.moveTo(0,0)
    ctx.bezierCurveTo(.025,-len*.55,len*.76,-len*.42,len,-len)
    ctx.bezierCurveTo(len*.8,-len*.36,.022,-len*.42,0,0)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(0,0,.003+a*.005,.009+a*.012,.4,0,tau)
    ctx.fill()
    ctx.restore()
  }
}

// A shoal shares one spine. Individual scales unfurl into tapered wing vanes
// and return to the same spine, rather than duplicating the illustration.
function changingCurrent(ctx,stage,u,idle,pulse){
  const count=stage===1?34:62
  for(let i=0;i<count;i++){
    const side=i%2?1:-1
    const seed=noise(i+27)
    const p=(i/count+.39*u+idle)%1
    const spread=stage===4?abs(2*p-1):sin(PI*p)
    const branch=side*spread*(.08+.32*seed)*(.7+.3*cos(PI*u))
    let [x,y]=motifs.tha_hoa.path(p,seed,side)
    let angle=atan2(-1.66,.94+.68*PI*cos(tau*p))
    if(stage===3){
      x=p*2-1
      y=.24*sin(6*x)
      angle=atan2(1.44*cos(6*x),1)
    }
    const vane=clamp(2*p+.26*sin(PI*u)-.37)
    const length=(.046+.155*vane)*sin(PI*p)
    const width=(.019+.014*seed)*(1-.68*vane)
    ctx.save()
    ctx.translate(x-sin(angle)*branch,y+cos(angle)*branch)
    ctx.rotate(angle+side*(.28+.64*vane)*spread)
    ctx.globalAlpha=(.10+.57*pulse)*sin(PI*p)
    ctx.fillStyle=i%5===0?'#ffc57b':vane>.6?'#e8f3ff':'#528fd8'
    ctx.beginPath()
    ctx.moveTo(-length,0)
    ctx.quadraticCurveTo(-length*.2,-width*(2+vane),length*.4,-width*.62)
    ctx.quadraticCurveTo(length*(1.2-vane*.8),width*.6,-length,0)
    ctx.fill()
    ctx.restore()
  }
}
