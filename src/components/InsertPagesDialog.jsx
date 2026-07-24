import React, { useEffect, useState } from 'react';
import { CheckCheck, FilePlus2, FolderOpen, X } from 'lucide-react';
import { PagePreviewPicker } from './PagePreviewPicker';

function togglePage(pages, pageNumber) {
  return pages.includes(pageNumber)
    ? pages.filter(page => page !== pageNumber)
    : [...pages, pageNumber].sort((a, b) => a - b);
}

export default function InsertPagesDialog({
  open, targetPage, position, insertFile, busy, onChooseFile, onApply, onClose
}) {
  const [selectedPages, setSelectedPages] = useState([]);

  const totalPages = insertFile?.document?.totalPages || 0;

  useEffect(() => {
    if (!open || !totalPages) return;
    setSelectedPages(Array.from({ length: totalPages }, (_, index) => index + 1));
  }, [insertFile, open, totalPages]);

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
        className="focused-dialog insert-pages-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="insert-pages-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="insert-pages-title">Chèn trang từ PDF khác</h2>
            <p>
              {position === 'before-current' ? 'Trước' : 'Sau'} trang {targetPage}
            </p>
          </div>
          <button onClick={onClose} disabled={busy} title="Đóng" aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        <div className="insert-file-strip">
          <div>
            <span>PDF nguồn</span>
            <strong title={insertFile?.name}>{insertFile?.name || 'Chưa chọn file'}</strong>
          </div>
          <button onClick={onChooseFile} disabled={busy}>
            <FolderOpen size={16} />
            Đổi PDF
          </button>
        </div>

        <div className="editor-preview-toolbar">
          <strong>{selectedPages.length} / {totalPages} trang</strong>
          <div>
            <button
              onClick={() => setSelectedPages(
                Array.from({ length: totalPages }, (_, index) => index + 1)
              )}
              disabled={busy || selectedPages.length === totalPages}
            >
              <CheckCheck size={15} />
              Chọn tất cả
            </button>
            <button
              onClick={() => setSelectedPages([])}
              disabled={busy || selectedPages.length === 0}
            >
              <X size={15} />
              Bỏ chọn
            </button>
          </div>
        </div>

        <div className="insert-pages-preview">
          <PagePreviewPicker
            pdfDoc={insertFile?.document?.pdfDoc}
            totalPages={totalPages}
            selectedPages={selectedPages}
            onToggle={page => setSelectedPages(previous => togglePage(previous, page))}
            disabled={busy}
            emptyLabel="Không có trang để chèn"
          />
        </div>

        <footer>
          <span>{selectedPages.length} trang sẽ được thêm vào bản xem hiện tại</span>
          <div>
            <button onClick={onClose} disabled={busy}>Hủy</button>
            <button
              className="primary-dialog-action"
              onClick={() => onApply(selectedPages)}
              disabled={busy || selectedPages.length === 0}
            >
              <FilePlus2 size={17} />
              {busy ? 'Đang chèn...' : 'Chèn trang'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
