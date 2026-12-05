import { getArtifactImageUrl, THAN_PHAM_AI_ICONS, LAMP_THAN_PHAM_AI_ICONS } from '../../lib/artifactIcons';

// Load toàn bộ ảnh AI tùy chỉnh trong thư mục linh_tang
const customLinhTangImages = import.meta.glob('../../assets/images/linh_tang/{world_*,gate_*,atlas_*}.{jpg,png,webp,jpeg}', { eager: true, import: 'default' });
const userImages = {};
for (const [filepath, mod] of Object.entries(customLinhTangImages)) {
  const filename = filepath.split(/[\/\\]/).pop().split('.')[0].toLowerCase();
  userImages[filename] = mod;
}

export function resolveGateArtwork(tang, isThanTang, isGateOpen) {
  if (!tang || !tang.isInitialized) {
    return userImages.gate_uninit || userImages.world_default || THAN_PHAM_AI_ICONS.tam_sinh_luan_hoi_an || '';
  }

  if (isGateOpen) {
    const nameKey = (tang.sourceDaoAnhName || tang.name || '').toLowerCase()
      .replace(/ (?:đạo anh|bí tàng|thần tàng)$/, '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, '_');
    const specificKeys = [
      tang.worldKey === 'world_thoi_khong' ? 'khoi_nguyen_thoi_khong' : tang.worldKey,
      `world_${tang.id}`,
      `world_${tang.artId}`,
      tang.artId ? `world_${tang.artId.replace(/^art_/, '')}` : null,
      tang.artId,
      tang.sourceLampId,
      tang.sourceArtifactId,
      tang.lampId,
      tang.artifactId,
      nameKey,
    ].filter(Boolean);

    for (const key of specificKeys) {
      const id = String(key).toLowerCase().replace(/^(?:world_)?(?:art_|lamp_|da_)/, '');
      const worldId = id.replace(/^world_/, '');
      const artwork = userImages[`atlas_harmonized_${worldId}`] || userImages[`atlas_${worldId}`] || userImages[key]
        || userImages[`world_${id}`]
        || (id === 'khoi_nguyen_thoi_khong' && userImages.world_thoi_khong);
      if (artwork) return artwork;
    }

    const nameLower = (tang.name || '').toLowerCase();
    if (nameLower.includes('thời không')) {
      return userImages.atlas_harmonized_khoi_nguyen_thoi_khong || userImages.world_thoi_khong || LAMP_THAN_PHAM_AI_ICONS.khoi_nguyen_thoi_khong || '';
    }
    if (nameLower.includes('lôi')) {
      if (userImages.atlas_harmonized_hon_don_diet_the_loi_tri) return userImages.atlas_harmonized_hon_don_diet_the_loi_tri;
      return THAN_PHAM_AI_ICONS['hon_don_diet_the_loi_tri'] || '';
    }
    if (nameLower.includes('hỗn độn')) {
      if (userImages.atlas_harmonized_am_duong_hon_don_nguyen_can) return userImages.atlas_harmonized_am_duong_hon_don_nguyen_can;
      return THAN_PHAM_AI_ICONS['am_duong_hon_don_nguyen_can'] || '';
    }
    if (nameLower.includes('đế kiếm')) {
      return userImages.atlas_harmonized_de_kiem || THAN_PHAM_AI_ICONS.de_kiem || '';
    }
    if (nameLower.includes('kiếm')) {
      if (userImages.atlas_harmonized_thao_tu_kiem_quyet) return userImages.atlas_harmonized_thao_tu_kiem_quyet;
      return THAN_PHAM_AI_ICONS['thao_tu_kiem_quyet'] || '';
    }
    if (nameLower.includes('hoàng tuyền') || nameLower.includes('bỉ ngạn')) {
      return userImages.atlas_harmonized_hoang_tuyen_bi_ngan || LAMP_THAN_PHAM_AI_ICONS.hoang_tuyen_bi_ngan || '';
    }
    if (nameLower.includes('luân hồi')) {
      if (userImages.atlas_harmonized_tam_sinh_luan_hoi_an) return userImages.atlas_harmonized_tam_sinh_luan_hoi_an;
      return THAN_PHAM_AI_ICONS['tam_sinh_luan_hoi_an'] || '';
    }
    if (nameLower.includes('tạo hóa')) {
      if (userImages.atlas_harmonized_tao_hoa_ngoc_diep) return userImages.atlas_harmonized_tao_hoa_ngoc_diep;
      return THAN_PHAM_AI_ICONS['tao_hoa_ngoc_diep'] || '';
    }
    if (nameLower.includes('thiên đạo')) {
      return userImages.atlas_harmonized_thien_dao_chi_ton || LAMP_THAN_PHAM_AI_ICONS.thien_dao_chi_ton || '';
    }
    if (nameLower.includes('hồng mông')) {
      return LAMP_THAN_PHAM_AI_ICONS['hong_mong_bat_diet'] || '';
    }
    if (nameLower.includes('thiên mệnh')) {
      return LAMP_THAN_PHAM_AI_ICONS['toi_cao_thien_menh'] || '';
    }
    if (nameLower.includes('thần vương')) {
      return THAN_PHAM_AI_ICONS['thai_so_than_vuong_the'] || '';
    }
    if (nameLower.includes('long')) {
      return LAMP_THAN_PHAM_AI_ICONS['thai_co_than_long'] || '';
    }
    if (nameLower.includes('kim ô')) {
      return LAMP_THAN_PHAM_AI_ICONS['kim_o_luyen_van_linh'] || '';
    }
    if (nameLower.includes('côn bằng')) {
      return THAN_PHAM_AI_ICONS['con_bang_tien_phap'] || '';
    }

    const lampKey = tang.lampId || tang.sourceLampId;
    if (lampKey && LAMP_THAN_PHAM_AI_ICONS[lampKey]) {
      return LAMP_THAN_PHAM_AI_ICONS[lampKey];
    }
    const artKey = tang.artifactId || tang.sourceArtifactId || tang.artId;
    if (artKey && THAN_PHAM_AI_ICONS[artKey]) {
      return THAN_PHAM_AI_ICONS[artKey];
    }
    if (artKey && getArtifactImageUrl(artKey)) {
      return getArtifactImageUrl(artKey);
    }
    return userImages['world_default'] || THAN_PHAM_AI_ICONS['tao_hoa_ngoc_diep'] || '';
  }

  if (isThanTang) {
    if (userImages['gate_closed_god']) return userImages['gate_closed_god'];
    if (userImages['gate_closed']) return userImages['gate_closed'];
    return THAN_PHAM_AI_ICONS['thuong_thuong_hac_huyet'] || '';
  }

  if (userImages['gate_closed']) return userImages['gate_closed'];
  return userImages.world_default || THAN_PHAM_AI_ICONS.tam_sinh_luan_hoi_an || THAN_PHAM_AI_ICONS.tao_hoa_ngoc_diep || '';
}
