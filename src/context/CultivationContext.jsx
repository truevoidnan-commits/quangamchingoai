import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useCultivation as useCultivationHook } from '../hooks/useCultivation';

import { createPortal } from 'react-dom';
import Icon from '../components/ui/Icon';
import { getActiveProfile, normalizeLegacyThienDaoPhoi } from '../lib/cultivation';
import styles from '../components/cultivation/LinhTangOverview.module.css';

const CultivationContext = createContext(null);

export const CultivationProvider = ({ children }) => {
  const cultivationData = useCultivationHook();

  // Add focus mode state globally so Header and Layout can respond
  const [isFocusMode, setIsFocusMode] = useState(false);

  // Add selected node state globally so Visualizer and SidePanel can share
  const [selectedNode, setSelectedNode] = useState(null);

  // Add filter state globally
  const [activeMeridian, setActiveMeridian] = useState('all');

  // Add active realm view state (allows previewing other realms from timeline)
  const [activeRealmView, setActiveRealmView] = useState(null);

  // Add gallery modal state globally so SidePanelInfo and Visualizer can toggle Bach Than Do
  const [galleryModalOpen, setGalleryModalOpen] = useState(false);

  // Add anchor modal palace state globally so Palace clicks and SidePanel can open Khảm Nạm Modal
  const [anchorModalPalace, setAnchorModalPalace] = useState(null);

  // Add swap anchor modal state globally
  const [swapModalPalace, setSwapModalPalace] = useState(null);

  const toggleFocusMode = useCallback(() => {
    setIsFocusMode(prev => !prev);
  }, []);

  const value = {
    ...cultivationData,
    isFocusMode,
    toggleFocusMode,
    selectedNode,
    setSelectedNode,
    activeMeridian,
    setActiveMeridian,
    activeRealmView,
    setActiveRealmView,
    galleryModalOpen,
    setGalleryModalOpen,
    anchorModalPalace,
    setAnchorModalPalace,
    swapModalPalace,
    setSwapModalPalace,
  };

  return (
    <CultivationContext.Provider value={value}>
      {children}
      <ThienDaoEncounterToast />
    </CultivationContext.Provider>
  );
};

function ThienDaoEncounterToast() {
  const [encounter, setEncounter] = useState(null);

  useEffect(() => {
    let dismiss;
    let disposed = false;
    let normalizationQueued = false;
    const scheduleNormalization = () => {
      if (normalizationQueued) return;
      normalizationQueued = true;
      queueMicrotask(() => {
        normalizationQueued = false;
        if (disposed) return;
        const result = normalizeLegacyThienDaoPhoi();
        if (result) onEncounter({ detail: result });
      });
    };
    const onEncounter = ({ detail }) => {
      if (detail.profile !== getActiveProfile()) return;
      clearTimeout(dismiss);
      setEncounter(detail);
      dismiss = setTimeout(() => setEncounter(null), 4500);
    };
    const onCultivationUpdate = () => {
      setEncounter(current => current?.profile === getActiveProfile() ? current : null);
      scheduleNormalization();
    };
    window.addEventListener('thien_dao_encounter', onEncounter);
    window.addEventListener('cultivation_updated', onCultivationUpdate);
    scheduleNormalization();
    return () => {
      disposed = true;
      clearTimeout(dismiss);
      window.removeEventListener('thien_dao_encounter', onEncounter);
      window.removeEventListener('cultivation_updated', onCultivationUpdate);
    };
  }, []);

  return createPortal(
    <div role="status" aria-live="polite" aria-atomic="true">
      {encounter && (
        <div className={styles.encounterToast}>
          <Icon name="sparkle" size={22} />
          <div>
            {encounter.convertedExp ? (
              <>
                <strong>Thiên Đạo Hóa Linh</strong>
                <span>{encounter.convertedCount
                  ? `Đã quy đổi ${encounter.convertedCount.toLocaleString('vi-VN')} Thiên Đạo Phôi tồn kho.`
                  : `Thiên Đạo Phôi đã đạt giới hạn ${encounter.cap}/${encounter.cap}.`}</span>
                <b>+{encounter.convertedExp.toLocaleString('vi-VN')} Tu Vi</b>
              </>
            ) : (
              <>
                <strong>Kỳ Ngộ Thiên Đạo</strong>
                <b>Thiên Đạo Phôi +1</b>
                <span>Cảm ngộ đại đạo chư thiên.</span>
                <span>Túi trữ vật: {encounter.inventory}/{encounter.cap}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

export const useCultivationContext = () => {
  const context = useContext(CultivationContext);
  if (!context) {
    throw new Error('useCultivationContext must be used within a CultivationProvider');
  }
  return context;
};
