import { formatChapterTitle } from '../lib/chapterHeader';
import { useState } from 'react';
import { downloadOrShareBackupFile } from '../lib/backup/backupEngine.js';
import { resyncNovel, inspectNovelSync, readNovelDiagnosticHistory } from '../lib/sync/syncEngine.js';
import { previewNovelRecovery } from '../lib/sync/novelSyncDiagnostics.js';
import styles from './SyncPage.module.css';

const labels = {
  not_checked: 'Chưa kiểm tra bản gốc',
  verified: 'Đã xác minh SHA-256 và dữ liệu bản gốc',
  missing_path: 'Thiếu đường dẫn bản gốc trong sổ đồng bộ',
  legacy_path: 'Đường dẫn legacy không xác minh được phiên bản',
  invalid_path: 'Đường dẫn bản gốc không hợp lệ',
  file_not_found: 'Không tìm thấy tệp',
  access_denied: 'Không có quyền đọc tệp',
  network_error: 'Lỗi mạng khi tải tệp',
  download_failed: 'Không tải được dữ liệu',
  checksum_mismatch: 'SHA-256 không khớp',
  decompression_failed: 'Không giải nén được tệp',
  invalid_payload: 'Dữ liệu chương không hợp lệ',
  invalid_tombstone: 'Dấu xóa chương không hợp lệ',
  base_chapter_missing: 'Bản gốc hợp lệ nhưng thiếu Chapter ID này',
  edit: 'Hai bên sửa nội dung khác nhau',
  delete: 'Xung đột liên quan đến xóa chương',
  identity: 'Nội dung trùng nhưng khác định danh chương',
  missing_deletion_id: 'Thiếu ID của chương đã xóa',
  ambiguous_deletion: 'Chưa đủ thông tin để phân biệt chương thiếu và chương đã xóa',
  cloud_unavailable: 'Truyện không còn khả dụng trên Cloud',
  cloud_reverted: 'Con trỏ Cloud đã quay về giao thức cũ',
  snapshot_changed: 'Bản Cloud đã đổi trong lúc đọc. Hãy mở lại chi tiết.',
};

const timestamp = value => Number.isFinite(value) && value > 0 ? new Date(value).toLocaleString('vi-VN') : 'Chưa rõ';
const label = code => labels[code] ?? 'Chưa xác định';

function ChapterSide({ name, chapter, deleted }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{formatChapterTitle(chapter?.title) || 'Không có trong bản này'}
        {chapter?.title && chapter.title !== formatChapterTitle(chapter.title) &&
          <details><summary>Tiêu đề gốc</summary>{chapter.title}</details>}
      </dd>
      <dd>Cập nhật {timestamp(chapter?.updatedAt)}{deleted ? ' · Có dấu xóa' : ''}</dd>
    </div>
  );
}


const groups = {
  identical: 'Thân chương trùng khớp', unicode_nfc: 'Unicode NFC/NFD', bom: 'BOM ở đầu',
  invisible: 'Ký tự vô hình', edge_spaces: 'Khoảng trắng đầu hoặc cuối dòng',
  internal_spaces: 'Khoảng trắng bên trong', blank_lines: 'Dòng trống',
  lone_cr: 'Ký tự CR đơn', line_endings: 'Khác kiểu xuống dòng CRLF/LF',
  mixed_format: 'Kết hợp nhiều khác biệt định dạng', text: 'Văn bản còn khác sau đối chiếu định dạng',
  local_only: 'Chỉ có trên máy', cloud_only: 'Chỉ có trên Cloud', historical_only: 'Chỉ có trong bản lịch sử',
  delete_conflict: 'Xung đột dấu xóa chương', tombstone: 'Có dấu xóa chương',
};

