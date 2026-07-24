import React from 'react';
import { Clipboard, Download, ScanText, X } from 'lucide-react';

export default function SnapshotActionBar({
  open, busy, onCopy, onSave, onOcr, onClose
}) {
  if (!open) return null;

  return (
    <div className="snapshot-action-bar" role="toolbar" aria-label="Tác vụ ảnh chụp">
      <button onClick={onCopy} disabled={busy} title="Sao chép ảnh vào clipboard">
        <Clipboard size={17} />
        <span>Copy vào Clipboard</span>
      </button>
      <button onClick={onSave} disabled={busy} title="Lưu ảnh chụp dạng JPG">
        <Download size={17} />
        <span>Lưu file JPG</span>
      </button>
      <button onClick={onOcr} disabled={busy} title="Nhận dạng chữ trong ảnh">
        <ScanText size={17} />
        <span>{busy ? 'Đang OCR...' : 'OCR'}</span>
      </button>
      <button
        className="snapshot-action-close"
        onClick={onClose}
        disabled={busy}
        title="Đóng"
        aria-label="Đóng thanh tác vụ ảnh chụp"
      >
        <X size={17} />
      </button>
    </div>
  );
}
