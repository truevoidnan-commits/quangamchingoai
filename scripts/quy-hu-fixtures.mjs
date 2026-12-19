import {registry,byPower} from '../src/lib/divineRegistry.js'
import {unite,greatCosts} from '../src/lib/quyHu.js'
import {DAO_ANH_LIST} from '../src/lib/daoAnhData.js'
import {openHeavens,foundWorld,worldLevels,worldLaws,fieldLevels,enter,limits,costs,ascend,forms,finalExp,formThresholds,powerThresholds} from '../src/lib/quyHu.js'

export const labels = [
  'Chưa đủ điều kiện','Linh Tàng Đại Viên Mãn','Tích lũy 300.000 EXP','Sẵn sàng Ngũ Tàng Hóa Khư',
  'Dị tượng đột phá','Quy Hư Sơ Thành','Khư Thổ nguyên sơ','Sơ Khuy Đại Đạo','Pháp Tắc Hiển Hóa',
  'Đại Đạo Giao Dung','Pháp Vực Đại Thành','Cộng Minh Sơ Thành','500 Đạo Ngân','Gần Đại Viên Mãn',
  '1.000 Đạo Ngân','Tích lũy 200.000 EXP','Sẵn Sàng Đột Phá','Chưa tu luyện Thần Ngân',
  'Hồn Ti Ngưng Tụ','Thần Quyền Ngưng Hình','Sắp khắc Thần Ngân','Một Thần Ngân','Ba Thần Ngân',
  'Năm Thần Ngân','Bộ Thần Quyền thứ nhất','Bộ Thần Quyền thứ hai',
]

export function fixture(index,slots) {
  const selected=(slots ?? (index===25?[1,3,9,11,12]:[7,0,2,4,5])).map(x=>typeof x==='string'?byPower.get(x):original[x])
  const pool=Array.from(new Set([...selected,...original,...registry]))
  const daoAnhs=['lamp','artifact'].flatMap(type=>pool.filter(r=>r.sourceType===type).slice(0,type==='lamp'?5:8))
    .map(r=>DAO_ANH_LIST.find(x=>x.id===r.definitionId)).map(d=>({id:d.id,name:d.name,currentKiep:5}))
  const linhTangs=selected.map(({definitionId},i)=>({
    id:i+1, isGateOpen:true, isInitialized:true, type:'than_tang', isThanLinhThai:index!==0 || i!==4,
    sourceDaoAnhId:daoAnhs.find(d=>d.id===definitionId).id, sourceDaoAnhName:daoAnhs.find(d=>d.id===definitionId).name, name:daoAnhs.find(d=>d.id===definitionId).name,
  }))
  const state={realm:'linh_tang',daoAnhs,linhTangs,quyHuEntry:index<2?0:index===2?145600:300000}
  if (index<4) return state
  if (!enter(state)) throw Error('Fixture source mismatch')
  const q=state.quyHu
  const {orthodox,divine}=q.bodies.origin
  if (index>=7 && index<=10) orthodox.exp[0]=[39000,113000,227000,375000][index-7]
  if (index===11) {orthodox.exp[2]=90000;orthodox.exp[3]=75000;q.target=2}
  if (index===12) orthodox.exp=limits.map(n=>n===150?113000:n*750)
  if (index>=13 && index<=16) {
    orthodox.exp=limits.map(n=>n*2500)
    if (index===13) {orthodox.exp[9]-=100;q.target=9}
    if (index>=15) {q.target=15;q.breakthrough=index===15?80000:200000}
  }
  if (index>=17) {
    q.target=10
    if (index<=20) divine.exp[0]=[0,30000,75000,149999][index-17]
    if (index>=21 && index<=23) divine.exp=costs.map((n,i)=>i<[1,3,5][index-21]?n:0)
  }
  return state
}

