import { reconcile } from './divineRegistry.js'
import { safeJourneyState, unite, unity, queueUnityFilm, openHeavens, foundWorld, heavens, ascend, manifestations, allowed, credit, enter, inherit, ownsProgress, stages, summarize } from './quyHu.js'
/**
 * Hệ thống Tu Vi, Chiến Lực & Thất Thập Nhị Huyền Môn Mệnh Đăng (72 Mệnh Đăng) – Thiên Cơ Lâu
 *
 * CHIẾN LỰC THEO TỪNG CẢNH GIỚI:
 * 1. Ngưng Khí (1 - 10 tầng): Tính bằng HỔ (1 Tầng = 1 Hổ, 5 Hổ = 1 Tiêu, 2 Tiêu [10 Hổ] = 1 Bạt)
 * 2. Trúc Cơ (1 - 120 khiếu + khiếu 121 + Mệnh Đăng): Tính bằng HỎA (Mệnh Hỏa, tối đa 10 Hỏa)
 * 3. Kim Đan (Thiên Cung): Tính bằng CUNG (Chỉ những cung nào đã hóa thành Cung Thật mới tính chiến lực, tối đa 13 Cung)
 * 4. Giả Anh & Nguyên Anh (5 Kiếp): Tính bằng ANH (Mỗi Đạo Anh qua 1 kiếp = 1 Anh, 13 Đạo Anh qua 5 kiếp = Tối đa 65 Anh)
 *
 * LỰC LƯỢNG THIÊN MỆNH:
 * - Đến cảnh giới Nguyên Anh / Giả Anh mới mở khóa! Các cảnh dưới chưa có.
 * - Quy đổi: 1 EXP = 10 Thiên Mệnh để tích lũy độ kiếp.
 *
 * HỆ THỐNG 72 MỆNH ĐĂNG (6 CẤP PHẨM ĐỘ HIẾM - MỖI CẤP 12 ĐĂNG):
 * - Hạ Phẩm (Trắng), Trung Phẩm (Xanh Lá), Thượng Phẩm (Xanh Lam), Cực Phẩm (Tím), Tiên Phẩm (Kim Sắc), Thần Phẩm (Đỏ)
 * - Tỉ lệ rơi quý hiếm (~1.8% mỗi chương đọc đủ 60 giây).
 * - Ở Trúc Cơ: Mỗi Mệnh Đăng hấp thụ = +1 Hỏa.
 * - Ở Kim Đan: Mỗi Mệnh Đăng hấp thụ = +1 Cung Thật.
 * - Giới hạn: Tối đa hấp thụ 5 MỆNH ĐĂNG trong suốt quá trình tu luyện.
 * - LƯU Ý: Một khi chọn hấp thụ thì KHÔNG HOÀN TRẢ!
 */

import { getDeviceId } from './sync/syncLedger.js';
import { nanoid } from './nanoid.js';

export const ACTIVE_PROFILE_KEY = 'tcl_active_profile';

export function getActiveProfile() {
  try {
    const p = localStorage.getItem(ACTIVE_PROFILE_KEY);
    return p === 'sandbox' ? 'sandbox' : 'real';
  } catch {
    return 'real';
  }
}

export function setActiveProfile(profile) {
  const target = profile === 'sandbox' ? 'sandbox' : 'real';
  try {
    localStorage.setItem(ACTIVE_PROFILE_KEY, target);
  } catch {}
  return target;
}

export function getCultivationKey(type = 'state', profile = getActiveProfile()) {
  const isSandbox = profile === 'sandbox';
  if (type === 'pending_seconds') {
    return isSandbox ? 'cultivation_pending_seconds__sandbox' : 'cultivation_pending_seconds';
  }
  return isSandbox ? 'tcl_cultivation_state_v3__sandbox' : 'tcl_cultivation_state_v3';
}

export const MIN_EXP_PER_CYCLE = 50; // Random từ 50 đến 100 Tu Vi mỗi chu kỳ 60s
export const MAX_EXP_PER_CYCLE = 100;
export const EXP_PER_CHAPTER = 75; // Giá trị trung bình
export const MIN_EXP_PER_CYCLE_NGUYEN_ANH = 200; // Random từ 200 đến 300 Tu Vi mỗi chu kỳ khi ở Giả Anh / Nguyên Anh
export const MAX_EXP_PER_CYCLE_NGUYEN_ANH = 300;
export const THIEN_MENH_PER_EXP = 10;
export const MAX_ABSORBED_LAMPS = 5;

// ========================================================
// HẰNG SỐ LINH TÀNG KỲ (BÍ TÀNG & THẦN TÀNG)
// ========================================================
export const EXP_FOR_LINH_TANG_BREAKTHROUGH = 100000;
const MIN_LINH_TANG_READING_EXP = 300;
const MAX_LINH_TANG_READING_EXP = 400;
export const HOA_LO_SPEED_BONUS = 0.20;          // +20% tốc độ hấp thu EXP ngưng tụ Thiên Đạo khi ghép Hỏa Lò
export const MAX_LINH_TANG_SLOTS = 5;            // Tối đa 5 Tòa Tàng Môn

// ========================================================
// 1. NGƯNG KHÍ KỲ — HAI CON ĐƯỜNG TU LUYỆN (THỂ & PHÁP)
// ========================================================

// A. Luyện Thể — Hải Sơn Quyết (Khí Huyết Tôi Thân: 1 Hổ -> 1 Bạt)
export const HAI_SON_QUYET_LAYERS = [
  { level: 1, name: '1 Hổ', desc: '1 Hổ Khí Huyết', cost: 80, target: 80 },
  { level: 2, name: '2 Hổ', desc: '2 Hổ Khí Huyết', cost: 120, target: 200 },
  { level: 3, name: '3 Hổ', desc: '3 Hổ Khí Huyết', cost: 180, target: 380 },
  { level: 4, name: '4 Hổ', desc: '4 Hổ Khí Huyết', cost: 240, target: 620 },
  { level: 5, name: '1 Tiêu', desc: '5 Hổ = 1 Tiêu Khí Huyết', cost: 320, target: 940 },
  { level: 6, name: '1 Tiêu 1 Hổ', desc: '6 Hổ Khí Huyết', cost: 420, target: 1360 },
  { level: 7, name: '1 Tiêu 2 Hổ', desc: 'Huyết Hổ Hóa Hình (Khí Huyết Hóa Ảnh)', cost: 540, target: 1900, hasPhantom: true, phantomName: 'Huyết Hổ Hóa Hình' },
  { level: 8, name: '1 Tiêu 3 Hổ', desc: 'Huyết Hổ Cuồng Nộ', cost: 680, target: 2580, hasPhantom: true, phantomName: 'Huyết Hổ Cuồng Nộ' },
  { level: 9, name: '1 Tiêu 4 Hổ', desc: 'Huyết Hổ Thôn Thiên', cost: 840, target: 3420, hasPhantom: true, phantomName: 'Huyết Hổ Thôn Thiên' },
  { level: 10, name: '1 Bạt (Đại Viên Mãn)', desc: '2 Tiêu = 1 Bạt Khí Huyết Đại Viên Mãn', cost: 1080, target: 4500, hasPhantom: true, phantomName: 'Thần Thú Huyết Hổ Hoàn Thiện' }
];

// B. Pháp Tu — Hóa Hải Kinh (Linh Lực Cấm Hải: 1 Lãng -> 1 Cấm Hải)
export const HOA_HAI_KINH_LAYERS = [
  { level: 1, name: '1 Lãng Khí', desc: 'Linh Khí Sơ Khởi (1 Lãng)', cost: 80, target: 80 },
  { level: 2, name: '2 Lãng Khí', desc: 'Linh Lưu Tụ Hội (2 Lãng)', cost: 120, target: 200 },
  { level: 3, name: '3 Lãng Khí', desc: 'Linh Ba Trùng Điệp (3 Lãng)', cost: 180, target: 380 },
  { level: 4, name: '4 Lãng Khí', desc: 'Linh Triều Khởi Ba (4 Lãng)', cost: 240, target: 620 },
  { level: 5, name: '1 Tuyền Hải', desc: 'Linh Tuyền Xuất Thế (1 Tuyền = 5 Lãng)', cost: 320, target: 940 },
  { level: 6, name: '1 Tuyền 1 Lãng', desc: 'Triều Tịch Cuồn Cuộn', cost: 420, target: 1360 },
  { level: 7, name: '1 Tuyền 2 Lãng', desc: 'Cấm Hải Long Kình (Linh Hải Hóa Kình)', cost: 540, target: 1900, hasPhantom: true, phantomName: 'Cấm Hải Long Kình' },
  { level: 8, name: '1 Tuyền 3 Lãng', desc: 'Long Kình Bạt Lãng', cost: 680, target: 2580, hasPhantom: true, phantomName: 'Long Kình Bạt Lãng' },
  { level: 9, name: '1 Tuyền 4 Lãng', desc: 'Vạn Lưu Quy Hải', cost: 840, target: 3420, hasPhantom: true, phantomName: 'Vạn Lưu Quy Hải' },
  { level: 10, name: 'Cấm Hải Viên Mãn', desc: '2 Tuyền = 1 Cấm Hải Đại Viên Mãn', cost: 1080, target: 4500, hasPhantom: true, phantomName: 'Thái Cổ Long Kình Thôn Thiên' }
];

// Đường cong EXP lũy tiến cho 10 tầng Ngưng Khí
export const NGUNG_KHI_THRESHOLDS = [
  0,     // Tầng 1 (1 Hổ / 1 Lãng)
  80,    // Tầng 2 (2 Hổ / 2 Lãng)
  200,   // Tầng 3 (3 Hổ / 3 Lãng)
  380,   // Tầng 4 (4 Hổ / 4 Lãng)
  620,   // Tầng 5 (1 Tiêu / 1 Tuyền)
  940,   // Tầng 6 (1 Tiêu 1 Hổ / 1 Tuyền 1 Lãng)
  1360,  // Tầng 7 (Khí Huyết Hóa Hổ / Cấm Hải Long Kình)
  1900,  // Tầng 8 (1 Tiêu 3 Hổ / 1 Tuyền 3 Lãng)
  2580,  // Tầng 9 (1 Tiêu 4 Hổ / 1 Tuyền 4 Lãng)
  3420,  // Tầng 10 (1 Bạt / 1 Cấm Hải - Đại Viên Mãn)
  4500,  // Sẵn sàng Trúc Cơ
];

// Ngưỡng Tu Vi lũy tiến cho 120 Pháp Khiếu Trúc Cơ (Khởi điểm Khiếu 1: 50 Tu Vi, tăng dần đến Khiếu 120: 192 Tu Vi, tổng ~14.568 Tu Vi)
export function getExpForPhapKhieuIndex(k) {
  const num = Math.min(120, Math.max(1, k));
  return 50 + Math.floor((num - 1) * 1.2);
}

export const TRUC_CO_KHIEU_THRESHOLDS = [0];
let runningKhieuSum = 0;
for (let i = 1; i <= 120; i++) {
  runningKhieuSum += getExpForPhapKhieuIndex(i);
  TRUC_CO_KHIEU_THRESHOLDS.push(runningKhieuSum);
}

export function getOpenedPhapKhieuFromExp(exp) {
  let opened = 0;
  while (opened < 120 && exp >= TRUC_CO_KHIEU_THRESHOLDS[opened + 1]) {
    opened++;
  }
  return opened;
}

export const EXP_PER_PHAP_KHIEU = 70; // Giữ để tương thích ngược
export const EXP_FOR_121_ATTEMPT = 800; // Tích lũy 800 EXP sau 120 khiếu để mượn cơ duyên xung kích

// Chi phí Tu Vi lũy tiến cho các Thiên Cung Tự Thân Kim Đan (Khởi điểm Cung 1: 2.000 Tu Vi -> Cung 8: 20.000 Tu Vi)
export const KIM_DAN_PALACE_COSTS = [
  0,
  2000,  // Cung 1: 2.000 Tu Vi
  3200,  // Cung 2: 3.200 Tu Vi (+1.200)
  4800,  // Cung 3: 4.800 Tu Vi (+1.600)
  6800,  // Cung 4: 6.800 Tu Vi (+2.000)
  9200,  // Cung 5: 9.200 Tu Vi (+2.400)
  12000, // Cung 6: 12.000 Tu Vi (+2.800)
  15500, // Cung 7: 15.500 Tu Vi (+3.500)
  20000, // Cung 8: 20.000 Tu Vi (+4.500)
];

export function getPalaceCost(palaceNum) {
  const num = Math.min(8, Math.max(1, palaceNum));
  return KIM_DAN_PALACE_COSTS[num] || (2000 + (num - 1) * 2000);
}

export const EXP_PER_THIEN_CUNG = 2000; // Giữ để tương thích ngược
export const EXP_PER_DAO_ANH = 10000; // 10.000 Tu Vi để thai nghén hoàn tất 1 Đạo Anh vào Thiên Cung Thật

export const KIEP_EXP_REQUIREMENTS = [
  5000,   // Kiếp 1: 5.000 Tu Vi
  12000,  // Kiếp 2: 12.000 Tu Vi
  25000,  // Kiếp 3: 25.000 Tu Vi
  40000,  // Kiếp 4: 40.000 Tu Vi
  50000,  // Kiếp 5: 50.000 Tu Vi (Đại Viên Mãn)
];

// Phần thưởng Lực Thiên Mệnh cơ bản khi Đạo Anh vượt kiếp thành công
export const TIER_BASE_THIEN_MENH_REWARDS = {
  than_pham: 100,
};

// Giữ để tương thích ngược
export const KIEP_THIEN_MENH_REQUIREMENTS = KIEP_EXP_REQUIREMENTS;

export const TIEN_TINH_RATIO = 1; // Giữ để tương thích ngược
export const DANG_DIEM_RATIO = 1;

// Phẩm cấp Thần Phẩm Tối Thượng (Độc bản & Duy nhất)
export const LAMP_TIERS = {
  than_pham: { 
    id: 'than_pham', 
    name: 'Thần Phẩm', 
    color: '#ef4444', 
    bg: 'rgba(239, 68, 68, 0.18)', 
    border: 'rgba(239, 68, 68, 0.7)', 
    weight: 1.0, 
    priceExp: 10000, 
    priceTM: 200, 
    refineExp: 3000, 
    refineTM: 50,
    tienTinh: 0,
    dangDiem: 0
  },
};

/**
 * Kiểm tra xem phẩm cấp có cần hỏi lại xác nhận khi luyện hóa không
 */
export function shouldConfirmSell() {
  return true;
}

// =========================================================================
// =========================================================================
// DANH SÁCH 18 THẦN PHẨM MỆNH ĐĂNG (CHÍ TÔN THƯỢNG CỔ · ĐỘC BẢN)
// =========================================================================
export const LIFE_LAMPS = [
  {
    id: 'nguyen_thuy_thien_ma',
    name: 'Nguyên Thủy Thiên Ma Đăng',
    shortName: 'Thiên Ma Đăng',
    tier: 'than_pham',
    icon: 'moon', iconKey: 'moon',
    color: '#ef4444',
    desc: 'Ma diễm nguyên thủy ngập tràn càn khôn của Nguyên Thủy Thiên Ma thượng cổ, luyện hóa vạn tà thành chân nguyên.',
    poem: 'Nguyên thủy thiên ma, thống ngự vạn ma.',
  },
  {
    id: 'hon_don_so_khai',
    name: 'Hỗn Độn Sơ Khai Đăng',
    shortName: 'Hỗn Độn Đăng',
    tier: 'than_pham',
    icon: 'sparkle', iconKey: 'sparkle',
    color: '#ef4444',
    desc: 'Ngọn lửa nguyên thủy sinh ra khi thiên địa còn là một mảnh hỗn độn trước vạn đạo.',
    poem: 'Hỗn độn vị phân, nhất điểm linh quang.',
  },
  {
    id: 'hong_mong_bat_diet',
    name: 'Hồng Mông Bất Diệt Đăng',
    shortName: 'Hồng Mông Đăng',
    tier: 'than_pham',
    icon: 'flame', iconKey: 'flame',
    color: '#ef4444',
    desc: 'Được nuôi dưỡng bởi hồng mông tử khí nguyên thủy, bất tử bất diệt, đồng thọ cùng đạo.',
    poem: 'Hồng mông tử khí, vĩnh hằng bất hủ.',
  },
  {
    id: 'cuu_chuyen_luan_hoi',
    name: 'Cửu Chuyển Luân Hồi Đăng',
    shortName: 'Luân Hồi Đăng',
    tier: 'than_pham',
    icon: 'yin-yang', iconKey: 'yin-yang',
    color: '#ef4444',
    desc: 'Bảo vật chí cao chưởng quản sinh tử luân hồi lục đạo, nghịch chuyển càn khôn nhân quả.',
    poem: 'Cửu chuyển luân hồi, nghịch chuyển sinh tử.',
  },
  {
    id: 'chung_yen_tich_diet',
    name: 'Chung Yên Tịch Diệt Đăng',
    shortName: 'Chung Yên Đăng',
    tier: 'than_pham',
    icon: 'orb', iconKey: 'orb',
    color: '#ef4444',
    desc: 'Ngọn đèn đại diện cho thời khắc Chung Yên ngày tàn của chư thiên vũ trụ, thiêu đốt vạn đạo quy về tịch diệt hư vô.',
    poem: 'Kỷ nguyên chung yên vạn đạo vẫn, tịch diệt hư vô quy nhất đăng.',
  },
  {
    id: 'sang_the_ban_nguyen',
    name: 'Sáng Thế Bản Nguyên Đăng',
    shortName: 'Sáng Thế Đăng',
    tier: 'than_pham',
    icon: 'sparkle', iconKey: 'sparkle',
    color: '#ef4444',
    desc: 'Ngọn đèn chứa đựng sức mạnh bản nguyên sáng thế tạo lập vũ trụ vạn vật.',
    poem: 'Sáng thế bản nguyên, diễn hóa vạn linh.',
  },
  {
    id: 'van_menh_hu_vo',
    name: 'Vận Mệnh Hư Vô Đăng',
    shortName: 'Hư Vô Đăng',
    tier: 'than_pham',
    icon: 'orb', iconKey: 'orb',
    color: '#ef4444',
    desc: 'Chứa đựng sức mạnh hư vô của vận mệnh thái cổ, nhìn thấu hư thực sinh tử của vạn giới.',
    poem: 'Vận mệnh hư vô, chư thiên quy tịch.',
  },
  {
    id: 'tuc_menh_nhan_qua',
    name: 'Túc Mệnh Nhân Quả Đăng',
    shortName: 'Nhân Quả Đăng',
    tier: 'than_pham',
    icon: 'scroll', iconKey: 'scroll',
    color: '#ef4444',
    desc: 'Nắm giữ sợi dây nhân quả và túc mệnh của ức vạn sinh linh trong thiên địa.',
    poem: 'Túc mệnh nhân quả, thiên đạo luân hồi.',
  },
  {
    id: 'thai_co_than_long',
    name: 'Thái Cổ Thần Long Đăng',
    shortName: 'Thần Long Đăng',
    tier: 'than_pham',
    icon: 'dragon', iconKey: 'dragon',
    color: '#ef4444',
    desc: 'Long hồn nguyên thủy của tổ long thái cổ ngưng tụ, tiếng gầm làm rung chuyển chư thiên vạn giới.',
    poem: 'Tổ long rít gào, uy chấn bát hoang.',
  },
  {
    id: 'khoi_nguyen_thoi_khong',
    name: 'Khởi Nguyên Thời Không Đăng',
    shortName: 'Khởi Nguyên Đăng',
    tier: 'than_pham',
    icon: 'hourglass', iconKey: 'hourglass',
    color: '#ef4444',
    desc: 'Nắm giữ điểm khởi nguyên của dòng sông thời gian và không gian vũ trụ.',
    poem: 'Khởi nguyên thời không, ngạo thị tuế nguyệt.',
  },
  {
    id: 'tinh_ha_dich_dao',
    name: 'Tinh Hà Dịch Đạo Đăng',
    shortName: 'Dịch Đạo Đăng',
    tier: 'than_pham',
    icon: 'crown', iconKey: 'crown',
    color: '#ef4444',
    desc: 'Lấy dải Ngân Hà làm bàn cờ, tinh tú làm quân cờ. Thắp lên Dịch Hỏa Thái Cực diễn hóa chu thiên tinh đẩu vây khốn vạn giới càn khôn.',
    poem: 'Tinh hà vi dịch chu thiên động, hắc bạch càn khôn nhất chước định.',
  },
  {
    id: 'toi_cao_thien_menh',
    name: 'Tối Cao Thiên Mệnh Đăng',
    shortName: 'Thiên Mệnh Đăng',
    tier: 'than_pham',
    icon: 'crown', iconKey: 'crown',
    color: '#ef4444',
    desc: 'Được sinh ra từ chính bản nguyên thiên mệnh của vũ trụ, quyết định vận mệnh của ức vạn sinh linh.',
    poem: 'Thiên mệnh sở quy, vạn kiếp bất hủ.',
  },
  {
    id: 'hoang_tuyen_bi_ngan',
    name: 'Hoàng Tuyền Bỉ Ngạn Đăng',
    shortName: 'Bỉ Ngạn Đăng',
    tier: 'than_pham',
    icon: 'lantern', iconKey: 'lantern',
    color: '#ef4444',
    desc: 'Ngọn đèn thắp sáng bờ Vong Xuyên u minh, hoa bỉ ngạn nở rộ dẫn lối u hồn, trấn định sinh tử vạn kiếp bất diệt.',
    poem: 'Hoàng tuyền bỉ ngạn, hoa khai vô lệ.',
  },
  {
    id: 'thien_dao_chi_ton',
    name: 'Thiên Đạo Chí Tôn Đăng',
    shortName: 'Chí Tôn Đăng',
    tier: 'than_pham',
    icon: 'crown', iconKey: 'crown',
    color: '#ef4444',
    desc: 'Ngọn đèn đại diện cho ý chí tối cao của Thiên Đạo, ban cho tu sĩ hoàng uy tuyệt đối trấn áp quần hùng.',
    poem: 'Thiên đạo chí tôn, vạn linh thần phục.',
  },
  {
    id: 'nguyen_gioi_hon_co',
    name: 'Nguyên Giới Hỗn Cổ Đăng',
    shortName: 'Hỗn Cổ Đăng',
    tier: 'than_pham',
    icon: 'sparkle', iconKey: 'sparkle',
    color: '#ef4444',
    desc: 'Bản nguyên từ cõi Nguyên Giới thời hỗn cổ sơ khai, mở rộng đan hải và dung nạp thiên địa nguyên khí vô tận.',
    poem: 'Hỗn cổ nguyên giới, vạn kiếp bất diệt.',
  },
  {
    id: 'cam_ky_cuc_dao',
    name: 'Cấm Kỵ Cực Đạo Đăng',
    shortName: 'Cực Đạo Đăng',
    tier: 'than_pham',
    icon: 'bolt', iconKey: 'bolt',
    color: '#ef4444',
    desc: 'Lực lượng cực đạo phá vỡ mọi cấm kỵ thiên quy, bộc phát uy lực chiến đấu gấp mười lần trong sát na.',
    poem: 'Cực đạo cấm kỵ, duy ngã độc tôn.',
  },
  {
    id: 'dao_tam_chung_ma',
    name: 'Đạo Tâm Chủng Ma Đăng',
    shortName: 'Chủng Ma Đăng',
    tier: 'than_pham',
    icon: 'yin-yang', iconKey: 'yin-yang',
    color: '#ef4444',
    desc: 'Đan xen giữa tiên đạo chí thuần và ma đạo chí cực, nuôi dưỡng ma chủng trong tâm để đoạt thiên tạo hóa.',
    poem: 'Đạo tâm chủng ma, siêu việt luân hồi.',
  },
  {
    id: 'tan_tien_phe_than',
    name: 'Tàn Tiên Phệ Thần Đăng',
    shortName: 'Tàn Tiên Đăng',
    tier: 'than_pham',
    icon: 'lantern', iconKey: 'lantern',
    color: '#ef4444',
    desc: 'Cổ đăng vỡ nát từ thời thượng cổ tàn tiên, chuyên thôn phệ thần niệm địch nhân nghịch thiên.',
    poem: 'Tàn tiên vẫn lạc, phệ thần đoạt phách.',
  },
];

// =========================================================================
// DANH SÁCH 24 THẦN PHẨM VẬT TRẤN ÁP THIÊN CUNG (BẢO VẬT & CÔNG PHÁP TỐI THƯỢNG)
// =========================================================================
export const TINH_TRUNG_ARTIFACT_POEM = 'Tỉnh trung lao nguyệt, hạo nguyệt chiếu chư thiên.';
export const TINH_TRUNG_ARTIFACT_DESC = 'Dị tượng vô thượng tỉnh trung lao nguyệt, vớt vầng trăng sáng từ đáy giếng sâu, ánh trăng chiếu rọi thế gian xua tan mọi ma chướng cõi phàm.';

