import { DAO_ANH_LIST } from './daoAnhData.js'

// Historical IDs are evidence for validating a v1 snapshot only.
const entries = [
  ["lamp","nguyen_thuy_thien_ma","Nguyên Thủy Thiên Ma Đăng","ma_dao","Nhiếp Tâm","ma_dao","#da9df3","Thần niệm lan trên mặt nước, gọi dậy những ký ức đã chìm sâu.","Tầng tầng tâm cảnh hiện bóng trên biển thần thức."],
  ["lamp","hon_don_so_khai","Hỗn Độn Sơ Khai Đăng","hon_don","Hỗn Độn","hon_don","#c3aeed","Bản nguyên cuộn trào, xóa ranh giới giữa trời và biển.","Núi sông tan về một dòng bản nguyên."],
  ["lamp","cuu_chuyen_luan_hoi","Cửu Chuyển Luân Hồi Đăng","luan_hoi","Luân Hồi","luan_hoi","#a5e5ca","Hai dòng sinh tử gặp nhau dưới vòng luân chuyển.","Khắp cõi, mỗi lần tàn lụi lại mở ra một kiếp sống."],
  ["lamp","chung_yen_tich_diet","Chung Yên Tịch Diệt Đăng","hu_vo","Chung Yên","hu_vo","#dcaaff","Nhật thực phủ xuống, vạn vật tan dần thành tro.","Bóng nhật thực cuốn tàn quang khỏi vạn vật."],
  ["lamp","khoi_nguyen_thoi_khong","Khởi Nguyên Thời Không Đăng","thoi_khong","Thời Không","thoi_khong","#9dd6ff","Mỗi tầng tinh thể lưu giữ một khoảnh khắc khác nhau.","Từng lớp không gian trôi qua những thời khắc khác nhau."],
  ["lamp","thai_co_than_long","Thái Cổ Thần Long Đăng","than_the","Bất Hoại","than_the","#dfb18a","Long văn nhập huyền thiết, thân rồng vững tựa sơn hà.","Long văn phủ sơn hà, giữ vạn vật bất diệt."],
  ["lamp","tinh_ha_dich_dao","Tinh Hà Dịch Đạo Đăng","tran_phap","Tinh Hà","tran_phap","#b7ccff","Tinh tú kết thành quỹ đạo trên đài quan thiên.","Quỹ đạo của muôn sao chuyển theo một niệm."],
  ["artifact","tao_hoa_ngoc_diep","Tạo Hóa Ngọc Điệp","tao_hoa","Tạo Hóa","tao_hoa","#8ae8bf","Một cánh sen mở, sinh cơ tràn khắp núi rừng.","Sinh cơ lan khắp từng tấc đất."],
  ["artifact","kim_o_luyen_van_linh","Kim Ô Luyện Vạn Linh","thai_duong","Phần Thiên","thai_duong","#ffac77","Kim Ô tung cánh, nhật diễm cháy dọc chân trời.","Thiên hỏa tràn qua chín tầng mây."],
  ["lamp","hoang_tuyen_bi_ngan","Hoàng Tuyền Bỉ Ngạn Đăng","hoang_tuyen","Sinh Tử","hoang_tuyen","#b5e5fd","Hồn hỏa dẫn đường qua đôi bờ sinh tử.","Hồn hỏa dẫn đường giữa hai bờ sinh tử."],
  ["artifact","hon_don_diet_the_loi_tri","Hỗn Độn Diệt Thế Lôi Trì","loi_dinh","Thiên Phạt","loi_dinh","#bbaaff","Thiên lôi giáng xuống, kiếp vân vỡ thành ngàn tia điện.","Kiếp lôi trải từ đỉnh trời tới tận vực sâu."],
  ["artifact","thao_tu_kiem_quyet","Thảo Tự Kiếm Quyết","kiem_dao","Trảm Đạo","kiem_dao","#dbe7fa","Một đường kiếm khí chém đứt đạo tắc giữa trời.","Kiếm khí phân tách cả không gian và đạo tắc."],
  ["lamp","thien_dao_chi_ton","Thiên Đạo Chí Tôn Đăng","thien_dao","Trật Tự","thien_dao","#f4deac","Thần văn trải khắp đạo bi, lập lại trật tự càn khôn.","Thần văn định lại trật tự khắp thiên địa."],
  ["lamp","hong_mong_bat_diet","Hồng Mông Bất Diệt Đăng","hong_mong","Hồng Mông","hon_don","#d6a1ff","Nguyên khí bất diệt, căn nguyên tồn tại vượt qua sự hủy diệt của thiên địa.","Từ kẽ đá của những phế thành, mạch khí tím lại đâm chồi."],
  ["lamp","sang_the_ban_nguyen","Sáng Thế Bản Nguyên Đăng","sang_the","Sáng Thế","hon_don","#fff2b4","Khai mở thiên địa và kiến lập thế giới từ trạng thái chưa thành hình.","Trời nâng cao một thước, dưới vực sâu lại hiện thêm một dải sơn hà."],
  ["lamp","van_menh_hu_vo","Vận Mệnh Hư Vô Đăng","van_menh","Vận Mệnh","thoi_khong","#a8dffc","Quan sát, định hướng và hội tụ những kết cục khả dĩ.","Muôn dòng tương lai cùng hiện, một dòng dần sáng rõ."],
  ["lamp","tuc_menh_nhan_qua","Túc Mệnh Nhân Quả Đăng","nhan_qua","Nhân Quả","luan_hoi","#f69f83","Chi phối mối liên kết giữa nguyên nhân và kết quả.","Một gợn sóng nơi đầu nguồn lay động cả những miền cách biệt."],
  ["lamp","toi_cao_thien_menh","Tối Cao Thiên Mệnh Đăng","thien_menh","Thiên Mệnh","than_the","#f4d893","Xác lập, ban phát và công nhận thiên mệnh.","Thiên thư mở giữa tầng mây, pháp chỉ in xuống từng mệnh cách."],
  ["lamp","nguyen_gioi_hon_co","Nguyên Giới Hỗn Cổ Đăng","thai_co","Thái Cổ","tao_hoa","#98daca","Nắm giữ những lực lượng nguyên thủy của thiên địa cổ xưa.","Cự thú thức giấc trong lòng núi, cổ khí lại tràn khắp đại hoang."],
  ["lamp","cam_ky_cuc_dao","Cấm Kỵ Cực Đạo Đăng","cam_ky","Cấm Kỵ","ma_dao","#e35c86","Phong cấm hoặc làm gián đoạn sự vận hành của những pháp tắc và hiện tượng bị cấm.","Dòng thác lặng giữa lưng trời khi cấm văn hiện lên."],
  ["lamp","dao_tam_chung_ma","Đạo Tâm Chủng Ma Đăng","tien_ma","Tiên Ma","ma_dao","#e5bfc6","Nhất niệm thành Tiên, nhất niệm thành Ma; chuyển hóa giữa hai bản chất đối lập.","Một niệm chuyển dời, tiên sơn mọc ma căn, ma thổ lại trổ hoa."],
  ["lamp","tan_tien_phe_than","Tàn Tiên Phệ Thần Đăng","phe_than","Phệ Thần","ma_dao","#bbb1ff","Thôn phệ thần tính, thần quang và uy năng còn sót lại.","Từng mảnh thần đình tan vào vực thẳm, hóa thành thần lực."],
  ["artifact","nguyen_thuy_thai_so_ma_kinh","Nguyên Thủy Thái Sơ Ma Kinh","thien_ma","Thiên Ma","ma_dao","#c188f6","Ma tính nguyên sơ, xâm thực và diễn hóa vạn đạo thành ma.","Ma văn lan qua sườn núi, vạn đạo dần nhuốm ma khí."],
  ["artifact","dao_menh_thien_ma_cong","Đạo Mệnh Thiên Ma Công","dao_menh","Đạo Mệnh","ma_dao","#f99885","Chi phối vận số, thọ nguyên và sự tồn vong của con đường tu đạo.","Thọ nguyên cạn đến đâu, những bậc thềm trên đạo đồ rạn vỡ đến đó."],
  ["artifact","ngu_hanh_dai_dong_thien","Ngũ Hành Đại Động Thiên","ngu_hanh","Ngũ Hành","tao_hoa","#8ef1b9","Chuyển hóa vật chất theo quy luật sinh khắc của Kim, Mộc, Thủy, Hỏa, Thổ.","Quặng chảy thành sông, rừng mọc ven bờ, lửa qua lại bồi thành đất."],
  ["artifact","mac_sat_tien_phach","Mặc Sát Tiên Phách","mac_sat","Mặc Sát","ma_dao","#bcd2dc","Xóa bỏ dấu vết, ấn ký và khả năng truy nguyên sự tồn tại.","Mực rút khỏi núi sông, cả dấu chân người xưa cũng biến mất."],
  ["artifact","huyen_hoang_diet_the_bien","Huyền Hoàng Diệt Thế Biến","thien_khuynh","Thiên Khuynh","than_the","#fbb76b","Chi phối sức nặng của thiên địa, khiến trời đất đảo chiều và nghiền ép vạn vật.","Trời nghiêng xuống, sức nặng thiên tầng ép đại địa uốn cong."],
  ["artifact","am_duong_hon_don_nguyen_can","Âm Dương Hỗn Độn Nguyên Căn","am_duong","Âm Dương","hon_don","#e6e2d8","Phân hóa, tương sinh, tương khắc và hợp nhất hai cực đối lập của vạn vật.","Sóng đêm dâng lên đón nắng, ánh ngày lắng xuống thành triều."],
  ["artifact","tam_sinh_luan_hoi_an","Tam Sinh Luân Hồi Ấn","tam_sinh","Tam Sinh","luan_hoi","#91d6ec","Kết nối và đồng hiện ba kiếp tồn tại.","Trên cùng một nền đá, cổ tự đồng thời dựng lên, hưng thịnh và hoang phế."],
  ["artifact","tran_nguc_minh_vuong_the","Trấn Ngục Minh Vương Thể","tran_nguc","Trấn Ngục","than_the","#87a1d2","Giam cầm, phong tỏa và trấn áp thần hồn trong các tầng tồn tại.","Từng tầng thần ngục khép lại, phong kín lối về của hồn phách."],
  ["artifact","thai_so_than_vuong_the","Thái Sơ Thần Vương Thể","thai_so","Thái Sơ","than_the","#fcedad","Nắm giữ trạng thái nguyên sơ của thần tính, trước khi các hình thái đại đạo hoàn chỉnh.","Trong biển mây tĩnh lặng, những cột thần quang đầu tiên trỗi dậy."],
  ["artifact","tien_thien_thanh_the_dao_thai","Tiên Thiên Thánh Thể Đạo Thai","tien_thien","Tiên Thiên","than_the","#bcfbe4","Nắm giữ bản chất tiên thiên chưa bị hậu thiên biến đổi, trực tiếp thai nghén và diễn hóa đạo pháp.","Đạo văn tự kết dọc theo gân lá, lan thành mạch núi."],
  ["artifact","tha_hoa_tu_tai_dai_phap","Tha Hóa Tự Tại Đại Pháp","tha_hoa","Tha Hóa","thoi_khong","#a8dcec","Chuyển hóa bản thể thành những hình thái tồn tại khác.","Một bóng hóa muôn hình, vảy rồng mở ra thành cánh bướm."],
  ["artifact","tieu_tuc_menh_thuat","Tiểu Túc Mệnh Thuật","nghich_menh","Nghịch Mệnh","luan_hoi","#ff8197","Can thiệp và thay đổi một phần số mệnh đã được xác lập.","Dòng mệnh số chảy ngược qua vách đá, mở một lối chưa từng có."],
  ["artifact","con_bang_tien_phap","Côn Bằng Tiên Pháp","tieu_dao","Tiêu Dao","than_the","#81dbff","Thoát ly ràng buộc của thiên địa, tự tại giữa vạn giới.","Biển dâng thành trời, cánh Côn Bằng vượt khỏi đường chân trời."],
  ["artifact","trung_dong","Trùng Đồng","dong_chan","Động Chân","than_the","#c29bfd","Nhìn thấu hư giả và căn nguyên của sự tồn tại.","Từng lớp ảo sơn tách ra, để lộ mạch pha lê ở tận đáy vực."],
  ["artifact","cuu_kiep_loi_nguc_kiem_phap","Cửu Kiếp Lôi Ngục Kiếm Pháp","cuu_kiep","Cửu Kiếp","kiem_dao","#c0b8ff","Kiến lập hệ thống chín tầng kiếp nạn và khảo nghiệm.","Mỗi nhịp lôi đình mở thêm một tầng kiếm ngục."],
  ["artifact","hong_tran_ngung_vong_anh_hao_nguyet","Tỉnh Trung Lao Nguyệt","kinh_tuong","Kính Tượng","thoi_khong","#cfe9ff","Biến ảnh phản chiếu thành thực thể, làm mờ ranh giới giữa hình tượng và chân thực.","Bóng thành dưới nước kết đá, nhô lên khỏi mặt hồ."],
  ["artifact","tam_thu_dao","Tam Thu Đao","tue_nguyet","Tuế Nguyệt","kiem_dao","#eba259","Chi phối quá trình già cỗi, suy tàn và dấu tích mà thời gian để lại.","Từ đầu non đến cuối dốc, lá xanh đã úa, mái ngói đã phủ tuyết."],
  ["artifact","thuong_thuong_hac_huyet","Thượng Thương Hắc Huyết","hac_huyet","Hắc Huyết","ma_dao","#ab486b","Xâm nhiễm và chuyển hóa bản chất tồn tại, khiến huyết mạch và đạo căn dị biến.","Hắc huyết theo địa mạch lan vào rừng, rễ đen trổ nhánh đỏ sẫm."],
  ["artifact","diet_the_loi_viem_dong","Diệt Thế Lôi Viêm Đồng","kiep_viem","Kiếp Viêm","loi_dinh","#ff7357","Gieo kiếp hỏa từ bên trong bản thể, khiến kiếp lực và hỏa lực cùng hiển hóa.","Lửa thức dậy trong lòng đá, lôi quang thoát ra theo từng vết nứt."],
  ["artifact","de_kiem","Đế Kiếm","vo_thuong","Vô Thượng","kiem_dao","#f6ddb1","Kiếm đạo chí cao, vạn kiếm quy phục, vượt lên trên những hình thái kiếm đạo thông thường.","Vạn kiếm cúi đầu, kiếm ý vẫn còn khi lưỡi kiếm đã tan."],
]
export const phases = [
  ['Hồn Ti Ngưng Tụ','Thần Quyền Ngưng Hình','Thần Ngân Khắc Khư'],
  ['Thức Tỉnh','Hiển Hóa','Chưởng Khống'],
  ['Thần Vực Sơ Khai','Thần Quyền Phủ Vực','Thần Vực Đại Thành'],
  ['Thần Vực Thu Liễm','Quyền Năng Quy Nguyên','Thần Quyền Viên Mãn'],
]
export const registry = entries.map(([sourceType,sourceId,origin,powerId,name,legacy,color,description,influence])=>{
  const definitionId=DAO_ANH_LIST.find(d=>d.sourceType===sourceType && d.sourceId===sourceId)?.id
  const assets=['seal-','world-','province-','source-'].map(prefix=>prefix+powerId)
  return {sourceType,sourceId,definitionId,origin,powerId,name,legacy,color,description,influence,
    assets,motion:powerId,backdrop:assets[powerId==='thien_dao'?2:1],phases}
})
const byDefinition=new Map(registry.map(r=>[r.definitionId,r]))
const bySource=new Map(registry.map(r=>[r.sourceId,r]))
export const byPower=new Map(registry.map(r=>[r.powerId,r]))
export const powers=Object.fromEntries(registry.map(r=>[r.powerId,r.name]))
export const spirits=Object.fromEntries(registry.map(r=>[r.powerId,[r.color,r.description]]))
export const influence=Object.fromEntries(registry.map(r=>[r.powerId,r.influence]))

