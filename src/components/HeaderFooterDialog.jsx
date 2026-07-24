import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { HeaderFooterPreview } from './PagePreviewPicker';

export default function HeaderFooterDialog({
  open, pdfDoc, currentPage, busy, onApply, onClose
}) {
  const [header, setHeader] = useState('');
  const [footer, setFooter] = useState('Trang {page} / {pages}');
  const [pageRange, setPageRange] = useState('all');
  const [alignment, setAlignment] = useState('center');
  const [fontSize, setFontSize] = useState(10);
  const [margin, setMargin] = useState(24);
  const [color, setColor] = useState('#1f2937');

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = event => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [busy, onClose, open]);

  if (!open) return null;

  const apply = async () => {
    const applied = await onApply({
      mode: 'header-footer',
      header,
      footer,
      pageRange,
      alignment,
      fontSize: Number(fontSize),
      margin: Number(margin),
      color
    });
    if (applied) onClose();
  };

  return (
    <div className="focused-dialog-backdrop" onMouseDown={busy ? undefined : onClose}>
      <section
        className="focused-dialog header-footer-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="header-footer-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="header-footer-title">Header / Footer</h2>
            <p>Áp dụng độc lập cho tài liệu đang xem</p>
          </div>
          <button onClick={onClose} disabled={busy} title="Đóng" aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        <div className="header-footer-content">
          <div className="header-footer-settings">
            <label>
              <span>Header</span>
              <input
                value={header}
                onChange={event => setHeader(event.target.value)}
                placeholder="Tên tài liệu"
              />
            </label>
            <label>
              <span>Footer</span>
              <input
                value={footer}
                onChange={event => setFooter(event.target.value)}
                placeholder="Trang {page} / {pages}"
              />
            </label>
            <label>
              <span>Áp dụng cho trang</span>
              <input
                value={pageRange}
                onChange={event => setPageRange(event.target.value)}
                placeholder="all hoặc 1-5, 8"
              />
            </label>
            <div className="header-footer-grid">
              <label>
                <span>Căn lề</span>
                <select value={alignment} onChange={event => setAlignment(event.target.value)}>
                  <option value="left">Trái</option>
                  <option value="center">Giữa</option>
                  <option value="right">Phải</option>
                </select>
              </label>
              <label>
                <span>Cỡ chữ</span>
                <input
                  type="number"
                  min="6"
                  max="32"
                  value={fontSize}
                  onChange={event => setFontSize(event.target.value)}
                />
              </label>
              <label>
                <span>Lề (pt)</span>
                <input
                  type="number"
                  min="4"
                  max="144"
                  value={margin}
                  onChange={event => setMargin(event.target.value)}
                />
              </label>
              <label className="header-footer-color">
                <span>Màu chữ</span>
                <input type="color" value={color} onChange={event => setColor(event.target.value)} />
              </label>
            </div>
          </div>

          <aside className="header-footer-live-preview">
            <HeaderFooterPreview
              pdfDoc={pdfDoc}
              pageNumber={currentPage}
              header={header}
              footer={footer}
              alignment={alignment}
              color={color}
              fontSize={fontSize}
            />
          </aside>
        </div>

        <footer>
          <span>Thay đổi sẽ được giữ tạm cho đến khi bạn lưu PDF</span>
          <div>
            <button onClick={onClose} disabled={busy}>Hủy</button>
            <button
              className="primary-dialog-action"
              onClick={apply}
              disabled={busy || (!header.trim() && !footer.trim())}
            >
              <Check size={17} />
              {busy ? 'Đang áp dụng...' : 'Áp dụng'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
