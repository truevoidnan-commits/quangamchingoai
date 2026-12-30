import { formatChapterTitle, formatManualTitle } from '../lib/chapterHeader';
import ChapterPreview from '../components/ChapterPreview';
import Icon, { IconPen, IconUpload, IconFile } from '../components/ui/Icon';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { nanoid } from '../lib/nanoid';
import { getNovel, getChapter, saveChapter, getChapters, saveChaptersBulk, saveNovel } from '../lib/db';
import { updateLibraryItem, getLibrary } from '../lib/storage';
import { normalizeVietnamese } from '../lib/textFixer';
import { parseNovelFile, parseTxtFile, isExtraChapter } from '../lib/chapterParser';
import WordCounter from '../components/ui/WordCounter';
import Footer from '../components/layout/Footer';
import TextBackdrop from '../components/layout/TextBackdrop';
import styles from './AddChapterPage.module.css';


export default function AddChapterPage() {
  const { id, novelId: rawNovelId, chapterId } = useParams();
  const novelId = rawNovelId || id;
  const navigate = useNavigate();
  const location = useLocation();
  const isEdit = Boolean(chapterId);

  const returnTo = location.state?.returnTo;
  const isValidReturnTo =
    typeof returnTo === 'string' &&
    returnTo.startsWith('/novel/') &&
    (returnTo === `/novel/${novelId}` || returnTo.startsWith(`/novel/${novelId}/`));

  const navigateAfterSave = useCallback(() => {
    if (!isEdit && isValidReturnTo) {
      if (typeof window !== 'undefined' && typeof window.history?.state?.idx === 'number' && window.history.state.idx > 0) {
        navigate(-1);
      } else {
        navigate(returnTo, { replace: true });
      }
    } else {
      navigate(`/novel/${novelId}`);
    }
  }, [isEdit, isValidReturnTo, returnTo, novelId, navigate]);

  // Novel & existing chapters context
  const [novel, setNovel] = useState(null);
  const [existingChapters, setExistingChapters] = useState([]);
  const [, setLoadingContext] = useState(true);

  // Mode: 'single' (Thủ công) | 'file' (Thêm từ file)
  const [mode, setMode] = useState('single');

  // ---- Single Chapter Form State ----
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [order, setOrder] = useState('');
  const manualType = useRef(false);
  const [isExtra, setIsExtra] = useState(false);
  const [extraLabel, setExtraLabel] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);
  const [autoFix, setAutoFix] = useState(false);

  // Quick single file input ref for manual mode
  const singleFileRef = useRef(null);

  // ---- File Batch Import State ----
  const [parsedChapters, setParsedChapters] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [savingBatch, setSavingBatch] = useState(false);
  const [startOrderMode, setStartOrderMode] = useState('end'); // 'end' | 'custom'
  const [customStartOrder, setCustomStartOrder] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const batchFileInputRef = useRef(null);

  // Load novel & existing chapters
  useEffect(() => {
    async function loadData() {
      if (!novelId) return;
      try {
        const [n, chs] = await Promise.all([getNovel(novelId), getChapters(novelId)]);
        setNovel(n);
        setExistingChapters(chs || []);
      } catch (err) {
        console.error('Error loading novel context:', err);
      } finally {
        setLoadingContext(false);
      }
    }
    loadData();
  }, [novelId]);

  // Load chapter for edit mode
  useEffect(() => {
    if (!isEdit) return;
    (async () => {
      const ch = await getChapter(chapterId);
      if (ch) {
        setTitle(ch.title || '');
        setContent(ch.content || '');
        setOrder(String(ch.order));
        setIsExtra(ch.isExtra || false);
        setExtraLabel(ch.extraLabel || '');
      }
    })();
  }, [chapterId, isEdit]);

  // Batch imports have no book-description field. Retain pre-chapter text.
  function forAppend(result) {
    const chapters = result.chapters;
    if (chapters.length && result.prelude) {
      const first = chapters[0];
      first.content = [result.prelude, first.content].filter(Boolean).join('\n\n');
      first.warnings = [...(first.warnings || []), { category:'uncertain', message:'Đã giữ phần mở đầu ở đầu chương này' }];
    }
    return chapters;
  }

  // ---- Single Mode Handlers ----
  const handleQuickSingleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const result = await parseNovelFile(file);
      const chapters = forAppend(result);
      if (chapters.length > 1) {
        if (isEdit) throw new Error('Tệp có nhiều chương. Hãy dùng chế độ thêm từ tệp để xem đầy đủ.');
        setParsedChapters(chapters);
        setMode('file');
      } else if (chapters.length) {
        setTitle(chapters[0].title);
        setContent(chapters[0].content);
        if (!manualType.current) setIsExtra(chapters[0].isExtra);
      }
    } catch (err) {
      alert('Không thể đọc file: ' + err.message);
    } finally {
      if (singleFileRef.current) singleFileRef.current.value = '';
    }
  };

  const handleSaveSingle = async () => {
    if (!title.trim()) {
      alert('Vui lòng nhập tiêu đề chương.');
      return;
    }
    setSavingSingle(true);
    try {
      let processedContent = content;
      if (autoFix) {
        processedContent = normalizeVietnamese(content);
      }

      const defaultEndOrder = existingChapters.length > 0
        ? Math.max(...existingChapters.map(c => typeof c.order === 'number' ? c.order : 0)) + 1
        : 0;

      const newOrder = order !== '' ? Number(order) : defaultEndOrder;

      const chapter = {
        id: isEdit ? chapterId : nanoid(),
        novelId,
        title: isEdit ? title : formatManualTitle(title.trim(), isExtra),
        content: processedContent,
        order: newOrder,
        isExtra,
        extraLabel: isExtra ? extraLabel : '',
      };

      await saveChapter(chapter);

      // Update novel chapter count in DB and localStorage
      if (!isEdit) {
        const updatedChapters = await getChapters(novelId);
        const newCount = updatedChapters.length;
        if (novel) {
          await saveNovel({ ...novel, chapterCount: newCount, totalChapters: newCount });
        }
        const lib = getLibrary();
        const libItem = lib.find(n => n.id === novelId);
        if (libItem) {
          updateLibraryItem(novelId, { chapterCount: newCount });
        }
      }

      navigateAfterSave();
    } catch (err) {
      alert('Lỗi khi lưu chương: ' + err.message);
    } finally {
      setSavingSingle(false);
    }
  };

  const handlePaste = () => {
    if (!autoFix) return;
    setTimeout(() => {
      setContent(prev => normalizeVietnamese(prev));
    }, 0);
  };

  // ---- Batch File Import Handlers ----
  const processUploadedFiles = useCallback(async (files) => {
    if (!files || files.length === 0) return;
    setParsing(true);
    setParseError('');
    setParsedChapters([]);

    try {
      const allChapters = [];
      for (const file of files) {
        const parsed = await parseNovelFile(file);
        for (const chapter of forAppend(parsed)) allChapters.push(chapter);
      }

      if (allChapters.length === 0) {
        setParseError('Không tìm thấy nội dung chương hợp lệ từ các file đã chọn.');
      } else {
        setParsedChapters(allChapters);
      }
    } catch (err) {
      setParseError(err.message || 'Lỗi khi đọc file.');
    } finally {
      setParsing(false);
    }
  }, []);

  const handleBatchFileChange = (e) => {
    processUploadedFiles(e.target.files);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processUploadedFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveParsedChapter = (indexToRemove) => {
    setParsedChapters(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSaveBatch = async () => {
    if (parsedChapters.length === 0) {
      alert('Không có chương nào để lưu.');
      return;
    }

    setSavingBatch(true);

    try {
      // Calculate starting order
      let nextOrder = 0;
      if (startOrderMode === 'end') {
        if (existingChapters.length > 0) {
          const maxOrder = Math.max(...existingChapters.map(c => typeof c.order === 'number' ? c.order : 0));
          nextOrder = maxOrder + 1;
        } else {
          nextOrder = 0;
        }
      } else {
        nextOrder = customStartOrder !== '' ? parseInt(customStartOrder, 10) : existingChapters.length;
        if (isNaN(nextOrder)) nextOrder = existingChapters.length;
      }

      const chaptersToSave = parsedChapters.map((ch, idx) => ({
        id: nanoid(),
        novelId,
        title: formatChapterTitle(ch.title.trim()),
        content: autoFix ? normalizeVietnamese(ch.content) : ch.content,
        order: nextOrder + idx,
        isExtra: Boolean(ch.isExtra),
        extraLabel: ch.isExtra ? (ch.extraLabel || 'Ngoại truyện') : '',
      }));

      // Save to IndexedDB
      await saveChaptersBulk(chaptersToSave);

      // Recalculate total chapters
      const allNewChapters = await getChapters(novelId);
      const totalCount = allNewChapters.length;

      if (novel) {
        await saveNovel({
          ...novel,
          chapterCount: totalCount,
          totalChapters: totalCount,
        });
      }

      // Update library item
      const lib = getLibrary();
      const libItem = lib.find(n => n.id === novelId);
      if (libItem) {
        updateLibraryItem(novelId, { chapterCount: totalCount });
      }

      navigateAfterSave();
    } catch (err) {
      alert('Lỗi khi lưu danh sách chương: ' + err.message);
    } finally {
      setSavingBatch(false);
    }
  };

  const nextDefaultOrder = existingChapters.length > 0
    ? Math.max(...existingChapters.map(c => typeof c.order === 'number' ? c.order : 0)) + 1
    : 0;

  return (
    <div className={styles.page}>
      <TextBackdrop />
      <div className={styles.header}>
        <button className="btn-ghost" onClick={() => navigate(-1)}>← Quay lại</button>
        <div className={styles.headerTitleWrap}>
          <h1 className={styles.pageTitle}>
            {isEdit ? 'Sửa chương' : 'Thêm chương mới'}
          </h1>
          {novel && (
            <span className={styles.headerSub}>
              {novel.title} • Hiện có <strong style={{ color: 'var(--accent-gold)' }}>{existingChapters.length}</strong> chương
            </span>
          )}
        </div>
      </div>

      <div className={styles.formContainer}>
        {/* Mode Selector Tabs (only in create mode) */}
        {!isEdit && (
          <div className={styles.modeTabs}>
            <button
              type="button"
              className={`${styles.modeTab} ${mode === 'single' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('single')}
            >
              <IconPen size={15} />
              <span>Nhập thủ công</span>
            </button>
            <button
              type="button"
              className={`${styles.modeTab} ${mode === 'file' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('file')}
            >
              <IconUpload size={15} />
              <span>Thêm từ file</span>
            </button>
          </div>
        )}

        {/* ================= MODE 1: NHẬP THỦ CÔNG ================= */}
        {mode === 'single' && (
          <div className={styles.form}>
            {/* Quick single file loader */}
            {!isEdit && (
              <div className={styles.quickFileBar}>
                <div className={styles.quickFileLeft}>
                  <IconFile size={16} className={styles.quickFileIcon} />
                  <span className={styles.quickFileTip}>Có file chương lẻ (.txt)?</span>
                </div>
                <input
                  ref={singleFileRef}
                  type="file"
                  accept=".txt,.epub"
                  onChange={handleQuickSingleFile}
                  style={{ display: 'none' }}
                  id="single-file-input"
                />
                <button
                  type="button"
                  className={styles.quickFileBtn}
                  onClick={() => singleFileRef.current?.click()}
                >
                  Nạp nội dung từ file .txt
                </button>
              </div>
            )}

            {/* Chapter title */}
            <div className={styles.field}>
              <label className={styles.label} htmlFor="ch-title">Tiêu đề chương *</label>
              <input
                id="ch-title"
                type="text"
                value={title}
                onChange={e => {
                  setTitle(e.target.value);
                  if (!isEdit && !manualType.current) setIsExtra(isExtraChapter(e.target.value));
                }}
                placeholder="Vd: Chương 1: Khởi đầu..."
                className={styles.input}
                autoFocus={!isEdit}
              />
            </div>

            {/* Order and Extra Chapter */}
            <div className={styles.row}>
              <div className={styles.field} style={{ flex: 1 }}>
                <label className={styles.label} htmlFor="ch-order">Vị trí (thứ tự sắp xếp)</label>
                <input
                  id="ch-order"
                  type="number"
                  value={order}
                  onChange={e => setOrder(e.target.value)}
                  placeholder={`Tự động: #${nextDefaultOrder} (cuối danh sách)`}
                  min={0}
                  className={styles.input}
                />
                <span className={styles.hint}>Để trống = chèn vào cuối (#{nextDefaultOrder}). Nhập số = chèn vị trí tùy ý.</span>
              </div>

              {/* Extra toggle */}
              <div className={styles.field} style={{ flexBasis: 'auto' }}>
                <label className={styles.label}>Loại chương</label>
                <label className={styles.toggleRow}>
                  <input
                    type="checkbox"
                    checked={isExtra}
                    onChange={e => { manualType.current = true; setIsExtra(e.target.checked); }}
                    id="ch-is-extra"
                    className={styles.checkbox}
                  />
                  <span className={`badge ${isExtra ? 'badge-extra' : ''}`} style={{ fontSize: 13, cursor: 'pointer' }}>
                    {isExtra ? '✦ Ngoại truyện / Phiên ngoại' : 'Chương chính'}
                  </span>
                </label>
                {isExtra && (
                  <input
                    type="text"
                    value={extraLabel}
                    onChange={e => setExtraLabel(e.target.value)}
                    placeholder="Nhãn (vd: Phiên ngoại 1)"
                    className={styles.input}
                    style={{ marginTop: 6 }}
                  />
                )}
              </div>
            </div>

            {/* Auto-fix toggle */}
            <label className={styles.toggleRow} style={{ cursor: 'pointer', width: 'fit-content' }}>
              <input
                type="checkbox"
                checked={autoFix}
                onChange={e => setAutoFix(e.target.checked)}
                className={styles.checkbox}
              />
              <span className={styles.toggleLabel}>Tự động sửa lỗi dấu tiếng Việt khi dán/gõ</span>
            </label>

            {/* Content */}
            <div className={styles.field}>
              <label className={styles.label} htmlFor="ch-content">Nội dung chương</label>
              {!isEdit && content.trim() && <button type="button" className="btn-ghost" onClick={() => {
                const result = parseTxtFile(content);
                setParsedChapters(forAppend(result));
                setMode('file');
              }}>Tách chương từ văn bản</button>}
              <WordCounter value={content} onChange={setContent} />
              <textarea
                id="ch-content"
                value={content}
                onChange={e => setContent(e.target.value)}
                onPaste={handlePaste}
                placeholder="Dán nội dung chương vào đây..."
                className={styles.textarea}
                rows={18}
                spellCheck={false}
              />
            </div>

            {/* Actions */}
            <div className={styles.actions}>
              <button className="btn-ghost" onClick={() => navigate(-1)}>Hủy</button>
              <button
                className={styles.btnSaveSingle}
                onClick={handleSaveSingle}
                disabled={savingSingle || !title.trim()}
                id="btn-save-chapter"
              >
                {savingSingle ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Lưu chương'}
              </button>
            </div>
          </div>
        )}

        {/* ================= MODE 2: THÊM TỪ FILE ================= */}
        {mode === 'file' && (
          <div className={styles.form}>
            {/* File Dropzone */}
            <div className={styles.field}>
              <label className={styles.label}>Tải lên file truyện (.txt hoặc .epub)</label>

              <div
                className={`${styles.dropZone} ${isDragOver ? styles.dropZoneActive : ''}`}
                onClick={() => batchFileInputRef.current?.click()}
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
              >
                <input
                  ref={batchFileInputRef}
                  type="file"
                  accept=".txt,.epub"
                  multiple
                  onChange={handleBatchFileChange}
                  style={{ display: 'none' }}
                  id="batch-novel-file-input"
                />
                <div className={styles.dropPlaceholder}>
                  <span className={styles.dropIcon}><IconUpload size={38} /></span>
                  <span className={styles.dropMainText}>
                    Nhấn vào đây hoặc Kéo thả file <strong>.txt / .epub</strong> vào đây
                  </span>
                  <span className={styles.dropHint}>
                    Hỗ trợ chọn 1 file lớn có nhiều chương HOẶC chọn nhiều file .txt (mỗi file 1 chương)
                  </span>
                </div>
              </div>
            </div>

            {/* Options bar: Auto-fix & Insertion Position */}
            <div className={styles.fileOptionsCard}>
              <div className={styles.optionsRow}>
                <label className={styles.toggleRow} style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoFix}
                    onChange={e => setAutoFix(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span className={styles.toggleLabel}>Tự động chuẩn hóa dấu tiếng Việt</span>
                </label>
              </div>

              <div className={styles.insertPositionWrap}>
                <span className={styles.subLabel}>Vị trí nối tiếp chương vào truyện:</span>
                <div className={styles.optionCardsGrid}>
                  <div
                    className={`${styles.optionCard} ${startOrderMode === 'end' ? styles.optionCardActive : ''}`}
                    onClick={() => setStartOrderMode('end')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setStartOrderMode('end'); }}
                  >
                    <div className={styles.optionRadioCircle}>
                      {startOrderMode === 'end' && <div className={styles.optionRadioDot} />}
                    </div>
                    <div className={styles.optionCardContent}>
                      <div className={styles.optionCardTitle}>Nối tiếp vào cuối truyện</div>
                      <div className={styles.optionCardDesc}>
                        Bắt đầu từ thứ tự <strong className={styles.goldText}>#{nextDefaultOrder}</strong>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`${styles.optionCard} ${startOrderMode === 'custom' ? styles.optionCardActive : ''}`}
                    onClick={() => setStartOrderMode('custom')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setStartOrderMode('custom'); }}
                  >
                    <div className={styles.optionRadioCircle}>
                      {startOrderMode === 'custom' && <div className={styles.optionRadioDot} />}
                    </div>
                    <div className={styles.optionCardContent}>
                      <div className={styles.optionCardTitle}>Tùy chỉnh số thứ tự bắt đầu</div>
                      <div className={styles.optionCardDesc}>
                        {startOrderMode === 'custom' ? (
                          <input
                            type="number"
                            value={customStartOrder}
                            onChange={e => setCustomStartOrder(e.target.value)}
                            placeholder={`vd: ${nextDefaultOrder}`}
                            className={styles.customOrderInput}
                            min={0}
                            onClick={e => e.stopPropagation()}
                          />
                        ) : (
                          <span>Nhập số thứ tự tùy ý</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cảnh báo khi order bị lệch so với số chương thực tế */}
            {existingChapters.length > 0 && nextDefaultOrder > existingChapters.length && (
              <div style={{
                marginTop: 0,
                marginBottom: 4,
                padding: '8px 14px',
                background: 'rgba(234,179,8,0.10)',
                border: '1px solid rgba(234,179,8,0.4)',
                borderRadius: 8,
                fontSize: 13,
                color: '#fbbf24',
                lineHeight: 1.6,
              }}>
                <Icon name="alert-triangle" size={16} /> <strong>Phát hiện lệch thứ tự:</strong> Truyện có{' '}
                <strong>{existingChapters.length}</strong> chương nhưng thứ tự (order) cuối cùng là{' '}
                <strong>#{nextDefaultOrder - 1}</strong> — lệch{' '}
                <strong>{nextDefaultOrder - existingChapters.length}</strong> vị trí.
                {' '}Chương mới sẽ được gán thứ tự <strong>#{nextDefaultOrder}</strong> thay vì #{existingChapters.length}.
                {' '}Hãy kiểm tra lại thứ tự các chương trong trang quản lý truyện.
              </div>
            )}

            {/* Parsing State */}
            {parsing && (
              <div className={styles.parsingIndicator}>
                <div className={styles.spinner} />
                <span><Icon name="hourglass" size={15} /> Đang phân tích và bóc tách các chương... Vui lòng đợi trong giây lát</span>
              </div>
            )}

            {/* Parse Error */}
            {parseError && (
              <div className={styles.parseError}><Icon name="alert-triangle" size={14} /> {parseError}</div>
            )}

            {/* Parsed Result Display */}
            {parsedChapters.length > 0 && (
              <ChapterPreview chapters={parsedChapters} existing={existingChapters}
                remove={handleRemoveParsedChapter} clear={() => setParsedChapters([])}/>
            )}

            {/* Actions for Batch Mode */}
            <div className={styles.actions}>
              <button className="btn-ghost" onClick={() => navigate(-1)}>Hủy</button>
              <button
                className={styles.btnSaveBatch}
                onClick={handleSaveBatch}
                disabled={savingBatch || parsedChapters.length === 0}
                id="btn-save-batch-chapters"
              >
                {savingBatch
                  ? `Đang lưu (${parsedChapters.length} chương)...`
                  : `Lưu tất cả ${parsedChapters.length} chương vào truyện`}
              </button>
            </div>
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
}
