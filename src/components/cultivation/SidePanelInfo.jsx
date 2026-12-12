import Icon, { toIconKey, GlyphIcon } from '../ui/Icon';
import styles from './SidePanelInfo.module.css';
import thanhLongSeal from '../../assets/images/cultivation-folios/thanh-long.webp';
import chuTuocSeal from '../../assets/images/cultivation-folios/chu-tuoc.webp';
import bachHoSeal from '../../assets/images/cultivation-folios/bach-ho.webp';
import huyenVuSeal from '../../assets/images/cultivation-folios/huyen-vu.webp';
import React, { useState, useEffect } from 'react';
import { useCultivationContext } from '../../context/CultivationContext';
import {
  getActiveProfile,
  TRUC_CO_KHIEU_THRESHOLDS,
  NGUNG_KHI_THRESHOLDS,
  HAI_SON_QUYET_LAYERS,
  HOA_HAI_KINH_LAYERS,
  getExpForPhapKhieuIndex,
  LIFE_LAMPS,
  LAMP_TIERS,
  SUPPRESSING_ARTIFACTS,
  getCombatPowerDisplay,
  isAllItemsCollected,
  EXP_FOR_LINH_TANG_BREAKTHROUGH,
  getLinhTangBreakthroughExp,
  isLinhTangBreakthroughTraining
} from '../../lib/cultivation';
import { useNavigate } from 'react-router-dom';
import { findDaoAnhDefinition } from '../../lib/daoAnhData';
import DaoAnhToLinhTangModal from './DaoAnhToLinhTangModal';
import LinhTangOverview from './LinhTangOverview';
import { KimDanSidebar } from './KimDanPalaces';

const beastSeals = {
  thanh_long: thanhLongSeal,
  chu_tuoc: chuTuocSeal,
  bach_ho: bachHoSeal,
  huyen_vu: huyenVuSeal,
};

