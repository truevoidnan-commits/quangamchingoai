/**
 * IndexedDB layer using `idb`
 * Stores: novels, chapters
 */
import { openDB } from 'idb';
import { getHiddenLibrary, notifyLibraryChanged } from './storage.js';
import { markNovelDirty, recordNovelTombstone, setSyncBypassDirty } from './sync/syncLedger.js';
import { countOccurrences, replaceOccurrences } from './textSearch.js';

export { setSyncBypassDirty };

const DB_NAME = 'thien-co-lau';
const DB_VERSION = 1;

let dbPromise = null;

export function setDBPromiseForTesting(p) {
  dbPromise = p;
}

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Novels store
        if (!db.objectStoreNames.contains('novels')) {
          const novelStore = db.createObjectStore('novels', { keyPath: 'id' });
          novelStore.createIndex('createdAt', 'createdAt');
        }
        // Chapters store
        if (!db.objectStoreNames.contains('chapters')) {
          const chapterStore = db.createObjectStore('chapters', { keyPath: 'id' });
          chapterStore.createIndex('novelId', 'novelId');
          chapterStore.createIndex('novelId_order', ['novelId', 'order']);
        }
      },
    });
  }
  return dbPromise;
}

// ---- Novel CRUD ----

export async function getAllNovels() {
  const db = await getDB();
  const novels = await db.getAll('novels');
  
  // Đảm bảo số chương hiển thị ngoài bìa luôn đồng bộ 100% với số chương thực tế
  const novelsWithAccurateCount = await Promise.all(
    novels.map(async (n) => {
      try {
        const tx = db.transaction('chapters');
        const count = await tx.objectStore('chapters').index('novelId').count(IDBKeyRange.only(n.id));
        return {
          ...n,
          chapterCount: count,
          totalChapters: count,
        };
      } catch (e) {
        return n;
      }
    })
  );
  return novelsWithAccurateCount;
}

export async function getNovel(id) {
  const db = await getDB();
  const novel = await db.get('novels', id);
  if (novel) {
    try {
      const tx = db.transaction('chapters');
      const count = await tx.objectStore('chapters').index('novelId').count(IDBKeyRange.only(id));
      novel.chapterCount = count;
      novel.totalChapters = count;
    } catch (e) {}
  }
  return novel;
}

export async function saveNovel(novel, options = {}) {
  const db = await getDB();
  const tx = db.transaction('novels', 'readwrite');
  const store = tx.objectStore('novels');
  const existing = await store.get(novel.id);
  const next = { ...novel };
  delete next.chapterDeletions;
  delete next.chapterEdits;
  if (existing?.chapterDeletions) next.chapterDeletions = existing.chapterDeletions;
  if (existing?.chapterEdits) next.chapterEdits = existing.chapterEdits;
  if (existing?.sourceUrlUpdatedAt) {
    next.sourceUrl = existing.sourceUrl;
    next.sourceUrlUpdatedAt = existing.sourceUrlUpdatedAt;
  }
  if (options.sourceUrl !== undefined && options.sourceUrl !== (existing?.sourceUrl ?? null)) {
    next.sourceUrl = options.sourceUrl;
    next.sourceUrlUpdatedAt = Math.max(Date.now(), (existing?.sourceUrlUpdatedAt || 0) + 1);
  }
  await store.put(next);
  await tx.done;
  if (options?.markDirty && !options?.skipDirty && novel?.id) {
    markNovelDirty(novel.id, novel.updatedAt || Date.now(), 'novel_save');
  }
}

export async function applyNovelSourceMetadata(id, sourceUrl, sourceUrlUpdatedAt) {
  const db = await getDB();
  const tx = db.transaction('novels', 'readwrite');
  const novel = await tx.store.get(id);
  const currentAt = novel?.sourceUrlUpdatedAt || 0;
  const local = sourceUrlUpdatedAt === undefined;
  const nextAt = local ? Math.max(Date.now(), currentAt + 1) : sourceUrlUpdatedAt;
  const changed = novel && nextAt >= currentAt &&
    (sourceUrl !== (novel.sourceUrl ?? null) || (!local && nextAt !== currentAt));
  if (changed) await tx.store.put({ ...novel, sourceUrl, sourceUrlUpdatedAt: nextAt });
  await tx.done;
  if (changed) notifyLibraryChanged(id);
  return Boolean(changed);
}

