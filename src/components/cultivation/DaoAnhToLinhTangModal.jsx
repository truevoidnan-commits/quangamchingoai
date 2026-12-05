import Icon from '../ui/Icon';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import styles from './DaoAnhToLinhTangModal.module.css';
import { 
  getProminentDaoAnhs, 
  getLinhTangNameFromDaoAnh 
} from '../../lib/cultivation';
import { 
  THAN_PHAM_AI_ICONS, 
  LAMP_THAN_PHAM_AI_ICONS 
} from '../../lib/artifactIcons';

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

const TIER_LABELS = {
  than_pham: 'Thần Phẩm',
  THAN_PHAM: 'Thần Phẩm',
  tien_pham: 'Tiên Phẩm',
  TIEN_PHAM: 'Tiên Phẩm',
  cuc_pham: 'Cực Phẩm',
  CUC_PHAM: 'Cực Phẩm',
  thuong_pham: 'Thượng Phẩm',
  THUONG_PHAM: 'Thượng Phẩm',
  trung_pham: 'Trung Phẩm',
  TRUNG_PHAM: 'Trung Phẩm',
  ha_pham: 'Hạ Phẩm',
  HA_PHAM: 'Hạ Phẩm',
};

const TIER_COLORS = {
  than_pham: '#f0a99e',
  tien_pham: '#ecc085',
  cuc_pham: '#e2cc86',
  thuong_pham: '#c8b3e1',
  trung_pham: '#a2c8dc',
  ha_pham: '#a9d6bc',
};

