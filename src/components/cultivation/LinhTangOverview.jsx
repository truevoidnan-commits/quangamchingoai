import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../ui/Icon';
import { getLinhTangReadingTarget, HOA_LO_SPEED_BONUS, canDescendFromLinhTang, getActiveProfile } from '../../lib/cultivation';
import { DAO_ANH_LIST, getDaoAnhElementType } from '../../lib/daoAnhData';
import { resolveGateArtwork } from './linhTangArtwork';
import styles from './LinhTangOverview.module.css';

const number = new Intl.NumberFormat('vi-VN');
const catalog = DAO_ANH_LIST.map(entry => ({
  ...entry,
  worldName: entry.name.replace(/ Đạo Anh$/, ''),
  artwork: resolveGateArtwork({ isInitialized: true, artId: entry.sourceId }, true),
}));
const initialWorld = catalog.find(entry => entry.sourceId === 'khoi_nguyen_thoi_khong') || catalog[0];
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/đ/g, 'd');
const matchesSource = (gate, sourceId) =>
  [gate.artId, gate.sourceLampId, gate.sourceArtifactId, gate.lampId, gate.artifactId].includes(sourceId);
const worldNotes = {
  khoi_nguyen_thoi_khong: 'Từ hạch khởi nguyên vàng trắng, dòng sông thời gian xuyên qua các nếp gấp không gian, nơi tinh hà và vạn giới bắt đầu thành hình.',
  thien_dao_chi_ton: 'Cầu trắng uốn qua biển mây lên thiên đình. Vòng thiên bàn bằng đồng đón ánh sao phía trên mái điện.',
  tao_hoa_ngoc_diep: 'Ngọc điệp treo trên thung lũng xanh. Dòng sông bạc uốn giữa các tầng thác, núi xa và những vạt hoa trắng.',
  ngu_hanh_dai_dong_thien: 'Năm miền địa hình nối nhau quanh thiên bàn đồng. Rừng, thác nước, dãy khoáng thạch, miệng núi lửa và các tháp gió cùng tồn tại trong một tiểu giới.',
};

