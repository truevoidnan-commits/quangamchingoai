import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../ui/Icon';
import { EXP_PER_THIEN_DAO, EXP_PER_DI_TIEN_LUU, HOA_LO_SPEED_BONUS, canDescendFromLinhTang, getActiveProfile } from '../../lib/cultivation';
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

export default function LinhTangOverview({ cultivation, combatPower, totalExp, onCustomize, onDescend }) {
  const [atlasOpen, setAtlasOpen] = useState(false);
  const gates = cultivation?.linhTangs || [];
  const openCount = gates.filter(gate => gate.isGateOpen).length;
  const spiritCount = gates.filter(gate => gate.type === 'than_tang' && gate.isThanLinhThai).length;
  const soul = gates.find(gate => gate.type === 'than_tang' && gate.isNurturingDiTienLuu && !gate.isThanLinhThai);
  const training = soul || gates.find(gate => gate.id === cultivation?.targetLinhTangIndex && gate.isInitialized && !gate.isGateOpen)
    || gates.find(gate => gate.isInitialized && !gate.isGateOpen);
  const goal = soul ? soul.maxDiTienLuuExp || EXP_PER_DI_TIEN_LUU : training?.maxExp || EXP_PER_THIEN_DAO;
  const progress = soul ? soul.diTienLuuExp || 0 : training?.exp || 0;
  const percent = Math.min(100, Math.max(0, Math.floor(progress / goal * 100)));
  const activeFurnaces = gates.filter(gate => cultivation?.assignedHuyenLo?.[gate.id]).length;
  const trainingEntry = training && catalog.find(entry => matchesSource(training, entry.sourceId));

  return (
    <div className={styles.overview}>
      <section>
        <h2><Icon name="planet" size={15} /> Tổng quan</h2>
        <div className={styles.overviewLead}>
          <div><strong>{openCount}<small> / 5</small></strong><span>Tàng Môn đã mở</span></div>
          <div className={styles.gateMarks} aria-hidden="true">
            {Array.from({ length: 5 }, (_, index) => (
              <span key={index} data-open={Boolean(gates.find(gate => gate.id === index + 1)?.isGateOpen)} />
            ))}
          </div>
        </div>
        <dl className={styles.mainStats}>
          <div><dt>Chiến lực</dt><dd>{combatPower}</dd></div>
          <div><dt>Tu vi</dt><dd>{number.format(totalExp)} EXP</dd></div>
          {cultivation?.storedExp > 0 && <div><dt>Uẩn Tích</dt><dd>{number.format(cultivation.storedExp)} EXP</dd></div>}
          <div><dt>Thần Linh Thái</dt><dd>{spiritCount}/5</dd></div>
          {spiritCount > 0 && <div><dt>Cảnh giới</dt><dd>{spiritCount === 5 ? 'Bán Bộ Uẩn Thần' : `Quy Hư ${spiritCount}`}</dd></div>}
        </dl>
      </section>
      <section>
        <h2><Icon name="bolt" size={15} /> Tiến trình tu luyện</h2>
        {training ? (
          <div className={styles.training}>
            <div className={styles.trainingHeading}>
              <div><span>{soul ? 'Dệt Hồn Ti' : 'Dưỡng Đạo'}</span><p className={styles.trainingName}>{training.name}</p></div>
              <strong>{percent}%</strong>
            </div>
            <progress value={progress} max={goal} aria-label={`Tiến độ ${training.name}`} />
            <p className={styles.trainingCaption}>{number.format(progress)} / {number.format(goal)} EXP</p>
          </div>
        ) : <p>Chưa có Tòa đang tích lũy EXP.</p>}
      </section>
      <section>
        <h2><Icon name="sparkle" size={15} /> Hiệu quả và thuộc tính</h2>
        <dl className={styles.effectStats}>
          <div><dt>Lực Thiên Mệnh</dt><dd>{number.format(cultivation?.totalThienMenh || 0)} TM</dd></div>
          <div><dt>Thiên Đạo Phôi</dt><dd>{number.format(cultivation?.inventoryThienDaoPhoi || 0)}</dd></div>
          <div><dt>Tòa gắn Hỏa Lò</dt><dd>{activeFurnaces}/5</dd></div>
          {trainingEntry && <div><dt>Hệ của Tòa đang dưỡng</dt><dd>{getDaoAnhElementType(trainingEntry.category).name}</dd></div>}
        </dl>
        <p className={styles.furnaceBonus}><strong>+{number.format(HOA_LO_SPEED_BONUS * 100)}%</strong><span>EXP Dưỡng Đạo tại Tòa gắn Hỏa Lò</span></p>
      </section>
      <section className={styles.actions}>
        <h2><Icon name="orb" size={15} /> Hành động</h2>
        <div className={styles.actionButtons}>
          <button type="button" className={styles.atlasButton} onClick={() => setAtlasOpen(true)}>
            <Icon name="book" size={17} /> Linh Tàng Đồ Lục
          </button>
          <button type="button" onClick={onCustomize}>
            <Icon name="orb" size={17} /> Tùy chỉnh Bí Tàng
          </button>
        </div>
      </section>
      {cultivation?.realm === 'linh_tang' && <LinhTangDescent eligible={canDescendFromLinhTang(cultivation)} onDescend={onDescend} />}
      {atlasOpen && <LinhTangAtlas gates={gates} onClose={() => setAtlasOpen(false)} />}
    </div>
  );
}

const descentDestination = 'Nguyên Anh Ngũ Kiếp Đại Viên Mãn';

function LinhTangDescent({ eligible, onDescend }) {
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
    <section className={styles.descentCard}>
      <h2><Icon name="shield" size={15} /> Ngã Cảnh</h2>
      <dl className={styles.effectStats}>
        <div><dt>Hiện tại</dt><dd>Linh Tàng Kỳ</dd></div>
        <div><dt>Sau Ngã Cảnh</dt><dd>{descentDestination}</dd></div>
      </dl>
      <p>Thành quả Linh Tàng bị đặt lại. Giữ 13 Đạo Anh và tài nguyên còn sở hữu.</p>
      {!eligible && <p>Cần đủ 13 Đạo Anh Ngũ Kiếp Đại Viên Mãn.</p>}
      <button type="button" disabled={!eligible} onClick={openConfirmation}>Ngã Cảnh</button>
      {createPortal(
        <dialog ref={dialogRef} className={styles.descentDialog} aria-labelledby="linh-tang-descent-title">
          <h2 id="linh-tang-descent-title">Xác nhận Ngã Cảnh</h2>
          <p>Trở về {descentDestination}. Toàn bộ Tàng Môn, Dưỡng Đạo, Hồn Ti và Thần Linh Thái hiện tại sẽ mất.</p>
          <p>Giữ 13 Đạo Anh và tài nguyên còn sở hữu. Thiên Mệnh và Thiên Đạo Phôi đã tiêu hao sẽ không được hoàn trả.</p>
          <p>Cần tích lũy lại 100.000 EXP từ đầu để đột phá Linh Tàng.</p>
          {error && <p role="alert">{error}</p>}
          <div>
            <form method="dialog"><button autoFocus>Hủy</button></form>
            <button type="button" onClick={confirm}>Xác nhận Ngã Cảnh</button>
          </div>
        </dialog>,
        document.body,
      )}
    </section>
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
