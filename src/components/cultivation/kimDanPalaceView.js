import {
  LIFE_LAMPS, SUPPRESSING_ARTIFACTS, getLampPalaceName, getPalaceNameFromArtifact, getPalaceCost,
} from '../../lib/cultivation';
import { getKimDanPalaceArt } from './kimDanPalaceArt';

export const kimDanNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const itemsByGroup = { lamps: LIFE_LAMPS, artifacts: SUPPRESSING_ARTIFACTS };

export const kimDanCatalog = Object.fromEntries(Object.entries(itemsByGroup).map(([group, items]) => [
  group, items.flatMap(item => {
    const art = getKimDanPalaceArt(item.id, true);
    if (art.id !== item.id) return [];
    return [{ item, art, name: group === 'lamps' ? getLampPalaceName(item) : getPalaceNameFromArtifact(item) }];
  }),
]));

export function getKimDanPalaces(cultivation) {
  const lamps = cultivation?.absorbedLamps || [];
  const total = cultivation?.maxThienCung || 6;
  const realized = cultivation?.realizedThienCung || 0;
  const canEdit = ['kim_dan', 'gia_anh', 'nguyen_anh'].includes(cultivation?.realm);
  return Array.from({ length: total }, (_, index) => {
    const lamp = index < lamps.length;
    const selfIndex = lamp ? null : total - 1 - index;
    const anchor = lamp ? null : cultivation?.palaceAnchors?.[selfIndex];
    const id = lamp ? lamps[index] : typeof anchor === 'string' ? anchor : anchor?.id;
    const known = (lamp ? LIFE_LAMPS : SUPPRESSING_ARTIFACTS).find(item => item.id === id);
    const real = lamp || selfIndex < realized;
    const active = !lamp && !real && selfIndex === realized;
    const cost = lamp ? 0 : getPalaceCost(selfIndex + 1);
    const exp = active ? cultivation?.currentThienCungExp || 0 : 0;
    const ready = active && exp >= cost - 1;
    const kind = lamp ? 'lamp' : real ? 'realized' : ready ? 'ready' : active ? 'training' : 'unrealized';
    const official = known && (lamp ? getLampPalaceName(known) : getPalaceNameFromArtifact(known, selfIndex));
    return {
      index, selfIndex, number: total - index, kind, real, active, lamp, ready, exp, cost, official,
      id, art: getKimDanPalaceArt(id, real),
      item: real ? known || (typeof anchor === 'object' && anchor?.name ? anchor : null) : null,
      status: lamp ? 'Cung Mệnh Đăng' : real ? 'Thực Cung' : ready ? 'Chờ khảm nạm' : active ? 'Hư Cung · Đang tích lũy' : 'Hư Cung',
      name: lamp ? official || `Chân Cung #${index + 1}`
        : (real && (anchor?.palaceName || official)) || `Thiên Cung Tự Thân #${selfIndex + 1}`,
      percent: real ? 100 : active ? Math.min(99.99, Math.round(exp / cost * 10000) / 100) : 0,
      action: canEdit && ready ? 'anchor' : canEdit && !lamp && real && anchor ? 'swap' : null,
    };
  });
}
