import React, { useEffect } from 'react';
import { FileOutput, Save, X } from 'lucide-react';

export default function PdfSaveDialog({
  open, fileName, pageChangeCount, annotationCount, canOverwrite, busy, onSave, onClose
}) {
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = event => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [busy, onClose, open]);

  if (!open) return null;

  return (
    <div className="focused-dialog-backdrop" onMouseDown={busy ? undefined : onClose}>
      <section
        className="focused-dialog save-pdf-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-pdf-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="save-pdf-title">Lưu PDF đã chỉnh sửa</h2>
            <p title={fileName}>{fileName}</p>
          </div>
          <button onClick={onClose} disabled={busy} title="Đóng" aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        <div className="save-pdf-summary">
          <div><strong>{pageChangeCount}</strong><span>thay đổi tài liệu</span></div>
          <div><strong>{annotationCount}</strong><span>ghi chú và nét vẽ</span></div>
        </div>

        <div className="save-pdf-choices">
          <button onClick={() => onSave('new')} disabled={busy}>
            <FileOutput size={22} />
            <span>
              <strong>Tạo file PDF mới</strong>
              <small>Giữ nguyên file gốc và chọn nơi lưu file mới</small>
            </span>
          </button>
          <button onClick={() => onSave('overwrite')} disabled={busy || !canOverwrite}>
            <Save size={22} />
            <span>
              <strong>Ghi đè file hiện tại</strong>
              <small>
                {canOverwrite
                  ? 'Thay thế file gốc bằng phiên bản đã chỉnh sửa'
                  : 'Không khả dụng với file mở từ trình duyệt'}
              </small>
            </span>
          </button>
        </div>

        <footer>
          <span>Ghi chú, chữ, hình vẽ và highlight sẽ được đóng vào PDF</span>
          <button onClick={onClose} disabled={busy}>Để sau</button>
        </footer>
      </section>
    </div>
  );
}
