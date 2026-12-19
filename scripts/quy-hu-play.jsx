import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {gsap} from 'gsap'
import '../src/styles/globals.css'
import * as Q from '../src/lib/quyHu.js'
import {registry,byPower} from '../src/lib/divineRegistry.js'
import {getLampImageUrl,getArtifactImageUrl} from '../src/lib/artifactIcons.js'
import {getCombatPowerDisplay} from '../src/lib/cultivation.js'
import LinhTangOverview from '../src/components/cultivation/LinhTangOverview'
import LinhTangVisualizer from '../src/components/cultivation/LinhTangVisualizer'
import QuyHu,{Threshold} from '../src/components/cultivation/QuyHu'
import {Birth,art} from '../src/components/cultivation/VanHoa'
import {RealmFilm} from '../src/components/cultivation/ThienKhai'
import {Character,start,goal,price,apply,condition,totals,pack,unpack,readBook,key,milestones,presets,dao} from './quy-hu-play.mjs'
import './quy-hu-play.css'

const fmt=n=>n.toLocaleString('vi-VN')
const plain=x=>x.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d')
const empty={version:1,now:null,saves:[]}
const films=['Phá Giới Nhập Hư','Vạn Hóa Hư Thực','Khai Thiên','Cửu Giới Quy Nguyên','Vạn Pháp Quy Nhất']
const files=['pha-gioi',null,null,'quy-nhat/cuu-gioi-hop-nhat','quy-nhat/van-phap']
const media=import.meta.glob('../src/assets/images/{pha-gioi,quy-nhat/cuu-gioi-hop-nhat,quy-nhat/van-phap}.{mp4,webp}',{eager:true,import:'default'})
function Replay({id,close}){
 if(id===1)return <div className="qh"><Birth/></div>
 const path='../src/assets/images/'+files[id]
 return <div className="qh"><RealmFilm title={films[id]} src={media[path+'.mp4']} poster={id===3?new URL('../src/assets/images/quy-nhat/cuu-gioi.webp',import.meta.url).href:media[path+'.webp']} close={close}/></div>
}
function Setup({begin,children}){
 const [ids,set]=useState(presets[0][1].split(' '))
 const [term,search]=useState(''),[type,filter]=useState('')
 const choose=a=>{set(a);filter('');search('')}
 function random(){
  const pool=registry.slice()
  choose(Array.from({length:5},()=>pool.splice(Math.floor(Math.random()*pool.length),1)[0].powerId))
 }
 const toggle=id=>set(ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])
 return <main className="trial setup">
  <small>THIÊN CƠ LÂU　 /　 QUY HƯ</small><h1>Ngũ Tàng Hóa Khư</h1>
  <p>Chọn năm nguồn theo thứ tự đặt vào Tàng Môn. Mỗi lựa chọn kế thừa một Thần Quyền. Bản thử lưu riêng trên trình duyệt này.</p>
  <div className="row">{presets.map(([name,list])=><button key={name} onClick={()=>choose(list.split(' '))}>{name}</button>)}
   <button onClick={random}>Ngẫu nhiên</button><button onClick={()=>choose([])}>Tự chọn</button></div>
  <small>Bấm tên đã chọn để bỏ một nguồn. Chọn lại theo thứ tự mong muốn. F2 hoặc chạm ba ngón để mở bảng EXP.</small>
  <section className="tray"><div className="row">{ids.map((id,i)=><button key={id} onClick={()=>toggle(id)}>{i+1} · {Q.powers[id]} ×</button>)}
   <button className="gold" disabled={ids.length!==5} onClick={()=>begin(ids)}>Vào Linh Tàng · {ids.length}/5</button></div>
   <div className="row"><input type="search" placeholder="Tìm nguồn, Đạo Anh, Thần Quyền" value={term} onChange={e=>search(e.target.value)}/>
    <select value={type} onChange={e=>filter(e.target.value)}><option value="">42 nguồn</option><option value="lamp">18 Mệnh Đăng</option><option value="artifact">24 Vật Trấn Áp</option></select></div></section>
  <div className="origins">{registry.filter(r=>(!type||r.sourceType===type)&&plain([r.name,r.origin,dao(r).name].join(' ')).includes(plain(term))).map(r=>{
   const lamp=r.sourceType==='lamp',on=ids.includes(r.powerId)
   return <button key={r.powerId} data-source={r.powerId} aria-pressed={on} disabled={!on&&ids.length===5} onClick={()=>toggle(r.powerId)}>
   <img alt="" src={(lamp?getLampImageUrl:getArtifactImageUrl)(r.sourceId)}/>
   <span><small>{lamp?'Mệnh Đăng':'Vật Trấn Áp'}</small>{r.origin}<small>{dao(r).name}</small><b>{r.name}</b></span>
   <img alt="" src={art('seal-'+r.powerId)}/></button>
  })}</div>{children}
 </main>
}
function initial(){
 try{const raw=localStorage.getItem(key);return raw?readBook(raw):empty}
 catch{return {...empty,error:'Không đọc được bản lưu. Hãy kiểm tra trước khi bắt đầu lại.'}}
}
function Play(){
 const [book,setBook]=useState(initial),[s,set]=useState(()=>book.now?unpack(book.now):null)
 const [view,show]=useState(()=>matchMedia('(max-width:900px)').matches?'mini':'open'),[run,auto]=useState(false),[batch,speed]=useState(10)
 const [rate,pace]=useState(1),[vision,intro]=useState(false),[film,watch]=useState(null)
 const [epoch,reset]=useState(0),[msg,tell]=useState(book.error||'')
 const amount=useRef(),name=useRef(),slot=useRef(),live=useRef(s)
 const q=s?.quyHu,stage=q?.stage||0,g=s&&goal(s),v=stage===4?Q.unity(q):null
 const close=React.useCallback(()=>watch(null),[])
 function persist(b,next){
  try{localStorage.setItem(key,JSON.stringify(b))}
  catch{auto(false);tell('Không thể lưu. Hãy xuất JSON rồi kiểm tra dung lượng.');return false}
  setBook(b);live.current=next;set(next);tell('');return true
 }
 function load(b){
  try{
   const next=b.now?unpack(b.now):null
   if(!persist(b,next))return
   reset(n=>n+1);auto(false);intro(false);close();show(matchMedia('(max-width:900px)').matches?'mini':'open')
  }catch(e){tell(e.message)}
 }
 function act(op){
  if(live.current!==s)return
  const next={...s,quyHu:structuredClone(q),events:[...s.events,op]}
  if(!apply(next,op)){auto(false);tell('Chưa đủ điều kiện hoặc mục tiêu đã đầy.');return}
  const saves=book.saves.slice()
  milestones(s,next,(name,point)=>saves.unshift({name,...pack(point)}))
  if(!persist({...book,saves,now:pack(next)},next))return
  const after=next.quyHu
  if(after?.stage!==q?.stage){
   intro(op);auto(false);if(view!=='hide')show('mini')
  }
  if(after?.stage===4&&Array.isArray(op)){
   Q.queueUnityFilm('play',undefined,after)
   const end=Q.unity(after)
   if(view!=='hide'&&((end.count!==v.count&&end.count===3)||end.complete!==v.complete))show('mini')
  }
  if(!Array.isArray(op)||!goal(next)||goal(next).value===goal(next).cap)auto(false)
 }
 const can=g&&g.cap>g.value
 function tick(n){
  const [low,high]=stage?Q.stages[stage-1].rate:[300,400]
  act(Array.from({length:n},()=>low+Math.floor(Math.random()*(high-low+1))))
 }
 useEffect(()=>{
  if(!run||!can)return
  const timer=setTimeout(()=>tick(batch),350)
  return ()=>clearTimeout(timer)
 },[run,batch,s])
 useEffect(()=>{
  const toggle=()=>show(old=>old==='open'?'hide':'open')
  function hot(e){if(e.key==='F2'&&!e.repeat){e.preventDefault();toggle()}}
  function touch(e){if(e.touches.length===3)show('open')}
  window.addEventListener('keydown',hot);window.addEventListener('touchstart',touch)
  return ()=>{window.removeEventListener('keydown',hot);window.removeEventListener('touchstart',touch)}
 },[])
 useEffect(()=>{
  gsap.globalTimeline.timeScale(rate)
  const adjust=()=>document.querySelectorAll('video').forEach(el=>{el.playbackRate=rate})
  adjust();document.addEventListener('play',adjust,true)
  return ()=>{gsap.globalTimeline.timeScale(1);document.removeEventListener('play',adjust,true)}
 },[rate])
 const storage=<details><summary>Mốc lưu · {book.saves.length} / JSON</summary>
  {s&&<div className="row"><input ref={name} placeholder="Tên mốc" maxLength={64}/><button onClick={()=>{
   const label=name.current.value.trim()||new Date().toLocaleString('vi-VN')
   persist({...book,saves:[{name:label,...pack(s)},...book.saves]},s);name.current.value=''
  }}>Lưu mốc</button></div>}
  {!!book.saves.length&&<><select ref={slot} key={book.saves.length} aria-label="Mốc lưu">{book.saves.map((x,i)=><option key={i} value={i}>{book.saves.length-i} · {x.name}</option>)}</select>
  <button onClick={()=>load({...book,now:pack(book.saves[slot.current.value])})}>Khôi phục</button></>}
  <button onClick={()=>{
   const a=document.createElement('a');a.download='quy-hu-play.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(book)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }}>Xuất JSON</button>
  <label>Nhập JSON<input type="file" accept=".json" onChange={async e=>{
   const f=e.target.files[0];if(!f)return
   e.target.value=''
   try{
    if(f.size>5e6)throw Error('Tệp quá lớn.')
    const data=readBook(await f.text())
    if(confirm('Thay bản thử và các mốc lưu bằng tệp này?'))load(data)
   }catch{tell('JSON không hợp lệ. Bản lưu được giữ nguyên.')}
  }}/></label>
  {s&&<button onClick={()=>load({...book,now:null,saves:[{name:'Trước hành trình mới',...pack(s)},...book.saves]})}>Hành trình mới</button>}
  <button onClick={()=>{if(confirm('Xóa hành trình và mọi mốc thử Quy Hư trên trình duyệt này?')){localStorage.removeItem(key);location.reload()}}}>Xóa dữ liệu thử</button>
 </details>
 if(!s)return <Setup begin={ids=>{const point=pack(start(ids));load({...book,now:point,saves:[{name:'Linh Tàng Đại Viên Mãn',...point},...book.saves]})}}>{msg}{storage}</Setup>
 const choices=q?Array.from({length:38},(_,i)=>i).filter(t=>Q.allowed(q,t)):[]
 const grant=n=>{auto(false);act([price(s,n)])}
 const remain=can?g.next-g.value:0
 const near=can?price(s,remain)-1:0
 const [orth,div,reserve]=totals(s)
 return <>
 {q?<QuyHu key={epoch+'-'+stage} q={q} profile="play" select={act} vision={vision} back={null}/>:
 <div className="lt-play">
  <Character.Provider value={{cultivation:s}}><LinhTangVisualizer/></Character.Provider>
  <section><Threshold state={s} onEnter={()=>act('enter')}/>
   <LinhTangOverview cultivation={s} combatPower={getCombatPowerDisplay(s)} totalExp={s.linhTangs.reduce((a,t)=>a+t.exp+t.diTienLuuExp,0)} />
  </section>
 </div>}
 {film!==null&&<Replay key={film} id={film} close={close}/>}
 {view!=='hide'&&<aside className={'trial dock '+view}>
 <div className="row"><button onClick={()=>show(view==='mini'?'open':'mini')}>{view==='mini'?(run?'Đang đọc · EXP':'EXP · F2'):'Thu gọn'}</button>
 {view==='open'&&<button onClick={()=>show('hide')}>Ẩn · F2</button>}{run&&<button onClick={()=>auto(false)}>Tạm dừng</button>}</div>
 {view==='open'&&<>
 <small>F2 hoặc chạm ba ngón để mở lại</small>
 <h3>{g?.name||(v?.eligible.god?'Song đạo viên mãn':'Chọn mục tiêu')}</h3>
 <p>{condition(s)}</p>
 {q&&choices.length>0&&<select aria-label="Mục tiêu thử" value={can?q.target:''} onChange={e=>act(Number(e.target.value))}><option value="" disabled>Chọn mục tiêu hợp lệ</option>{choices.map(t=><option key={t} value={t}>{goal(s,t).name}</option>)}</select>}
 {g&&<><progress value={g.value} max={g.cap}/><p>{fmt(g.value)} / {fmt(g.cap)} EXP<br/>Mốc kế · thiếu {fmt(remain)}</p></>}
 <small>Đã cấp {fmt(s.issued)} · Đã nhận {fmt(s.spent)}<br/>Lần cuối +{fmt(s.last)} · Dư không chuyển</small>
 <fieldset disabled={!can}>
 <button className="gold" onClick={()=>grant(remain)}>Đủ mốc kế</button>
 <button onClick={()=>grant((g.action??g.next)-g.value)}>Đủ một bước</button>
 <button disabled={near<=0} onClick={()=>act([near])}>Sát mốc</button>
 <button onClick={()=>grant(g.cap-g.value)}>Xong mục tiêu</button>
 </fieldset>
 <button disabled={stage!==0&&!Q.allowed(q,15)||!stage&&!can} onClick={()=>{
   if(q&&q.target!==15)act(15)
   else grant(g.cap-g.value)
 }}>{stage===4?'Đã vào giai IV':stage&&q.target!==15?'Chọn quỹ đột phá':'Đủ EXP đột phá'}</button>
 <details><summary>Cấp EXP · Mô phỏng đọc</summary>
 <fieldset disabled={!can}>
 {[1000,10000,100000,500000,1000000].map(n=><button key={n} onClick={()=>act([n])}>+{fmt(n)}</button>)}
 <input type="number" min="1" max="1000000000" ref={amount} placeholder="EXP tùy ý"/><button onClick={()=>act([Number(amount.current.value)])}>Cấp EXP</button>
 <button onClick={()=>tick(1)}>Đọc 1 lượt</button>
 <select value={batch} onChange={e=>speed(+e.target.value)}>{[1,10,50,100,500].map(n=><option key={n} value={n}>{n} lượt / nhịp</option>)}</select>
 <button onClick={()=>tick(batch)}>Một nhịp</button><button onClick={()=>auto(!run)}>{run?'Dừng':'Chạy liên tục'}</button></fieldset></details>
 <details><summary>Hoạt ảnh · {rate}×</summary>
 {[1,2,4].map(n=><button key={n} onClick={()=>pace(n)}>{n}×</button>)}
 {films.map((title,i)=>(i<3?stage>i:i===3?v?.count===3:v?.complete)&&<button key={title} onClick={()=>{auto(false);show('mini');watch(null);requestAnimationFrame(()=>watch(i))}}>{title}</button>)}</details>
 {storage}
 <details><summary>Thông tin kỹ thuật</summary>
 <p>{stage?'Quy Hư · '+Q.stages[stage-1].name:'Linh Tàng Đại Viên Mãn'}<br/>Chính Thống {fmt(orth)} / 16.000.000<br/>Dị Tiên Lưu {fmt(div)} / 8.000.000<br/>Đột phá lũy kế {fmt(reserve)}<br/>Uẩn Tích {s.storedExp} · {s.ticks} lượt</p>
 {q&&<p>{Q.summarize(q).total} Đạo Ngân · Cộng Minh {Q.summarize(q).echoes.join(' / ')}</p>}
 {s.ids.map((id,i)=><p key={id}>{i+1}. {byPower.get(id).origin} → {dao(byPower.get(id)).name} → {s.linhTangs[i].name} → {Q.powers[id]}</p>)}
 {q&&<p>Quỹ hiện tại {fmt([q.breakthrough,q.manifestation?.breakthrough,q.creation?.breakthrough,0][stage-1])} EXP · {stage===4?'Không có đột phá tiếp theo':fmt(Q.stages[stage-1].threshold)+' EXP cần thiết'}</p>}
 {s.spent!==orth+div+reserve&&<strong>Chênh lệch EXP</strong>}</details>
 {msg&&<p role="alert">{msg}</p>}</>}
 </aside>}
 </>
}
if(import.meta.env.DEV&&['localhost','127.0.0.1'].includes(location.hostname))createRoot(document.getElementById('root')).render(<Play/>)