export async function deleteNovelDB(id, options = {}) {
  const db = await getDB();
  const tx = db.transaction(['novels', 'chapters'], 'readwrite');
  // Delete novel
  await tx.objectStore('novels').delete(id);
  // Delete all chapters for this novel
  const chapterIndex = tx.objectStore('chapters').index('novelId');
  let cursor = await chapterIndex.openCursor(IDBKeyRange.only(id));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
  if (!options?.skipDirty && id) {
    recordNovelTombstone(id, Date.now());
  }
  notifyLibraryChanged(id);
}

// ---- Chapter CRUD ----

export async function getChapters(novelId) {
  const db = await getDB();
  const index = db.transaction('chapters').objectStore('chapters').index('novelId_order');
  return index.getAll(IDBKeyRange.bound([novelId, -Infinity], [novelId, Infinity]));
}

export async function getNovelContentSnapshot(novelId) {
  const db = await getDB();
  const tx = db.transaction(['novels', 'chapters']);
  const [novel, chapters] = await Promise.all([
    tx.objectStore('novels').get(novelId),
    tx.objectStore('chapters').index('novelId_order')
      .getAll(IDBKeyRange.bound([novelId, -Infinity], [novelId, Infinity])),
  ]);
  return { exists: Boolean(novel), chapters, deletions: novel?.chapterDeletions || [], edits: novel?.chapterEdits || [] };
}

export async function applySyncedNovelContent(novelId, before, chapters, deletedIds, { partial = false, keepPending = false } = {}) {
  const db = await getDB();
  const tx = db.transaction(['novels', 'chapters'], 'readwrite');
  const novels = tx.objectStore('novels');
  const store = tx.objectStore('chapters');
  const [novel, current] = await Promise.all([
    novels.get(novelId),
    store.index('novelId_order').getAll(IDBKeyRange.bound([novelId, -Infinity], [novelId, Infinity])),
  ]);
  if (Boolean(novel) !== before.exists ||
      JSON.stringify(current) !== JSON.stringify(before.chapters) ||
      JSON.stringify(novel?.chapterDeletions || []) !== JSON.stringify(before.deletions) ||
      JSON.stringify(novel?.chapterEdits || []) !== JSON.stringify(before.edits)) {
    await tx.done;
    return false;
  }
  const currentIds = new Set(current.map(chapter => chapter.id));
  const occupiedIds = await Promise.all(chapters.filter(chapter => partial || !currentIds.has(chapter.id))
    .map(chapter => store.get(chapter.id)));
  if (occupiedIds.some(Boolean)) {
    await tx.done;
    throw new Error('Định danh chương đã được dùng trong IndexedDB.');
  }
  if (novel) {
    if (!partial && !keepPending) {
      delete novel.chapterDeletions;
      delete novel.chapterEdits;
    }
    novel.chapterCount = novel.totalChapters = chapters.length + (partial ? current.length : 0);
  }
  await Promise.all([
    ...deletedIds.map(id => store.delete(id)),
    ...chapters.map(chapter => partial ? store.add(chapter) : store.put(chapter)),
    ...(novel ? [novels.put(novel)] : []),
  ]);
  await tx.done;
  return true;
}

export async function acknowledgeSyncedNovelContent(novelId, appliedChapters, before) {
  const pending = before.deletions.length || before.edits.length;
  const db = await getDB();
  const tx = db.transaction(['novels', 'chapters'], 'readwrite');
  const novels = tx.objectStore('novels');
  const [novel, current] = await Promise.all([
    novels.get(novelId),
    tx.objectStore('chapters').index('novelId_order').getAll(IDBKeyRange.bound([novelId, -Infinity], [novelId, Infinity])),
  ]);
  const byId = new Map(appliedChapters.map(chapter => [chapter.id, chapter]));
  if ((!novel && (pending || before.exists)) || current.length !== byId.size ||
      current.some(chapter => JSON.stringify(chapter) !== JSON.stringify(byId.get(chapter.id))) ||
      JSON.stringify(novel?.chapterDeletions || []) !== JSON.stringify(before.deletions) ||
      JSON.stringify(novel?.chapterEdits || []) !== JSON.stringify(before.edits)) {
    await tx.done;
    return false;
  }
  if (!pending) { await tx.done; return true; }
  delete novel.chapterDeletions;
  delete novel.chapterEdits;
  await novels.put(novel);
  await tx.done;
  return true;
}

function recordChapterDeletion(novel, chapter) {
  const deletions = (novel.chapterDeletions || []).filter(entry => entry.id !== chapter.id);
  const { id, title, content, updatedAt } = chapter;
  novel.chapterDeletions = [...deletions, { id, title, content, updatedAt }];
  if (novel.chapterEdits) novel.chapterEdits = novel.chapterEdits.filter(editedId => editedId !== id);
}

