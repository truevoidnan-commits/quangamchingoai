import { formatChapterTitle } from '../lib/chapterHeader';
import ChapterWindow from '../components/ChapterWindow';
import { tryMatchChapterHeader } from '../lib/chapterHeader';
import usePersistedSort from '../hooks/usePersistedSort';
import { useState, useEffect, useTransition, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getNovel, getChapters, deleteChapterDB, searchChapters } from '../lib/db';
import { getReadingProgress, updateLibraryItem, getLibrary, isVaultSessionUnlocked } from '../lib/storage';
import { parseNovelSourceUrl } from '../lib/novelSourceUrl';
import { pullNovelProgressNow, resyncNovel } from '../lib/sync/syncEngine.js';
import Icon, { IconRefresh } from '../components/ui/Icon';
import Footer from '../components/layout/Footer';
import TextBackdrop from '../components/layout/TextBackdrop';
import BottomSheet from '../components/ui/BottomSheet';
import PopoverMenu from '../components/ui/PopoverMenu';
import GlobalReplaceModal from '../components/reader/GlobalReplaceModal';
import {
  IconSearch,
  IconPlay,
  IconRewind,
  IconDownload,
  IconEdit,
  IconTrash,
  IconMoreVertical,
  IconClose,
  IconCheck,
  IconSort,
  IconReplace,
  IconZap,
  IconPlus,
  IconChevronDown,
  IconChevronUp,
} from '../components/novel/NovelIcons';
import styles from './NovelDetailPage.module.css';

const NovelExportModal = lazy(() => import('../components/novel/NovelExportModal'));

/**
 * Format and deduplicate description text
 */
function cleanDescriptionText(desc, title) {
  if (!desc) return '';
  let text = desc.trim();
  if (title && text.toLowerCase().startsWith(title.trim().toLowerCase())) {
    text = text.slice(title.trim().length).trim();
  }
  text = text.replace(/^(?:mô tả|giới thiệu|nội dung)\s*[:：\-—]\s*/i, '').trim();
  return text;
}