function ComparisonPreview({ comparison }) {
  const [decisions, setDecisions] = useState({});
  const [showPreview, setShowPreview] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('all');
  const plan = previewNovelRecovery(comparison.chapters, decisions);
  const changes = plan.filter(chapter => chapter.change);
  const groupRows = selectedGroup === 'all' ? comparison.chapters.filter(chapter => chapter.group !== 'identical' || chapter.conflict) :
    comparison.chapters.filter(chapter => chapter.group === selectedGroup);
  return (
    <>
      <h4>Nhóm khác biệt thân chương</h4>
      <p>Phân loại chỉ để đối chiếu. Bản lịch sử có SHA-256 khớp vẫn cần bằng chứng nguồn gốc riêng.</p>
      {comparison.history && <p>Đã đối chiếu bản lịch sử · SHA-256 <code style={{ overflowWrap: 'anywhere' }}>{comparison.history.sha256}</code></p>}
      <ul className={styles.novelDiagnosticChapters}>
        {Object.entries(comparison.groups).map(([group, count]) => {
          const members = comparison.chapters.filter(chapter => chapter.group === group);
          const selectable = members.some(chapter => chapter.choiceAllowed);
          const proposed = members.filter(chapter => chapter.suggested !== 'keep').length;
          return (
            <li key={group}>
              <div>{groups[group]} · {count} chương{proposed ? ' · ' + proposed + ' có đề xuất' : ''}</div>
              {(selectable || proposed > 0) && <label>
                Phương án cho nhóm {groups[group]}{' '}
                <select aria-label={'Phương án cho nhóm ' + groups[group]} value={decisions[group] ?? 'keep'}
                  onChange={event => setDecisions({ ...decisions, [group]: event.target.value })}>
                  <option value="keep">Giữ các bản hiện có</option>
                  {proposed > 0 && <option value="suggested">Dùng đề xuất đã xác minh</option>}
                  {selectable && <option value="local">Ưu tiên Local</option>}
                  {selectable && <option value="cloud">Ưu tiên Cloud</option>}
                </select>
              </label>}
            </li>
          );
        })}
      </ul>
      <button type="button" className={styles.btnLogAction} onClick={() => setShowPreview(!showPreview)}>
        {showPreview ? 'Thu gọn phương án' : 'Xem trước phương án phục hồi'}
      </button>
      {showPreview && <section>
        <h4>Xem trước phương án phục hồi</h4>
        <p>Chỉ xem trước · {changes.length} chương dự kiến thay đổi · {plan.length - changes.length} chương giữ nguyên.</p>
        {changes.length > 0 && <ul>{changes.map(chapter => <li key={chapter.id}>
          {formatChapterTitle(chapter.title) || chapter.id} ({chapter.id}) · dùng bản {chapter.side === 'local' ? 'Local' : 'Cloud'}
          {' → '}{chapter.change === 'local' ? 'Local' : 'Cloud'}
        </li>)}</ul>}
        <details><summary>Chương giữ nguyên ({plan.length - changes.length})</summary>
          <ul>{plan.filter(chapter => !chapter.change).map(chapter => <li key={chapter.id}>
            {formatChapterTitle(chapter.title) || chapter.id} ({chapter.id})
          </li>)}</ul>
        </details>
      </section>}
      <details><summary>Chi tiết đối chiếu từng chương</summary>
      <label>
        Xem chi tiết theo nhóm{' '}
        <select value={selectedGroup} onChange={event => setSelectedGroup(event.target.value)}>
          <option value="all">Chương có khác biệt hoặc xung đột</option>
          {Object.keys(comparison.groups).map(group => <option key={group} value={group}>{groups[group]}</option>)}
        </select>
      </label>
      <ul className={styles.novelDiagnosticChapters}>
        {groupRows.map(chapter => <li key={chapter.id}>
          <details>
            <summary>{formatChapterTitle(chapter.title) || chapter.id} · {groups[chapter.group]}</summary>
            <p>Chapter ID {chapter.id} · {label(chapter.baseStatus)}</p>
            <p>Local {chapter.local?.characters ?? 'vắng'} · Cloud {chapter.cloud?.characters ?? 'vắng'}
              {chapter.lengthDelta !== null && ' · Chênh Cloud − Local ' + chapter.lengthDelta + ' ký tự'}</p>
            {chapter.differingSpan && <p>Vùng khác sau khi bỏ đầu và cuối trùng nhau · Local {chapter.differingSpan.local} · Cloud {chapter.differingSpan.cloud} ký tự</p>}
            {chapter.matches.length > 0 && <p>Phép thử trùng khớp riêng · {chapter.matches.map(key => groups[key]).join(', ')}</p>}
            {['local', 'cloud', 'historical'].map(side => chapter[side] &&
              <p key={side}>{({ local: 'Local', cloud: 'Cloud', historical: 'Lịch sử' })[side]} · <code style={{ overflowWrap: 'anywhere' }}>{chapter[side].hash}</code></p>)}
            {chapter.historicalMatches && <p>Bản lịch sử {chapter.historicalMatches.local ? 'trùng Local' : 'khác Local'}
              {' · '}{chapter.historicalMatches.cloud ? 'trùng Cloud' : 'khác Cloud'}</p>}
          </details>
        </li>)}
      </ul>
      </details>
    </>
  );
}

