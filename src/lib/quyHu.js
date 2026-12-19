import {inherit,validSlot} from './divineRegistry.js'
export {powers,inherit} from './divineRegistry.js'

// Each body owns separate orthodox
// and divine tracks. A future split transfers ownership without copying XP.
export const stages = [
  { name:'Toái Không Thiên Đạo', orthodox:2500000, divine:1250000, rate:[400,500], threshold:200000 },
  { name:'Vạn Hóa Hư Thực', orthodox:3500000, divine:1750000, rate:[500,600], threshold:300000, form:[80000,120000,150000] },
  { name:'Ức Tưởng Thiên Khai', orthodox:4500000, divine:2250000, rate:[600,700], threshold:400000, worlds:9 },
  { name:'Triệu Pháp Quy Nhất', orthodox:5500000, divine:2750000, rate:[700,800], threshold:1000000, regions:3 },
]
export const domains = ['Thiên Đạo','Hỗn Độn','Thời Không','Luân Hồi','Nhân Quả','Vận Mệnh','Ngũ Hành','Sinh Mệnh','Hủy Diệt','Chân Giả']
export const ranks = ['Pháp Tắc Hỗn Mang','Sơ Khuy Đại Đạo','Pháp Tắc Hiển Hóa','Đại Đạo Giao Dung','Pháp Vực Đại Thành']
export const pairs = [
  [2,3,'Tuế Nguyệt Luân Chuyển'], [4,5,'Nhân Quả Túc Mệnh'], [7,8,'Sinh Diệt Luân Chuyển'],
  [1,6,'Hỗn Độn Diễn Hóa'], [0,9,'Thiên Địa Định Chân'],
]
export const costs = [150000,200000,250000,300000,350000]
export function enter(state) {
  if (state.realm!=='linh_tang' || state.quyHu || state.quyHuEntry!==300000) return false
  const sources = inherit(state)
  if (!sources) return false
  state.quyHu = {
    version:2, stage:1, target:0, breakthrough:0,
    bodies:{ origin:{ orthodox:{ exp:domains.map(()=>0) }, divine:{ sources, exp:costs.map(()=>0) } } },
  }
  state.realm='quy_hu'
  return true
}

export const limits = [150,150,120,100,100,100,100,60,60,60]
export function progress(exp,i) {
  const max = limits[i]
  let marks = 0
  for (const [step,count] of (max===150 ? [37,38,38,37] : Array(4).fill(max/4)).entries()) {
    const price = (step+1)*1000
    const earned = Math.min(count,Math.floor(exp/price))
    marks += earned
    exp -= earned*price
    if (earned<count) return {marks,exp,price,rank:Math.floor(4*marks/max)}
  }
  return {marks,exp:0,price:0,rank:4}
}

export function summarize(q) {
  const {orthodox,divine} = q.bodies.origin
  const fields = orthodox.exp.map(progress)
  const total = fields.reduce((sum,f)=>sum+f.marks,0)
  const echoes = pairs.map(([a,b])=> Math.floor(Math.min(fields[a].rank,fields[b].rank)/2))
  const complete = fields.filter(f=>f.rank===4).length
  const full = total===1000 && complete===10 && echoes.every(e=>e===2)
  const core = total===1000?'Đại Thành':total>=500?'Ngưng Tụ':'Sơ Hình'
  return {fields,total,echoes,complete,full,core,divine,ready:full && q.breakthrough===200000}
}

// Target 0..9 is a domain, 10..14 a gate, 15 the separate breakthrough reserve.
export function allowed(q,t) {
  for(const start of [10,16,21,33])if(t>=start && t<start+5 && !validSlot(q,t-start))return false
  if(q?.stage===4) return Boolean(fourthTrack(q,t))
  if(q?.stage===3) return Boolean(thirdTrack(q,t))
  if (q?.stage===2) return Boolean(secondTrack(q,t))
  if (q?.stage!==1 || !Number.isInteger(t) || t<0 || t>15) return false
  const {orthodox,divine} = q.bodies.origin
  if (t<10) return orthodox.exp[t]<limits[t]*2500
  if (t<15) return divine.exp[t-10]<costs[t-10]
  return summarize(q).full && q.breakthrough<200000
}

