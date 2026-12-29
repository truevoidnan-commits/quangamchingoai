import { formatChapterTitle } from '../lib/chapterHeader';
import Icon, { GlyphIcon } from '../components/ui/Icon';
import { useState, useEffect, useLayoutEffect, useRef, useCallback, Suspense } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { getNovel, getChapters, getChapter } from '../lib/db';
import { getReadingProgress, saveReadingProgress } from '../lib/storage';
import { pullNovelProgressNow } from '../lib/sync/syncEngine.js';
import { finishReadingCycle, startFallbackTimer } from '../lib/readingCycle';
import { ownsProgress } from '../lib/quyHu';
import { notifyReadingProgressChanged, flushReadingProgress, getCachedUserId } from '../lib/sync/autoSync.js';
import {
  decideInitialOpenAction,
  canWriteProgress,
  shouldWaitForInitialPull,
} from '../lib/readerProgressGuard.js';
import { useReadingSettings, READING_THEMES, FONT_OPTIONS, READER_SERIF_STACK } from '../hooks/useReadingSettings';
import { useCultivation } from '../hooks/useCultivation';
import { getActiveProfile, getCultivationKey } from '../lib/cultivation';
import { lazyWithRetry, prefetchLazyRoutes } from '../lib/lazyWithRetry';

// Lazy load heavy CultivationModal to keep index bundle ultra-light
const CultivationModal = lazyWithRetry(
  () => import('../components/cultivation/CultivationModal'),
  'CultivationModal'
);

import BreakthroughModal from '../components/cultivation/BreakthroughModal';
import TableOfContents from '../components/reader/TableOfContents';
import ReadingSettings from '../components/reader/ReadingSettings';
import ScrollToTop from '../components/ui/ScrollToTop';
import { startBackgroundPrefetch } from '../lib/backgroundPrefetch';
import { findDaoAnhDefinition } from '../lib/daoAnhData';
import { DaoAnh80Modal, DaoAnhFullModal } from '../components/cultivation/DaoAnhPromptModal';
import SelectionToolbar from '../components/reader/SelectionToolbar';
import ChapterTextEditModal from '../components/reader/ChapterTextEditModal';
import GlobalReplaceModal from '../components/reader/GlobalReplaceModal';
import { countOccurrences, replaceOccurrences } from '../lib/textSearch';
import { FontChangeCoordinator, getReadingAnchor } from '../lib/readingAnchor.js';
import { trackReaderScroll } from '../lib/readerScrollIntent.js';
import {
  expandSelectionToWordBoundaries,
  getPreciseSelectionSetting,
  setPreciseSelectionSetting,
  escapeRegExp,
} from '../lib/selectionUtils';
import selectionStyles from '../components/reader/SelectionEditor.module.css';
import styles from './ReaderPage.module.css';