export const SUPPRESSING_ARTIFACTS = [
  { id: 'tao_hoa_ngoc_diep', name: 'Tạo Hóa Ngọc Điệp', shortName: 'Ngọc Điệp', tier: 'than_pham', type: 'Đạo Tổ Di Vật', icon: 'mirror', iconKey: 'mirror', color: '#ef4444', desc: 'Mảnh vỡ ngọc điệp của Đạo Tổ ghi chép 3000 đại đạo, mở ra con đường tu tiên siêu việt cảnh giới.', poem: 'Tạo hóa ngọc điệp, thông hiểu vạn đạo.' },
  { id: 'kim_o_luyen_van_linh', name: 'Kim Ô Luyện Vạn Linh', shortName: 'Kim Ô Luyện Linh', tier: 'than_pham', type: 'Thái Dương Thần Công', icon: 'sun', iconKey: 'sun', color: '#ef4444', desc: 'Tuyệt kỹ chân hỏa Kim Ô thượng cổ, luyện hóa vạn linh khí tức trời đất thành thuần dương chi khí bảo hộ thiên cung.', poem: 'Kim ô xuất thế, vạn linh quy phục.' },
  { id: 'nguyen_thuy_thai_so_ma_kinh', name: 'Nguyên Thủy Thái Sơ Ma Kinh', shortName: 'Thái Sơ Ma Kinh', tier: 'than_pham', type: 'Nguyên Thủy Ma Điển', icon: 'book', iconKey: 'book', color: '#ef4444', desc: 'Cổ kinh ma đạo sinh ra từ thuở sơ khai trước khi có trời đất, ngưng tụ ma uy cái thế trấn áp bát hoang.', poem: 'Thái sơ vô cực, duy ngã độc tôn.' },
  { id: 'dao_menh_thien_ma_cong', name: 'Đạo Mệnh Thiên Ma Công', shortName: 'Thiên Ma Công', tier: 'than_pham', type: 'Đoạt Mệnh Thần Công', icon: 'moon', iconKey: 'moon', color: '#ef4444', desc: 'Công pháp cướp đoạt số mệnh càn khôn của Thiên Ma vực ngoại, chuyển hóa sinh tử nghịch chuyển càn khôn.', poem: 'Đạo mệnh thiên ma, nghịch thiên cải mệnh.' },
  { id: 'ngu_hanh_dai_dong_thien', name: 'Ngũ Hành Đại Động Thiên', shortName: 'Đại Động Thiên', tier: 'than_pham', type: 'Ngũ Hành Bản Nguyên', icon: 'orb', iconKey: 'orb', color: '#ef4444', desc: 'Không gian động thiên dung hợp Kim Mộc Thủy Hỏa Thổ viên mãn tuyệt đối, tạo nên thế giới độc lập vững chắc.', poem: 'Ngũ hành tương sinh, động thiên bất hoại.' },
  { id: 'mac_sat_tien_phach', name: 'Mặc Sát Tiên Phách', shortName: 'Mặc Sát Phách', tier: 'than_pham', type: 'Tuyệt Thế Sát Phách', icon: 'sword', iconKey: 'sword', color: '#ef4444', desc: 'Hồn phách ngưng kết từ hắc ám sát khí thượng cổ của tiên nhân, chém tan mọi tà niệm ma chướng trong đan điện.', poem: 'Mặc sát nhất kiếm, tiên phách vô song.' },
  { id: 'huyen_hoang_diet_the_bien', name: 'Huyền Hoàng Diệt Thế Biến', shortName: 'Diệt Thế Biến', tier: 'than_pham', type: 'Huyền Hoàng Tuyệt Kỹ', icon: 'orb', iconKey: 'orb', color: '#ef4444', desc: 'Khí Huyền Hoàng hủy thiên diệt địa dung hợp vào thân thể, mang sức mạnh nghiền nát tinh cầu.', poem: 'Huyền hoàng biến ảo, diệt thế trùng sinh.' },
  { id: 'am_duong_hon_don_nguyen_can', name: 'Âm Dương Hỗn Độn Nguyên Căn', shortName: 'Hỗn Độn Nguyên Căn', tier: 'than_pham', type: 'Tiên Thiên Đạo Căn', icon: 'yin-yang', iconKey: 'yin-yang', color: '#ef4444', desc: 'Gốc rễ đạo căn sinh ra từ khí hỗn độn âm dương sơ khai, cung cấp linh nguyên bất tận cho thiên cung.', poem: 'Âm dương hỗn độn, đạo căn vĩnh hằng.' },
  { id: 'de_kiem', name: 'Đế Kiếm', shortName: 'Đế Kiếm', tier: 'than_pham', type: 'Chí Tôn Đế Binh', icon: 'sword', iconKey: 'sword', color: '#ef4444', desc: 'Thanh kiếm chí tôn của Chấp Kiếm Đại Đế, trên thân khắc họa Nhật Nguyệt Sơn Hà cùng thệ ước nhân tộc, Bạch Kim Thần Long quấn quanh chém tan dị tộc và trấn áp Thần Linh tàn diện.', poem: 'Đế kiếm xuất vỏ, chư thiên thần phục.' },
  { id: 'tam_sinh_luan_hoi_an', name: 'Tam Sinh Luân Hồi Ấn', shortName: 'Tam Sinh Ấn', tier: 'than_pham', type: 'Luân Hồi Chí Bảo', icon: 'sword', iconKey: 'sword', color: '#ef4444', desc: 'Con dấu luân hồi kết tinh từ nhân quả ba đời tiền kiếp - hiện thế - tương lai, trấn định linh hồn tuyệt đối.', poem: 'Tam sinh ấn tích, định đoạn tiền trần.' },
  { id: 'tran_nguc_minh_vuong_the', name: 'Trấn Ngục Minh Vương Thể', shortName: 'Minh Vương Thể', tier: 'than_pham', type: 'Chí Tôn Thể Thuật', icon: 'shield', iconKey: 'shield', color: '#ef4444', desc: 'Thể chất thần thoại trấn áp vạn ngục u minh, thể phách kiên cố bất hoại trước lôi kiếp tam tai.', poem: 'Minh vương trấn ngục, vạn ma phủ phục.' },
  { id: 'thai_so_than_vuong_the', name: 'Thái Sơ Thần Vương Thể', shortName: 'Thần Vương Thể', tier: 'than_pham', type: 'Thần Vương Đạo Thể', icon: 'crown', iconKey: 'crown', color: '#ef4444', desc: 'Thần thể tối thượng của Thần Vương thời Thái Sơ, mỗi bước đi chấn động mười phương tinh không.', poem: 'Thái sơ thần vương, ngạo thị chư thiên.' },
  { id: 'tien_thien_thanh_the_dao_thai', name: 'Tiên Thiên Thánh Thể Đạo Thai', shortName: 'Thánh Thể Đạo Thai', tier: 'than_pham', type: 'Vô Địch Thể Chất', icon: '', color: '#ef4444', desc: 'Sự kết hợp hoàn mỹ giữa Hoang Cổ Thánh Thể và Tiên Thiên Đạo Thai, thể chất vô địch vạn cổ xưng tôn.', poem: 'Thánh thể đạo thai, vạn cổ vô song.' },
  { id: 'hon_don_diet_the_loi_tri', name: 'Hỗn Độn Diệt Thế Lôi Trì', shortName: 'Diệt Thế Lôi Trì', tier: 'than_pham', type: 'Hỗn Độn Thần Khí', icon: 'bolt', iconKey: 'bolt', color: '#ef4444', desc: 'Bể sấm sét diệt thế sinh ra từ hỗn độn, tôi luyện thiên cung đạt tới cảnh giới kim cương bất hoại.', poem: 'Hỗn độn lôi trì, thối luyện thần khu.' },
  { id: 'thao_tu_kiem_quyet', name: 'Thảo Tự Kiếm Quyết', shortName: 'Thảo Tự Kiếm', tier: 'than_pham', type: 'Thái Cổ Cửu Bí Kiếm Quyết', icon: 'sword', iconKey: 'sword', color: '#ef4444', desc: 'Một ngọn cỏ chém rách nhật nguyệt tinh thần, kiếm ý chí cao tuyệt thế có thể bổ đôi chư thiên vũ trụ.', poem: 'Nhất thảo trảm tinh thần, kiếm ý phá cửu thiên.' },
  { id: 'tha_hoa_tu_tai_dai_phap', name: 'Tha Hóa Tự Tại Đại Pháp', shortName: 'Tha Hóa Tự Tại', tier: 'than_pham', type: 'Vô Thượng Tiên Công', icon: 'scroll', iconKey: 'scroll', color: '#ef4444', desc: 'Đại pháp cái thế biến hóa vạn cổ thời không, hóa ra vô số phân thân chân thân bảo vệ đạo quả.', poem: 'Tha hóa tự tại, tha hóa vạn cổ.' },
  { id: 'tieu_tuc_menh_thuat', name: 'Tiểu Túc Mệnh Thuật', shortName: 'Túc Mệnh Thuật', tier: 'than_pham', type: 'Nghịch Thiên Bí Pháp', icon: 'link', iconKey: 'link', color: '#ef4444', desc: 'Bí thuật tối cao thiêu đốt thọ nguyên để triệu hoán lực lượng túc mệnh vĩ đại, cắt đứt mọi gông cùm.', poem: 'Túc mệnh sở hướng, vạn pháp quy phục.' },
  { id: 'con_bang_tien_phap', name: 'Côn Bằng Tiên Pháp', shortName: 'Côn Bằng Pháp', tier: 'than_pham', type: 'Thập Hung Tuyệt Kỹ', icon: 'eagle', iconKey: 'eagle', color: '#ef4444', desc: 'Tiên pháp của Thái Cổ Thập Hung Côn Bằng, chưởng khống cực hạn âm dương và tốc độ vô địch thiên hạ.', poem: 'Côn bằng giương cánh, xé toạc cửu thiên.' },
  { id: 'trung_dong', name: 'Trùng Đồng', shortName: 'Trùng Đồng', tier: 'than_pham', type: 'Thái Cổ Thần Mâu', icon: 'eye', iconKey: 'eye', color: '#ef4444', desc: 'Thần nhãn song đồng thái cổ khai thiên tích địa, nhìn thấu bản nguyên đại đạo và diễn sinh thế giới thần quang.', poem: 'Trùng đồng khai thiên, khai tịch thế giới.' },
  { id: 'cuu_kiep_loi_nguc_kiem_phap', name: 'Cửu Kiếp Lôi Ngục Kiếm Pháp', shortName: 'Lôi Ngục Kiếm Pháp', tier: 'than_pham', type: 'Sát Phạt Kiếm Quyết', icon: 'sword', iconKey: 'sword', color: '#ef4444', desc: 'Kiếm pháp triệu hoán chín tầng ngục lôi đình, trảm diệt sinh cơ và phong tỏa hoàn toàn kẻ địch.', poem: 'Cửu kiếp lôi ngục, kiếm trảm thần ma.' },
  { id: 'hong_tran_ngung_vong_anh_hao_nguyet', name: 'Tỉnh Trung Lao Nguyệt', shortName: 'Tỉnh Trung Nguyệt', tier: 'than_pham', type: 'Vô Thượng Dị Tượng', icon: '\u{1F315}', iconKey: 'moon', color: '#ef4444', desc: 'Dị tượng vô thượng tỉnh trung lao nguyệt, vớt vầng trăng sáng từ đáy giếng sâu, ánh trăng chiếu rọi thế gian xua tan mọi ma chướng cõi phàm.', poem: 'Tỉnh trung lao nguyệt, hạo nguyệt chiếu chư thiên.' },
  { id: 'tam_thu_dao', name: 'Tam Thu Đao', shortName: 'Tam Thu Đao', tier: 'than_pham', type: 'Tuế Nguyệt Thần Binh', icon: 'sword', iconKey: 'sword', color: '#ef4444', desc: 'Chiến đao ngưng tụ đao ý ba mùa thu của trời đất, một đao xuất vạn diệp lạc, chặt đứt thọ nguyên và ngưng đọng thời không.', poem: 'Nhất đao xuất vạn diệp lạc, tam thu tận định càn khôn.' },
  { id: 'thuong_thuong_hac_huyet', name: 'Thượng Thương Hắc Huyết', shortName: 'Hắc Huyết', tier: 'than_pham', type: 'Hắc Ám Đầu Nguồn', icon: 'drop', iconKey: 'drop', color: '#ef4444', desc: 'Một giọt máu rơi ra từ thượng thương, đầu nguồn hắc ám.', poem: 'Thượng thương hắc huyết, vạn giới trầm luân.' },
  { id: 'diet_the_loi_viem_dong', name: 'Diệt Thế Lôi Viêm Đồng', shortName: 'Lôi Viêm Đồng', tier: 'than_pham', type: 'Thần Thông Cực Hạn Nhãn Đồng', icon: 'eye', iconKey: 'eye', color: '#ef4444', desc: 'Đồng tử thần thoại ngưng tụ lôi đình và ngọn lửa diệt thế, một ánh nhìn thiêu rụi hư không và cấm chế.', poem: 'Lôi viêm đồng tử, chiếu rọi chư thiên.' },
];const DEFAULT_STATE = {
  totalExp: 0,
  expCurrentRealm: 0,
  chaptersReadCount: 0,
  readChapterIds: {},

  // Cảnh giới: 'ngung_khi' | 'truc_co' | 'kim_dan' | 'gia_anh' | 'nguyen_anh'
  realm: 'ngung_khi',

  // Ngưng khí: Hai con đường Luyện Thể (Hải Sơn) & Pháp Tu (Hóa Hải)
  ngungKhiLevel: 1, // 1 to 10 (tổng quát)
  ngungKhiTheLevel: 1, // 1 to 10 (Luyện Thể - Hải Sơn Quyết)
  ngungKhiPhapLevel: 1, // 1 to 10 (Pháp Tu - Hóa Hải Kinh)
  ngungKhiTheExp: 0, // 0 to 4500
  ngungKhiPhapExp: 0, // 0 to 4500
  ngungKhiActivePath: 'the', // 'the' | 'phap'
  isSongTuVienMan: false, // Cả 2 đường đạt 10 tầng
  hasSongTuBonus: false, // Nhận đặc quyền Thể Pháp Song Tuyệt
  readyBreakthroughTrucCo: false,

  // Trúc cơ
  phapKhieu: 0, // 0 to 120
  selfMenhHoa: 0, // 0 to 4 (tự thân từ 120 khiếu)
  has121st: false,
  hasEverUnlocked121: false, // Pháp khiếu 121
  failed121st: false, // Đã xung kích thất bại (vĩnh viễn không mở được nữa)
  attemptExp121: 0,

  // Mệnh Đăng, Vật Trấn Áp & Uẩn Tích Tu Vi
  storedExp: 0,           // Tu Vi uẩn tích khi kẹt bình cảnh (sẽ xả ra khi đột phá)
  pityReadingCycles: 0,   // Bộ đếm chu kỳ bảo hiểm rơi đồ (45 chu kỳ = 100% nhận Thần Vật)
  inventoryLamps: [],     // Danh sách id đèn trong túi
  absorbedLamps: [],      // Danh sách id đèn đã hấp thụ (tối đa 5, không hoàn trả)

  // Vật Trấn Áp Thiên Cung (Kim Đan)
  inventoryArtifacts: [], // Danh sách id vật trấn áp trong túi trữ vật
  palaceAnchors: {},      // Khảm nạm vật trấn áp vào từng Thiên Cung { [palaceIndex]: artifactData }

  // Thẻ Trải Nghiệm (Dùng 1 lần duy nhất, kết thúc sẽ tiêu biến vĩnh viễn)
  isNgungKhiTrial: false,
  hasUsedNgungKhiTrial: false,
  isKimDanTrial: false,
  hasUsedKimDanTrial: false,
  preTrialBackup: null,

  // Kim Đan (Thiên Cung)
  maxThienCung: 6, // 6 đến 13
  realizedThienCung: 0, // Số cung đã hóa thực thành Cung Thật (0 Cung tự thân ban đầu, chỉ có từ Mệnh Đăng hoặc đã trấn áp)
  currentThienCungExp: 0, // EXP đang nạp vào cung tiếp theo

  // Giả Anh & Nguyên Anh
  isThienMenhUnlocked: false,
  totalThienMenh: 0,
  daoAnhs: [],

  // Linh Tàng Kỳ (5 Tòa Tàng Môn)
  linhTangBreakthroughExp: 0,
  linhTangs: [],                 // Danh sách 5 Tòa Bí Tàng / Thần Tàng
  assignedHuyenLo: {},          // Ghép cặp Mệnh Đăng (Hỏa Lò) 1-1 với Tòa { [tangIndex]: lampId }
  inventoryThienDaoPhoi: 0,     // Legacy inventory retained for existing profiles
  targetLinhTangIndex: 1,       // Tòa đang ưu tiên nhận EXP Dưỡng Đạo khi đọc truyện

  // Lịch sử tu tiên
  logs: [
    { text: 'Bắt đầu bước chân vào đạo lộ tu tiên tại Thiên Cơ Lâu.', time: Date.now() },
  ],
};

/**
 * Kiểm tra xem đã thu thập đầy đủ toàn bộ Mệnh Đăng và Vật Trấn Cung (Full đồ) hay chưa
 */
export function isAllItemsCollected(state) {
  if (!state) return false;
  const allOwnedLamps = [...(state.inventoryLamps || []), ...(state.absorbedLamps || [])];
  const unownedLamps = LIFE_LAMPS.filter(l => !allOwnedLamps.includes(l.id));

  const anchoredIds = Object.values(state.palaceAnchors || {}).map(a => a?.id || a).filter(Boolean);
  const allOwnedArtifacts = [...(state.inventoryArtifacts || []), ...anchoredIds];
  const unownedArtifacts = SUPPRESSING_ARTIFACTS.filter(a => !allOwnedArtifacts.includes(a.id));

  return unownedLamps.length === 0 && unownedArtifacts.length === 0;
}

/**
 * Mở khóa cờ Thiên Mệnh khi ở Giả Anh hoặc Nguyên Anh
 * (Điểm Thiên Mệnh CHỈ được nhận khi Đạo Anh Độ Kiếp thành công)
 */
export function convertToThienMenhIfInAnhRealm(state) {
  if (!state) return;
  const isNguyenAnhStage = state.realm === 'gia_anh' || state.realm === 'nguyen_anh';
  if (!isNguyenAnhStage) return;

  state.isThienMenhUnlocked = true;
  if (state.totalThienMenh === undefined || state.totalThienMenh === null) {
    state.totalThienMenh = 0;
  }
}

/**
 * Trả về Icon độc bản và hiệu ứng màu sắc tương ứng cho Đạo Anh dựa trên Mệnh Đăng hoặc Vật Trấn Áp nguồn gốc
 */
export function getDaoAnhTheme(daoAnh, state) {
  if (!daoAnh) return { icon: 'crown', iconKey: 'crown', color: '#ffcc00', glow: 'rgba(255, 204, 0, 0.4)', bg: 'rgba(255, 204, 0, 0.08)' };

  // Ưu tiên số 1: Trực tiếp từ lampId gắn liền với Đạo Anh
  if (daoAnh.lampId) {
    const lampObj = LIFE_LAMPS.find(l => l.id === daoAnh.lampId);
    if (lampObj) {
      const tierInfo = LAMP_TIERS[lampObj.tier] || LAMP_TIERS.than_pham;
      const color = tierInfo.color || '#FF2D4D';
      return {
        icon: lampObj.icon || 'lantern',
        color: color,
        glow: tierInfo.border || `${color}aa`,
        bg: `${color}18`,
        isLamp: true,
        tier: lampObj.tier || 'than_pham',
        shortName: lampObj.shortName || lampObj.name,
      };
    }
  }

  const pIdx = daoAnh.palaceIndex;
  const maxThienCung = state?.maxThienCung || 13;
  const lampList = state?.absorbedLamps || [];
  const lampCount = lampList.length;
  const selfPalacesTotal = maxThienCung - lampCount;

  const isLampPalace = pIdx >= selfPalacesTotal;

  if (isLampPalace) {
    const lampIdx = pIdx - selfPalacesTotal;
    const lampId = lampList[lampIdx];
    const lampObj = LIFE_LAMPS.find(l => l.id === lampId);
    if (lampObj) {
      const tierInfo = LAMP_TIERS[lampObj.tier] || LAMP_TIERS.than_pham;
      const color = tierInfo.color || '#FF2D4D';
      return {
        icon: lampObj.icon || 'lantern',
        color: color,
        glow: tierInfo.border || `${color}aa`,
        bg: `${color}18`,
        isLamp: true,
        tier: lampObj.tier || 'than_pham',
        shortName: lampObj.shortName || lampObj.name,
      };
    }
  } else {
    const anchor = state?.palaceAnchors?.[pIdx];
    if (anchor) {
      const artObj = SUPPRESSING_ARTIFACTS.find(a => a.id === anchor.id) || anchor;
      const tierKey = artObj.tier || anchor.tier || 'than_pham';
      const tierInfo = LAMP_TIERS[tierKey] || LAMP_TIERS.than_pham;
      const color = artObj.color || tierInfo?.color || '#FF2D4D';
      return {
        icon: artObj.icon || 'shield',
        color,
        glow: tierInfo?.border || `${color}aa`,
        bg: tierInfo?.bg || `${color}18`,
        isLamp: false,
        tier: tierKey,
        shortName: artObj.shortName || artObj.name,
      };
    }
  }

  return {
    icon: 'shield', iconKey: 'shield',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.4)',
    bg: 'rgba(56, 189, 248, 0.08)',
    isLamp: false,
    shortName: daoAnh.name,
  };
}

/**
 * Lấy state tu vi từ LocalStorage
 */
export const LEGACY_ITEM_MAP = {
  artifacts: { luc_dao_luan_hoi_tien_can: 'de_kiem' },
  lamps: { cuu_khieu_linh_lung: 'hoang_tuyen_bi_ngan' },
};

/**
 * Tự động chuyển đổi dữ liệu cũ (Legacy Items Migration)
 * - cuu_khieu_linh_lung -> hoang_tuyen_bi_ngan
 * - luc_dao_luan_hoi_tien_can -> de_kiem
 */
export function migrateLegacyItems(state) {
  let hasChanged = false;
  const convertedOldNames = [];
  const convertedNewNames = [];

  const recordConversion = (oldName, newName) => {
    hasChanged = true;
    if (oldName && !convertedOldNames.includes(oldName)) {
      convertedOldNames.push(oldName);
      convertedNewNames.push(newName);
    }
  };

  const deKiemDef = (SUPPRESSING_ARTIFACTS || []).find(a => a.id === 'de_kiem');
  const hoangTuyenDef = (LIFE_LAMPS || []).find(l => l.id === 'hoang_tuyen_bi_ngan');

  // 1. inventoryArtifacts
  if (Array.isArray(state.inventoryArtifacts)) {
    state.inventoryArtifacts = state.inventoryArtifacts.map(art => {
      if (typeof art === 'string' && art === 'luc_dao_luan_hoi_tien_can') {
        recordConversion('Lục Đạo Luân Hồi Tiên Căn', 'Đế Kiếm');
        return 'de_kiem';
      }
      if (art && typeof art === 'object' && art.id === 'luc_dao_luan_hoi_tien_can') {
        recordConversion(art.name || 'Lục Đạo Luân Hồi Tiên Căn', deKiemDef ? deKiemDef.name : 'Đế Kiếm');
        return {
          ...art,
          id: 'de_kiem',
          name: deKiemDef?.name || 'Đế Kiếm',
          shortName: deKiemDef?.shortName || 'Đế Kiếm',
          tier: deKiemDef?.tier || 'than_pham',
          type: deKiemDef?.type || 'Chí Tôn Đế Binh',
          icon: deKiemDef?.icon || 'sword',
          color: deKiemDef?.color || '#ef4444',
          desc: deKiemDef?.desc || art.desc,
          poem: deKiemDef?.poem || art.poem,
        };
      }
      return art;
    });
  }

  // 2. inventoryLamps
  if (Array.isArray(state.inventoryLamps)) {
    state.inventoryLamps = state.inventoryLamps.map(lamp => {
      if (typeof lamp === 'string' && lamp === 'cuu_khieu_linh_lung') {
        recordConversion('Cửu Khiếu Linh Lung Đăng', 'Hoàng Tuyền Bỉ Ngạn Đăng');
        return 'hoang_tuyen_bi_ngan';
      }
      if (lamp && typeof lamp === 'object' && lamp.id === 'cuu_khieu_linh_lung') {
        recordConversion(lamp.name || 'Cửu Khiếu Linh Lung Đăng', hoangTuyenDef ? hoangTuyenDef.name : 'Hoàng Tuyền Bỉ Ngạn Đăng');
        return {
          ...lamp,
          id: 'hoang_tuyen_bi_ngan',
          name: hoangTuyenDef?.name || 'Hoàng Tuyền Bỉ Ngạn Đăng',
          shortName: hoangTuyenDef?.shortName || 'Bỉ Ngạn Đăng',
          tier: hoangTuyenDef?.tier || 'than_pham',
          icon: hoangTuyenDef?.icon || 'lantern',
          color: hoangTuyenDef?.color || '#ef4444',
          desc: hoangTuyenDef?.desc || lamp.desc,
          poem: hoangTuyenDef?.poem || lamp.poem,
        };
      }
      return lamp;
    });
  }

  // 3. absorbedLamps
  if (Array.isArray(state.absorbedLamps)) {
    state.absorbedLamps = state.absorbedLamps.map(lId => {
      if (lId === 'cuu_khieu_linh_lung') {
        recordConversion('Cửu Khiếu Linh Lung Đăng', 'Hoàng Tuyền Bỉ Ngạn Đăng');
        return 'hoang_tuyen_bi_ngan';
      }
      return lId;
    });
  }

  // 4. palaceAnchors
  if (state.palaceAnchors && typeof state.palaceAnchors === 'object') {
    for (const [pIdx, anchor] of Object.entries(state.palaceAnchors)) {
      if (typeof anchor === 'string' && anchor === 'luc_dao_luan_hoi_tien_can') {
        recordConversion('Lục Đạo Luân Hồi Tiên Căn', 'Đế Kiếm');
        state.palaceAnchors[pIdx] = 'de_kiem';
      } else if (anchor && typeof anchor === 'object' && anchor.id === 'luc_dao_luan_hoi_tien_can') {
        recordConversion(anchor.name || 'Lục Đạo Luân Hồi Tiên Căn', deKiemDef ? deKiemDef.name : 'Đế Kiếm');
        anchor.id = 'de_kiem';
        anchor.name = deKiemDef?.name || 'Đế Kiếm';
        anchor.shortName = deKiemDef?.shortName || 'Đế Kiếm';
        anchor.type = deKiemDef?.type || 'Chí Tôn Đế Binh';
        anchor.tier = deKiemDef?.tier || 'than_pham';
        anchor.icon = deKiemDef?.icon || 'sword';
        anchor.color = deKiemDef?.color || '#ef4444';
        if (anchor.palaceName === 'Lục Đạo Luân Hồi Cung' || !anchor.palaceName) {
          anchor.palaceName = 'Đế Kiếm Cung';
        }
      } else if (anchor && typeof anchor === 'object' && anchor.id === 'cuu_khieu_linh_lung') {
        recordConversion(anchor.name || 'Cửu Khiếu Linh Lung Đăng', 'Hoàng Tuyền Bỉ Ngạn Đăng');
        anchor.id = 'hoang_tuyen_bi_ngan';
        anchor.name = hoangTuyenDef?.name || 'Hoàng Tuyền Bỉ Ngạn Đăng';
        anchor.shortName = hoangTuyenDef?.shortName || 'Bỉ Ngạn Đăng';
        if (anchor.palaceName === 'Cửu Khiếu Linh Lung Cung' || !anchor.palaceName) {
          anchor.palaceName = 'Hoàng Tuyền Bỉ Ngạn Cung';
        }
      }
    }
  }

  // 5. daoAnhs
  if (Array.isArray(state.daoAnhs)) {
    for (const da of state.daoAnhs) {
      if (!da) continue;
      if (
        da.sourceId === 'cuu_khieu_linh_lung' ||
        da.lampId === 'cuu_khieu_linh_lung' ||
        da.artifactId === 'cuu_khieu_linh_lung' ||
        da.id === 'da_cuu_khieu_linh_lung' ||
        da.id === 'da_3_cuu_khieu'
      ) {
        recordConversion(da.name || 'Cửu Khiếu Linh Lung Đạo Anh', 'Hoàng Tuyền Bỉ Ngạn Đạo Anh');
        if (da.sourceId === 'cuu_khieu_linh_lung') da.sourceId = 'hoang_tuyen_bi_ngan';
        if (da.lampId === 'cuu_khieu_linh_lung') da.lampId = 'hoang_tuyen_bi_ngan';
        if (da.artifactId === 'cuu_khieu_linh_lung') da.artifactId = 'hoang_tuyen_bi_ngan';
        if (da.id === 'da_cuu_khieu_linh_lung') da.id = 'da_hoang_tuyen_bi_ngan';
        if (da.id === 'da_3_cuu_khieu') da.id = 'da_3_hoang_tuyen';
        da.name = 'Hoàng Tuyền Bỉ Ngạn Đạo Anh';
        da.palaceName = 'Hoàng Tuyền Bỉ Ngạn Cung';
        if (da.element === 'Thất Sắc Thần Thể' || (da.element && da.element.includes('Cửu Khiếu'))) {
          da.element = 'U Minh Thần Thể';
        }
      } else if (
        da.sourceId === 'luc_dao_luan_hoi_tien_can' ||
        da.artifactId === 'luc_dao_luan_hoi_tien_can' ||
        da.lampId === 'luc_dao_luan_hoi_tien_can' ||
        da.id === 'da_luc_dao_luan_hoi_tien_can'
      ) {
        recordConversion(da.name || 'Luân Hồi Tiên Căn Đạo Anh', 'Đế Kiếm Đạo Anh');
        if (da.sourceId === 'luc_dao_luan_hoi_tien_can') da.sourceId = 'de_kiem';
        if (da.artifactId === 'luc_dao_luan_hoi_tien_can') da.artifactId = 'de_kiem';
        if (da.lampId === 'luc_dao_luan_hoi_tien_can') da.lampId = 'de_kiem';
        if (da.id === 'da_luc_dao_luan_hoi_tien_can') da.id = 'da_de_kiem';
        da.name = 'Đế Kiếm Đạo Anh';
        da.palaceName = 'Đế Kiếm Cung';
        if (da.element && (da.element.includes('Luân Hồi Tiên Căn') || da.element.includes('Lục Đạo'))) {
          da.element = 'Chí Tôn Kiếm Thể';
        }
      }
    }
  }

  // 6. linhTangs
  if (Array.isArray(state.linhTangs)) {
    for (const t of state.linhTangs) {
      if (!t) continue;
      if (
        t.sourceLampId === 'cuu_khieu_linh_lung' ||
        t.lampId === 'cuu_khieu_linh_lung' ||
        t.assignedLampId === 'cuu_khieu_linh_lung' ||
        t.artId === 'cuu_khieu_linh_lung' ||
        t.sourceDaoAnhId === 'da_cuu_khieu_linh_lung' ||
        t.sourceDaoAnhId === 'da_3_cuu_khieu'
      ) {
        recordConversion('Cửu Khiếu Linh Lung', 'Hoàng Tuyền Bỉ Ngạn');
        if (t.sourceLampId === 'cuu_khieu_linh_lung') t.sourceLampId = 'hoang_tuyen_bi_ngan';
        if (t.lampId === 'cuu_khieu_linh_lung') t.lampId = 'hoang_tuyen_bi_ngan';
        if (t.assignedLampId === 'cuu_khieu_linh_lung') t.assignedLampId = 'hoang_tuyen_bi_ngan';
        if (t.artId === 'cuu_khieu_linh_lung') t.artId = 'hoang_tuyen_bi_ngan';
        if (t.sourceDaoAnhId === 'da_cuu_khieu_linh_lung') t.sourceDaoAnhId = 'da_hoang_tuyen_bi_ngan';
        if (t.sourceDaoAnhId === 'da_3_cuu_khieu') t.sourceDaoAnhId = 'da_3_hoang_tuyen';
        if (t.sourceDaoAnhName) t.sourceDaoAnhName = t.sourceDaoAnhName.replace(/Cửu Khiếu Linh Lung/g, 'Hoàng Tuyền Bỉ Ngạn');
        if (t.name) t.name = t.name.replace(/Cửu Khiếu Linh Lung/g, 'Hoàng Tuyền Bỉ Ngạn');
        if (t.originName) t.originName = t.originName.replace(/Cửu Khiếu Linh Lung/g, 'Hoàng Tuyền Bỉ Ngạn');
      }
      if (
        t.sourceArtifactId === 'luc_dao_luan_hoi_tien_can' ||
        t.artifactId === 'luc_dao_luan_hoi_tien_can' ||
        t.artId === 'luc_dao_luan_hoi_tien_can' ||
        t.sourceDaoAnhId === 'da_luc_dao_luan_hoi_tien_can'
      ) {
        recordConversion('Lục Đạo Luân Hồi Tiên Căn', 'Đế Kiếm');
        if (t.sourceArtifactId === 'luc_dao_luan_hoi_tien_can') t.sourceArtifactId = 'de_kiem';
        if (t.artifactId === 'luc_dao_luan_hoi_tien_can') t.artifactId = 'de_kiem';
        if (t.artId === 'luc_dao_luan_hoi_tien_can') t.artId = 'de_kiem';
        if (t.sourceDaoAnhId === 'da_luc_dao_luan_hoi_tien_can') t.sourceDaoAnhId = 'da_de_kiem';
        if (t.sourceDaoAnhName) t.sourceDaoAnhName = t.sourceDaoAnhName.replace(/Luân Hồi Tiên Căn|Lục Đạo Luân Hồi Tiên Căn/g, 'Đế Kiếm');
        if (t.name && (t.name.includes('Tiên Căn') || t.sourceArtifactId === 'de_kiem')) {
          t.name = t.name.replace(/Luân Hồi Tiên Căn|Lục Đạo Luân Hồi Tiên Căn/g, 'Đế Kiếm');
        }
        if (t.originName && (t.originName.includes('Tiên Căn') || t.sourceArtifactId === 'de_kiem')) {
          t.originName = t.originName.replace(/Luân Hồi Tiên Căn|Lục Đạo Luân Hồi Tiên Căn/g, 'Đế Kiếm');
        }
      }
    }
  }

  // 7. Chuẩn hóa chuỗi tên hiển thị (Tỉnh Trung Lao Nguyệt & tương thích ngược)
  // Quy tắc an toàn: Không đổi ID, không tăng _rev, không đổi _updatedAt, không sinh log
  normalizeCultivationDisplayNames(state);

  if (hasChanged) {
    if (!state.logs) state.logs = [];
    const oldText = convertedOldNames.join(', ');
    const newText = convertedNewNames.join(', ');
    state.logs.unshift({
      text: `Thần vật ${oldText} đã hóa thành ${newText}`,
      time: Date.now(),
    });
    saveCultivationState(state);
  }

  return hasChanged;
}

/**
 * Chuẩn hóa các chuỗi hiển thị của vật trấn cung "Tỉnh Trung Lao Nguyệt" (tương thích ngược từ "Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt")
 * - CHỈ đổi chuỗi hiển thị trong linhTangs, daoAnhs, palaceAnchors, inventoryArtifacts
 * - KHÔNG đổi ID (hong_tran_ngung_vong_anh_hao_nguyet / da_hong_tran_ngung_vong_anh_hao_nguyet)
 * - KHÔNG đổi đường dẫn ảnh hoặc icon
 * - KHÔNG tăng _rev, KHÔNG đổi _updatedAt
 * - Chạy idempotent (chạy nhiều lần kết quả như một)
 */