function ComparedText({ text, other }) {
  let start = 0, end = text.length, tail = other.length;
  while (start < end && start < tail && text[start] === other[start]) start++;
  while (end > start && tail > start && text[end - 1] === other[tail - 1]) { end--; tail--; }
  return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

export default function NovelSyncDiagnostic({ client, userId, novelId, title, report: previousReport }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [exportError, setExportError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [archive, setArchive] = useState(null);
  const [checksum, setChecksum] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [review, setReview] = useState(null);
  const [message, setMessage] = useState('');
  const [backedUp, setBackedUp] = useState(false);
  const active = report ?? previousReport;

  async function inspect(historyFile = null) {
    setLoading(true);
    setReview(null);
    setBackedUp(false);
    setHistoryError('');
    try {
      const history = historyFile ? await readNovelDiagnosticHistory(historyFile, checksum, novelId) : null;
      setReport(await inspectNovelSync(client, userId, novelId, title, { compareBodies: true, history, onReview: setReview }));
    } catch (error) {
      setHistoryError(error.message || 'Không đọc được tệp lịch sử.');
    } finally {
      setLoading(false);
    }
  }

  const current = review?.novelId === novelId && review?.userId === userId ? review : null;

  async function backupConflict() {
    if (!current || loading) return;
    setLoading(true);
    try {
      const blob = new Blob([JSON.stringify({ novelId, title, chapters: current.rows })], { type: 'application/json' });
      const saved = await downloadOrShareBackupFile(blob, 'ban-sao-chuong-xung-dot.json', {
        title: 'Bản sao chương xung đột', text: 'Chứa nội dung riêng tư. Hãy lưu trên thiết bị.',
      });
      if (!saved?.downloaded && !saved?.shared) throw new Error('cancelled');
      setMessage('');
      setBackedUp(true);
    } catch {
      setMessage('Chưa lưu được bản sao. Vui lòng thử lại.');
    } finally { setLoading(false); }
  }

  async function resolveEdits() {
    if (!current || loading || !backedUp || !current.rows.every(r => r.side)) return;
    if (!window.confirm('Đã lưu bản sao? Mỗi chương xung đột sẽ dùng toàn bộ bản đã chọn. Các thay đổi khác sẽ được đồng bộ theo quy tắc thông thường.')) return;
    setLoading(true);
    try {
      const result = await resyncNovel(novelId, { supabase: client, resolution: current });
      if (!result.success) throw new Error(result.error);
      setMessage('Đã đồng bộ truyện. Kiểm tra lại trên thiết bị còn lại.');
      setOpen(false);
      setReport(null);
    } catch (error) {
      setMessage(error.message || 'Cần kiểm tra lại dữ liệu.');
      setOpen(false);
      setReport(null);
    } finally {
      setReview(null);
      setLoading(false);
    }
  }

  async function toggle() {
    setMessage('');
    setReview(null);
    if (open) {
      setOpen(false);
      setReport(null);
      setExportError(false);
      setArchive(null);
      setChecksum('');
      return;
    }
    setOpen(true);
    await inspect();
  }

  async function exportReport() {
    try {
      setExportError(false);
      const blob = new Blob([JSON.stringify(active, null, 2)], { type: 'application/json' });
      await downloadOrShareBackupFile(blob, 'chan-doan-dong-bo.json', {
        title: 'Chẩn đoán đồng bộ Thiên Cơ Lâu',
        text: 'Báo cáo chỉ gồm thông tin chẩn đoán.',
      });
    } catch {
      setExportError(true);
    }
  }

  const added = active?.protection.addedFromCloud;
  return (
    <div className={styles.novelDiagnostic}>
      <button type="button" aria-expanded={open} className={styles.btnLogAction}
        disabled={loading} onClick={toggle}>
        {open ? 'Thu gọn chi tiết' : 'Xem chi tiết đồng bộ'}
      </button>
      {message && <p role="status">{message}</p>}
      {open && (loading || !active ? <p role="status">Đang đọc dữ liệu chẩn đoán…</p> : (
        <div className={styles.novelDiagnosticBody}>
          <h3>{active.title}</h3>
          <dl className={styles.novelDiagnosticGrid}>
            <div><dt>Novel ID</dt><dd>{active.novelId}</dd></div>
            <div><dt>Số chương</dt><dd>Local {active.localCount ?? 'chưa rõ'} · Cloud {active.cloudCount ?? 'chưa rõ'}</dd></div>
            <div><dt>Chương xung đột</dt><dd>{active.conflictCount ?? 'Chưa xác định'}</dd></div>
            <div><dt>Cập nhật nội dung Cloud</dt><dd>{timestamp(active.cloudUpdatedAt)}</dd></div>
            <div><dt>Bản gốc</dt><dd>{label(active.baseStatus)}</dd></div>
            <div><dt>Trạng thái bảo toàn</dt><dd>{active.source === 'inspection'
              ? 'Chẩn đoán chỉ đọc.'
              : added ? `Đã nhận ${added} chương độc lập. Các bản khác biệt vẫn được giữ.`
                : 'Giữ nguyên nội dung local và bản Cloud đang công bố.'}</dd></div>
          </dl>
          {active.issue && <p role="status">{label(active.issue)}</p>}
          {active.chapters.length > 0 && <details open={active.chapters.length <= 16}>
            <summary>Chi tiết xung đột ({active.chapters.length})</summary>
            <ol className={styles.novelDiagnosticChapters}>
            {active.chapters.map(chapter => (
              <li key={chapter.id}>
                <strong>{label(chapter.reason)}</strong>
                <p>Chapter ID {chapter.id}</p>
                <dl className={styles.novelDiagnosticGrid}>
                  <ChapterSide name="Local" chapter={chapter.local} deleted={chapter.localDeleted} />
                  <ChapterSide name="Cloud" chapter={chapter.cloud} deleted={chapter.cloudDeleted} />
                </dl>
              </li>
            ))}
            </ol>
          </details>}
          {current && <section aria-label="Xử lý xung đột từng chương">
            <h4>Chọn bản cho từng chương xung đột</h4>
            <p>Vùng tô màu trải từ khác biệt đầu đến cuối. Lựa chọn áp dụng cho cả chương. Nếu cần giữ câu từ cả hai bên, hãy lưu bản sao trước khi sửa.</p>
            {current.rows.map(row => (
              <details key={row.id} open={current.rows.length === 1 || undefined}>
                <summary>{row.local.title} · {row.side === 'cloud' ? 'Cloud' : row.side === 'local' ? 'Máy này' : 'Chưa chọn'}</summary>
                <div className={styles.novelDiagnosticGrid}>
                  {['local','cloud'].map(side => (
                    <div key={side} style={{ minWidth: 0 }}>
                      <label><input type="radio" checked={row.side === side}
                        onChange={() => setReview({ ...current, rows: current.rows.map(r => r.id === row.id ? { ...r, side } : r) })} />
                        {side === 'local' ? 'Giữ bản máy này' : 'Giữ bản Cloud'}</label>
                      <p>{row[side].title}</p>
                      <div tabIndex={0} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '18rem', overflow: 'auto' }}>
                        <ComparedText text={row[side].content} other={row[side === 'local' ? 'cloud' : 'local'].content} />
                      </div>
                    </div>
                  ))}
                </div>
                <details><summary>Xem bản gốc</summary>
                  <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.base.title}{'\n'}{row.base.content}</p>
                </details>
              </details>
            ))}
            <button type="button" className={styles.btnLogAction} onClick={backupConflict}>Lưu bản sao các chương xung đột</button>
            <button type="button" className={styles.btnLogAction} onClick={resolveEdits}
              disabled={!backedUp || !current.rows.every(r => r.side)}>Áp dụng lựa chọn và đồng bộ truyện</button>
          </section>}
          {active.comparison && <>
            <details open={Boolean(archive) || undefined}>
              <summary>Đối chiếu tệp lịch sử</summary>
              <p>Chọn object của truyện và nhập SHA-256 trong manifest đã xác minh. Tệp chỉ được đọc trên thiết bị.</p>
              <label>Tệp lịch sử <input type="file" accept=".gz,.zip" onChange={event => setArchive(event.target.files?.[0] ?? null)} /></label>
              <label>SHA-256 trong manifest <input value={checksum} onChange={event => setChecksum(event.target.value)} /></label>
              <button type="button" className={styles.btnLogAction} disabled={!archive || !checksum.trim()}
                onClick={() => inspect(archive)}>Đối chiếu lịch sử</button>
            </details>
            <ComparisonPreview key={active.observedAt} comparison={active.comparison} />
          </>}
          {historyError && <p role="alert">{historyError}</p>}
          <button type="button" className={styles.btnLogAction} onClick={exportReport}>Xuất báo cáo JSON</button>
          {exportError && <p role="alert">Chưa xuất được tệp JSON. Hãy thử lại.</p>}
        </div>
      ))}
    </div>
  );
}
