import sizes from '../../assets/images/kim_dan_palaces/dimensions.json';

const assets = import.meta.glob('../../assets/images/kim_dan_palaces/*.webp', {
  eager: true,
  import: 'default',
});

export function getKimDanPalaceArt(itemId, isRealized) {
  const id = isRealized && typeof itemId === 'string' && Object.hasOwn(sizes, itemId)
    ? itemId
    : 'hu-cung';
  const [width, height] = sizes[id];
  const url = assets[`../../assets/images/kim_dan_palaces/${id}.webp`];
  return { id, url, width, height };
}
