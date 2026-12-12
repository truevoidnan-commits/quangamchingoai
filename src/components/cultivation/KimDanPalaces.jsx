import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EXP_PER_DAO_ANH, LAMP_TIERS, SUPPRESSING_ARTIFACTS, getCombatPowerDisplay, getPalaceNameFromArtifact } from '../../lib/cultivation';
import ArtifactIcon from './ArtifactIcon';
import Icon from '../ui/Icon';
import { getKimDanPalaceArt } from './kimDanPalaceArt';
import { getKimDanPalaces, kimDanNumber as number, kimDanCatalog } from './kimDanPalaceView';
import styles from './KimDanPalaces.module.css';

const fmt = value => number.format(value || 0);
const searchText = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replaceAll('đ', 'd');

function KimDanDialog({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = scroll;
      previous?.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog ref={ref} className={styles.dialog} data-wide={wide} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className={styles.dialogHeader}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" autoFocus aria-label="Đóng" onClick={onClose}><Icon name="x" size={20} /></button>
      </header>
      {children}
    </dialog>, document.body,
  );
}

function ItemInfo({ item, lamp = false }) {
  if (!item) return <p>Hồ sơ chưa có thông tin vật phẩm cho cung này.</p>;
  const rank = LAMP_TIERS[item.tier]?.name;
  return (
    <div className={styles.itemInfo}>
      <div className={styles.itemHeading}>
        {item.id && <ArtifactIcon item={item} isLamp={lamp} size={42} />}
        <div><h3>{item.name}</h3><p>{[rank, item.type || (lamp ? 'Mệnh Đăng' : 'Vật Trấn Áp')].filter(Boolean).join(' · ')}</p></div>
      </div>
      {item.desc && <p>{item.desc}</p>}
      {item.poem && <blockquote>{item.poem}</blockquote>}
    </div>
  );
}

const sealStates = {
  lamp: { label: 'Mệnh Đăng', path: 'M8 2.5h8m-4 0v3m-4 12h8m-6 0v3h4v-3M8 6h8l2 4v5l-2 2H8l-2-2v-5l2-4Zm4 3c2 2 2 4 0 5-2-1-2-3 0-5Z' },
  realized: { label: 'Thực Cung', path: 'm4 11 8-6 8 6H4Zm3 0v7m10-7v7M4 19h16m-10-1v-4h4v4' },
  training: { label: 'Đang tích lũy', path: 'M19 12a7 7 0 1 1-7-7m0 0 2-2m-2 2 2 2m-2 2v3l3 2' },
  ready: { label: 'Chờ khảm nạm', path: 'm12 3 7 9-7 9-7-9 7-9Zm0 5v5m0 3h.01' },
  unrealized: { label: 'Hư Cung', path: 'M9 10V8a3 3 0 1 1 6 0v2m-7 0h8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Zm4 3v2' },
};

function SealGlyph({ kind }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"
      fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      <path d={sealStates[kind].path} />
    </svg>
  );
}

