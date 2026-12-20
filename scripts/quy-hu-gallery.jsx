import {registry,byPower,phases} from '../src/lib/divineRegistry'
import React, {useState} from 'react'
import {createRoot} from 'react-dom/client'
import '../src/styles/globals.css'
import {journey,stageFour,fixture,labels,examples,stageTwo,stageThree,heavensExamples} from './quy-hu-fixtures.mjs'
import {unite,worldGroups,greatNames,originNames,worldNames,worldSteps,fieldSteps,openHeavens,foundWorld,allowed,domains,enter,ascend,forms,pairs,powers} from '../src/lib/quyHu'
import QuyHu,{Threshold} from '../src/components/cultivation/QuyHu'

const params=new URLSearchParams(location.search)
const id=params.get('film')==='pha-gioi'?'4':params.get('id')
const index=Number(params.get('domain'))
const domain=params.has('domain') && domains[index] ? index : null
const unknown=params.has('powerId')&&!byPower.has(params.get('powerId'))
const preview=unknown?null:params.has('journey')?journey(params):params.has('qn')?stageFour(params):params.has('tk')?stageThree(params):params.has('vh')?stageTwo(params):null
function Gallery() {
  const [state,setState]=useState(()=>{
    if(preview) return preview.state
    const snapshot=fixture(Number(id))
    if (domain!==null && allowed(snapshot.quyHu,domain)) snapshot.quyHu.target=domain
    return snapshot
  })
  const [vision,setVision]=useState(params.get('tk')==='birth'?'create':params.get('vh')==='birth'?'ascend':id==='4')
  const [replay,setReplay]=useState(0)
  const back=<a style={{color:'inherit'}} href="quy-hu.html">← Gallery</a>
  if (!state.quyHu) return <div className="qh" style={{minHeight:'100dvh',padding:'5vw'}}>
    {back}<h1>Linh Tàng Đại Viên Mãn</h1>
    {state.linhTangs.map(g=><p key={g.id}>{g.id}　{g.sourceDaoAnhName} · {g.isThanLinhThai?'Thần Linh Thái':'Chưa hoàn thành'}</p>)}
    <Threshold state={state} onEnter={()=>{
      const next=structuredClone(state)
      if (enter(next)) {setState(next);setVision(true)}
    }}/>
  </div>
  return <QuyHu initialFilm={params.get('qn')} initialDivine={params.has('journey')||params.get('path')==='divine'||['power','divine','origins'].includes(params.get('qn'))} preview={params.get("motion")} initialDomain={params.has('overview')?null:preview?preview.inside:domain} q={state.quyHu} vision={vision} replay={replay} back={<>{back}
    {vision===true && state.quyHu.stage===1 && <button onClick={()=>setReplay(n=>n+1)}>Xem lại Phá Giới Nhập Hư</button>}
  </>} select={target=>{
    if(target==='unite'){
      const next=structuredClone(state)
      if(unite(next.quyHu))setState(next)
      return
    }
    if(target==='create'||target?.type==='found'){
      const next=structuredClone(state)
      if(target==='create'?openHeavens(next.quyHu):foundWorld(next.quyHu,target)){
        setState(next)
        if(target==='create')setVision('create')
      }
      return
    }
    if (target==='ascend') {
      const next=structuredClone(state)
      if (ascend(next.quyHu)){setState(next);setVision('ascend')}
      return
    }
    if (allowed(state.quyHu,target)) setState({...state,quyHu:{...state.quyHu,target}})
  }}/>
}

