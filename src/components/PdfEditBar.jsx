import React from 'react';
import { FilePenLine, Save, Undo2 } from 'lucide-react';

export default function PdfEditBar({
  pageChangeCount, annotationCount, lastChange, busy, onUndo, onSave
}) {
  return (
    <div className="pdf-edit-session-bar" role="status">
      <FilePenLine size={17} />
      <div className="pdf-edit-session-copy">
        <strong>Thay đổi chưa lưu</strong>
        <span>
          {pageChangeCount} thao tác tài liệu · {annotationCount} ghi chú
          {lastChange ? ` · ${lastChange}` : ''}
        </span>
      </div>
      <button onClick={onUndo} disabled={busy || pageChangeCount === 0}>
        <Undo2 size={16} />
        Hoàn tác
      </button>
      <button className="pdf-edit-save-button" onClick={onSave} disabled={busy}>
        <Save size={16} />
        Lưu PDF
      </button>
    </div>
  );
}