export function KimDanSidebar({ cultivation, selected, onSelect, onAtlas, onRead, onManifest, onReset }) {
  const palaces = getKimDanPalaces(cultivation);
  const completed = palaces.filter(palace => palace.real).length;
  const active = palaces.find(palace => palace.active);
  const current = cultivation?.realm === 'kim_dan';
  const embryoExp = Math.min(EXP_PER_DAO_ANH, cultivation?.daoAnhExp || cultivation?.currentThienCungExp || 0);
  const canManifest = embryoExp >= EXP_PER_DAO_ANH;
  const [error, setError] = useState('');
  const progressTitle = active ? 'Linh lực Thiên Cung' : 'Thai Nghén Đạo Anh';

  return (
    <div className={styles.sidebar} aria-label="Kim Đan">
      <header className={styles.ledgerHeader}>
        <span className={styles.ledgerMark} aria-hidden="true"><Icon name="orb" size={20} /></span>
        <h2>Đan Hải</h2>
      </header>

      {current ? (
        <section className={styles.journey} aria-label={progressTitle}>
          <h3>{progressTitle}</h3>
          {active && <p className={styles.palaceInTraining}>{active.name}</p>}
          <div className={styles.progressReadout}>
            <div>
              <strong>{fmt(active ? active.exp : embryoExp)}</strong>
              <span> / {fmt(active ? active.cost : EXP_PER_DAO_ANH)} EXP</span>
            </div>
            <span className={styles.progressStatus}>
              {active?.ready ? 'Chờ khảm nạm' : `${fmt(active ? active.percent : embryoExp / EXP_PER_DAO_ANH * 100)}%`}
            </span>
          </div>
          <progress aria-label={progressTitle} value={active ? active.exp : embryoExp} max={active ? active.cost : EXP_PER_DAO_ANH} />
          {active && !active.ready && <p>Còn thiếu {fmt(active.cost - 1 - active.exp)} EXP để khảm nạm.</p>}
          {!active && <p>{canManifest ? 'Đủ linh lực để Hóa Sinh Đạo Anh.' : `Còn thiếu ${fmt(EXP_PER_DAO_ANH - embryoExp)} EXP đọc truyện.`}</p>}
          {active ? (
            <button type="button" className={`${styles.action} ${styles.primary}`}
              onClick={active.ready ? () => onSelect(active.index) : onRead}>
              {active.ready ? 'Khảm Nạm Vật Trấn Áp' : 'Đọc truyện'} <Icon name="chevron-right" size={16} />
            </button>
          ) : (
            <button type="button" className={`${styles.action} ${styles.primary}`} disabled={!canManifest}
              onClick={() => {
                setError('');
                try { onManifest(); } catch (err) { setError(err.message); }
              }}>Hóa Sinh Đạo Anh <Icon name="chevron-right" size={16} /></button>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
      ) : (
        <section className={styles.journey} aria-label="Thành quả Kim Đan">
          <h3>Thành quả Kim Đan</h3>
        </section>
      )}

      <section className={styles.sealSection}>
        <header className={styles.split}>
          <h3>Pháp ấn Thiên Cung</h3>
          <span className={styles.achievement}><strong>{completed}/{palaces.length}</strong> Cung Thật</span>
        </header>
        <ol className={styles.sealGrid} aria-label="Thứ tự Thiên Cung">
          {[...palaces].reverse().map(palace => (
            <li key={palace.index}>
              <button type="button" data-kind={palace.kind} aria-pressed={selected === palace.index}
                aria-label={`Cung ${palace.number} · ${palace.name} · ${palace.status}`} onClick={() => onSelect(palace.index)}>
                <span className={styles.sealFace}>
                  {palace.real && palace.art.id !== 'hu-cung' ? (
                    <img src={palace.art.url} alt="" width={palace.art.width} height={palace.art.height} loading="lazy" />
                  ) : <SealGlyph kind={palace.kind} />}
                </span>
                <span>{palace.number}</span>
              </button>
            </li>
          ))}
        </ol>
        <ul className={styles.sealLegend} aria-label="Chú giải pháp ấn">
          {Object.entries(sealStates).filter(([kind]) => palaces.some(palace => palace.kind === kind)).map(([kind, { label }]) => (
            <li key={kind} data-kind={kind}><SealGlyph kind={kind} /> {label}</li>
          ))}
        </ul>
      </section>

      <section className={styles.ledgerTotals}>
        <h3>Tổng quan tu vi</h3>
        <dl>
          <div><dt>Chiến lực Kim Đan</dt><dd>{getCombatPowerDisplay({ ...cultivation, realm: 'kim_dan' })}</dd></div>
          <div><dt>Tổng Tu Vi</dt><dd>{fmt(cultivation?.totalExp || cultivation?.expCurrentRealm)} EXP</dd></div>
          <div><dt>Uẩn Tích</dt><dd>{fmt(cultivation?.storedExp)} EXP</dd></div>
          {current && <div><dt>Bảo hiểm</dt><dd>{fmt(cultivation?.pityReadingCycles)} / 45</dd></div>}
        </dl>
      </section>

      <div className={styles.ledgerActions}>
        <button type="button" className={styles.atlasLink} onClick={onAtlas}>
          <Icon name="book" size={16} /> Thiên Cung Đồ Lục <Icon name="chevron-right" size={16} />
        </button>
        <button type="button" className={styles.resetLink} onClick={onReset}
          title="Xóa sạch tu vi, quay về phàm nhân để tu luyện lại từ đầu">
          <Icon name="skull" size={15} /> Tản Tu Vi
        </button>
      </div>
    </div>
  );
}

export function KimDanAtlas({ onClose }) {
  const [group, setGroup] = useState('lamps');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [reading, setReading] = useState(false);
  const backToIndex = useRef(null);
  const lastTile = useRef(null);

  const selectEntry = (event, id) => {
    setSelected(id);
    if (!window.matchMedia('(max-width: 660px)').matches) return;
    lastTile.current = event.currentTarget;
    setReading(true);
    requestAnimationFrame(() => {
      const button = backToIndex.current;
      if (!button) return;
      button.closest('dialog').scrollTop = 0;
      button.focus({ preventScroll: true });
    });
  };

  const showIndex = () => {
    setReading(false);
    requestAnimationFrame(() => lastTile.current?.focus());
  };

  const found = kimDanCatalog[group].filter(({ name, item }) => searchText(`${name} ${item.name}`).includes(searchText(query.trim())));
  const entry = found.find(({ item }) => item.id === selected) || found[0];
  return (
    <KimDanDialog title="Thiên Cung Đồ Lục" onClose={onClose} wide>
      <div className={styles.atlas} data-reading={reading}>
        <div className={styles.atlasIndex}>
          <div className={styles.groups}>
            {Object.entries({ lamps: 'Mệnh Đăng', artifacts: 'Vật Trấn Áp' }).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={group === key} onClick={() => { setGroup(key); setQuery(''); setSelected(null); }}>
                {label} · {kimDanCatalog[key].length}
              </button>
            ))}
          </div>
          <input type="search" aria-label="Tìm Thiên Cung" placeholder="Tìm Thiên Cung" value={query} onChange={event => setQuery(event.target.value)} />
          <div className={styles.atlasList} aria-label="Danh sách Thiên Cung" tabIndex={0}>
            {found.map(({ name, item, art }) => (
              <button type="button" key={item.id} data-atlas-item={item.id} aria-pressed={entry?.item.id === item.id} onClick={event => selectEntry(event, item.id)}>
                <img src={art.url} alt="" loading="lazy" /><span>{name}</span>
              </button>
            ))}
            {!found.length && <p>Không tìm thấy Thiên Cung.</p>}
          </div>
        </div>
        {entry && (
          <article className={styles.atlasEntry}>
            <button type="button" ref={backToIndex} className={styles.atlasBack} onClick={showIndex}>
              <Icon name="arrow-left" size={16} /> Về danh sách
            </button>
            <img className={styles.hero} src={entry.art.url} alt={entry.name} />
            <h3 className={styles.palaceTitle}>{entry.name}</h3>
            <ItemInfo item={entry.item} lamp={group === 'lamps'} />
          </article>
        )}
      </div>
    </KimDanDialog>
  );
}

