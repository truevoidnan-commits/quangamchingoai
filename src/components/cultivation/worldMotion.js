// Scene builders share useRealmMotion's scoped timeline, visibility and replay lifecycle.
export function createScene(tl,find,kind,phase){
  const show=(selector,from,at=0,duration=1)=>{
    const items=find(selector)
    if(items.length) tl.from(items,{opacity:0,...from,duration},at)
  }
  if(kind==='seed'){
    show('.tk-seed img',{scale:.55,y:16},0,1.4)
    show('.tk-link',{strokeDashoffset:1,stagger:.07},.24,1.1)
    return
  }
  if(kind==='province'){
    show('.tk-terrain',{},0,1.15)
    show('.tk-title',{y:6},.6,.65)
    return
  }
  show('.tk-sky',{y:-14},0,1.4)
  show('.tk-ground',{y:12},.32,1.36)
  show('.tk-weather',{y:18},phase>=3?.7:0,1.5)
}