export default function DaoAnhToLinhTangModal({
  isOpen,
  onClose,
  daoAnhs = [],
  currentLinhTangs = [],
  onConfirm,
  mode = 'breakthrough' // 'breakthrough' | 'reassign'
}) {
  const [selectedIds, setSelectedIds] = useState([null, null, null, null, null]);
  const [activeSlot, setActiveSlot] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unassigned' | 'assigned'
  const modalRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Khởi tạo lựa chọn ban đầu
  useLayoutEffect(() => {
    if (!isOpen) return;

    // 1. Nếu đang ở mode reassign và đã có linhTangs
    if (mode === 'reassign' && currentLinhTangs && currentLinhTangs.length >= 5) {
      const initial = currentLinhTangs.slice(0, 5).map(t => t.sourceDaoAnhId || null);
      setSelectedIds(initial);
      const firstEmpty = initial.findIndex(id => !id);
      const firstEditable = currentLinhTangs.findIndex(tang => !tang.isGateOpen);
      setActiveSlot(firstEmpty !== -1 ? firstEmpty : Math.max(0, firstEditable));
      return;
    }

    // 2. Mặc định: Gợi ý trước 5 Đạo Anh nổi bật nhất nhưng cho phép người dùng tùy ý chọn lại
    const top5 = getProminentDaoAnhs(daoAnhs, 5);
    const initial = [null, null, null, null, null];
    top5.forEach((da, idx) => {
      if (idx < 5) initial[idx] = da.id;
    });
    setSelectedIds(initial);
    setActiveSlot(0);
  }, [isOpen, daoAnhs, currentLinhTangs, mode]);

  // Phím Escape đóng modal
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    const dialog = modalRef.current;
    dialog.querySelector('button')?.focus();
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
      }
      if (e.key === 'Tab') {
        const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
          .filter(control => control.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (!dialog.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previous?.focus();
    };
  }, [isOpen]);

  const isSlotLocked = index => mode === 'reassign' && Boolean(currentLinhTangs[index]?.isGateOpen);
  const removeSlot = index => {
    if (isSlotLocked(index)) return;
    setSelectedIds(ids => ids.map((id, slot) => slot === index ? null : id));
    setActiveSlot(index);
  };

  // Helper lấy ảnh đại diện của Đạo Anh
  const getDaoAnhArt = (da) => {
    if (!da) return '';
    if (da.lampId && LAMP_THAN_PHAM_AI_ICONS[da.lampId]) {
      return LAMP_THAN_PHAM_AI_ICONS[da.lampId];
    }
    if (da.artifactId && THAN_PHAM_AI_ICONS[da.artifactId]) {
      return THAN_PHAM_AI_ICONS[da.artifactId];
    }
    const nameLower = (da.name || '').toLowerCase();
    if (nameLower.includes('thiên đạo')) return LAMP_THAN_PHAM_AI_ICONS['thien_dao_chi_ton'] || '';
    if (nameLower.includes('thời không')) return LAMP_THAN_PHAM_AI_ICONS['khoi_nguyen_thoi_khong'] || '';
    if (nameLower.includes('hoàng tuyền') || nameLower.includes('bỉ ngạn')) return LAMP_THAN_PHAM_AI_ICONS['hoang_tuyen_bi_ngan'] || '';
    if (nameLower.includes('đế kiếm')) return THAN_PHAM_AI_ICONS['de_kiem'] || '';
    if (nameLower.includes('luân hồi')) return THAN_PHAM_AI_ICONS['tam_sinh_luan_hoi_an'] || '';
    if (nameLower.includes('hỗn độn')) return THAN_PHAM_AI_ICONS['am_duong_hon_don_nguyen_can'] || '';
    if (nameLower.includes('hồng mông')) return LAMP_THAN_PHAM_AI_ICONS['hong_mong_bat_diet'] || '';
    if (nameLower.includes('tạo hóa')) return THAN_PHAM_AI_ICONS['tao_hoa_ngoc_diep'] || '';
    if (nameLower.includes('kiếm')) return THAN_PHAM_AI_ICONS['de_kiem'] || THAN_PHAM_AI_ICONS['thao_tu_kiem_quyet'] || '';
    return THAN_PHAM_AI_ICONS['tam_sinh_luan_hoi_an'] || '';
  };

  // Chọn hoặc bỏ chọn một Đạo Anh
  const handleToggleDaoAnh = (da) => {
    const existingIndex = selectedIds.indexOf(da.id);

    // Nếu đã được chọn -> Bỏ chọn khỏi vị trí đó
    if (existingIndex !== -1) {
      removeSlot(existingIndex);
      return;
    }

    // Nếu chưa được chọn -> Gán vào slot đang active hoặc slot trống đầu tiên
    let targetSlot = activeSlot;
    if (selectedIds[targetSlot] !== null || isSlotLocked(targetSlot)) {
      const firstEmpty = selectedIds.findIndex((id, index) => id === null && !isSlotLocked(index));
      if (firstEmpty !== -1) {
        targetSlot = firstEmpty;
      }
    }

    if (isSlotLocked(targetSlot)) {
      return;
    }

    const next = [...selectedIds];
    next[targetSlot] = da.id;
    setSelectedIds(next);

    // Tự động nhảy sang slot trống kế tiếp
    const nextEmpty = next.findIndex((id, idx) => id === null && !isSlotLocked(idx));
    if (nextEmpty !== -1) {
      setActiveSlot(nextEmpty);
    }
  };

  // Gợi ý Top 5 mạnh nhất
  const handleAutoSelectTop5 = () => {
    const lockedIds = selectedIds.filter((id, index) => id && isSlotLocked(index));
    const suggestions = getProminentDaoAnhs(daoAnhs.filter(da => !lockedIds.includes(da.id)), 5);
    setSelectedIds(selectedIds.map((id, index) => isSlotLocked(index) ? id : suggestions.shift()?.id ?? null));
  };

  // Xóa trắng lựa chọn
  const handleClearAll = () => {
    const next = selectedIds.map((id, idx) => {
      if (isSlotLocked(idx)) return id;
      return null;
    });
    setSelectedIds(next);
    const firstEmpty = next.findIndex(id => !id);
    setActiveSlot(firstEmpty !== -1 ? firstEmpty : 0);
  };

  // Lọc danh sách Đạo Anh kho
  const filteredDaoAnhs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return daoAnhs.filter(da => {
      const isAssigned = selectedIds.includes(da.id);
      if (statusFilter === 'assigned' && !isAssigned) return false;
      if (statusFilter === 'unassigned' && isAssigned) return false;

      if (!q) return true;
      const nameMatch = (da.name || '').toLowerCase().includes(q);
      const tierMatch = (TIER_LABELS[da.tier] || '').toLowerCase().includes(q);
      return nameMatch || tierMatch;
    });
  }, [daoAnhs, selectedIds, statusFilter, searchQuery]);

  const assignedCount = selectedIds.filter(Boolean).length;
  const isReady = assignedCount === 5;

  const handleConfirm = () => {
    if (!isReady) return;
    if (onConfirm) onConfirm(selectedIds);
    if (onClose) onClose();
  };


  if (!isOpen) return null;

  const activeDaoAnh = daoAnhs.find(da => da.id === selectedIds[activeSlot]);

  return createPortal(
    <div className={styles.modalOverlay} onClick={onClose}>
      <div
        ref={modalRef}
        className={styles.modalCard}
        onClick={event => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-modal-title"
      >
        <header className={styles.modalHeader}>
          <div>
            <h2 id="assign-modal-title" className={styles.modalTitle}>Thiết lập Bí Tàng</h2>
            <p className={styles.modalSubtitle}>Chọn Đạo Anh cho 5 Tàng Môn.</p>
          </div>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Đóng bảng chọn">
            <Icon name="x" size={20} />
          </button>
        </header>

        <div className={styles.modalBody}>
          <section className={styles.slotsSection} aria-label="Năm vị trí Bí Tàng">
            <div className={styles.sectionHeading}>
              <h3>Năm Tàng Môn</h3>
              <span role="status">{assignedCount}/5 đã chọn</span>
            </div>
            <div className={styles.slotsGrid}>
              {selectedIds.map((id, index) => {
                const da = daoAnhs.find(item => item.id === id);
                const locked = isSlotLocked(index);
                const roman = ROMAN_NUMERALS[index];
                const name = da ? getLinhTangNameFromDaoAnh(da, index) + ' Bí Tàng' : 'Chưa an bài';

                return (
                  <div key={roman} className={styles.slot} data-active={index === activeSlot} data-locked={locked}>
                    <button
                      type="button"
                      className={styles.slotBtn}
                      aria-pressed={index === activeSlot}
                      aria-label={`Tòa ${roman} — ${name}${locked ? ', đã mở cổng' : ''}`}
                      onClick={() => setActiveSlot(index)}
                    >
                      <span className={styles.slotNumber}>{roman}</span>
                      <TreasuryThumbnail art={getDaoAnhArt(da)} fallback={da ? 'orb' : 'plus'} />
                      <span className={styles.slotDescription}>
                        <strong>{name}</strong>
                        {da && <small>{locked ? 'Đã mở cổng' : da.name}</small>}
                      </span>
                      {locked && <span className={styles.slotLock}><Icon name="lock" size={13} /></span>}
                    </button>
                    {da && !locked && (
                      <button type="button" className={styles.removeBtn} onClick={() => removeSlot(index)} aria-label={`Gỡ ${da.name} khỏi Tòa ${roman}`}>
                        <Icon name="x" size={15} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className={styles.activeMobile}>
              <div>
                <strong>Tòa {ROMAN_NUMERALS[activeSlot]} · {activeDaoAnh ? getLinhTangNameFromDaoAnh(activeDaoAnh, activeSlot) + ' Bí Tàng' : 'Chưa an bài'}</strong>
                {activeDaoAnh && <small>{isSlotLocked(activeSlot) ? 'Đã mở cổng' : activeDaoAnh.name}</small>}
              </div>
              {activeDaoAnh && !isSlotLocked(activeSlot) && (
                <button type="button" className={styles.clearActionBtn} onClick={() => removeSlot(activeSlot)}>Gỡ</button>
              )}
            </div>

            <div className={styles.slotsActions}>
              <button type="button" className={styles.quickActionBtn} onClick={handleAutoSelectTop5}>
                <Icon name="bolt" size={15} /> Gợi ý mạnh nhất
              </button>
              <button type="button" className={styles.clearActionBtn} onClick={handleClearAll}>
                <Icon name="trash" size={15} /> Xóa hết
              </button>
            </div>
          </section>

          <section className={styles.repoSection} aria-label="Danh sách Đạo Anh">
            <div className={styles.sectionHeading}>
              <h3>Danh sách Đạo Anh</h3>
              <span>{daoAnhs.length} Đạo Anh</span>
            </div>
            <div className={styles.repoToolbar}>
              <div className={styles.searchBox}>
                <Icon name="search" size={17} />
                <input
                  type="search"
                  placeholder="Tìm theo tên hoặc phẩm cấp"
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  aria-label="Tìm kiếm Đạo Anh"
                />
                {searchQuery && (
                  <button type="button" className={styles.closeBtn} onClick={() => setSearchQuery('')} aria-label="Xóa tìm kiếm">
                    <Icon name="x" size={16} />
                  </button>
                )}
              </div>
              <div className={styles.filters} aria-label="Lọc trạng thái">
                {[
                  ['all', 'Tất cả', daoAnhs.length],
                  ['unassigned', 'Chưa gán', daoAnhs.filter(da => !selectedIds.includes(da.id)).length],
                  ['assigned', 'Đã gán', daoAnhs.filter(da => selectedIds.includes(da.id)).length],
                ].map(([value, label, count]) => (
                  <button type="button" key={value} aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.daoAnhList}>
              {filteredDaoAnhs.length ? filteredDaoAnhs.map(da => {
                const assignedSlot = selectedIds.indexOf(da.id);
                const assigned = assignedSlot !== -1;
                const locked = assigned && isSlotLocked(assignedSlot);
                return (
                  <button
                    key={da.id}
                    type="button"
                    className={styles.repoCard}
                    aria-pressed={assigned}
                    disabled={locked}
                    onClick={() => handleToggleDaoAnh(da)}
                  >
                    <TreasuryThumbnail art={getDaoAnhArt(da)} fallback="orb" />
                    <span className={styles.repoInfo}>
                      <strong>{da.name}</strong>
                      <small>
                        <span style={{ color: TIER_COLORS[da.tier?.toLowerCase()] || '#acbcc1' }}>{TIER_LABELS[da.tier] || 'Thần Phẩm'}</span>
                        <span>Kiếp {da.currentKiep || 5}/5</span>
                      </small>
                    </span>
                    <span className={styles.repoStatus}>
                      <Icon name={locked ? 'lock' : assigned ? 'check' : 'plus'} size={15} />
                      {assigned ? `Tòa ${ROMAN_NUMERALS[assignedSlot]}` : 'Chưa gán'}
                    </span>
                  </button>
                );
              }) : <p className={styles.emptyRepoState} role="status">Không tìm thấy Đạo Anh phù hợp.</p>}
            </div>
          </section>
        </div>

        <footer className={styles.modalFooter}>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>Hủy bỏ</button>
          <button type="button" className={styles.confirmBtn} onClick={handleConfirm} disabled={!isReady}>
            {mode === 'reassign' ? 'Xác nhận thiết lập' : 'Xác nhận đột phá'}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

function TreasuryThumbnail({ art, fallback }) {
  return (
    <span className={styles.thumbnail} aria-hidden="true">
      {art ? <img src={art} alt="" /> : <Icon name={fallback} size={17} />}
    </span>
  );
}