export default function ReaderPage() {
  const { id, novelId, chapterId } = useParams();
  const activeNovelId = novelId || id;
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKeyword = searchParams.get('q') || '';
  const navigate = useNavigate();
  const location = useLocation();
  const chapterIdRef = useRef(chapterId);
  chapterIdRef.current = chapterId;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const locationRef = useRef(location);
  locationRef.current = location;

  const hasUserEngagedRef = useRef(false);
  const isInitialPassiveOpenRef = useRef(location.key === 'default');
  const effectiveLocationKey = isInitialPassiveOpenRef.current ? 'default' : location.key;
  const { settings, updateSettings } = useReadingSettings();

  const scrollIntentRef = useRef(null);
  const pendingPositionRef = useRef(null);
  const gestureRef = useRef(null);
  const positionTimerRef = useRef(null);
  const searchPositionTimerRef = useRef(null);
  const pendingReflowRef = useRef(null);
  const visualAnchorRef = useRef(null);
  const lastRecordedScrollRef = useRef({ scrollY: 0, percent: 0, paraIndex: 0 });
  const fontCoordinatorRef = useRef(null);
  if (!fontCoordinatorRef.current) {
    fontCoordinatorRef.current = new FontChangeCoordinator({
      onRealigned: ({ targetY, sessionId, ...anchor }) => {
        const scrollY = window.scrollY;
        scrollIntentRef.current?.reset();
        visualAnchorRef.current = { anchor, scrollY };
        lastRecordedScrollRef.current = { ...anchor, scrollY };
      },
    });
  }

  const cancelPositioning = useCallback((keepVisualAnchor = false) => {
    clearTimeout(searchPositionTimerRef.current);
    pendingReflowRef.current = null;
    if (!keepVisualAnchor) visualAnchorRef.current = null;
    fontCoordinatorRef.current.cancel();
  }, []);

  const { 
    gainReadingExp, 
    displayName, 
    LAMP_TIERS, 
    unreadDropsCount, 
    clearUnreadDrops,
    cultivation,
    chooseSwitchDaoAnhAfter80,
    chooseContinueDaoAnhTo100,
    dismissPromptAllDaoAnhFull
  } = useCultivation();

  const [novel, setNovel] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [chapter, setChapter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cultivationOpen, setCultivationOpen] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const [breakthroughToast, setBreakthroughToast] = useState(null);
  const [droppedLamp, setDroppedLamp] = useState(null);

  useEffect(() => {
    const handleSimulate = (e) => { if (e.detail) setDroppedLamp(e.detail); };
    window.addEventListener('tcl_simulate_lamp_drop', handleSimulate);
    return () => window.removeEventListener('tcl_simulate_lamp_drop', handleSimulate);
  }, []);
  const scrollRef = useRef(null);
  const lastScrollY = useRef(0);

  // In-reader text selection & editing states
  const [selectionData, setSelectionData] = useState(null);
  const [activeEditTarget, setActiveEditTarget] = useState(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [initialEditScope, setInitialEditScope] = useState('single');
  const [globalReplaceOpen, setGlobalReplaceOpen] = useState(false);
  const [editorToast, setEditorToast] = useState(null);
  const [preciseSelection, setPreciseSelection] = useState(() => getPreciseSelectionSetting());

  useEffect(() => {
    const handlePreciseChange = (e) => {
      if (e?.detail && typeof e.detail.enabled === 'boolean') {
        setPreciseSelection(e.detail.enabled);
      } else {
        setPreciseSelection(getPreciseSelectionSetting());
      }
    };
    window.addEventListener('tcl_precise_selection_changed', handlePreciseChange);
    return () => {
      window.removeEventListener('tcl_precise_selection_changed', handlePreciseChange);
    };
  }, []);
  const historyStackRef = useRef([]);
  const initialPullRef = useRef(null);
  const [pulledNovelId, setPulledNovelId] = useState(null);
  const pullProgressDone = pulledNovelId === activeNovelId;
  const [syncToast, setSyncToast] = useState(null);
  const lastUserInteractionTimeRef = useRef(0);
  const prevJumpPosRef = useRef(null);

  // Pull latest progress on mount before restoring position
  useEffect(() => {
    let active = true;

    // StrictMode replays the effect. Both setups must see the same pull result.
    if (!initialPullRef.current || initialPullRef.current.novelId !== activeNovelId) {
      initialPullRef.current = { novelId: activeNovelId, result: pullNovelProgressNow(activeNovelId) };
    }
    initialPullRef.current.result
      .then((res) => {
        if (!active) return;
        const currentLocKey = isInitialPassiveOpenRef.current ? 'default' : locationRef.current.key;
        const currentChId = chapterIdRef.current;
        const action = decideInitialOpenAction({
          locationKey: currentLocKey,
          urlChapterId: currentChId,
          hasEngaged: hasUserEngagedRef.current,
          pullResult: res,
        });

        if (action === 'jump') {
          const cloudProg = res.data;
          const curPos = {
            chapterId: currentChId,
            percent: lastRecordedScrollRef.current?.percent || 0,
            paraIndex: lastRecordedScrollRef.current?.paraIndex || 0,
            scrollY: window.scrollY || 0,
          };
          prevJumpPosRef.current = curPos;
          navigateRef.current(`/novel/${activeNovelId}/read/${cloudProg.chapterId}`, { replace: true, state: { passiveReader: true } });
          setSyncToast({
            type: 'jumped',
            message: 'Đã nhảy tới vị trí mới nhất từ thiết bị khác',
            canRevert: true,
          });
        } else if (action === 'propose') {
          const cloudProg = res.data;
          setSyncToast({
            type: 'proposal',
            message: 'Có tiến độ mới từ thiết bị khác',
            targetProgress: cloudProg,
          });
        }
      })
      .catch((err) => {
        console.warn('Reader pull progress on mount error:', err);
      })
      .finally(() => {
        if (active) setPulledNovelId(activeNovelId);
      });

    return () => {
      active = false;
    };
  }, [activeNovelId]);

  // Idle background prefetch for CultivationModal chunk
  useEffect(() => {
    prefetchLazyRoutes([
      () => import('../components/cultivation/CultivationModal'),
    ]);

    const handleOpenModal = () => setCultivationOpen(true);
    window.addEventListener('tcl_open_cultivation_modal', handleOpenModal);
    window.__tcl_openCultivationModal = handleOpenModal;
    return () => {
      window.removeEventListener('tcl_open_cultivation_modal', handleOpenModal);
      delete window.__tcl_openCultivationModal;
    };
  }, []);

  // Tab switch to 'visible': check if cloud has newer progress for this novel
  useEffect(() => {
    let active = true;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        pullNovelProgressNow(activeNovelId).then((res) => {
          if (active && res?.updated && res?.data) {
            const cloudProg = res.data;
            const now = Date.now();
            const recentlyInteracted = now - lastUserInteractionTimeRef.current < 5000;
            const curPos = {
              chapterId: chapter?.id,
              percent: lastRecordedScrollRef.current?.percent || 0,
              paraIndex: lastRecordedScrollRef.current?.paraIndex || 0,
              scrollY: window.scrollY || 0,
            };

            if (!recentlyInteracted) {
              prevJumpPosRef.current = curPos;
              if (cloudProg.chapterId && cloudProg.chapterId !== chapter?.id) {
                navigate(`/novel/${activeNovelId}/read/${cloudProg.chapterId}`, { state: { passiveReader: true } });
              } else if (scrollRef.current) {
                scrollIntentRef.current?.reset();
                cancelPositioning();
                fontCoordinatorRef.current.prepare(document, { ...cloudProg, fromCloud: true });
                fontCoordinatorRef.current.scheduleRealignments(document, scrollRef.current);
              }
              setSyncToast({
                type: 'jumped',
                message: 'Đã nhảy tới vị trí mới nhất từ thiết bị khác',
                canRevert: true,
              });
            } else {
              setSyncToast({
                type: 'proposal',
                message: 'Có tiến độ mới từ thiết bị khác',
                targetProgress: cloudProg,
              });
            }
          }
        }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeNovelId, chapterId, chapter?.id, navigate, cancelPositioning]);

  // Cultivation fast-forward toast listener from cloud (external devices)
  useEffect(() => {
    const handleCloudApplied = () => {
      setSyncToast({
        message: 'Tu vi đã cập nhật từ thiết bị khác',
        duration: 4000,
      });
    };
    window.addEventListener('cultivation_cloud_applied', handleCloudApplied);
    return () => window.removeEventListener('cultivation_cloud_applied', handleCloudApplied);
  }, []);

  // Auto-dismiss syncToast after duration (default 8s)
  useEffect(() => {
    if (syncToast) {
      const duration = syncToast.duration || 8000;
      const timer = setTimeout(() => setSyncToast(null), duration);
      return () => clearTimeout(timer);
    }
  }, [syncToast]);

  // Auto-dismiss editor toast after 6s
  useEffect(() => {
    if (editorToast) {
      const timer = setTimeout(() => setEditorToast(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [editorToast]);

  // Background-fetch all cultivation graphics into persistent cache while reading
  useEffect(() => {
    startBackgroundPrefetch();
  }, []);

  // Load novel + chapters list
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        let [n, chs] = await Promise.all([getNovel(activeNovelId), getChapters(activeNovelId)]);
        if (!n || !chs || chs.length === 0) {
          const { sampleNovel, sampleChapters } = await import('../lib/sampleData');
          const { saveNovel, saveChaptersBulk } = await import('../lib/db');
          await saveNovel(sampleNovel);
          await saveChaptersBulk(sampleChapters);
          n = sampleNovel;
          chs = sampleChapters;
        }
        if (isMounted) {
          setNovel(n);
          setChapters(chs || []);
        }
      } catch (e) {
        console.error('Reader load novel error:', e);
      }
    })();
    return () => { isMounted = false; };
  }, [activeNovelId]);

  // Load current chapter
  useEffect(() => {
    let isMounted = true;
    (async () => {
      setLoading(true);
      try {
        let ch = await getChapter(chapterId);
        if (!ch) {
          const { sampleChapters } = await import('../lib/sampleData');
          ch = sampleChapters.find(c => c.id === chapterId) || sampleChapters.find(c => c.novelId === activeNovelId) || sampleChapters[0];
        }
        if (isMounted) {
          setChapter(ch);
        }
      } catch (e) {
        console.error('Reader load chapter error:', e);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    })();
    return () => { isMounted = false; };
  }, [chapterId, activeNovelId]);

  const shouldWaitForPull = shouldWaitForInitialPull({
    locationKey: effectiveLocationKey,
    pullProgressDone,
  });
  const isContentLoading = loading || shouldWaitForPull;

  // Vô hiệu hoá tính năng tự động cuộn mặc định của trình duyệt để tránh nhảy lung tung khi back/forward
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  const handleUpdateSettings = useCallback((updates) => {
    const changesLayout = ['fontFamily', 'fontSize', 'lineHeight', 'readingWidth'].some(
      key => updates[key] !== undefined && updates[key] !== settings[key],
    );
    if (changesLayout) {
      scrollIntentRef.current?.reset();
      const visual = visualAnchorRef.current;
      const anchor = pendingReflowRef.current?.anchor || fontCoordinatorRef.current.activeAnchor
        || (visual && Math.abs(visual.scrollY - window.scrollY) <= 1 ? visual.anchor : getReadingAnchor(document));
      cancelPositioning();
      pendingReflowRef.current = { anchor };
    }
    updateSettings(updates);
  }, [settings, updateSettings, cancelPositioning]);

  // Persist the position measured on native reader input, never the DOM at flush time.
  const saveCurrentPositionImmediate = useCallback(() => {
    clearTimeout(positionTimerRef.current);
    positionTimerRef.current = null;
    const pending = pendingPositionRef.current;
    pendingPositionRef.current = null;
    if (!pending) return false;

    const { novelId, chapterId, anchor, gesture, updatedAt } = pending;
    // A cloud pull or another tab may have supplied newer progress during the debounce.
    if ((getReadingProgress(novelId).updatedAt || 0) !== gesture.updatedAt) return false;

    const key = `scroll_pos_${novelId}_${chapterId}`;
    const { scrollY, ...position } = anchor;
    const savedPosition = JSON.stringify({ ...position, scrollY, time: updatedAt });
    localStorage.setItem(key, savedPosition);
    sessionStorage.setItem(key, savedPosition);
    saveReadingProgress(novelId, { ...position, chapterId, scrollTop: scrollY, updatedAt });
    gesture.updatedAt = updatedAt;
    notifyReadingProgressChanged();
    return true;
  }, []);

  const saveAndFlushPosition = useCallback(() => {
    if (saveCurrentPositionImmediate()) flushReadingProgress();
  }, [saveCurrentPositionImmediate]);

  const handleAddChapter = useCallback(() => {
    if (chapter?.id) {
      saveAndFlushPosition();
      navigate(`/novel/${activeNovelId}/add-chapter`, {
        state: { returnTo: `/novel/${activeNovelId}/read/${chapter.id}` }
      });
    } else {
      navigate(`/novel/${activeNovelId}/add-chapter`);
    }
  }, [chapter?.id, saveAndFlushPosition, navigate, activeNovelId]);

  const handleGoToCultivationFromReader = useCallback(() => {
    if (dismissPromptAllDaoAnhFull) dismissPromptAllDaoAnhFull();
    saveAndFlushPosition();
    sessionStorage.setItem('from_reader', '1');
    sessionStorage.setItem('last_reading_url', window.location.hash ? window.location.hash.slice(1) : (window.location.pathname + window.location.search));
    navigate('/cultivation');
  }, [dismissPromptAllDaoAnhFull, saveAndFlushPosition, navigate]);

  // A different route/content owns a different positioning session.
  useLayoutEffect(() => {
    return () => {
      scrollIntentRef.current?.reset();
      cancelPositioning();
    };
  }, [activeNovelId, chapterId, chapter?.content, cancelPositioning]);

  useLayoutEffect(() => {
    if (!chapter || String(chapter.id) !== chapterId || isContentLoading || !scrollRef.current) return;
    const key = `scroll_pos_${activeNovelId}_${chapter.id}`;
    const parsePosition = (store) => {
      try { return JSON.parse(store.getItem(key)); } catch { return null; }
    };
    const local = parsePosition(localStorage);
    const session = parsePosition(sessionStorage);
    const cached = (local?.time || 0) >= (session?.time || 0) ? (local || session) : session;
    const progress = getReadingProgress(activeNovelId);
    const anchor = cached || (String(progress.chapterId) === chapterId
      ? { ...progress, scrollY: progress.scrollTop, isAtTop: progress.isAtTop ?? (progress.scrollTop === 0 && !progress.percent) }
      : null);
    const coordinator = fontCoordinatorRef.current;
    scrollIntentRef.current?.reset();

    if (searchKeyword) {
      searchPositionTimerRef.current = setTimeout(() => {
        document.querySelector(`.${styles.readerMark}`)?.scrollIntoView({ behavior: 'instant', block: 'center' });
        scrollIntentRef.current?.reset();
        visualAnchorRef.current = { anchor: getReadingAnchor(document), scrollY: window.scrollY };
      }, 150);
      return () => clearTimeout(searchPositionTimerRef.current);
    }
    coordinator.prepare(document, anchor || { paraIndex: 0, isAtTop: true });
    const sessionId = coordinator.scheduleRealignments(document, scrollRef.current);
    return () => coordinator.cancel(sessionId);
  }, [activeNovelId, chapterId, chapter?.id, isContentLoading, searchKeyword]);

  useLayoutEffect(() => {
    const request = pendingReflowRef.current;
    if (!request || !scrollRef.current || isContentLoading) return;
    pendingReflowRef.current = null;
    const coordinator = fontCoordinatorRef.current;
    coordinator.prepare(document, request.anchor);
    const sessionId = coordinator.scheduleRealignments(document, scrollRef.current);
    return () => coordinator.cancel(sessionId);
  }, [settings.fontFamily, settings.fontSize, settings.lineHeight, settings.readingWidth, isContentLoading]);

  // Chu kỳ ngộ đạo 60s lặp lại liên tục (cứ 60s tăng tu vi âm thầm & bắt đầu vòng mới)
  const [cycleOwner] = useState(getActiveProfile);
  const [cycleSeconds, setCycleSeconds] = useState(() => { const saved = localStorage.getItem(getCultivationKey('pending_seconds')); return saved && !isNaN(parseInt(saved, 10)) ? parseInt(saved, 10) : 0; });

  const sharedCycle = cultivation?.realm === 'quy_hu' || cultivation?.realm === 'linh_tang';

  // Record an explicit chapter navigation. Cloud jumps and passive opens preserve the pulled timestamp.
  useEffect(() => {
    if (isContentLoading || !chapter || String(chapter.id) !== chapterId
      || effectiveLocationKey === 'default' || location.state?.passiveReader) return;
    if (!canWriteProgress({ locationKey: effectiveLocationKey, pullProgressDone, hasEngaged: hasUserEngagedRef.current })) return;
    if (getReadingProgress(activeNovelId).chapterId === chapter.id) return;
    const { scrollY, ...position } = getReadingAnchor(document);
    saveReadingProgress(activeNovelId, { ...position, chapterId: chapter.id, scrollTop: scrollY });
    flushReadingProgress();
  }, [chapter?.id, chapterId, isContentLoading, activeNovelId, effectiveLocationKey, pullProgressDone, location.state?.passiveReader]);

  // Bộ đếm ngộ đạo thực tế (mỗi giây tăng 1s, đủ 60s tự động cộng tu vi và rơi cơ duyên)
  useEffect(() => {
    if (!chapter || loading || shouldWaitForPull) return;

    const key = getCultivationKey('pending_seconds', cycleOwner);
    const canRead = () => cycleOwner === getActiveProfile() &&
      (cycleOwner !== 'real' || ownsProgress(cultivation, getCachedUserId()));
    const seconds = () => {
      const value = Number(localStorage.getItem(key));
      return Number.isInteger(value) && value >= 0 && value < 60 ? value : 0;
    };
    // Only the active timer may persist pending seconds. React may replay render updaters.
    const step = () => {
      if (!canRead()) return;
      const next = seconds() + 1;
      if (next === 60) {
        try {
          const grant = cycle => gainReadingExp(activeNovelId, chapter.id, 2000, cycle, cycleOwner);
          const res = sharedCycle ? finishReadingCycle(cycleOwner, getCachedUserId(), grant) : grant();
          if (!res || res.saveFailed) return;
          if (res) {
            if (res.breakthrough) {
              setBreakthroughToast(res.breakthrough);
              setTimeout(() => setBreakthroughToast(null), 5000);
            }
            const dropItem = res.droppedLamp || res.droppedArtifact;
            if (dropItem) {
              const isLegendary = dropItem.tier === 'tien_pham' || dropItem.tier === 'than_pham';
              if (isLegendary) {
                setDroppedLamp(dropItem);
                setTimeout(() => setDroppedLamp(null), 3000); // 3 giây thông báo màn hình đối với tiên phẩm/thần phẩm
              }
            }
          }
        } catch (err) {
          console.error('Lỗi cộng tu vi ngộ đạo:', err);
          return;
        }
      }
      const value = next % 60;
      if (!sharedCycle || next !== 60) localStorage.setItem(key, String(value));
      setCycleSeconds(value);
    };
    const report = err => console.error('Không thể lưu chu kỳ đọc', err);
    const advance = () => {
      try { step(); } catch (err) { report(err); }
    };
    if (!sharedCycle) {
      const timer = setInterval(advance, 1000);
      return () => clearInterval(timer);
    }

    // Two tabs may both have rendered 59 seconds. Serialize the timer, not just the reward.
    const controller = new AbortController();
    const { signal } = controller;
    const mirror = event => {
      if (event.key === key && canRead()) setCycleSeconds(seconds());
    };
    window.addEventListener('storage', mirror);
    if (!navigator.locks?.request) {
      const stop = startFallbackTimer(seconds, advance, report);
      return () => { stop(); window.removeEventListener('storage', mirror); };
    }
    navigator.locks.request('tcl-reader-' + key, {signal}, () => {
      if (signal.aborted) return;
      if (canRead()) setCycleSeconds(seconds());
      return new Promise(resolve => {
        const timer = setInterval(advance, 1000);
        signal.addEventListener('abort', () => { clearInterval(timer); resolve(); }, {once:true});
      });
    }).catch(error => {
      if (!signal.aborted) console.error('Không thể mở bộ đếm tu luyện', error);
    });
    return () => {
      window.removeEventListener('storage', mirror);
      controller.abort();
    };
  }, [chapter?.id, loading, shouldWaitForPull, activeNovelId, gainReadingExp, cycleOwner, cultivation?.quyHuOwner, sharedCycle]);

  useLayoutEffect(() => {
    if (!chapter || String(chapter.id) !== chapterId || isContentLoading) return;

    const handleVisualScroll = () => {
      const y = window.scrollY;
      setBarVisible(y < lastScrollY.current || y < 80);
      lastScrollY.current = y;
      setSelectionData(prev => (prev ? null : prev));
    };
    const intent = trackReaderScroll(window, {
      onIntent: () => {
        hasUserEngagedRef.current = true;
        lastUserInteractionTimeRef.current = Date.now();
        gestureRef.current = { updatedAt: getReadingProgress(activeNovelId).updatedAt || 0 };
        cancelPositioning(true);
      },
      onScroll: () => {
        lastUserInteractionTimeRef.current = Date.now();
        const anchor = getReadingAnchor(document);
        lastRecordedScrollRef.current = anchor;
        visualAnchorRef.current = { anchor, scrollY: anchor.scrollY };
        const gesture = gestureRef.current;
        if (!canWriteProgress({ locationKey: effectiveLocationKey, pullProgressDone, hasEngaged: hasUserEngagedRef.current })
          || !gesture || (getReadingProgress(activeNovelId).updatedAt || 0) !== gesture.updatedAt) return;
        pendingPositionRef.current = {
          novelId: activeNovelId, chapterId: chapter.id, anchor, gesture,
          updatedAt: Math.max(Date.now(), gesture.updatedAt + 1),
        };
        if (positionTimerRef.current === null) {
          positionTimerRef.current = setTimeout(saveCurrentPositionImmediate, 180);
        }
      },
    });
    scrollIntentRef.current = intent;
    window.addEventListener('scroll', handleVisualScroll, { passive: true });
    const realignAfterLayout = () => {
      const coordinator = fontCoordinatorRef.current;
      const visual = visualAnchorRef.current;
      if (coordinator.activeAnchor || !visual) return;
      intent.reset();
      coordinator.prepare(document, visual.anchor);
      const sessionId = coordinator.currentSessionId;
      coordinator.realign(document, sessionId);
      coordinator.cancel(sessionId);
    };
    const onFontsLoaded = (event) => {
      if (!scrollRef.current) return;
      const families = getComputedStyle(scrollRef.current).fontFamily.split(',').map(name => name.replace(/['"]/g, '').trim());
      if (event.fontfaces.some(face => families.includes(face.family.replace(/['"]/g, '')))) realignAfterLayout();
    };
    // Responsive styles and typography transitions can settle after window.resize.
    const content = scrollRef.current;
    let contentWidth = content.clientWidth;
    let contentHeight = content.clientHeight;
    const contentObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const { clientWidth, clientHeight } = content;
      if (clientWidth === contentWidth && clientHeight === contentHeight) return;
      contentWidth = clientWidth;
      contentHeight = clientHeight;
      realignAfterLayout();
    });
    contentObserver?.observe(content);
    let viewportWidth = window.innerWidth;
    const onResize = () => {
      // Mobile browser chrome can resize the viewport during a native fling.
      if (window.innerWidth === viewportWidth) return;
      viewportWidth = window.innerWidth;
      realignAfterLayout();
    };
    window.addEventListener('resize', onResize);
    document.fonts?.addEventListener('loadingdone', onFontsLoaded);
    const onHidden = () => {
      if (document.visibilityState === 'hidden') saveAndFlushPosition();
    };
    // Capture before App's global pagehide/visibility flush handlers.
    document.addEventListener('visibilitychange', onHidden, true);
    window.addEventListener('pagehide', saveAndFlushPosition, true);
    window.addEventListener('beforeunload', saveAndFlushPosition, true);

    return () => {
      intent.dispose();
      scrollIntentRef.current = null;
      window.removeEventListener('scroll', handleVisualScroll);
      window.removeEventListener('resize', onResize);
      contentObserver?.disconnect();
      document.fonts?.removeEventListener('loadingdone', onFontsLoaded);
      document.removeEventListener('visibilitychange', onHidden, true);
      window.removeEventListener('pagehide', saveAndFlushPosition, true);
      window.removeEventListener('beforeunload', saveAndFlushPosition, true);
      saveAndFlushPosition();
    };
  }, [chapter?.id, chapterId, isContentLoading, activeNovelId, effectiveLocationKey, pullProgressDone, cancelPositioning, saveCurrentPositionImmediate, saveAndFlushPosition]);

  // Hoàn tác thay đổi vừa thực hiện
  const handleUndo = useCallback(async () => {
    if (!historyStackRef.current.length) return;
    const previous = historyStackRef.current.pop();
    if (!previous || !chapter) return;

    const restoredChapter = {
      ...chapter,
      title: previous.title,
      content: previous.content,
    };

    try {
      const { saveChapter } = await import('../lib/db');
      await saveChapter(restoredChapter);
      setChapter(restoredChapter);
      setEditorToast({
        message: 'Đã hoàn tác lại nội dung trước đó!',
        onUndo: null,
      });
    } catch (err) {
      console.error('Lỗi hoàn tác chương:', err);
    }
  }, [chapter]);

  // Bắt sự kiện người dùng bôi đen chữ trong nội dung chương
  const handleSelection = useCallback(() => {
    // Nếu đang mở hộp thoại chỉnh sửa thì không cập nhật vùng chọn để tránh xóa đè
    if (editModalOpen) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      return;
    }

    // Tự động mở rộng vùng bôi đen ra toàn bộ chữ (tránh đứt đoạn như "guy" thay vì "nguyệt")
    const isPrecise = getPreciseSelectionSetting();
    const range = expandSelectionToWordBoundaries(sel, isPrecise);
    if (!range) return;

    const rawText = sel.toString();
    if (!rawText || !rawText.trim()) {
      setSelectionData(null);
      return;
    }

    if (!scrollRef.current || !scrollRef.current.contains(range.commonAncestorContainer)) {
      setSelectionData(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelectionData(null);
      return;
    }

    // Tọa độ hiển thị thanh công cụ nổi ngay trên đoạn chữ (trên desktop)
    const toolbarWidth = 360;
    let x = rect.left + rect.width / 2;
    x = Math.max(16 + toolbarWidth / 2, Math.min(window.innerWidth - 16 - toolbarWidth / 2, x));

    let y = rect.top - 46;
    let placement = 'top';
    if (y < 65) {
      y = rect.bottom + 10;
      placement = 'bottom';
    }

    // Đếm số lần xuất hiện trong chương theo Unicode word boundary
    let matchCount = 0;
    if (chapter?.content) {
      matchCount = countOccurrences(chapter.content, rawText, { matchCase: false, wholeWord: true });
    }

    // Xác định đoạn văn cụ thể hoặc tiêu đề
    const startPEl = range.startContainer.parentElement?.closest('[data-para-index]');
    const endPEl = range.endContainer.parentElement?.closest('[data-para-index]');
    const titleEl = range.startContainer.parentElement?.closest('h2');

    let isTitle = false;
    let startParaIndex = null;
    let endParaIndex = null;
    let startOffset = 0;
    let endOffset = 0;

    if (titleEl) {
      isTitle = true;
      startOffset = getTextOffsetInNode(titleEl, range.startContainer, range.startOffset);
      endOffset = getTextOffsetInNode(titleEl, range.endContainer, range.endOffset);
      // Offsets in a normalized display label may not exist in the stored title.
      const original = chapter.title;
      const display = formatChapterTitle(original);
      if (original !== display) {
        const delta = original.length - display.length;
        if (original.endsWith(display.slice(startOffset))) {
          startOffset += delta;
          endOffset += delta;
        } else if (!original.startsWith(display.slice(0, endOffset))) {
          setSelectionData(null);
          return;
        }
      }
    } else if (startPEl && endPEl) {
      startParaIndex = parseInt(startPEl.getAttribute('data-para-index'), 10);
      endParaIndex = parseInt(endPEl.getAttribute('data-para-index'), 10);
      startOffset = getTextOffsetInNode(startPEl, range.startContainer, range.startOffset);
      endOffset = getTextOffsetInNode(endPEl, range.endContainer, range.endOffset);
    }

    setSelectionData({
      selectedText: rawText,
      position: { x, y, placement },
      matchCount,
      isTitle,
      startParaIndex,
      endParaIndex,
      startOffset,
      endOffset,
    });
  }, [chapter, editModalOpen]);

  // Lắng nghe thay đổi vùng chọn (selectionchange)
  useEffect(() => {
    let timeoutId = null;
    const onSelectionChange = () => {
      // Khi hộp thoại sửa đang mở thì hoàn toàn bỏ qua sự kiện chọn văn bản
      if (editModalOpen) return;

      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          setSelectionData(null);
        } else {
          handleSelection();
        }
      }, 150);
    };

    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [handleSelection, editModalOpen]);

  // Mở hộp thoại sửa và cố định snapshot văn bản đang chọn
  const handleOpenEdit = useCallback((scope = 'single') => {
    if (!selectionData) return;
    setActiveEditTarget({ ...selectionData });
    setInitialEditScope(scope);
    setEditModalOpen(true);
    setSelectionData(null);
  }, [selectionData]);

  // Áp dụng thay đổi nội dung (sửa, xóa hẳn, thay thế toàn bộ)
  const applyTextChange = useCallback(async ({ newText, scope, directTarget }) => {
    const target = directTarget || activeEditTarget || selectionData;
    if (!chapter || !target) return;

    const { selectedText, isTitle, startParaIndex, endParaIndex, startOffset, endOffset } = target;

    // Lưu trạng thái trước khi sửa vào ngăn xếp hoàn tác
    historyStackRef.current.push({
      content: chapter.content,
      title: chapter.title,
    });

    let updatedContent = chapter.content;
    let updatedTitle = chapter.title;

    // Nếu phạm vi là TOÀN BỘ TRUYỆN
    if (scope === 'novel') {
      try {
        const { replaceTextInNovel } = await import('../lib/db');
        const res = await replaceTextInNovel(activeNovelId, selectedText, newText, {
          matchCase: false,
          wholeWord: true,
          inTitle: true,
        });

        // Cập nhật chương hiện tại nếu có thay đổi
        if (res.modifiedChapters && res.modifiedChapters.length > 0) {
          const cur = res.modifiedChapters.find(c => c.id === chapter.id);
          if (cur) {
            setChapter(cur);
          }
        }

        // Xóa vùng chọn trên trình duyệt
        if (window.getSelection) {
          window.getSelection().removeAllRanges();
        }
        setSelectionData(null);
        setEditModalOpen(false);
        setActiveEditTarget(null);

        const isDeleted = !newText || newText.trim() === '';
        const message = isDeleted
          ? `Đã xóa ${res.totalReplacements} vị trí trong ${res.modifiedChaptersCount} chương toàn bộ truyện!`
          : `Đã thay thế ${res.totalReplacements} vị trí trong ${res.modifiedChaptersCount} chương toàn bộ truyện!`;

        setEditorToast({
          message,
          onUndo: res.snapshotId ? async () => {
            try {
              const { restoreNovelSnapshot } = await import('../lib/db');
              const restoreRes = await restoreNovelSnapshot(res.snapshotId);
              if (restoreRes.restoredChapters && restoreRes.restoredChapters.length > 0 && chapter) {
                const restoredCur = restoreRes.restoredChapters.find(c => c.id === chapter.id);
                if (restoredCur) {
                  setChapter(restoredCur);
                }
              }
              setEditorToast({
                message: `Đã khôi phục thành công ${restoreRes.restoredChaptersCount} chương về trạng thái ban đầu!`,
              });
            } catch (undoErr) {
              console.error('Lỗi hoàn tác toàn bộ truyện:', undoErr);
              if (undoErr.code === 'SNAPSHOT_CONFLICT' && Array.isArray(undoErr.conflicts)) {
                const conflictDetails = undoErr.conflicts
                  .map((c) => `- ${formatChapterTitle(c.title) || c.id}: ${c.reason}`)
                  .join('\n');
                alert(
                  `HOÀN TÁC BỊ HỦY DO XUNG ĐỘT DỮ LIỆU:\n\n${undoErr.message}\n\nDanh sách xung đột:\n${conflictDetails}\n\nBản sao lưu vẫn được bảo toàn an toàn.`
                );
              } else {
                alert('Không thể hoàn tác: ' + (undoErr.message || undoErr));
              }
            }
          } : undefined,
        });
      } catch (err) {
        console.error('Lỗi thay thế toàn bộ truyện:', err);
        alert('Không thể thực hiện thay thế toàn truyện: ' + (err.message || err));
      }
      return;
    }

    if (scope === 'all') {
      // Thay thế hoặc xóa toàn bộ lần xuất hiện trong chương theo Unicode word boundary
      const contentRes = replaceOccurrences(updatedContent, selectedText, newText, {
        matchCase: false,
        wholeWord: true,
      });
      updatedContent = contentRes.newText;

      if (updatedTitle) {
        const titleRes = replaceOccurrences(updatedTitle, selectedText, newText, {
          matchCase: false,
          wholeWord: true,
        });
        updatedTitle = titleRes.newText;
      }
    } else {
      if (isTitle) {
        const before = updatedTitle.slice(0, startOffset);
        const after = updatedTitle.slice(endOffset);
        updatedTitle = before + newText + after;
      } else if (startParaIndex !== null && endParaIndex !== null) {
        const currentParagraphs = updatedContent.split('\n\n').filter(p => p.trim());

        if (startParaIndex === endParaIndex) {
          const targetP = currentParagraphs[startParaIndex] || '';
          let sOff = startOffset;
          let eOff = endOffset;

          // Kiểm tra khớp chuỗi và tìm vị trí tương ứng nếu có lệch nhẹ
          if (targetP.slice(sOff, eOff) !== selectedText) {
            const idx = targetP.indexOf(selectedText, Math.max(0, sOff - 15));
            if (idx !== -1 && Math.abs(idx - sOff) < 40) {
              sOff = idx;
              eOff = idx + selectedText.length;
            } else {
              const fallbackIdx = targetP.indexOf(selectedText);
              if (fallbackIdx !== -1) {
                sOff = fallbackIdx;
                eOff = fallbackIdx + selectedText.length;
              }
            }
          }

          const newP = targetP.slice(0, sOff) + newText + targetP.slice(eOff);
          const splittedP = newP.split('\n\n').filter(p => p.trim());

          if (splittedP.length === 0) {
            currentParagraphs.splice(startParaIndex, 1);
          } else {
            currentParagraphs.splice(startParaIndex, 1, ...splittedP);
          }
        } else {
          // Bôi đen trải dài nhiều đoạn văn
          const startP = currentParagraphs[startParaIndex] || '';
          const endP = currentParagraphs[endParaIndex] || '';
          const before = startP.slice(0, startOffset);
          const after = endP.slice(endOffset);
          const merged = (before + newText + after).split('\n\n').filter(p => p.trim());

          const deleteCount = endParaIndex - startParaIndex + 1;
          currentParagraphs.splice(startParaIndex, deleteCount, ...merged);
        }

        updatedContent = currentParagraphs.join('\n\n');
      }
    }

    const updatedChapter = {
      ...chapter,
      title: updatedTitle,
      content: updatedContent,
    };

    try {
      const { saveChapter } = await import('../lib/db');
      await saveChapter(updatedChapter);
      setChapter(updatedChapter);

      // Xóa vùng chọn trên trình duyệt
      if (window.getSelection) {
        window.getSelection().removeAllRanges();
      }
      setSelectionData(null);
      setEditModalOpen(false);
      setActiveEditTarget(null);

      const isDeleted = !newText || newText.trim() === '';
      const message = isDeleted
        ? (scope === 'all' ? 'Đã xóa toàn bộ các đoạn trùng khớp trong chương!' : 'Đã xóa đoạn chữ thành công!')
        : (scope === 'all' ? 'Đã thay thế toàn bộ các vị trí trong chương!' : 'Đã lưu thay đổi vào chương thành công!');

      setEditorToast({
        message,
        onUndo: handleUndo,
      });
    } catch (err) {
      console.error('Lỗi lưu chương:', err);
      alert('Không thể lưu nội dung chương: ' + (err.message || err));
    }
  }, [chapter, activeEditTarget, selectionData, handleUndo]);

  // Navigate to adjacent chapters
  const currentIndex = chapters.findIndex(c => c.id === chapterId);
  const prevChapter = currentIndex > 0 ? chapters[currentIndex - 1] : null;
  const nextChapter = currentIndex < chapters.length - 1 ? chapters[currentIndex + 1] : null;

  const goToChapter = useCallback((ch) => {
    if (ch) {
      isInitialPassiveOpenRef.current = false;
      hasUserEngagedRef.current = true;
      saveAndFlushPosition();
      const queryStr = searchKeyword ? `?q=${encodeURIComponent(searchKeyword)}` : '';
      navigate(`/novel/${activeNovelId}/read/${ch.id}${queryStr}`);
    }
  }, [navigate, activeNovelId, searchKeyword, saveAndFlushPosition]);

  const clearHighlight = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    setSearchParams(next);
  };

  const theme = READING_THEMES[settings.theme] || READING_THEMES.dark;
  const fontCss = FONT_OPTIONS.find(f => f.id === settings.fontFamily)?.css || READER_SERIF_STACK;

  // Split content into paragraphs
  const paragraphs = chapter?.content
    ? chapter.content.split('\n\n').filter(p => p.trim())
    : [];

  return (
    <div
      className={styles.page}
      style={{ backgroundColor: theme.bg, color: theme.text }}
      id="reader-page"
    >
      {/* ===== TOP BAR ===== */}
      <div className={`${styles.topBar} ${!barVisible ? styles.topBarHidden : ''}`}>
        <div className={styles.topBarInner}>
          <button
            type="button"
            className={styles.topBtn}
            onClick={() => {
              saveAndFlushPosition();
              navigate(`/novel/${activeNovelId}`);
            }}
            title="Quay lại truyện"
            aria-label="Quay lại truyện"
          >
            <Icon name="arrow-left" size={18} />
          </button>

          <div className={styles.meditationBadgeWrap}>
            <div
              className={styles.meditationPill}
              title="Mỗi chu kỳ 60s tĩnh tâm đọc sẽ hấp thu một luồng linh khí tu vi (lặp lại liên tục)"
            >
              <div className={styles.meditationRingWrap}>
                <svg className={styles.meditationRingSvg} width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                  <circle className={styles.meditationRingBg} cx="12" cy="12" r="9" strokeWidth="2.2" fill="none" />
                  <circle
                    className={styles.meditationRingFg}
                    cx="12"
                    cy="12"
                    r="9"
                    strokeWidth="2.2"
                    fill="none"
                    strokeDasharray={2 * Math.PI * 9}
                    strokeDashoffset={2 * Math.PI * 9 * (1 - Math.min(60, cycleSeconds) / 60)}
                    transform="rotate(-90 12 12)"
                  />
                </svg>
                <span className={styles.meditationPillIcon}>
                  <Icon name="meditation" size={12} />
                </span>
              </div>
              <span className={styles.meditationPillText}>
                Ngộ đạo <strong className={styles.meditationSec}>{cycleSeconds}</strong>/60s
              </span>
            </div>
          </div>

          <div className={styles.topBarSpacer} />

          <div className={styles.topBtns}>
            <div className={styles.cultivationBtnWrap}>
              <button
                type="button"
                className={styles.topBtn}
                onMouseEnter={() => prefetchLazyRoutes([() => import('../components/cultivation/CultivationModal')])}
                onTouchStart={() => prefetchLazyRoutes([() => import('../components/cultivation/CultivationModal')])}
                onClick={() => {
                  saveAndFlushPosition();
                  sessionStorage.setItem('from_reader', '1');
                  sessionStorage.setItem('last_reading_url', window.location.hash ? window.location.hash.slice(1) : (window.location.pathname + window.location.search));
                  clearUnreadDrops();
                  navigate('/cultivation');
                }}
                title="Bảng Tu Vi & Cơ Duyên"
                aria-label="Xem Bảng Tu Vi"
                style={{ color: '#ffd21f' }}
              >
                <Icon name="bolt" size={18} />
              </button>
              {unreadDropsCount > 0 && (
                <span
                  className={`${styles.unreadRedDot} ${unreadDropsCount === 1 ? styles.unreadRedDotDotOnly : ''}`}
                  title={`${unreadDropsCount} cơ duyên chưa đọc`}
                >
                  {unreadDropsCount > 1 ? (unreadDropsCount > 99 ? '99+' : unreadDropsCount) : ''}
                </span>
              )}
            </div>

            <button
              type="button"
              className={styles.topBtn}
              onClick={() => setGlobalReplaceOpen(true)}
              title="Tìm & Thay thế toàn bộ truyện"
              aria-label="Tìm & Thay thế toàn bộ truyện"
            >
              <Icon name="replace" size={18} />
            </button>

            <button
              type="button"
              className={styles.topBtn}
              onClick={handleAddChapter}
              title="Thêm chương mới"
              aria-label="Thêm chương"
            >
              <Icon name="plus" size={18} />
            </button>

            <button
              type="button"
              className={styles.topBtn}
              onClick={() => {
                scrollIntentRef.current?.reset();
                setSettingsOpen(true);
              }}
              title="Tuỳ chỉnh cài đặt đọc"
              aria-label="Cài đặt đọc"
            >
              <Icon name="sliders" size={18} strokeWidth={1.75} />
            </button>

            <button
              type="button"
              className={styles.topBtn}
              onClick={() => setTocOpen(true)}
              title="Mục lục chương"
              aria-label="Mục lục chương"
            >
              <Icon name="list" size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Floating search badge if navigating from search */}
      {searchKeyword && (
        <div className={styles.highlightBadgeBar}>
          <span><Icon name="search" size={13} /> Khớp từ khoá: "<strong>{searchKeyword}</strong>"</span>
          <button className={styles.clearHighlightBtn} onClick={clearHighlight} title="Tắt highlight">
            ✕ Tắt
          </button>
        </div>
      )}

      {/* Full-Screen Breakthrough Celebration Overlay */}
      {breakthroughToast && (
        <BreakthroughModal data={breakthroughToast} onClose={() => setBreakthroughToast(null)} />
      )}

      {/* Lucky Life Lamp Drop Celebration Modal */}
      {droppedLamp && (
        <div className={styles.lampDropOverlay} onClick={() => setDroppedLamp(null)}>
          <div className={styles.lampDropModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.lampDropAura} />
            <span className={styles.lampDropBadge}>✦ THƯỢNG CỔ CƠ DUYÊN ✦</span>
            <span className={styles.lampDropIcon}><GlyphIcon value={droppedLamp.iconKey || droppedLamp.icon} size={32} /></span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, margin: '4px 0' }}>
              <h3 className={styles.lampDropTitle} style={{ color: droppedLamp.color || '#ffcc00', margin: 0 }}>
                {droppedLamp.name}
              </h3>
              {droppedLamp.tier && LAMP_TIERS[droppedLamp.tier] && (
                <span
                  className="badge"
                  style={{
                    backgroundColor: LAMP_TIERS[droppedLamp.tier].bg,
                    color: LAMP_TIERS[droppedLamp.tier].color,
                    borderColor: LAMP_TIERS[droppedLamp.tier].border,
                    fontSize: 10,
                    padding: '2px 8px',
                  }}
                >
                  {LAMP_TIERS[droppedLamp.tier].name}
                </span>
              )}
            </div>
            <p className={styles.lampDropPoem}>"{droppedLamp.poem}"</p>
            <p className={styles.lampDropDesc}>{droppedLamp.desc}</p>
            <div className={styles.lampDropActions}>
              <button
                className="btn-gold"
                onClick={() => {
                  saveAndFlushPosition();
                  sessionStorage.setItem('from_reader', '1');
                  sessionStorage.setItem('last_reading_url', window.location.hash ? window.location.hash.slice(1) : (window.location.pathname + window.location.search));
                  setDroppedLamp(null);
                  navigate('/cultivation');
                }}
              >
                <Icon name="lantern" size={14} /> Xem Trong Bảng Tu Vi
              </button>
              <button className="btn-ghost" onClick={() => setDroppedLamp(null)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== CONTENT ===== */}
      <main
        className={styles.content}
        ref={scrollRef}
        onMouseUp={handleSelection}
        onTouchEnd={handleSelection}
        style={{
          fontSize: `${settings.fontSize}px`,
          fontFamily: fontCss,
          lineHeight: settings.lineHeight,
          '--reader-content-width': `${settings.readingWidth}%`,
        }}
      >
        {isContentLoading && (
          <div className={styles.loadingWrap}>
            <div className="spinner" style={{ borderTopColor: theme.accent }} />
          </div>
        )}

        {!isContentLoading && chapter && (
          <>
            <nav className={styles.chapterNavTop}>
              <button
                type="button"
                className={styles.navBtn}
                style={{
                  color: prevChapter ? theme.accent : `${theme.text}55`,
                  borderColor: prevChapter ? `${theme.accent}60` : `${theme.text}25`,
                  backgroundColor: prevChapter ? `${theme.accent}14` : 'transparent',
                }}
                onClick={() => goToChapter(prevChapter)}
                disabled={!prevChapter}
                aria-label="Chương trước"
              >
                ← Chương trước
              </button>
              <button
                type="button"
                className={styles.tocBtn}
                onClick={() => setTocOpen(true)}
                style={{
                  color: theme.accent,
                  borderColor: `${theme.accent}60`,
                  backgroundColor: `${theme.accent}14`,
                }}
                title="Mục lục chương"
                aria-label="Mục lục chương"
              >
                <Icon name="list" size={18} />
              </button>
              <button
                type="button"
                className={styles.navBtn}
                style={{
                  color: nextChapter ? theme.accent : `${theme.text}55`,
                  borderColor: nextChapter ? `${theme.accent}60` : `${theme.text}25`,
                  backgroundColor: nextChapter ? `${theme.accent}14` : 'transparent',
                }}
                onClick={() => goToChapter(nextChapter)}
                disabled={!nextChapter}
                aria-label="Chương sau"
              >
                Chương sau →
              </button>
            </nav>

            <h2
              className={styles.chapterTitle}
              style={{ color: theme.accent, fontFamily: fontCss }}
            >
              {highlightText(formatChapterTitle(chapter.title), searchKeyword, styles.readerMark)}
            </h2>

            {paragraphs.map((p, i) => (
              <p key={i} id={`para-${i}`} data-para-index={i} className={styles.paragraph}>
                {highlightText(p, searchKeyword, styles.readerMark)}
              </p>
            ))}
          </>
        )}

        {!isContentLoading && !chapter && (
          <div className={styles.notFound}>
            <p>Không tìm thấy nội dung chương này.</p>
            <button className="btn-ghost" onClick={() => navigate(`/novel/${activeNovelId}`)}>
              ← Quay lại
            </button>
          </div>
        )}
      </main>

      {/* ===== CHAPTER NAVIGATION ===== */}
      {!isContentLoading && (
        <nav
          className={styles.chapterNav}
          style={{
            backgroundColor: `${theme.bg}ee`,
            borderColor: `${theme.accent}30`,
          }}
        >
          <button
            type="button"
            className={styles.navBtn}
            style={{
              color: prevChapter ? theme.accent : `${theme.text}55`,
              borderColor: prevChapter ? `${theme.accent}60` : `${theme.text}25`,
              backgroundColor: prevChapter ? `${theme.accent}14` : 'transparent',
            }}
            onClick={() => goToChapter(prevChapter)}
            disabled={!prevChapter}
            aria-label="Chương trước"
          >
            ← Chương trước
          </button>
          <button
            type="button"
            className={styles.tocBtn}
            onClick={() => setTocOpen(true)}
            style={{
              color: theme.accent,
              borderColor: `${theme.accent}60`,
              backgroundColor: `${theme.accent}14`,
            }}
            title="Mục lục chương"
            aria-label="Mục lục chương"
          >
            <Icon name="list" size={18} />
          </button>
          <button
            type="button"
            className={styles.navBtn}
            style={{
              color: nextChapter ? theme.accent : `${theme.text}55`,
              borderColor: nextChapter ? `${theme.accent}60` : `${theme.text}25`,
              backgroundColor: nextChapter ? `${theme.accent}14` : 'transparent',
            }}
            onClick={() => goToChapter(nextChapter)}
            disabled={!nextChapter}
            aria-label="Chương sau"
          >
            Chương sau →
          </button>
        </nav>
      )}

      {/* Footer credit */}
      <div className={styles.footerCredit} style={{ color: `${theme.text}40` }}>
        Thiết kế bởi <span style={{ color: `${theme.text}60` }}>Minh Đỗ</span>
      </div>

      {/* ToC bottom sheet */}
      <TableOfContents
        isOpen={tocOpen}
        onClose={() => setTocOpen(false)}
        chapters={chapters}
        currentChapterId={chapterId}
        onSelectChapter={(ch) => {
          isInitialPassiveOpenRef.current = false;
          hasUserEngagedRef.current = true;
          saveAndFlushPosition();
          navigate(`/novel/${activeNovelId}/read/${ch.id}`);
        }}
      />

      {/* Reading settings */}
      <ReadingSettings
        isOpen={settingsOpen}
        onClose={() => {
          scrollIntentRef.current?.reset();
          setSettingsOpen(false);
        }}
        settings={settings}
        onUpdate={handleUpdateSettings}
      />

      {/* Cultivation Modal - only rendered when open with zero layout shift/spinner */}
      {cultivationOpen && (
        <Suspense fallback={null}>
          <CultivationModal
            isOpen={cultivationOpen}
            onClose={() => setCultivationOpen(false)}
          />
        </Suspense>
      )}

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
        onGoTribulation={handleGoToCultivationFromReader}
        onDismiss={() => dismissPromptAllDaoAnhFull && dismissPromptAllDaoAnhFull()}
      />

      {/* Floating selection toolbar for in-place edit/delete */}
      {selectionData && !editModalOpen && (
        <SelectionToolbar
          position={selectionData.position}
          selectedText={selectionData.selectedText}
          matchCount={selectionData.matchCount}
          preciseSelection={preciseSelection}
          onTogglePreciseSelection={(val) => {
            setPreciseSelection(val);
            setPreciseSelectionSetting(val);
          }}
          onOpenEdit={() => handleOpenEdit('single')}
          onOpenReplaceAll={() => handleOpenEdit('all')}
          onDeleteDirect={() => {
            if (selectionData) {
              applyTextChange({ newText: '', scope: 'single', directTarget: selectionData });
            }
          }}
          onClose={() => setSelectionData(null)}
        />
      )}

      {/* In-depth text editor modal */}
      <ChapterTextEditModal
        isOpen={editModalOpen}
        targetData={activeEditTarget}
        initialScope={initialEditScope}
        novelId={activeNovelId}
        novelTitle={novel?.title}
        onSave={applyTextChange}
        onDelete={({ scope }) => applyTextChange({ newText: '', scope })}
        onClose={() => {
          setEditModalOpen(false);
          setActiveEditTarget(null);
        }}
      />

      {/* Global Find & Replace Modal for entire novel */}
      <GlobalReplaceModal
        isOpen={globalReplaceOpen}
        onClose={() => setGlobalReplaceOpen(false)}
        novelId={activeNovelId}
        novelTitle={novel?.title}
        onSuccess={(res) => {
          if (res.modifiedChapters && res.modifiedChapters.length > 0 && chapter) {
            const cur = res.modifiedChapters.find(c => c.id === chapter.id);
            if (cur) {
              setChapter(cur);
            }
          }
          setEditorToast({
            message: `Đã thay thế ${res.totalReplacements} vị trí trong ${res.modifiedChaptersCount} chương toàn bộ truyện!`,
          });
        }}
      />

      {/* Undo / Editor Toast notification */}
      {editorToast && (
        <div className={selectionStyles.editorToast} role="status" aria-live="polite">
          <span className={selectionStyles.toastIconWrap} aria-hidden="true">
            <Icon name="check" size={13} className={selectionStyles.toastIcon} />
          </span>
          <span className={selectionStyles.toastMessage}>{editorToast.message}</span>
          {editorToast.onUndo && (
            <button
              type="button"
              className={selectionStyles.undoBtn}
              onClick={editorToast.onUndo}
            >
              Hoàn tác
            </button>
          )}
          <button
            type="button"
            className={selectionStyles.toastCloseBtn}
            onClick={() => setEditorToast(null)}
            title="Đóng thông báo"
            aria-label="Đóng thông báo"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      {/* Cross-device Sync Toast */}
      {syncToast && (
        <div style={{
          position: 'fixed',
          bottom: '80px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#0f172a',
          color: '#f8fafc',
          border: '1px solid #38bdf8',
          padding: '10px 16px',
          borderRadius: '8px',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          fontSize: '0.88rem',
        }}>
          <span>{syncToast.message}</span>
          {syncToast.canRevert && prevJumpPosRef.current && (
            <button
              onClick={() => {
                isInitialPassiveOpenRef.current = false;
                hasUserEngagedRef.current = true;
                const prev = prevJumpPosRef.current;
                if (prev) {
                  if (prev.chapterId && prev.chapterId !== chapter?.id) {
                    navigate(`/novel/${activeNovelId}/read/${prev.chapterId}`);
                  } else {
                    scrollIntentRef.current?.start(Math.sign(prev.scrollY - window.scrollY));
                    window.scrollTo({ top: prev.scrollY, behavior: 'instant' });
                  }
                }
                setSyncToast(null);
              }}
              style={{
                background: 'rgba(56, 189, 248, 0.2)',
                color: '#38bdf8',
                border: '1px solid #38bdf8',
                padding: '3px 8px',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '0.8rem',
              }}
            >
              Quay lại vị trí cũ
            </button>
          )}
          {syncToast.type === 'proposal' && syncToast.targetProgress && (
            <button
              onClick={() => {
                isInitialPassiveOpenRef.current = false;
                hasUserEngagedRef.current = true;
                const target = syncToast.targetProgress;
                if (target.chapterId && target.chapterId !== chapter?.id) {
                  navigate(`/novel/${activeNovelId}/read/${target.chapterId}`, { state: { passiveReader: true } });
                } else if (scrollRef.current) {
                  scrollIntentRef.current?.reset();
                  cancelPositioning();
                  fontCoordinatorRef.current.prepare(document, { ...target, fromCloud: true });
                  fontCoordinatorRef.current.scheduleRealignments(document, scrollRef.current);
                }
                setSyncToast(null);
              }}
              style={{
                background: '#38bdf8',
                color: '#0f172a',
                border: 'none',
                padding: '3px 8px',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}
            >
              Chuyển tới
            </button>
          )}
          <button
            onClick={() => setSyncToast(null)}
            style={{
              background: 'transparent',
              color: '#94a3b8',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.9rem',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Scroll to top FAB */}
      <ScrollToTop onScrollStart={() => scrollIntentRef.current?.start(-1)} />
    </div>
  );
}

/**
 * Tính toán độ lệch ký tự chính xác (character offset) trong cây DOM của đoạn văn
 */
function getTextOffsetInNode(rootEl, targetNode, targetOffset) {
  let charCount = 0;
  let found = false;

  if (targetNode === rootEl && targetNode.nodeType === Node.ELEMENT_NODE) {
    for (let i = 0; i < targetOffset && i < targetNode.childNodes.length; i++) {
      charCount += targetNode.childNodes[i].textContent.length;
    }
    return charCount;
  }

  function walk(node) {
    if (found) return;
    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        charCount += targetOffset;
      } else {
        for (let i = 0; i < targetOffset && i < node.childNodes.length; i++) {
          charCount += node.childNodes[i].textContent.length;
        }
      }
      found = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      charCount += node.textContent.length;
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]);
        if (found) return;
      }
    }
  }

  walk(rootEl);
  return charCount;
}

// expandSelectionToWordBoundaries is imported from ../lib/selectionUtils

function highlightText(text, keyword, markClassName) {
  if (!keyword || !text) return text;
  const escaped = escapeRegExp(keyword);
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === keyword.toLowerCase() ? (
      <mark key={i} className={markClassName}>
        {part}
      </mark>
    ) : (
      part
    )
  );
}
