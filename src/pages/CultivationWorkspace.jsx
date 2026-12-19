import { getCachedUserId, subscribeCultivationAccount } from '../lib/sync/autoSync';
import { ownsProgress, safeJourneyState } from '../lib/quyHu';
import Icon, { toIconKey } from '../components/ui/Icon';
import React, { useState, useEffect } from 'react';
import { useCultivationContext } from '../context/CultivationContext';
import QuyHu, { Threshold } from '../components/cultivation/QuyHu';
import { getActiveProfile, mutateQuyHu } from '../lib/cultivation';
import RealmTimeline from '../components/cultivation/RealmTimeline';
import SidePanelInfo from '../components/cultivation/SidePanelInfo';
import { KimDanAtlas, KimDanPalaceDetail } from '../components/cultivation/KimDanPalaces';
import RealmPreviewVisualizer from '../components/cultivation/RealmPreviewVisualizer';
import DaoAnhGalleryModal from '../components/cultivation/DaoAnhGalleryModal';
import SwapAnchorModal from '../components/cultivation/SwapAnchorModal';
import TribulationModal from '../components/cultivation/TribulationModal';
import BreakthroughModal from '../components/cultivation/BreakthroughModal';
import CultivationBackupModal from '../components/cultivation/CultivationBackupModal';
import ProfileSwitcher from '../components/cultivation/ProfileSwitcher';
import { DaoAnh80Modal, DaoAnhFullModal } from '../components/cultivation/DaoAnhPromptModal';
import { getRealmDisplayName } from '../lib/cultivation';
import { findDaoAnhDefinition } from '../lib/daoAnhData';
import { useNavigate } from 'react-router-dom';

