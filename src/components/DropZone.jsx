import React, { useState } from 'react';
import { Clock3, FileCog, FileText, FolderOpen, Trash2, UploadCloud } from 'lucide-react';

function formatTime(timestamp) {
  if (!timestamp) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(new Date(timestamp));
}

export default function DropZone({
  onOpenFile, recentFiles = [], onRemoveRecent, onClearRecent, onOpenPdfDefaults
}) {
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <div className="welcome-screen animate-fade-in">
      <section
        className={`open-document-panel ${isDragOver ? 'drag-over' : ''}`}
        onDragOver={event => {
          event.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={event => {
          event.preventDefault();
          setIsDragOver(false);
          onOpenFile();
        }}
      >
        <div className="welcome-mark"><FileText size={34} /></div>
        <h1>Anti PDF Reader</h1>
        <p>Đọc, đánh dấu và làm việc với tài liệu PDF của bạn.</p>
        <button className="primary-action" onClick={() => onOpenFile()}>
          <FolderOpen size={19} />
          Mở tài liệu PDF
        </button>
        <button className="secondary-action" onClick={onOpenPdfDefaults}>
          <FileCog size={18} />
          Đặt Anti PDF Reader làm app PDF mặc định
        </button>
        <div className="drop-hint"><UploadCloud size={16} />Hoặc kéo thả file vào cửa sổ</div>
      </section>

      <section className="recent-section">
        <header>
          <div>
            <h2>Gần đây</h2>
            <span>{recentFiles.length ? `${recentFiles.length} tài liệu` : 'Chưa có tài liệu'}</span>
          </div>
          {recentFiles.length > 0 && (
            <button className="clear-recent-btn" onClick={onClearRecent}>
              <Trash2 size={15} />Xóa danh sách
            </button>
          )}
        </header>

        {recentFiles.length > 0 ? (
          <div className="recent-list">
            {recentFiles.slice(0, 8).map(file => (
              <div
                key={file.file_path}
                className="recent-file-row"
                onClick={() => onOpenFile(file.file_path)}
                role="button"
                tabIndex={0}
                onKeyDown={event => {
                  if (event.key === 'Enter') onOpenFile(file.file_path);
                }}
              >
                <div className="recent-file-symbol"><FileText size={20} /></div>
                <div className="recent-file-copy">
                  <strong>{file.file_name}</strong>
                  <span title={file.file_path}>{file.file_path}</span>
                </div>
                <div className="recent-progress">
                  <span>Trang {file.last_page || 1}</span>
                  <small><Clock3 size={12} />{formatTime(file.timestamp)}</small>
                </div>
                <button
                  className="remove-recent-btn"
                  onClick={event => {
                    event.stopPropagation();
                    onRemoveRecent(file.file_path);
                  }}
                  title="Xóa khỏi danh sách"
                  aria-label={`Xóa ${file.file_name} khỏi danh sách`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="recent-empty">Các tài liệu bạn mở sẽ xuất hiện tại đây.</div>
        )}
      </section>
    </div>
  );
}
