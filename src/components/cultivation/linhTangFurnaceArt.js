import fallback from '../../assets/images/linh_tang/hoa-lo.webp';

const assets = import.meta.glob('../../assets/images/linh_tang/furnaces/*.webp', {
  eager: true,
  import: 'default',
});

const appearances = {
  nguyen_thuy_thien_ma: { effect: 'ember', accent: '#b43152' },
  hon_don_so_khai: { effect: 'orbit', accent: '#67a7eb' },
  hong_mong_bat_diet: { effect: 'mist', accent: '#c88bec' },
  cuu_chuyen_luan_hoi: { effect: 'ring', accent: '#9dd8d6' },
  chung_yen_tich_diet: { effect: 'void', accent: '#9553e5' },
  sang_the_ban_nguyen: { effect: 'seed', accent: '#e1c66c' },
  van_menh_hu_vo: { effect: 'void', accent: '#a992f2' },
  tuc_menh_nhan_qua: { effect: 'thread', accent: '#ea7954' },
  thai_co_than_long: { effect: 'thread', accent: '#66b9cf' },
  khoi_nguyen_thoi_khong: { effect: 'orbit', accent: '#80bde8' },
  tinh_ha_dich_dao: { effect: 'seed', accent: '#d4b67b' },
  toi_cao_thien_menh: { effect: 'rays', accent: '#f1d9a0' },
  hoang_tuyen_bi_ngan: { effect: 'mist', accent: '#e85a89' },
  thien_dao_chi_ton: { effect: 'rays', accent: '#f1dfaa' },
  nguyen_gioi_hon_co: { effect: 'orbit', accent: '#7cccb1' },
  cam_ky_cuc_dao: { effect: 'ember', accent: '#e06468' },
  dao_tam_chung_ma: { effect: 'ring', accent: '#e793ab' },
  tan_tien_phe_than: { effect: 'mist', accent: '#c9bbeb' },
};

export function getLinhTangFurnaceArt(lampId) {
  const appearance = Object.hasOwn(appearances, lampId) ? appearances[lampId] : null;
  const url = assets[`../../assets/images/linh_tang/furnaces/hoa-lo-${lampId}.webp`];
  return appearance && url ? { url, ...appearance } : { url: fallback, effect: 'ember', accent: '#cf8b55' };
}