const original='ma_dao hon_don luan_hoi hu_vo than_the thoi_khong tran_phap thien_dao tao_hoa thai_duong hoang_tuyen loi_dinh kiem_dao'.split(' ').map(k=>byPower.get(k))
const legacy=registry.filter(r=>r.powerId===r.legacy)
function group(params,p){
  const ids=params.get('group')?.split(',')
  if(ids && ids.length===5 && new Set(ids).size===5 && ids.every(k=>byPower.has(k)))return ids
  const pool=p<legacy.length && !params.has('powerId')?legacy:registry
  return Array.from({length:5},(_,i)=>pool[(p+i)%pool.length].powerId)
}
function powerIndex(params){
  if(params.has('powerId'))return registry.findIndex(x=>x.powerId===params.get('powerId'))
  const p=Number(params.get('power'))
  return Number.isInteger(p)&&p>=0&&p<registry.length?p:-1
}
export const examples=[
  ['birth','Dị tượng Vạn Hóa Hư Thực'],['start','Vạn Hóa Hư Thực sơ thành'],
  ['3','Ba Pháp Tướng'],['5','Năm Pháp Tướng · Bản Mệnh Sơ Hình'],
  ['9','Chín Pháp Tướng'],['10','Mười Pháp Tướng · Bản Mệnh Đại Thành'],
  ['partial','Hoàn thiện Thần Ngân còn thiếu'],['awake','Thần Quyền Thức Tỉnh'],
  ['reveal','Thần Quyền Hiển Hóa'],['master','Thần Quyền Chưởng Khống'],
  ['set1','Năm Thần Quyền I'],['set2','Năm Thần Quyền II'],
  ['full','Vạn Hóa Hư Thực Đại Viên Mãn'],['ready','Sẵn Sàng Đột Phá Ức Tưởng Thiên Khai'],
]
export function stageTwo(params) {
  const mode=params.get('vh')
  const number=(name,length)=>{
    const n=Number(params.get(name))
    return Number.isInteger(n)&&n>=0&&n<length?n:0
  }
  const power=Math.max(0,powerIndex(params))
  const slots=mode==='power'?group(params,power):
    mode==='set2'?[1,3,9,11,12]:undefined
  const state=fixture(16,slots)
  const q=state.quyHu
  const {divine,orthodox}=q.bodies.origin
  if (!['birth','start','ready'].includes(mode)) divine.exp=[...costs]
  if (!ascend(q)) throw Error('Invalid stage transition')
  let inside=null
  const count=['3','5','9','10'].includes(mode)?Number(mode):['full','ready','union'].includes(mode)?10:0
  if (count) {
    orthodox.forms=domainsOrder(count)
    q.target=count===10?15:orthodox.forms.indexOf(0)
  }
  if (mode==='form'){
    inside=number('domain',10)
    orthodox.forms[inside]=[0,...formThresholds][number('phase',4)]
    q.target=inside
  }
  if (mode==='union') inside=20+number('pair',5)
  if (['partial','awake','reveal','master','power'].includes(mode)){
    inside=10
    q.target=16
    if(mode==='partial'){divine.exp[0]=costs[0]-250;q.target=10}
    else divine.powers[0]=powerThresholds[mode==='power'?1:['awake','reveal','master'].indexOf(mode)]
  }
  if(mode==='set1'||mode==='set2'||mode==='full') divine.powers.fill(finalExp)
  if(mode==='ready') q.manifestation.breakthrough=300000
  return {state,inside}
}

function domainsOrder(count) {
  const order=[2,3,7,8,0,1,6,4,5,9]
  return forms.map((_,i)=>order.indexOf(i)<count?finalExp:0)
}


export const heavensExamples=[
  ['birth','Dị tượng Khai Thiên'],['start','Ức Tưởng sơ thành · Cửu Giới chưa mở'],
  ['choose','Chọn pháp tắc'],['different','Vạn Linh · Thời Không và Vận Mệnh'],
  ['3','3/9 · Giới Chủng Sơ Sinh'],['6','6/9 · Giới Chủng Trưởng Thành'],['9','9/9 · Giới Chủng Viên Mãn'],
  ['seal','Bổ tu Thần Ngân'],['power','Bổ tu Thần Quyền'],['set1','Năm quyền I'],['set2','Năm quyền II'],
  ['full','Ức Tưởng Thiên Khai Đại Viên Mãn'],['ready','Sẵn Sàng Đột Phá Triệu Pháp Quy Nhất']
]