export default function LinhTangOverview({ cultivation, combatPower, totalExp, onCustomize, onReset, onDescend }) {
  const [atlasOpen, setAtlasOpen] = useState(false);
  const gates = cultivation?.linhTangs || [];
  const openCount = gates.filter(gate => gate.isGateOpen).length;
  const spiritCount = gates.filter(gate => gate.type === 'than_tang' && gate.isThanLinhThai).length;
  const target = getLinhTangReadingTarget(cultivation || {});
  const training = target?.gate;
  const soul = target?.mode === 'soul';
  const goal = soul ? training.maxDiTienLuuExp : training?.maxExp || 1;
  const progress = soul ? training.diTienLuuExp || 0 : training?.exp || 0;
  const percent = Math.min(100, Math.max(0, Math.floor(progress / goal * 100)));
  const activeFurnaces = gates.filter(gate => cultivation?.assignedHuyenLo?.[gate.id]).length;
  const trainingEntry = training && catalog.find(entry => matchesSource(training, entry.sourceId));

  const rank = spiritCount === 5 ? 'Bán Bộ Uẩn Thần' : spiritCount > 0 ? `Quy Hư ${spiritCount}` : null;
  const resetAction = (
    <button type="button" className={styles.resetAction} onClick={onReset} title="Xóa sạch tu vi, quay về phàm nhân để tu luyện lại từ đầu">
      <Icon name="skull" size={14} /> Tản Tu Vi
    </button>
  );

  return (
    <article className={styles.overview} aria-labelledby="linh-tang-folio-title">
      <header className={styles.folioHeader}>
        <h2 id="linh-tang-folio-title">Bí Tàng Huyền Quyển</h2>
      </header>

      <section aria-label="Tổng quan Linh Tàng">
        <div className={styles.overviewLead}>
          <span>Tàng Môn đã mở</span>
          <strong>{openCount}<small> / 5</small></strong>
        </div>
        <ol className={styles.gateMarks} aria-label="Tiến trình năm Tàng Môn">
          {Array.from({ length: 5 }, (_, index) => {
            const id = index + 1;
            const gate = gates.find(item => item.id === id);
            const open = Boolean(gate?.isGateOpen);
            const complete = open && gate.type === 'than_tang' && gate.isThanLinhThai;
            const label = complete ? 'Thần Linh Thái hoàn thành' : open ? 'Đã mở' : gate?.isInitialized ? 'Chưa mở' : 'Chưa an bài';
            return (
              <li key={id} data-open={open} data-complete={Boolean(complete)} title={label}>
                <span className={styles.gateSeal}><Icon name={complete ? 'check' : open ? 'unlock' : 'lock'} size={16} /></span>
                <span>Tòa {id}<span className={styles.srOnly}> · {label}</span></span>
              </li>
            );
          })}
        </ol>
        <dl className={styles.mainStats}>
          <div><dt>Chiến lực</dt><dd>{combatPower}</dd></div>
          <div><dt>Tổng Tu Vi</dt><dd>{number.format(totalExp || 0)} EXP</dd></div>
          <div><dt>Uẩn Tích</dt><dd>{number.format(cultivation?.storedExp || 0)} EXP</dd></div>
          <div><dt>Thần Linh Thái</dt><dd>{spiritCount}/5</dd></div>
          {rank && !String(combatPower).includes(rank) && <div className={styles.realmRank}><dt>Cảnh giới</dt><dd>{rank}</dd></div>}
        </dl>
      </section>

      <section>
        <h2>Tiến trình tu luyện</h2>
        {training ? (
          <div className={styles.training} data-training={soul ? 'soul' : 'training'}>
            <div className={styles.trainingHeading}>
              <div>
                <span>{soul ? 'Đang tích lũy Dị Tiên Lưu' : 'Đang Dưỡng Đạo'}</span>
                <p className={styles.trainingName}>Tòa {training.id} · {training.name}</p>
              </div>
              <strong>{percent}%</strong>
            </div>
            <progress value={progress} max={goal} aria-label={`Tiến độ ${training.name}`} />
            <p className={styles.trainingCaption}>
              {soul && <span>Hồn Ti</span>}
              <span>{number.format(progress)} / {number.format(goal)} EXP</span>
            </p>
          </div>
        ) : (
          <p>{spiritCount === 5 ? 'Đã hoàn thành cả năm Thần Linh Thái.' : openCount === 5
            ? 'Đã mở đủ năm Tàng Môn. Chưa chọn mục tiêu tu luyện.'
            : 'Chưa có Tàng Môn đang tích lũy EXP.'}</p>
        )}
      </section>

      <section>
        <h2>Hiệu quả và thuộc tính</h2>
        <dl className={styles.effectStats}>
          <div><dt>Lực Thiên Mệnh</dt><dd>{number.format(cultivation?.totalThienMenh || 0)} TM</dd></div>
          <div><dt>Tòa gắn Hỏa Lò</dt><dd>{activeFurnaces}/5</dd></div>
          {trainingEntry && <div className={styles.realmRank}><dt>Hệ của Tòa mục tiêu</dt><dd>{getDaoAnhElementType(trainingEntry.category).name}</dd></div>}
        </dl>
        <p className={styles.furnaceBonus}><strong>+{number.format(HOA_LO_SPEED_BONUS * 100)}%</strong> EXP Dưỡng Đạo tại Tòa gắn Hỏa Lò</p>
      </section>

      <section className={styles.actions} aria-label="Hành động">
        <div className={styles.actionButtons}>
          <button type="button" className={styles.atlasButton} onClick={() => setAtlasOpen(true)}>
            <Icon name="book" size={17} /> Linh Tàng Đồ Lục
          </button>
          <button type="button" onClick={onCustomize}>
            <Icon name="orb" size={17} /> Tùy chỉnh Bí Tàng
          </button>
        </div>
      </section>
      {cultivation?.realm === 'linh_tang' ? (
        <LinhTangDescent eligible={canDescendFromLinhTang(cultivation)} onDescend={onDescend}>
          {resetAction}
        </LinhTangDescent>
      ) : <footer className={styles.colophon}>{resetAction}</footer>}
      {atlasOpen && <LinhTangAtlas gates={gates} onClose={() => setAtlasOpen(false)} />}
    </article>
  );
}

const descentDestination = 'Nguyên Anh Ngũ Kiếp Đại Viên Mãn';