export default function SidePanelInfo({ setTribulationModalData, setBreakthroughModalData, kimPalace, onOpenKimPalace, onOpenKimAtlas }) {
  const navigate = useNavigate();
  const {
    cultivation,
    selectedNode,
    absorbLamp,
    unlockNextPhapKhieu,
    khaiKhieu,
    attempt121Breakthrough,
    breakthroughToTrucCo,
    breakthroughToKimDan,
    breakthroughToLinhTang,
    descendFromLinhTang,
    assignDaoAnhToLinhTang,
    activateKimDanTrialV2,
    endKimDanTrialV2,
    thangCung,
    manifestDaoAnh,
    injectThienMenh,
    attemptTribulationAll,
    resetCultivation,
    activeRealmView,
    setActiveRealmView,
    activeMeridian,
    setActiveMeridian,
    anchorArtifactToPalace,
    setNgungKhiPath,
    galleryModalOpen,
    setGalleryModalOpen,
    setDaoAnhStrategy,
    setSwapModalPalace,
    dropDaoAnhKiep
  } = useCultivationContext();

  const [activeModal, setActiveModal] = useState(null); // 'lamps' | 'artifacts' | 'inventory' | null
  const [ngungKhiPanelTab, setNgungKhiPanelTab] = useState(cultivation?.ngungKhiActivePath || 'the');

  useEffect(() => {
    if (cultivation?.ngungKhiActivePath) {
      setNgungKhiPanelTab(cultivation.ngungKhiActivePath);
    }
  }, [cultivation?.ngungKhiActivePath]);

  const currentRealm = cultivation?.realm || 'truc_co';
  const realm = activeRealmView || currentRealm;
  const exp = cultivation?.totalExp || cultivation?.expCurrentRealm || 0;
  const openedCount = cultivation?.phapKhieu !== undefined ? cultivation.phapKhieu : 0;
  const is121Unlocked = cultivation?.has121st || false;
  const absorbedLamps = cultivation?.absorbedLamps || [];
  const maxLamps = is121Unlocked ? 5 : 4;
  const isKimDanTrial = cultivation?.isKimDanTrialV2 || false;
  const palaceAnchors = cultivation?.palaceAnchors || {};
  const isNguyenAnhStage = currentRealm === 'gia_anh' || currentRealm === 'nguyen_anh' || currentRealm === 'linh_tang';
  const isFullItems = isAllItemsCollected(cultivation);

  // Chế độ Tinh Đồ: 'luc_dai' (6 Chòm sao gốc) hoặc 'tu_tuong' (Tứ Tượng Thần Thú)
  const [constelMode, setConstelMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('truc_co_visual_mode');
      if (saved) return saved;
      return window.location.port === '3000' ? 'tu_tuong' : 'luc_dai';
    }
    return 'luc_dai';
  });

  const [isLinhTangModalOpen, setIsLinhTangModalOpen] = useState(false);

  const handleConfirmBreakthroughLinhTang = (selectedIds) => {
    try {
      if (realm === 'linh_tang') {
        const linhTangs = cultivation?.linhTangs || [];
        selectedIds.forEach((daId, idx) => {
          const slotNum = idx + 1;
          const tang = linhTangs.find(t => t.id === slotNum);
          if (tang && !tang.isGateOpen && daId && tang.sourceDaoAnhId !== daId) {
            if (assignDaoAnhToLinhTang) {
              assignDaoAnhToLinhTang(slotNum, daId);
            }
          }
        });
      } else {
        if (breakthroughToLinhTang) {
          const res = breakthroughToLinhTang(selectedIds);
          if (res?.breakthrough && setBreakthroughModalData) {
            setBreakthroughModalData(res.breakthrough);
          }
          if (setActiveRealmView) setActiveRealmView('linh_tang');
        }
      }
    } catch (e) {
      alert(e.message || 'Không thể cập nhật Đạo Anh.');
    }
  };

  const isTuTuong = constelMode === 'tu_tuong';

  useEffect(() => {
    const handleModeChange = (e) => {
      if (e.detail && (e.detail === 'tu_tuong' || e.detail === 'luc_dai')) {
        setConstelMode(e.detail);
      }
    };
    window.addEventListener('truc_co_mode_change', handleModeChange);
    return () => window.removeEventListener('truc_co_mode_change', handleModeChange);
  }, []);

  // Tứ Tượng Thần Thú (4 Chòm Thần Thú Trúc Cơ - 30 Khiếu Mỗi Thú)
  const thanhLongCount = Math.min(30, Math.max(0, openedCount));
  const chuTuocCount = Math.min(30, Math.max(0, openedCount - 30));
  const bachHoCount = Math.min(30, Math.max(0, openedCount - 60));
  const huyenVuCount = Math.min(30, Math.max(0, openedCount - 90));

  // Lục Đại Tinh Tọa Gốc (6 Chòm Sao Trúc Cơ)
  const kimNguuCount = Math.min(28, Math.max(0, openedCount));
  const boCapCount = Math.min(22, Math.max(0, openedCount - 28));
  const nhanMaCount = Math.min(21, Math.max(0, openedCount - 50));
  const suTuCount = Math.min(20, Math.max(0, openedCount - 71));
  const bachDuongCount = Math.min(15, Math.max(0, openedCount - 91));
  const thienBinhCount = Math.min(14, Math.max(0, openedCount - 106));

  // Ngưng Khí Dual Path Variables
  const theExp = cultivation?.ngungKhiTheExp !== undefined ? cultivation.ngungKhiTheExp : (exp || 0);
  const phapExp = cultivation?.ngungKhiPhapExp !== undefined ? cultivation.ngungKhiPhapExp : (exp || 0);
  const activePath = cultivation?.ngungKhiActivePath || ngungKhiPanelTab || 'the';

  let theLvl = 1;
  for (let lvl = 10; lvl >= 1; lvl--) {
    if (theExp >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
      theLvl = lvl;
      break;
    }
  }
  const isTheMax = theExp >= 4500;
  const theStartExp = NGUNG_KHI_THRESHOLDS[theLvl - 1] || 0;
  const theTargetExp = NGUNG_KHI_THRESHOLDS[theLvl] || 4500;
  const theCost = theTargetExp - theStartExp;
  const theProg = isTheMax ? theCost : Math.max(0, Math.min(theCost, theExp - theStartExp));
  const thePercent = isTheMax ? 100 : Math.min(100, Math.round((theProg / theCost) * 100 * 10) / 10);
  const hasTiger = theLvl >= 7;

  let phapLvl = 1;
  for (let lvl = 10; lvl >= 1; lvl--) {
    if (phapExp >= (NGUNG_KHI_THRESHOLDS[lvl - 1] || 0)) {
      phapLvl = lvl;
      break;
    }
  }
  const isPhapMax = phapExp >= 4500;
  const phapStartExp = NGUNG_KHI_THRESHOLDS[phapLvl - 1] || 0;
  const phapTargetExp = NGUNG_KHI_THRESHOLDS[phapLvl] || 4500;
  const phapCost = phapTargetExp - phapStartExp;
  const phapProg = isPhapMax ? phapCost : Math.max(0, Math.min(phapCost, phapExp - phapStartExp));
  const phapPercent = isPhapMax ? 100 : Math.min(100, Math.round((phapProg / phapCost) * 100 * 10) / 10);
  const hasWhale = phapLvl >= 7;

  const isBothMax = isTheMax && isPhapMax;
  const canBreakthrough = isTheMax || isPhapMax;

  // Next Node Info
  const nextIndex = openedCount + 1;
  const isMax120 = openedCount >= 120;
  const prevCumulative = TRUC_CO_KHIEU_THRESHOLDS[openedCount] || 0;
  const nextCumulative = TRUC_CO_KHIEU_THRESHOLDS[nextIndex] || 0;
  const nextNodeCost = getExpForPhapKhieuIndex(nextIndex);
  const currentRealmExp = cultivation?.expCurrentRealm !== undefined ? cultivation.expCurrentRealm : 0;
  const currentKhieuExp = Math.max(0, currentRealmExp - prevCumulative);
  const canUnlockNext = !isMax120 && currentRealmExp >= nextCumulative;
  const khieuProgressPercent = nextNodeCost > 0
    ? Math.min(100, Math.floor((Math.min(nextNodeCost, currentKhieuExp) / nextNodeCost) * 100))
    : 0;

  const getNodeElement = (idx) => {
    if (idx <= 20) return 'Kim';
    if (idx <= 40) return 'Hỏa';
    if (idx <= 60) return 'Hỏa';
    if (idx <= 80) return 'Kim';
    if (idx <= 100) return 'Mộc';
    if (idx <= 120) return 'Thủy';
    return 'Hỗn Nguyên';
  };

  const currentDisplayNode = selectedNode || {
    index: isMax120 ? 120 : nextIndex,
    name: isMax120 ? '✦ Trúc Cơ Đại Viên Mãn' : `Pháp Khiếu #${nextIndex} (Kế Tiếp)`,
    category: 'Đạo Cơ Kinh Lạc',
    element: getNodeElement(isMax120 ? 120 : nextIndex),
    color: 'var(--color-kim)',
    cost: nextNodeCost
  };

  // Tính chuẩn xác Chiến Lực theo Cảnh Giới THỰC TẾ của nhân vật (currentRealm)
  const calculatedCombatPower = getCombatPowerDisplay(cultivation);

  // 1. KHAI MỞ KHIẾU TIẾP THEO
  const handleKhaiKhieu = () => {
    if (canUnlockNext) {
      try {
        const fn = unlockNextPhapKhieu || khaiKhieu;
        if (fn) fn();
      } catch (err) {
        alert(err.message || 'Chưa thể xung kích khiếu!');
      }
    }
  };

  // 3. TẢN TU VI (RESET)
  const handleTanTuVi = () => {
    const isConfirmed = window.confirm(
      '[HÓA PHÀM] TẢN ĐI TOÀN BỘ TU VI (HÓA PHÀM TRÙNG TU):\n\n' +
      '• Toàn bộ Pháp Khiếu, Mệnh Đăng, Thiên Cung và Đạo Cơ sẽ bị XÓA SẠCH!\n' +
      '• Đạo hữu sẽ quay trở lại làm Phàm Nhân ở tầng Ngưng Khí sơ khai để tu luyện lại từ đầu.\n\n' +
      'Đạo hữu có chắc chắn muốn Tản Tu Vi không?'
    );
    if (isConfirmed) {
      resetCultivation();
    }
  };

  return (
    <div className={`side-panel-info ${styles.sidePanelRoot}`} data-folio={realm}>

      {/* ========================================================
          KHỐI THÔNG TIN TIÊN ĐẠO THỐNG NHẤT (3 CHỈ SỐ: TU VI - CHIẾN LỰC - TIÊN TINH CĂN GIỮA)
         ======================================================== */}
      {realm !== 'linh_tang' && realm !== 'kim_dan' && <div className={styles.register}>
        {/* TẦNG 1: CHIẾN LỰC TỐI THƯỢNG (DÀNH TOÀN BỘ BỀ NGANG, KHÔNG BAO GIỜ BỊ CẮT CHỮ) */}
        <div className={styles.registerLead}>
          <div className={styles.registerLabel}>
            <Icon name="sword" size={14} />
            <span>
              Chiến lực
            </span>
          </div>
          <span className={styles.registerNumber}>
            {calculatedCombatPower}
          </span>
        </div>

        {/* TẦNG 2: TU VI & BẢO HIỂM / UẨN TÍCH (2 CỘT RỘNG RÃI, CÂN ĐỐI) */}
        <div className={styles.columns}>
          {/* Tu Vi */}
          <div>
            <span className={styles.registerLabel}>
              Tu Vi
            </span>
            <span className={styles.registerNumber}>
              {exp.toLocaleString()} EXP
            </span>
          </div>


          {/* Bảo Hiểm / Uẩn Tích / Thiên Mệnh */}
          <div>
            <span className={styles.registerLabel}>
              {(cultivation?.storedExp || 0) > 0
                ? 'Uẩn Tích'
                : (isNguyenAnhStage
                  ? 'Thiên Mệnh'
                  : 'Bảo hiểm')}
            </span>
            <span className={styles.registerNumber}>
              {(cultivation?.storedExp || 0) > 0
                ? `+${(cultivation.storedExp).toLocaleString()}`
                : (isNguyenAnhStage
                  ? `${(cultivation?.totalThienMenh || 0).toLocaleString()} TM`
                  : (isFullItems ? 'VIÊN MÃN' : `${cultivation?.pityReadingCycles || 0}/45`))}
            </span>
          </div>
        </div>
      </div>}

      {/* ========================================================
          1. NGƯNG KHÍ VIEW — HAI CON ĐƯỜNG: LUYỆN THỂ & PHÁP TU & SONG TU
         ======================================================== */}
      {realm === 'ngung_khi' && (
        <div className={styles.folioStack}>
            {/* TAB SELECTOR CÔNG PHÁP NGƯNG KHÍ */}
            <div className={styles.bookmarks}>
              <button
                onClick={() => {
                  setNgungKhiPanelTab('the');
                  if (setNgungKhiPath) setNgungKhiPath('the');
                }}
                className={styles.bookmark} aria-pressed={ngungKhiPanelTab === 'the'} data-mark="the"
              >
                Hải Sơn Quyết
              </button>

              <button
                onClick={() => {
                  setNgungKhiPanelTab('phap');
                  if (setNgungKhiPath) setNgungKhiPath('phap');
                }}
                className={styles.bookmark} aria-pressed={ngungKhiPanelTab === 'phap'} data-mark="phap"
              >
                Hóa Hải Kinh
              </button>
            </div>

            {/* TRẠNG THÁI ĐANG TU LUYỆN */}
            <div className={styles.readingPath}>
              <span>Đang nạp tu vi khi đọc:</span>
              <span className={styles.pathValue}>

                {activePath === 'the' ? 'Hải Sơn Quyết' : 'Hóa Hải Kinh'}
              </span>
            </div>

            {/* TAB 1: LUYỆN THỂ — HẢI SƠN QUYẾT */}
            {ngungKhiPanelTab === 'the' && (
              <div className={styles.methodPage} data-method="the">
                {/* THẺ TỔNG QUAN HẢI SƠN QUYẾT */}
                <div className={styles.methodOverview}>
                  <div className={styles.methodFrontispiece}>
                    <h2 className={styles.display}>
                      Hải Sơn Quyết
                    </h2>
                    <span className={styles.levelSlip}>
                      {isTheMax ? '10 tầng viên mãn' : `Tầng ${theLvl}/10`}
                    </span>
                  </div>

                  <div className={styles.columns}>
                    <div>
                      <div className={styles.registerLabel}>Khí huyết</div>
                      <div className={styles.registerNumber}>
                        {HAI_SON_QUYET_LAYERS[theLvl - 1]?.desc || '1 Hổ Khí Huyết'}
                      </div>
                    </div>
                    <div>
                      <div className={styles.registerLabel}>EXP khí huyết</div>
                      <div className={styles.registerNumber}>
                        {theExp.toLocaleString()} / 4,500 EXP
                      </div>
                    </div>
                  </div>

                  {/* Thanh Tiến Độ */}
                  <div>
                    <div className={styles.readout}>
                      <span>Tiến độ Tầng {theLvl}:</span>
                      <strong>
                        {isTheMax ? '4,500/4,500 EXP (100%)' : `${theProg.toLocaleString()}/${theCost.toLocaleString()} EXP (${thePercent}%)`}
                      </strong>
                    </div>
                    <div className={styles.track}>
                      <div className={styles.fill} style={{ width: `${thePercent}%` }} />
                    </div>
                    {hasTiger && (
                      <div className={styles.annotation}>
                        Dị tượng đã mở: <strong style={{ color: '#d9a441' }}>Huyết Hổ Hóa Hình (Khí Huyết Hóa Ảnh)</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* BẢNG 10 TẦNG HẢI SƠN QUYẾT */}
                <div className={styles.roadmapCard}>
                  <div className={styles.roadmapHeader}>
                    Lộ trình Hải Sơn Quyết (1 Hổ đến 1 Bạt)
                  </div>
                  <div className={styles.roadmapGrid}>
                    {HAI_SON_QUYET_LAYERS.map((layer) => {
                      const isReached = theExp >= layer.target;
                      const isCurrent = !isReached && (layer.level === 1 || theExp >= NGUNG_KHI_THRESHOLDS[layer.level - 1]);
                      const cleanName = (layer.name || '').replace(/\s*\([^)]*\)/g, '').trim();
                      const hasMax = (layer.name || '').includes('Viên Mãn');
                      return (
                        <div
                          key={layer.level}
                          aria-current={isCurrent ? "step" : undefined}
                          data-stage={isReached ? "reached" : isCurrent ? "current" : "locked"}
                          className={styles.roadmapCell}
                        >
                          <span
                            className={styles.tierBadge}
                          >
                            T{layer.level}
                          </span>
                          <div className={styles.cellContent}>
                            <div
                              className={styles.cellTitle}

                              title={layer.name}
                            >
                              {cleanName}
                            </div>
                            <div className={styles.cellMetaRow}>
                              {hasMax && <span className={styles.metaChip}>Đại Viên Mãn</span>}
                              {layer.hasPhantom && <span className={styles.metaChip}>Hổ Ảnh</span>}
                              <span className={styles.cellExp}>{layer.target.toLocaleString()} EXP</span>
                            </div>
                          </div>
                          <span className={styles.cellStatusIcon}>
                            {isReached ? (
                              <Icon name="check" size={13} style={{ color: '#d9a441' }} />
                            ) : isCurrent ? (
                              <Icon name="bolt" size={13} style={{ color: '#e8743b' }} />
                            ) : (
                              <Icon name="lock" size={12} style={{ color: '#475569' }} />
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: PHÁP TU — HÓA HẢI KINH */}
            {ngungKhiPanelTab === 'phap' && (
              <div className={styles.methodPage} data-method="phap">
                {/* THẺ TỔNG QUAN HÓA HẢI KINH */}
                <div className={styles.methodOverview}>
                  <div className={styles.methodFrontispiece}>
                    <h2 className={styles.display}>
                      Hóa Hải Kinh
                    </h2>
                    <span className={styles.levelSlip}>
                      {isPhapMax ? '10 tầng viên mãn' : `Tầng ${phapLvl}/10`}
                    </span>
                  </div>

                  <div className={styles.columns}>
                    <div>
                      <div className={styles.registerLabel}>Linh lực</div>
                      <div className={styles.registerNumber}>
                        {HOA_HAI_KINH_LAYERS[phapLvl - 1]?.desc || '1 Lãng Linh Khí'}
                      </div>
                    </div>
                    <div>
                      <div className={styles.registerLabel}>EXP linh lực</div>
                      <div className={styles.registerNumber}>
                        {phapExp.toLocaleString()} / 4,500 EXP
                      </div>
                    </div>
                  </div>

                  {/* Thanh Tiến Độ */}
                  <div>
                    <div className={styles.readout}>
                      <span>Tiến độ Tầng {phapLvl}:</span>
                      <strong>
                        {isPhapMax ? '4,500/4,500 EXP (100%)' : `${phapProg.toLocaleString()}/${phapCost.toLocaleString()} EXP (${phapPercent}%)`}
                      </strong>
                    </div>
                    <div className={styles.track}>
                      <div className={styles.fill} style={{ width: `${phapPercent}%` }} />
                    </div>
                    {hasWhale && (
                      <div className={styles.annotation}>
                        Dị tượng đã mở: <strong style={{ color: '#5fb8c4' }}>Cấm Hải Long Kình (Linh Hải Hóa Kình)</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* BẢNG 10 TẦNG HÓA HẢI KINH */}
                <div className={styles.roadmapCard}>
                  <div className={styles.roadmapHeader}>
                    Lộ trình Hóa Hải Kinh (1 LÃNG ĐẾN 1 CẤM HẢI)
                  </div>
                  <div className={styles.roadmapGrid}>
                    {HOA_HAI_KINH_LAYERS.map((layer) => {
                      const isReached = phapExp >= layer.target;
                      const isCurrent = !isReached && (layer.level === 1 || phapExp >= NGUNG_KHI_THRESHOLDS[layer.level - 1]);
                      const cleanName = (layer.name || '').replace(/\s*\([^)]*\)/g, '').trim();
                      const hasMax = (layer.name || '').includes('Viên Mãn');
                      return (
                        <div
                          key={layer.level}
                          aria-current={isCurrent ? "step" : undefined}
                          data-stage={isReached ? "reached" : isCurrent ? "current" : "locked"}
                          className={styles.roadmapCell}
                        >
                          <span
                            className={styles.tierBadge}
                          >
                            T{layer.level}
                          </span>
                          <div className={styles.cellContent}>
                            <div
                              className={styles.cellTitle}

                              title={layer.name}
                            >
                              {cleanName}
                            </div>
                            <div className={styles.cellMetaRow}>
                              {hasMax && <span className={styles.metaChip}>Viên Mãn</span>}
                              {layer.hasPhantom && <span className={styles.metaChip}>Kình Ảnh</span>}
                              <span className={styles.cellExp}>{layer.target.toLocaleString()} EXP</span>
                            </div>
                          </div>
                          <span className={styles.cellStatusIcon}>
                            {isReached ? (
                              <Icon name="check" size={13} style={{ color: '#5fb8c4' }} />
                            ) : isCurrent ? (
                              <Icon name="bolt" size={13} style={{ color: '#38bdf8' }} />
                            ) : (
                              <Icon name="lock" size={12} style={{ color: '#475569' }} />
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* NÚT ĐỘT PHÁ TRÚC CƠ THÔNG MINH */}
            {canBreakthrough ? (
              <div className={styles.breakthroughContainer}>
                <button
                  type="button"
                  className={styles.ritualAction}
                  onClick={() => {
                    try {
                      breakthroughToTrucCo();
                      setActiveRealmView('truc_co');
                    } catch (e) {
                      alert(e.message || 'Chưa đủ tu vi đột phá Trúc Cơ!');
                    }
                  }}
                  id="btn-breakthrough-truc-co"
                  aria-label="Đột phá Trúc Cơ"
                >
                  <div className={styles.breakthroughMainTitle}>
                    <Icon name="flame" size={18} />
                    <span>Đột Phá Trúc Cơ</span>
                  </div>
                  <div className={styles.breakthroughSubtitleChip}>
                    {isBothMax
                      ? 'Thể Pháp Song Tu Viên Mãn'
                      : isTheMax
                      ? 'Hải Sơn Quyết Viên Mãn'
                      : 'Hóa Hải Kinh Viên Mãn'}
                  </div>
                </button>

                {isBothMax ? (
                  <div className={styles.breakthroughNoteCard}>
                    <Icon name="sparkles" size={15} style={{ color: '#fef08a', flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong>Thể Pháp Song Tuyệt</strong>: Giảm 15% Tu Vi mở 120 Pháp Khiếu + Tăng 20% Tốc độ tu luyện vĩnh viễn!
                    </div>
                  </div>
                ) : (
                  <div className={styles.breakthroughNoteCard}>
                    <Icon name="info" size={15} style={{ color: '#38bdf8', flexShrink: 0, marginTop: 1 }} />
                    <div>
                      Gợi ý: Đạo hữu có thể tu luyện nốt nhánh còn lại lên 10 tầng để nhận đại đặc quyền <strong>Thể Pháp Song Tuyệt</strong> trước khi Trúc Cơ!
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className={styles.breakthroughLockedCard}>
                <Icon name="lock" size={14} style={{ color: '#64748b', flexShrink: 0 }} />
                <span>
                  Cần tích lũy đủ <strong>4,500 EXP (10 Tầng Viên Mãn)</strong> ở Hải Sơn Quyết hoặc Hóa Hải Kinh để mở khóa Đột Phá Trúc Cơ!
                </span>
              </div>
            )}
          </div>
        )}

      {/* ========================================================
          2. TRÚC CƠ VIEW
         ======================================================== */}
      {realm === 'truc_co' && (
        <div className={styles.folioStack}>
          {/* Card Thông Tin Khiếu Hiện Tại / Kế Tiếp */}
          <div className={styles.foundationOverview}>
            <div className={styles.foundationFrontispiece}>
              <h2 className={styles.display}>Ngũ Hành Đạo Cơ</h2>
            </div>
            <div className={styles.foundationName}>
              <span>
                {currentDisplayNode.name}
              </span>
              <span>
                {currentDisplayNode.category}
              </span>
            </div>

            <div className={styles.columns}>
              <div>
                <div className={styles.registerLabel}>Ngũ hành</div>
                <div className={styles.registerNumber}>
                  {currentDisplayNode.element === 'Kim' ? 'Canh Kim' :
                   currentDisplayNode.element === 'Mộc' ? 'Ất Mộc' :
                   currentDisplayNode.element === 'Thủy' ? 'Quý Thủy' :
                   currentDisplayNode.element === 'Hỏa' ? 'Bính Hỏa' :
                   currentDisplayNode.element === 'Thổ' ? 'Mậu Thổ' :
                   currentDisplayNode.element || 'Đạo Cơ'}
                </div>
              </div>
              <div>
                <div className={styles.registerLabel}>Tu Vi cần</div>
                <div className={styles.registerNumber}>
                  {currentDisplayNode.cost ? `${currentDisplayNode.cost.toLocaleString()} EXP` : 'Đã Mở ✓'}
                </div>
              </div>
            </div>

            {/* Thanh tiến độ nạp linh lực từng Pháp Khiếu */}
            {!isMax120 && (
              <div style={{ marginTop: 4 }}>
                <div className={styles.readout}>
                  <span>Tiến độ nạp linh lực:</span>
                  <strong style={{ color: canUnlockNext ? 'var(--color-kim)' : 'var(--accent-cyan-bright, #22c3f0)' }}>
                    {Math.min(nextNodeCost, currentKhieuExp)}/{nextNodeCost} EXP ({khieuProgressPercent}%)
                  </strong>
                </div>
                <div className={styles.track}>
                  <div className={styles.fill} style={{ width: `${khieuProgressPercent}%` }} />
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', width: '100%' }}>
            {!isMax120 ? (
              <button
                onClick={handleKhaiKhieu}
                disabled={!canUnlockNext}
                className={styles.primaryAction}
              >
                <span><Icon name="bolt" size={14} /></span>
                <span>{canUnlockNext ? `XUNG KÍCH KHAI MỞ KHIẾU #${nextIndex}` : `CHƯA ĐỦ TU VI ĐỂ XUNG KÍCH KHIẾU #${nextIndex}`}</span>
              </button>
            ) : (
              !is121Unlocked && (
                <button
                  onClick={() => {
                    try {
                      const fn = attempt121Breakthrough;
                      if (fn) {
                        const res = fn();
                        if (res && res.message) {
                          alert(res.message);
                        }
                      }
                    } catch (e) {
                      alert(e.message || 'Chưa thể xung kích Cực Cảnh Sinh Tử!');
                    }
                  }}
                  className={styles.secondaryAction} style={{ flex: 1.5 }}
                >
                  <span><Icon name="bolt" size={14} /></span>
                  <span>{cultivation?.hasEverUnlocked121 ? 'TÁI KHAI PHÁP KHIẾU 121' : 'XUNG KÍCH CỰC CẢNH SINH TỬ'}</span>
                </button>
              )
            )}
          </div>

          {/* Đột Phá Kim Đan */}
          {openedCount >= 30 && (
            <button
              onClick={() => {
                try {
                  breakthroughToKimDan();
                  setActiveRealmView('kim_dan');
                } catch (e) {
                  alert(e.message || 'Chưa đủ điều kiện Đột Phá Kim Đan!');
                }
              }}
              className={styles.ritualAction}
            >
              <span><Icon name="sparkle" size={14} /></span>
              <span>Đột Phá Kim Đan Cảnh</span>
            </button>
          )}

          <div className={styles.foundationTools}>
            {/* Tế Đàn Mệnh Đăng (Dẫn đến Tàng Bảo Điện) */}
            <button
              onClick={() => navigate('/sanctum')}
              className={styles.secondaryAction}
            >
              <span className={styles.actionText}>
                <span><Icon name="lantern" size={14} /></span>
                <span>Tế Đàn Mệnh Đăng</span>
              </span>
              <span className={styles.annotation}>
                {absorbedLamps.length}/{maxLamps} Mệnh Đăng
              </span>
            </button>

            {/* NÚT CHUYỂN ĐỔI CHẾ ĐỘ TINH ĐỒ (LỤC ĐẠI TINH TỌA <-> TỨ TƯỢNG THẦN THÚ) */}
            <button
              onClick={() => {
                const next = isTuTuong ? 'luc_dai' : 'tu_tuong';
                setConstelMode(next);
                if (typeof window !== 'undefined') {
                  localStorage.setItem('truc_co_visual_mode', next);
                  window.dispatchEvent(new CustomEvent('truc_co_mode_change', { detail: next }));
                }
              }}
              className={styles.arraySwitch} aria-pressed={isTuTuong}
            >
              <span className={styles.actionText}>
                <span><Icon name={isTuTuong ? "dragon" : "planet"} size={16} /></span>
                <span>{isTuTuong ? 'Tứ Tượng Thần Thú' : 'Lục Đại Tinh Tọa'}</span>
              </span>
              <span className={styles.switchLabel}>
                Đổi trận
              </span>
            </button>
          </div>

          {/* Khối Lục Đại Tinh Tọa */}
          <div className={styles.arrayIndex} data-four-beasts={isTuTuong || undefined}>
            <div className={styles.readout}>
              <span className={styles.rubric}>
                {isTuTuong ? 'Tứ Tượng Thần Thú (120 khiếu)' : 'Lục Đại Tinh Tọa (120 khiếu)'}
              </span>
              <span className={styles.arrayCount}>
                {openedCount}/120
              </span>
            </div>

            {(isTuTuong ? [
              { id: 'all', name: 'Toàn Bộ Tinh Đồ', count: openedCount, total: 120, color: 'var(--accent-cyan-bright, #22c3f0)' },
              { id: 'thanh_long', name: 'Đông Phương Thanh Long', count: thanhLongCount, total: 30, color: '#22c55e' },
              { id: 'chu_tuoc', name: 'Nam Phương Chu Tước', count: chuTuocCount, total: 30, color: '#f97316' },
              { id: 'bach_ho', name: 'Tây Phương Bạch Hổ', count: bachHoCount, total: 30, color: '#f8fafc' },
              { id: 'huyen_vu', name: 'Bắc Phương Huyền Vũ', count: huyenVuCount, total: 30, color: '#38bdf8' }
            ] : [
              { id: 'all', name: 'Toàn Bộ Tinh Đồ', count: openedCount, total: 120, color: 'var(--accent-cyan-bright, #22c3f0)' },
              { id: 'kim_nguu', name: 'Kim Ngưu (Taurus)', count: kimNguuCount, total: 28, color: '#fbbf24' },
              { id: 'bo_cap', name: 'Bọ Cạp (Scorpio)', count: boCapCount, total: 22, color: '#f87171' },
              { id: 'nhan_ma', name: 'Nhân Mã (Sagittarius)', count: nhanMaCount, total: 21, color: '#fb923c' },
              { id: 'su_tu', name: 'Sư Tử (Leo)', count: suTuCount, total: 20, color: '#facc15' },
              { id: 'bach_duong', name: 'Bạch Dương (Aries)', count: bachDuongCount, total: 15, color: '#4ade80' },
              { id: 'thien_binh', name: 'Thiên Bình (Libra)', count: thienBinhCount, total: 14, color: '#38bdf8' }
            ]).map(constel => {
              const isAct = activeMeridian === constel.id;
              const isCompleted = constel.count === constel.total;

              return (
                <button
                  key={constel.id}
                  onClick={() => setActiveMeridian(activeMeridian === constel.id ? 'all' : constel.id)}
                  className={styles.arrayEntry} aria-pressed={isAct} data-complete={isCompleted || undefined} data-constellation={constel.id}
                >
                  <span className={styles.beastName}>
                    {beastSeals[constel.id] && <img className={styles.beastSeal} src={beastSeals[constel.id]} alt="" width="36" height="36" />}
                    <span>{constel.name}</span>
                  </span>
                  <span className={styles.arrayCount}>
                    {constel.count}/{constel.total} {isCompleted ? '✦' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================
          3. KIM ĐAN VIEW
         ======================================================== */}
      {realm === 'kim_dan' && (
        <KimDanSidebar
          cultivation={cultivation}
          selected={kimPalace}
          onSelect={onOpenKimPalace}
          onAtlas={onOpenKimAtlas}
          onReset={handleTanTuVi}
          onRead={() => navigate('/library')}
          onManifest={() => {
            if (manifestDaoAnh()) setActiveRealmView('nguyen_anh');
          }}
        />
      )}{/* ========================================================
          4. NGUYÊN ANH / GIẢ ANH VIEW
         ======================================================== */}
      {(realm === 'nguyen_anh' || realm === 'gia_anh') && (() => {
        const daoAnhs = cultivation?.daoAnhs || [];
        const isAll5Kiep = daoAnhs.length > 0 && daoAnhs.every(d => (d.currentKiep || 0) >= 5);

        if (isAll5Kiep) {
          const isTraining = realm === 'nguyen_anh' && isLinhTangBreakthroughTraining(cultivation);
          const breakthroughExp = getLinhTangBreakthroughExp(cultivation);
          const missingExp = EXP_FOR_LINH_TANG_BREAKTHROUGH - breakthroughExp;
          const isReady = isTraining && missingExp === 0;
          const percent = Math.floor(breakthroughExp * 100 / EXP_FOR_LINH_TANG_BREAKTHROUGH);
          const expFormatter = new Intl.NumberFormat('vi-VN');
          return (
            <div className={styles.folioStack}>
              {/* Thẻ Trạng Thái Nguyên Anh Đại Viên Mãn */}
              <div className={styles.soulOverview}>
                <div className={styles.soulFrontispiece}>
                  <div className={styles.soulHeading}>
                    <div>
                      <div className={styles.folioCaption}>
                        Cảnh giới đỉnh phong
                      </div>
                      <h2 className={styles.display}>
                        Nguyên Anh Đại Viên Mãn
                      </h2>
                    </div>
                  </div>
                  <span className={styles.tribulationSeal}>
                    5/5 Kiếp
                  </span>
                </div>

                <div className={styles.annotation}>
                  Toàn bộ <strong>{daoAnhs.length} Đạo Anh</strong> đã vượt qua Ngũ Kiếp. {isTraining
                    ? 'Đọc truyện để tích lũy EXP đột phá Linh Tàng. EXP vượt mốc chuyển vào Uẩn Tích Bình Cảnh.'
                    : 'Cần đủ 13 Đạo Anh Ngũ Kiếp Đại Viên Mãn ở cảnh giới Nguyên Anh để bắt đầu tích lũy.'}
                </div>

                <div className={styles.readout}>
                  <span>Uẩn Tích Bình Cảnh:</span>
                  <strong className={styles.registerNumber}>
                    +{(cultivation?.storedExp || 0).toLocaleString()} Tu Vi
                  </strong>
                </div>
              </div>

              {isTraining && (
                <section className={styles.breakthroughTraining} aria-labelledby="linh-tang-breakthrough-heading">
                  <h3 id="linh-tang-breakthrough-heading">Tích lũy đột phá Linh Tàng</h3>
                  <div className={styles.breakthroughNumbers}>
                    <span>{expFormatter.format(breakthroughExp)} / {expFormatter.format(EXP_FOR_LINH_TANG_BREAKTHROUGH)} EXP</span>
                    <strong>{percent}%</strong>
                  </div>
                  <progress aria-labelledby="linh-tang-breakthrough-heading" value={breakthroughExp} max={EXP_FOR_LINH_TANG_BREAKTHROUGH} />
                  {!isReady && <p id="linh-tang-breakthrough-requirement">Còn thiếu {expFormatter.format(missingExp)} EXP đọc truyện để đột phá.</p>}
                </section>
              )}

              {/* Nút Hành Động Khi Đạt Đại Viên Mãn */}
              <div className={styles.soulActions}>
                {/* 1. NÚT ĐỘT PHÁ LINH TÀNG NỔI BẬT HÀNG ĐẦU */}
                <button
                  type="button"
                  disabled={!isReady}
                  aria-describedby={isTraining && !isReady ? 'linh-tang-breakthrough-requirement' : undefined}
                  onClick={() => setIsLinhTangModalOpen(true)}

                  title={isReady ? 'Chọn 5 Đạo Anh để đúc Bí Tàng' : 'Cần đủ điều kiện tích lũy đột phá Linh Tàng'}
                  className={styles.ritualAction}
                >
                  <Icon name="shield" size={18} />
                  <span>Đột Phá Linh Tàng</span>
                </button>

                {/* 3. Đạo Anh Đồ Lục */}
                <button
                  onClick={() => {
                    if (setGalleryModalOpen) setGalleryModalOpen(true);
                  }}
                  className={styles.secondaryAction}
                  title="Mở Đạo Anh Đồ Lục"
                >
                  <span><Icon name="scroll" size={14} /> Đạo Anh Đồ Lục</span>
                </button>
              </div>
            </div>
          );
        }

        const activeDaoAnhs = daoAnhs.filter(d => (d.currentKiep || 0) < 5);
        const activeCount = activeDaoAnhs.length;
        const currentTargetId = cultivation?.currentTargetDaoAnhId;
        let targetDa = activeDaoAnhs.find(d => d.id === currentTargetId);
        if (!targetDa && activeDaoAnhs.length > 0) {
          targetDa = activeDaoAnhs.find(d => (d.currentExp || 0) < (d.maxExp || 5000)) || activeDaoAnhs[0];
        }

        const targetDef = targetDa ? findDaoAnhDefinition(targetDa, cultivation) : null;
        const targetName = targetDef?.name || targetDa?.name || 'Đạo Anh';
        const targetKiep = targetDa?.currentKiep || 0;
        const targetMaxExp = targetDa?.maxExp || 5000;
        const targetCurExp = targetDa?.currentExp || 0;
        const targetPercent = Math.min(100, Math.floor((targetCurExp / targetMaxExp) * 100));

        const readyCount = activeDaoAnhs.filter(d => (d.currentExp || 0) >= Math.floor((d.maxExp || 5000) * 0.8)).length;
        const firstKiep = activeCount > 0 ? (activeDaoAnhs[0]?.currentKiep || 0) : 0;
        const minKiep = activeCount > 0 ? Math.min(...activeDaoAnhs.map(d => d.currentKiep || 0)) : 0;
        const isSameKiep = activeCount > 0 && activeDaoAnhs.every(d => (d.currentKiep || 0) === firstKiep);
        const allReady = activeCount > 0 && readyCount === activeCount;
        const canDropKiep = targetDa && targetKiep > minKiep;

        return (
          <div className={styles.folioStack}>
            {/* Thẻ Trực Quan: Tiến Độ Linh Lực & Nghênh Kiếp */}
            <div className={styles.soulOverview}>
              <div className={styles.soulFrontispiece}>
                <span className={styles.kiepSeal} aria-hidden="true">
                  <small>KIẾP</small>{['I', 'II', 'III', 'IV', 'V'][targetKiep]}
                </span>
                <div className={styles.soulHeading}>
                  <div>
                    <div className={styles.folioCaption}>
                      Đạo Anh đang nạp
                    </div>
                    <h2 className={styles.display}>
                      {targetName}
                    </h2>
                  </div>
                </div>
                <span className={styles.levelSlip}>
                  {targetPercent >= 100 ? 'Viên Mãn' : (targetPercent >= 80 ? 'Sẵn Sàng' : `${targetPercent}%`)}
                </span>
              </div>

              {/* Progress Bar của Đạo Anh đang nạp */}
              <div style={{ marginBottom: 12 }}>
                <div className={styles.readout}>
                  <span>Tiến Độ Kiếp {targetKiep + 1} </span>
                  <strong>{targetCurExp.toLocaleString()} / {targetMaxExp.toLocaleString()} EXP</strong>
                </div>
                <div className={styles.kiepPath} aria-hidden="true">
                  {[1, 2, 3, 4, 5].map(kiep => (
                    <span key={kiep} data-current={kiep === targetKiep + 1}>
                      <b style={{ width: `${kiep <= targetKiep ? 100 : kiep === targetKiep + 1 ? targetPercent : 0}%` }} />
                    </span>
                  ))}
                </div>
              </div>

              {targetDa && !targetDa.fromLamp && ['kim_dan', 'gia_anh', 'nguyen_anh'].includes(realm) && (
                <button
                  onClick={() => {
                    const maxThienCung = cultivation?.maxThienCung || 13;
                    let targetIdx = (maxThienCung - 1) - (targetDa.palaceIndex !== undefined ? targetDa.palaceIndex : 0);
                    if (targetDa.artifactId && cultivation?.palaceAnchors) {
                      const found = Object.entries(cultivation.palaceAnchors).find(([p, a]) => {
                        return typeof a === 'string' ? a === targetDa.artifactId : a?.id === targetDa.artifactId;
                      });
                      if (found) targetIdx = Number(found[0]);
                    }
                    if (setSwapModalPalace) setSwapModalPalace(targetIdx);
                  }}
                  className={styles.secondaryAction}
                >
                  <Icon name="swap" size={14} /> ĐỔI VẬT TRẤN ÁP
                </button>
              )}

              {canDropKiep && (
                <button
                  onClick={() => {
                    try {
                      if (dropDaoAnhKiep) {
                        dropDaoAnhKiep(targetDa.id);
                      }
                    } catch (e) {
                      alert(e.message || 'Không thể đánh rơi kiếp');
                    }
                  }}
                  className={styles.dangerAction}
                >
                  <span><Icon name="arrow-down" size={14} /> ĐÁNH RƠI VỀ KIẾP {minKiep + 1}</span>
                </button>
              )}

              <dl className={styles.trialLedger}>
                <div><dt>Sẵn Sàng Độ Kiếp</dt><dd>{readyCount} / {activeCount} Đạo Anh</dd></div>
                <div data-ready={allReady && isSameKiep}><dt>Vạn Kiếp Tề Thăng</dt>
                  <dd>{allReady && isSameKiep ? 'Sẵn Sàng' : !isSameKiep ? 'Lệch Cấp Kiếp' : `Thiếu ${activeCount - readyCount} Đạo Anh`}</dd>
                </div>
              </dl>
            </div>

            {/* Action Buttons Group */}
            <div className={styles.soulActions}>
              {/* 2. Vạn Kiếp Tề Thăng */}
              <button
                onClick={() => {
                  try {
                    const res = attemptTribulationAll();
                    if (res) {
                      if (setTribulationModalData) {
                        setTribulationModalData({
                          isSuccess: res.isSuccess !== undefined ? res.isSuccess : (res.totalCount > 0),
                          tribulationName: 'Vạn Kiếp Tề Thăng',
                          daoAnhName: `Toàn Bộ ${cultivation?.daoAnhs?.length || 0} Đạo Anh`,
                          element: 'Thiên Cơ Lôi Kiếp',
                          message: res.message,
                          successChance: 100,
                        });
                      } else if (res.message) {
                        alert(res.message);
                      }
                    }
                  } catch (e) {
                    alert(e.message || 'Không thể độ kiếp');
                  }
                }}
                className={styles.ritualAction}
              >
                <span><Icon name="crown" size={14} /> VẠN KIẾP TỀ THĂNG</span>
              </button>

              {/* 3. Đạo Anh Đồ Lục */}
              <button
                onClick={() => {
                  if (setGalleryModalOpen) setGalleryModalOpen(true);
                }}
                className={styles.secondaryAction}
                title="Mở Đạo Anh Đồ Lục"
              >
                <span><Icon name="scroll" size={14} /> Đạo Anh Đồ Lục</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* ========================================================
          4. LINH TÀNG VIEW IN SIDE PANEL
         ======================================================== */}
      {realm === 'linh_tang' && (
        <LinhTangOverview
          cultivation={cultivation}
          combatPower={calculatedCombatPower}
          totalExp={exp}
          onCustomize={() => setIsLinhTangModalOpen(true)}
          onReset={handleTanTuVi}
          onDescend={() => {
            descendFromLinhTang();
            setActiveRealmView(null);
          }}
        />
      )}

      {/* ========================================================
          5. NÚT TẢN TU VI (HÓA PHÀM TRÙNG TU)
         ======================================================== */}
      {realm !== 'kim_dan' && realm !== 'linh_tang' && (
        <div className={styles.resetColophon}>
          <button
            onClick={handleTanTuVi}
            className={styles.dangerAction}
            title="Xóa sạch tu vi, quay về phàm nhân để tu luyện lại từ đầu"
          >
            <span><Icon name="skull" size={14} /> Tản Tu Vi</span>
          </button>
        </div>
      )}

      {/* MODAL TUYỂN CHỌN 5 ĐẠO ANH HÓA 5 BÍ TÀNG */}
      <DaoAnhToLinhTangModal
        isOpen={isLinhTangModalOpen}
        onClose={() => setIsLinhTangModalOpen(false)}
        daoAnhs={cultivation?.daoAnhs || []}
        currentLinhTangs={cultivation?.linhTangs || []}
        onConfirm={handleConfirmBreakthroughLinhTang}
        mode={realm === 'linh_tang' ? 'reassign' : 'breakthrough'}
      />

    </div>
  );
}
