import { useState } from 'react';
import { downloadOrShareBackupFile } from '../lib/backup/backupEngine.js';
import { inspectNovelSync } from '../lib/sync/syncEngine.js';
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
      <dd>{chapter?.order == null ? chapter?.title ?? 'Không có trong bản này' :
        `Chương ${chapter.order + 1} · ${chapter.title || 'Không có tiêu đề'}`}</dd>
      <dd>Cập nhật {timestamp(chapter?.updatedAt)}{deleted ? ' · Có dấu xóa' : ''}</dd>
    </div>
  );
}

export default function NovelSyncDiagnostic({ client, userId, novelId, title, report: previousReport }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [exportError, setExportError] = useState(false);
  const active = previousReport || report;

  async function toggle() {
    if (open) {
      setOpen(false);
      setReport(null);
      setExportError(false);
      return;
    }
    setOpen(true);
    if (!previousReport) setReport(await inspectNovelSync(client, userId, novelId, title));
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
        disabled={open && !active} onClick={toggle}>
        {open ? 'Thu gọn chi tiết' : 'Xem chi tiết đồng bộ'}
      </button>
      {open && (!active ? <p role="status">Đang đọc dữ liệu chẩn đoán…</p> : (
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
          {active.chapters.length > 0 && <ol className={styles.novelDiagnosticChapters}>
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
          </ol>}
          <button type="button" className={styles.btnLogAction} onClick={exportReport}>Xuất báo cáo JSON</button>
          {exportError && <p role="alert">Chưa xuất được tệp JSON. Hãy thử lại.</p>}
        </div>
      ))}
    </div>
  );
}