export function stageThree(params){
  const mode=params.get('tk')
  const number=(name,max)=>{
    const n=Number(params.get(name))
    return Number.isInteger(n) && n>=0 && n<=max?n:0
  }
  const p=Math.max(0,powerIndex(params))
  const slots=mode==='field'?group(params,p):
    mode==='set2'?[1,3,9,11,12]:undefined
  const state=fixture(16,slots)
  const q=state.quyHu
  const {orthodox,divine}=q.bodies.origin
  if(!ascend(q)) throw Error('stage II')
  orthodox.forms.fill(finalExp)
  q.manifestation.breakthrough=300000
  if(!['birth','start','seal','ready'].includes(mode)){
    divine.exp=[...costs]
    if(mode!=='power') divine.powers.fill(finalExp)
  }
  if(!openHeavens(q)) throw Error('stage III')
  let inside=null
  const count=mode==='ready'||mode==='full'?9:['3','6','9'].includes(mode)?Number(mode):0
  const populate=(id,phase,support=worldLaws[id].slice(1))=>{
    if(!foundWorld(q,{id,support})) throw Error('fixture laws')
    orthodox.worlds[id].exp=worldLevels[phase-1]||0
  }
  const order=[0,4,7,1,5,8,2,3,6]
  order.slice(0,count).forEach(i=>populate(i,5))
  q.target=count===9?15:-1
  if(count===3||count===6)populate(order[count],3)
  if(mode==='world'){
    inside=number('world',8)
    const phase=number('phase',5)
    if(phase)populate(inside,phase)
  }
  if(mode==='choose')inside=4
  if(mode==='different'){inside=4;populate(4,5,[2,5])}
  if(mode==='field'){
    inside=10
    divine.fields[0]=fieldLevels[number('phase',3)-1]||0
    q.target=21
  }
  if(mode==='seal'){inside=10;divine.exp[0]=costs[0]-400;q.target=10}
  if(mode==='power'){inside=10;divine.powers[0]=finalExp-400;q.target=16}
  if(['set1','set2','full'].includes(mode))divine.fields.fill(450000)
  if(mode==='ready')q.creation.breakthrough=400000
  return {state,inside}
}

export function stageFour(params) {
  const mode=params.get('qn')
  const n=(k,max)=>Math.max(0,Math.min(max,Number(params.get(k))|0))
  const p=Math.max(0,powerIndex(params))
  const state=fixture(16,group(params,p))
  const q=state.quyHu
  const {orthodox:o,divine:d}=q.bodies.origin
  ascend(q)
  o.forms.fill(finalExp)
  q.manifestation.breakthrough=300000
  openHeavens(q)
  worldLaws.forEach((laws,id)=>{
    foundWorld(q,{id,support:params.has('alt')?[...Array(10).keys()].filter(x=>!laws.includes(x)).slice(0,2):laws.slice(1)})
    o.worlds[id].exp=500000
  })
  q.creation.breakthrough=400000
  if(!unite(q)) throw Error('Stage IV')
  let inside=null
  const phase=n('phase',3)
  const mask=['great','full','all','cuu-gioi','van-phap'].includes(mode)?7:n('mask',7)
  o.regions=o.regions.map((_,i)=>mask&(1<<i)?750000:0)
  if(mode==='region'){
    inside=n('region',2)
    o.regions[inside]=[0,375000,750000][Math.min(phase,2)]
    q.target=26+inside
  }
  if(mode==='great'){
    inside=3
    o.great=greatCosts.map((cap,i)=>i<phase?cap:i===phase?cap/2:0)
    q.target=29+phase
  }
  if(['full','all','van-phap'].includes(mode)) o.great=[...greatCosts]
  if(['divine','power','all','origins'].includes(mode)){
    d.exp=[...costs]
    d.powers.fill(finalExp)
    d.fields.fill(450000)
    if(mode==='divine')d.origins=[0,110000,230000,390000,550000]
    if(mode==='power'){
      inside=10
      d.origins[0]=[75000,230000,550000][Math.min(phase,2)]
      q.target=33
    }
    if(mode==='origins'||mode==='all')d.origins.fill(550000)
  }
  return {state,inside}
}

// Isolated previews use the same five inherited slots and thresholds as the gallery.
export function journey(params){
  const stage=Number(params.get('journey'))
  const power=powerIndex(params)
  const phase=Number(params.get('phase'))
  if(![1,2,3,4].includes(stage)||![0,1,2,3].includes(phase)||!Number.isInteger(power)||power<0||power>=registry.length)return null
  const args=new URLSearchParams({power,phase:stage===4?Math.max(0,phase-1):phase})
  if(params.has('powerId'))args.set('powerId',params.get('powerId'))
  if(params.has('group'))args.set('group',params.get('group'))
  if(stage===4){args.set('qn','power');return stageFour(args)}
  if(stage===3){args.set('tk','field');return stageThree(args)}
  if(stage===2){
    args.set('vh','power')
    const view=stageTwo(args)
    view.state.quyHu.bodies.origin.divine.powers[0]=powerThresholds[phase-1]||0
    return view
  }
  const state=fixture(17,group(params,power))
  state.quyHu.bodies.origin.divine.exp[0]=Math.floor(costs[0]*[0,.22,.52,1][phase])
  return {state,inside:10}
}