export function normalizeCultivationDisplayNames(state) {
  if (!state || typeof state !== 'object') return state;

  // 1. linhTangs
  if (Array.isArray(state.linhTangs)) {
    for (const t of state.linhTangs) {
      if (!t || typeof t !== 'object') continue;
      if (typeof t.name === 'string') {
        t.name = t.name
          .replace(/Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
          .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
          .replace(/Hồng Trần/g, 'Tỉnh Trung');
      }
      if (typeof t.originName === 'string') {
        t.originName = t.originName
          .replace(/Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt/g, 'Tỉnh Trung')
          .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung')
          .replace(/Hồng Trần/g, 'Tỉnh Trung');
      }
      if (typeof t.sourceDaoAnhName === 'string') {
        t.sourceDaoAnhName = t.sourceDaoAnhName
          .replace(/Hồng Trần Hạo Nguyệt Đạo Anh/g, 'Tỉnh Trung Lao Nguyệt Đạo Anh')
          .replace(/Hồng Trần Đạo Anh/g, 'Tỉnh Trung Lao Nguyệt Đạo Anh')
          .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
          .replace(/Hồng Trần/g, 'Tỉnh Trung');
      }
      if (typeof t.thienDaoName === 'string') {
        t.thienDaoName = t.thienDaoName
          .replace(/Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
          .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
          .replace(/Hồng Trần/g, 'Tỉnh Trung');
      }
    }
  }

  // 2. daoAnhs
  if (Array.isArray(state.daoAnhs)) {
    for (const da of state.daoAnhs) {
      if (!da || typeof da !== 'object') continue;
      const isTarget = da.id === 'da_hong_tran_ngung_vong_anh_hao_nguyet' ||
                       da.artifactId === 'hong_tran_ngung_vong_anh_hao_nguyet' ||
                       da.sourceId === 'hong_tran_ngung_vong_anh_hao_nguyet';
      if (typeof da.name === 'string') {
        if (isTarget || da.name.includes('Hồng Trần')) {
          da.name = da.name
            .replace(/Hồng Trần Hạo Nguyệt Đạo Anh/g, 'Tỉnh Trung Lao Nguyệt Đạo Anh')
            .replace(/Hồng Trần Đạo Anh/g, 'Tỉnh Trung Lao Nguyệt Đạo Anh')
            .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
            .replace(/Hồng Trần/g, 'Tỉnh Trung');
        }
      }
      if (typeof da.title === 'string') {
        if (isTarget || da.title.includes('Hồng Trần')) {
          da.title = da.title
            .replace(/Hồng Trần Ngưng Vọng Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
            .replace(/Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
            .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
            .replace(/Hồng Trần/g, 'Tỉnh Trung');
        }
      }
      if (typeof da.palaceName === 'string') {
        if (isTarget || da.palaceName.includes('Hồng Trần')) {
          da.palaceName = da.palaceName
            .replace(/Hồng Trần Hạo Nguyệt Cung/g, 'Tỉnh Trung Lao Nguyệt Cung')
            .replace(/Hồng Trần/g, 'Tỉnh Trung');
        }
      }
      if (typeof da.tribulationForm === 'string') {
        if (isTarget || da.tribulationForm.includes('Hồng Trần')) {
          da.tribulationForm = da.tribulationForm
            .replace(/Hồng Trần Tiên Hạo Nguyệt Đạo Thể/g, 'Tỉnh Trung Tiên Nguyệt Đạo Thể')
            .replace(/Hồng Trần Tiên/g, 'Tỉnh Trung Tiên')
            .replace(/Hồng Trần/g, 'Tỉnh Trung');
        }
      }
      if (typeof da.element === 'string') {
        if (isTarget || da.element.includes('Hồng Trần')) {
          da.element = da.element
            .replace(/Hồng Trần Hạo Nguyệt Thần Thể/g, 'Tỉnh Trung Nguyệt Thần Thể')
            .replace(/Hồng Trần Thần Thể/g, 'Tỉnh Trung Thần Thể')
            .replace(/Hồng Trần/g, 'Tỉnh Trung');
        }
      }
      if (isTarget) {
        if (typeof da.poem === 'string' && da.poem.includes('Hồng trần ngưng vọng')) {
          da.poem = 'Tỉnh trung lao nguyệt, hạo nguyệt chiếu chư thiên.';
        }
        if (typeof da.desc === 'string' && da.desc.includes('hồng trần ngưng vọng')) {
          da.desc = 'Đạo Anh ngưng tụ từ dị tượng vô thượng tỉnh trung lao nguyệt, vầng trăng vằng vặc vớt lên từ đáy giếng, xua tan mọi tà niệm ma chướng cõi phàm.';
        }
      }
    }
  }

  // 3. palaceAnchors
  if (state.palaceAnchors && typeof state.palaceAnchors === 'object') {
    for (const [pIdx, anchor] of Object.entries(state.palaceAnchors)) {
      if (anchor && typeof anchor === 'object') {
        if (anchor.id === 'hong_tran_ngung_vong_anh_hao_nguyet' || (anchor.name && anchor.name.includes('Hồng Trần'))) {
          if (anchor.name) {
            anchor.name = anchor.name
              .replace(/Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
              .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
              .replace(/Hồng Trần/g, 'Tỉnh Trung');
          }
          if (anchor.shortName) {
            anchor.shortName = anchor.shortName
              .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Nguyệt')
              .replace(/Hồng Trần/g, 'Tỉnh Trung');
          }
          if (anchor.palaceName) {
            anchor.palaceName = anchor.palaceName
              .replace(/Hồng Trần Hạo Nguyệt Cung/g, 'Tỉnh Trung Lao Nguyệt Cung')
              .replace(/Hồng Trần/g, 'Tỉnh Trung');
          }
          if (anchor.poem && anchor.poem.includes('Hồng trần ngưng vọng')) {
            anchor.poem = 'Tỉnh trung lao nguyệt, hạo nguyệt chiếu chư thiên.';
          }
          if (anchor.desc && anchor.desc.includes('hồng trần ngưng vọng')) {
            anchor.desc = 'Dị tượng vô thượng tỉnh trung lao nguyệt, vớt vầng trăng sáng từ đáy giếng sâu, ánh trăng chiếu rọi thế gian xua tan mọi ma chướng cõi phàm.';
          }
        }
      }
    }
  }

  // 4. inventoryArtifacts
  if (Array.isArray(state.inventoryArtifacts)) {
    for (const art of state.inventoryArtifacts) {
      if (art && typeof art === 'object') {
        if (art.id === 'hong_tran_ngung_vong_anh_hao_nguyet' || (art.name && art.name.includes('Hồng Trần'))) {
          if (art.name) {
            art.name = art.name
              .replace(/Hồng Trần Ngưng Vọng Ánh Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
              .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Lao Nguyệt')
              .replace(/Hồng Trần/g, 'Tỉnh Trung');
          }
          if (art.shortName) {
            art.shortName = art.shortName
              .replace(/Hồng Trần Hạo Nguyệt/g, 'Tỉnh Trung Nguyệt')
              .replace(/Hồng Trần/g, 'Tỉnh Trung');
          }
          if (art.poem && art.poem.includes('Hồng trần ngưng vọng')) {
            art.poem = 'Tỉnh trung lao nguyệt, hạo nguyệt chiếu chư thiên.';
          }
          if (art.desc && art.desc.includes('hồng trần ngưng vọng')) {
            art.desc = 'Dị tượng vô thượng tỉnh trung lao nguyệt, vớt vầng trăng sáng từ đáy giếng sâu, ánh trăng chiếu rọi thế gian xua tan mọi ma chướng cõi phàm.';
          }
        }
      }
    }
  }

  return state;
}

const LINH_TANG_COSTS = [
  { maxExp: 100000, maxDiTienLuuExp: 150000, maxThanHuyetNhuc: 20000 },
  { maxExp: 150000, maxDiTienLuuExp: 225000, maxThanHuyetNhuc: 30000 },
  { maxExp: 225000, maxDiTienLuuExp: 337500, maxThanHuyetNhuc: 45000 },
  { maxExp: 337500, maxDiTienLuuExp: 506250, maxThanHuyetNhuc: 60000 },
  { maxExp: 500000, maxDiTienLuuExp: 750000, maxThanHuyetNhuc: 80000 },
];

export function getLinhTangCosts(slot) {
  return LINH_TANG_COSTS[slot - 1];
}

function canTrainLinhTangSoul(gate) {
  return Boolean(getLinhTangCosts(gate.id)) && gate.isInitialized && gate.isGateOpen
    && gate.type === 'than_tang' && !gate.isThanLinhThai;
}

export function getLinhTangReadingTarget(state) {
  const gates = state.linhTangs || [];
  const soul = gates.find(gate => gate.isNurturingDiTienLuu && canTrainLinhTangSoul(gate));
  if (soul) return { mode: 'soul', gate: soul };
  const eligible = gates.filter(gate => getLinhTangCosts(gate.id) && gate.isInitialized && !gate.isGateOpen
    && (gate.id === 1 || gates.some(previous => previous.id === gate.id - 1 && previous.isGateOpen)));
  const gate = eligible.find(item => item.id === state.targetLinhTangIndex) || eligible[0];
  return gate ? { mode: 'training', gate } : null;
}

// Apply the current caps on read or save, including snapshots received from an older client.
function normalizeLinhTangGates(state) {
  if (state.realm !== 'linh_tang' || !Array.isArray(state.linhTangs)) return;
  const soul = state.linhTangs.find(gate => gate.isNurturingDiTienLuu && canTrainLinhTangSoul(gate));
  state.linhTangs = state.linhTangs.map(gate => {
    const costs = getLinhTangCosts(gate.id);
    if (!costs) return gate;
    const current = { ...gate, ...costs };
    if (gate.isGateOpen || gate.hasThienDao) current.exp = costs.maxExp;
    if (gate.isThanLinhThai) current.diTienLuuExp = costs.maxDiTienLuuExp;
    if (gate.type === 'than_tang') current.thanHuyetNhuc = costs.maxThanHuyetNhuc;
    if (gate.isNurturingDiTienLuu && gate !== soul) current.isNurturingDiTienLuu = false;
    return current;
  });
}

function resetLinhTangProgress(state) {
  state.linhTangs = [];
  state.assignedHuyenLo = {};
  state.targetLinhTangIndex = 1;
  state.linhTangBreakthroughExp = 0;
}

function discardSuspendedLinhTang(state) {
  if (!state.linhTangSuspended) return;
  if (state.realm !== 'linh_tang' && state.realm !== 'quy_hu') resetLinhTangProgress(state);
  delete state.linhTangSuspended;
}

export function getLinhTangBreakthroughExp(state) {
  const exp = state?.linhTangBreakthroughExp;
  return Number.isSafeInteger(exp) ? Math.max(0, Math.min(EXP_FOR_LINH_TANG_BREAKTHROUGH, exp)) : 0;
}

export function getCultivationState(profile = getActiveProfile()) {
  try {
    const raw = localStorage.getItem(getCultivationKey('state', profile));
    if (!raw) return { ...DEFAULT_STATE, _rev: 0, _updatedAt: 0 };
    const parsed = JSON.parse(raw);
    const state = { ...DEFAULT_STATE, ...parsed };
    if (state.realm === 'quy_hu') {
      if (!safeJourneyState(state)) return state;
      reconcile(state);
    }
    discardSuspendedLinhTang(state);
    state.linhTangBreakthroughExp = getLinhTangBreakthroughExp(state);
    if (typeof state._rev !== 'number' || isNaN(state._rev)) state._rev = 0;
    if (typeof state._seq !== 'number' || isNaN(state._seq)) state._seq = state._rev;
    if (state.realm === 'linh_tang') {
      const entry = state.quyHuEntry
      state.quyHuEntry = Number.isSafeInteger(entry) && entry >= 0 && entry <= 300000 ? entry : 0
    }
    if (typeof state._updatedAt !== 'number' || isNaN(state._updatedAt)) state._updatedAt = 0;

    // Tự động chuyển đổi dữ liệu cũ (Legacy Items Migration)
    migrateLegacyItems(state);
    normalizeCultivationDisplayNames(state);

    if (!state.linhTangs) state.linhTangs = [];
    if (!state.assignedHuyenLo) state.assignedHuyenLo = {};
    if (state.inventoryThienDaoPhoi === undefined) state.inventoryThienDaoPhoi = 0;
    if (!state.targetLinhTangIndex) state.targetLinhTangIndex = 1;

    // Tự động nâng cấp/đồng bộ 5 Bí Tàng từ 5 Đạo Anh nổi bật nhất nếu đang ở Linh Tàng Kỳ
    if (state.realm === 'linh_tang' && state.daoAnhs && state.daoAnhs.length > 0) {
      if (!state.linhTangs || state.linhTangs.length < 5 || state.linhTangs.some(t => !t.isInitialized || !t.sourceDaoAnhName)) {
        const top5DaoAnhs = getProminentDaoAnhs(state.daoAnhs, 5);
        const existingMap = new Map((state.linhTangs || []).map(t => [t.id, t]));
        const updatedTangs = [];
        for (let i = 0; i < 5; i++) {
          const slotId = i + 1;
          const costs = getLinhTangCosts(slotId);
          const existing = existingMap.get(slotId);
          // An existing gate must never inherit a different Dao Anh by list rank.
          const da = existing
            ? state.daoAnhs.find(item => item?.id && item.id === existing.sourceDaoAnhId)
            : top5DaoAnhs[i];
          const originName = getLinhTangNameFromDaoAnh(da, i);

          if (existing?.isInitialized === false || (!existing && Array.isArray(parsed.linhTangs))) {
            updatedTangs.push(existing || { id: slotId, isInitialized: false });
          } else if (existing && existing.isInitialized && existing.sourceDaoAnhName) {
            if (existing.name) existing.name = existing.name.replace(/[\[\]]/g, '').trim();
            if (existing.originName) existing.originName = existing.originName.replace(/[\[\]]/g, '').trim();
            updatedTangs.push(existing);
          } else {
            const isSlot1 = (i === 0);
            const isThienDaoSlot = isSlot1 && (da?.lampId === 'thien_dao_chi_ton' || da?.name?.includes('Thiên Đạo'));
            const safeName = existing?.name && !existing.name.startsWith('Tòa Thứ') 
              ? existing.name.replace(/[\[\]]/g, '').trim() 
              : `${originName} Bí Tàng`;
            updatedTangs.push({
              ...existing,
              ...costs,
              id: slotId,
              name: safeName,
              originName: (existing?.originName || originName).replace(/[\[\]]/g, '').trim(),
              sourceDaoAnhId: existing?.sourceDaoAnhId ?? da?.id ?? null,
              sourceDaoAnhName: da?.name || `${originName} Đạo Anh`,
              sourceLampId: existing?.sourceLampId ?? da?.lampId ?? null,
              sourceArtifactId: existing?.sourceArtifactId ?? da?.artifactId ?? null,
              lampId: existing?.lampId || da?.lampId || null,
              artifactId: existing?.artifactId || da?.artifactId || null,
              artId: existing?.artId || da?.lampId || da?.artifactId || null,
              type: existing?.type || 'bi_tang',
              exp: existing ? existing.exp : (isThienDaoSlot ? costs.maxExp : 0),
              hasThienDao: existing ? existing.hasThienDao : isThienDaoSlot,
              thienDaoName: existing?.thienDaoName || (isThienDaoSlot ? 'Chí Tôn Thiên Đạo' : `${originName} Thiên Đạo`),
              isGateOpen: existing ? existing.isGateOpen : isThienDaoSlot,
              thanHuyetNhuc: existing?.thanHuyetNhuc || 0,
              diTienLuuExp: existing?.diTienLuuExp || 0,
              isNurturingDiTienLuu: existing?.isNurturingDiTienLuu || false,
              isThanLinhThai: existing?.isThanLinhThai || false,
              assignedLampId: existing?.assignedLampId || null,
              isInitialized: true,
            });
          }
        }
        state.linhTangs = updatedTangs;
      }
    }

    normalizeLinhTangGates(state);

    // Khởi tạo và đồng bộ chuẩn xác tầng Ngưng Khí Thể & Pháp theo EXP
    if (state.ngungKhiTheExp === undefined) {
      state.ngungKhiTheExp = state.realm === 'ngung_khi' ? (state.expCurrentRealm || state.totalExp || 0) : 4500;
    }
    if (state.ngungKhiPhapExp === undefined) {
      state.ngungKhiPhapExp = state.realm === 'ngung_khi' ? (state.expCurrentRealm || state.totalExp || 0) : 4500;
    }
    if (!state.ngungKhiActivePath || state.ngungKhiActivePath === 'song_tu') {
      state.ngungKhiActivePath = 'the';
    }
    if (state.realm === 'ngung_khi') {
      let theLvl = 1;
      for (let lvl = 10; lvl >= 1; lvl--) {
        if ((state.ngungKhiTheExp || 0) >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
          theLvl = lvl;
          break;
        }
      }
      state.ngungKhiTheLevel = theLvl;

      let phapLvl = 1;
      for (let lvl = 10; lvl >= 1; lvl--) {
        if ((state.ngungKhiPhapExp || 0) >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
          phapLvl = lvl;
          break;
        }
      }
      state.ngungKhiPhapLevel = phapLvl;
      state.ngungKhiLevel = Math.max(theLvl, phapLvl);
    } else {
      if (!state.ngungKhiTheLevel) state.ngungKhiTheLevel = 10;
      if (!state.ngungKhiPhapLevel) state.ngungKhiPhapLevel = 10;
    }

    // NHẬN DIỆN VÀ KHÔI PHỤC CĂN CƠ KHIẾU 121 (hasEverUnlocked121):
    // 1. Đã có 5 Mệnh Đăng trở lên (chỉ có thể hấp thụ khi mở 121)
    // 2. has121st hoặc phapKhieu >= 121
    // 3. selfMenhHoa >= 5
    // 4. hasEverUnlocked121 đã là true
    const hasPast121 = Boolean(
      state.hasEverUnlocked121 ||
      state.has121st ||
      (state.phapKhieu || 0) >= 121 ||
      (state.absorbedLamps || []).length >= 5 ||
      (state.selfMenhHoa || 0) >= 5
    );

    if (hasPast121) {
      state.hasEverUnlocked121 = true;
      state.failed121st = false; // Xóa bỏ mọi cờ thất bại do phiên bản cũ
    }

    if (state.has121st || state.phapKhieu >= 121) {
      state.has121st = true;
      state.phapKhieu = 121;
      state.hasEverUnlocked121 = true;
      state.selfMenhHoa = Math.max(state.selfMenhHoa || 0, 5);
    }

    if (state.realm === 'truc_co') {
      const maxKhieu120Exp = TRUC_CO_KHIEU_THRESHOLDS[120] || 14568;
      const minThreshold = TRUC_CO_KHIEU_THRESHOLDS[state.phapKhieu || 0] || 0;
      if (state.expCurrentRealm === undefined || state.expCurrentRealm < minThreshold) {
        state.expCurrentRealm = minThreshold;
      }
      // Đồng bộ chuẩn xác số Pháp Khiếu đã mở theo tổng Tu Vi tích lũy Trúc Cơ
      if (!state.has121st && state.phapKhieu < 120) {
        const opened = getOpenedPhapKhieuFromExp(state.expCurrentRealm);
        if (opened > (state.phapKhieu || 0)) {
          state.phapKhieu = Math.min(120, opened);
          const newSelfHoa = Math.floor(state.phapKhieu / 30);
          if (newSelfHoa > (state.selfMenhHoa || 0)) {
            state.selfMenhHoa = newSelfHoa;
          }
        }
      }

      // NẾU ĐÃ MỞ 121 KHIẾU HOẶC ĐẠT 120 KHIẾU VIÊN MÃN (BÌNH CẢNH):
      // Giữ Tu Vi Trúc Cơ ở mức trần tối đa, toàn bộ Tu Vi dư thừa chuyển sang UẨN TÍCH (storedExp) chờ xả khi đột phá Kim Đan!
      const legacyPhoiExp = state.thienDaoPhoiLegacyConversion?.convertedExp || 0;
      const trucCoCap = maxKhieu120Exp + (state.has121st ? EXP_FOR_121_ATTEMPT : 0) + legacyPhoiExp;
      if (state.phapKhieu >= 121 || state.has121st) {
        state.phapKhieu = 121;
        state.has121st = true;
        state.selfMenhHoa = Math.max(state.selfMenhHoa || 0, 5);
        state.expCurrentRealm = maxKhieu120Exp;
        if ((state.totalExp || 0) > trucCoCap) {
          const excess = state.totalExp - trucCoCap;
          state.storedExp = (state.storedExp || 0) + excess;
          state.totalExp = trucCoCap;
        }
      } else if (state.phapKhieu >= 120) {
        state.expCurrentRealm = maxKhieu120Exp;
        if ((state.totalExp || 0) > trucCoCap) {
          const excess = state.totalExp - trucCoCap;
          state.storedExp = (state.storedExp || 0) + excess;
          state.totalExp = trucCoCap;
        }
      }
    }

    if (state.realm === 'kim_dan' || state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
      const selfHoa = state.selfMenhHoa || Math.floor((state.phapKhieu || 0) / 30);
      const totalBaseHoa = selfHoa + (state.has121st ? 1 : 0);
      let baseSelfPalaces = 6;
      if (totalBaseHoa === 4) baseSelfPalaces = 7;
      else if (totalBaseHoa >= 5) baseSelfPalaces = 8;

      const lampCount = (state.absorbedLamps || []).length;
      state.maxThienCung = Math.min(13, baseSelfPalaces + lampCount);

      // Đếm chuẩn xác số Cung Tự Thân đã có vật trấn áp trong palaceAnchors
      const actualAnchorsCount = Object.keys(state.palaceAnchors || {}).length;
      state.realizedThienCung = Math.min(baseSelfPalaces, actualAnchorsCount);

      // Tự động sửa sai: Nếu chưa hóa thực đủ baseSelfPalaces mà đã bị nhảy sang Giả Anh / Nguyên Anh, đưa về Kim Đan để tiếp tục tu luyện Cung Thật
      if (state.realizedThienCung < baseSelfPalaces && (state.realm === 'gia_anh' || (state.realm === 'nguyen_anh' && (!state.daoAnhs || state.daoAnhs.length === 0)))) {
        state.realm = 'kim_dan';
        state.daoAnhs = [];
        state.daoAnhExp = 0;
      }

      if (state.realm === 'kim_dan') {
        // Xả uẩn tích tích trữ vào Thiên Cung hiện tại hoặc Thai Nghén Đạo Anh
        if ((state.storedExp || 0) > 0) {
          if (state.realizedThienCung < baseSelfPalaces) {
            const targetExp = getPalaceCost(state.realizedThienCung + 1);
            const bottleneck = targetExp - 1;
            if ((state.currentThienCungExp || 0) < bottleneck) {
              const canFlush = bottleneck - (state.currentThienCungExp || 0);
              const flushed = Math.min(canFlush, state.storedExp);
              state.currentThienCungExp = (state.currentThienCungExp || 0) + flushed;
              state.storedExp -= flushed;
            }
          } else {
            if ((state.daoAnhExp || 0) < 10000) {
              const canFlush = 10000 - (state.daoAnhExp || 0);
              const flushed = Math.min(canFlush, state.storedExp);
              state.daoAnhExp = (state.daoAnhExp || 0) + flushed;
              state.currentThienCungExp = state.daoAnhExp;
              state.storedExp -= flushed;
            }
          }
        }
      }
    }

    // Đồng bộ và bảo vệ bộ đếm bảo hiểm (Pity counter):
    // 1. Khi ở Giả Anh, Nguyên Anh, Linh Tàng: Mệnh Đăng & Vật Trấn Cung không rơi nữa -> reset pity = 0
    // 2. Khi đã thu thập đủ toàn bộ Thần Vật (Full đồ) -> reset pity = 0
    // 3. Nếu pityReadingCycles > 45 (lỗi phình to phiên bản cũ lên hơn 800) -> thiết lập lại về 0
    const isAnhOrHighRealm = state.realm === 'gia_anh' || state.realm === 'nguyen_anh' || state.realm === 'linh_tang';
    if (isAnhOrHighRealm || isAllItemsCollected(state) || (state.pityReadingCycles || 0) > 45) {
      if (parsed.pityReadingCycles !== 0) {
        state.pityReadingCycles = 0;
        try {
          state._rev = (typeof state._rev === 'number' && !isNaN(state._rev) ? state._rev : 0) + 1;
          state._updatedAt = Date.now();
          localStorage.setItem(getCultivationKey('state', profile), JSON.stringify(state));
        } catch (_) {}
      } else {
        state.pityReadingCycles = 0;
      }
    }

    convertToThienMenhIfInAnhRealm(state);

    if ((state.realm === 'gia_anh' || state.realm === 'nguyen_anh') && (state.daoAnhs || []).length > 0) {
      const isAll5Kiep = state.daoAnhs.every(da => (da.currentKiep || 0) >= 5);
      if (isAll5Kiep) {
        state.promptAllDaoAnhFull = false;
        state.prompt80DaoAnh = null;
      }
    }

    return state;
  } catch (err) {
    return DEFAULT_STATE;
  }
}

/**
 * Lưu state tu vi
 */
export function saveCultivationState(state) {
  try {
    discardSuspendedLinhTang(state);
    normalizeLinhTangGates(state);
    const currentSeq = typeof state._seq === 'number' && !isNaN(state._seq)
      ? state._seq
      : (typeof state._rev === 'number' && !isNaN(state._rev) ? state._rev : 0);
    state._seq = currentSeq + 1;
    state._rev = state._seq; // Giữ tương thích ngược với mã đọc _rev
    state._updatedAt = Date.now();
    localStorage.setItem(getCultivationKey('state'), JSON.stringify(state));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('cultivation_updated', { detail: state }));
    }
    return true;
  } catch (err) {
    return false;
  }
}

export function clearUnreadDrops() {
  const state = getCultivationState();
  if (state.unreadDropsCount > 0) {
    state.unreadDropsCount = 0;
    saveCultivationState(state);
  }
  return state;
}

/**
 * Tính tổng số Mệnh Hỏa sở hữu ở Trúc Cơ
 */
export function getTotalMenhHoa(state) {
  const is121Active = Boolean(state.has121st || (state.phapKhieu || 0) >= 121);
  const baseHoa = Math.floor(Math.min(120, state.phapKhieu || 0) / 30);
  const secretHoa = is121Active ? 1 : 0;
  const selfHoa = Math.min(5, baseHoa + secretHoa);

  // Mệnh Đăng chỉ phát hỏa khi đài sen tương ứng đã thức tỉnh (slot < selfHoa)
  // Quy luật Tiên Hiệp: Số Mệnh Đăng thắp sáng luôn <= Số Mệnh Hỏa tự thân
  const absorbed = state.absorbedLamps || [];
  let activeLampsCount = 0;
  for (let i = 0; i < Math.min(4, absorbed.length); i++) {
    if (absorbed[i] && selfHoa >= (i + 1)) {
      activeLampsCount++;
    }
  }
  if (absorbed[4] && is121Active && selfHoa >= 5) {
    activeLampsCount++;
  }

  return Math.min(10, selfHoa + activeLampsCount);
}

/**
 * Tính tổng chiến lực ở cảnh giới Nguyên Anh (tính bằng Anh)
 */
export function getTotalCombatPowerAnh(state) {
  if (!state.daoAnhs || state.daoAnhs.length === 0) return 0;
  return state.daoAnhs.reduce((sum, da) => sum + (da.currentKiep || 0), 0);
}

/**
 * Trả về chuỗi chiến lực chuẩn xác theo từng cảnh giới
 */
export function getCombatPowerDisplay(state) {
  if (!state) state = getCultivationState();
  if (!safeJourneyState(state)) return 'Quy Hư';
  if (state.realm === 'quy_hu' && state.quyHu?.stage === 4) {
    const view=unity(state.quyHu)
    return view.complete?'Quy Hư Đại Viên Mãn':view.count+' Đại Vực'
  }
  if (state.realm === 'quy_hu' && state.quyHu?.stage === 3) return heavens(state.quyHu).complete + ' Tiểu Thế Giới';
  if (state.realm === 'quy_hu' && state.quyHu?.stage === 2) return manifestations(state.quyHu).complete + ' Pháp Tướng';
  if (state.realm === 'quy_hu' && state.quyHu?.stage === 1) return summarize(state.quyHu).total + ' Đạo Ngân';

  if (state.realm === 'ngung_khi') {
    const theLvl = state.ngungKhiTheLevel || state.ngungKhiLevel || 1;
    const phapLvl = state.ngungKhiPhapLevel || state.ngungKhiLevel || 1;

    const theDesc = theLvl === 10 ? '1 Bạt' : theLvl >= 5 ? (theLvl - 5 > 0 ? `1 Tiêu ${theLvl - 5} Hổ` : '1 Tiêu') : `${theLvl} Hổ`;
    const phapDesc = phapLvl === 10 ? '1 Cấm Hải' : phapLvl >= 5 ? (phapLvl - 5 > 0 ? `1 Tuyền ${phapLvl - 5} Lãng` : '1 Tuyền') : `${phapLvl} Lãng`;

    if (state.isSongTuVienMan || (theLvl >= 10 && phapLvl >= 10)) {
      return '1 Bạt · 1 Cấm Hải (Song Tuyệt)';
    }

    if (state.ngungKhiActivePath === 'the') {
      return `${theDesc} Khí Huyết`;
    } else if (state.ngungKhiActivePath === 'phap') {
      return `${phapDesc} Linh Lực`;
    } else {
      return `Thể: ${theDesc} · Pháp: ${phapDesc}`;
    }
  }

  if (state.realm === 'truc_co') {
    const totalHoa = getTotalMenhHoa(state);
    return `${totalHoa} Hỏa`;
  }

  if (state.realm === 'kim_dan') {
    const lampCount = (state.absorbedLamps || []).length;
    const selfPalacesMax = Math.max(1, (state.maxThienCung || 6) - lampCount);
    const selfRealized = Math.min(selfPalacesMax, state.realizedThienCung !== undefined ? state.realizedThienCung : 0);
    const totalRealizedCung = Math.min(state.maxThienCung || 13, lampCount + selfRealized);
    return `${totalRealizedCung} Cung`;
  }

  if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    const totalAnh = getTotalCombatPowerAnh(state);
    return `${totalAnh} Anh`;
  }

  if (state.realm === 'linh_tang') {
    const linhTangs = state.linhTangs || [];
    const openGatesCount = linhTangs.filter(t => t.isGateOpen).length;
    const thanLinhThaiCount = linhTangs.filter(t => t.type === 'than_tang' && t.isThanLinhThai).length;

    if (thanLinhThaiCount === 0) {
      if (openGatesCount === 0) return 'Linh Tàng Sơ Khởi';
      if (openGatesCount === 5) return '5 Tạng (Viên Mãn)';
      return `${openGatesCount} Tạng`;
    }

    const thanLinhThaiEquiv = {
      1: 'Quy Hư 1',
      2: 'Quy Hư 2',
      3: 'Quy Hư 3',
      4: 'Quy Hư 4',
      5: 'Bán Bộ Uẩn Thần'
    }[thanLinhThaiCount] || `Thần Thái ${thanLinhThaiCount}`;

    return `${openGatesCount} Tạng · ${thanLinhThaiEquiv}`;
  }

  return '0 Hổ';
}

/**
 * Kiểm tra xem cảnh giới hiện tại đã đạt Đại Viên Mãn (cực hạn) chưa
 */
export function isGrandCompletion(state) {
  if (!state) state = getCultivationState();

  if (state.realm === 'ngung_khi') {
    const theExp = state.ngungKhiTheExp !== undefined ? state.ngungKhiTheExp : (state.expCurrentRealm || state.totalExp || 0);
    const phapExp = state.ngungKhiPhapExp !== undefined ? state.ngungKhiPhapExp : (state.expCurrentRealm || state.totalExp || 0);
    return theExp >= 4500 && phapExp >= 4500;
  }

  if (state.realm === 'truc_co') {
    if (state.phapKhieu >= 120) {
      if (state.has121st || state.failed121st || state.attemptExp121 >= EXP_FOR_121_ATTEMPT) {
        return true;
      }
    }
    return false;
  }

  if (state.realm === 'kim_dan') {
    const lampCount = (state.absorbedLamps || []).length;
    const selfPalacesMax = Math.max(1, (state.maxThienCung || 6) - lampCount);
    const isAllPalacesReal = (state.realizedThienCung || 0) >= selfPalacesMax;
    return isAllPalacesReal && (state.daoAnhExp || 0) >= EXP_PER_DAO_ANH;
  }

  if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    if (!state.daoAnhs || state.daoAnhs.length === 0) return false;
    return state.daoAnhs.every(da => (da.currentKiep || 0) >= 5);
  }

  if (state.realm === 'linh_tang') {
    const linhTangs = state.linhTangs || [];
    if (linhTangs.length < 5) return false;
    return linhTangs.every(t => t.isGateOpen);
  }

  return false;
}

export function mutateQuyHu(snapshot, profile, target, userId) {
  if (profile !== getActiveProfile()) return false
  const state = getCultivationState(profile)
  if (!safeJourneyState(state)) return false
  if (profile === 'real' && !ownsProgress(state,userId)) return false
  if (profile === 'real' && userId) state.quyHuOwner = userId
  if (state._seq !== snapshot._seq || state._updatedAt !== snapshot._updatedAt || state.realm !== snapshot.realm) return false
  if (target === 'unite') {
    if (state.realm!=='quy_hu' || !unite(state.quyHu)) return false
  } else if (target === 'create') {
    if (state.realm!=='quy_hu' || !openHeavens(state.quyHu)) return false
  } else if (target?.type==='found') {
    if (state.realm!=='quy_hu' || !foundWorld(state.quyHu,target)) return false
  } else if (target === 'ascend') {
    if (state.realm!=='quy_hu' || !ascend(state.quyHu)) return false
  } else if (target === 'enter') {
    if (!enter(state)) return false
  } else {
    if (state.realm !== 'quy_hu' || !allowed(state.quyHu,target) || state.quyHu.target === target) return false
    state.quyHu.target = target
  }
  return saveCultivationState(state)
}

/**
 * TÍCH LŨY EXP TU VI KHI ĐỌC TRUYỆN
 * - Mỗi chu kỳ đọc đủ 60s: nhận 50–100 Tu Vi, 200–300 ở Giả Anh / Nguyên Anh, 300–400 ở Linh Tàng.
 * - Tỉ lệ rơi Thần Vật: Mệnh Đăng (~3.0%), Vật Trấn Áp (~4.5%).
 * - Cơ chế Bảo Hiểm (Pity): Sau 45 chu kỳ liên tiếp chưa rơi đồ, kích hoạt 100% nhận 1 Thần Vật chưa có.
 * - Cơ chế Uẩn Tích Bình Cảnh (storedExp): Khi đạt ngưỡng tối đa của cảnh giới mà chưa đột phá, Tu Vi không bị mất mà uẩn tích lại, xả ra ngay khi phá cảnh thành công!
 */
export function addReadingProgress(novelId, chapterId, wordCount = 2000, tick, userId) {
  const state = getCultivationState();
  const isLinhTang = state.realm === 'linh_tang';
  const guarded = state.realm === 'quy_hu' || (isLinhTang && inherit(state))
  const cycle = tick && typeof tick === 'object' ? tick : null
  const empty = { state, gainedExp:0, gainedThienMenh:0, cycleStatus:'rejected' }
  if (cycle && !isLinhTang && state.realm !== 'quy_hu') return empty
  if (guarded || cycle) {
    if (!safeJourneyState(state) || !novelId || typeof novelId !== 'string' ||
        novelId === 'debug_novel' || chapterId == null || chapterId === '') return empty
    if (getActiveProfile() === 'real' && !ownsProgress(state,userId)) return empty
    const previous = state.quyHuReadingCycle
    const number = (previous?.number ?? 0) + 1
    if (!Number.isSafeInteger(number) || number < 1) return empty
    if (cycle) {
      if (typeof cycle.id !== 'string' || !cycle.id || !Number.isSafeInteger(cycle.number)) return empty
      if (cycle.id === previous?.id || cycle.number < number) return {...empty,cycleStatus:'duplicate'}
      if (cycle.number !== number) return empty
    } else if (tick !== undefined) {
      // Older callers pass numeric request IDs. Compare identity, never device time.
      if (!Number.isSafeInteger(tick) || tick <= 0) return empty
      const device = getDeviceId()
      const seen = state.quyHuLegacyTicks?.device === device ? state.quyHuLegacyTicks.ids : []
      if (!Array.isArray(seen)) return empty
      if (seen.includes(tick)) return {...empty,cycleStatus:'duplicate'}
      state.quyHuLegacyTicks = { device, ids:[...seen,tick] }
    }
    state.quyHuReadingCycle = {number, id:cycle?.id ?? nanoid(24)}
  }
  if (guarded) {
    if (getActiveProfile() === 'real' && userId) state.quyHuOwner = userId
    const [min,max] = isLinhTang ? [MIN_LINH_TANG_READING_EXP,MAX_LINH_TANG_READING_EXP] : (stages[state.quyHu?.stage-1] || stages[0]).rate
    const amount = min + Math.floor(Math.random()*(max-min+1))
    const gainedExp = isLinhTang ? Math.min(amount,300000-state.quyHuEntry)
      : state.quyHu ? credit(state.quyHu,amount) : 0
    if (isLinhTang) state.quyHuEntry += gainedExp
    state.readChapterIds = {...state.readChapterIds, [novelId+'_'+chapterId]:Date.now()}
    state.chaptersReadCount = Object.keys(state.readChapterIds).length
    if (!saveCultivationState(state)) return {...empty,state:getCultivationState(),saveFailed:true}
    if (gainedExp && state.quyHu?.stage===4) queueUnityFilm(getActiveProfile(),state.quyHuOwner,state.quyHu)
    return {state,gainedExp,gainedThienMenh:0,cycleStatus:gainedExp?'credited':'capped'}
  }
  if (isLinhTang && (typeof novelId === 'number' || novelId === 'debug_novel')) {
    return { state, gainedExp: 0, gainedThienMenh: 0 };
  }
  let gainedExp = 0;

  if (typeof novelId === 'number') {
    gainedExp = novelId;
  } else {
    const key = `${novelId}_${chapterId}`;
    state.readChapterIds[key] = Date.now();
    state.chaptersReadCount = Object.keys(state.readChapterIds).length;
    const isAnhRealm = state.realm === 'gia_anh' || state.realm === 'nguyen_anh';
    const minExp = isLinhTang ? MIN_LINH_TANG_READING_EXP : (isAnhRealm ? 200 : 50);
    const maxExp = isLinhTang ? MAX_LINH_TANG_READING_EXP : (isAnhRealm ? 300 : 100);
    gainedExp = Math.floor(Math.random() * (maxExp - minExp + 1)) + minExp;
  }

  // Kiểm tra xem nhân vật có đang kẹt ở BÌNH CẢNH của cảnh giới hay không
  let isAtBottleneck = false;
  if (state.realm === 'ngung_khi') {
    const path = state.ngungKhiActivePath === 'phap' ? 'phap' : 'the';
    if (path === 'the' && (state.ngungKhiTheExp || 0) >= 4500) isAtBottleneck = true;
    if (path === 'phap' && (state.ngungKhiPhapExp || 0) >= 4500) isAtBottleneck = true;
  } else if (state.realm === 'truc_co') {
    if ((state.phapKhieu || 0) >= 120) {
      if (state.has121st || state.failed121st || (state.attemptExp121 || 0) >= EXP_FOR_121_ATTEMPT) {
        isAtBottleneck = true;
      }
    }
  } else if (state.realm === 'kim_dan') {
    const lampCount = (state.absorbedLamps || []).length;
    const selfPalacesMax = Math.max(1, (state.maxThienCung || 6) - lampCount);
    if ((state.realizedThienCung || 0) >= selfPalacesMax) {
      if ((state.daoAnhExp || 0) >= 10000) isAtBottleneck = true;
    } else {
      const targetPalaceExp = getPalaceCost((state.realizedThienCung || 0) + 1);
      const bottleneckExp = targetPalaceExp - 1;
      if ((state.currentThienCungExp || 0) >= bottleneckExp) isAtBottleneck = true;
    }
  } else if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    const daoAnhs = state.daoAnhs || [];
    const isAll5Kiep = daoAnhs.length > 0 && daoAnhs.every(da => (da.currentKiep || 0) >= 5);
    const activeDaoAnhs = daoAnhs.filter(da => (da.currentKiep || 0) < 5);
    if (isAll5Kiep) {
      isAtBottleneck = true;
    } else if (activeDaoAnhs.length > 0) {
      const allActiveFull = activeDaoAnhs.every(da => {
        const maxExp = da.maxExp || KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
        return (da.currentExp || 0) >= maxExp;
      });
      if (allActiveFull) {
        isAtBottleneck = true;
      }
    } else if (daoAnhs.length > 0) {
      isAtBottleneck = true;
    }
  }

  // TỔNG TU VI (Chỉ tăng khi chưa kẹt bình cảnh, nếu kẹt bình cảnh thì TU VI giữ nguyên mức trần và nạp vào Uẩn Tích)
  if (!isAtBottleneck) {
    state.totalExp = (state.totalExp || 0) + gainedExp;
  } else if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    const isAll5Kiep = (state.daoAnhs || []).length > 0 && (state.daoAnhs || []).every(da => (da.currentKiep || 0) >= 5);
    if (!isAll5Kiep && !state.promptAllDaoAnhFullDismissed) {
      state.promptAllDaoAnhFull = true;
    }
  }

  let droppedLamp = null;
  let droppedArtifact = null;
  let breakthrough = null;
  let gainedThienMenh = 0;

  // Ở GIẢ ANH, NGUYÊN ANH VÀ LINH TÀNG: Mệnh Đăng & Vật Trấn Cung NGỪNG RƠI, thay bằng THIÊN MỆNH
  const isHighRealm = state.realm === 'gia_anh' || state.realm === 'nguyen_anh' || isLinhTang;

  if (isHighRealm) {
    // Luôn giữ bộ đếm bảo hiểm ở 0 khi ở cảnh giới cao (không rơi Mệnh Đăng & Vật Trấn Cung)
    state.pityReadingCycles = 0;

    // 1. Rơi Lực Thiên Mệnh: 20 - 50 TM/chương (10% bạo kích nhận 100 TM)
    const minTM = 20;
    const maxTM = 50;
    gainedThienMenh = Math.floor(Math.random() * (maxTM - minTM + 1)) + minTM;
    if (Math.random() < 0.10) {
      gainedThienMenh = 100;
    }
    state.totalThienMenh = (state.totalThienMenh || 0) + gainedThienMenh;

    if (isLinhTang) {
      const target = getLinhTangReadingTarget(state);
      if (target?.mode === 'soul') {
        const gate = target.gate;
        gate.diTienLuuExp = Math.min(gate.maxDiTienLuuExp, (gate.diTienLuuExp || 0) + gainedExp);
        if (gate.diTienLuuExp === gate.maxDiTienLuuExp) {
          gate.isThanLinhThai = true;
          gate.isNurturingDiTienLuu = false;
          const totalForms = state.linhTangs.filter(item => item.isThanLinhThai).length;
          state.logs.unshift({
            text: `[DỊ TIÊN LƯU ĐẠI THÀNH] [${gate.name}] dệt xong Hồn Ti, giải phóng THẦN LINH THÁI (Tầng thứ ${totalForms})!`,
            time: Date.now(),
          });
        }
      } else if (target?.mode === 'training') {
        const gate = target.gate;
        const multiplier = state.assignedHuyenLo?.[gate.id] ? 1 + HOA_LO_SPEED_BONUS : 1;
        gate.exp = Math.min(gate.maxExp, (gate.exp || 0) + Math.round(gainedExp * multiplier));
        if (gate.exp === gate.maxExp) {
          gate.hasThienDao = true;
          gate.thienDaoName = `${gate.originName || 'Bản Nguyên'} Thiên Đạo`;
          gate.isGateOpen = true;
          state.logs.unshift({
            text: `[KHẢI MINH THĂNG TINH] [${gate.name}] đã ngưng tụ thành công [${gate.thienDaoName}], TÀNG MÔN ẦM ẦM MỞ RA!`,
            time: Date.now(),
          });
        }
      }
      const saved = saveCultivationState(state);
      if (!saved) return { ...empty, state: getCultivationState(), saveFailed:true };
      return { state, gainedExp, gainedThienMenh, cycleStatus: 'credited', convertedToTienTinh: 0, isFirstRead: false, droppedLamp, droppedArtifact, breakthrough };
    }
  } else {
    const allOwnedLamps = [...(state.inventoryLamps || []), ...(state.absorbedLamps || [])];
    const unownedLamps = LIFE_LAMPS.filter(l => !allOwnedLamps.includes(l.id));

    const anchoredIds = Object.values(state.palaceAnchors || {}).map(a => a?.id || a).filter(Boolean);
    const allOwnedArtifacts = [...(state.inventoryArtifacts || []), ...anchoredIds];
    const unownedArtifacts = SUPPRESSING_ARTIFACTS.filter(a => !allOwnedArtifacts.includes(a.id));

    const isFullItems = unownedLamps.length === 0 && unownedArtifacts.length === 0;

    if (isFullItems) {
      // Đã full đồ (toàn bộ Mệnh Đăng và Vật Trấn Áp đã thu thập đủ): Ngừng chạy bảo hiểm
      state.pityReadingCycles = 0;
    } else {
      // Tăng bộ đếm bảo hiểm (Pity counter)
      state.pityReadingCycles = (state.pityReadingCycles || 0) + 1;

      const dropLampRoll = Math.random();
      const dropArtRoll = Math.random();

      // 1. Tỉ lệ rơi tự nhiên: Mệnh Đăng (3%), Vật Trấn Áp (4.5%)
      if (dropLampRoll < 0.03 && unownedLamps.length > 0) {
        const randomIndex = Math.floor(Math.random() * unownedLamps.length);
        droppedLamp = unownedLamps[randomIndex];
        state.inventoryLamps = [...(state.inventoryLamps || []), droppedLamp.id];
        state.logs.unshift({
          text: ` KỲ DUYÊN THẦN VẬT! Ngộ ra Mệnh Đăng [${droppedLamp.name}] (Thần Phẩm) - Đã thêm vào túi trữ vật!`,
          time: Date.now(),
        });
        state.pityReadingCycles = 0; // Reset bảo hiểm
      } else if (dropArtRoll < 0.045 && unownedArtifacts.length > 0) {
        const randomIdx = Math.floor(Math.random() * unownedArtifacts.length);
        droppedArtifact = unownedArtifacts[randomIdx];
        state.inventoryArtifacts = [...(state.inventoryArtifacts || []), droppedArtifact.id];
        state.logs.unshift({
          text: ` KỲ DUYÊN XUẤT HIỆN! Nhặt được Vật Trấn Áp [${droppedArtifact.name}] (${droppedArtifact.type}) - Đã cất vào túi trữ vật!`,
          time: Date.now(),
        });
        state.pityReadingCycles = 0; // Reset bảo hiểm
      }

      // 2. Cơ chế Bảo Hiểm (Pity): 45 chu kỳ liên tiếp chưa rơi đồ
      if (!droppedLamp && !droppedArtifact && state.pityReadingCycles >= 45) {
        if (unownedLamps.length > 0 && (unownedArtifacts.length === 0 || Math.random() < 0.5)) {
          const randomIndex = Math.floor(Math.random() * unownedLamps.length);
          droppedLamp = unownedLamps[randomIndex];
          state.inventoryLamps = [...(state.inventoryLamps || []), droppedLamp.id];
          state.logs.unshift({
            text: ` CƠ DUYÊN TẤT THÀNH (BẢO HIỂM)! Trời cao không phụ lòng người, ban tặng [${droppedLamp.name}] (Thần Phẩm) vào túi trữ vật!`,
            time: Date.now(),
          });
          state.pityReadingCycles = 0;
        } else if (unownedArtifacts.length > 0) {
          const randomIdx = Math.floor(Math.random() * unownedArtifacts.length);
          droppedArtifact = unownedArtifacts[randomIdx];
          state.inventoryArtifacts = [...(state.inventoryArtifacts || []), droppedArtifact.id];
          state.logs.unshift({
            text: ` CƠ DUYÊN TẤT THÀNH (BẢO HIỂM)! Đạo tâm kiên định kết tinh Vật Trấn Áp [${droppedArtifact.name}] vào túi trữ vật!`,
            time: Date.now(),
          });
          state.pityReadingCycles = 0;
        }
      }
    }
  }

  if (droppedLamp || droppedArtifact) {
    state.unreadDropsCount = (state.unreadDropsCount || 0) + 1;
  }

  // NẠP TU VI VÀO ĐẠO ANH TƯƠNG ỨNG ĐƯỢC CHỌN KHI Ở NGUYÊN ANH / GIẢ ANH
  if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    state.isThienMenhUnlocked = true;
    const daoAnhs = state.daoAnhs || [];
    const isAll5Kiep = daoAnhs.length > 0 && daoAnhs.every(da => (da.currentKiep || 0) >= 5);
    const activeDaoAnhs = daoAnhs.filter(da => (da.currentKiep || 0) < 5);

    if (isAll5Kiep) {
      // Thiên Kiếp được thực hiện riêng. Một lượt đọc chỉ vào thanh mới nếu đã
      // đạt Đại Viên Mãn từ đầu lượt. Phần vượt trần vẫn đi vào Uẩn Tích.
      const validReading = typeof novelId === 'string' && novelId && novelId !== 'debug_novel'
        && chapterId != null && String(chapterId).length > 0;
      const current = getLinhTangBreakthroughExp(state);
      const breakthroughExp = validReading && isLinhTangBreakthroughTraining(state)
        ? Math.min(gainedExp, EXP_FOR_LINH_TANG_BREAKTHROUGH - current)
        : 0;
      if (breakthroughExp > 0) {
        state.linhTangBreakthroughExp = current + breakthroughExp;
        state.totalExp = (state.totalExp || 0) + breakthroughExp;
      }
      state.storedExp = (state.storedExp || 0) + gainedExp - breakthroughExp;
      state.promptAllDaoAnhFull = false;
      state.prompt80DaoAnh = null;
    } else if (activeDaoAnhs.length > 0) {
      let targetDa = activeDaoAnhs.find(da => da.id === state.currentTargetDaoAnhId);
      const isTargetFull = targetDa && (targetDa.currentExp || 0) >= (targetDa.maxExp || KIEP_EXP_REQUIREMENTS[targetDa.currentKiep || 0] || 5000);
      const isTargetPassed80AndSwitched = targetDa && targetDa.hasPrompted80 && !targetDa.continueTo100 && (targetDa.currentExp || 0) >= Math.floor((targetDa.maxExp || 5000) * 0.8);

      if (!targetDa || isTargetFull || isTargetPassed80AndSwitched) {
        const candidatesUnder80 = activeDaoAnhs.filter(da => {
          const maxExp = da.maxExp || KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
          return (da.currentExp || 0) < Math.floor(maxExp * 0.8);
        });

        if (candidatesUnder80.length > 0) {
          const randIdx = Math.floor(Math.random() * candidatesUnder80.length);
          targetDa = candidatesUnder80[randIdx];
        } else {
          const candidatesUnder100 = activeDaoAnhs.filter(da => {
            const maxExp = da.maxExp || KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
            return (da.currentExp || 0) < maxExp;
          });
          if (candidatesUnder100.length > 0) {
            const randIdx = Math.floor(Math.random() * candidatesUnder100.length);
            targetDa = candidatesUnder100[randIdx];
          }
        }

        if (targetDa) {
          state.currentTargetDaoAnhId = targetDa.id;
        }
      }

      if (targetDa) {
        const curExp = targetDa.currentExp || 0;
        const maxExp = targetDa.maxExp || KIEP_EXP_REQUIREMENTS[targetDa.currentKiep || 0] || 5000;
        targetDa.maxExp = maxExp;
        const threshold80 = Math.floor(maxExp * 0.8);
        const wasBelow80 = curExp < threshold80;

        if (wasBelow80 || targetDa.continueTo100) {
          const rawExp = curExp + gainedExp;
          const newExp = Math.min(maxExp, rawExp);
          targetDa.currentExp = newExp;
          targetDa.currentThienMenh = newExp;

          if (rawExp > maxExp) {
            state.storedExp = (state.storedExp || 0) + (rawExp - maxExp);
          }

          if (wasBelow80 && newExp >= threshold80 && !targetDa.hasPrompted80) {
            targetDa.hasPrompted80 = true;
            state.prompt80DaoAnh = {
              daoAnhId: targetDa.id,
              daoAnhName: targetDa.name,
              currentKiep: targetDa.currentKiep || 0,
              currentExp: newExp,
              maxExp: maxExp
            };
          }

          if (newExp >= maxExp) {
            state.currentTargetDaoAnhId = null;

            const allNowFull = activeDaoAnhs.every(da => {
              const mExp = da.maxExp || KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
              return (da.currentExp || 0) >= mExp;
            });
            if (allNowFull) {
              state.prompt80DaoAnh = null;
              if (!state.promptAllDaoAnhFullDismissed) {
                state.promptAllDaoAnhFull = true;
              }
            }
          }
        }
      }
    }
  }

  // XỬ LÝ TIẾN ĐỘ TU VI VÀ UẨN TÍCH BÌNH CẢNH
  if (state.realm === 'ngung_khi') {
    const path = state.ngungKhiActivePath === 'phap' ? 'phap' : 'the';
    const theGained = path === 'the' ? gainedExp : 0;
    const phapGained = path === 'phap' ? gainedExp : 0;

    if (path === 'the') {
      const curExp = state.ngungKhiTheExp || 0;
      if (curExp >= 4500) {
        state.storedExp = (state.storedExp || 0) + gainedExp;
      } else {
        const newExp = curExp + theGained;
        if (newExp > 4500) {
          state.storedExp = (state.storedExp || 0) + (newExp - 4500);
          state.ngungKhiTheExp = 4500;
        } else {
          state.ngungKhiTheExp = newExp;
        }
        for (let lvl = 10; lvl >= 1; lvl--) {
          if (state.ngungKhiTheExp >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
            state.ngungKhiTheLevel = lvl;
            break;
          }
        }
      }
    } else if (path === 'phap') {
      const curExp = state.ngungKhiPhapExp || 0;
      if (curExp >= 4500) {
        state.storedExp = (state.storedExp || 0) + gainedExp;
      } else {
        const newExp = curExp + phapGained;
        if (newExp > 4500) {
          state.storedExp = (state.storedExp || 0) + (newExp - 4500);
          state.ngungKhiPhapExp = 4500;
        } else {
          state.ngungKhiPhapExp = newExp;
        }
        for (let lvl = 10; lvl >= 1; lvl--) {
          if (state.ngungKhiPhapExp >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
            state.ngungKhiPhapLevel = lvl;
            break;
          }
        }
      }
    }

    state.ngungKhiLevel = Math.max(state.ngungKhiTheLevel || 1, state.ngungKhiPhapLevel || 1);
    state.expCurrentRealm = Math.max(state.ngungKhiTheExp || 0, state.ngungKhiPhapExp || 0);

    const isTheMax = (state.ngungKhiTheExp || 0) >= 4500;
    const isPhapMax = (state.ngungKhiPhapExp || 0) >= 4500;

    if ((isTheMax || isPhapMax) && !state.readyBreakthroughTrucCo) {
      state.readyBreakthroughTrucCo = true;
    }
  } else if (state.realm === 'truc_co') {
    const maxExp120 = TRUC_CO_KHIEU_THRESHOLDS[120] || 14568;
    if (state.phapKhieu < 120) {
      state.expCurrentRealm = (state.expCurrentRealm || 0) + gainedExp;
      const opened = getOpenedPhapKhieuFromExp(state.expCurrentRealm);
      if (opened > state.phapKhieu) {
        state.phapKhieu = Math.min(120, opened);
        const newSelfHoa = Math.floor(state.phapKhieu / 30);
        if (newSelfHoa > (state.selfMenhHoa || 0)) {
          state.selfMenhHoa = newSelfHoa;
        }
      }

      // Nếu đã chạm/vượt ngưỡng 120 khiếu, phần dư nạp vào Khiếu 121 hoặc Uẩn Tích
      if (state.expCurrentRealm >= maxExp120) {
        const excess = state.expCurrentRealm - maxExp120;
        state.expCurrentRealm = maxExp120;
        if (!state.has121st && !state.failed121st) {
          state.attemptExp121 = Math.min(EXP_FOR_121_ATTEMPT, (state.attemptExp121 || 0) + excess);
          if ((state.attemptExp121 || 0) >= EXP_FOR_121_ATTEMPT) {
            const rem = state.attemptExp121 - EXP_FOR_121_ATTEMPT;
            state.storedExp = (state.storedExp || 0) + rem;
          }
        } else {
          state.storedExp = (state.storedExp || 0) + excess;
        }
      }
    } else if (state.phapKhieu >= 120 && !state.has121st && !state.failed121st) {
      if ((state.attemptExp121 || 0) < EXP_FOR_121_ATTEMPT) {
        const needed = EXP_FOR_121_ATTEMPT - (state.attemptExp121 || 0);
        if (gainedExp >= needed) {
          state.attemptExp121 = EXP_FOR_121_ATTEMPT;
          state.storedExp = (state.storedExp || 0) + (gainedExp - needed);
        } else {
          state.attemptExp121 = (state.attemptExp121 || 0) + gainedExp;
        }
      } else {
        state.storedExp = (state.storedExp || 0) + gainedExp;
      }
    } else {
      state.storedExp = (state.storedExp || 0) + gainedExp;
    }
  } else if (state.realm === 'kim_dan') {
    const lampBonusCount = (state.absorbedLamps || []).length;
    const selfPalacesMax = Math.max(1, state.maxThienCung - lampBonusCount);

    if (state.realizedThienCung < selfPalacesMax) {
      const targetPalaceExp = getPalaceCost(state.realizedThienCung + 1);
      const bottleneckExp = targetPalaceExp - 1;
      if (state.currentThienCungExp < bottleneckExp) {
        const needed = bottleneckExp - state.currentThienCungExp;
        if (gainedExp > needed) {
          state.currentThienCungExp = bottleneckExp;
          state.storedExp = (state.storedExp || 0) + (gainedExp - needed);
        } else {
          state.currentThienCungExp += gainedExp;
        }
      } else {
        state.storedExp = (state.storedExp || 0) + gainedExp;
      }
    } else {
      const prevDaoAnhExp = state.daoAnhExp || 0;
      if (prevDaoAnhExp < 10000) {
        const needed = 10000 - prevDaoAnhExp;
        if (gainedExp > needed) {
          state.daoAnhExp = 10000;
          state.currentThienCungExp = 10000;
          state.storedExp = (state.storedExp || 0) + (gainedExp - needed);
        } else {
          state.daoAnhExp = prevDaoAnhExp + gainedExp;
          state.currentThienCungExp = state.daoAnhExp;
        }
      } else {
        state.storedExp = (state.storedExp || 0) + gainedExp;
      }
    }
  } else if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    const isAll5Kiep = (state.daoAnhs || []).length > 0 && (state.daoAnhs || []).every(da => (da.currentKiep || 0) >= 5);
    if (isAtBottleneck && !isAll5Kiep) {
      state.storedExp = (state.storedExp || 0) + gainedExp;
    }
  }

  saveCultivationState(state);
  return { state, gainedExp, gainedThienMenh, convertedToTienTinh: 0, isFirstRead: false, droppedLamp, droppedArtifact, breakthrough };
}