export async function getChapter(id) {
  const db = await getDB();
  return db.get('chapters', id);
}

export async function saveChapter(chapter, options = {}) {
  const db = await getDB();
  if (options?.skipDirty || !chapter?.novelId) {
    await db.put('chapters', chapter);
    return;
  }
  const tx = db.transaction(['novels', 'chapters'], 'readwrite');
  const novels = tx.objectStore('novels');
  const novel = await novels.get(chapter.novelId);
  markNovelDirty(chapter.novelId, Date.now(), 'chapter_edit', { userEdit: true });
  if (novel && !novel.chapterEdits?.includes(chapter.id)) {
    novel.chapterEdits = [...(novel.chapterEdits || []), chapter.id];
    await novels.put(novel);
  }
  await tx.objectStore('chapters').put(chapter);
  await tx.done;
}

export async function saveChaptersBulk(chapters, options = {}) {
  const db = await getDB();
  const tx = db.transaction('chapters', 'readwrite');
  if (options.expectedChapters) {
    // Global Replace prepared its snapshot before this transaction. A sync
    // or another tab may have changed a target while the backup was saved.
    const current = await Promise.all(chapters.map(ch => tx.store.get(ch.id)));
    if (current.some((ch,i) => JSON.stringify(ch) !== JSON.stringify(options.expectedChapters.get(chapters[i].id)))) {
      await tx.done;
      throw new Error('Chương đã thay đổi trong lúc sao lưu. Hãy tìm kiếm và thay thế lại.');
    }
  }
  await Promise.all(chapters.map(ch => tx.store.put(ch)));
  await tx.done;
  if (!options?.skipDirty && Array.isArray(chapters) && chapters.length > 0) {
    const novelIds = new Set(chapters.map(c => c?.novelId).filter(Boolean));
    const now = Date.now();
    novelIds.forEach(nId => markNovelDirty(nId, now, 'bulk_add', { userEdit: Boolean(options.expectedChapters) }));
  }
}

export async function deleteChapterDB(id, novelId = null, options = {}) {
  const db = await getDB();
  const tx = db.transaction(['novels', 'chapters'], 'readwrite');
  const store = tx.objectStore('chapters');
  const chapter = await store.get(id);
  novelId ||= chapter?.novelId;
  const trackDeletion = !options?.skipDirty && chapter?.novelId === novelId && Boolean(novelId);
  if (trackDeletion) markNovelDirty(novelId, Date.now(), 'chapter_delete', { userEdit: true });
  await store.delete(id);

  if (novelId) {
    const novel = await tx.objectStore('novels').get(novelId);
    if (novel) {
      if (trackDeletion) recordChapterDeletion(novel, chapter);
      const count = await tx.objectStore('chapters').index('novelId').count(IDBKeyRange.only(novelId));
      novel.chapterCount = count;
      novel.totalChapters = count;
      await tx.objectStore('novels').put(novel);
    }
  }
  await tx.done;
}

export async function deleteAllChapters(novelId, options = {}) {
  const db = await getDB();
  const tx = db.transaction(['novels', 'chapters'], 'readwrite');
  const novel = await tx.objectStore('novels').get(novelId);
  if (!options?.skipDirty && novelId) markNovelDirty(novelId, Date.now(), 'chapter_delete', { userEdit: true });
  const index = tx.objectStore('chapters').index('novelId');
  const deleted = [];
  let cursor = await index.openCursor(IDBKeyRange.only(novelId));
  while (cursor) {
    if (novel && !options?.skipDirty) deleted.push(cursor.value);
    await cursor.delete();
    cursor = await cursor.continue();
  }
  if (novel) {
    for (const chapter of deleted) recordChapterDeletion(novel, chapter);
    novel.chapterCount = 0;
    novel.totalChapters = 0;
    await tx.objectStore('novels').put(novel);
  }
  await tx.done;
}

/**
 * Xóa toàn bộ chương của một truyện (dùng khi ghi đè truyện trùng tên khác ID)
 */
export async function deleteChaptersOfNovel(novelId, options = {}) {
  return deleteAllChapters(novelId, options);
}

// ---- Full-text search ----