export default function NovelDetailPage() {
  const { id, novelId } = useParams();
  const activeNovelId = novelId || id;
  const navigate = useNavigate();
  const [novel, setNovel] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [descExpanded, setDescExpanded] = useState(false);
  const [deleteChapter, setDeleteChapter] = useState(null);

  // Sorting: 'asc' | 'desc'
  const [sortOrder, setSortOrder] = usePersistedSort(activeNovelId ? `tcl:chapterSort:${activeNovelId}` : null, 'tcl:chapterSortDefault');

  // Sticky TOC header detection
  const [isTocSticky, setIsTocSticky] = useState(false);
  const [mobileControlsExpanded, setMobileControlsExpanded] = useState(false);
  const tocSentinelRef = useRef(null);

  useEffect(() => {
    const checkSticky = () => {
      if (!tocSentinelRef.current) return;
      const rect = tocSentinelRef.current.getBoundingClientRect();
      setIsTocSticky(rect.top <= 64);
    };

    window.addEventListener('scroll', checkSticky, { passive: true });
    window.addEventListener('resize', checkSticky, { passive: true });
    checkSticky();

    let observer;
    if (tocSentinelRef.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        ([entry]) => {
          setIsTocSticky(!entry.isIntersecting);
        },
        { threshold: 0, rootMargin: '-64px 0px 0px 0px' }
      );
      observer.observe(tocSentinelRef.current);
    }

    return () => {
      window.removeEventListener('scroll', checkSticky);
      window.removeEventListener('resize', checkSticky);
      if (observer) observer.disconnect();
    };
  }, [novel, chapters.length]);

  useEffect(() => {
    if (!isTocSticky) {
      setMobileControlsExpanded(false);
    }
  }, [isTocSticky]);

  // Screen width detection for mobile bottomsheet vs desktop popover
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // More menu & tools popover state
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  const [resyncFeedback, setResyncFeedback] = useState(null);

  const handleResyncNovel = async () => {
    setMoreMenuOpen(false);
    setResyncing(true);
    setResyncFeedback(null);
    try {
      const res = await resyncNovel(activeNovelId);
      if (res.success) {
        const [freshChapters, freshNovel] = await Promise.all([
          getChapters(activeNovelId),
          getNovel(activeNovelId),
        ]);
        setChapters(freshChapters);
        if (freshNovel) setNovel(freshNovel);

        let msg = `Nội dung hai bên đã khớp (${res.merged} chương).`;
        if (res.addedFromCloud > 0 && res.addedFromLocal > 0) {
          msg = `Đã gộp: ${res.merged} chương (thêm ${res.addedFromCloud} từ Cloud, thêm ${res.addedFromLocal} từ máy này lên Cloud).`;
        } else if (res.addedFromCloud > 0) {
          msg = `Đã gộp: ${res.merged} chương (thêm ${res.addedFromCloud} chương từ Cloud).`;
        } else if (res.addedFromLocal > 0) {
          msg = `Đã gộp: ${res.merged} chương (đẩy ${res.addedFromLocal} chương từ máy này lên Cloud).`;
        }
        setResyncFeedback({ type: 'success', message: msg });
      } else {
        setResyncFeedback({ type: 'error', message: res.error || 'Đồng bộ lại thất bại.' });
      }
    } catch (err) {
      setResyncFeedback({ type: 'error', message: err.message || 'Đồng bộ lại thất bại.' });
    } finally {
      setResyncing(false);
    }
  };
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const moreBtnRef = useRef(null);
  const toolsBtnRef = useRef(null);

  // In-novel full-text search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [, startTransition] = useTransition();

  // Jump to chapter state
  const [jumpInput, setJumpInput] = useState('');
  const [jumpVersion, setJumpVersion] = useState(0);
  const [highlightedChapterId, setHighlightedChapterId] = useState(null);

  // Global find & replace modal state
  const [globalReplaceOpen, setGlobalReplaceOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [, setProgressVer] = useState(0);

  useEffect(() => {
    let active = true;
    pullNovelProgressNow(activeNovelId)
      .then((res) => {
        if (active && res?.updated) {
          setProgressVer((v) => v + 1);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeNovelId]);

  useEffect(() => {
    let active = true;
    const refreshSource = async (event) => {
      if (event.detail?.novelId && event.detail.novelId !== activeNovelId) return;
      const updated = await getNovel(activeNovelId).catch(() => null);
      if (active && updated) {
        setNovel(current => current?.id === activeNovelId && current.sourceUrl !== updated.sourceUrl
          ? { ...current, sourceUrl: updated.sourceUrl }
          : current);
      }
    };
    window.addEventListener('tcl_library_changed', refreshSource);
    return () => {
      active = false;
      window.removeEventListener('tcl_library_changed', refreshSource);
    };
  }, [activeNovelId]);

  useEffect(() => {
    async function load() {
      try {
        let [n, chs] = await Promise.all([getNovel(activeNovelId), getChapters(activeNovelId)]);
        if (!n) {
          const { sampleNovel, sampleChapters } = await import('../lib/sampleData');
          const { saveNovel, saveChaptersBulk } = await import('../lib/db');
          await saveNovel(sampleNovel);
          await saveChaptersBulk(sampleChapters);
          n = sampleNovel;
          chs = sampleChapters;
        }
        setNovel(n);
        setChapters(chs || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [activeNovelId]);

  // Handle in-novel full-text search
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      const results = await searchChapters(activeNovelId, searchQuery);
      startTransition(() => {
        setSearchResults(results);
        setIsSearching(false);
      });
    }, 180);

    return () => clearTimeout(timer);
  }, [searchQuery, activeNovelId]);
  // Menus auto-close handled natively by PopoverMenu & BottomSheet

  // Smart chapter search/jump
  const findTargetChapter = useCallback(
    (query) => {
      if (!query || !query.trim() || chapters.length === 0) return null;
      const cleanQuery = query.trim().toLowerCase();

      // 1. Number matching
      const numberMatch = cleanQuery.match(/(\d+)/);
      if (numberMatch) {
        const num = parseInt(numberMatch[1], 10);
        const requested = tryMatchChapterHeader(query,'heading');
        const exactTitleMatch = chapters.find((c) => {
          const header = tryMatchChapterHeader(c.title,'heading');
          if (Boolean(c.isExtra) !== Boolean(requested?.isExtra)) return false;
          if (header) return header.number === num && (!requested?.part || requested.part === header.part);
          const fallback = c.title.match(/^(?:(?:hồi|quyển|ch\.|c)\s*)?(\d+)(?:[\s.:\-]|$)/i);
          return fallback && Number(fallback[1]) === num;
        });
        if (exactTitleMatch) return exactTitleMatch;

        if (!requested && num >= 1 && num <= chapters.length) {
          return chapters[num - 1];
        }
      }

      // 2. Keyword match
      const textMatch = chapters.find((c) => c.title.toLowerCase().includes(cleanQuery));
      if (textMatch) return textMatch;

      return null;
    },
    [chapters]
  );

  const doScrollToChapter = useCallback((chId) => {
    if (!chId) return;
    setHighlightedChapterId(chId);
    setJumpVersion(v => v + 1);
    requestAnimationFrame(() => {
      document.getElementById(`chapter-item-${chId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  const matchedJumpChapter = jumpInput.trim() ? findTargetChapter(jumpInput) : null;

  const handleJumpSubmit = (e) => {
    if (e) e.preventDefault();
    if (matchedJumpChapter) {
      doScrollToChapter(matchedJumpChapter.id);
    }
  };

  if (loading) return <LoadingState />;
  if (!novel) return <NotFoundState />;

  const progress = getReadingProgress(activeNovelId);
  const isVaultNovel = Boolean(
    novel?.isHidden || getLibrary({ includeHidden: true }).find((n) => n.id === activeNovelId)?.isHidden
  );
  const canShowExport = !isVaultNovel || isVaultSessionUnlocked();

  // Find resume chapter & current reading index
  const resumeIndex = progress.chapterId ? chapters.findIndex((c) => c.id === progress.chapterId) : 0;
  const resumeChapter = resumeIndex >= 0 ? chapters[resumeIndex] : chapters[0];
  const hasProgress = Boolean(progress.chapterId && resumeChapter);
  const currentChapterNum = resumeIndex >= 0 ? resumeIndex + 1 : 1;

  // Sorted chapters
  const sortedChapters = [...chapters].sort((a, b) => {
    const orderA = a.order !== undefined ? a.order : 0;
    const orderB = b.order !== undefined ? b.order : 0;
    return sortOrder === 'asc' ? orderA - orderB : orderB - orderA;
  });

  const mainChapters = sortedChapters.filter((c) => !c.isExtra);
  const extraChapters = sortedChapters.filter((c) => c.isExtra);

  const handleRead = () => {
    if (resumeChapter) navigate(`/novel/${activeNovelId}/read/${resumeChapter.id}`);
  };

  const handleDeleteChapter = async () => {
    if (!deleteChapter) return;
    await deleteChapterDB(deleteChapter.id, activeNovelId);
    const newChapters = chapters.filter((c) => c.id !== deleteChapter.id);
    setChapters(newChapters);
    if (novel) {
      const updatedNovel = {
        ...novel,
        chapterCount: newChapters.length,
        totalChapters: newChapters.length,
      };
      setNovel(updatedNovel);
      updateLibraryItem(activeNovelId, { chapterCount: newChapters.length });
    }
    setDeleteChapter(null);
  };

  const isSearchActive = searchQuery.trim().length > 0;
  const cleanedDesc = cleanDescriptionText(novel.description, novel.title);
  const sourceUrl = typeof novel.sourceUrl === 'string' ? parseNovelSourceUrl(novel.sourceUrl) : null;

  return (
    <div className={styles.page}>
      <TextBackdrop />

      {/* ===== HERO SECTION ===== */}
      <div className={styles.hero}>
        {/* Blurred background cover */}
        <div className={styles.heroBgWrap} aria-hidden="true">
          {(novel.coverUrl || novel.coverThumb) ? (
            <img
              src={novel.coverUrl || novel.coverThumb}
              className={styles.heroBg}
              alt=""
            />
          ) : (
            <div className={styles.heroBgDefault} />
          )}
          <div className={styles.heroBgOverlay} />
        </div>

        <div className={styles.heroContent}>
          {/* Back button */}
          <button
            className={styles.backBtn}
            onClick={() => {
              if (isVaultNovel) {
                navigate('/?vault=1');
              } else {
                navigate('/');
              }
            }}
          >
            {isVaultNovel ? '← Mật Thất' : '← Thư viện'}
          </button>

          {resyncing && (
            <div style={{
              margin: '0 0 16px 0',
              padding: '10px 16px',
              borderRadius: '12px',
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#38bdf8',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}>
              <IconRefresh size={16} className={styles.spin} />
              <span>Đang gộp nội dung bộ truyện với Cloud...</span>
            </div>
          )}
          {resyncFeedback && (
            <div style={{
              margin: '0 0 16px 0',
              padding: '10px 16px',
              borderRadius: '12px',
              background: resyncFeedback.type === 'success' ? 'rgba(52, 211, 153, 0.12)' : 'rgba(239, 68, 68, 0.12)',
              border: `1px solid ${resyncFeedback.type === 'success' ? 'rgba(52, 211, 153, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
              color: resyncFeedback.type === 'success' ? '#34d399' : '#f87171',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Icon name={resyncFeedback.type === 'success' ? 'check' : 'alert-circle'} size={16} />
                <span>{resyncFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setResyncFeedback(null)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 4 }}
                aria-label="Đóng"
              >
                <IconClose size={14} />
              </button>
            </div>
          )}
          <div className={styles.heroMain}>
            {/* Floating Cover */}
            <div className={styles.coverWrap}>
              {(novel.coverUrl || novel.coverThumb) ? (
                <img
                  src={novel.coverUrl || novel.coverThumb}
                  alt={novel.title}
                  className={styles.cover}
                />
              ) : (
                <div className={styles.coverDefault}>
                  <span className={styles.coverChar}>{novel.title.charAt(0)}</span>
                </div>
              )}
            </div>

            {/* Meta & Actions */}
            <div className={styles.meta}>
              <h1 className={styles.title} title={novel.title}>{novel.title}</h1>
              <div className={styles.titleAccentLine} aria-hidden="true" />

              <p className={styles.metaLine}>
                <span>{chapters.length} chương</span>
                {hasProgress && (
                  <>
                    <span className={styles.metaDot}>·</span>
                    <span className={styles.metaReading}>Đang đọc ch. {currentChapterNum}</span>
                  </>
                )}
                {extraChapters.length > 0 && (
                  <>
                    <span className={styles.metaDot}>·</span>
                    <span className={styles.extraTag}>{extraChapters.length} ngoại truyện</span>
                  </>
                )}
              </p>

              {/* Action Buttons */}
              <div className={styles.actionToolbar}>
                {/* Main Action: Read next or Read from start */}
                <div className={styles.mainReadBlock}>
                  <button
                    className={styles.mainReadBtn}
                    onClick={handleRead}
                    id="btn-read-novel"
                    disabled={chapters.length === 0}
                  >
                    <IconPlay size={16} />
                    <span>
                      {hasProgress ? 'Đọc tiếp' : 'Bắt đầu đọc'}
                    </span>
                  </button>

                  {hasProgress && resumeChapter && (
                    <span className={styles.resumeChapterHint} title={formatChapterTitle(resumeChapter.title)}>
                      {formatChapterTitle(resumeChapter.title)}
                    </span>
                  )}
                </div>

                {/* Secondary Button: Read from Start */}
                {hasProgress && (
                  <button
                    className={styles.secondaryBtn}
                    onClick={() => navigate(`/novel/${activeNovelId}/read/${chapters[0]?.id}`)}
                    title="Đọc lại từ chương 1"
                    id="btn-read-from-start"
                  >
                    <IconRewind size={15} />
                    <span>Đọc từ đầu</span>
                  </button>
                )}

                {sourceUrl && (
                  <a className={`${styles.secondaryBtn} ${styles.sourceLink}`} href={sourceUrl} target="_blank" rel="noopener noreferrer">
                    <span>Truyện gốc</span>
                    <Icon name="external-link" size={14} />
                  </a>
                )}

                {/* More Actions (⋯) Container */}
                <div className={styles.moreActionsContainer}>
                  <button
                    type="button"
                    ref={moreBtnRef}
                    className={styles.moreActionsBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMoreMenuOpen(!moreMenuOpen);
                    }}
                    title="Thao tác khác"
                    aria-label="Thao tác khác"
                    id="btn-more-actions"
                    aria-haspopup="menu"
                    aria-expanded={moreMenuOpen}
                    aria-controls="novel-detail-more-menu"
                  >
                    <IconMoreVertical size={16} />
                  </button>

                  {/* Desktop Popover Menu via Portal */}
                  {!isMobile && (
                    <PopoverMenu
                      id="novel-detail-more-menu"
                      isOpen={moreMenuOpen}
                      onClose={() => setMoreMenuOpen(false)}
                      triggerRef={moreBtnRef}
                      ariaLabel="Thao tác truyện"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        tabIndex={0}
                        className={styles.popoverItem}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          navigate(`/novel/${activeNovelId}/add-chapter`);
                        }}
                        id="btn-add-chapter-detail"
                      >
                        <div className={styles.popoverIconWrap}>
                          <IconPlus size={16} />
                        </div>
                        <span>Thêm chương</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        tabIndex={0}
                        className={styles.popoverItem}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          navigate(`/novel/${activeNovelId}/edit`);
                        }}
                        id="btn-edit-novel-detail"
                      >
                        <div className={styles.popoverIconWrap}>
                          <IconEdit size={16} />
                        </div>
                        <span>Sửa truyện</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        tabIndex={0}
                        className={styles.popoverItem}
                        onClick={handleResyncNovel}
                        disabled={resyncing}
                        id="btn-resync-novel-detail"
                      >
                        <div className={styles.popoverIconWrap}>
                          <IconRefresh size={16} className={resyncing ? styles.spin : undefined} />
                        </div>
                        <span>{resyncing ? 'Đang đồng bộ...' : 'Đồng bộ lại (gộp với Cloud)'}</span>
                      </button>

                      {canShowExport && (
                        <button
                          type="button"
                          role="menuitem"
                          tabIndex={0}
                          className={styles.popoverItem}
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setExportModalOpen(true);
                          }}
                          disabled={chapters.length === 0}
                          title={chapters.length === 0 ? 'Truyện chưa có chương nào để tải về' : 'Tải về máy (EPUB hoặc TXT)'}
                          id="btn-export-novel"
                        >
                          <div className={styles.popoverIconWrap}>
                            <IconDownload size={16} />
                          </div>
                          <span>Tải về máy</span>
                        </button>
                      )}
                    </PopoverMenu>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ===== DESCRIPTION (GIỚI THIỆU) ===== */}
      {cleanedDesc && (
        <section className={`${styles.sectionWrap} ${styles.descSection}`}>
          <div className={styles.descCard}>
            <h2 className={styles.sectionTitle}>Giới thiệu</h2>
            <div className={`${styles.descBody} ${descExpanded ? styles.descExpanded : ''}`}>
              <p>{cleanedDesc}</p>
            </div>
            {cleanedDesc.length > 240 && (
              <button
                className={styles.expandBtn}
                onClick={() => setDescExpanded(!descExpanded)}
              >
                {descExpanded ? (
                  <>
                    <span>Thu gọn</span>
                    <IconChevronUp size={14} />
                  </>
                ) : (
                  <>
                    <span>Xem thêm</span>
                    <IconChevronDown size={14} />
                  </>
                )}
              </button>
            )}
          </div>
        </section>
      )}

      {/* ===== TABLE OF CONTENTS (MỤC LỤC) ===== */}
      <section className={`${styles.sectionWrap} ${styles.tocSection}`}>
        {/* Sticky Toolbar underneath header */}
        <div ref={tocSentinelRef} className={styles.tocSentinel} aria-hidden="true" />
        <div className={`${styles.tocStickyHeader} ${isTocSticky ? styles.isSticky : ''} ${mobileControlsExpanded ? styles.controlsExpanded : ''}`}>
          <div className={styles.tocHeaderRow}>
            <h2 className={styles.tocTitle}>
              {isSearchActive ? 'Kết quả tìm kiếm' : 'Mục lục'}
              <span className={styles.chapterBadge}>{chapters.length}</span>
            </h2>

            <div className={styles.tocActionsRow}>
              {/* Sort button */}
              <button
                type="button"
                id='btn-novel-sort-toggle'
                className={styles.sortBtn}
                onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                title={`Sắp xếp: ${sortOrder === 'asc' ? 'Tăng dần (1 → N)' : 'Giảm dần (N → 1)'}`}
              >
                <IconSort size={15} />
                <span className={styles.sortBtnLabel}>{sortOrder === 'asc' ? 'Tăng dần' : 'Giảm dần'}</span>
              </button>

              {/* Tools dropdown */}
              <div className={styles.toolsMenuWrap}>
                <button
                  type="button"
                  ref={toolsBtnRef}
                  className={styles.toolsBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    setToolsMenuOpen(!toolsMenuOpen);
                  }}
                  title="Công cụ bổ trợ"
                  id="btn-tools-novel"
                  aria-haspopup="menu"
                  aria-expanded={toolsMenuOpen}
                  aria-controls="novel-detail-tools-menu"
                >
                  <IconMoreVertical size={16} />
                  <span className={styles.toolsBtnLabel}>Công cụ</span>
                </button>

                <PopoverMenu
                  id="novel-detail-tools-menu"
                  isOpen={toolsMenuOpen}
                  onClose={() => setToolsMenuOpen(false)}
                  triggerRef={toolsBtnRef}
                  ariaLabel="Công cụ bổ trợ"
                >
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={0}
                    className={styles.toolsDropdownItem}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setGlobalReplaceOpen(true);
                    }}
                    title="Tìm và thay thế một cụm từ trên toàn bộ truyện"
                    id="btn-global-replace"
                  >
                    <div className={styles.toolsIconWrap}>
                      <IconReplace size={16} />
                    </div>
                    <span>Thay thế toàn truyện</span>
                  </button>
                </PopoverMenu>
              </div>

              {/* Expand/Collapse search & jump on mobile when sticky */}
              {isTocSticky && !isSearchActive && chapters.length > 0 && (
                <button
                  type="button"
                  className={`${styles.mobileExpandBtn} ${mobileControlsExpanded ? styles.mobileExpandBtnActive : ''}`}
                  onClick={() => setMobileControlsExpanded(prev => !prev)}
                  title={mobileControlsExpanded ? 'Thu gọn bộ lọc' : 'Mở rộng tìm kiếm & nhảy chương'}
                  aria-label={mobileControlsExpanded ? 'Thu gọn bộ lọc' : 'Mở rộng tìm kiếm & nhảy chương'}
                  aria-expanded={mobileControlsExpanded}
                >
                  <IconSearch size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Jump Bar & Search Row */}
          {!isSearchActive && chapters.length > 0 && (
            <div className={styles.tocControlsRow}>
              {/* Quick Jump Bar */}
              <form className={styles.jumpForm} onSubmit={handleJumpSubmit}>
                <span className={styles.jumpIcon} aria-hidden="true">
                  <IconZap size={14} />
                </span>
                <input
                  type="text"
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder={`Nhập số chương để nhảy tới (1 - ${chapters.length})...`}
                  className={styles.jumpInput}
                  id="jump-to-chapter-input"
                />
                {jumpInput && (
                  <button
                    type="button"
                    className={styles.jumpClearBtn}
                    onClick={() => {
                      setJumpInput('');
                      setHighlightedChapterId(null);
                    }}
                    title="Xóa tìm kiếm"
                  >
                    <IconClose size={14} />
                  </button>
                )}
                <button
                  type="submit"
                  className={styles.jumpSubmitBtn}
                  disabled={!matchedJumpChapter}
                >
                  Nhảy tới ↵
                </button>
              </form>

              {/* In-novel content search bar */}
              <div className={styles.contentSearchWrap}>
                <span className={styles.searchIcon} aria-hidden="true">
                  <IconSearch size={14} />
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm từ khóa trong nội dung..."
                  className={styles.contentSearchInput}
                  id="novel-content-search"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className={styles.searchClearBtn}
                    onClick={() => setSearchQuery('')}
                    title="Xóa tìm kiếm"
                  >
                    <IconClose size={14} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live Result Feedback Banner */}
          {!isSearchActive && jumpInput.trim() && (
            <div className={styles.jumpResultBar}>
              {matchedJumpChapter ? (
                <>
                  <span className={styles.jumpFoundLabel}>
                    ✓ Khớp: <strong>{formatChapterTitle(matchedJumpChapter.title)}</strong>
                  </span>
                  <div className={styles.jumpResultBtns}>
                    <button
                      type="button"
                      className={styles.jumpGoBtn}
                      onClick={() => doScrollToChapter(matchedJumpChapter.id)}
                    >
                      Cuộn tới
                    </button>
                    <button
                      type="button"
                      className={styles.jumpReadNowBtn}
                      onClick={() => navigate(`/novel/${activeNovelId}/read/${matchedJumpChapter.id}`)}
                    >
                      Đọc luôn
                    </button>
                  </div>
                </>
              ) : (
                <span className={styles.jumpNotFoundLabel}>
                  Không tìm thấy chương phù hợp với "{jumpInput}" (Tổng số: {chapters.length} chương)
                </span>
              )}
            </div>
          )}

          {isSearchActive && (
            <div className={styles.searchActiveBar}>
              <span>
                Đang tìm: <strong>{searchQuery}</strong>
              </span>
              <button className={styles.clearSearchBtn} onClick={() => setSearchQuery('')}>
                ✕ Xem toàn bộ mục lục
              </button>
            </div>
          )}
        </div>

        {/* SEARCH MODE RESULTS */}
        {isSearchActive && (
          <div className={styles.searchResultsContainer}>
            <div className={styles.searchSummary}>
              {isSearching ? (
                <span>Đang tìm kiếm trong {chapters.length} chương...</span>
              ) : searchResults.length > 0 ? (
                <span>
                  Tìm thấy <strong>{searchResults.length}</strong> chương chứa cụm từ "
                  <strong className={styles.queryHighlight}>{searchQuery}</strong>"
                </span>
              ) : (
                <span>
                  Không tìm thấy chương nào chứa cụm từ "
                  <strong className={styles.queryHighlight}>{searchQuery}</strong>"
                </span>
              )}
            </div>

            {searchResults.map((result) => (
              <div
                key={result.id}
                className={styles.searchResultCard}
                onClick={() =>
                  navigate(`/novel/${activeNovelId}/read/${result.id}?q=${encodeURIComponent(searchQuery)}`)
                }
                role="button"
                tabIndex={0}
              >
                <div className={styles.searchResultTop}>
                  <h3 className={styles.searchResultTitle}>
                    {highlightText(formatChapterTitle(result.title), searchQuery, styles.highlightMark)}
                  </h3>
                  <div className={styles.searchResultBadges}>
                    {result.isExtra && <span className={styles.badgeExtra}>Ngoại truyện</span>}
                    <span className={styles.badgeMatch}>{result.matchCount} đoạn khớp</span>
                  </div>
                </div>

                {result.snippets && result.snippets.length > 0 && (
                  <div className={styles.searchSnippetsList}>
                    {result.snippets.map((snip, sIdx) => (
                      <p key={sIdx} className={styles.searchSnippet}>
                        {highlightText(snip, searchQuery, styles.highlightMark)}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* NORMAL CHAPTER GRID / LIST (when not searching) */}
        {!isSearchActive && (
          <div className={styles.chapterContainer}>
            {chapters.length === 0 && (
              <div className={styles.emptyChapters}>
                <p>Chưa có chương nào.</p>
                <button
                  className={styles.addFirstChapterBtn}
                  onClick={() => navigate(`/novel/${activeNovelId}/add-chapter`)}
                >
                  <IconPlus size={16} />
                  <span>Thêm chương đầu tiên</span>
                </button>
              </div>
            )}

            {/* Main chapters grid */}
            <div className={styles.chapterGrid}>
              <ChapterWindow items={mainChapters} key={jumpVersion} focusId={highlightedChapterId}>{(ch, idx) => (
                <ChapterRow
                  key={ch.id}
                  chapter={ch}
                  novelId={activeNovelId}
                  index={sortOrder === 'asc' ? idx + 1 : mainChapters.length - idx}
                  isLastRead={progress?.chapterId === ch.id}
                  isHighlighted={highlightedChapterId === ch.id}
                  onDelete={() => setDeleteChapter(ch)}
                />
              )}</ChapterWindow>
            </div>

            {/* Extra chapters divider */}
            {extraChapters.length > 0 && (
              <>
                <div className={styles.extraDivider}>
                  <div className={styles.extraLine} />
                  <span className={styles.extraLabel}>✦ Ngoại truyện / Phiên ngoại ✦</span>
                  <div className={styles.extraLine} />
                </div>
                <div className={styles.chapterGrid}>
                  <ChapterWindow items={extraChapters} key={jumpVersion} focusId={highlightedChapterId}>{(ch, idx) => (
                    <ChapterRow
                      key={ch.id}
                      chapter={ch}
                      novelId={activeNovelId}
                      index={idx + 1}
                      isExtra
                      isLastRead={progress?.chapterId === ch.id}
                      isHighlighted={highlightedChapterId === ch.id}
                      onDelete={() => setDeleteChapter(ch)}
                    />
                  )}</ChapterWindow>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <Footer />

      {/* Mobile More Actions Bottom Sheet */}
      {isMobile && (
        <BottomSheet isOpen={moreMenuOpen} onClose={() => setMoreMenuOpen(false)}>
        <div className={styles.sheetHeader}>
          <h3 className={styles.sheetTitle}>Thao tác truyện</h3>
          <button
            type="button"
            className={styles.sheetCloseBtn}
            onClick={() => setMoreMenuOpen(false)}
            aria-label="Đóng"
          >
            <IconClose size={18} />
          </button>
        </div>
        <div className={styles.sheetActions}>
          <button
            type="button"
            className={styles.sheetActionRow}
            onClick={() => {
              setMoreMenuOpen(false);
              navigate(`/novel/${activeNovelId}/add-chapter`);
            }}
            id="btn-add-chapter-detail-mobile"
          >
            <div className={styles.sheetIconWrap}>
              <IconPlus size={18} />
            </div>
            <span className={styles.sheetActionLabel}>Thêm chương</span>
          </button>

          <button
            type="button"
            className={styles.sheetActionRow}
            onClick={() => {
              setMoreMenuOpen(false);
              navigate(`/novel/${activeNovelId}/edit`);
            }}
            id="btn-edit-novel-detail-mobile"
          >
            <div className={styles.sheetIconWrap}>
              <IconEdit size={18} />
            </div>
            <span className={styles.sheetActionLabel}>Sửa truyện</span>
          </button>

          <button
            type="button"
            className={styles.sheetActionRow}
            onClick={handleResyncNovel}
            disabled={resyncing}
            id="btn-resync-novel-detail-mobile"
          >
            <div className={styles.sheetIconWrap}>
              <IconRefresh size={18} className={resyncing ? styles.spin : undefined} />
            </div>
            <span className={styles.sheetActionLabel}>{resyncing ? 'Đang đồng bộ lại...' : 'Đồng bộ lại (gộp với Cloud)'}</span>
          </button>

          {canShowExport && (
            <button
              type="button"
              className={styles.sheetActionRow}
              onClick={() => {
                setMoreMenuOpen(false);
                setExportModalOpen(true);
              }}
              disabled={chapters.length === 0}
              title={chapters.length === 0 ? 'Truyện chưa có chương nào để tải về' : 'Tải về máy (EPUB hoặc TXT)'}
              id="btn-export-novel"
            >
              <div className={styles.sheetIconWrap}>
                <IconDownload size={18} />
              </div>
              <span className={styles.sheetActionLabel}>Tải về máy (EPUB/TXT)</span>
            </button>
          )}
        </div>
      </BottomSheet>
      )}

      {/* Novel Export Modal */}
      {exportModalOpen && canShowExport && (
        <Suspense fallback={null}>
          <NovelExportModal
            novel={novel}
            chapters={chapters}
            onClose={() => setExportModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Global Replace Modal */}
      <GlobalReplaceModal
        isOpen={globalReplaceOpen}
        onClose={() => setGlobalReplaceOpen(false)}
        novelId={activeNovelId}
        novelTitle={novel?.title}
        initialSearchText={searchQuery}
        onSuccess={async () => {
          const chs = await getChapters(activeNovelId);
          setChapters(chs);
          if (searchQuery.trim()) {
            const query = searchQuery.trim();
            setIsSearching(true);
            searchChapters(activeNovelId, query)
              .then((results) => {
                setSearchResults(results);
                setIsSearching(false);
              })
              .catch(() => setIsSearching(false));
          }
        }}
      />

      {/* Delete chapter confirm */}
      {deleteChapter && (
        <div className={styles.confirmOverlay} onClick={() => setDeleteChapter(null)}>
          <div className={styles.confirmDialog} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.confirmTitle}>Xóa chương?</h3>
            <p className={styles.confirmMsg}>
              Xóa "<strong>{formatChapterTitle(deleteChapter.title)}</strong>"? Không thể hoàn tác.
            </p>
            <div className={styles.confirmActions}>
              <button className="btn-ghost" onClick={() => setDeleteChapter(null)}>
                Hủy
              </button>
              <button className="btn-danger" onClick={handleDeleteChapter}>
                Xóa chương
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChapterRow({ chapter, novelId, index, isExtra, isLastRead, isHighlighted, onDelete }) {
  const navigate = useNavigate();
  const handleOpen = () => {
    navigate(`/novel/${novelId}/read/${chapter.id}`);
  };

  return (
    <div
      id={`chapter-item-${chapter.id}`}
      className={`${styles.chapterRow} ${isExtra ? styles.chapterExtra : ''} ${
        isLastRead ? styles.chapterLastRead : ''
      } ${isHighlighted ? styles.chapterJumpHighlighted : ''}`}
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleOpen();
      }}
    >
      {/* Chapter Number */}
      <span className={styles.chapterNum}>{index}</span>

      {/* Title */}
      <span className={`${styles.chapterTitle} ${isLastRead ? styles.lastReadTitle : ''}`}>
        {formatChapterTitle(chapter.title)}
      </span>

      {/* Badges */}
      {isLastRead && <span className={styles.readingBadge}>Đang đọc</span>}
      {isExtra && <span className={styles.badgeExtra}>Ngoại truyện</span>}

      {/* Action buttons (Edit / Delete) */}
      <div className={styles.chapterActions} onClick={(e) => e.stopPropagation()}>
        <button
          className={styles.chapterActionBtn}
          title="Sửa chương"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/novel/${novelId}/edit-chapter/${chapter.id}`);
          }}
        >
          <IconEdit size={14} />
        </button>
        <button
          className={`${styles.chapterActionBtn} ${styles.chapterDeleteBtn}`}
          title="Xóa chương"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <IconTrash size={14} />
        </button>
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div style={{ padding: '80px 20px', textAlign: 'center' }}>
      <div className="spinner" style={{ margin: '0 auto' }} />
    </div>
  );
}

function NotFoundState() {
  const navigate = useNavigate();
  return (
    <div style={{ padding: '80px 20px', textAlign: 'center' }}>
      <h2 style={{ fontFamily: 'var(--font-serif)', color: 'var(--accent-gold)', marginBottom: 12 }}>
        Không tìm thấy truyện
      </h2>
      <button className="btn-ghost" onClick={() => navigate('/')}>
        ← Về thư viện
      </button>
    </div>
  );
}

function highlightText(text, keyword, markClassName) {
  if (!keyword || !text) return text;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