/**
 * HẤP THỤ MỆNH ĐĂNG (Vĩnh viễn, KHÔNG HOÀN TRẢ, Tối đa 5 Mệnh Đăng)
 */
export function absorbLifeLamp(lampId, targetSlot = null) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');

  if (state.realm === 'ngung_khi') {
    throw new Error('Cảnh giới Ngưng Khí chưa thể hấp thụ Mệnh Đăng.');
  }

  const baseHoa = Math.floor(Math.min(120, state.phapKhieu || 0) / 30);
  const is121Active = Boolean(state.has121st || (state.phapKhieu || 0) >= 121);
  const selfHoa = Math.min(5, baseHoa + (is121Active ? 1 : 0));

  if (selfHoa === 0) {
    throw new Error('Đạo Cơ hiện chưa ngưng tụ Mệnh Hỏa tự thân (cần tối thiểu 30 Pháp Khiếu để có 1 Hỏa). Chưa có Hỏa thì không thể thắp Đăng!');
  }

  if (targetSlot !== null) {
    if (targetSlot < 4 && selfHoa < (targetSlot + 1)) {
      throw new Error(`Đài sen này cần đạt ${targetSlot + 1} Hỏa tự thân (tối thiểu ${(targetSlot + 1) * 30} Pháp Khiếu) mới thức tỉnh để thắp Mệnh Đăng!`);
    }
    if (targetSlot === 4 && (!is121Active || selfHoa < 5)) {
      throw new Error('Đài sen Hỗn Độn trung tâm chỉ thức tỉnh khi đã khai mở Pháp Khiếu thứ 121 (Cực Cảnh Sinh Tử)!');
    }
  }

  if (!state.inventoryLamps || !state.inventoryLamps.includes(lampId)) {
    throw new Error('Bạn không có Mệnh Đăng này trong túi trữ vật.');
  }

  if (!state.absorbedLamps) state.absorbedLamps = [];

  // Xác định vị trí khảm nạp
  let slotToUse = targetSlot;
  if (slotToUse === null) {
    for (let i = 0; i < selfHoa; i++) {
      if (!state.absorbedLamps[i]) {
        slotToUse = i;
        break;
      }
    }
  }

  if (slotToUse === null || slotToUse >= selfHoa) {
    throw new Error(`Mệnh Hỏa tự thân hiện tại (${selfHoa} Hỏa) chỉ đủ thắp sáng tối đa ${selfHoa} Mệnh Đăng. Hãy đả thông thêm Pháp Khiếu để ngưng tụ thêm Mệnh Hỏa!`);
  }

  // Nếu vị trí này đã có đèn cũ -> Tháo đèn cũ về túi trữ vật
  const oldLampId = state.absorbedLamps[slotToUse];
  if (oldLampId && oldLampId !== lampId) {
    if (!state.inventoryLamps.includes(oldLampId)) {
      state.inventoryLamps.push(oldLampId);
    }
  }

  // Đặt đèn mới vào vị trí slot
  state.inventoryLamps = state.inventoryLamps.filter(id => id !== lampId);
  state.absorbedLamps[slotToUse] = lampId;

  // Tính lại trần maxThienCung (tối đa 13)
  const totalBaseHoa = selfHoa;
  let baseSelfPalaces = 6;
  if (totalBaseHoa === 4) baseSelfPalaces = 7;
  else if (totalBaseHoa >= 5) baseSelfPalaces = 8;
  const activeLamps = (state.absorbedLamps || []).filter(Boolean).length;
  state.maxThienCung = Math.min(13, baseSelfPalaces + activeLamps);

  const lampObj = LIFE_LAMPS.find(l => l.id === lampId);
  state.logs.unshift({
    text: ` Đã khảm nạp Mệnh Đăng [${lampObj?.name || lampId}] vào đài sen vị trí #${slotToUse + 1}!`,
    time: Date.now()
  });

  // Đồng bộ hóa Đạo Anh ở cảnh giới Giả Anh / Nguyên Anh / Linh Tàng
  if (state.daoAnhs && state.daoAnhs.length > 0) {
    let targetDa = null;
    if (oldLampId) {
      targetDa = state.daoAnhs.find(d => d.fromLamp && d.lampId === oldLampId);
    }
    if (!targetDa) {
      targetDa = state.daoAnhs.find(d => d.fromLamp && d.palaceIndex === slotToUse);
    }
    if (!targetDa && oldLampId) {
      targetDa = state.daoAnhs.find(d => d.lampId === oldLampId);
    }

    if (targetDa) {
      const oldTitle = targetDa.name;
      targetDa.lampId = lampId;
      if (lampObj) {
        targetDa.palaceName = getLampPalaceName(lampObj);
        targetDa.name = formatDaoAnhTitle(targetDa.palaceName);
        let shortName = lampObj.shortName || lampObj.name;
        shortName = shortName.replace(/Mệnh Đăng|Thần Đăng|Đăng|Cung/g, '').trim();
        targetDa.element = `${shortName} Thần Thể`;
        targetDa.tier = lampObj.tier || 'than_pham';
      }
      state.logs.unshift({
        text: ` ĐẠO ANH CHUYỂN HÓA BẢN NGUYÊN! [${oldTitle}] đã lột xác thành [${targetDa.name}] tương ứng theo Mệnh Đăng mới [${lampObj?.name || lampId}] (bảo toàn trọn vẹn ${targetDa.currentKiep || 0} Kiếp & Tu Vi)!`,
        time: Date.now()
      });
    } else if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh' || state.realm === 'linh_tang') {
      const palaceName = lampObj ? getLampPalaceName(lampObj) : `Chân Cung #${slotToUse + 1}`;
      const daoAnhTitle = formatDaoAnhTitle(palaceName);
      let shortName = lampObj ? (lampObj.shortName || lampObj.name) : `Đăng ${slotToUse + 1}`;
      shortName = shortName.replace(/Mệnh Đăng|Thần Đăng|Đăng|Cung/g, '').trim();
      const newDa = {
        id: `da_${slotToUse}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        palaceIndex: slotToUse,
        palaceName: palaceName,
        name: daoAnhTitle,
        element: `${shortName} Thần Thể`,
        fromLamp: true,
        lampId: lampId,
        artifactId: null,
        tier: lampObj ? lampObj.tier : 'than_pham',
        currentKiep: 0,
        currentExp: 0,
        maxExp: KIEP_EXP_REQUIREMENTS[0] || 5000,
        currentThienMenh: 0,
        maxThienMenh: KIEP_EXP_REQUIREMENTS[0] || 5000,
      };
      state.daoAnhs.push(newDa);
      state.logs.unshift({
        text: ` KHAI SINH ĐẠO ANH MỚI! Mệnh Đăng [${lampObj?.name || lampId}] đã ngưng tụ thành [${daoAnhTitle}] tọa trấn Thiên Cung!`,
        time: Date.now()
      });
    }
  }

  saveCultivationState(state);
  return state;
}

/**
 * THÁO MỆNH ĐĂNG KHỎI ĐÀI SEN VỀ LẠI TÚI TRỮ VẬT
 */
export function unequipLifeLamp(slotOrLampId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  if (!state.absorbedLamps || state.absorbedLamps.length === 0) {
    throw new Error('Chưa khảm nạp Mệnh Đăng nào để tháo.');
  }

  let slotIndex = -1;
  let lampId = null;

  if (typeof slotOrLampId === 'number') {
    slotIndex = slotOrLampId;
    lampId = state.absorbedLamps[slotIndex];
  } else {
    lampId = slotOrLampId;
    slotIndex = state.absorbedLamps.findIndex(id => id === lampId);
  }

  if (!lampId || slotIndex === -1) {
    throw new Error('Không tìm thấy Mệnh Đăng tại vị trí này để tháo.');
  }

  // Kiểm tra nếu đang ở Nguyên Anh / Giả Anh / Linh Tàng và Đạo Anh tương ứng đã tu luyện:
  if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh' || state.realm === 'linh_tang') {
    const da = (state.daoAnhs || []).find(d => d.fromLamp && (d.lampId === lampId || d.palaceIndex === slotIndex));
    if (da && ((da.currentKiep || 0) > 0 || (da.currentExp || 0) > 0)) {
      throw new Error(`Đạo Anh [${da.name}] đã thai nghén/độ kiếp (Kiếp ${da.currentKiep || 0}). Không thể tháo rỗng Mệnh Đăng! Hãy chọn Mệnh Đăng khác trong túi để Khảm Thay Thế trực tiếp chuyển hóa bản nguyên.`);
    }
    if (da) {
      state.daoAnhs = state.daoAnhs.filter(d => d !== da);
    }
  }

  // Gỡ bỏ khỏi slot đài sen
  state.absorbedLamps[slotIndex] = null;

  // Thu dọn các phần tử null ở cuối mảng nếu có
  while (state.absorbedLamps.length > 0 && !state.absorbedLamps[state.absorbedLamps.length - 1]) {
    state.absorbedLamps.pop();
  }

  // Đưa về Túi Trữ Vật
  if (!state.inventoryLamps) state.inventoryLamps = [];
  if (!state.inventoryLamps.includes(lampId)) {
    state.inventoryLamps.push(lampId);
  }

  // Tính lại trần maxThienCung
  const baseHoa = Math.floor(Math.min(120, state.phapKhieu || 0) / 30);
  const is121Active = Boolean(state.has121st || (state.phapKhieu || 0) >= 121);
  const selfHoa = Math.min(5, baseHoa + (is121Active ? 1 : 0));
  let baseSelfPalaces = 6;
  if (selfHoa === 4) baseSelfPalaces = 7;
  else if (selfHoa >= 5) baseSelfPalaces = 8;
  const activeLamps = (state.absorbedLamps || []).filter(Boolean).length;
  state.maxThienCung = Math.min(13, baseSelfPalaces + activeLamps);

  const lampObj = LIFE_LAMPS.find(l => l.id === lampId);
  state.logs.unshift({
    text: ` Đã tháo Mệnh Đăng [${lampObj?.name || lampId}] khỏi đài sen, cất lại vào Túi Trữ Vật.`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * HÀM HỖ TRỢ ĐỐT TU VI / THIÊN MỆNH GÂY NGÃ CẢNH
 */
function applyExpBurn(state, deficitExp = 10000) {
  const isNguyenAnhStage = state.realm === 'gia_anh' || state.realm === 'nguyen_anh';

  if (isNguyenAnhStage) {
    const deficitTM = 200; 
    const totalTMStored = (state.totalThienMenh || 0) + (state.daoAnhs || []).reduce((sum, da) => sum + (da.currentExp || 0), 0);
    if (totalTMStored < deficitTM) {
      throw new Error(`Không đủ tài nguyên! Cần 200 Lực Thiên Mệnh (Hiện có: ${totalTMStored} TM).`);
    }

    let remainingCostTM = deficitTM;
    if ((state.totalThienMenh || 0) >= remainingCostTM) {
      state.totalThienMenh -= remainingCostTM;
      remainingCostTM = 0;
    } else {
      remainingCostTM -= (state.totalThienMenh || 0);
      state.totalThienMenh = 0;
      if (state.daoAnhs && state.daoAnhs.length > 0) {
        for (const da of state.daoAnhs) {
          if (remainingCostTM <= 0) break;
          if ((da.currentExp || 0) > 0) {
            const deduct = Math.min(da.currentExp, remainingCostTM);
            da.currentExp -= deduct;
            remainingCostTM -= deduct;
          }
        }
      }
    }
    return { deficitExp: 0, deficitTM };
  } else {
    const costExp = deficitExp;
    const totalAvailableExp = (state.totalExp || 0) + (state.storedExp || 0);
    if (totalAvailableExp < costExp) {
      throw new Error(`Không đủ tài nguyên! Cần ${costExp.toLocaleString()} Tu Vi (Hiện có: ${totalAvailableExp.toLocaleString()} EXP).`);
    }

    // 1. Trừ vào UẨN TÍCH (storedExp) trước nếu có
    let remainingCost = costExp;
    if ((state.storedExp || 0) > 0) {
      const deductStored = Math.min(state.storedExp, remainingCost);
      state.storedExp -= deductStored;
      remainingCost -= deductStored;
    }

    // 2. Trừ vào Tổng Tu Vi (totalExp)
    if (remainingCost > 0) {
      state.totalExp = Math.max(0, (state.totalExp || 0) - remainingCost);
    }

    // 3. THỰC HIỆN NGÃ CẢNH / THOÁI HÓA PHÁP KHIẾU / THIÊN CUNG THEO TỪNG CẢNH GIỚI
    if (state.realm === 'truc_co') {
      state.expCurrentRealm = Math.max(0, (state.expCurrentRealm || 0) - remainingCost);
      
      // Khi thiêu đốt tu vi Trúc Cơ: Pháp Khiếu 121 lập tức sụp đổ
      state.has121st = false;
      state.attemptExp121 = 0;

      // Tính lại số Pháp Khiếu còn trụ lại
      const newOpened = getOpenedPhapKhieuFromExp(state.expCurrentRealm);
      state.phapKhieu = newOpened;
      state.selfMenhHoa = Math.floor(newOpened / 30);

      // Nếu toàn bộ Pháp Khiếu bị tiêu biến (expCurrentRealm <= 0 hoặc phapKhieu === 0)
      if (state.expCurrentRealm <= 0 || newOpened === 0) {
        state.realm = 'ngung_khi';
        state.expCurrentRealm = 4500;
        state.phapKhieu = 0;
        state.selfMenhHoa = 0;
        state.has121st = false;
        state.ngungKhiLevel = 10;
        state.ngungKhiTheExp = 4500;
        state.ngungKhiPhapExp = 4500;
        state.readyBreakthroughTrucCo = true;
        state.logs.unshift({
          text: '[NGÃ CẢNH] ĐẠO CƠ SỤP ĐỔ · NGÃ CẢNH XUỐNG NGƯNG KHÍ KỲ! Thiêu đốt cạn kiệt tu vi khiến toàn bộ 120 Pháp Khiếu đóng kín, thoái hóa về Ngưng Khí Viên Mãn!',
          time: Date.now()
        });
      } else {
        state.logs.unshift({
          text: `[CẢNH BÁO] THIÊU ĐỐT TU VI · ĐẠO CƠ THOÁI HÓA (NGÃ CẢNH)! Pháp Khiếu thoái lui về ${newOpened}/120 khiếu, Mệnh Hỏa tự thân giảm xuống ${state.selfMenhHoa} Hỏa!`,
          time: Date.now()
        });
      }
    } else if (state.realm === 'ngung_khi') {
      state.expCurrentRealm = Math.max(0, (state.expCurrentRealm || 0) - remainingCost);
      if (state.ngungKhiActivePath === 'the') {
        state.ngungKhiTheExp = Math.max(0, (state.ngungKhiTheExp || 0) - remainingCost);
      } else {
        state.ngungKhiPhapExp = Math.max(0, (state.ngungKhiPhapExp || 0) - remainingCost);
      }
      for (let lvl = 10; lvl >= 1; lvl--) {
        if ((state.ngungKhiActivePath === 'the' ? state.ngungKhiTheExp : state.ngungKhiPhapExp) >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
          if (state.ngungKhiActivePath === 'the') state.ngungKhiTheLevel = lvl;
          else state.ngungKhiPhapLevel = lvl;
          break;
        }
      }
      state.ngungKhiLevel = Math.max(state.ngungKhiTheLevel || 1, state.ngungKhiPhapLevel || 1);
      if ((state.ngungKhiTheExp || 0) < 4500 && (state.ngungKhiPhapExp || 0) < 4500) {
        state.readyBreakthroughTrucCo = false;
      }
      state.logs.unshift({
        text: `[CẢNH BÁO] THIÊU ĐỐT TU VI · KHÍ HẢI THOÁI TẦNG! Ngưng Khí Kỳ tụt xuống Tầng ${state.ngungKhiLevel}/10!`,
        time: Date.now()
      });
    } else if (state.realm === 'kim_dan') {
      if ((state.currentThienCungExp || 0) >= remainingCost) {
        state.currentThienCungExp -= remainingCost;
      } else {
        let deficit = remainingCost - (state.currentThienCungExp || 0);
        state.currentThienCungExp = 0;
        
        while (deficit > 0 && (state.realizedThienCung || 0) > 0) {
          const palaceCost = getPalaceCost(state.realizedThienCung);
          if (deficit >= palaceCost) {
            deficit -= palaceCost;
            state.realizedThienCung -= 1;
          } else {
            state.realizedThienCung -= 1;
            state.currentThienCungExp = palaceCost - deficit;
            deficit = 0;
          }
        }
        
        // Nếu mất hết Cung Thật và linh lực cạn kiệt -> Ngã cảnh về Trúc Cơ
        if (deficit > 0 && (state.realizedThienCung || 0) === 0) {
          state.realm = 'truc_co';
          state.expCurrentRealm = Math.max(0, (TRUC_CO_KHIEU_THRESHOLDS[120] || 14568) - deficit);
          state.phapKhieu = getOpenedPhapKhieuFromExp(state.expCurrentRealm);
          state.selfMenhHoa = Math.floor(state.phapKhieu / 30);
          state.has121st = false;
          state.logs.unshift({
            text: '[NGÃ CẢNH] KIM ĐAN VỠ NÁT · NGÃ CẢNH XUỐNG TRÚC CƠ KỲ! Thiêu đốt quá mức khiến toàn bộ Thiên Cung sụp đổ, thoái hóa về Trúc Cơ Kỳ!',
            time: Date.now()
          });
        }
      }
    }

    return { deficitExp: costExp, deficitTM: 0 };
  }
}

/**
 * LUYỆN HÓA MỆNH ĐĂNG TRONG TÚI TRỮ VẬT HOÀN TRẢ TU VI / THIÊN MỆNH (+3.000 Tu Vi / +50 TM)
 */
export function refineLampForExp(lampId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  const lamp = LIFE_LAMPS.find(l => l.id === lampId);
  if (!lamp) throw new Error('Mệnh Đăng không tồn tại.');

  if (!(state.inventoryLamps || []).includes(lampId)) {
    throw new Error(`Bạn không có [${lamp.name}] trong Túi Trữ Vật để luyện hóa.`);
  }

  const isNguyenAnhStage = state.realm === 'gia_anh' || state.realm === 'nguyen_anh';
  state.inventoryLamps = state.inventoryLamps.filter(id => id !== lampId);

  if (isNguyenAnhStage) {
    state.totalThienMenh = (state.totalThienMenh || 0) + 50;
    state.logs.unshift({
      text: `Đã luyện hóa Thần Đăng [${lamp.name}] hoàn trả +50 Lực Thiên Mệnh!`,
      time: Date.now(),
    });
    saveCultivationState(state);
    return { state, gainedExp: 0, gainedThienMenh: 50, message: `Đã luyện hóa [${lamp.name}], nhận +50 Lực Thiên Mệnh!` };
  } else {
    state.totalExp = (state.totalExp || 0) + 3000;
    state.expCurrentRealm = (state.expCurrentRealm || 0) + 3000;
    state.logs.unshift({
      text: `Đã luyện hóa Thần Đăng [${lamp.name}] hoàn trả +3,000 Tu Vi!`,
      time: Date.now(),
    });
    saveCultivationState(state);
    return { state, gainedExp: 3000, gainedThienMenh: 0, message: `Đã luyện hóa [${lamp.name}], nhận +3,000 Tu Vi!` };
  }
}

export const sellLampForTienTinh = refineLampForExp;
export const sellLampForPoints = refineLampForExp;
export const sellLamp = refineLampForExp;

/**
 * ĐỔI MỆNH ĐĂNG BẰNG CÁCH ĐỐT TU VI / THIÊN MỆNH (Nghịch Mệnh Hoán Đăng)
 */
export function buyLampWithExp(lampId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  const lamp = LIFE_LAMPS.find(l => l.id === lampId);
  if (!lamp) throw new Error('Mệnh Đăng không tồn tại.');

  const allOwned = [...(state.inventoryLamps || []), ...(state.absorbedLamps || [])];
  if (allOwned.includes(lampId)) throw new Error('Đạo hữu đã sở hữu vật này!');

  applyExpBurn(state, 10000);
  state.inventoryLamps = [...(state.inventoryLamps || []), lamp.id];

  saveCultivationState(state);
  return { state, lamp, message: `Đổi thành công [${lamp.name}]!` };
}

export const buyLampWithTienTinhAndExp = buyLampWithExp;
export const buyLampWithPointsAndExp = buyLampWithExp;
export const burnExpForLamp = buyLampWithExp;

/**
 * Format tên Đạo Anh chuẩn ngắn gọn không dính từ "Cung", "Đăng", "Mệnh Đăng"
 */
export function formatDaoAnhTitle(rawName) {
  if (!rawName) return 'Đạo Anh';
  let core = rawName.replace(/^Đạo Anh\s*\[?|\]?$/g, '').trim();
  core = core.replace(/Mệnh Đăng|Thần Đăng|Đăng|Cung/g, '').trim();
  return `Đạo Anh [${core}]`;
}

/**
 * Chuyển đổi tên Mệnh Đăng thành tên Chân Cung chuẩn Tiên Hiệp
 */
export function getLampPalaceName(lamp) {
  if (!lamp) return 'Chân Cung';
  let name = lamp.name || lamp.shortName || '';
  name = name.replace(/Mệnh Đăng|Thần Đăng|Đăng Cung|Đăng/g, '').trim();
  if (!name.endsWith('Cung')) {
    name = `${name} Cung`;
  }
  return name;
}

/**
 * Trả về phong cách Hoàng Kim Tiên Gia đồng nhất cho Thiên Cung
 */
export function getPalaceElementTheme(item) {
  if (!item) {
    return {
      name: 'Thần Quang',
      color: '#ffcc00',
      glow: 'rgba(255, 204, 0, 0.4)',
      bg: 'rgba(255, 204, 0, 0.08)',
      icon: 'shield', iconKey: 'shield'
    };
  }

  const tierKey = item.tier;
  const tierInfo = LAMP_TIERS[tierKey] || LAMP_TIERS.than_pham;

  const color = item.color || tierInfo?.color || '#ffcc00';
  const glow = tierInfo?.border || `${color}66`;
  const bg = tierInfo?.bg || `${color}15`;
  const icon = item.icon || 'shield';

  return {
    name: tierInfo?.name || 'Thần Quang',
    color,
    glow,
    bg,
    icon
  };
}

/**
 * Chuyển đổi tên Vật Trấn Áp thành tên Thiên Cung chuẩn Tiên Hiệp gọn gàng (VD: Bàn Cổ Khai Thiên Đồ -> Bàn Cổ Khai Thiên Cung)
 */
export function getPalaceNameFromArtifact(artifact, palaceIdx = 0, allAnchors = {}) {
  if (!artifact) return `Thiên Cung Tự Thân ${palaceIdx + 1}`;
  if (artifact.palaceName) return artifact.palaceName;

  let baseName = artifact.name || artifact.shortName || '';
  if (!baseName) return `Thiên Cung Tự Thân ${palaceIdx + 1}`;

  const customMap = {
    'bang_phach': 'Huyền Băng Cung',
    'tinh_thiet': 'Bách Luyện Tinh Cung',
    'thanh_phong': 'Thanh Phong Linh Cung',
    'kho_moc': 'Khô Mộc Hồi Xuân Cung',
    'dia_hoa': 'Địa Hỏa Tinh Cung',
    'quy_nguyen_quyet': 'Quy Nguyên Cung',
    'tinh_ngan': 'Ngân Linh Châu Cung',
    'loi_dinh_quyet': 'Lôi Đình Thối Thể Cung',
    'tuyet_lien': 'Băng Sơn Tuyết Cung',
    'xich_dong': 'Xích Đồng Trận Cung',
    'thanh_tam_kinh': 'Thanh Tâm Định Thần Cung',
    'thanh_ngoc': 'Thanh Ngọc Bội Cung',
    'hac_thiet_kiem_quyet': 'Tật Phong Kiếm Cung',
    'u_lan': 'U Lan Uẩn Khí Cung',
    'tram_thach': 'Trầm Hà Thạch Cung',
    'linh_vu': 'Thanh Điểu Linh Cung',
    
    'thai_hu': 'Thái Hư Kiếm Cung',
    'tu_van': 'Tử Vân Tiên Cung',
    'am_loi': 'U Minh Âm Lôi Cung',
    'huyet_chi': 'Cửu Diệp Huyết Cung',
    'ngu_hanh': 'Ngũ Hành Luân Chuyển Cung',
    'bich_hai': 'Bích Hải Triều Tịch Cung',
    'phi_loi_quyet': 'Bôn Lôi Kiếm Cung',
    'chieu_hon': 'Nhiếp Phách Cung',
    'thiet_cot': 'Kim Cương Bất Hoại Cung',
    'hoa_hoang': 'Hỏa Hoàng Huyết Cung',
    'thien_canh': 'Hư Không Thiên Kính Cung',
    'da_quang_tam_phap': 'Tử Vi Tụ Khí Cung',
    'tram_moc': 'Vạn Niên Trầm Cung',
    'hac_ma_cong': 'U Minh Thôn Hồn Cung',
    'bach_xa': 'Bạch Xà Long Cung',
    'phong_loi_quyet': 'Lăng Vân Bộ Cung',
    
    'tran_ma_dinh': 'Trấn Ma Đỉnh Cung',
    'bat_quai_do': 'Bát Quái Cung',
    'huyen_suong_cong': 'Cửu U Băng Phách Cung',
    'nghich_lan': 'Thanh Long Nghịch Lân Cung',
    'huyen_hoang': 'Huyền Hoàng Địa Cung',
    'phuong_hoang': 'Phượng Hoàng Niết Bàn Cung',
    'tu_la_sat_quyet': 'Tu La Thất Sát Cung',
    'thien_mon': 'Thiên Môn Khóa Cung',
    'tram_long_quyet': 'Trảm Thiên Cung',
    'thai_am': 'Thái Âm Chân Hỏa Cung',
    'nam_hai': 'Nam Hải Giao Long Cung',
    'van_kiem': 'Vạn Kiếm Quy Tông Cung',
    'dai_dia': 'Địa Mạch Thần Cung',
    'quy_coc': 'Quỷ Cốc Âm Dương Cung',
    'bac_dau': 'Bắc Đẩu Thất Tinh Cung',
    'hoang_kim': 'Hoàng Kim Thánh Giáp Cung',

    'thon_thien': 'Thôn Thiên Ma Cung',
    'chu_tuoc_cung': 'Chu Tước Chân Hỏa Cung',
    'luan_hoi_an': 'Lục Đạo Luân Hồi Cung',
    'hon_don_tuc': 'Hỗn Độn Sinh Tức Cung',
    'nghich_cot': 'Chân Long Hóa Hình Cung',
    'cuu_u': 'Minh Vương Trượng Cung',
    'thai_duong_cong': 'Đại Nhật Thần Cung',
    'bat_diet_the': 'Bất Diệt Kim Thân Cung',
    'hu_khong_thap': 'Hư Không Toái Liệt Cung',
    'bach_ho_sat': 'Bạch Hổ Đoạt Mệnh Cung',
    'thien_kiem': 'Tru Tiên Kiếm Trận Cung',
    'huyen_vu_giap': 'Huyền Vũ Bất Hoại Cung',
    'cuc_lac_tam_kinh': 'Vạn Phật Triều Tông Cung',
    'thoi_khong_phi': 'Thời Không Liệt Phùng Cung',
    'van_yeu_quyet': 'Vạn Yêu Thiên Thư Cung',
    'than_ma_an': 'Thần Ma Hỗn Hợp Cung',

    'tru_tien_tieu': 'Tru Tiên Kiếm Cung',
    'khai_thien_do': 'Bàn Cổ Khai Thiên Cung',
    'kim_dan_lo': 'Cửu Chuyển Đan Cung',
    'tien_hon_chau': 'Bất Diệt Tiên Hồn Cung',
    'than_ma_lenh': 'Thần Ma Hiệu Lệnh Cung',
    'bat_tu_duoc': 'Bất Tử Tiên Dược Cung',
    'hai_thien': 'Khai Thiên Búa Cung',
    'cung_khong': 'Cửu Thiên Cung Khuyết Cung',
    'vo_thuong': 'Bồ Đề Tâm Pháp Cung',
    'thai_so': 'Thái Sơ Hỗn Độn Kiếm Cung',
    'am_duong_lo': 'Âm Dương Lưỡng Nghi Cung',
    'nhan_qua_kinh': 'Nhân Quả Luân Hồi Cung',
    'thien_thu': 'Vô Tự Thiên Thư Cung',
    'tien_vuong': 'Đăng Tiên Thần Cung',
    'chuong_thien': 'Chưởng Thiên Cung',
    'hoa_sen': 'Thanh Liên Đạo Cung',

    'tao_hoa_ngoc_diep': 'Tạo Hóa Ngọc Điệp Cung',
    'kim_o_luyen_van_linh': 'Kim Ô Long Liễn Cung',
    'nguyen_thuy_thai_so_ma_kinh': 'Nguyên Thủy Thiên Ma Cung',
    'dao_menh_thien_ma_cong': 'Đạo Mệnh Thiên Ma Cung',
    'ngu_hanh_dai_dong_thien': 'Ngũ Hành Luân Chuyển Cung',
    'mac_sat_tien_phach': 'Mặc Sát Tiên Phách Cung',
    'huyen_hoang_diet_the_bien': 'Huyền Hoàng Diệt Thế Cung',
    'am_duong_hon_don_nguyen_can': 'Âm Dương Hỗn Độn Cung',
    'de_kiem': 'Đế Kiếm Cung',
    'tam_sinh_luan_hoi_an': 'Tam Sinh Luân Hồi Cung',
    'tran_nguc_minh_vuong_the': 'Trấn Ngục Minh Vương Cung',
    'thai_so_than_vuong_the': 'Thái Sơ Thần Vương Cung',
    'tien_thien_thanh_the_dao_thai': 'Thánh Thể Đạo Thai Cung',
    'hon_don_diet_the_loi_tri': 'Diệt Thế Lôi Trì Cung',
    'thao_tu_kiem_quyet': 'Thảo Tự Kiếm Cung',
    'tha_hoa_tu_tai_dai_phap': 'Tha Hóa Tự Tại Cung',
    'tieu_tuc_menh_thuat': 'Tiểu Túc Mệnh Cung',
    'con_bang_tien_phap': 'Côn Bằng Tiên Cung',
    'trung_dong': 'Trùng Đồng Cung',
    'cuu_kiep_loi_nguc_kiem_phap': 'Cửu Kiếp Lôi Ngục Cung',
    'hong_tran_ngung_vong_anh_hao_nguyet': 'Tỉnh Trung Lao Nguyệt Cung',
    'tam_thu_dao': 'Tam Thu Đao Cung',
    'thuong_thuong_hac_huyet': 'Thượng Thương Hắc Huyết Cung',
    'diet_the_loi_viem_dong': 'Diệt Thế Lôi Viêm Cung',
  };

  if (artifact.id && customMap[artifact.id]) {
    baseName = customMap[artifact.id];
  } else {
    if (!baseName.endsWith(' Cung')) {
      const stripSuffixes = [
        ' Ma Điển', ' Thần Điển', ' Bí Điển', ' Đạo Kinh', ' Tâm Kinh', ' Chân Kinh',
        ' Đan Kinh', ' Thần Kinh', ' Bí Quyết', ' Kiếm Quyết', ' Lôi Quyết', ' Thể Quyết',
        ' Kiếm Trận', ' Thần Công', ' Ma Công', ' Lô', ' Đồ', ' Quyết', ' Pháp',
        ' Kinh', ' Điển', ' Thuật', ' Công', ' Trận', ' Kính', ' Đỉnh', ' Bình',
        ' Châu', ' Tháp', ' Ấn', ' Hồ Lô', ' Lồng Đèn', ' Kiếm', ' Búa', ' Chuông',
        ' Trượng', ' Giáp', ' Xích', ' Bội', ' Phách', ' Thiết', ' Thảo'
      ];
      for (const suf of stripSuffixes) {
        if (baseName.endsWith(suf)) {
          baseName = baseName.slice(0, -suf.length);
          break;
        }
      }
      baseName = `${baseName} Cung`;
    }
  }

  // Xử lý chống trùng tên nếu có nhiều cung trấn áp trùng tên vật phẩm
  const existingNames = Object.entries(allAnchors || {})
    .filter(([pIdx, a]) => String(pIdx) !== String(palaceIdx) && a)
    .map(([_, a]) => a.palaceName || a.name);

  if (existingNames.includes(baseName)) {
    const rankWords = ['Đệ Nhất', 'Đệ Nhị', 'Đệ Tam', 'Đệ Tứ', 'Đệ Ngũ', 'Đệ Lục', 'Đệ Thất', 'Đệ Bát'];
    const rankTag = rankWords[palaceIdx] || `Cung ${palaceIdx + 1}`;
    baseName = `${baseName} (${rankTag})`;
  }

  return baseName;
}

/**
 * KHẢM NẠM VẬT TRẤN ÁP VÀO THIÊN CUNG (Đạt 100% Hóa Thực Cung Thật)
 * - Khi Thiên Cung đạt 99.99% (799/800 EXP), tu sĩ cần khảm nạm 1 Vật Trấn Áp từ Túi Trữ Vật.
 * - Vật Trấn Áp sẽ trấn thủ thiên cung vĩnh viễn, đưa Thiên Cung đạt 100% Cung Thật (+1 Cung chiến lực).
 * - Thiên Cung từ Mệnh Đăng luôn luôn đạt 100% không cần khảm nạm.
 */
export function anchorPalaceWithArtifact(palaceIndex, artifactId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  if (state.realm !== 'kim_dan' && state.realm !== 'gia_anh' && state.realm !== 'nguyen_anh') {
    throw new Error('Chỉ cảnh giới Kim Đan mới có thể khảm nạm Vật Trấn Áp vào Thiên Cung.');
  }

  const lampBonusCount = (state.absorbedLamps || []).length;
  const lampPalaceStartIndex = state.maxThienCung - lampBonusCount;
  const isLampPalace = palaceIndex >= lampPalaceStartIndex;

  if (isLampPalace) {
    throw new Error('Thiên Cung này hình thành từ Mệnh Đăng, đã sở hữu Thần Đăng trấn áp vĩnh cửu không cần khảm nạm.');
  }

  if (palaceIndex < state.realizedThienCung) {
    throw new Error('Thiên Cung này đã Hóa Thực thành Cung Thật hoàn tất.');
  }

  if (palaceIndex > state.realizedThienCung) {
    throw new Error('Hãy tích lũy và Hóa Thực tuần tự từ Thiên Cung trước.');
  }

  // Cần đạt ngưỡng nút thắt (targetPalaceExp - 1)
  const targetPalaceExp = getPalaceCost(palaceIndex + 1);
  const bottleneckExp = targetPalaceExp - 1;
  if (state.currentThienCungExp < bottleneckExp) {
    throw new Error(`Thiên Cung này chưa đạt ngưỡng tích lũy 99.99% (${state.currentThienCungExp}/${targetPalaceExp} EXP). Hãy đọc thêm chương để tích lũy linh lực trước khi trấn áp.`);
  }

  // Tìm artifact trong túi trữ vật
  const invArtifacts = state.inventoryArtifacts || [];
  const artIndex = invArtifacts.findIndex(id => id === artifactId);
  if (artIndex === -1) {
    throw new Error('Không tìm thấy Vật Trấn Áp này trong Túi Trữ Vật.');
  }

  const artObj = SUPPRESSING_ARTIFACTS.find(a => a.id === artifactId);
  if (!artObj) throw new Error('Dữ liệu Vật Trấn Áp không hợp lệ.');

  const tierInfo = LAMP_TIERS[artObj.tier] || LAMP_TIERS.ha_pham;
  const palaceName = getPalaceNameFromArtifact(artObj, palaceIndex, state.palaceAnchors || {});

  // Trừ vật phẩm khỏi túi trữ vật
  invArtifacts.splice(artIndex, 1);
  state.inventoryArtifacts = invArtifacts;

  // Khảm nạm vào Thiên Cung
  if (!state.palaceAnchors) state.palaceAnchors = {};
  state.palaceAnchors[palaceIndex] = {
    id: artObj.id,
    name: artObj.name,
    shortName: artObj.shortName || artObj.name,
    palaceName: palaceName,
    tier: artObj.tier,
    type: artObj.type,
    icon: artObj.icon,
    color: artObj.color,
    anchoredAt: Date.now(),
  };

  // Hoàn tất 100% Hóa Thực Cung Thật
  state.realizedThienCung += 1;
  state.currentThienCungExp = 0;

  // Tự động xả uẩn tích còn lại vào Thiên Cung tiếp theo hoặc Thai Nghén Đạo Anh
  const remainingSelfMax = Math.max(1, state.maxThienCung - lampBonusCount);
  if ((state.storedExp || 0) > 0) {
    if (state.realizedThienCung < remainingSelfMax) {
      const nextTargetExp = getPalaceCost(state.realizedThienCung + 1);
      const nextBottleneck = nextTargetExp - 1;
      const flushExp = Math.min(nextBottleneck, state.storedExp);
      state.currentThienCungExp = flushExp;
      state.storedExp -= flushExp;
      state.logs.unshift({
        text: ` UẨN TÍCH PHÁ CẢNH XẢ RA! +${flushExp.toLocaleString()} Tu Vi uẩn tích đã rót vào Thiên Cung #${state.realizedThienCung + 1} (${flushExp}/${nextTargetExp} EXP)!`,
        time: Date.now(),
      });
    } else {
      const flushExp = Math.min(10000 - (state.daoAnhExp || 0), state.storedExp);
      state.daoAnhExp = (state.daoAnhExp || 0) + flushExp;
      state.currentThienCungExp = state.daoAnhExp;
      state.storedExp -= flushExp;
      state.logs.unshift({
        text: ` UẨN TÍCH THAI NGHÉN ĐẠO ANH! +${flushExp.toLocaleString()} Tu Vi uẩn tích đã rót vào Thai Nghén Đạo Anh!`,
        time: Date.now(),
      });
    }
  }

  state.logs.unshift({
    text: ` TRẤN CUNG THÀNH CÔNG! Đã dùng [${artObj.name}] trấn áp thành công, khởi sinh [${palaceName}] (100% Cung Thật, +1 Cung chiến lực)!`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return {
    state,
    artifact: artObj,
    message: `Trấn Cung Thành Công! Đã dùng [${artObj.name}] hoàn tất 100% Hóa Thực [${palaceName}]!`,
  };
}

/**
 * ĐỔI VẬT TRẤN ÁP TẠI THIÊN CUNG (Đồng bộ Đạo Anh tương ứng)
 * - Chỉ cho phép khi realm in ['kim_dan', 'gia_anh', 'nguyen_anh']
 * - Không cho phép ở 'linh_tang'
 * - Cung phải là cung tự thân và đã khảm nạm
 * - newArtifactId phải khác vật hiện tại và có trong inventoryArtifacts
 * - Trả vật cũ về túi, rút 1 vật mới khỏi túi
 * - Đồng bộ Đạo Anh tương ứng (nếu đã có): giữ nguyên id, currentKiep, currentExp, maxExp, thứ tự
 */
export function swapAnchoredArtifact(palaceIndex, newArtifactId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  if (state.realm === 'linh_tang') {
    throw new Error('Đã nhập Linh Tàng, Đạo Anh đã gắn với Bí Tàng, không thể đổi Vật Trấn Áp.');
  }
  if (state.realm !== 'kim_dan' && state.realm !== 'gia_anh' && state.realm !== 'nguyen_anh') {
    throw new Error('Chỉ có thể đổi Vật Trấn Áp ở cảnh giới Kim Đan, Giả Anh hoặc Nguyên Anh.');
  }

  const pIdx = Number(palaceIndex);
  if (isNaN(pIdx) || pIdx < 0) {
    throw new Error('Chỉ số Thiên Cung không hợp lệ.');
  }

  const lampBonusCount = (state.absorbedLamps || []).length;
  const maxThienCung = state.maxThienCung || 13;
  const lampPalaceStartIndex = maxThienCung - lampBonusCount;
  if (pIdx >= lampPalaceStartIndex) {
    throw new Error('Thiên Cung này hình thành từ Mệnh Đăng, không thể đổi Vật Trấn Áp.');
  }

  if (!state.palaceAnchors || state.palaceAnchors[pIdx] === undefined || state.palaceAnchors[pIdx] === null) {
    throw new Error('Thiên Cung này chưa được khảm nạm Vật Trấn Áp.');
  }

  // Chuẩn hóa anchor hiện tại (hỗ trợ cả dạng string và object)
  let rawAnchor = state.palaceAnchors[pIdx];
  let currentAnchor;
  if (typeof rawAnchor === 'string') {
    const foundOld = (SUPPRESSING_ARTIFACTS || []).find(a => a.id === rawAnchor);
    currentAnchor = {
      id: rawAnchor,
      name: foundOld?.name || rawAnchor,
      shortName: foundOld?.shortName || foundOld?.name || rawAnchor,
      palaceName: foundOld ? getPalaceNameFromArtifact(foundOld, pIdx, {}) : ('Thiên Cung #' + (pIdx + 1)),
      tier: foundOld?.tier || 'ha_pham',
      type: foundOld?.type || 'bao_vat',
      icon: foundOld?.icon,
      color: foundOld?.color,
    };
  } else {
    currentAnchor = { ...rawAnchor };
  }

  const oldArtifactId = currentAnchor.id;
  if (!newArtifactId || newArtifactId === oldArtifactId) {
    throw new Error('Vật Trấn Áp mới phải khác với vật đang trấn áp hiện tại.');
  }

  // Kiểm tra vật mới trong túi trữ vật
  const invArtifacts = [...(state.inventoryArtifacts || [])];
  const artIndex = invArtifacts.findIndex(id => id === newArtifactId);
  if (artIndex === -1) {
    throw new Error('Không tìm thấy Vật Trấn Áp mới trong Túi Trữ Vật.');
  }

  const newArtObj = (SUPPRESSING_ARTIFACTS || []).find(a => a.id === newArtifactId);
  if (!newArtObj) {
    throw new Error('Dữ liệu Vật Trấn Áp mới không hợp lệ.');
  }

  // Tính tên cung mới: bỏ anchor cũ của cung đó khỏi danh sách để không tính là trùng với chính nó
  const allAnchorsExceptCurrent = { ...state.palaceAnchors };
  delete allAnchorsExceptCurrent[pIdx];
  const newPalaceName = getPalaceNameFromArtifact(newArtObj, pIdx, allAnchorsExceptCurrent);

  // Thực hiện đổi nguyên tử trên state
  // 1. Rút 1 vật mới khỏi túi
  invArtifacts.splice(artIndex, 1);
  // 2. Trả vật cũ về túi
  if (oldArtifactId) {
    invArtifacts.push(oldArtifactId);
  }
  state.inventoryArtifacts = invArtifacts;

  // 3. Cập nhật palaceAnchors
  const updatedAnchor = {
    id: newArtObj.id,
    name: newArtObj.name,
    shortName: newArtObj.shortName || newArtObj.name,
    palaceName: newPalaceName,
    tier: newArtObj.tier,
    type: newArtObj.type,
    icon: newArtObj.icon,
    color: newArtObj.color,
    anchoredAt: Date.now(),
  };
  state.palaceAnchors[pIdx] = updatedAnchor;

  // 4. Đồng bộ Đạo Anh nếu đã có
  let daoAnhBefore = null;
  let daoAnhAfter = null;

  if (state.daoAnhs && Array.isArray(state.daoAnhs) && state.daoAnhs.length > 0) {
    // Thứ tự ưu tiên tìm Đạo Anh:
    // (a) !fromLamp && artifactId === oldArtifactId
    // (b) palaceIndex === (maxThienCung - 1 - pIdx)
    // (c) fallback palaceIndex === pIdx + lampBonusCount
    let targetDa = state.daoAnhs.find(d => !d.fromLamp && d.artifactId === oldArtifactId);
    if (!targetDa) {
      const expectedIdx = maxThienCung - 1 - pIdx;
      targetDa = state.daoAnhs.find(d => !d.fromLamp && d.palaceIndex === expectedIdx);
    }
    if (!targetDa) {
      const fallbackIdx = pIdx + lampBonusCount;
      targetDa = state.daoAnhs.find(d => !d.fromLamp && d.palaceIndex === fallbackIdx);
    }

    if (targetDa) {
      daoAnhBefore = { ...targetDa };

      let shortName = newArtObj.shortName || newArtObj.name;
      shortName = shortName.replace(/Mệnh Đăng|Thần Đăng|Đăng|Cung/g, '').trim();

      targetDa.artifactId = newArtObj.id;
      targetDa.palaceName = newPalaceName;
      targetDa.name = formatDaoAnhTitle(newPalaceName);
      targetDa.element = `${shortName} Thần Thể`;
      targetDa.tier = newArtObj.tier;

      // Xóa các trường cache khác nếu có
      if (targetDa.artId) targetDa.artId = newArtObj.id;
      if (targetDa.sourceArtifactId) targetDa.sourceArtifactId = newArtObj.id;
      if (targetDa.image) delete targetDa.image;

      // Đồng bộ Linh Tàng nếu có tham chiếu
      if (state.linhTangs && Array.isArray(state.linhTangs)) {
        state.linhTangs.forEach(lt => {
          if (lt.sourceDaoAnhId === targetDa.id || lt.sourceArtifactId === oldArtifactId) {
            lt.sourceDaoAnhName = targetDa.name;
            lt.sourceArtifactId = newArtObj.id;
            lt.artifactId = newArtObj.id;
            lt.artId = newArtObj.id;
          }
        });
      }

      daoAnhAfter = { ...targetDa };
    }
  }

  // 5. Ghi log
  if (!state.logs) state.logs = [];
  if (daoAnhBefore && daoAnhAfter) {
    state.logs.unshift({
      text: ` ĐỔI VẬT TRẤN ÁP! [${currentAnchor.name || oldArtifactId}] → [${newArtObj.name}] tại Thiên Cung #${pIdx + 1}. Đạo Anh [${daoAnhBefore.name}] lột xác thành [${daoAnhAfter.name}] (bảo toàn Kiếp và Tu Vi).`,
      time: Date.now()
    });
  } else {
    state.logs.unshift({
      text: ` ĐỔI VẬT TRẤN ÁP! [${currentAnchor.name || oldArtifactId}] → [${newArtObj.name}] tại Thiên Cung #${pIdx + 1}.`,
      time: Date.now()
    });
  }

  // 6. Lưu trạng thái
  saveCultivationState(state);

  return {
    state,
    oldArtifact: currentAnchor,
    newArtifact: newArtObj,
    daoAnhBefore,
    daoAnhAfter
  };
}

/**
 * LUYỆN HÓA VẬT TRẤN ÁP TRONG TÚI TRỮ VẬT HOÀN TRẢ TU VI / THIÊN MỆNH (+3.000 Tu Vi / +50 TM)
 */
export function refineArtifactForExp(artifactId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  const art = SUPPRESSING_ARTIFACTS.find(a => a.id === artifactId);
  if (!art) throw new Error('Vật Trấn Áp không tồn tại.');

  const inv = state.inventoryArtifacts || [];
  const idx = inv.indexOf(artifactId);
  if (idx === -1) {
    throw new Error(`Bạn không có [${art.name}] trong Túi Trữ Vật để luyện hóa.`);
  }

  inv.splice(idx, 1);
  state.inventoryArtifacts = inv;

  const isNguyenAnhStage = state.realm === 'gia_anh' || state.realm === 'nguyen_anh';
  const gainedExp = 3000;
  const gainedTM = 50;

  if (isNguyenAnhStage) {
    state.totalThienMenh = (state.totalThienMenh || 0) + gainedTM;
    state.logs.unshift({
      text: `Đã luyện hóa Bảo Vật [${art.name}] hoàn trả +${gainedTM} Lực Thiên Mệnh!`,
      time: Date.now(),
    });
    saveCultivationState(state);
    return {
      state,
      gainedThienMenh: gainedTM,
      gainedExp: 0,
      message: `Đã luyện hóa [${art.name}], nhận +${gainedTM} Lực Thiên Mệnh!`,
    };
  } else {
    state.totalExp = (state.totalExp || 0) + gainedExp;
    state.expCurrentRealm = (state.expCurrentRealm || 0) + gainedExp;
    state.logs.unshift({
      text: `Đã luyện hóa Bảo Vật [${art.name}] hoàn trả +${gainedExp.toLocaleString()} Tu Vi!`,
      time: Date.now(),
    });
    saveCultivationState(state);
    return {
      state,
      gainedExp,
      gainedThienMenh: 0,
      message: `Đã luyện hóa [${art.name}], nhận +${gainedExp.toLocaleString()} Tu Vi!`,
    };
  }
}

/**
 * ĐỔI VẬT TRẤN ÁP BẰNG CÁCH ĐỐT TU VI / THIÊN MỆNH (Nghịch Thiên Hoán Bảo)
 */
export function buyArtifactWithExp(artifactId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  const art = SUPPRESSING_ARTIFACTS.find(a => a.id === artifactId);
  if (!art) throw new Error('Vật Trấn Áp không tồn tại.');

  const isAnchored = Object.values(state.palaceAnchors || {}).some(anc => (anc?.id || anc) === artifactId);
  const isInBag = (state.inventoryArtifacts || []).includes(artifactId);
  if (isAnchored || isInBag) throw new Error('Đạo hữu đã sở hữu bảo vật này!');

  applyExpBurn(state, 10000);
  state.inventoryArtifacts = [...(state.inventoryArtifacts || []), art.id];

  saveCultivationState(state);
  return { state, artifact: art, message: `Đổi thành công [${art.name}]!` };
}

export const sellArtifactForTienTinh = refineArtifactForExp;
export const sellArtifactForPoints = refineArtifactForExp;
export const buyArtifactWithTienTinhAndExp = buyArtifactWithExp;
export const buyArtifactWithPointsAndExp = buyArtifactWithExp;
export const buyArtifact = buyArtifactWithExp;
export const sellArtifact = refineArtifactForExp;



/**
 * LUYỆN HÓA NHIỀU MỆNH ĐĂNG VÀ VẬT TRẤN ÁP TRONG TÚI TRỮ VẬT CÙNG LÚC
 */
export function refineMultipleItemsForExp({ lampIds = [], artifactIds = [] }) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  const isNguyenAnhStage = state.realm === 'gia_anh' || state.realm === 'nguyen_anh';
  let totalGainedExp = 0;
  let totalGainedTM = 0;
  const refinedLamps = [];
  const refinedArtifacts = [];

  // 1. Xử lý luyện hóa Mệnh Đăng
  if (lampIds && lampIds.length > 0) {
    let currentLamps = [...(state.inventoryLamps || [])];
    for (const lampId of lampIds) {
      const idx = currentLamps.indexOf(lampId);
      if (idx !== -1) {
        const lamp = LIFE_LAMPS.find(l => l.id === lampId);
        if (lamp) {
          if (isNguyenAnhStage) totalGainedTM += 50;
          else totalGainedExp += 3000;
          currentLamps.splice(idx, 1);
          refinedLamps.push(lamp);
        }
      }
    }
    state.inventoryLamps = currentLamps;
  }

  // 2. Xử lý luyện hóa Vật Trấn Áp
  if (artifactIds && artifactIds.length > 0) {
    let currentArtifacts = [...(state.inventoryArtifacts || [])];
    for (const artifactId of artifactIds) {
      const idx = currentArtifacts.indexOf(artifactId);
      if (idx !== -1) {
        const art = SUPPRESSING_ARTIFACTS.find(a => a.id === artifactId);
        if (art) {
          if (isNguyenAnhStage) totalGainedTM += 50;
          else totalGainedExp += 3000;
          currentArtifacts.splice(idx, 1);
          refinedArtifacts.push(art);
        }
      }
    }
    state.inventoryArtifacts = currentArtifacts;
  }

  const totalCount = refinedLamps.length + refinedArtifacts.length;
  if (totalCount === 0) {
    throw new Error('Không có vật phẩm hợp lệ nào trong Túi Trữ Vật để luyện hóa.');
  }

  if (isNguyenAnhStage) {
    state.totalThienMenh = (state.totalThienMenh || 0) + totalGainedTM;
    state.logs.unshift({
      text: ` Luyện Hóa Hàng Loạt: Đã phân giải ${totalCount} Thần Vật, nhận +${totalGainedTM} Lực Thiên Mệnh!`,
      time: Date.now(),
    });
  } else {
    state.totalExp = (state.totalExp || 0) + totalGainedExp;
    state.logs.unshift({
      text: ` Luyện Hóa Hàng Loạt: Đã phân giải ${totalCount} Thần Vật, nhận +${totalGainedExp.toLocaleString()} Tu Vi!`,
      time: Date.now(),
    });
  }

  saveCultivationState(state);
  return {
    state,
    totalGainedExp,
    totalGainedTM,
    totalGainedTienTinh: 0,
    soldCount: totalCount,
    refinedCount: totalCount,
    refinedLamps,
    refinedArtifacts,
    message: isNguyenAnhStage 
      ? `Đã luyện hóa thành công ${totalCount} Thần Vật, nhận +${totalGainedTM} Thiên Mệnh!`
      : `Đã luyện hóa thành công ${totalCount} Thần Vật, nhận +${totalGainedExp.toLocaleString()} Tu Vi!`,
  };
}