export async function searchChapters(novelId, query) {
  if (!query || query.trim() === '') return [];
  const chapters = await getChapters(novelId);
  const q = query.toLowerCase().trim();
  const results = [];

  for (const ch of chapters) {
    const titleLower = (ch.title || '').toLowerCase();
    const contentLower = (ch.content || '').toLowerCase();
    const titleMatch = titleLower.includes(q);
    
    // Find all occurrences in content
    let matchCount = 0;
    const snippets = [];
    let pos = contentLower.indexOf(q);

    while (pos !== -1 && matchCount < 100) {
      matchCount++;
      if (snippets.length < 3) {
        const start = Math.max(0, pos - 50);
        const end = Math.min(ch.content.length, pos + q.length + 70);
        const snippetText = 
          (start > 0 ? '...' : '') + 
          ch.content.slice(start, end).trim() + 
          (end < ch.content.length ? '...' : '');
        snippets.push(snippetText);
      }
      pos = contentLower.indexOf(q, pos + Math.max(1, q.length));
    }

    if (titleMatch || matchCount > 0) {
      results.push({
        ...ch,
        matchCount: titleMatch ? matchCount + 1 : matchCount,
        titleMatch,
        snippets: snippets.length > 0 ? snippets : [(ch.content || '').slice(0, 100) + '...'],
        snippet: snippets[0] || '',
      });
    }
  }

  return results;
}

export async function searchAllNovels(query) {
  if (!query || query.trim() === '') return [];
  const novels = await getAllNovels();
  const hiddenIds = new Set(getHiddenLibrary().map(n => n.id));
  const q = query.toLowerCase().trim();
  return novels.filter(n =>
    !hiddenIds.has(n.id) &&
    (n.title.toLowerCase().includes(q) ||
     (n.description && n.description.toLowerCase().includes(q)))
  );
}

// ---- Novel-wide Find & Replace ----

export async function countMatchesInNovel(novelId, searchText, options = {}) {
  if (!novelId || !searchText || !searchText.trim()) {
    return { matchCount: 0, matchingChapters: 0, totalChapters: 0 };
  }
  const { matchCase = false, wholeWord = true, inTitle = true } = options;
  const chapters = await getChapters(novelId);
  if (!chapters || chapters.length === 0) {
    return { matchCount: 0, matchingChapters: 0, totalChapters: 0 };
  }

  let matchCount = 0;
  let matchingChapters = 0;

  for (const ch of chapters) {
    let chMatches = 0;
    const content = ch.content || '';
    const title = ch.title || '';

    const contentMatches = countOccurrences(content, searchText, { matchCase, wholeWord });
    chMatches += contentMatches;

    if (inTitle && title) {
      const titleMatches = countOccurrences(title, searchText, { matchCase, wholeWord });
      chMatches += titleMatches;
    }

    if (chMatches > 0) {
      matchCount += chMatches;
      matchingChapters++;
    }
  }

  return {
    matchCount,
    matchingChapters,
    totalChapters: chapters.length,
  };
}

export async function replaceTextInNovel(novelId, searchText, replaceText = '', options = {}) {
  if (!novelId || !searchText || !searchText.trim()) {
    throw new Error('Thiếu thông tin truyện hoặc cụm từ tìm kiếm.');
  }

  const { matchCase = false, wholeWord = true, inTitle = true } = options;
  const chapters = await getChapters(novelId);
  if (!chapters || chapters.length === 0) {
    return {
      totalChapters: 0,
      modifiedChaptersCount: 0,
      totalReplacements: 0,
      modifiedChapters: [],
    };
  }

  let totalReplacements = 0;
  const originalChapters = [];
  const modifiedChapters = [];

  for (const ch of chapters) {
    let contentChanged = false;
    let titleChanged = false;
    let newContent = ch.content || '';
    let newTitle = ch.title || '';

    const contentRes = replaceOccurrences(newContent, searchText, replaceText, { matchCase, wholeWord });
    if (contentRes.count > 0) {
      newContent = contentRes.newText;
      totalReplacements += contentRes.count;
      contentChanged = true;
    }

    if (inTitle && newTitle) {
      const titleRes = replaceOccurrences(newTitle, searchText, replaceText, { matchCase, wholeWord });
      if (titleRes.count > 0) {
        newTitle = titleRes.newText;
        totalReplacements += titleRes.count;
        titleChanged = true;
      }
    }

    if (contentChanged || titleChanged) {
      originalChapters.push({
        id: ch.id,
        novelId: ch.novelId || novelId,
        order: ch.order,
        title: ch.title || '',
        content: ch.content || '',
      });
      modifiedChapters.push({
        ...ch,
        content: newContent,
        title: newTitle,
      });
    }
  }

  let snapshotId = null;
  if (modifiedChapters.length > 0) {
    // 1. Create restorable backup snapshot before writing - STRICT FAIL-CLOSED!
    const { saveNovelSnapshot } = await import('./novelSnapshot.js');
    let snap;
    try {
      snap = await saveNovelSnapshot({
        novelId,
        searchText,
        replaceText,
        options: { matchCase, wholeWord, inTitle },
        totalReplacements,
        originalChapters,
        modifiedChapters,
      });
    } catch (snapErr) {
      console.error('Lỗi nghiêm trọng: Không thể lưu snapshot an toàn trước khi thay thế:', snapErr);
      throw new Error(
        `Không thể tạo bản sao lưu an toàn trước khi thay thế (${snapErr.message || snapErr}). Thao tác đã bị dừng để bảo vệ dữ liệu truyện.`
      );
    }

    if (!snap || !snap.id) {
      throw new Error(
        'Lỗi tạo bản sao lưu an toàn: ID bản sao lưu không hợp lệ. Thao tác đã bị dừng để bảo vệ dữ liệu truyện.'
      );
    }
    snapshotId = snap.id;

    // 2. Atomic write of all modified chapters in IndexedDB - ONLY executed after snapshot is verified!
    await saveChaptersBulk(modifiedChapters, { expectedChapters: new Map(chapters.map(ch => [ch.id, ch])) });
  }

  return {
    totalChapters: chapters.length,
    modifiedChaptersCount: modifiedChapters.length,
    totalReplacements,
    modifiedChapters,
    snapshotId,
  };
}