export function credit(q,amount) {
  if (!validJourney(q)) return 0
  const t = q.target
  if (!allowed(q,t) || !Number.isSafeInteger(amount) || amount<=0) return 0
  if (q.stage===2 || q.stage===3 || q.stage===4) {
    const [track,key,cap] = q.stage===4 ? fourthTrack(q,t) : q.stage===3 ? thirdTrack(q,t) : secondTrack(q,t)
    const gain = Math.min(amount,cap-track[key])
    track[key] += gain
    return gain
  }
  if (t===15) {
    const gain = Math.min(amount,200000-q.breakthrough)
    q.breakthrough+=gain
    return gain
  }
  const {orthodox,divine} = q.bodies.origin
  const i = t<10?t:t-10
  const track = t<10?orthodox:divine
  const cap = t<10?limits[i]*2500:costs[i]
  if (t<10) {
    const pair = pairs.findIndex(([a,b])=>a===t || b===t)
    // Snapshot resonance before this tick, round half up once.
    if (summarize(q).echoes[pair]) amount=Math.floor((105*amount+50)/100)
  }
  const gain = Math.min(amount,cap-track.exp[i])
  track.exp[i]+=gain
  return gain
}

export function ownsProgress(state,userId) {
  return !state?.quyHuOwner || state.quyHuOwner===userId
}

export const forms = ['Thiên Địa Pháp Điển','Hỗn Độn Hải','Tuế Nguyệt Trường Hà','Lục Đạo Luân Hồi','Nhân Quả Thiên Võng','Túc Mệnh Tinh Hà','Ngũ Hành Sơn Hà','Vạn Linh Đạo Thụ','Tịch Diệt Thâm Uyên','Chân Giả Huyễn Cảnh']
export const formSteps = ['Hóa Hư','Hóa Thực','Hư Thực Vô Tướng']
export const powerSteps = ['Thần Quyền Thức Tỉnh','Thần Quyền Hiển Hóa','Thần Quyền Chưởng Khống']
export const formThresholds = [80000,200000,350000]
export const powerThresholds = [75000,200000,350000]
export const finalExp = formThresholds[2]
export const phaseOf = (exp,thresholds=formThresholds) => thresholds.filter(n=>exp>=n).length

// No backfill on load. The transition is the only writer of the initial stage-II tracks.
export function ascend(q) {
  if (q?.stage!==1 || q.manifestation || !summarize(q).ready) return false
  const {orthodox,divine}=q.bodies.origin
  if (divine.sources?.length!==5 || divine.exp.length!==5 || orthodox.forms || divine.powers ||
      !limits.every((n,i)=>orthodox.exp[i]===n*2500)) return false
  orthodox.forms = forms.map(()=>0)
  divine.powers = costs.map(()=>0)
  q.manifestation = { breakthrough:0, previousTarget:q.target }
  q.stage=2
  q.target=0
  return true
}

export function manifestations(q) {
  const {orthodox,divine}=q.bodies.origin
  const exp=orthodox.forms
  const complete=exp.filter(value=>value===finalExp).length
  const unions=pairs.map(([a,b])=>exp[a]===finalExp && exp[b]===finalExp)
  const core=complete===10?'Bản Mệnh Pháp Tướng Đại Thành':complete>=5?'Bản Mệnh Pháp Tướng Sơ Hình':'Bản Mệnh Đạo Ngân'
  const full=complete===10 && unions.every(Boolean)
  const reserve=q.manifestation.breakthrough
  return {exp,divine,complete,unions,core,full,reserve,ready:full && reserve===stages[1].threshold}
}

// Keep numeric stage-I seal targets. A seal reaching its cap cannot silently become a power target.

export const worldNames=['Hỗn Độn','Ngũ Hành','Thái Hư','Tuế Nguyệt','Vạn Linh','Luân Hồi','Nhân Quả','Túc Mệnh','Chung Yên'].map(n=>n+' Giới')
export const worldGroups=['Căn Nguyên','Diễn Hóa','Siêu Nhiên']
export const worldLaws=[[1,6,9],[6,1,7],[9,2,0],[2,3,5],[7,6,3],[3,7,8],[4,5,0],[5,4,2],[8,1,3]]
export const worldSteps=['Ngưng Nguyên','Khai Thiên','Định Pháp','Diễn Vật','Thành Giới']
export const worldLevels=[50000,125000,225000,350000,500000]
export const fieldSteps=['Thần Vực Sơ Khai','Thần Quyền Phủ Vực','Thần Vực Đại Thành']
export const fieldLevels=[100000,250000,450000]
export const seedNames=['Bản Mệnh Pháp Tướng','Giới Chủng Sơ Sinh','Giới Chủng Trưởng Thành','Giới Chủng Viên Mãn']

