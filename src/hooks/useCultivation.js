import { getCachedUserId } from '../lib/sync/autoSync';
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getCultivationState,
  getCultivationKey,
  saveCultivationState,
  clearUnreadDrops,
  addReadingProgress,
  descendFromLinhTang,
  getActiveProfile,
  absorbLifeLamp,
  unequipLifeLamp,
  burnExpForLamp,
  sellLampForTienTinh,
  buyLampWithTienTinhAndExp,
  sellLampForPoints,
  buyLampWithPointsAndExp,
  anchorPalaceWithArtifact,
  swapAnchoredArtifact,
  sellArtifactForTienTinh,
  buyArtifactWithTienTinhAndExp,
  sellArtifactForPoints,
  buyArtifactWithPointsAndExp,
  sellMultipleItems,
  breakthroughToTrucCo,
  setNgungKhiActivePath,
  breakthroughToKimDan,
  breakthroughToLinhTang,
  assignDaoAnhToLinhTang,
  initNextLinhTang,
  convertBiTangToThanTang,
  toggleDiTienLuu,
  assignLampHuyenLo,
  unassignLampHuyenLo,
  setTargetLinhTangIndex,
  activateKimDanTrialV2,
  endKimDanTrialV2,
  thangCungKimDan,
  unlockNextPhapKhieu,
  attemptUnlock121st,
  manifestDaoAnh,
  injectExpToDaoAnh,
  injectThienMenhToDaoAnh,
  attemptTribulationSingle,
  attemptTribulationAll,
  swapDaoAnhPositions,
  isLinhTangBreakthroughTraining,
  dropDaoAnhKiep,
  getRealmDisplayName,
  getLampPalaceName,
  getPalaceNameFromArtifact,
  getPalaceElementTheme,
  getDaoAnhTheme,
  formatDaoAnhTitle,
  convertToThienMenhIfInAnhRealm,
  getCombatPowerDisplay,
  getTotalMenhHoa,
  getTotalCombatPowerAnh,
  chooseSwitchDaoAnhAfter80,
  chooseContinueDaoAnhTo100,
  dismissPromptAllDaoAnhFull,
  resetCultivationState,
  LIFE_LAMPS,
  SUPPRESSING_ARTIFACTS,
  LAMP_TIERS,
  TIEN_TINH_RATIO,
  DANG_DIEM_RATIO,
  MAX_ABSORBED_LAMPS,
  EXP_PER_CHAPTER,
  THIEN_MENH_PER_EXP,
  EXP_PER_PHAP_KHIEU,
  EXP_FOR_121_ATTEMPT,
  EXP_PER_THIEN_CUNG,
  NGUNG_KHI_THRESHOLDS,
  KIEP_THIEN_MENH_REQUIREMENTS,
  TRUC_CO_KHIEU_THRESHOLDS,
  getExpForPhapKhieuIndex,
  KIM_DAN_PALACE_COSTS,
  getPalaceCost,
  HOA_LO_SPEED_BONUS,
  MAX_LINH_TANG_SLOTS,
} from '../lib/cultivation';