function LinhTangDescent({ eligible, onDescend, children }) {
  const dialogRef = useRef(null);
  const profileRef = useRef(null);
  const [error, setError] = useState('');

  const openConfirmation = () => {
    profileRef.current = getActiveProfile();
    setError('');
    dialogRef.current.showModal();
  };
  const confirm = () => {
    if (profileRef.current !== getActiveProfile()) {
      setError('Hồ sơ đã thay đổi. Hãy hủy và mở lại xác nhận.');
      return;
    }
    try {
      dialogRef.current.close();
      onDescend();
    } catch (err) {
      setError(err.message);
      dialogRef.current.showModal();
    }
  };

  return (
    <footer className={`${styles.colophon} ${styles.descentActions}`}>
      <button type="button" className={styles.descentButton} disabled={!eligible} onClick={openConfirmation}>
        Ngã Cảnh
      </button>
      {children}
      {createPortal(
        <dialog ref={dialogRef} className={styles.descentDialog} aria-labelledby="linh-tang-descent-title">
          <h2 id="linh-tang-descent-title">Xác nhận Ngã Cảnh</h2>
          <p>Trở về {descentDestination}. Toàn bộ Tàng Môn, Dưỡng Đạo, Hồn Ti và Thần Linh Thái hiện tại sẽ mất.</p>
          <p>Giữ 13 Đạo Anh và tài nguyên còn sở hữu. Thiên Mệnh đã tiêu hao sẽ không được hoàn trả.</p>
          <p>Cần tích lũy lại 100.000 EXP từ đầu để đột phá Linh Tàng.</p>
          {error && <p role="alert">{error}</p>}
          <div>
            <form method="dialog"><button autoFocus>Hủy</button></form>
            <button type="button" onClick={confirm}>Xác nhận Ngã Cảnh</button>
          </div>
        </dialog>,
        document.body,
      )}
    </footer>
  );
}

function LinhTangAtlas({ gates, onClose }) {
  const dialogRef = useRef(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialWorld);
  const filter = normalize(query.trim());
  const entries = catalog.filter(entry =>
    normalize(`${entry.worldName} ${getDaoAnhElementType(entry.category).name}`).includes(filter)
  );
  const active = entries.includes(selected) ? selected : entries[0];
  const gate = active && gates.find(gate => matchesSource(gate, active.sourceId));
  const category = active && getDaoAnhElementType(active.category);

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      dialog.close();
      trigger?.focus();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.atlas}
      aria-labelledby="linh-tang-atlas-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className={styles.atlasHeader}>
        <div>
          <h2 id="linh-tang-atlas-title">Linh Tàng Đồ Lục</h2>
          <p>{catalog.length} thế giới từ Mệnh Đăng và Vật Trấn Cung</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Đóng Đồ Lục" autoFocus>
          <Icon name="x" size={22} />
        </button>
      </header>
      <div className={styles.atlasContent}>
        <section className={styles.index} aria-label="Danh mục Bí Tàng">
          <label>
            <Icon name="search" size={17} />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm tên hoặc thuộc tính" aria-label="Tìm Bí Tàng" />
          </label>
          <ul>
            {entries.map(entry => (
              <li key={entry.sourceId}>
                <button type="button" onClick={() => setSelected(entry)} aria-pressed={active === entry}>
                  <img src={entry.artwork} alt="" loading="lazy" />
                  <span><strong>{entry.worldName}</strong><small>{getDaoAnhElementType(entry.category).name}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        {active ? (
          <article className={styles.exhibit} aria-label={active.worldName} data-attribute={active.category}>
            <div className={styles.worldFrame}>
              <img src={active.artwork} alt={`Thế giới ${active.worldName}`} />
            </div>
            <div className={styles.exhibitNotes}>
              <p className={styles.category}>{category.name}</p>
              <h3>{active.worldName}</h3>
              <p>{worldNotes[active.sourceId] || active.desc}</p>
              <dl>
                <div><dt>Nguồn</dt><dd>{active.sourceType === 'lamp' ? 'Mệnh Đăng' : 'Vật Trấn Cung'}</dd></div>
                <div><dt>Tàng Môn</dt><dd>{gate ? `Tòa ${gate.id} · ${gate.isGateOpen ? 'Đã mở' : 'Chưa mở'}` : 'Chưa an bài'}</dd></div>
              </dl>
            </div>
          </article>
        ) : <p className={styles.noResults} role="status">Không tìm thấy Bí Tàng phù hợp.</p>}
      </div>
    </dialog>,
    document.body
  );
}