// IDs 0..8 address worlds in stage III. 10..20 retain the old tracks, 21..25 address fields.
export function openHeavens(q) {
  if(q?.stage!==2 || q.creation || !manifestations(q).ready) return false
  const {divine,orthodox}=q.bodies.origin
  if(orthodox.forms.length!==10 || divine.sources?.length!==5 || divine.powers.length!==5 ||
    divine.exp.length!==5 || divine.fields || orthodox.worlds) return false
  orthodox.worlds=worldLaws.map(([primary],i)=>({
    id:i, group:Math.floor(i/3), primary, support:null, exp:0
  }))
  divine.fields=costs.map(()=>0)
  q.creation={previousTarget:q.target,breakthrough:0}
  q.stage=3
  q.target=-1
  return true
}

export function legalLaws(q,id,support) {
  if(q?.stage!==3 || !Number.isInteger(id) || !worldLaws[id] ||
    !Array.isArray(support) || support.length!==2) return false
  const laws=[worldLaws[id][0],...support]
  return new Set(laws).size===3 && laws.every(i=>Number.isInteger(i) && i>=0 && i<10 &&
    q.bodies.origin.orthodox.forms[i]===finalExp)
}

export function foundWorld(q,{id,support}) {
  if(!legalLaws(q,id,support)) return false
  const w=q.bodies.origin.orthodox.worlds[id]
  if(w?.id!==id || w.primary!==worldLaws[id][0] || w.support!==null || w.exp!==0) return false
  w.support=[...support]
  q.target=id
  return true
}

export function heavens(q) {
  const {orthodox:{worlds},divine}=q.bodies.origin
  const links=worlds.map((w,i)=>w.exp===worldLevels[4] && legalLaws(q,i,w.support))
  const complete=links.filter(Boolean).length
  const seed=Math.floor(complete/3)
  const reserve=q.creation.breakthrough
  return {worlds,links,complete,seed,divine,reserve,ready:complete===9 && reserve===stages[2].threshold}
}

function thirdTrack(q,t) {
  if(!Number.isInteger(t) || t<0 || t>25 || t===9) return null
  const {orthodox,divine}=q.bodies.origin
  let slot
  if(t<9) {
    const w=orthodox.worlds?.[t]
    if(w?.id!==t || w.primary!==worldLaws[t][0] || !legalLaws(q,t,w.support)) return null
    slot=[w,'exp',worldLevels[4]]
  } else if(t===15) {
    if(heavens(q).complete!==9) return null
    slot=[q.creation,'breakthrough',stages[2].threshold]
  } else if(t<=20) return secondTrack(q,t)
  else {
    const i=t-21
    if(!divine.sources[i] || divine.exp[i]!==costs[i] || divine.powers[i]!==finalExp) return null
    slot=[divine.fields,i,fieldLevels[2]]
  }
  const value=slot[0]?.[slot[1]]
  return Number.isSafeInteger(value) && value>=0 && value<slot[2]?slot:null
}

function secondTrack(q,t) {
  if (!Number.isInteger(t) || t<0 || t>20) return null
  const {orthodox,divine}=q.bodies.origin
  let slot
  if (t<10) slot=[orthodox.forms,t,finalExp]
  else if (t<15) slot=[divine.exp,t-10,costs[t-10]]
  else if (t===15) {
    if (!manifestations(q).full) return null
    slot=[q.manifestation,'breakthrough',stages[1].threshold]
  } else {
    if (!divine.sources[t-16] || divine.exp[t-16]!==costs[t-16]) return null
    slot=[divine.powers,t-16,finalExp]
  }
  const value=slot[0][slot[1]]
  return Number.isSafeInteger(value) && value>=0 && value<slot[2] ? slot : null
}

// Stage IV keeps targets 10–14, 16–20 and 21–25 for unfinished divine work.
// Separate targets for the four steps prevent overflow or implicit selection.
export const regionCost=750000
export const greatCosts=[500000,750000,1000000,1000000]
export const greatNames=['Tam Vực Giao Dung','Thiên Địa Định Hình','Vạn Pháp Quy Nhất','Đại Thế Giới Viên Mãn']
export const originLevels=[150000,350000,550000]
export const originNames=['Thần Vực Thu Liễm','Quyền Năng Quy Nguyên','Thần Quyền Viên Mãn']

export function unite(q) {
  if(q?.stage!==3 || q.unification) return false
  const {orthodox:o,divine:d}=q.bodies.origin
  if(o.regions || o.great || d.origins || o.worlds?.length!==9 ||
    !worldLaws.every(([law],i)=>o.worlds[i]?.id===i && o.worlds[i].primary===law &&
      o.worlds[i].group===Math.floor(i/3)) ||
    !heavens(q).ready || !costs.every((_,i)=>validSlot(q,i) && Number.isInteger(d.fields?.[i]))) return false
  o.regions=worldGroups.map(()=>0)
  o.great=greatCosts.map(()=>0)
  d.origins=costs.map(()=>0)
  q.unification={previousTarget:q.target}
  q.stage=4
  q.target=-1
  return true
}