const ensembles={
  'Ngũ Ma':['cam_ky','tien_ma','phe_than','thien_ma','dao_menh'],
  'Cổ thể':['than_the','thien_menh','thien_khuynh','tran_nguc','thai_so'],
  'Khai nguyên':['hong_mong','sang_the','thai_co','thai_so','tien_thien'],
  'Huyền dạ':['hac_huyet','mac_sat','phe_than','thien_ma','hu_vo'],
  'Thiên quang':['thien_dao','vo_thuong','tieu_dao','sang_the','thien_menh'],
  'Tương phản':['ma_dao','tieu_dao','kiem_dao','kiep_viem','vo_thuong'],
  'Vận số':['van_menh','nhan_qua','thien_menh','dao_menh','nghich_menh'],
  'Kiếm kiếp':['kiem_dao','vo_thuong','loi_dinh','cuu_kiep','kiep_viem'],
}
const link=(id,j,p)=>'?journey='+j+'&powerId='+id+'&phase='+p
const plain=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d')
function Directory(){
  const [term,search]=useState('')
  const [filter,setFilter]=useState(params.get('filter')||'all')
  const results=registry.filter(r=>(filter==='all'||(r.legacy===r.powerId)===(filter==='old'))&&plain([r.name,r.origin,r.sourceId,r.powerId].join(' ')).includes(plain(term)))
  return <section id="journey">
    <style>{`
      #journey{line-height:1.6;margin-bottom:4rem;max-width:75rem;margin-inline:auto}
      #journey :is(input,select){background:#171722;color:#f6e8cb;font:inherit;border:1px solid #a68c58;padding:.55rem;max-width:100%}
      #journey summary{cursor:pointer;padding:1rem 0;color:#f2d8a4}
      #journey details{border-bottom:1px solid #b399642e;padding-bottom:.5rem}
      #journey a{display:inline-block;color:#bad8ea;padding:.6rem .8rem .6rem 0}
      #journey small{display:inline-block;margin-left:.75rem;color:#ccbfa9}
      #journey .line{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}
      #journey b{display:inline-block;min-width:9rem}
    `}</style>
    <h1>Dị Tiên Lưu · 42 Thần Quyền</h1>
    <h2>Đại cảnh Ngũ Quyền</h2>
    {Object.entries(ensembles).map(([name,ids])=><div key={name}><b>{name}</b>
      {phases.map((_,j)=><a key={j} href={link(ids[0],j+1,3)+'&overview&group='+ids.join(',')}>Giai {j+1}</a>)}</div>)}
    <h2>Hành trình · {results.length} quyền</h2>
    <div className="line"><input type="search" aria-label="Tìm quyền hoặc nguồn" placeholder="Tên quyền hoặc nguồn" value={term} onChange={e=>search(e.target.value)}/>
      <select aria-label="Nhóm quyền" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">Tất cả 42 quyền</option><option value="old">13 quyền cũ</option><option value="new">29 quyền mới</option>
      </select></div>
    {results.map(r=><details key={r.powerId} open={!!term || params.get('focus')===r.powerId}>
      <summary>{r.name}<small>{r.origin}</small></summary>
      {r.phases.map((steps,j)=><div key={j}><b>{['Thần Ngân','Thần Quyền','Thần Vực','Bản Nguyên'][j]}</b>
        {steps.map((step,k)=><a key={step} href={link(r.powerId,j+1,k+1)}>{step}</a>)}</div>)}
      <a href={'?compare='+r.powerId}>Trước và sau · Máy tính và điện thoại</a>
    </details>)}
  </section>
}
function Compare({meta}){
  const [stage,setStage]=useState(2)
  const [mobile,toggle]=useState(false)
  return <main className="qh" style={{padding:16,minHeight:'100dvh'}}>
    <a href={'?focus='+meta.powerId}>← Gallery</a><h1>{meta.origin}</h1>
    {[1,2,3,4].map(n=><button key={n} onClick={()=>setStage(n)}>Giai {n}</button>)}
    <button onClick={()=>toggle(!mobile)}>{mobile?'Máy tính':'Điện thoại'}</button>
    <div style={{display:'flex',flexWrap:'wrap',gap:16}}>
    {[meta.legacy,meta.powerId].map((id,i)=><section key={i} style={{width:mobile?390:1280,maxWidth:'100%',overflow:'auto'}}>
      <h2>{i?'Sau':'Trước'} · {powers[id]}</h2>
      <iframe title={String(i)} width={mobile?390:1280} height={mobile?844:800} src={link(id,stage,3)}/>
    </section>)}</div>
  </main>
}
if (import.meta.env.DEV) createRoot(document.getElementById('root')).render(
  unknown?<p>Không tìm thấy Thần Quyền.</p>:byPower.has(params.get('compare'))?<Compare meta={byPower.get(params.get('compare'))}/>:preview || (id!==null && labels[id]) ? <Gallery/> :
    <div className="qh" style={{minHeight:'100dvh',padding:'5vw'}}>
      <Directory/>
      <section id="quy-nhat"  style={{lineHeight:2.5,marginBottom:40}}>
        <h1>IV · Triệu Pháp Quy Nhất</h1>
        {Object.entries({start:'Cửu Giới Quy Nguyên',divine:'Thần Quyền Quy Nguyên',origins:'Ngũ Quyền Viên Mãn',full:'Quy Hư Đại Viên Mãn',all:'Tiên Thần Đồng Tu · Điều kiện', 'cuu-gioi':'Phim · Cửu Giới Quy Nguyên','van-phap':'Phim · Vạn Pháp Quy Nhất'}).map(([k,label])=>
          <a key={k} style={{marginRight:24}} href={'?qn='+k}>{label}</a>)}
        <h2>Tam Đại Vực</h2>
        {Array.from({length:8},(_,i)=><a style={{marginRight:22}} key={i} href={'?qn=map&mask='+i}>{worldGroups.filter((_,j)=>i&(1<<j)).join(' · ')||'Chưa hợp nhất'}</a>)}
        {worldGroups.map((name,i)=><div key={name}>{name}　{['Sơ Khởi','Giao Dung','Hoàn Chỉnh'].map((s,j)=>
          <a key={j} style={{marginRight:20}} href={'?qn=region&region='+i+'&phase='+j}>{s}</a>)}</div>)}
        <h2>Đại Thế Giới</h2>
        {greatNames.map((s,j)=><a style={{marginRight:18}} key={s} href={'?qn=great&phase='+j}>{s}</a>)}
        <a href="?qn=great&phase=2&alt">Pháp tắc bổ trợ khác</a>
        <h2 id="ban-nguyen">Thần Quyền Bản Nguyên</h2>
        {Object.values(powers).map((s,i)=><div key={s}><b style={{display:'inline-block',width:156}}>{s}</b>
          {originNames.map((name,j)=><a style={{marginRight:18}} key={j} href={'?qn=power&power='+i+'&phase='+j}>{name}</a>)}</div>)}
      </section>
      <h1>Quy Hư · Ức Tưởng Thiên Khai</h1>
      <section style={{lineHeight:2.7,marginBottom:38}}>
        <a href="?film=pha-gioi">Linh Tàng → Quy Hư · Phá Giới Nhập Hư</a>
        <h2>Hai đường tu luyện</h2>
        <ol>{[
          ['id=23','I · Toái Không Thiên Đạo'],['id=23&path=divine','I · Thần Ngân'],
          ['vh=full','II · Vạn Hóa Hư Thực'],['vh=set1&path=divine','II · Thần Quyền'],
          ['tk=9','III · Cửu Giới'],['tk=set1&path=divine','III · Thần Vực I'],
          ['tk=set2&path=divine','III · Thần Vực II'],
          ['tk=6&path=divine','Tu luyện Thái Hư Giới · xem Dị Tiên Lưu'],
          ['tk=field&phase=1&overview=1','Tu luyện Thần Vực · xem Chính Thống'],
          ['tk=world&world=0&phase=5','Hỗn Độn Giới · Thành Giới']
        ].map(([query,label])=><li key={query}><a href={'?'+query}>{label}</a></li>)}</ol>
        <a href="?vh=ready">Vạn Hóa Hư Thực · Sẵn sàng đột phá</a>
        <ol style={{columns:'260px',paddingLeft:22}}>{heavensExamples.map(([key,label])=>
          <li key={key}><a href={'?tk='+key}>{label}</a></li>)}</ol>
        <h2>Cửu Giới Khai Thiên</h2>
        {worldNames.map((name,i)=><div key={name} style={{borderBottom:'1px solid var(--line)'}}>
          <b style={{display:'inline-block',width:184}}>{name}</b>
          {['Chưa kiến tạo',...worldSteps].map((s,k)=><a key={s} style={{display:'inline-block',marginRight:18}} href={'?tk=world&world='+i+'&phase='+k}>{s}</a>)}
        </div>)}
        <h2>Thần Quyền Hóa Vực</h2>
        {Object.values(powers).map((name,i)=><div key={name}>
          <b style={{display:'inline-block',width:184}}>{name}</b>
          {fieldSteps.map((s,k)=><a key={s} style={{display:'inline-block',marginRight:18}} href={'?tk=field&power='+i+'&phase='+(k+1)}>{s}</a>)}
        </div>)}
      </section>
      <h1>Quy Hư · Vạn Hóa Hư Thực</h1>
      <style>{".qh a{color:var(--paper)} .qh a:hover{color:var(--gold)}"}</style><section style={{lineHeight:2.7,marginBottom:32}}>
        <a href="?id=16">Đột phá từ Toái Không Thiên Đạo</a>
        <ol style={{columns:'270px',paddingLeft:22}}>{examples.map(([key,label])=>
          <li key={key}><a href={'?vh='+key}>{label}</a></li>)}</ol>
        <h2>Hiển hóa · Vận Mệnh</h2>
        {['circle','fade','end','reduce'].map((mode,i)=><a key={mode} style={{marginRight:22}} href={'?vh=form&domain=5&phase=3&motion='+mode}>
          {['Pháp trận dẫn hóa','Đang tiêu tán','Sau hiển hóa','Giảm chuyển động'][i]}</a>)}
        <h2>Thập Đại Pháp Tướng</h2>
        {forms.map((name,i)=><div key={name} style={{borderBottom:'1px solid var(--line)',paddingBlock:6}}>
          <b style={{display:'inline-block',width:270}}>{domains[i]} Pháp Tướng</b>
          {['Chưa diễn hóa','Hóa Hư','Hóa Thực','Hư Thực Vô Tướng'].map((label,n)=>
            <a key={label} style={{display:'inline-block',marginRight:18}} href={'?vh=form&domain='+i+'&phase='+n}>{label}</a>)}
        </div>)}
        <h2>Hợp Đạo Diễn Hóa</h2>
        {pairs.map(([, ,label],i)=><a key={label} style={{display:'inline-block',marginRight:20}} href={'?vh=union&pair='+i}>{label}</a>)}
        <h2>Nội cảnh Thần Quyền</h2>
        {Object.values(powers).map((name,i)=><a key={name} style={{display:'inline-block',marginRight:20}} href={'?vh=power&power='+i}>{name}</a>)}
      </section>
      <h1>Quy Hư · Toái Không Thiên Đạo</h1>
      <h2 style={{marginTop:24}}>Nội cảnh Pháp Vực</h2>
      <ol style={{columns:'250px',padding:'16px 20px'}}>{domains.map((name,i)=>
        <li key={name}><a style={{color:'inherit',lineHeight:3}} href={'?id=12&domain='+i}>{name}</a></li>)}</ol>
      <h2>Tiến trình tu luyện</h2>
      <ol style={{columns:'300px',padding:'20px'}}>{labels.map((name,i)=>
        <li key={name}><a style={{color:'inherit',lineHeight:3}} href={'?id='+i}>{name}</a></li>)}</ol>
    </div>
)