export default function CultivationWorkspace() {
  const { 
    isFocusMode, 
    toggleFocusMode, 
    cultivation, 
    gainReadingExp,
    activeRealmView,
    thangCung,
    galleryModalOpen,
    setGalleryModalOpen,
    chooseSwitchDaoAnhAfter80,
    chooseContinueDaoAnhTo100,
    dismissPromptAllDaoAnhFull,
    attemptTribulationAll,
    swapModalPalace,
    setSwapModalPalace,
    swapAnchor,
    anchorPalace
  } = useCultivationContext();

  const navigate = useNavigate();
  const [mobileTab, setMobileTab] = useState('visualizer'); // 'visualizer' | 'actions' | 'realm'
  const [tribulationModalData, setTribulationModalData] = useState(null);
  const [breakthroughModalData, setBreakthroughModalData] = useState(null);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [kimPalace, setKimPalace] = useState(null);
  const [kimAtlas, setKimAtlas] = useState(false);
  const [isSwapMode, setIsSwapMode] = useState(false);

  const [vision, setVision] = useState(false);
  const [error, setError] = useState('');
  const profile = getActiveProfile();
  const userId = React.useSyncExternalStore(subscribeCultivationAccount, getCachedUserId);
  const select = target => {
    const ok = mutateQuyHu(cultivation, profile, target, getCachedUserId());
    setError(ok ? '' : 'Không thể lưu. Vui lòng kiểm tra lại hồ sơ.');
    if (ok && (target === 'enter' || target === 'ascend' || target === 'create')) setVision(target);
  };
  const currentRealm = cultivation?.realm || 'truc_co';
  const activeView = activeRealmView || currentRealm;

  useEffect(() => {
    if (activeView !== 'kim_dan') {
      setKimPalace(null);
      setKimAtlas(false);
    }
  }, [activeView]);

  // Tự động tắt hoán đổi khi chuyển tab hoặc chuyển cảnh giới
  useEffect(() => {
    setIsSwapMode(false);
  }, [mobileTab, activeView]);

  const handleGoToTribulation = () => {
    if (dismissPromptAllDaoAnhFull) dismissPromptAllDaoAnhFull();
    setMobileTab('actions');
  };

  const handleSmartBack = () => {
    const lastReadingUrl = sessionStorage.getItem('last_reading_url');
    const fromReader = sessionStorage.getItem('from_reader');
    if (fromReader && lastReadingUrl) {
      sessionStorage.removeItem('from_reader');
      navigate(lastReadingUrl, { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  };

  if (profile === 'real' && !ownsProgress(cultivation,userId)) {
    return <section className="qh threshold"><button onClick={handleSmartBack}>← Quay lại</button><p>Hãy đăng nhập đúng tài khoản để mở Quy Hư.</p></section>;
  }
  if (!safeJourneyState(cultivation)) {
    return <section className="qh threshold" role="alert"><button onClick={handleSmartBack}>← Quay lại</button>
      <p>Dữ liệu Quy Hư chưa đầy đủ. Tiến độ được giữ nguyên. Hãy kiểm tra bản sao lưu trước khi tiếp tục.</p>
    </section>;
  }
  if (currentRealm === 'quy_hu') {
    return <>
      <QuyHu key={profile + '-' + cultivation.quyHu.stage} profile={profile} owner={cultivation.quyHuOwner} q={cultivation.quyHu} select={select} vision={vision} error={error}
        back={<button onClick={handleSmartBack}>← Quay lại</button>}
        tools={<><ProfileSwitcher compact />
          <button onClick={() => navigate('/sanctum')}>Tàng Bảo Điện</button>
          <button onClick={() => setBackupModalOpen(true)}>Xuất Sao Lưu Tu Vi</button></>} />
      {backupModalOpen && <CultivationBackupModal isOpen onClose={() => setBackupModalOpen(false)} />}
    </>;
  }

  const canSwap = mobileTab === 'visualizer' && (activeView === 'nguyen_anh' || activeView === 'gia_anh');
  const isSwapActive = canSwap && isSwapMode;

  return (
    <div
      className={`cultivation-workspace ${isFocusMode ? 'focus-mode' : ''} mobile-tab-${mobileTab}`}
      data-nguyen-anh-stage={currentRealm === 'nguyen_anh' || currentRealm === 'gia_anh' || undefined}
    >
      
      {/* Mobile Top Navigation Tabs */}
      <div className="cultivation-mobile-tabs">
        <button
          type="button"
          className="mobile-nav-btn mobile-back-btn"
          onClick={handleSmartBack}
          title="Quay lại"
          aria-label="Quay lại"
        >
          <span className="mobile-btn-icon">←</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${mobileTab === 'visualizer' ? 'active' : ''}`}
          onClick={() => setMobileTab('visualizer')}
        >
          <span className="mobile-tab-icon"><Icon name="planet" size={16} /></span>
          <span className="mobile-tab-label">TRẬN ĐỒ</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${mobileTab === 'actions' ? 'active' : ''}`}
          onClick={() => setMobileTab('actions')}
        >
          <span className="mobile-tab-icon"><Icon name="bolt" size={16} /></span>
          <span className="mobile-tab-label">THAO TÁC</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${mobileTab === 'realm' ? 'active' : ''}`}
          onClick={() => setMobileTab('realm')}
        >
          <span className="mobile-tab-icon"><Icon name="scroll" size={16} /></span>
          <span className="mobile-tab-label">CẢNH GIỚI</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn mobile-swap-btn ${isSwapActive ? 'swap-active' : ''}`}
          disabled={!canSwap}
          onClick={() => {
            if (canSwap) {
              setIsSwapMode(prev => !prev);
            }
          }}
          title={!canSwap ? "Chỉ khả dụng ở Trận Đồ Nguyên Anh / Giả Anh" : (isSwapMode ? "Đang bật hoán vị (Bấm để tắt)" : "Hoán đổi vị trí Đạo Anh")}
          aria-label={isSwapMode ? "Tắt hoán đổi" : "Bật hoán đổi"}
        >
          <span className="mobile-btn-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', transform: isSwapActive ? 'rotate(180deg)' : 'none', transition: 'transform 0.3s ease' }}>
            <Icon name="arrowLeftRight" size={16} />
          </span>
        </button>
      </div>

      <aside
        className={`cultivation-col-left cultivation-ink-sidebar ${mobileTab === 'realm' ? 'mobile-show' : ''}`}
        aria-labelledby="cultivation-path-heading"
      >
        <button type="button" onClick={handleSmartBack} className="ink-back">
          <Icon name="chevron-left" size={17} /> Quay lại
        </button>

        <ProfileSwitcher ink />

        <h2 id="cultivation-path-heading" className="ink-heading">
          Cảnh giới tu luyện
        </h2>
        <RealmTimeline />

        <div className="ink-sidebar-actions">
          <button type="button" onClick={() => navigate('/sanctum')} className="ink-treasury">
            <Icon name="shield" size={16} /> Tàng Bảo Điện
          </button>
          <button type="button" onClick={() => setBackupModalOpen(true)}>
            <Icon name="package" size={16} /> Xuất Sao Lưu Tu Vi
          </button>
          {getActiveProfile() === 'sandbox' && currentRealm !== 'linh_tang' && activeView !== 'linh_tang' && (
            <button
              type="button"
              onClick={() => gainReadingExp(1000)}
              title="Kích hoạt Tụ Linh Trận bổ sung nhanh linh khí (+1000 EXP - Chỉ dành cho Thử Nghiệm)"
              id="btn-quick-tu-linh-tran"
            >
              <Icon name="bolt" size={16} /> Tụ Linh Trận (+1.000 EXP)
            </button>
          )}
        </div>
      </aside>

      {/* 2. CENTER COLUMN: Celestial Array Visualizer (100% Tối Giản & Tràn Viền Tuyệt Đối) */}
      <div className={`cultivation-col-center ${mobileTab === 'visualizer' ? 'mobile-show' : ''}`}>

        {/* Dynamic Canvas Container (100% Chiều Cao Sạch Sẽ) */}
        <div 
          className="cultivation-canvas-container" 
          style={{ 
            flex: 1, 
            width: '100%', 
            height: '100%',
            position: 'relative', 
            display: 'flex', 
            flexDirection: 'column', 
            padding: 0,
            margin: 0,
            overflow: 'hidden'
          }}
        >
          <RealmPreviewVisualizer
            cultivation={{ ...cultivation, realm: activeView }}
            swapMode={isSwapMode}
            onSwapModeChange={setIsSwapMode}
            onOpenKimPalace={setKimPalace}
            pauseKimPalaces={kimAtlas || kimPalace !== null}
          />
        </div>
      </div>

      {/* 3. RIGHT COLUMN: Inspector & Actions Panel */}
      <div className={`cultivation-col-right ${mobileTab === 'actions' ? 'mobile-show' : ''}`}>
        {currentRealm === 'linh_tang' && activeView === currentRealm && cultivation.linhTangs?.every(g => g.isGateOpen) &&
          <><Threshold state={cultivation} onEnter={() => select('enter')} />{error && <p role="alert">{error}</p>}</>}
        <SidePanelInfo 
          setTribulationModalData={setTribulationModalData} 
          setBreakthroughModalData={setBreakthroughModalData}
          kimPalace={kimPalace}
          onOpenKimPalace={setKimPalace}
          onOpenKimAtlas={() => setKimAtlas(true)}
        />
      </div>

      {activeView === 'kim_dan' && kimAtlas && <KimDanAtlas onClose={() => setKimAtlas(false)} />}
      {activeView === 'kim_dan' && kimPalace !== null && (
        <KimDanPalaceDetail
          cultivation={cultivation}
          index={kimPalace}
          onClose={() => setKimPalace(null)}
          onAnchor={anchorPalace}
          onSwap={swapAnchor}
        />
      )}

      {/* Đạo Anh Đồ Lục Modal */}
      <DaoAnhGalleryModal
        isOpen={galleryModalOpen}
        onClose={() => setGalleryModalOpen && setGalleryModalOpen(false)}
      />

      {/* MODAL THÔNG BÁO TIÊN KIẾP: ĐẠO ANH ĐẠT 80% LINH LỰC */}
      {cultivation?.prompt80DaoAnh && !(cultivation?.daoAnhs || []).every(d => (d.currentKiep || 0) >= 5) && (() => {
        const promptTargetDa = (cultivation?.daoAnhs || []).find(d => d.id === cultivation.prompt80DaoAnh?.daoAnhId);
        const resolvedDaoAnhName = findDaoAnhDefinition(promptTargetDa, cultivation)?.name || promptTargetDa?.name || cultivation.prompt80DaoAnh.daoAnhName;
        return (
          <DaoAnh80Modal
            isOpen={true}
            promptData={cultivation.prompt80DaoAnh}
            daoAnh={promptTargetDa}
            resolvedDaoAnhName={resolvedDaoAnhName}
            onSwitch={() => chooseSwitchDaoAnhAfter80 && chooseSwitchDaoAnhAfter80(cultivation.prompt80DaoAnh.daoAnhId)}
            onContinue={() => chooseContinueDaoAnhTo100 && chooseContinueDaoAnhTo100(cultivation.prompt80DaoAnh.daoAnhId)}
          />
        );
      })()}

      {/* MODAL THÔNG BÁO TIÊN KIẾP: TOÀN BỘ ĐẠO ANH ĐÃ VIÊN MÃN 100% */}
      <DaoAnhFullModal
        isOpen={Boolean(cultivation?.promptAllDaoAnhFull && !cultivation?.promptAllDaoAnhFullDismissed && !(cultivation?.daoAnhs || []).every(d => (d.currentKiep || 0) >= 5))}
        daoAnhsCount={(cultivation?.daoAnhs || []).length || 13}
        onGoTribulation={handleGoToTribulation}
        onDismiss={() => dismissPromptAllDaoAnhFull && dismissPromptAllDaoAnhFull()}
      />

      {/* MODAL HOẠT ẢNH THIÊN LÔI ĐỘ KIẾP */}
      {tribulationModalData && (
        <TribulationModal
          activeData={tribulationModalData}
          onClose={() => setTribulationModalData(null)}
        />
      )}

      {/* MODAL ĐỘT PHÁ CẢNH GIỚI LINH TÀNG */}
      {breakthroughModalData && (
        <BreakthroughModal
          data={breakthroughModalData}
          onClose={() => setBreakthroughModalData(null)}
        />
      )}

    

      {/* MODAL ĐỔI VẬT TRẤN ÁP */}
      <SwapAnchorModal
        isOpen={swapModalPalace !== null}
        onClose={() => setSwapModalPalace && setSwapModalPalace(null)}
        palaceIndex={swapModalPalace}
        cultivation={cultivation}
        onSwap={swapAnchor}
      />

      {/* MODAL XUẤT SAO LƯU TU VI */}
      <CultivationBackupModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
      />
    </div>
  );
}