export function useCultivation() {
  const [cultivation, setCultivation] = useState(() => getCultivationState());

  useEffect(() => {
    const handleUpdate = (e) => {
      if (e.detail && e.detail.realm !== 'linh_tang' && e.detail.realm !== 'quy_hu' && !e.detail.linhTangSuspended && !e.detail.linhTangRebirthId) {
        setCultivation({ ...e.detail });
      } else {
        setCultivation(getCultivationState());
      }
    };

    const handleStorage = event => {
      if (event.key !== getCultivationKey('state')) return;
      const next = getCultivationState();
      setCultivation(previous => previous.realm === 'linh_tang' || next.realm === 'linh_tang' || previous.realm === 'quy_hu' || next.realm === 'quy_hu' ? next : previous);
    };
    window.addEventListener('cultivation_updated', handleUpdate);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('cultivation_updated', handleUpdate);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const activeReadingCycles = useRef(new Set());
  const gainReadingExp = useCallback((novelId, chapterId, wordCount, tick, owner) => {
    const profile = getActiveProfile();
    const state = getCultivationState(profile);
    if (owner && owner !== profile) return null;
    if (state.realm === 'quy_hu' || state.realm === 'linh_tang' || isLinhTangBreakthroughTraining(state)) {
      // The Reader's interval updater can run twice in the same turn under StrictMode.
      const key = JSON.stringify([profile, novelId, chapterId]);
      const cycles = activeReadingCycles.current;
      if (cycles.has(key)) return null;
      cycles.add(key);
      queueMicrotask(() => cycles.delete(key));
    }
    const res = addReadingProgress(novelId, chapterId, wordCount, tick, getCachedUserId());
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleAbsorbLamp = useCallback((lampId, slot = null) => {
    const next = absorbLifeLamp(lampId, slot);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleUnequipLamp = useCallback((slotOrId) => {
    const next = unequipLifeLamp(slotOrId);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleBurnExpForLamp = useCallback((lampId) => {
    const res = buyLampWithPointsAndExp(lampId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleSellLamp = useCallback((lampId) => {
    const res = sellLampForPoints(lampId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleAnchorPalace = useCallback((palaceIndex, artifactId) => {
    const res = anchorPalaceWithArtifact(palaceIndex, artifactId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleSwapAnchor = useCallback((palaceIndex, newArtifactId) => {
    const res = swapAnchoredArtifact(palaceIndex, newArtifactId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleSellArtifact = useCallback((artifactId) => {
    const res = sellArtifactForPoints(artifactId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleSellMultipleItems = useCallback(({ lampIds = [], artifactIds = [] }) => {
    const res = sellMultipleItems({ lampIds, artifactIds });
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleBuyArtifact = useCallback((artifactId) => {
    const res = buyArtifactWithPointsAndExp(artifactId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleActivateKimDanTrialV2 = useCallback(() => {
    const res = activateKimDanTrialV2();
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleEndKimDanTrialV2 = useCallback(() => {
    const res = endKimDanTrialV2();
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleThangCung = useCallback(() => {
    const res = thangCungKimDan();
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleBreakthroughTrucCo = useCallback(() => {
    const next = breakthroughToTrucCo();
    setCultivation({ ...next });
    return next;
  }, []);

  const handleBreakthroughKimDan = useCallback(() => {
    const next = breakthroughToKimDan();
    setCultivation({ ...next });
    return next;
  }, []);

  const handleUnlock121 = useCallback(() => {
    const res = attemptUnlock121st();
    if (res && res.state) {
      setCultivation({ ...res.state });
    }
    return res;
  }, []);

  const handleManifestDaoAnh = useCallback((palaceIndex) => {
    const next = manifestDaoAnh(palaceIndex);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleInjectExpToDaoAnh = useCallback((palaceIndex, amount) => {
    const res = injectExpToDaoAnh(palaceIndex, amount);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleInjectThienMenh = useCallback((daoAnhId, amount) => {
    const next = injectThienMenhToDaoAnh(daoAnhId, amount);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleTribulationSingle = useCallback((daoAnhId) => {
    const res = attemptTribulationSingle(daoAnhId);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleTribulationAll = useCallback(() => {
    const res = attemptTribulationAll();
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleSetDaoAnhStrategy = useCallback((strategy) => {
    const state = getCultivationState();
    state.daoAnhTargetStrategy = strategy;
    saveCultivationState(state);
    setCultivation({ ...state });
  }, []);

  const handleBreakthroughToLinhTang = useCallback((selectedDaoAnhIds) => {
    const res = breakthroughToLinhTang(selectedDaoAnhIds);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const handleAssignDaoAnhToLinhTang = useCallback((tangIndex, daoAnhId) => {
    const next = assignDaoAnhToLinhTang(tangIndex, daoAnhId);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleInitNextLinhTang = useCallback((tangIndex, artifactOrName) => {
    const next = initNextLinhTang(tangIndex, artifactOrName);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleConvertBiTangToThanTang = useCallback((tangIndex) => {
    const next = convertBiTangToThanTang(tangIndex);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleToggleDiTienLuu = useCallback((tangIndex, isNurturing) => {
    const next = toggleDiTienLuu(tangIndex, isNurturing);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleAssignLampHuyenLo = useCallback((tangIndex, lampId) => {
    const next = assignLampHuyenLo(tangIndex, lampId);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleUnassignLampHuyenLo = useCallback((tangIndex) => {
    const next = unassignLampHuyenLo(tangIndex);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleSetTargetLinhTangIndex = useCallback((tangIndex) => {
    const next = setTargetLinhTangIndex(tangIndex);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleReset = useCallback(() => {
    const next = resetCultivationState();
    setCultivation({ ...next });
    return next;
  }, []);

  // Debug fast helpers
  const debugAddChapter = useCallback(() => {
    const randomId = 'debug_' + Math.random().toString(36).substring(7);
    const res = addReadingProgress('debug_novel', randomId, 2000);
    setCultivation({ ...res.state });
    return res;
  }, []);

  const debugGiveAllLamps = useCallback(() => {
    const state = getCultivationState();
    state.inventoryLamps = LIFE_LAMPS.map(l => l.id);
    saveCultivationState(state);
    setCultivation({ ...state });
  }, []);

  const debugGiveAllArtifacts = useCallback(() => {
    const state = getCultivationState();
    state.inventoryArtifacts = SUPPRESSING_ARTIFACTS.map(a => a.id);
    saveCultivationState(state);
    setCultivation({ ...state });
  }, []);

  const debugGiveThienMenh = useCallback((amount = 5000) => {
    const state = getCultivationState();
    state.isThienMenhUnlocked = true;
    state.totalThienMenh = (state.totalThienMenh || 0) + amount;
    saveCultivationState(state);
    setCultivation({ ...state });
  }, []);

  const handleClearUnreadDrops = useCallback(() => {
    const newState = clearUnreadDrops();
    setCultivation({ ...newState });
  }, []);

  const displayName = getRealmDisplayName(cultivation);
  const combatPowerDisplay = getCombatPowerDisplay(cultivation);
  const totalCombatPower = getTotalCombatPowerAnh(cultivation);
  const totalMenhHoa = getTotalMenhHoa(cultivation);

  const handleSwapDaoAnhPositions = useCallback((id1, id2) => {
    const res = swapDaoAnhPositions(id1, id2);
    setCultivation({ ...res });
    return res;
  }, []);

  const handleDropDaoAnhKiep = useCallback((daoAnhId) => {
    const next = dropDaoAnhKiep(daoAnhId);
    setCultivation({ ...next });
    return next;
  }, []);

  const handleUnlockNextPhapKhieu = useCallback(() => {
    const res = unlockNextPhapKhieu();
    setCultivation({ ...res });
    return res;
  }, []);

  const handleSetNgungKhiPath = useCallback((path) => {
    const res = setNgungKhiActivePath(path);
    setCultivation({ ...res });
    return res;
  }, []);

  const handleSwitchDaoAnhAfter80 = useCallback((daoAnhId) => {
    const res = chooseSwitchDaoAnhAfter80(daoAnhId);
    setCultivation({ ...res });
    return res;
  }, []);

  const handleContinueDaoAnhTo100 = useCallback((daoAnhId) => {
    const res = chooseContinueDaoAnhTo100(daoAnhId);
    setCultivation({ ...res });
    return res;
  }, []);

  const handleDismissPromptAllDaoAnhFull = useCallback(() => {
    const res = dismissPromptAllDaoAnhFull();
    setCultivation({ ...res });
    return res;
  }, []);

  return {
    cultivation,
    displayName,
    setNgungKhiPath: handleSetNgungKhiPath,
    getLampPalaceName,
    getPalaceNameFromArtifact,
    getPalaceElementTheme,
    getDaoAnhTheme,
    formatDaoAnhTitle,
    combatPowerDisplay,
    totalCombatPower,
    totalMenhHoa,
    unreadDropsCount: cultivation.unreadDropsCount || 0,
    clearUnreadDrops: handleClearUnreadDrops,
    gainReadingExp,
    absorbLamp: handleAbsorbLamp,
    unequipLamp: handleUnequipLamp,
    burnExpForLamp: handleBurnExpForLamp,
    buyLamp: handleBurnExpForLamp,
    buyLampWithExp: handleBurnExpForLamp,
    sellLamp: handleSellLamp,
    refineLamp: handleSellLamp,
    anchorPalace: handleAnchorPalace,
    swapAnchor: handleSwapAnchor,
    sellArtifact: handleSellArtifact,
    refineArtifact: handleSellArtifact,
    sellMultipleItems: handleSellMultipleItems,
    refineMultipleItems: handleSellMultipleItems,
    buyArtifact: handleBuyArtifact,
    buyArtifactWithExp: handleBuyArtifact,
    activateKimDanTrialV2: handleActivateKimDanTrialV2,
    endKimDanTrialV2: handleEndKimDanTrialV2,
    thangCung: handleThangCung,
    breakthroughToTrucCo: handleBreakthroughTrucCo,
    breakthroughToKimDan: handleBreakthroughKimDan,
    breakthroughToLinhTang: handleBreakthroughToLinhTang,
    descendFromLinhTang,
    assignDaoAnhToLinhTang: handleAssignDaoAnhToLinhTang,
    initNextLinhTang: handleInitNextLinhTang,
    convertBiTangToThanTang: handleConvertBiTangToThanTang,
    toggleDiTienLuu: handleToggleDiTienLuu,
    assignLampHuyenLo: handleAssignLampHuyenLo,
    unassignLampHuyenLo: handleUnassignLampHuyenLo,
    setTargetLinhTangIndex: handleSetTargetLinhTangIndex,
    unlockNextPhapKhieu: handleUnlockNextPhapKhieu,
    khaiKhieu: handleUnlockNextPhapKhieu,
    attemptUnlock121: handleUnlock121,
    attempt121Breakthrough: handleUnlock121,
    manifestDaoAnh: handleManifestDaoAnh,
    injectExpToDaoAnh: handleInjectExpToDaoAnh,
    injectThienMenh: handleInjectThienMenh,
    attemptTribulationSingle: handleTribulationSingle,
    attemptTribulationAll: handleTribulationAll,
    swapDaoAnhPositions: handleSwapDaoAnhPositions,
    dropDaoAnhKiep: handleDropDaoAnhKiep,
    chooseSwitchDaoAnhAfter80: handleSwitchDaoAnhAfter80,
    chooseContinueDaoAnhTo100: handleContinueDaoAnhTo100,
    dismissPromptAllDaoAnhFull: handleDismissPromptAllDaoAnhFull,
    setDaoAnhStrategy: handleSetDaoAnhStrategy,
    resetCultivation: handleReset,
    debugAddChapter,
    debugGiveAllLamps,
    debugGiveAllArtifacts,
    debugGiveThienMenh,
    LIFE_LAMPS,
    SUPPRESSING_ARTIFACTS,
    LAMP_TIERS,
    TIEN_TINH_RATIO,
    DANG_DIEM_RATIO,
    constants: {
      MAX_ABSORBED_LAMPS,
      EXP_PER_CHAPTER,
      THIEN_MENH_PER_EXP,
      EXP_PER_PHAP_KHIEU,
      EXP_FOR_121_ATTEMPT,
      EXP_PER_THIEN_CUNG,
      NGUNG_KHI_THRESHOLDS,
      KIEP_THIEN_MENH_REQUIREMENTS,
      TRUC_CO_KHIEU_THRESHOLDS,
      getExpForPhapKhieuIndex,
      KIM_DAN_PALACE_COSTS,
      getPalaceCost,
      HOA_LO_SPEED_BONUS,
      MAX_LINH_TANG_SLOTS,
    },
  };
}