export const sellMultipleItems = refineMultipleItemsForExp;

/**
 * THẺ TRẢI NGHIỆM KIM ĐAN V2 (Tiêu biến ngay lập tức sau khi dùng)
 * - Đặt trạng thái: Trúc Cơ 4 Mệnh Hỏa, 120 Pháp Khiếu, 121 thất bại, 4 Mệnh Đăng random.
 * - Cho random Vật Trấn Áp đủ dùng vào túi.
 * - Thẻ tiêu biến NGAY khi bấm (hasUsedKimDanTrialV2 = true).
 * - Mở cờ isKimDanTrialV2 = true để hiện nút "Thăng Cung" trong Kim Đan.
 */
export function activateKimDanTrialV2() {
  const state = getCultivationState();
  if (state.hasUsedKimDanTrialV2) {
    throw new Error('Thẻ Trải Nghiệm Kim Đan đã tiêu biến vĩnh viễn!');
  }

  // Sao lưu trạng thái hiện tại trước khi kích hoạt thẻ thử nghiệm
  const backup = {
    realm: state.realm,
    expCurrentRealm: state.expCurrentRealm,
    totalExp: state.totalExp,
    phapKhieu: state.phapKhieu,
    selfMenhHoa: state.selfMenhHoa,
    has121st: state.has121st,
    failed121st: state.failed121st,
    attemptExp121: state.attemptExp121,
    tienTinh: state.tienTinh,
    inventoryLamps: state.inventoryLamps ? [...state.inventoryLamps] : [],
    absorbedLamps: state.absorbedLamps ? [...state.absorbedLamps] : [],
    inventoryArtifacts: state.inventoryArtifacts ? [...state.inventoryArtifacts] : [],
    palaceAnchors: state.palaceAnchors ? { ...state.palaceAnchors } : {},
    maxThienCung: state.maxThienCung,
    realizedThienCung: state.realizedThienCung,
    currentThienCungExp: state.currentThienCungExp,
    totalThienMenh: state.totalThienMenh,
    daoAnhs: state.daoAnhs ? [...state.daoAnhs] : [],
    daoAnhProgress: state.daoAnhProgress ? { ...state.daoAnhProgress } : {},
    chaptersReadCount: state.chaptersReadCount || 0,
  };
  state.preTrialBackupV2 = backup;

  // Chọn 4 Mệnh Đăng random không trùng nhau
  const allLampIds = LIFE_LAMPS.map(l => l.id);
  const shuffled = [...allLampIds].sort(() => Math.random() - 0.5);
  const randomLamps = shuffled.slice(0, 4);

  // Chọn random Vật Trấn Áp – cần tối thiểu 7 cái (cho 7 Cung Tự Thân tối đa)
  const allArtIds = SUPPRESSING_ARTIFACTS.map(a => a.id);
  const shuffledArts = [...allArtIds].sort(() => Math.random() - 0.5);
  const randomArts = shuffledArts.slice(0, Math.min(9, shuffledArts.length));

  // Thiết lập trạng thái Trúc Cơ 4 Mệnh Hỏa – pháp khiếu 121 thất bại, 4 Mệnh Đăng đã hấp thụ
  state.realm = 'truc_co';
  state.phapKhieu = 120;
  state.selfMenhHoa = 4;
  state.has121st = false;
  state.failed121st = true;         // 121 đã thất bại
  state.attemptExp121 = 0;
  state.absorbedLamps = randomLamps;  // 4 Mệnh Đăng đã hấp thụ
  state.inventoryLamps = [];          // Không còn mệnh đăng chờ trong túi
  state.expCurrentRealm = 0;
  state.totalExp = 0;
  state.tienTinh = 0;
  state.dangDiem = 0;

  // Vật Trấn Áp random đủ dùng
  state.inventoryArtifacts = randomArts;

  // Điểm Thiên Mệnh khởi đầu là 0 (chỉ nhận khi Đạo Anh độ kiếp)
  state.totalThienMenh = 0;

  // Tiêu biến ngay lập tức + cờ hiện nút Thăng Cung
  state.hasUsedKimDanTrialV2 = true;
  state.isKimDanTrialV2 = true;

  state.logs = [{
    text: ' KÍCH HOẠT THẺ TRẢI NGHIỆM KIM ĐAN! Đã thiết lập Trúc Cơ 4 Mệnh Hỏa, 120 Pháp Khiếu (121 thất bại), 4 Mệnh Đăng ngẫu nhiên. Hãy tự đột phá lên Kim Đan!',
    time: Date.now(),
  }];

  saveCultivationState(state);
  return {
    state,
    message: 'Thẻ Trải Nghiệm Kim Đan đã kích hoạt! Đã thiết lập Trúc Cơ 4 Hỏa + 4 Mệnh Đăng random. Thẻ đã tiêu biến vĩnh viễn. Hãy tự Đột Phá Kim Đan!',
    randomLamps,
    randomArts,
  };
}

