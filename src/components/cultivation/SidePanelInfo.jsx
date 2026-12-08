import Icon, { toIconKey, GlyphIcon } from '../ui/Icon';
import styles from './SidePanelInfo.module.css';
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
    <div className={`side-panel-info ${styles.sidePanelRoot}`}>
      
      {/* ========================================================
          KHỐI THÔNG TIN TIÊN ĐẠO THỐNG NHẤT (3 CHỈ SỐ: TU VI - CHIẾN LỰC - TIÊN TINH CĂN GIỮA)
         ======================================================== */}
      {realm !== 'linh_tang' && realm !== 'kim_dan' && <div style={{
        background: 'linear-gradient(135deg, rgba(16, 25, 39, 0.95) 0%, rgba(10, 16, 26, 0.98) 100%)',
        border: '1px solid rgba(255, 204, 0, 0.35)',
        borderRadius: 14,
        padding: '11px 14px',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.6), inset 0 0 15px rgba(255, 204, 0, 0.06)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        marginBottom: 14
      }}>
        {/* TẦNG 1: CHIẾN LỰC TỐI THƯỢNG (DÀNH TOÀN BỘ BỀ NGANG, KHÔNG BAO GIỜ BỊ CẮT CHỮ) */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: 8,
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Icon name="sword" size={13} style={{ color: "#38bdf8" }} />
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.2, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              CHIẾN LỰC
            </span>
          </div>
          <span style={{
            fontFamily: 'var(--font-serif)',
            fontSize: 13.5,
            fontWeight: 800,
            color: 'var(--accent-cyan-bright, #22c3f0)',
            textShadow: '0 0 10px rgba(34, 195, 240, 0.35)',
            letterSpacing: '0.3px',
            whiteSpace: 'nowrap'
          }}>
            {calculatedCombatPower}
          </span>
        </div>

        {/* TẦNG 2: TU VI & BẢO HIỂM / UẨN TÍCH (2 CỘT RỘNG RÃI, CÂN ĐỐI) */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          {/* Tu Vi */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 1, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              TU VI
            </span>
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: 13, fontWeight: 800, color: 'var(--color-kim)', whiteSpace: 'nowrap' }}>
              {exp.toLocaleString()} EXP
            </span>
          </div>

          <div style={{ width: 1, height: 22, background: 'rgba(255, 255, 255, 0.1)', flexShrink: 0 }} />

          {/* Bảo Hiểm / Uẩn Tích / Thiên Mệnh */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end', textAlign: 'right' }}>
            <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 1, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {(cultivation?.storedExp || 0) > 0 
                ? 'UẨN TÍCH' 
                : (isNguyenAnhStage 
                  ? 'THIÊN MỆNH' 
                  : 'BẢO HIỂM')}
            </span>
            <span style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 13,
              fontWeight: 800,
              color: (cultivation?.storedExp || 0) > 0 
                ? '#f59e0b' 
                : (isNguyenAnhStage 
                  ? '#38bdf8' 
                  : (isFullItems ? '#4ade80' : '#ef4444')),
              whiteSpace: 'nowrap'
            }}>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* TAB SELECTOR CÔNG PHÁP NGƯNG KHÍ */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 6,
              padding: 4,
              borderRadius: 12,
              background: 'rgba(12, 16, 24, 0.88)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(12px)'
            }}>
              <button
                onClick={() => {
                  setNgungKhiPanelTab('the');
                  if (setNgungKhiPath) setNgungKhiPath('the');
                }}
                style={{
                  padding: '7px 8px',
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: 'serif',
                  letterSpacing: '0.04em',
                  border: ngungKhiPanelTab === 'the' ? '1px solid rgba(217, 164, 65, 0.55)' : '1px solid transparent',
                  cursor: 'pointer',
                  background: ngungKhiPanelTab === 'the' ? 'rgba(155, 34, 38, 0.28)' : 'transparent',
                  color: ngungKhiPanelTab === 'the' ? '#e9d8c4' : '#94a3b8',
                  boxShadow: ngungKhiPanelTab === 'the' ? '0 0 12px rgba(217, 164, 65, 0.15)' : 'none',
                  transition: 'all 0.2s ease'
                }}
              >
                Hải Sơn Quyết
              </button>

              <button
                onClick={() => {
                  setNgungKhiPanelTab('phap');
                  if (setNgungKhiPath) setNgungKhiPath('phap');
                }}
                style={{
                  padding: '7px 8px',
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: 'serif',
                  letterSpacing: '0.04em',
                  border: ngungKhiPanelTab === 'phap' ? '1px solid rgba(95, 184, 196, 0.55)' : '1px solid transparent',
                  cursor: 'pointer',
                  background: ngungKhiPanelTab === 'phap' ? 'rgba(28, 78, 107, 0.32)' : 'transparent',
                  color: ngungKhiPanelTab === 'phap' ? '#cfe9ee' : '#94a3b8',
                  boxShadow: ngungKhiPanelTab === 'phap' ? '0 0 12px rgba(95, 184, 196, 0.15)' : 'none',
                  transition: 'all 0.2s ease'
                }}
              >
                Hóa Hải Kinh
              </button>
            </div>

            {/* TRẠNG THÁI ĐANG TU LUYỆN */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 12px',
              borderRadius: 8,
              background: 'rgba(12, 16, 24, 0.75)',
              border: `1px solid ${ngungKhiPanelTab === 'the' ? 'rgba(217, 164, 65, 0.25)' : 'rgba(95, 184, 196, 0.25)'}`,
              fontSize: 10.5
            }}>
              <span style={{ color: '#94a3b8' }}>Đang nạp tu vi khi đọc:</span>
              <span style={{
                fontWeight: 700,
                color: activePath === 'the' ? '#d9a441' : '#5fb8c4',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                fontFamily: 'serif'
              }}>
                <span style={{
                  width: 4,
                  height: 4,
                  borderRadius: '50%',
                  background: activePath === 'the' ? '#e8743b' : '#5fb8c4',
                  boxShadow: `0 0 6px ${activePath === 'the' ? '#e8743b' : '#5fb8c4'}`
                }} />
                {activePath === 'the' ? 'Hải Sơn Quyết' : 'Hóa Hải Kinh'}
              </span>
            </div>

            {/* TAB 1: LUYỆN THỂ — HẢI SƠN QUYẾT */}
            {ngungKhiPanelTab === 'the' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* THẺ TỔNG QUAN HẢI SƠN QUYẾT */}
                <div style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, rgba(26, 10, 12, 0.94) 0%, rgba(14, 5, 7, 0.98) 100%)',
                  border: '1px solid rgba(217, 164, 65, 0.35)',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.5)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#d9a441', fontFamily: 'serif', letterSpacing: '0.06em' }}>
                      HẢI SƠN QUYẾT (LUYỆN THỂ)
                    </span>
                    <span style={{
                      fontSize: 9.5,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 6,
                      background: 'rgba(217, 164, 65, 0.15)',
                      border: '1px solid rgba(217, 164, 65, 0.5)',
                      color: '#d9a441',
                      letterSpacing: '0.04em'
                    }}>
                      {isTheMax ? '10 TẦNG VIÊN MÃN' : `TẦNG ${theLvl}/10`}
                    </span>
                  </div>

                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                    background: 'rgba(0, 0, 0, 0.4)',
                    padding: '7px 9px',
                    borderRadius: 8,
                    border: '1px solid rgba(255, 255, 255, 0.04)'
                  }}>
                    <div>
                      <div style={{ fontSize: 8.5, color: '#94a3b8', letterSpacing: '0.04em' }}>KHÍ HUYẾT</div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#e9d8c4', marginTop: 1, fontFamily: 'serif' }}>
                        {HAI_SON_QUYET_LAYERS[theLvl - 1]?.desc || '1 Hổ Khí Huyết'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 8.5, color: '#94a3b8', letterSpacing: '0.04em' }}>EXP KHÍ HUYẾT</div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#d9a441', marginTop: 1 }}>
                        {theExp.toLocaleString()} / 4,500 EXP
                      </div>
                    </div>
                  </div>

                  {/* Thanh Tiến Độ */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#cbd5e1', marginBottom: 4 }}>
                      <span>Tiến độ Tầng {theLvl}:</span>
                      <strong style={{ color: '#e8743b' }}>
                        {isTheMax ? '4,500/4,500 EXP (100%)' : `${theProg.toLocaleString()}/${theCost.toLocaleString()} EXP (${thePercent}%)`}
                      </strong>
                    </div>
                    <div style={{ height: 4, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${thePercent}%`,
                        background: 'linear-gradient(90deg, #9b2226, #e8743b, #d9a441)',
                        boxShadow: '0 0 8px rgba(217, 164, 65, 0.35)',
                        transition: 'width 0.3s ease'
                      }} />
                    </div>
                    {hasTiger && (
                      <div style={{ fontSize: 9.5, color: '#e9d8c4', marginTop: 4, fontWeight: 600 }}>
                        Dị tượng đã mở: <strong style={{ color: '#d9a441' }}>Huyết Hổ Hóa Hình (Khí Huyết Hóa Ảnh)</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* BẢNG 10 TẦNG HẢI SƠN QUYẾT */}
                <div className={styles.roadmapCard}>
                  <div className={styles.roadmapHeader} style={{ color: '#d9a441', fontFamily: 'serif', letterSpacing: '0.06em' }}>
                    LỘ TRÌNH HẢI SƠN QUYẾT (1 HỔ ĐẾN 1 BẠT)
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
                          className={`${styles.roadmapCell} ${
                            isCurrent
                              ? styles.cellTheCurrent
                              : isReached
                              ? styles.cellTheReached
                              : styles.cellTheLocked
                          }`}
                        >
                          <span
                            className={styles.tierBadge}
                            style={{
                              background: isReached ? 'rgba(217, 164, 65, 0.2)' : isCurrent ? 'rgba(232, 116, 59, 0.25)' : 'rgba(255, 255, 255, 0.06)',
                              color: isReached ? '#d9a441' : isCurrent ? '#e8743b' : '#64748b',
                              border: isReached ? '1px solid rgba(217, 164, 65, 0.45)' : isCurrent ? '1px solid rgba(232, 116, 59, 0.5)' : '1px solid rgba(255, 255, 255, 0.06)'
                            }}
                          >
                            T{layer.level}
                          </span>
                          <div className={styles.cellContent}>
                            <div
                              className={styles.cellTitle}
                              style={{
                                color: isReached ? '#e9d8c4' : isCurrent ? '#d9a441' : '#64748b',
                                fontFamily: isReached || isCurrent ? 'serif' : undefined
                              }}
                              title={layer.name}
                            >
                              {cleanName}
                            </div>
                            <div className={styles.cellMetaRow}>
                              {hasMax && <span className={`${styles.metaChip} ${styles.chipMax}`}>Đại Viên Mãn</span>}
                              {layer.hasPhantom && <span className={`${styles.metaChip} ${styles.chipTiger}`}>Hổ Ảnh</span>}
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* THẺ TỔNG QUAN HÓA HẢI KINH */}
                <div style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, rgba(7, 32, 44, 0.94) 0%, rgba(3, 16, 24, 0.98) 100%)',
                  border: '1px solid rgba(95, 184, 196, 0.35)',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.5)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#5fb8c4', fontFamily: 'serif', letterSpacing: '0.06em' }}>
                      HÓA HẢI KINH (PHÁP TU)
                    </span>
                    <span style={{
                      fontSize: 9.5,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 6,
                      background: 'rgba(95, 184, 196, 0.15)',
                      border: '1px solid rgba(95, 184, 196, 0.5)',
                      color: '#5fb8c4',
                      letterSpacing: '0.04em'
                    }}>
                      {isPhapMax ? '10 TẦNG VIÊN MÃN' : `TẦNG ${phapLvl}/10`}
                    </span>
                  </div>

                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                    background: 'rgba(0, 0, 0, 0.4)',
                    padding: '7px 9px',
                    borderRadius: 8,
                    border: '1px solid rgba(255, 255, 255, 0.04)'
                  }}>
                    <div>
                      <div style={{ fontSize: 8.5, color: '#94a3b8', letterSpacing: '0.04em' }}>LINH LỰC</div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cfe9ee', marginTop: 1, fontFamily: 'serif' }}>
                        {HOA_HAI_KINH_LAYERS[phapLvl - 1]?.desc || '1 Lãng Linh Khí'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 8.5, color: '#94a3b8', letterSpacing: '0.04em' }}>EXP LINH LỰC</div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#5fb8c4', marginTop: 1 }}>
                        {phapExp.toLocaleString()} / 4,500 EXP
                      </div>
                    </div>
                  </div>

                  {/* Thanh Tiến Độ */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#cbd5e1', marginBottom: 4 }}>
                      <span>Tiến độ Tầng {phapLvl}:</span>
                      <strong style={{ color: '#5fb8c4' }}>
                        {isPhapMax ? '4,500/4,500 EXP (100%)' : `${phapProg.toLocaleString()}/${phapCost.toLocaleString()} EXP (${phapPercent}%)`}
                      </strong>
                    </div>
                    <div style={{ height: 4, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${phapPercent}%`,
                        background: 'linear-gradient(90deg, #1c4e6b, #5fb8c4, #cfe9ee)',
                        boxShadow: '0 0 8px rgba(95, 184, 196, 0.35)',
                        transition: 'width 0.3s ease'
                      }} />
                    </div>
                    {hasWhale && (
                      <div style={{ fontSize: 9.5, color: '#cfe9ee', marginTop: 4, fontWeight: 600 }}>
                        Dị tượng đã mở: <strong style={{ color: '#5fb8c4' }}>Cấm Hải Long Kình (Linh Hải Hóa Kình)</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* BẢNG 10 TẦNG HÓA HẢI KINH */}
                <div className={styles.roadmapCard}>
                  <div className={styles.roadmapHeader} style={{ color: '#5fb8c4', fontFamily: 'serif', letterSpacing: '0.06em' }}>
                    LỘ TRÌNH HÓA HẢI KINH (1 LÃNG ĐẾN 1 CẤM HẢI)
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
                          className={`${styles.roadmapCell} ${
                            isCurrent
                              ? styles.cellPhapCurrent
                              : isReached
                              ? styles.cellPhapReached
                              : styles.cellPhapLocked
                          }`}
                        >
                          <span
                            className={styles.tierBadge}
                            style={{
                              background: isReached ? 'rgba(95, 184, 196, 0.2)' : isCurrent ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255, 255, 255, 0.06)',
                              color: isReached ? '#5fb8c4' : isCurrent ? '#38bdf8' : '#64748b',
                              border: isReached ? '1px solid rgba(95, 184, 196, 0.45)' : isCurrent ? '1px solid rgba(56, 189, 248, 0.5)' : '1px solid rgba(255, 255, 255, 0.06)'
                            }}
                          >
                            T{layer.level}
                          </span>
                          <div className={styles.cellContent}>
                            <div
                              className={styles.cellTitle}
                              style={{
                                color: isReached ? '#cfe9ee' : isCurrent ? '#5fb8c4' : '#64748b',
                                fontFamily: isReached || isCurrent ? 'serif' : undefined
                              }}
                              title={layer.name}
                            >
                              {cleanName}
                            </div>
                            <div className={styles.cellMetaRow}>
                              {hasMax && <span className={`${styles.metaChip} ${styles.chipMax}`}>Viên Mãn</span>}
                              {layer.hasPhantom && <span className={`${styles.metaChip} ${styles.chipWhale}`}>Kình Ảnh</span>}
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
                  className={`${styles.breakthroughActionCard} ${
                    isBothMax
                      ? styles.breakthroughGold
                      : isTheMax
                      ? styles.breakthroughRed
                      : styles.breakthroughCyan
                  }`}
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
                    <span>ĐỘT PHÁ TRÚC CƠ</span>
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
                  <div className={styles.breakthroughNoteCard} style={{ background: 'rgba(15, 23, 42, 0.6)', borderColor: 'rgba(255, 255, 255, 0.08)', color: '#94a3b8' }}>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Card Thông Tin Khiếu Hiện Tại / Kế Tiếp */}
          <div style={{
            padding: '14px 16px',
            borderRadius: 12,
            background: 'linear-gradient(145deg, rgba(16, 25, 39, 0.95) 0%, rgba(10, 16, 26, 0.98) 100%)',
            border: '1.5px solid rgba(251, 191, 36, 0.35)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4), inset 0 0 12px rgba(251, 191, 36, 0.05)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: 8 }}>
              <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--color-kim)', letterSpacing: 0.5 }}>
                {currentDisplayNode.name}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: 'rgba(34, 195, 240, 0.12)', border: '1px solid rgba(34, 195, 240, 0.3)', color: 'var(--accent-cyan-bright, #22c3f0)' }}>
                {currentDisplayNode.category}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                <div style={{ fontSize: 9.5, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 0.5 }}>NGŨ HÀNH</div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#f0f6fc', marginTop: 2 }}>
                  {currentDisplayNode.element === 'Kim' ? 'Canh Kim' :
                   currentDisplayNode.element === 'Mộc' ? 'Ất Mộc' :
                   currentDisplayNode.element === 'Thủy' ? 'Quý Thủy' :
                   currentDisplayNode.element === 'Hỏa' ? 'Bính Hỏa' :
                   currentDisplayNode.element === 'Thổ' ? 'Mậu Thổ' :
                   currentDisplayNode.element || 'Đạo Cơ'}
                </div>
              </div>
              <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                <div style={{ fontSize: 9.5, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 0.5 }}>TU VI CẦN</div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--color-kim)', marginTop: 2 }}>
                  {currentDisplayNode.cost ? `${currentDisplayNode.cost.toLocaleString()} EXP` : 'Đã Mở ✓'}
                </div>
              </div>
            </div>

            {/* Thanh tiến độ nạp linh lực từng Pháp Khiếu */}
            {!isMax120 && (
              <div style={{ marginTop: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-sub)', marginBottom: 4 }}>
                  <span>Tiến độ nạp linh lực:</span>
                  <strong style={{ color: canUnlockNext ? 'var(--color-kim)' : 'var(--accent-cyan-bright, #22c3f0)' }}>
                    {Math.min(nextNodeCost, currentKhieuExp)}/{nextNodeCost} EXP ({khieuProgressPercent}%)
                  </strong>
                </div>
                <div style={{ height: 6, background: 'rgba(0,0,0,0.5)', borderRadius: 3, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{
                    height: '100%',
                    width: `${khieuProgressPercent}%`,
                    background: canUnlockNext ? 'linear-gradient(90deg, #fbbf24, #f59e0b)' : 'linear-gradient(90deg, #06b6d4, #3b82f6)',
                    boxShadow: canUnlockNext ? '0 0 8px rgba(251, 191, 36, 0.8)' : 'none',
                    transition: 'width 0.3s ease'
                  }} />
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
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: 8,
                  background: canUnlockNext 
                    ? 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)' 
                    : 'rgba(255, 255, 255, 0.05)',
                  border: canUnlockNext ? '1px solid #fef08a' : '1px solid rgba(255, 255, 255, 0.1)',
                  color: canUnlockNext ? '#000' : 'var(--text-muted)',
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: canUnlockNext ? 'pointer' : 'not-allowed',
                  boxShadow: canUnlockNext ? '0 0 18px rgba(251, 191, 36, 0.5)' : 'none',
                  transition: 'all 0.2s ease',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  letterSpacing: 0.5
                }}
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
                  style={{
                    flex: 1.5,
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'linear-gradient(135deg, #020617 0%, #1e293b 50%, #334155 100%)',
                    border: '1.5px solid #ffffff',
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 900,
                    cursor: 'pointer',
                    boxShadow: '0 0 16px rgba(255, 255, 255, 0.4), inset 0 0 10px rgba(0, 0, 0, 0.8)',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6
                  }}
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
              style={{
                width: '100%',
                padding: '11px 16px',
                borderRadius: 8,
                background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.2) 0%, rgba(217, 119, 6, 0.25) 100%)',
                border: '1.5px solid var(--color-kim)',
                color: 'var(--color-kim)',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 0 14px rgba(251, 191, 36, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                transition: 'all 0.2s ease'
              }}
            >
              <span><Icon name="sparkle" size={14} /></span>
              <span>ĐỘT PHÁ KIM ĐAN CẢNH</span>
            </button>
          )}

          {/* Tế Đàn Mệnh Đăng (Dẫn đến Tàng Bảo Điện) */}
          <button 
            onClick={() => navigate('/sanctum')}
            style={{
              width: '100%',
              padding: '10px 16px',
              borderRadius: 8,
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: 'var(--text-sub)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              transition: 'all 0.2s ease'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span><Icon name="lantern" size={14} /></span>
              <span>TẾ ĐÀN MỆNH ĐĂNG</span>
            </span>
            <span style={{ fontSize: 11, color: 'var(--color-kim)', fontWeight: 800 }}>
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
            style={{
              width: '100%',
              padding: '10px 16px',
              borderRadius: 8,
              background: isTuTuong ? 'linear-gradient(135deg, rgba(34, 197, 94, 0.18), rgba(56, 189, 248, 0.18))' : 'rgba(255, 255, 255, 0.05)',
              border: `1px solid ${isTuTuong ? '#22c55e' : 'rgba(56, 189, 248, 0.4)'}`,
              color: isTuTuong ? '#4ade80' : '#7dd3fc',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: isTuTuong ? '0 0 14px rgba(34, 197, 94, 0.25)' : 'none',
              transition: 'all 0.25s ease'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span><Icon name={isTuTuong ? "dragon" : "planet"} size={16} /></span>
              <span>CHẾ ĐỘ: {isTuTuong ? 'TỨ TƯỢNG THẦN THÚ' : 'LỤC ĐẠI TINH TỌA'}</span>
            </span>
            <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, background: 'rgba(255,255,255,0.12)', color: '#fff' }}>
              [Bấm để đổi]
            </span>
          </button>

          {/* Khối Lục Đại Tinh Tọa */}
          <div style={{
            padding: '14px 16px',
            borderRadius: 12,
            background: 'rgba(16, 25, 39, 0.7)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: 0.8, textTransform: 'uppercase' }}>
                {isTuTuong ? 'TỨ TƯỢNG THẦN THÚ (120 KHIẾU)' : 'LỤC ĐẠI TINH TỌA (120 KHIẾU)'}
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--color-kim)', fontWeight: 800 }}>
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
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: isAct ? 'rgba(34, 195, 240, 0.15)' : 'rgba(0, 0, 0, 0.3)',
                    border: `1px solid ${isAct ? 'var(--accent-cyan-bright, #22c3f0)' : 'rgba(255, 255, 255, 0.06)'}`,
                    color: isAct ? '#fff' : 'var(--text-sub)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: isAct ? 700 : 500, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: constel.color, display: 'inline-block' }} />
                    <span>{constel.name}</span>
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: isCompleted ? 'var(--color-kim)' : 'var(--text-muted)' }}>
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Thẻ Trạng Thái Nguyên Anh Đại Viên Mãn */}
              <div className="status-card" style={{
                padding: '16px 18px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, rgba(30, 27, 75, 0.7) 0%, rgba(15, 23, 42, 0.8) 100%)',
                border: '1.5px solid rgba(56, 189, 248, 0.4)',
                boxShadow: '0 0 25px rgba(56, 189, 248, 0.15)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="crown" size={24} />
                    <div>
                      <div style={{ fontSize: 10, letterSpacing: 1.5, color: '#38bdf8', fontWeight: 800, textTransform: 'uppercase' }}>
                        CẢNH GIỚI ĐỈNH PHONG
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 900, color: '#fde047', fontFamily: 'var(--font-serif)', marginTop: 2 }}>
                        NGUYÊN ANH ĐẠI VIÊN MÃN
                      </div>
                    </div>
                  </div>
                  <span style={{
                    fontSize: 11,
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 8,
                    background: 'rgba(34, 197, 94, 0.2)',
                    color: '#4ade80',
                    border: '1px solid rgba(34, 197, 94, 0.4)'
                  }}>
                    5/5 Kiếp
                  </span>
                </div>

                <div style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(56, 189, 248, 0.08)',
                  border: '1px solid rgba(56, 189, 248, 0.2)',
                  fontSize: 12,
                  color: '#cbd5e1',
                  lineHeight: 1.6,
                  marginBottom: 12
                }}>
                  Toàn bộ <strong style={{ color: '#fde047' }}>{daoAnhs.length} Đạo Anh</strong> đã vượt qua Ngũ Kiếp. {isTraining
                    ? 'Đọc truyện để tích lũy EXP đột phá Linh Tàng. EXP vượt mốc chuyển vào Uẩn Tích Bình Cảnh.'
                    : 'Cần đủ 13 Đạo Anh Ngũ Kiếp Đại Viên Mãn ở cảnh giới Nguyên Anh để bắt đầu tích lũy.'}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0' }}>
                  <span style={{ color: '#94a3b8' }}>Uẩn Tích Bình Cảnh:</span>
                  <strong style={{ color: '#f59e0b', fontSize: 13 }}>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* 1. NÚT ĐỘT PHÁ LINH TÀNG NỔI BẬT HÀNG ĐẦU */}
                <button
                  type="button"
                  disabled={!isReady}
                  aria-describedby={isTraining && !isReady ? 'linh-tang-breakthrough-requirement' : undefined}
                  onClick={() => setIsLinhTangModalOpen(true)}
                  style={{
                    padding: '14px 18px',
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 50%, #f59e0b 100%)',
                    border: '1.5px solid #fde047',
                    color: '#ffffff',
                    fontSize: 14,
                    fontWeight: 900,
                    cursor: 'pointer',
                    boxShadow: '0 0 25px rgba(56, 189, 248, 0.6), 0 0 10px rgba(253, 224, 71, 0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    letterSpacing: '0.5px'
                  }}
                  title={isReady ? 'Chọn 5 Đạo Anh để đúc Bí Tàng' : 'Cần đủ điều kiện tích lũy đột phá Linh Tàng'}
                  className={styles.breakthroughButton}
                >
                  <Icon name="shield" size={18} />
                  <span>ĐỘT PHÁ LINH TÀNG</span>
                </button>

                {/* 3. Đạo Anh Đồ Lục */}
                <button
                  onClick={() => {
                    if (setGalleryModalOpen) setGalleryModalOpen(true);
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: 8,
                    background: 'linear-gradient(135deg, #a855f7 0%, #f59e0b 100%)',
                    border: '1.5px solid #fde047',
                    color: '#fff',
                    fontSize: 12.5,
                    fontWeight: 900,
                    cursor: 'pointer',
                    boxShadow: '0 0 16px rgba(251, 191, 36, 0.45)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6
                  }}
                  title="Mở Đạo Anh Đồ Lục"
                >
                  <span><Icon name="scroll" size={14} /> ĐẠO ANH ĐỒ LỤC</span>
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Thẻ Trực Quan: Tiến Độ Linh Lực & Nghênh Kiếp */}
            <div className="status-card" style={{ padding: '14px 16px', borderRadius: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="bolt" size={18} />
                  <div>
                    <div style={{ fontSize: 10, letterSpacing: 1, color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>
                      ĐẠO ANH ĐANG NẠP
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 900, color: '#fde047', fontFamily: 'var(--font-serif)', marginTop: 1 }}>
                      {targetName}
                    </div>
                  </div>
                </div>
                <span style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: targetPercent >= 100 ? 'rgba(34, 197, 94, 0.15)' : (targetPercent >= 80 ? 'rgba(234, 179, 8, 0.15)' : 'rgba(56, 189, 248, 0.12)'),
                  color: targetPercent >= 100 ? '#4ade80' : (targetPercent >= 80 ? '#fde047' : '#38bdf8'),
                  border: `1px solid ${targetPercent >= 100 ? 'rgba(34, 197, 94, 0.3)' : (targetPercent >= 80 ? 'rgba(234, 179, 8, 0.3)' : 'rgba(56, 189, 248, 0.25)')}`
                }}>
                  {targetPercent >= 100 ? 'Viên Mãn' : (targetPercent >= 80 ? 'Sẵn Sàng' : `${targetPercent}%`)}
                </span>
              </div>

              {/* Progress Bar của Đạo Anh đang nạp */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#cbd5e1', marginBottom: 5 }}>
                  <span>Tiến Độ Kiếp {targetKiep + 1}</span>
                  <strong style={{ color: '#f8fafc' }}>{targetCurExp.toLocaleString()} / {targetMaxExp.toLocaleString()} EXP</strong>
                </div>
                <div style={{ height: 6, width: '100%', background: 'rgba(255, 255, 255, 0.08)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: `${targetPercent}%`,
                    background: targetPercent >= 80 ? 'linear-gradient(90deg, #eab308, #f59e0b)' : 'linear-gradient(90deg, #0284c7, #38bdf8)',
                    borderRadius: 4,
                    transition: 'width 0.3s ease'
                  }} />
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
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(251, 191, 36, 0.12)',
                    border: '1px solid rgba(251, 191, 36, 0.4)',
                    color: '#fde047',
                    fontSize: 11.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    marginBottom: 10
                  }}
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
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    color: '#fca5a5',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    marginBottom: 12
                  }}
                >
                  <span><Icon name="arrow-down" size={14} /> ĐÁNH RƠI VỀ KIẾP {minKiep + 1}</span>
                </button>
              )}

              <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.06)', margin: '10px 0' }} />

              {/* Tiến Độ Toàn Trận */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Sẵn Sàng Độ Kiếp:</span>
                  <strong style={{ color: readyCount === activeCount && activeCount > 0 ? '#4ade80' : '#fde047' }}>
                    {readyCount} / {activeCount} Đạo Anh
                  </strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Vạn Kiếp Tề Thăng:</span>
                  <strong style={{
                    color: (allReady && isSameKiep) ? '#4ade80' : ((!isSameKiep) ? '#f87171' : '#94a3b8')
                  }}>
                    {allReady && isSameKiep 
                      ? 'Sẵn Sàng' 
                      : (!isSameKiep ? 'Lệch Cấp Kiếp' : `Thiếu ${activeCount - readyCount} Đạo Anh`)}
                  </strong>
                </div>
              </div>
            </div>

            {/* Action Buttons Group */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                style={{
                  padding: '11px 14px',
                  borderRadius: 8,
                  background: 'linear-gradient(135deg, #a855f7 0%, #ff3fd5 100%)',
                  border: '1px solid #f0abfc',
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 0 14px rgba(255, 63, 213, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <span><Icon name="crown" size={14} /> VẠN KIẾP TỀ THĂNG</span>
              </button>

              {/* 3. Đạo Anh Đồ Lục */}
              <button
                onClick={() => {
                  if (setGalleryModalOpen) setGalleryModalOpen(true);
                }}
                style={{
                  padding: '11px 14px',
                  borderRadius: 8,
                  background: 'linear-gradient(135deg, #a855f7 0%, #f59e0b 100%)',
                  border: '1.5px solid #fde047',
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 0 16px rgba(251, 191, 36, 0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
                title="Mở Đạo Anh Đồ Lục"
              >
                <span><Icon name="scroll" size={14} /> ĐẠO ANH ĐỒ LỤC</span>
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
          onDescend={() => {
            descendFromLinhTang();
            setActiveRealmView(null);
          }}
        />
      )}

      {/* ========================================================
          5. NÚT TẢN TU VI (HÓA PHÀM TRÙNG TU)
         ======================================================== */}
      {realm !== 'kim_dan' && (
        <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
          <button
            onClick={handleTanTuVi}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#f87171',
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s ease'
            }}
            title="Xóa sạch tu vi, quay về phàm nhân để tu luyện lại từ đầu"
          >
            <span><Icon name="skull" size={14} /> TẢN TU VI</span>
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
