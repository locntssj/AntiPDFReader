import React, { useEffect, useRef } from 'react';
import { Clipboard, X } from 'lucide-react';

export default function OcrResultDialog({ text, onCopy, onClose }) {
  const textRef = useRef(null);

  useEffect(() => {
    if (!text) return;
    textRef.current?.focus();
    textRef.current?.select();
  }, [text]);

  useEffect(() => {
    if (text == null) return;
    const closeOnEscape = event => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose, text]);

  if (text == null) return null;

  return (
    <div className="ocr-result-backdrop" onMouseDown={onClose}>
      <section
        className="ocr-result-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ocr-result-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="ocr-result-title">Văn bản OCR</h2>
            <p>Kết quả nhận dạng từ vùng vừa chụp</p>
          </div>
          <button onClick={onClose} title="Đóng" aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        <textarea
          ref={textRef}
          value={text || 'Không tìm thấy văn bản trong vùng ảnh.'}
          readOnly
          aria-label="Kết quả OCR"
        />
        <footer>
          <button className="ocr-copy-button" onClick={onCopy} disabled={!text}>
            <Clipboard size={17} />
            Sao chép văn bản
          </button>
          <button onClick={onClose}>Đóng</button>
        </footer>
      </section>
    </div>
  );
}