/**
 * Khôi phục trạng thái các chương truyện từ bản sao lưu an toàn (snapshot).
 */
export async function restoreNovelSnapshot(snapshotId) {
  const { restoreNovelSnapshot: restore } = await import('./novelSnapshot.js');
  return restore(snapshotId, getDB);
}

/**
 * Tự động đối chiếu và đồng bộ lại số chương trong Thư viện (Library) theo dữ liệu thật trong IndexedDB.
 * Ngăn chặn lỗi số chương "ảo" (khi metadata cloud trả về số chương khác với nội dung thực tế máy đang có).
 *
 * @param {string[]} [novelIds] - Danh sách novelId cụ thể cần đối chiếu, hoặc null để đối chiếu toàn bộ
 * @returns {Promise<number>} Số truyện đã được sửa lại số chương
 */
export async function reconcileLibraryChapterCounts(novelIds = null) {
  try {
    const { getLibrary, updateLibraryItem } = await import('./storage.js');
    const library = getLibrary({ includeHidden: true });
    if (!library || library.length === 0) return 0;

    const db = await getDB();
    const tx = db.transaction(['novels', 'chapters'], 'readonly');
    const chapterStore = tx.objectStore('chapters');
    const chapterIndex = chapterStore.index('novelId');

    const targetList = Array.isArray(novelIds) && novelIds.length > 0
      ? library.filter(item => novelIds.includes(item.id))
      : library;

    let reconciledCount = 0;
    for (const item of targetList) {
      if (!item?.id) continue;
      const realCount = await chapterIndex.count(IDBKeyRange.only(item.id));
      if (realCount > 0 && (item.chapterCount !== realCount || item.totalChapters !== realCount)) {
        updateLibraryItem(item.id, {
          chapterCount: realCount,
          totalChapters: realCount,
          updatedAt: item.updatedAt,
        }, { touch: false });
        reconciledCount++;
      }
    }
    return reconciledCount;
  } catch (err) {
    console.warn('Lỗi khi reconcileLibraryChapterCounts:', err);
    return 0;
  }
}

/**
 * Lấy thứ tự chương THẬT (1-based) và tổng số chương của truyện từ IndexedDB.
 * Đếm theo order trong index 'novelId_order'.
 * 
 * @param {string} novelId 
 * @param {string} chapterId 
 * @returns {Promise<{ position: number, total: number } | null>}
 */
export async function getChapterPosition(novelId, chapterId) {
  if (!novelId || !chapterId) return null;
  try {
    const db = await getDB();
    const chapter = await db.get('chapters', chapterId);
    if (!chapter || chapter.order === undefined || chapter.order === null) {
      return null;
    }
    const targetNovelId = chapter.novelId || novelId;
    const tx = db.transaction('chapters', 'readonly');
    const store = tx.objectStore('chapters');
    const orderIndex = store.index('novelId_order');
    const novelIndex = store.index('novelId');

    const [position, total] = await Promise.all([
      orderIndex.count(IDBKeyRange.bound([targetNovelId, -Infinity], [targetNovelId, chapter.order], false, false)),
      novelIndex.count(IDBKeyRange.only(targetNovelId)),
    ]);

    await tx.done;

    if (position === 0) return null;
    return {
      position,
      total: total || position,
    };
  } catch (err) {
    console.warn('Lỗi khi getChapterPosition:', err);
    return null;
  }
}