function resolve(state,slotId){
  if(!Array.isArray(state.linhTangs)||!Array.isArray(state.daoAnhs))return null
  const gate=state.linhTangs.find(g=>g?.id===slotId)
  if(!gate?.isInitialized || !gate.isGateOpen || !gate.isThanLinhThai || gate.type!=='than_tang' || !gate.sourceDaoAnhId)return null
  const matches=state.daoAnhs.filter(d=>d?.id===gate.sourceDaoAnhId)
  if(matches?.length!==1)return null
  const [dao]=matches
  const direct=byDefinition.get(dao.id) || bySource.get(dao.id)
  const evidence=direct?[direct]:[]
  for(const [type,ids] of [['lamp',[dao.lampId,gate.sourceLampId,gate.lampId]],['artifact',[dao.artifactId,gate.sourceArtifactId,gate.artifactId]]]){
    for(const id of ids)if(id!=null){
      const r=bySource.get(id)
      // The sandbox preset historically stored this artifact in both lamp fields.
      const preset=dao.id==='da_4_am_duong' && id==='am_duong_hon_don_nguyen_can' &&
        dao.lampId===id && gate.sourceLampId===id
      if(r?.sourceType!==type && !preset)return null
      evidence.push(r)
    }
  }
  const [r]=evidence
  if([dao,gate].some(x=>(x.definitionId!=null&&x.definitionId!==r?.definitionId) ||
    (x.sourceId!=null&&x.sourceId!==r?.sourceId) || (x.sourceType!=null&&x.sourceType!==r?.sourceType)))return null
  if(!r || evidence.some(x=>x!==r) || (gate.artId!=null && gate.artId!==r.sourceId))return null
  return {id:dao.id,definition:r.definitionId,sourceType:r.sourceType,sourceId:r.sourceId,slotId,name:dao.name,power:r.powerId}
}
export function resolveSlots(state){
  const slots=Array.from({length:5},(_,i)=>resolve(state,i+1))
  return slots.map(x=>x && state.linhTangs?.length===5 && !slots.some(y=>y!==x && (y?.definition===x.definition || y?.id===x.id)) ? x : null)
}
export function inherit(state){
  const slots=resolveSlots(state)
  return slots.every(Boolean) ? slots : null
}
// If a v1 snapshot is only partially verifiable, expose the verified identities
// for display and targeting without persisting a partial migration.
const partial = new WeakMap()
export function verifiedSource(q,i){
  const a=partial.get(q) ?? q?.bodies?.origin?.divine?.sources
  return Array.isArray(a) ? a[i] : null
}
export function validSlot(q,i){
  const a=q?.bodies?.origin?.divine?.sources
  const x=verifiedSource(q,i),r=byDefinition.get(x?.definition)
  return Boolean(Array.isArray(a) && x?.id && r && r.powerId===x.power &&
    (x.slotId??i+1)===i+1 && (x.sourceId??r.sourceId)===r.sourceId &&
    (x.sourceType??r.sourceType)===r.sourceType &&
    !a.some((y,j)=>i!==j && (y?.id===x.id || y?.definition===x.definition)))
}

// Copy only the identity fields. Ambiguous snapshots stay byte-for-byte intact on disk.
export function reconcile(state){
  const q=state.quyHu
  const divine=q?.bodies?.origin?.divine
  if(!divine || ![1,2].includes(q.version))return
  const slots=resolveSlots(state)
  partial.delete(q)
  const invalid=[]
  const next=slots.map((s,i)=>{
    const old=divine.sources?.[i]
    const r=byDefinition.get(s?.definition)
    if(!r || !old || old.id!==s.id || old.definition!==s.definition ||
      (old.power!==s.power && !(q.version===1 && old.power===r.legacy)) ||
      ['slotId','sourceId','sourceType'].some(k=>old[k]!=null && old[k]!==s[k])){
      invalid.push(i)
      return null
    }
    return {...old,...s,name:old.name}
  })
  if(!Array.isArray(divine.sources)||divine.sources.length!==5||invalid.length){
    partial.set(q,Array.isArray(divine.sources) && divine.sources.length<=5 ? next : [])
    return
  }
  if(q.version===1){divine.sources=next;q.version=2}
}