/**
 * KẾT THÚC THỬ NGHIỆM KIM ĐAN V2
 * - Tắt cờ isKimDanTrialV2 = false.
 * - Khôi phục trạng thái backup nếu có (hoặc reset về ban đầu nếu không có backup).
 * - Thẻ tiêu biến vĩnh viễn (hasUsedKimDanTrialV2 = true).
 */
export function endKimDanTrialV2() {
  const state = getCultivationState();
  if (!state.isKimDanTrialV2) {
    throw new Error('Hiện tại không ở trong chế độ Thử Nghiệm Kim Đan!');
  }

  if (state.preTrialBackupV2) {
    const backup = state.preTrialBackupV2;
    state.realm = backup.realm || 'phap_khieu';
    state.expCurrentRealm = backup.expCurrentRealm || 0;
    state.totalExp = backup.totalExp || 0;
    state.phapKhieu = backup.phapKhieu || 0;
    state.selfMenhHoa = backup.selfMenhHoa || 0;
    state.has121st = backup.has121st || false;
    state.failed121st = backup.failed121st || false;
    state.attemptExp121 = backup.attemptExp121 || 0;
    state.tienTinh = backup.tienTinh || 0;
    state.inventoryLamps = backup.inventoryLamps || [];
    state.absorbedLamps = backup.absorbedLamps || [];
    state.inventoryArtifacts = backup.inventoryArtifacts || [];
    state.palaceAnchors = backup.palaceAnchors || {};
    state.maxThienCung = backup.maxThienCung || 6;
    state.realizedThienCung = backup.realizedThienCung || 0;
    state.currentThienCungExp = backup.currentThienCungExp || 0;
    state.totalThienMenh = backup.totalThienMenh || 0;
    state.daoAnhs = backup.daoAnhs || [];
    state.daoAnhProgress = backup.daoAnhProgress || {};
    state.chaptersReadCount = backup.chaptersReadCount || 0;
    state.preTrialBackupV2 = null;
  } else {
    state.realm = 'phap_khieu';
    state.expCurrentRealm = 0;
    state.totalExp = 0;
    state.phapKhieu = 0;
    state.selfMenhHoa = 0;
    state.has121st = false;
    state.failed121st = false;
    state.attemptExp121 = 0;
    state.tienTinh = 0;
    state.inventoryLamps = [];
    state.absorbedLamps = [];
    state.inventoryArtifacts = [];
    state.palaceAnchors = {};
    state.maxThienCung = 6;
    state.realizedThienCung = 0;
    state.currentThienCungExp = 0;
    state.totalThienMenh = 0;
    state.daoAnhs = [];
    state.daoAnhProgress = {};
  }

  state.isKimDanTrialV2 = false;
  state.hasUsedKimDanTrialV2 = true;

  state.logs.unshift({
    text: '[KẾT THÚC] ĐÃ KẾT THÚC CHẾ ĐỘ THỬ NGHIỆM KIM ĐAN! Đã khôi phục cảnh giới tu vi ban đầu.',
    time: Date.now(),
  });

  saveCultivationState(state);
  return {
    state,
    message: 'Đã kết thúc chế độ Thử Nghiệm Kim Đan và khôi phục tu vi ban đầu!',
  };
}

/**
 * THĂNG CUNG – Đẩy tiến độ Thiên Cung hiện tại lên 99.99% (bottleneck chờ Vật Trấn Áp)
 * Chỉ hoạt động trong Kim Đan và khi còn Cung Tự Thân chưa hóa thực.
 */