function hasField(d,i) {
  return d.sources[i] && d.exp[i]===costs[i] && d.powers[i]===finalExp && d.fields[i]===fieldLevels[2]
}

export function unity(q) {
  const {orthodox:{regions,great},divine}=q.bodies.origin
  const count=worldGroups.filter((_,i)=>regions[i]===regionCost).length
  const step=greatCosts.findIndex((cap,i)=>great[i]!==cap)
  const complete=count===3 && step===-1
  const finished=costs.filter((_,i)=>validSlot(q,i) && hasField(divine,i) && divine.origins[i]===originLevels[2]).length
  const god=complete && finished===5
  return {regions,great,count,step,complete,finished,divine,
    eligible:{immortal:complete,god,dualFoundation:god && summarize(q).full}}
}

// References only. No new body, copied achievements, separation cost or transaction.
export const succession={
  immortal:{track:'orthodox',next:'Uẩn Thần',threshold:stages[3].threshold},
  god:{track:'divine',next:'Thần Tính',threshold:stages[3].threshold},
  dual:{requiresSeparation:true}
}

function fourthTrack(q,t) {
  if(!Number.isInteger(t) || t<10 || t===15 || t>37) return null
  if(t<=25) return thirdTrack(q,t)
  const {regions,great,count,step,divine:d}=unity(q)
  let slot
  if(t<29) slot=[regions,t-26,regionCost]
  else if(t<33) {
    if(count!==3 || step!==t-29) return null
    slot=[great,step,greatCosts[step]]
  } else {
    const i=t-33
    if(!hasField(d,i)) return null
    slot=[d.origins,i,originLevels.find(n=>n>d.origins[i])]
  }
  const v=slot[0][slot[1]]
  return Number.isSafeInteger(v) && v>=0 && v<slot[2]?slot:null
}

// Validate persisted tracks without inventing progress or replacing the source slots.
// Broken source links are handled per slot by reconcile/validSlot.
export function validJourney(q) {
  const o=q?.bodies?.origin?.orthodox,d=q?.bodies?.origin?.divine
  const amount=(x,cap)=>Number.isSafeInteger(x)&&x>=0&&x<=cap
  const track=(values,caps)=>Array.isArray(values)&&values.length===caps.length&&
    caps.every((cap,i)=>amount(values[i],cap))
  if(![1,2].includes(q?.version)||![1,2,3,4].includes(q.stage)||!o||!d)return false
  if(!track(o.exp,limits.map(n=>n*2500))||!track(d.exp,costs)||!amount(q.breakthrough,200000))return false
  if(q.stage===1)return true
  if(!track(o.forms,forms.map(()=>finalExp))||!track(d.powers,costs.map(()=>finalExp))||
     !amount(q.manifestation?.breakthrough,300000))return false
  if(q.stage===2)return true
  if(!track(d.fields,costs.map(()=>fieldLevels[2]))||!amount(q.creation?.breakthrough,400000)||
     !Array.isArray(o.worlds)||o.worlds.length!==9)return false
  if(!worldLaws.every(([primary],id)=>{
    const w=o.worlds[id]
    return w?.id===id&&w.primary===primary&&w.group===Math.floor(id/3)&&amount(w.exp,worldLevels[4])&&
      (w.support===null?w.exp===0&&q.stage===3:legalLaws({...q,stage:3},id,w.support))
  }))return false
  return q.stage===3||Boolean(q.unification&&track(o.regions,worldGroups.map(()=>regionCost))&&
    track(o.great,greatCosts)&&track(d.origins,costs.map(()=>originLevels[2])))
}

export function safeJourneyState(state) {
  return state?.realm!=='quy_hu'||validJourney(state.quyHu)
}

// Only local successful reading commits enqueue a presentation. Never serialize it.
const screenings=new Map()
export function queueUnityFilm(profile,owner,q) {
  const {count,complete}=unity(q)
  const film=q.target===32 && complete?'van-phap':
    q.target>=26 && q.target<=28 && count===3?'cuu-gioi':null
  if(film) screenings.set(profile,{owner,film})
}
export function takeUnityFilm(profile,owner,q) {
  const pending=screenings.get(profile)
  if(!pending || pending.owner!==owner) return null
  screenings.delete(profile)
  const {count,complete}=unity(q)
  return (pending.film==='van-phap'?complete:count===3 && !complete)?pending.film:null
}