export function KimDanPalaceDetail({ cultivation, index, onClose, onAnchor, onSwap }) {
  const palace = getKimDanPalaces(cultivation)[index];
  const [choosing, setChoosing] = useState(false);
  const [choice, setChoice] = useState(null);
  const [error, setError] = useState('');
  const needs = palace ? Math.max(0, palace.cost - 1 - palace.exp) : 0;
  const stock = new Map();
  for (const id of cultivation?.inventoryArtifacts || []) stock.set(id, (stock.get(id) || 0) + 1);
  const options = SUPPRESSING_ARTIFACTS.filter(item => stock.has(item.id) && item.id !== palace?.id);
  const selected = choosing && palace?.action ? options.find(item => item.id === choice) : null;
  const newArt = selected ? getKimDanPalaceArt(selected.id, true) : null;
  const chooserTitle = useRef(null);
  const previewTitle = useRef(null);
  const chosenButton = useRef(null);
  const openChooserButton = useRef(null);
  if (!palace) return null;
  const actionLabel = palace.action === 'anchor' ? 'Khảm Nạm Vật Trấn Áp' : 'Đổi Vật Trấn Áp';
  const consequence = palace.action === 'swap'
    ? 'Dùng 1 vật phẩm mới. Vật Trấn Áp cũ được trả về túi theo cơ chế hiện tại.'
    : 'Dùng 1 vật phẩm để hoàn tất Hóa Thực.';
  const openChooser = () => {
    setChoosing(true);
    requestAnimationFrame(() => {
      const heading = chooserTitle.current;
      if (window.matchMedia('(max-width: 660px)').matches) heading?.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    });
  };
  const chooseItem = (event, id) => {
    setChoice(id);
    setError('');
    if (!window.matchMedia('(max-width: 660px)').matches) return;
    chosenButton.current = event.currentTarget;
    requestAnimationFrame(() => {
      const heading = previewTitle.current;
      heading?.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    });
  };
  const cancel = () => {
    setChoosing(false);
    setChoice(null);
    setError('');
    requestAnimationFrame(() => openChooserButton.current?.focus());
  };
  const confirm = () => {
    if (!selected || !palace.action) return;
    try {
      if (palace.action === 'anchor') onAnchor(palace.selfIndex, selected.id);
      else onSwap(palace.selfIndex, selected.id);
      cancel();
    } catch (err) { setError(err.message || 'Thao tác chưa thành công.'); }
  };
  return (
    <KimDanDialog title="Thiên Cung Chi Tiết" onClose={onClose}>
      <div className={styles.detail} data-detail-index={index}>
        <div className={styles.palaceView}>
          <img className={styles.hero} data-current-art={palace.art.id} src={palace.art.url} alt={palace.name} />
          <p className={styles.eyebrow}>Cung {palace.number} · {palace.status}</p>
          <h3 className={styles.palaceTitle}>{palace.name}</h3>
          {palace.official && palace.official !== palace.name && <p className={styles.official}>{palace.official}</p>}
        </div>
        <div className={styles.detailBody}>
          <section>
            <div className={styles.split}><h3>Hóa Thực</h3><strong>{fmt(palace.percent)}%</strong></div>
            <progress aria-label="Tiến độ Hóa Thực" value={palace.real ? 100 : palace.percent} max={100} />
            {!palace.real && <p className={styles.numbers}>{fmt(palace.exp)} / {fmt(palace.cost)} EXP linh lực</p>}
            {!palace.real && !palace.ready && <p>{palace.active ? `Còn thiếu ${fmt(needs)} EXP để đủ điều kiện khảm nạm.` : 'Cần Hóa Thực các Tòa trước theo thứ tự.'}</p>}
          </section>
          {palace.real && <ItemInfo item={palace.item} lamp={palace.lamp} />}
          {palace.lamp && <p>Mệnh Đăng trấn áp vĩnh viễn trong cung này.</p>}
          {!palace.lamp && !palace.action && (palace.ready || palace.real) && <p>{cultivation?.realm === 'linh_tang' ? 'Hồ sơ đã nhập Linh Tàng. Cung này chỉ xem thông tin.' : 'Cung này hiện chỉ xem thông tin.'}</p>}
          {palace.action && !choosing && <button type="button" className={`${styles.action} ${styles.primary}`} ref={openChooserButton} onClick={openChooser}>{actionLabel}</button>}
          {choosing && palace.action && (
            <section className={styles.chooser}>
              <h3 ref={chooserTitle} tabIndex={-1} className={styles.chooserTitle}>{actionLabel}</h3>
              <div className={styles.stock} aria-label="Vật Trấn Áp trong túi">
                {options.map(item => (
                  <button key={item.id} type="button" aria-pressed={choice === item.id} onClick={event => chooseItem(event, item.id)}>
                    <ArtifactIcon item={item} size={34} />
                    <span>{item.name}<small>{LAMP_TIERS[item.tier]?.name} · {item.type}</small></span><strong>×{stock.get(item.id)}</strong>
                  </button>
                ))}
                {!options.length && <p>Túi trữ vật chưa có Vật Trấn Áp phù hợp.</p>}
              </div>
              {selected && (
                <div className={styles.preview}>
                  <div className={styles.previewHeading}>
                    <h4 ref={previewTitle} tabIndex={-1}>Xem trước Thiên Cung</h4>
                    <button type="button" className={styles.previewBack} onClick={() => {
                      const item = chosenButton.current;
                      item?.scrollIntoView({ block: 'center' });
                      item?.focus({ preventScroll: true });
                    }}>
                      <Icon name="arrow-left" size={14} /> Về vật phẩm
                    </button>
                  </div>
                  <img className={styles.previewArt} src={newArt.url} alt={getPalaceNameFromArtifact(selected, palace.selfIndex)} data-preview-art={newArt.id} />
                  <ItemInfo item={selected} />
                  <p className={styles.previewConsequence}>{consequence}</p>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              <footer className={styles.chooserFooter}>
                {selected && <p>{consequence}</p>}
                <div className={styles.controls}>
                  <button type="button" onClick={cancel}>Hủy</button>
                  <button type="button" className={styles.primary} disabled={!selected} onClick={confirm}>Xác nhận</button>
                </div>
              </footer>
            </section>
          )}
        </div>
      </div>
    </KimDanDialog>
  );
}