export function thangCungKimDan() {
  const state = getCultivationState();
  if (state.realm !== 'kim_dan') {
    throw new Error('Chỉ dùng được khi đang ở cảnh giới Kim Đan!');
  }

  const lampCount = (state.absorbedLamps || []).length;
  const selfPalacesTotal = (state.maxThienCung || 0) - lampCount;
  const selfRealized = state.realizedThienCung || 0;

  if (selfRealized >= selfPalacesTotal) {
    throw new Error('Toàn bộ Cung Tự Thân đã hóa thực! Không cần Thăng Cung nữa.');
  }

  const nextSelfPalaceNum = selfRealized + 1; // 1-indexed trong self palaces
  const targetExp = getPalaceCost(nextSelfPalaceNum) - 1; // 99.99%

  if ((state.currentThienCungExp || 0) >= targetExp) {
    throw new Error('Cung Tự Thân hiện tại đã đạt 99.99%! Hãy khảm nạm Vật Trấn Áp.');
  }

  state.currentThienCungExp = targetExp;

  state.logs.unshift({
    text: `[THĂNG CUNG] THĂNG CUNG! Đã đẩy Cung Tự Thân ${nextSelfPalaceNum} lên 99.99% linh lực (${targetExp} Tu Vi). Hãy khảm nạm Vật Trấn Áp để hoàn tất 100% Cung Thật!`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return {
    state,
    message: `Thăng Cung thành công! Cung ${nextSelfPalaceNum} đạt 99.99% — cần Khảm Nạm Vật Trấn Áp để hoàn tất!`,
  };
}

/**
 * Chuyển đổi con đường tu luyện Ngưng Khí ('the' | 'phap')
 */
export function setNgungKhiActivePath(path) {
  const state = getCultivationState();
  if (['the', 'phap'].includes(path)) {
    state.ngungKhiActivePath = path;
    saveCultivationState(state);
  }
  return state;
}

/**
 * Đột phá Ngưng Khí lên Trúc Cơ
 */
export function breakthroughToTrucCo() {
  const state = getCultivationState();
  if (state.realm !== 'ngung_khi' || !state.readyBreakthroughTrucCo) {
    throw new Error('Chưa đạt Ngưng Khí Đại Viên Mãn để trúc cơ.');
  }

  const theLvl = state.ngungKhiTheLevel || state.ngungKhiLevel || 1;
  const phapLvl = state.ngungKhiPhapLevel || state.ngungKhiLevel || 1;
  const isSongTu = theLvl >= 10 && phapLvl >= 10;

  state.realm = 'truc_co';
  state.expCurrentRealm = TRUC_CO_KHIEU_THRESHOLDS[1]; // Khởi đầu 50 EXP tương ứng Khiếu 1 đã mở
  state.phapKhieu = 1;
  state.selfMenhHoa = 0;
  state.has121st = false;
  state.failed121st = false;
  state.attemptExp121 = 0;

  if (isSongTu) {
    state.hasSongTuBonus = true;
    state.logs.unshift({
      text: ' THỂ PHÁP SONG TU ĐẠI THÀNH! Đột phá Trúc Cơ với nền tảng Vô Thượng Cực Cảnh! Kích hoạt hiệu ứng "Thể Pháp Song Tuyệt": Giảm 15% Tu Vi tiêu hao khi mở 120 Pháp Khiếu và +20% Tốc độ tu luyện vĩnh viễn!',
      time: Date.now(),
    });
  } else {
    state.logs.unshift({
      text: `Trúc Cơ thành công! Nền móng (${theLvl >= 10 ? 'Luyện Thể Hải Sơn Quyết' : 'Pháp Tu Hóa Hải Kinh'}) vững chắc, tẩy kinh phạt tủy, mở ra Pháp Khiếu đầu tiên.`,
      time: Date.now(),
    });
  }

  saveCultivationState(state);
  return state;
}

/**
 * Xung kích khai mở Pháp Khiếu tiếp theo ở Trúc Cơ Kỳ
 */
export function unlockNextPhapKhieu() {
  const state = getCultivationState();
  if (state.realm !== 'truc_co' || state.phapKhieu >= 120) {
    throw new Error('Chưa thể khai mở pháp khiếu tiếp theo.');
  }
  const next = (state.phapKhieu || 0) + 1;
  const cost = getExpForPhapKhieuIndex(next);
  const neededCumulative = TRUC_CO_KHIEU_THRESHOLDS[next] || 0;
  if (state.expCurrentRealm < neededCumulative) {
    const currentProg = Math.max(0, state.expCurrentRealm - (TRUC_CO_KHIEU_THRESHOLDS[state.phapKhieu] || 0));
    throw new Error(`Linh lực chưa đầy (${currentProg}/${cost} EXP) để xung kích Pháp Khiếu #${next}. Hãy đọc truyện hoặc tĩnh tọa tụ khí thêm!`);
  }
  state.phapKhieu = next;
  const newSelfHoa = Math.floor(next / 30);
  if (newSelfHoa > (state.selfMenhHoa || 0)) {
    state.selfMenhHoa = newSelfHoa;
    state.logs.unshift({
      text: ` THẮP SÁNG ${newSelfHoa} HỎA TỰ THÂN! Pháp khiếu đã khai mở ${next}/120 khiếu (+1 Hỏa chiến lực)!`,
      time: Date.now()
    });
  } else {
    state.logs.unshift({
      text: ` Khai mở thành công Pháp Khiếu #${next}!`,
      time: Date.now()
    });
  }
  saveCultivationState(state);
  return state;
}

/**
 * Xung kích mở Pháp Khiếu thứ 121
 * - Tỉ lệ thành công: 60%
 * - Thất bại: Căn cơ đóng kín vĩnh viễn (không thể mở 121 nữa)
 */
export function attemptUnlock121st() {
  const state = getCultivationState();

  // NẾU ĐÃ TỪNG MỞ KHIẾU 121 TRƯỚC ĐÓ (NGÃ CẢNH TU LẠI): 100% TÁI KHAI MỞ THÀNH CÔNG KHÔNG CẦN XUNG KÍCH
  if (state.hasEverUnlocked121) {
    state.has121st = true;
    state.hasEverUnlocked121 = true;
    state.failed121st = false;
    state.phapKhieu = 121;
    state.selfMenhHoa = 5;
    state.attemptExp121 = EXP_FOR_121_ATTEMPT;
    const msg = ' TÁI KHAI PHÁP KHIẾU 121 THÀNH CÔNG!\n\n"Căn cơ Cực Cảnh Sinh Tử tái sinh, Pháp Khiếu 121 bừng sáng, Hỗn Độn Thanh Liên thức tỉnh (+1 Hỏa Tự Thân)!"';
    state.logs.unshift({ text: msg, time: Date.now() });
    saveCultivationState(state);
    return { state, isSuccess: true, message: msg };
  }

  if (state.failed121st) {
    throw new Error('Bạn đã xung kích thất bại trước đó. Căn cơ pháp khiếu đã đóng kín, vĩnh viễn không thể mở Pháp Khiếu thứ 121 nữa!');
  }

  if (state.realm !== 'truc_co' || state.phapKhieu < 120 || state.has121st) {
    throw new Error('Chưa đủ điều kiện xung kích Pháp Khiếu 121.');
  }

  if (state.attemptExp121 < EXP_FOR_121_ATTEMPT) {
    throw new Error(`Cần tích lũy thêm tu vi (${state.attemptExp121}/${EXP_FOR_121_ATTEMPT}) để xung kích Khiếu 121.`);
  }

  const roll = Math.random();
  const isSuccess = roll < 0.60; // 60% thành công

  if (isSuccess) {
    state.has121st = true;
    state.failed121st = false;
    state.phapKhieu = 121;
    state.selfMenhHoa = 5;
    const successMsg = '[NGHỊCH THIÊN KHAI KHIẾU] · CỰC CẢNH SINH TỬ!\n\n"Tìm đường sống trong cõi chết, đắc đạo giữa lằn ranh sinh tử. Đập nát gông cùm thiên đạo, ngộ ra Pháp Khiếu thứ 121 cấm kỵ vạn cổ!"\n\n✦ Đan Điền hóa sinh 36 Phẩm Hỗn Độn Thanh Liên.\n✦ Ngưng tụ Mệnh Hỏa tự thân thứ 5 (+1 Hỏa Chiến Lực, đạt Ngũ Hỏa Cực Cảnh)!';
    state.logs.unshift({
      text: successMsg,
      time: Date.now(),
    });
    saveCultivationState(state);
    return { state, isSuccess: true, message: successMsg };
  } else {
    state.failed121st = true; // Thất bại: Đóng vĩnh viễn
    const failMsg = '[CỰC CẢNH SINH TỬ] · THẤT BẠI!\n\n"Lằn ranh sinh tử mỏng manh như sợi tóc. Pháp khiếu 121 tan biến trong hư vô, căn cơ đóng kín, vĩnh viễn không thể khai mở Khiếu 121 nữa!"';
    state.logs.unshift({
      text: failMsg,
      time: Date.now(),
    });
    saveCultivationState(state);
    return { state, isSuccess: false, message: failMsg };
  }
}

/**
 * Đột phá từ Trúc Cơ lên Kim Đan
 */
export function breakthroughToKimDan() {
  const state = getCultivationState();
  const selfHoa = state.selfMenhHoa || Math.floor((state.phapKhieu || 0) / 30);
  const totalBaseHoa = selfHoa + (state.has121st ? 1 : 0);

  if (state.realm !== 'truc_co' || totalBaseHoa < 3) {
    throw new Error('Cần tối thiểu 3 Mệnh Hỏa tự thân để kết đan.');
  }

  let baseThienCung = 6;
  if (totalBaseHoa === 4) baseThienCung = 7;
  else if (totalBaseHoa >= 5) baseThienCung = 8;

  const lampBonusCung = (state.absorbedLamps || []).length;
  const totalThienCung = Math.min(13, baseThienCung + lampBonusCung);

  state.realm = 'kim_dan';
  state.expCurrentRealm = 0;
  state.maxThienCung = totalThienCung;
  state.realizedThienCung = 0; // 0 Cung tự thân đã hóa thực ban đầu (toàn bộ Cung Tự Thân ban đầu đều HƯ ẢO 0%, cần nạp linh lực & khảm nạm Trấn Cung Vật)
  state.currentThienCungExp = 0;

  // Xả storedExp vào Cung 1 nếu có
  if ((state.storedExp || 0) > 0) {
    const targetPalaceExp = getPalaceCost(1);
    const bottleneckExp = targetPalaceExp - 1;
    const flushExp = Math.min(bottleneckExp, state.storedExp);
    state.currentThienCungExp = flushExp;
    state.storedExp -= flushExp;
    state.logs.unshift({
      text: ` UẨN TÍCH PHÁ CẢNH XẢ RA! +${flushExp.toLocaleString()} Tu Vi uẩn tích từ Trúc Cơ đã rót vào Thiên Cung Đệ Nhất (${flushExp}/${targetPalaceExp} EXP)!`,
      time: Date.now(),
    });
  }

  state.logs.unshift({
    text: `Đột phá Kim Đan thành công! Sở hữu trần ${totalThienCung} Thiên Cung (${baseThienCung} Cung tự thân hư ảo + ${lampBonusCung} Chân Cung Mệnh Đăng thật). Chiến lực tính bằng Cung Thật!`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return state;
}

export const TRIBULATION_NAMES = {
  1: 'Ngũ Hành Lôi Kiếp (1K ➔ 2K)',
  2: 'Tâm Ma Hỏa Kiếp (2K ➔ 3K)',
  3: 'Vẫn Tinh Âm Kiếp (3K ➔ 4K)',
  4: 'Cửu Thiên Trọng Kiếp (4K ➔ 5K)',
  5: 'Nguyên Anh Đại Viên Mãn (5 Kiếp Luân Hồi)',
};

/**
 * NẠP TU VI THAI NGHÉN ĐẠO ANH (10.000 Tu Vi)
 */
export function injectExpToThaiNghen(palaceIndex, expAmount = 10000) {
  const state = getCultivationState();
  const lampCount = (state.absorbedLamps || []).length;
  const selfRealized = state.realizedThienCung || 0;
  const totalRealized = lampCount + selfRealized;

  if (totalRealized < state.maxThienCung) {
    throw new Error(`Cần Hóa Thực toàn bộ ${state.maxThienCung}/${state.maxThienCung} Thiên Cung thành Cung Thật trước!`);
  }

  if (!state.daoAnhProgress) state.daoAnhProgress = {};
  const currentProgress = state.daoAnhProgress[palaceIndex] || 0;

  if (currentProgress >= EXP_PER_DAO_ANH) {
    return { state, message: 'Đã đạt 10.000/10.000 Tu Vi thai nghén Đạo Anh! Hãy bấm Khai Sinh Đạo Anh.' };
  }

  const needed = EXP_PER_DAO_ANH - currentProgress;
  const availableExp = state.totalExp || 0;

  // Cho phép nạp đủ 10k nếu có cờ isKimDanTrialV2 hoặc từ tu vi tích lũy
  let addExp = needed;
  if (!state.isKimDanTrialV2) {
    if (availableExp <= 0) {
      throw new Error('Chưa có đủ Tu Vi linh lực! Hãy đọc thêm chương sách để tích lũy Tu Vi.');
    }
    addExp = Math.min(needed, Math.min(expAmount, availableExp));
    state.totalExp -= addExp;
  }
  state.daoAnhProgress[palaceIndex] = currentProgress + addExp;

  state.logs.unshift({
    text: ` THAI NGHÉN ĐẠO ANH! Đã tích lũy +${addExp.toLocaleString()} Tu Vi linh lực vào Thiên Cung ${palaceIndex + 1} (${state.daoAnhProgress[palaceIndex].toLocaleString()}/${EXP_PER_DAO_ANH.toLocaleString()} Tu Vi).`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return state;
}


/**
 * Helper: Xác định Phẩm Cấp của Đạo Anh dựa theo Mệnh Đăng hoặc Vật Trấn Áp nguồn gốc
 */
export function getDaoAnhTierKey(da, state) {
  if (!da) return 'than_pham';
  if (da.tier) return da.tier;
  if (da.fromLamp && da.lampId) {
    const lamp = LIFE_LAMPS.find(l => l.id === da.lampId);
    if (lamp?.tier) return lamp.tier;
  }
  if (da.artifactId) {
    const art = SUPPRESSING_ARTIFACTS.find(a => a.id === da.artifactId);
    if (art?.tier) return art.tier;
  }
  if (state?.palaceAnchors) {
    const anchor = state.palaceAnchors[da.palaceIndex] || state.palaceAnchors[da.palaceIndex - (state.absorbedLamps?.length || 0)];
    if (anchor?.tier) return anchor.tier;
  }
  return 'than_pham';
}

/**
 * Helper: Tính toán Lực Thiên Mệnh nhận được khi Đạo Anh vượt kiếp thành công
 */
export function calculateDaoAnhTribulationReward(da, targetKiep, state) {
  const tierKey = getDaoAnhTierKey(da, state);
  const baseTM = TIER_BASE_THIEN_MENH_REWARDS[tierKey] || 5000;
  const kiepMultipliers = [1.0, 1.5, 2.0, 3.0, 5.0];
  const mult = kiepMultipliers[Math.min(4, Math.max(0, (targetKiep || 1) - 1))] || 1.0;
  return Math.round(baseTM * mult);
}

/**
 * Chuyển hóa 1 Thiên Cung đã Hóa Thực thành Đạo Anh
 */
export function manifestDaoAnh(palaceIndex) {
  const state = getCultivationState();
  if (state.realm !== 'kim_dan' && state.realm !== 'gia_anh' && state.realm !== 'nguyen_anh') {
    throw new Error('Cảnh giới chưa đủ để ngưng tụ Đạo Anh.');
  }

  // Điều kiện 1: Toàn bộ Thiên Cung phải được Hóa Thực thành Cung Thật 100%
  const lampCount = (state.absorbedLamps || []).length;
  const selfRealized = state.realizedThienCung || 0;
  const totalRealized = lampCount + selfRealized;

  if (totalRealized < state.maxThienCung) {
    throw new Error(`Chưa đủ điều kiện! Cần Hóa Thực toàn bộ ${state.maxThienCung}/${state.maxThienCung} Thiên Cung thành Cung Thật trước khi bắt đầu Hóa Đạo Anh.`);
  }

  // Điều kiện 2: Kiểm tra tiến độ Thai Nghén Đạo Anh (10.000 Tu Vi)
  const totalThaiNghenExp = state.daoAnhExp || state.currentThienCungExp || 0;
  if (totalThaiNghenExp < EXP_PER_DAO_ANH && !state.isKimDanTrialV2) {
    throw new Error(`Cần tích lũy đủ ${EXP_PER_DAO_ANH.toLocaleString()} Tu Vi linh lực thai nghén (Hiện có: ${totalThaiNghenExp.toLocaleString()}/${EXP_PER_DAO_ANH.toLocaleString()} Tu Vi). Hãy đọc thêm chương để tích lũy!`);
  }

  if (!state.daoAnhs) state.daoAnhs = [];

  const absorbed = state.absorbedLamps || [];
  const maxThienCung = state.maxThienCung || 13;

  const buildDaoAnhObj = (idx) => {
    const isLampPalace = idx < lampCount;
    let lampObj = null;
    let elementAttr = 'Ngũ Hành Thần Thể';
    let daoAnhTitle = '';
    let tier = 'than_pham';
    let lampId = null;
    let artifactId = null;
    let palaceName = '';

    if (isLampPalace) {
      lampId = absorbed[idx];
      lampObj = LIFE_LAMPS.find(l => l.id === lampId);
      tier = lampObj ? lampObj.tier : 'ha_pham';
      palaceName = lampObj ? getLampPalaceName(lampObj) : `Chân Cung #${idx + 1}`;
      daoAnhTitle = formatDaoAnhTitle(palaceName);
      let shortName = lampObj ? (lampObj.shortName || lampObj.name) : `Đăng ${idx + 1}`;
      shortName = shortName.replace(/Mệnh Đăng|Thần Đăng|Đăng|Cung/g, '').trim();
      elementAttr = `${shortName} Thần Thể`;
    } else {
      const selfLocalIdx = (maxThienCung - 1) - idx;
      const anchor = state.palaceAnchors?.[selfLocalIdx] !== undefined 
        ? state.palaceAnchors[selfLocalIdx] 
        : state.palaceAnchors?.[idx - lampCount];
      const artObj = anchor ? ((SUPPRESSING_ARTIFACTS || []).find(a => a.id === anchor.id) || anchor) : null;
      artifactId = anchor?.id || null;
      tier = anchor?.tier || artObj?.tier || 'than_pham';
      
      if (anchor) {
        const aId = anchor.id || artObj?.id;
        const aName = anchor.name || artObj?.name || '';
        const pName = anchor.palaceName || '';
        if (aId === 'luan_hoi_ban' || aName.includes('Luân Hồi') || pName.includes('Luân Hồi')) {
          palaceName = 'Lục Đạo Luân Hồi Cung';
        } else if (aId && typeof getPalaceNameForArtifact === 'function') {
          palaceName = getPalaceNameForArtifact(artObj || anchor) || anchor.palaceName || `${artObj?.shortName || artObj?.name} Cung`;
        } else {
          palaceName = anchor.palaceName || `${artObj?.shortName || artObj?.name || 'Bảo Vật'} Cung`;
        }
      } else {
        palaceName = `Thiên Cung Tự Thân #${selfLocalIdx >= 0 ? selfLocalIdx + 1 : idx + 1}`;
      }
      daoAnhTitle = formatDaoAnhTitle(palaceName);
      elementAttr = anchor ? `${anchor.shortName || anchor.name} Thần Thể` : 'Thiên Địa Thần Thể';
    }

    return {
      id: `da_${idx}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      palaceIndex: idx,
      palaceName: palaceName,
      name: daoAnhTitle,
      element: elementAttr,
      fromLamp: isLampPalace,
      lampId,
      artifactId,
      tier,
      currentKiep: 0, // Khởi tạo ở 0 Kiếp (Giả Anh sơ khai)
      currentExp: 0, // Linh Lực / Tu Vi tích lũy
      maxExp: KIEP_EXP_REQUIREMENTS[0] || 5000,
      currentThienMenh: 0, // Tương thích ngược
      maxThienMenh: KIEP_EXP_REQUIREMENTS[0] || 5000,
    };
  };

  if (palaceIndex !== undefined && palaceIndex !== null) {
    const existing = state.daoAnhs.find(d => d.palaceIndex === palaceIndex);
    if (existing) {
      throw new Error('Thiên Cung này đã chuyển hóa thành Đạo Anh.');
    }
    state.daoAnhs.push(buildDaoAnhObj(palaceIndex));
  } else {
    // Khai sinh ĐỒNG LOẠT toàn bộ Đạo Anh cho tất cả Thiên Cung Thật
    state.daoAnhs = [];
    for (let i = 0; i < totalRealized; i++) {
      state.daoAnhs.push(buildDaoAnhObj(i));
    }
  }

  // Khi mới ngưng tụ Đạo Anh (chưa độ Kiếp nào), luôn là cảnh giới Giả Anh
  const hasPassedKiep1 = state.daoAnhs.some(d => (d.currentKiep || 0) >= 1);
  state.realm = hasPassedKiep1 ? 'nguyen_anh' : 'gia_anh';
  state.isThienMenhUnlocked = true;
  state.daoAnhExp = 0;
  state.currentThienCungExp = 0;
  state.pityReadingCycles = 0;

  // Tự động chuyển đổi toàn bộ Tiên Tinh thành Thiên Mệnh (1 Tiên Tinh = 2 Thiên Mệnh)
  convertToThienMenhIfInAnhRealm(state);

  state.logs.unshift({
    text: ` KHAI SINH ĐẠO ANH THÀNH CÔNG! Đồng loạt ${state.daoAnhs.length} Tôn Đạo Anh Thần Thể giáng thế tương ứng ${totalRealized} Thiên Cung Thật! Chính thức bước vào cảnh giới Giả Anh.`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return state;
}

/**
 * Nạp Linh Lực (Tu Vi / EXP) vào Đạo Anh
 */
export function injectExpToDaoAnh(daoAnhId, amount = 1000) {
  if (typeof daoAnhId === 'number') {
    return injectExpToThaiNghen(daoAnhId, amount);
  }
  const state = getCultivationState();
  const da = (state.daoAnhs || []).find(d => d.id === daoAnhId || d.palaceIndex === daoAnhId);
  if (!da) throw new Error('Không tìm thấy Đạo Anh.');
  if (da.currentKiep >= 5) throw new Error('Đạo Anh đã đạt Kiếp 5 Đại Viên Mãn.');

  if (!da.maxExp) da.maxExp = KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
  const curExp = da.currentExp !== undefined ? da.currentExp : (da.currentThienMenh || 0);
  const needed = da.maxExp - curExp;
  if (needed <= 0) throw new Error('Đạo Anh này đã nạp đầy 100% Linh Lực!');

  const availableExp = state.totalExp || 0;
  if (availableExp <= 0 && !state.isKimDanTrialV2) {
    throw new Error('Chưa có đủ Tu Vi linh lực! Hãy đọc thêm chương sách để tích lũy.');
  }

  const actualInject = state.isKimDanTrialV2 ? Math.min(amount, needed) : Math.min(amount, Math.min(needed, availableExp));
  if (!state.isKimDanTrialV2) {
    state.totalExp -= actualInject;
  }
  da.currentExp = curExp + actualInject;
  da.currentThienMenh = da.currentExp; // Đồng bộ tương thích ngược

  state.logs.unshift({
    text: `Đã nạp +${actualInject.toLocaleString()} Tu Vi linh lực vào ${da.name} (${da.currentExp}/${da.maxExp}).`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return state;
}


export function swapDaoAnhPositions(idOrIndex1, idOrIndex2) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  if (!state.daoAnhs || state.daoAnhs.length < 2) {
    throw new Error('Cần tối thiểu 2 Đạo Anh để hoán đổi vị trí.');
  }

  let idx1 = -1;
  let idx2 = -1;

  if (typeof idOrIndex1 === 'number' && idOrIndex1 >= 0 && idOrIndex1 < state.daoAnhs.length) {
    idx1 = idOrIndex1;
  } else {
    idx1 = state.daoAnhs.findIndex(d => d.id === idOrIndex1 || d.palaceIndex === idOrIndex1);
  }

  if (typeof idOrIndex2 === 'number' && idOrIndex2 >= 0 && idOrIndex2 < state.daoAnhs.length) {
    idx2 = idOrIndex2;
  } else {
    idx2 = state.daoAnhs.findIndex(d => d.id === idOrIndex2 || d.palaceIndex === idOrIndex2);
  }

  if (idx1 === -1 || idx2 === -1) {
    throw new Error('Không tìm thấy Đạo Anh cần hoán đổi vị trí.');
  }

  if (idx1 === idx2) return state;

  const name1 = state.daoAnhs[idx1].name || 'Đạo Anh 1';
  const name2 = state.daoAnhs[idx2].name || 'Đạo Anh 2';

  // Hoán đổi vị trí hiển thị trong mảng state.daoAnhs
  const temp = state.daoAnhs[idx1];
  state.daoAnhs[idx1] = state.daoAnhs[idx2];
  state.daoAnhs[idx2] = temp;

  state.logs.unshift({
    text: `[HOÁN ĐỔI TRẬN VỊ] Đã chuyển đổi vị trí giữa ${name1} và ${name2} trong Đạo Anh Thần Trận.`,
    time: Date.now(),
  });

  saveCultivationState(state);
  return state;
}

// Alias tương thích ngược
export const injectThienMenhToDaoAnh = injectExpToDaoAnh;

/**
 * Khi Đạo Anh đạt 80%, người chơi chọn CHUYỂN sang Đạo Anh khác
 */
export function chooseSwitchDaoAnhAfter80(daoAnhId) {
  const state = getCultivationState();
  if (state.daoAnhs) {
    const da = state.daoAnhs.find(d => d.id === daoAnhId);
    if (da) {
      da.continueTo100 = false;
      da.hasPrompted80 = true;
    }
    const candidates = state.daoAnhs.filter(d => {
      if ((d.currentKiep || 0) >= 5) return false;
      if (d.id === daoAnhId) return false;
      const maxExp = d.maxExp || KIEP_EXP_REQUIREMENTS[d.currentKiep || 0] || 5000;
      return (d.currentExp || 0) < Math.floor(maxExp * 0.8);
    });
    let newTarget = null;
    if (candidates.length > 0) {
      const randIdx = Math.floor(Math.random() * candidates.length);
      newTarget = candidates[randIdx];
    } else {
      const under100 = state.daoAnhs.filter(d => {
        if ((d.currentKiep || 0) >= 5) return false;
        if (d.id === daoAnhId) return false;
        const maxExp = d.maxExp || KIEP_EXP_REQUIREMENTS[d.currentKiep || 0] || 5000;
        return (d.currentExp || 0) < maxExp;
      });
      newTarget = under100.length > 0 ? under100[0] : null;
    }

    if (newTarget) {
      state.currentTargetDaoAnhId = newTarget.id;

      // Nếu còn Uẩn Tích, tiếp tục xả vào Đạo Anh mới chuyển sang này
      if (state.storedExp > 0) {
        const maxExp = newTarget.maxExp || KIEP_EXP_REQUIREMENTS[newTarget.currentKiep || 0] || 5000;
        const curExp = newTarget.currentExp || 0;
        const needed = maxExp - curExp;
        const flush = Math.min(state.storedExp, needed);
        if (flush > 0) {
          newTarget.currentExp = curExp + flush;
          newTarget.currentThienMenh = newTarget.currentExp;
          state.storedExp -= flush;
          state.logs.unshift({
            text: `[UẨN TÍCH XẢ RA] +${flush.toLocaleString()} Tu Vi uẩn tích đã rót vào Đạo Anh [${formatDaoAnhTitle(newTarget.name)}] (${newTarget.currentExp}/${maxExp} EXP)!`,
            time: Date.now()
          });

          const threshold80 = Math.floor(maxExp * 0.8);
          if (newTarget.currentExp >= threshold80 && !newTarget.hasPrompted80) {
            newTarget.hasPrompted80 = true;
            state.prompt80DaoAnh = {
              daoAnhId: newTarget.id,
              daoAnhName: newTarget.name,
              currentKiep: newTarget.currentKiep || 0,
              currentExp: newTarget.currentExp,
              maxExp: maxExp
            };
            saveCultivationState(state);
            return state;
          }
        }
      }
    } else {
      state.currentTargetDaoAnhId = null;
    }
  }
  state.prompt80DaoAnh = null;
  saveCultivationState(state);
  return state;
}

/**
 * Khi Đạo Anh đạt 80%, người chơi chọn TIẾP TỤC NẠP ĐẾN 100%
 */
export function chooseContinueDaoAnhTo100(daoAnhId) {
  const state = getCultivationState();
  if (state.daoAnhs) {
    const da = state.daoAnhs.find(d => d.id === daoAnhId);
    if (da) {
      da.continueTo100 = true;
      da.hasPrompted80 = true;
      state.currentTargetDaoAnhId = daoAnhId;

      // Nếu người chơi chọn tiếp tục nạp đến 100% và kho còn Uẩn Tích, xả tiếp vào Đạo Anh này
      if (state.storedExp > 0) {
        const maxExp = da.maxExp || KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
        const curExp = da.currentExp || 0;
        const needed = maxExp - curExp;
        const flush = Math.min(state.storedExp, needed);
        if (flush > 0) {
          da.currentExp = curExp + flush;
          da.currentThienMenh = da.currentExp;
          state.storedExp -= flush;
          state.logs.unshift({
            text: `[UẨN TÍCH XẢ RA] +${flush.toLocaleString()} Tu Vi uẩn tích đã rót vào Đạo Anh [${formatDaoAnhTitle(da.name)}] (${da.currentExp}/${maxExp} EXP)!`,
            time: Date.now()
          });

          if (da.currentExp >= maxExp) {
            state.currentTargetDaoAnhId = null;
            const activeDaoAnhs = state.daoAnhs.filter(d => (d.currentKiep || 0) < 5);
            const allNowFull = activeDaoAnhs.every(d => {
              const mExp = d.maxExp || KIEP_EXP_REQUIREMENTS[d.currentKiep || 0] || 5000;
              return (d.currentExp || 0) >= mExp;
            });
            if (allNowFull && !state.promptAllDaoAnhFullDismissed) {
              state.promptAllDaoAnhFull = true;
            }
          }
        }
      }
    }
  }
  state.prompt80DaoAnh = null;
  saveCultivationState(state);
  return state;
}

/**
 * Hủy thông báo Toàn bộ Đạo Anh đã viên mãn 100%
 * (Để người chơi tiếp tục đọc sách / tụ linh trận, Tu Vi sẽ tích lũy vào Uẩn Tích)
 */
export function dismissPromptAllDaoAnhFull() {
  const state = getCultivationState();
  state.promptAllDaoAnhFull = false;
  state.promptAllDaoAnhFullDismissed = true;
  saveCultivationState(state);
  return state;
}

/**
 * Độ Kiếp cho 1 Đạo Anh
 */
export function attemptTribulationSingle(daoAnhId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  const da = (state.daoAnhs || []).find(d => 
    d.id === daoAnhId || 
    d.palaceIndex === daoAnhId || 
    (typeof daoAnhId === 'string' && d.id && (d.id.includes(daoAnhId) || daoAnhId.includes(d.id)))
  );
  if (!da) throw new Error('Không tìm thấy Đạo Anh.');
  if (da.currentKiep >= 5) throw new Error('Đạo Anh này đã đạt Kiếp 5 Đại Viên Mãn.');

  if (!da.maxExp) da.maxExp = KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
  const curExp = da.currentExp !== undefined ? da.currentExp : (da.currentThienMenh || 0);

  const targetKiep = (da.currentKiep || 0) + 1;
  const tribulationName = TRIBULATION_NAMES[targetKiep] || `Thiên Kiếp ${targetKiep}`;

  const percent = Math.floor((curExp / da.maxExp) * 100);
  if (percent < 80) {
    throw new Error(`Đạo Anh mới đạt ${percent}% Linh Lực. Cần tối thiểu 80% Linh Lực để nghênh tiếp ${tribulationName}.`);
  }

  // Tỉ lệ thành công: 80% Linh Lực = 80% thành công, 100% Linh Lực = 100% thành công
  const successChance = Math.min(100, 80 + (percent - 80));
  const roll = Math.random() * 100;
  const isSuccess = roll <= successChance;

  let message = '';
  let earnedTM = 0;
  if (isSuccess) {
    da.currentKiep += 1;
    da.currentExp = 0;
    da.hasPrompted80 = false;
    da.continueTo100 = false;
    da.currentThienMenh = 0;
    da.maxExp = KIEP_EXP_REQUIREMENTS[Math.min(4, da.currentKiep)];
    da.maxThienMenh = da.maxExp;

    // Xả Uẩn Tích (nếu có tích lũy khi kẹt bình cảnh 100%) vào Đạo Anh vừa thăng kiếp
    if (state.storedExp > 0) {
      const flush = Math.min(state.storedExp, da.maxExp);
      da.currentExp = flush;
      da.currentThienMenh = flush;
      state.storedExp -= flush;
      state.currentTargetDaoAnhId = da.id;

      state.logs.unshift({
        text: `[UẨN TÍCH XẢ RA] +${flush.toLocaleString()} Tu Vi uẩn tích đã rót vào Đạo Anh [${formatDaoAnhTitle(da.name)}] (${da.currentExp}/${da.maxExp} EXP)!`,
        time: Date.now()
      });

      const threshold80 = Math.floor(da.maxExp * 0.8);
      if (flush >= threshold80) {
        da.hasPrompted80 = true;
        state.prompt80DaoAnh = {
          daoAnhId: da.id,
          daoAnhName: da.name,
          currentKiep: da.currentKiep || 0,
          currentExp: flush,
          maxExp: da.maxExp
        };
      } else {
        da.hasPrompted80 = false;
        da.continueTo100 = false;
        state.prompt80DaoAnh = null;
      }
    }

    // Tính phần thưởng Thiên Mệnh nhận được theo Phẩm Cấp
    earnedTM = calculateDaoAnhTribulationReward(da, da.currentKiep, state);
    state.totalThienMenh = (state.totalThienMenh || 0) + earnedTM;

    const tierInfo = LAMP_TIERS[getDaoAnhTierKey(da, state)] || LAMP_TIERS.than_pham;
    message = `[ĐỘ KIẾP THÀNH CÔNG] ${formatDaoAnhTitle(da.name)} [${tierInfo.name}] đã vượt qua [${tribulationName}], thăng hoa lên Kiếp thứ ${da.currentKiep} (+1 Anh chiến lực) và thu hoạch +${earnedTM.toLocaleString()} Thiên Mệnh!`;
    state.logs.unshift({ text: message, time: Date.now() });

    if (state.daoAnhs.some(d => d.currentKiep >= 1)) {
      state.realm = 'nguyen_anh';
    }
  } else {
    da.hasPrompted80 = false;
    da.continueTo100 = false;
    if (da.fromLamp) {
      da.currentExp = Math.round(da.maxExp * 0.5);
      da.currentThienMenh = da.currentExp;
      message = `[ĐỘ KIẾP THẤT BẠI] Nhờ có Chân Hỏa Mệnh Đăng bảo vệ, ${da.name} không bị thương hại nặng, chỉ lui về 50% Linh Lực!`;
    } else {
      da.currentExp = 0;
      da.currentThienMenh = 0;
      message = `[ĐỘ KIẾP THẤT BẠI] Thiên lôi đánh tan linh lực, ${da.name} bị tiêu hao toàn bộ Linh Lực tích lũy!`;
    }
    state.logs.unshift({ text: message, time: Date.now() });
  }

  state.promptAllDaoAnhFull = false;
  state.promptAllDaoAnhFullDismissed = false;

  saveCultivationState(state);
  return { state, isSuccess, successChance, tribulationName, daoAnhName: da.name, element: da.element, earnedTM, message };
}

/**
 * Vạn Kiếp Tề Phi / Vạn Kiếp Tề Thăng: Toàn bộ Đạo Anh cùng vượt kiếp
 */
export function attemptTribulationAll() {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  if (!state.daoAnhs || state.daoAnhs.length === 0) {
    throw new Error('Chưa có Đạo Anh nào.');
  }

  const activeDaoAnhs = state.daoAnhs.filter(da => (da.currentKiep || 0) < 5);
  if (activeDaoAnhs.length === 0) {
    throw new Error('Toàn bộ Đạo Anh đã đạt Kiếp 5 Đại Viên Mãn!');
  }

  // 1. KIỂM TRA ĐIỀU KIỆN CÙNG CẤP BẬC (CÙNG SỐ KIẾP)
  const firstKiep = activeDaoAnhs[0].currentKiep || 0;
  const isSameKiep = activeDaoAnhs.every(da => (da.currentKiep || 0) === firstKiep);
  if (!isSameKiep) {
    throw new Error('Vạn Kiếp Tề Thăng yêu cầu TOÀN BỘ Đạo Anh phải CÙNG CẤP BẬC KIẾP (Ví dụ: Tất cả cùng ở 0 Kiếp, hoặc tất cả cùng ở 1 Kiếp). Hãy độ kiếp lẻ cho các Đạo Anh cấp thấp để đồng bộ số kiếp trước!');
  }

  // 2. KIỂM TRA TẤT CẢ ĐẠO ANH ĐÃ ĐẠT ĐỦ LINH LỰC TỐI THIỂU 80% CHƯA
  const notReady = activeDaoAnhs.filter(da => {
    if (!da.maxExp) da.maxExp = KIEP_EXP_REQUIREMENTS[da.currentKiep || 0] || 5000;
    const curExp = da.currentExp !== undefined ? da.currentExp : (da.currentThienMenh || 0);
    const percent = Math.floor((curExp / da.maxExp) * 100);
    return percent < 80;
  });

  if (notReady.length > 0) {
    const notReadyNames = notReady.map(d => formatDaoAnhTitle(d.name)).slice(0, 3).join(', ');
    throw new Error(`Chưa thể Vạn Kiếp Tề Thăng! Còn ${notReady.length} Đạo Anh chưa đạt tối thiểu 80% Linh Lực (${notReadyNames}...). Hãy nạp thêm Linh Lực!`);
  }

  // 3. TÍNH TỈ LỆ THÀNH CÔNG TỪNG ĐẠO ANH (80% Linh Lực = 80% tỉ lệ thành công)
  const rollResults = activeDaoAnhs.map(da => {
    const curExp = da.currentExp !== undefined ? da.currentExp : (da.currentThienMenh || 0);
    const percent = Math.floor((curExp / da.maxExp) * 100);
    const successChance = Math.min(100, 80 + (percent - 80));
    const passed = Math.random() * 100 <= successChance;
    return { da, percent, successChance, passed };
  });

  const allPassed = rollResults.every(r => r.passed);

  let resultMsg = '';
  let totalEarnedTM = 0;
  if (allPassed) {
    let baseTotalTM = 0;
    activeDaoAnhs.forEach(da => {
      da.currentKiep = (da.currentKiep || 0) + 1;
      da.currentExp = 0;
      da.currentThienMenh = 0;
      da.maxExp = KIEP_EXP_REQUIREMENTS[Math.min(4, da.currentKiep)];
      da.maxThienMenh = da.maxExp;
      baseTotalTM += calculateDaoAnhTribulationReward(da, da.currentKiep, state);
    });

    if (state.daoAnhs.some(d => (d.currentKiep || 0) >= 1)) {
      state.realm = 'nguyen_anh';
    }

    // ÁP DỤNG +50% BONUS CỘNG HƯỞNG ĐẠI TRẬN
    const bonusTM = Math.round(baseTotalTM * 0.5);
    totalEarnedTM = baseTotalTM + bonusTM;
    state.totalThienMenh = (state.totalThienMenh || 0) + totalEarnedTM;

    // Xả Uẩn Tích (nếu có tích lũy khi kẹt bình cảnh 100%) vào Đạo Anh ở Kiếp mới
    if (state.storedExp > 0 && activeDaoAnhs.length > 0) {
      const targetDa = activeDaoAnhs[0];
      const maxExp = targetDa.maxExp || KIEP_EXP_REQUIREMENTS[targetDa.currentKiep || 0] || 10000;
      const flush = Math.min(state.storedExp, maxExp);
      targetDa.currentExp = flush;
      targetDa.currentThienMenh = flush;
      state.storedExp -= flush;
      state.currentTargetDaoAnhId = targetDa.id;

      state.logs.unshift({
        text: `[UẨN TÍCH XẢ RA] +${flush.toLocaleString()} Tu Vi uẩn tích đã rót vào Đạo Anh [${formatDaoAnhTitle(targetDa.name)}] (${targetDa.currentExp}/${maxExp} EXP)!`,
        time: Date.now()
      });

      const threshold80 = Math.floor(maxExp * 0.8);
      if (flush >= threshold80) {
        targetDa.hasPrompted80 = true;
        state.prompt80DaoAnh = {
          daoAnhId: targetDa.id,
          daoAnhName: targetDa.name,
          currentKiep: targetDa.currentKiep || 0,
          currentExp: flush,
          maxExp: maxExp
        };
      } else {
        targetDa.hasPrompted80 = false;
        targetDa.continueTo100 = false;
        state.prompt80DaoAnh = null;
      }
    }

    resultMsg = `[VẠN KIẾP TỀ THĂNG THÀNH CÔNG] Đồng loạt ${activeDaoAnhs.length} Đạo Anh thăng hoa lên Kiếp thứ ${firstKiep + 1}! Kích hoạt cộng hưởng nhận +${totalEarnedTM.toLocaleString()} Thiên Mệnh (Gồm +${bonusTM.toLocaleString()} TM Bonus +50%)!`;
    state.logs.unshift({ text: resultMsg, time: Date.now() });
  } else {
    // Thất bại
    activeDaoAnhs.forEach(da => {
      if (da.fromLamp) {
        da.currentExp = Math.round(da.maxExp * 0.5);
        da.currentThienMenh = da.currentExp;
      } else {
        da.currentExp = 0;
        da.currentThienMenh = 0;
      }
    });

    const failedNames = rollResults.filter(r => !r.passed).map(r => formatDaoAnhTitle(r.da.name)).join(', ');
    resultMsg = `[VẠN KIẾP TỀ THĂNG THẤT BẠI] Do [${failedNames}] bị thiên lôi đánh lui, toàn bộ ${activeDaoAnhs.length} Đạo Anh đều không thể lên kiếp!`;
    state.logs.unshift({ text: resultMsg, time: Date.now() });
  }

  activeDaoAnhs.forEach(da => {
    da.hasPrompted80 = false;
    da.continueTo100 = false;
  });
  state.promptAllDaoAnhFull = false;
  state.promptAllDaoAnhFullDismissed = false;

  saveCultivationState(state);
  return {
    state,
    isSuccess: allPassed,
    totalCount: activeDaoAnhs.length,
    totalEarnedTM,
    message: resultMsg,
  };
}

// ========================================================
// HỆ THỐNG CẢNH GIỚI LINH TÀNG KỲ (BÍ TÀNG & THẦN TÀNG)
// ========================================================

/**
 * Lựa chọn 5 Đạo Anh nổi bật nhất làm nguyên liệu chính đúc nên 5 Tòa Bí Tàng
 */
export function getProminentDaoAnhs(daoAnhs, count = 5) {
  if (!daoAnhs || daoAnhs.length === 0) return [];

  const PRIORITY_ID_MAP = {
    thien_dao_chi_ton: 100000,
    khoi_nguyen_thoi_khong: 95000,
    hoang_tuyen_bi_ngan: 90000,
    de_kiem: 88000,
    am_duong_hon_don_nguyen_can: 85000,
    hong_mong_bat_diet: 80000,
    toi_cao_thien_menh: 75000,
    tao_hoa_ngoc_diep: 70000,
    hon_don_diet_the_loi_tri: 65000,
    thao_tu_kiem_quyet: 60000,
    thai_co_than_long: 55000,
    thai_so_than_vuong_the: 50000,
    van_gioi_quy_nhat: 45000,
    tam_sinh_luan_hoi_an: 40000,
    ngu_hanh_dai_dong_thien: 35000,
    kim_o_luyen_van_linh: 30000,
    con_bang_tien_phap: 25000,
  };

  const TIER_SCORES = {
    than_pham: 10000,
    cuc_pham: 5000,
    thuong_pham: 2000,
    trung_pham: 1000,
    ha_pham: 500,
  };

  const scored = daoAnhs.map((da, idx) => {
    let score = 0;
    if (da.lampId && PRIORITY_ID_MAP[da.lampId]) score += PRIORITY_ID_MAP[da.lampId];
    if (da.artifactId && PRIORITY_ID_MAP[da.artifactId]) score += PRIORITY_ID_MAP[da.artifactId];

    const nameLower = (da.name || '').toLowerCase();
    if (nameLower.includes('thiên đạo')) score += 50000;
    if (nameLower.includes('thời không')) score += 45000;
    if (nameLower.includes('luân hồi')) score += 40000;
    if (nameLower.includes('hỗn độn')) score += 35000;
    if (nameLower.includes('hồng mông')) score += 30000;
    if (nameLower.includes('sinh mệnh')) score += 25000;
    if (nameLower.includes('ngũ hành')) score += 20000;
    if (nameLower.includes('quang âm')) score += 20000;
    if (nameLower.includes('kiếm')) score += 18000;
    if (nameLower.includes('lôi')) score += 16000;

    score += (TIER_SCORES[da.tier] || 1000);
    score += (da.currentKiep || 0) * 1000;
    if (da.fromLamp) score += 2000;
    score -= (da.palaceIndex !== undefined ? da.palaceIndex : idx);

    return { da, score, originalIdx: idx };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, count).map(s => s.da);
}

/**
 * Trích xuất tên ngắn gọn, uy nghi của Bí Tàng từ Đạo Anh tương ứng
 */
export function getLinhTangNameFromDaoAnh(da, index) {
  const fallbackNames = ['Thời Không', 'Sinh Mệnh', 'Luân Hồi', 'Ngũ Hành', 'Quang Âm'];
  if (!da) {
    return fallbackNames[index] || `Bản Nguyên ${index + 1}`;
  }

  const raw = (da.name || da.palaceName || '').replace(/Đạo Anh/gi, '')
                                             .replace(/Thiên Cung/gi, '')
                                             .replace(/Chân Cung/gi, '')
                                             .replace(/Cung/gi, '')
                                             .replace(/Thần Thể/gi, '')
                                             .replace(/[\[\]]/g, '')
                                             .trim();

  // Ưu tiên khớp tên riêng biệt trước để tránh trùng lặp
  if (raw.includes('Lục Đạo')) return 'Lục Đạo';
  if (raw.includes('Tam Sinh')) return 'Tam Sinh';
  if (raw.includes('Cửu Chuyển')) return 'Cửu Chuyển';
  if (raw.includes('Thiên Đạo')) return 'Thiên Đạo';
  if (raw.includes('Thời Không')) return 'Thời Không';
  if (raw.includes('Luân Hồi')) return 'Luân Hồi';
  if (raw.includes('Hỗn Độn')) return 'Hỗn Độn';
  if (raw.includes('Hồng Mông')) return 'Hồng Mông';
  if (raw.includes('Thiên Mệnh')) return 'Thiên Mệnh';
  if (raw.includes('Tạo Hóa')) return 'Tạo Hóa';
  if (raw.includes('Thần Vương')) return 'Thần Vương';
  if (raw.includes('Thánh Thể')) return 'Thánh Thể';
  if (raw.includes('Minh Vương')) return 'Minh Vương';
  if (raw.includes('Trùng Đồng')) return 'Trùng Đồng';
  if (raw.includes('Tha Hóa')) return 'Tha Hóa';
  if (raw.includes('Tam Thu')) return 'Tam Thu';
  if (raw.includes('Tỉnh Trung') || raw.includes('Hồng Trần') || raw.includes('Hảo Nguyệt')) return 'Tỉnh Trung';
  if (raw.includes('Lôi Trì') || raw.includes('Diệt Thế Lôi')) return 'Lôi Trì';
  if (raw.includes('Kiếm') || raw.includes('Thảo Tự')) return 'Kiếm Thai';
  if (raw.includes('Ngũ Hành')) return 'Ngũ Hành';
  if (raw.includes('Quang Âm')) return 'Quang Âm';
  if (raw.includes('Long')) return 'Thần Long';
  if (raw.includes('Kim Ô')) return 'Kim Ô';
  if (raw.includes('Côn Bằng')) return 'Côn Bằng';
  if (raw.includes('Hắc Huyết')) return 'Hắc Huyết';
  if (raw.includes('Túc Mệnh') || raw.includes('Tiêu Túc')) return 'Túc Mệnh';

  return raw || fallbackNames[index] || `Đệ ${['Nhất', 'Nhị', 'Tam', 'Tứ', 'Ngũ'][index]}`;
}

function hasThirteenCompletedDaoAnhs(state) {
  const daoAnhs = state?.daoAnhs || [];
  return daoAnhs.length === 13
    && daoAnhs.every(daoAnh => daoAnh?.id && daoAnh.currentKiep >= 5)
    && new Set(daoAnhs.map(daoAnh => daoAnh.id)).size === 13;
}

export function isLinhTangBreakthroughTraining(state) {
  return state?.realm === 'nguyen_anh' && hasThirteenCompletedDaoAnhs(state);
}

export function canDescendFromLinhTang(state) {
  return state?.realm === 'linh_tang' && hasThirteenCompletedDaoAnhs(state);
}

export function descendFromLinhTang() {
  const state = getCultivationState();
  if (!canDescendFromLinhTang(state)) {
    throw new Error('Ngã Cảnh yêu cầu đủ 13 Đạo Anh Ngũ Kiếp Đại Viên Mãn.');
  }

  state.realm = 'nguyen_anh';
  resetLinhTangProgress(state);
  delete state.quyHuEntry;
  delete state.quyHuOwner;
  delete state.quyHuLastTick;
  delete state.quyHuReadingCycle;
  delete state.quyHuLegacyTicks;
  state.linhTangRebirthId = nanoid(24);
  state.logs.unshift({
    text: '[NGÃ CẢNH] Trở về Nguyên Anh Ngũ Kiếp Đại Viên Mãn. Thành quả Linh Tàng đã được đặt lại.',
    time: Date.now(),
  });
  if (!saveCultivationState(state)) throw new Error('Không thể lưu Ngã Cảnh. Vui lòng thử lại.');
  return state;
}

/**
 * Đột phá từ Nguyên Anh Đại Viên Mãn lên Linh Tàng Kỳ:
 * Tuyển chọn 5 Đạo Anh nổi bật nhất làm nguyên liệu chính đúc nên 5 Bí Tàng
 */
export function breakthroughToLinhTang(selectedDaoAnhIds) {
  const state = getCultivationState();
  if (!isLinhTangBreakthroughTraining(state)) {
    throw new Error('Cần ở Nguyên Anh và có đủ 13 Đạo Anh Ngũ Kiếp Đại Viên Mãn.');
  }
  if (getLinhTangBreakthroughExp(state) < EXP_FOR_LINH_TANG_BREAKTHROUGH) {
    throw new Error('Chưa tích lũy đủ 100.000 EXP để đột phá Linh Tàng.');
  }

  const chosenDaoAnhs = Array.isArray(selectedDaoAnhIds)
    ? selectedDaoAnhIds.map(selection => {
        const id = selection && typeof selection === 'object' ? selection.id : selection;
        return state.daoAnhs.find(daoAnh => daoAnh.id === id);
      })
    : [];
  if (chosenDaoAnhs.length !== 5 || !Array.from(chosenDaoAnhs).every(Boolean) || new Set(chosenDaoAnhs).size !== 5) {
    throw new Error('Cần chọn 5 Đạo Anh khác nhau trong hồ sơ để đúc Bí Tàng.');
  }

  const newLinhTangs = [];
  let hasEasterEggThienDao = false;
  const firstProminentDa = chosenDaoAnhs[0];

  for (let i = 0; i < 5; i++) {
    const da = chosenDaoAnhs[i];
    const originName = getLinhTangNameFromDaoAnh(da, i);
    const isSlot1 = (i === 0);
    const isThienDaoSlot = isSlot1 && (da?.lampId === 'thien_dao_chi_ton' || da?.name?.includes('Thiên Đạo'));
    if (isThienDaoSlot) {
      hasEasterEggThienDao = true;
    }

    const costs = getLinhTangCosts(i + 1);
    newLinhTangs.push({
      ...costs,
      id: i + 1,
      name: `${originName} Bí Tàng`,
      originName: originName,
      sourceDaoAnhId: da?.id || null,
      sourceDaoAnhName: da?.name || `${originName} Đạo Anh`,
      sourceLampId: da?.lampId || null,
      sourceArtifactId: da?.artifactId || null,
      lampId: da?.lampId || null,
      artifactId: da?.artifactId || null,
      artId: da?.lampId || da?.artifactId || null,
      type: 'bi_tang',
      exp: isThienDaoSlot ? costs.maxExp : 0,
      hasThienDao: isThienDaoSlot,
      thienDaoName: isThienDaoSlot ? 'Chí Tôn Thiên Đạo' : `${originName} Thiên Đạo`,
      isGateOpen: isThienDaoSlot,
      thanHuyetNhuc: 0,
      diTienLuuExp: 0,
      isNurturingDiTienLuu: false,
      isThanLinhThai: false,
      assignedLampId: null,
      isInitialized: true,
    });
  }

  state.realm = 'linh_tang';
  resetLinhTangProgress(state);
  state.linhTangs = newLinhTangs;
  state.targetLinhTangIndex = hasEasterEggThienDao ? 2 : 1;

  const daoAnhNamesList = chosenDaoAnhs.filter(Boolean).map(da => da.name || da.palaceName).join(', ');
  const msg = hasEasterEggThienDao
    ? `[ĐỘT PHÁ LINH TÀNG ĐẠI THÀNH] Đạo hữu đã chọn 5 Tôn Đạo Anh [${daoAnhNamesList}] làm nguyên liệu chính đúc nên 5 Tòa Bí Tàng. Nhờ có [${firstProminentDa?.name}], Tòa 1 ngưng tụ Chí Tôn Thiên Đạo, TÀNG MÔN ẦM ẦM MỞ RA!`
    : `[ĐỘT PHÁ LINH TÀNG THÀNH CÔNG] Đạo hữu đã chọn 5 Tôn Đạo Anh [${daoAnhNamesList}] làm nguyên liệu chính đúc nên 5 Tòa Bí Tàng. Bắt đầu hành trình Dưỡng Đạo Khải Minh!`;

  state.logs.unshift({ text: msg, time: Date.now() });

  if (!saveCultivationState(state)) throw new Error('Không thể lưu đột phá. Vui lòng thử lại.');
  return {
    state,
    breakthrough: {
      title: 'ĐỘT PHÁ LINH TÀNG KỲ!',
      subtitle: hasEasterEggThienDao 
        ? `5 Đạo Anh tự chọn đúc thành 5 Bí Tàng. Tòa 1 tự mang Thiên Đạo mở tung!`
        : `5 Đạo Anh tự chọn đúc thành 5 Tòa Bí Tàng Thức Hải!`,
      icon: 'shield', iconKey: 'shield',
      badge: '✦ 5 ĐẠI BÍ TÀNG NHỤC THÂN ✦',
      theme: 'cyan',
      cpStr: getCombatPowerDisplay(state)
    }
  };
}

/**
 * Tự tay chỉ định hoặc hoán đổi Đạo Anh làm nguyên liệu cho Tòa Bí Tàng (khi chưa mở cổng)
 */
export function assignDaoAnhToLinhTang(tangIndex, daoAnhId) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') {
    throw new Error('Chưa ở cảnh giới Linh Tàng.');
  }

  const tang = state.linhTangs?.find(t => t.id === tangIndex);
  if (!tang) throw new Error('Không tìm thấy Tòa Bí Tàng.');
  if (tang.isGateOpen) throw new Error('Tòa này đã khai mở Tàng Môn, không thể đổi Đạo Anh nguồn!');

  const da = (state.daoAnhs || []).find(d => d.id === daoAnhId);
  if (!da) throw new Error('Không tìm thấy Đạo Anh.');

  // Kiểm tra xem Đạo Anh này đã được gán cho Tòa khác chưa
  const existingTang = (state.linhTangs || []).find(t => t.id !== tangIndex && t.sourceDaoAnhId === daoAnhId);
  if (existingTang) {
    if (!existingTang.isGateOpen) {
      const oldDaId = tang.sourceDaoAnhId;
      const oldDa = (state.daoAnhs || []).find(d => d.id === oldDaId);

      // Đổi Tòa hiện tại sang da mới
      const newOriginName = getLinhTangNameFromDaoAnh(da, tangIndex - 1);
      tang.name = `${newOriginName} Bí Tàng`;
      tang.originName = newOriginName;
      tang.sourceDaoAnhId = da.id;
      tang.sourceDaoAnhName = da.name;
      tang.sourceLampId = da.lampId || null;
      tang.sourceArtifactId = da.artifactId || null;
      tang.lampId = da.lampId || null;
      tang.artifactId = da.artifactId || null;
      tang.artId = da.lampId || da.artifactId || null;
      tang.thienDaoName = `${newOriginName} Thiên Đạo`;

      // Đổi existingTang sang oldDa (nếu có)
      if (oldDa) {
        const oldOriginName = getLinhTangNameFromDaoAnh(oldDa, existingTang.id - 1);
        existingTang.name = `${oldOriginName} Bí Tàng`;
        existingTang.originName = oldOriginName;
        existingTang.sourceDaoAnhId = oldDa.id;
        existingTang.sourceDaoAnhName = oldDa.name;
        existingTang.sourceLampId = oldDa.lampId || null;
        existingTang.sourceArtifactId = oldDa.artifactId || null;
        existingTang.lampId = oldDa.lampId || null;
        existingTang.artifactId = oldDa.artifactId || null;
        existingTang.artId = oldDa.lampId || oldDa.artifactId || null;
        existingTang.thienDaoName = `${oldOriginName} Thiên Đạo`;
      }

      state.logs.unshift({
        text: `[Linh Tàng] Hoán đổi nguyên liệu Đạo Anh giữa Tòa ${tangIndex} và Tòa ${existingTang.id}!`,
        time: Date.now()
      });
      saveCultivationState(state);
      return state;
    } else {
      throw new Error(`Đạo Anh [${da.name}] đã dùng cho [${existingTang.name}] (Tòa ${existingTang.id} đã mở cổng), không thể chọn!`);
    }
  }

  const originName = getLinhTangNameFromDaoAnh(da, tangIndex - 1);
  tang.name = `${originName} Bí Tàng`;
  tang.originName = originName;
  tang.sourceDaoAnhId = da.id;
  tang.sourceDaoAnhName = da.name;
  tang.sourceLampId = da.lampId || null;
  tang.sourceArtifactId = da.artifactId || null;
  tang.lampId = da.lampId || null;
  tang.artifactId = da.artifactId || null;
  tang.artId = da.lampId || da.artifactId || null;
  tang.thienDaoName = `${originName} Thiên Đạo`;

  state.logs.unshift({
    text: `[Linh Tàng] Đã chọn Đạo Anh [${da.name}] làm nguyên liệu chính cho [${tang.name}] (Tòa Thứ ${tangIndex})!`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * Khởi tạo phôi cho Tòa 2..5 bằng một Bảo Vật Trấn Tạng
 */
export function initNextLinhTang(tangIndex, artifactOrName) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') {
    throw new Error('Chưa ở cảnh giới Linh Tàng.');
  }

  const prevIndex = tangIndex - 1;
  const prevTang = state.linhTangs?.find(t => t.id === prevIndex);
  if (!prevTang || !prevTang.isGateOpen) {
    throw new Error(`Cần dưỡng tòa thứ ${prevIndex} đạt Viên Mãn (Tàng Môn mở) trước khi mở tòa tiếp theo!`);
  }

  const targetTang = state.linhTangs?.find(t => t.id === tangIndex);
  if (!targetTang) {
    throw new Error('Không tìm thấy Tòa Bí Tàng.');
  }
  if (targetTang.isInitialized) {
    throw new Error(`Tòa thứ ${tangIndex} đã được khởi tạo.`);
  }

  const artifactName = typeof artifactOrName === 'string' ? artifactOrName : (artifactOrName?.name || `Bảo Vật Tòa ${tangIndex}`);
  const artifactId = typeof artifactOrName === 'object' ? artifactOrName?.id : null;

  targetTang.name = `${artifactName} Bí Tàng`;
  targetTang.originName = artifactName;
  targetTang.artifactId = artifactId;
  targetTang.isInitialized = true;
  targetTang.exp = 0;
  targetTang.hasThienDao = false;
  targetTang.isGateOpen = false;

  state.targetLinhTangIndex = tangIndex;
  state.logs.unshift({
    text: `[Linh Tàng] Khai mở phôi [${targetTang.name}] (Tòa thứ ${tangIndex})! Bắt đầu Dưỡng Đạo tích lũy Thiên Đạo.`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * Đánh rơi Kiếp của một Đạo Anh xuống bằng với mức Kiếp thấp nhất hiện tại,
 * đồng thời bơm đầy thanh tiến độ (100%) của mức Kiếp mới.
 */
export function dropDaoAnhKiep(daoAnhId) {
  const state = getCultivationState();
  if (state.realm === 'quy_hu') throw new Error('Đã nhập Quy Hư.');
  if (state.realm !== 'nguyen_anh' && state.realm !== 'gia_anh') {
    throw new Error('Chỉ có thể đánh rơi kiếp ở cảnh giới Giả Anh / Nguyên Anh.');
  }

  const daoAnhs = state.daoAnhs || [];
  const activeDaoAnhs = daoAnhs.filter(d => (d.currentKiep || 0) < 5);
  
  if (activeDaoAnhs.length === 0) {
    throw new Error('Không có Đạo Anh nào chưa đạt Đại Viên Mãn để tính toán Kiếp thấp nhất.');
  }

  const minKiep = Math.min(...activeDaoAnhs.map(d => d.currentKiep || 0));
  
  const targetIdx = daoAnhs.findIndex(d => d.id === daoAnhId);
  if (targetIdx === -1) {
    throw new Error('Không tìm thấy Đạo Anh.');
  }

  const currentKiep = daoAnhs[targetIdx].currentKiep || 0;
  if (currentKiep <= minKiep) {
    throw new Error('Đạo Anh này đã ở mức Kiếp thấp nhất trong trận pháp.');
  }

  // Đánh rơi Kiếp
  daoAnhs[targetIdx].currentKiep = minKiep;
  
  // Nạp đầy thanh tiến độ (100%) ở mốc Kiếp mới
  const newMaxExp = KIEP_EXP_REQUIREMENTS[minKiep] || 5000;
  daoAnhs[targetIdx].maxExp = newMaxExp;
  daoAnhs[targetIdx].currentExp = newMaxExp;
  daoAnhs[targetIdx].currentThienMenh = newMaxExp;

  state.logs.unshift({
    text: `[ĐÁNH RƠI KIẾP] [${daoAnhs[targetIdx].name}] đã tự phế tu vi, lui về Kiếp ${minKiep + 1} với thanh tiến độ đầy 100% để chuẩn bị Vạn Kiếp Tề Thăng cùng các Đạo Anh khác!`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * Chuyển hóa Bí Tàng sang Thần Tàng theo chi phí của Tòa
 */
export function convertBiTangToThanTang(tangIndex) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') throw new Error('Chưa ở cảnh giới Linh Tàng.');
  const tang = state.linhTangs?.find(t => t.id === tangIndex);
  if (!tang || !tang.isInitialized) throw new Error('Tòa chưa được khởi tạo.');
  if (tang.type === 'than_tang') throw new Error('Tòa này đã là Thần Tàng rồi.');

  const { maxThanHuyetNhuc: cost } = getLinhTangCosts(tang.id);
  if ((state.totalThienMenh || 0) < cost) {
    throw new Error(`Cần tối thiểu ${cost.toLocaleString()} Lực Thiên Mệnh để nuôi đủ Thần Huyết Nhục (Hiện có: ${(state.totalThienMenh || 0).toLocaleString()})!`);
  }

  state.totalThienMenh -= cost;
  tang.type = 'than_tang';
  tang.thanHuyetNhuc = cost;
  tang.name = tang.name.replace(/Bí Tàng/gi, 'Thần Tàng').trim();
  if (!tang.name.includes('Thần Tàng')) tang.name += ' Thần Tàng';

  state.logs.unshift({
    text: `[THẦN HUYẾT NHỤC BỒI DƯỠNG] Đã tiêu hao ${cost.toLocaleString()} Thiên Mệnh chuyển hóa [${tang.name}] thành THẦN TÀNG vĩnh viễn! Toàn bộ bảo vật đã đồng hóa thành Thần Khí!`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * Bật/tắt chế độ tích lũy Dị Tiên Lưu cho Thần Tàng
 */
export function toggleDiTienLuu(tangIndex, isNurturing) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') throw new Error('Chưa ở cảnh giới Linh Tàng.');
  const tang = state.linhTangs?.find(t => t.id === tangIndex);
  if (!tang || tang.type !== 'than_tang') {
    throw new Error('Chỉ Thần Tàng mới có thể tu luyện Dị Tiên Lưu.');
  }
  if (!tang.isGateOpen) {
    throw new Error('Cần Thần Tàng đạt Viên Mãn (đã có Thiên Đạo) trước khi mở Dị Tiên Lưu!');
  }

  if (tang.isThanLinhThai) throw new Error('Tòa này đã hoàn thành Hồn Ti.');

  const enable = isNurturing ?? !tang.isNurturingDiTienLuu;
  if (enable) {
    for (const other of state.linhTangs) {
      if (other !== tang && other.isNurturingDiTienLuu) other.isNurturingDiTienLuu = false;
    }
  }
  tang.isNurturingDiTienLuu = enable;
  state.logs.unshift({
    text: tang.isNurturingDiTienLuu
      ? `[Dị Tiên Lưu] Đã kích hoạt cho [${tang.name}]! Tu Vi đọc sách sẽ tích lũy dệt Hồn Ti.`
      : `[Dị Tiên Lưu] Đã tạm dừng cho [${tang.name}].`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * Ghép cặp Mệnh Đăng (Hỏa Lò) 1-1 với Bí Tàng để tăng +20% tốc độ
 */
export function assignLampHuyenLo(tangIndex, lampId) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') throw new Error('Chưa ở cảnh giới Linh Tàng.');
  if (state.realm !== 'linh_tang') throw new Error('Chưa ở Linh Tàng Kỳ.');

  const allLamps = [...(state.absorbedLamps || []), ...(state.inventoryLamps || [])];
  if (!allLamps.includes(lampId)) {
    throw new Error('Bạn không sở hữu Mệnh Đăng này.');
  }

  if (!state.assignedHuyenLo) state.assignedHuyenLo = {};
  for (const [tIdx, lId] of Object.entries(state.assignedHuyenLo)) {
    if (lId === lampId && Number(tIdx) !== Number(tangIndex)) {
      throw new Error('Mệnh Đăng này đã được ghép làm Hỏa Lò cho một Bí Tàng khác!');
    }
  }

  state.assignedHuyenLo[tangIndex] = lampId;
  const targetTang = state.linhTangs?.find(t => t.id === tangIndex);
  if (targetTang) targetTang.assignedLampId = lampId;

  const lampObj = LIFE_LAMPS.find(l => l.id === lampId);
  state.logs.unshift({
    text: `[HỎA LÒ THIÊU ĐỐT] Đã ghép [${lampObj?.name || 'Mệnh Đăng'}] vào [${targetTang?.name || `Tòa ${tangIndex}`}], tăng +20% tốc độ ngưng tụ Thiên Đạo!`,
    time: Date.now()
  });

  saveCultivationState(state);
  return state;
}

/**
 * Tháo Mệnh Đăng khỏi Hỏa Lò
 */
export function unassignLampHuyenLo(tangIndex) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') throw new Error('Chưa ở cảnh giới Linh Tàng.');
  if (state.assignedHuyenLo && state.assignedHuyenLo[tangIndex]) {
    delete state.assignedHuyenLo[tangIndex];
  }
  const targetTang = state.linhTangs?.find(t => t.id === tangIndex);
  if (targetTang) targetTang.assignedLampId = null;

  saveCultivationState(state);
  return state;
}

/**
 * Đổi Tòa ưu tiên nhận EXP Dưỡng Đạo
 */
export function setTargetLinhTangIndex(tangIndex) {
  const state = getCultivationState();
  if (state.realm !== 'linh_tang') throw new Error('Chưa ở cảnh giới Linh Tàng.');
  state.targetLinhTangIndex = tangIndex;
  saveCultivationState(state);
  return state;
}

/**
 * Format tên cảnh giới hiển thị súc tích:
 * - Ngưng Khí X Tầng
 * - Trúc Cơ X Hỏa
 * - Kim Đan X Cung
 * - Nguyên Anh X Kiếp (lấy số kiếp cao nhất của Đạo Anh đã độ qua)
 * - Linh Tàng X Tạng
 */
export function getRealmDisplayName(state) {
  if (state?.realm === 'quy_hu') return 'Quy Hư · '+(stages[state.quyHu?.stage-1] || stages[0]).name
  if (!state) state = getCultivationState();

  if (state.realm === 'ngung_khi') {
    return `Ngưng Khí ${state.ngungKhiLevel || 1} Tầng`;
  }

  if (state.realm === 'truc_co') {
    const totalHoa = getTotalMenhHoa(state);
    return `Trúc Cơ ${totalHoa} Hỏa`;
  }

  if (state.realm === 'kim_dan') {
    const lampCount = (state.absorbedLamps || []).length;
    const selfRealized = state.realizedThienCung || 0;
    const totalRealCung = lampCount + selfRealized;
    return `Kim Đan ${totalRealCung || 1} Cung`;
  }

  if (state.realm === 'gia_anh' || state.realm === 'nguyen_anh') {
    if (isLinhTangBreakthroughTraining(state)) {
      return 'Nguyên Anh Ngũ Kiếp Đại Viên Mãn';
    }
    const daoAnhs = state.daoAnhs || [];
    const maxKiep = daoAnhs.length > 0 ? Math.max(...daoAnhs.map(da => da.currentKiep || 0)) : 0;
    if (maxKiep === 0) {
      return 'Giả Anh';
    }
    return `Nguyên Anh ${maxKiep} Kiếp`;
  }

  if (state.realm === 'linh_tang') {
    const openGatesCount = (state.linhTangs || []).filter(t => t.isGateOpen).length;
    if (openGatesCount === 0) return 'Linh Tàng (Dưỡng Đạo)';
    if (openGatesCount >= 5) return 'Linh Tàng Đại Viên Mãn';
    return `Linh Tàng ${openGatesCount} Tạng`;
  }

  return 'Phàm Nhân';
}

export function resetCultivationState() {
  const freshState = {
    ...DEFAULT_STATE,
    readChapterIds: {},
    inventoryLamps: [],
    absorbedLamps: [],
    inventoryArtifacts: [],
    palaceAnchors: {},
    daoAnhs: [],
    linhTangs: [],
    assignedHuyenLo: {},
    inventoryThienDaoPhoi: 0,
    targetLinhTangIndex: 1,
    logs: [
      { text: '[Hóa Phàm] Đã tản đi toàn bộ tu vi, tán sạch 72 Mệnh Đăng và Vật Trấn Áp, hóa phàm trùng tu đạo lộ lại từ đầu.', time: Date.now() },
    ],
  };
  saveCultivationState(freshState);
  return freshState;
}
