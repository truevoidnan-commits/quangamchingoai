import {createContext,useContext} from 'react'
import * as Q from '../src/lib/quyHu.js'
import {registry,byPower} from '../src/lib/divineRegistry.js'
import {DAO_ANH_LIST} from '../src/lib/daoAnhData.js'
import {getLinhTangCosts,getLinhTangNameFromDaoAnh,SUPPRESSING_ARTIFACTS} from '../src/lib/cultivation.js'

// This document's import map binds only the visualizer to a read-only character.
// Vite can give the same module a timestamped URL after a hot update.
const slot=Symbol.for('qh.play.character')
export const Character=globalThis[slot]??=createContext(null)
export const useCultivationContext=()=>useContext(Character)
export const key='qh.play.local.v1'
export const presets=[
 ['Khai nguyên','hong_mong thai_so tien_thien thai_co sang_the'],
 ['Ngũ ma','cam_ky tien_ma phe_than thien_ma dao_menh'],
 ['Luân chuyển','luan_hoi nhan_qua van_menh hoang_tuyen tue_nguyet'],
 ['Tự tại','vo_thuong tha_hoa kiem_dao tieu_dao thoi_khong']
]
export const dao=r=>DAO_ANH_LIST.find(a=>a.id===r.definitionId)
export function start(ids){
 if(!Array.isArray(ids)||ids.length!==5||new Set(ids).size!==5||ids.some(id=>!byPower.has(id)))throw Error('Cần năm nguồn khác nhau.')
 const chosen=ids.map(id=>byPower.get(id))
 const pool=[...new Set([...chosen,...registry])]
 const pick=(type,n)=>pool.filter(r=>r.sourceType===type).slice(0,n)
 const anchors=pick('artifact',8),lamps=pick('lamp',5)
 const daoAnhs=[...lamps,...anchors.slice().reverse()].map((r,i)=>{
   const fromLamp=i<5,def=dao(r)
   return {id:def.id,name:def.name,palaceIndex:i,palaceName:def.palaceName||r.origin,fromLamp,
     lampId:fromLamp?r.sourceId:null,artifactId:fromLamp?null:r.sourceId,currentKiep:5,currentExp:0,currentThienMenh:0}
 })
 const linhTangs=chosen.map((r,i)=>{
   const a=daoAnhs.find(x=>x.id===r.definitionId),c=getLinhTangCosts(i+1)
   const originName=getLinhTangNameFromDaoAnh(a,i)
   return {...c,id:i+1,name:originName+' Thần Tàng',originName,type:'than_tang',sourceDaoAnhId:a.id,
    sourceDaoAnhName:a.name,sourceLampId:a.lampId,sourceArtifactId:a.artifactId,lampId:a.lampId,artifactId:a.artifactId,
    artId:r.sourceId,isInitialized:true,isGateOpen:true,isThanLinhThai:true,isNurturingDiTienLuu:false,
    hasThienDao:true,thienDaoName:originName+' Thiên Đạo',assignedLampId:null,exp:c.maxExp,
    diTienLuuExp:c.maxDiTienLuuExp,thanHuyetNhuc:c.maxThanHuyetNhuc}
 })
 const s={realm:'linh_tang',maxThienCung:13,realizedThienCung:8,absorbedLamps:lamps.map(r=>r.sourceId),
  palaceAnchors:Object.fromEntries(anchors.map((r,i)=>[i,SUPPRESSING_ARTIFACTS.find(a=>a.id===r.sourceId)||r.sourceId])),
  daoAnhs,linhTangs,assignedHuyenLo:{},inventoryLamps:[],storedExp:0,totalThienMenh:0,quyHuEntry:0,
  ids,spent:0,issued:0,ticks:0,last:0,events:[]}
 if(!Q.inherit(s)?.every((x,i)=>x.power===ids[i]))throw Error('Nguồn kế thừa không hợp lệ.')
 return s
}
export const sum=a=>(a||[]).reduce((x,y)=>x+y,0)
export function totals(s){
 const q=s.quyHu
 if(!q)return [0,0,s.quyHuEntry]
 const {orthodox:o,divine:d}=q.bodies.origin
 return [sum(o.exp)+sum(o.forms)+sum(o.worlds?.map(w=>w.exp))+sum(o.regions)+sum(o.great),
  sum(d.exp)+sum(d.powers)+sum(d.fields)+sum(d.origins),
  300000+q.breakthrough+(q.manifestation?.breakthrough||0)+(q.creation?.breakthrough||0)]
}
export function goal(s,t=s.quyHu?.target){
 const q=s.quyHu
 const make=(name,value,levels,action)=>{
  const next=levels.find(n=>n>value)??value
  // fourthTrack stops a single allocation at the next origin step.
  return {name,value,cap:t>=33?next:levels.at(-1),next,action}
 }
 if(!q)return make('Ngũ Tàng Hóa Khư',s.quyHuEntry,[300000])
 if(!Q.allowed(q,t))return null
 const {orthodox:o,divine:d}=q.bodies.origin
 if(t===15)return make('Dự trữ đột phá',[q.breakthrough,q.manifestation?.breakthrough,q.creation?.breakthrough][q.stage-1],[Q.stages[q.stage-1].threshold])
 if(t<10){
  if(q.stage===3)return make(Q.worldNames[t],o.worlds[t].exp,Q.worldLevels)
  if(q.stage===2)return make(Q.forms[t],o.forms[t],Q.formThresholds)
  const v=o.exp[t],f=Q.progress(v,t),cap=Q.limits[t]*2500
  let n=v+f.price-f.exp
  while(n<cap && Q.progress(n,t).rank===f.rank)n+=Q.progress(n,t).price
  return make(Q.domains[t],v,[n,cap],v+f.price-f.exp)
 }
 if(t>=26&&t<29)return make(Q.worldGroups[t-26]+' Đại Vực',o.regions[t-26],[Q.regionCost])
 if(t>=29&&t<33)return make(Q.greatNames[t-29],o.great[t-29],[Q.greatCosts[t-29]])
 const level=t<15?0:t<21?1:t<26?2:3,i=t-[10,16,21,33][level],cap=Q.costs[i]
 return make(['Thần Ngân','Thần Quyền','Thần Vực','Bản Nguyên'][level]+' · '+Q.powers[d.sources[i].power],
  [d.exp,d.powers,d.fields,d.origins][level][i],[[Math.ceil(cap*.33),Math.ceil(cap*.66),cap],Q.powerThresholds,Q.fieldLevels,Q.originLevels][level])
}
// Price the next grant against the actual rounding and resonance of this tick.
export function price(s,n){
 if(!s.quyHu||s.quyHu.stage!==1||s.quyHu.target>=10||n<=0)return n
 let lo=1,hi=n
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2)
  if(Q.credit(structuredClone(s.quyHu),mid)>=n)hi=mid
  else lo=mid+1
 }
 return lo
}
export function condition(s){
 const q=s.quyHu
 if(!q)return s.quyHuEntry===300000?'Sẵn sàng đột phá':'Tích lũy đủ 300.000 EXP'
 if(q.stage===4){
  const v=Q.unity(q)
  return v.complete?'Chính Thống viên mãn · '+v.finished+'/5 Bản Nguyên':v.count<3?'Hợp nhất đủ ba Đại Vực':Q.greatNames[v.step]
 }
 const done=[Q.summarize,Q.manifestations,Q.heavens][q.stage-1](q)
 if(done.ready)return 'Sẵn sàng đột phá'
 if(Q.allowed(q,15))return 'Đột phá còn thiếu '+(Q.stages[q.stage-1].threshold-(done.reserve??q.breakthrough)).toLocaleString('vi-VN')+' EXP'
 return [10,10,9][q.stage-1]-done.complete+' '+['Pháp Vực','Pháp Tướng','Tiểu Thế Giới'][q.stage-1]+' chưa hoàn thành'
}
export function apply(s,op){
 const q=s.quyHu
 if(op==='enter')return Q.enter(s)
 if(!q&&!Array.isArray(op))return false
 if(op==='ascend')return Q.ascend(q)
 if(op==='create')return Q.openHeavens(q)
 if(op==='unite')return Q.unite(q)
 if(op?.type==='found')return q?.stage===3&&Q.foundWorld(q,op)
 if(Number.isInteger(op)){
  if(!Q.allowed(q,op)||op===q.target)return false
  q.target=op
  return true
 }
 if(!Array.isArray(op)||!op.length||op.length>1000)return false
 let gain=0
 for(const n of op){
  const [a,b]=q?Q.stages[q.stage-1].rate:[300,400]
  if(!Number.isSafeInteger(n)||n<=0||n>1e9||op.length>1&&(n<a||n>b))return false
  const x=q?Q.credit(q,n):Math.min(n,300000-s.quyHuEntry)
  if(!x)break
  if(!q)s.quyHuEntry+=x
  gain+=x
  s.issued+=n
  s.spent+=x
  s.ticks++
 }
 s.last=gain
 return gain>0
}
export const pack=s=>({ids:s.ids,events:s.events})
export function unpack(data){
 const s=start(data.ids)
 if(!Array.isArray(data.events)||data.events.length>100000)throw Error('Nhật ký không hợp lệ.')
 for(const op of data.events){
  if(!apply(s,op))throw Error('Mốc không hợp lệ. Giữ nguyên hành trình.')
  s.events.push(op)
 }
 return s
}
export function readBook(text){
 const b=JSON.parse(text)
 if(b.version!==1||!Array.isArray(b.saves))throw Error('Sai định dạng bản lưu.')
 if(b.now)unpack(b.now)
 for(const save of b.saves){
  if(typeof save.name!=='string')throw Error('Sai tên mốc.')
  unpack(save)
 }
 return b
}
export function milestones(a,b,save){
 const p=a.quyHu,q=b.quyHu
 if(!q)return
 if(!p||p.stage!==q.stage){
  save(p?'Trước chuyển giai '+p.stage:'Trước đột phá Quy Hư',a)
  save((p?'Sau giai '+p.stage:'Sau đột phá')+' · Bắt đầu '+Q.stages[q.stage-1].name,b)
 }else if(q.stage<4){
  const done=[Q.summarize,Q.manifestations,Q.heavens][q.stage-1]
  const count=q.stage===3?9:10
  if(done(p).complete<count&&done(q).complete===count){
   save('Trước hoàn thành '+Q.stages[q.stage-1].name,a)
   save('Đủ nền tảng giai '+q.stage,b)
  }
 }else{
  const x=Q.unity(p),y=Q.unity(q)
  if(!x.complete&&y.complete){save('Trước hoàn thành Đại Thế Giới',a);save('Chính Thống viên mãn',b)}
  if(x.finished<5&&y.finished===5)save('Dị Tiên Lưu viên mãn',b)
  if(!x.eligible.god&&y.eligible.god)save('Song đạo viên mãn',b)
 }
}
