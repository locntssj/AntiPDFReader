import React from 'react';
import { CalendarClock, FileText, Hash, HardDrive, MapPin, User, X } from 'lucide-react';

function formatBytes(bytes = 0) {
  if (!bytes) return 'Không xác định';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / (1024 ** exponent)).toFixed(exponent ? 1 : 0)} ${units[exponent]}`;
}

function isReadableText(value) {
  const text = String(value || '').trim();
  if (!text || text.includes('\uFFFD')) return false;
  const suspicious = [...text].filter(character => {
    const code = character.charCodeAt(0);
    return (code < 32 && !/\s/.test(character)) || code === 0x25a1;
  }).length;
  return suspicious * 4 < text.length;
}

function cleanText(value, fallback) {
  const text = String(value || '').replace(/\u0000/g, '').trim();
  return isReadableText(text) ? text : fallback;
}

export default function DocumentInfoPanel({ open, metadata, totalPages, onClose }) {
  if (!open) return null;

  const title = cleanText(metadata?.title, metadata?.file_name || 'Không có');
  const author = cleanText(metadata?.author, 'Không có');

  const rows = [
    { icon: FileText, label: 'Tiêu đề', value: title },
    { icon: User, label: 'Tác giả', value: author },
    { icon: Hash, label: 'Số trang', value: totalPages },
    { icon: HardDrive, label: 'Dung lượng', value: formatBytes(metadata?.file_size) },
    { icon: MapPin, label: 'Đường dẫn', value: metadata?.file_path || 'Không xác định' },
    { icon: CalendarClock, label: 'Định dạng', value: 'PDF' }
  ];

  return (
    <aside className="info-panel" aria-label="Thông tin tài liệu">
      <header>
        <div>
          <h2>Thông tin tài liệu</h2>
          <p>{metadata?.file_name}</p>
        </div>
        <button className="toolbar-btn" onClick={onClose} title="Đóng" aria-label="Đóng">
          <X size={18} />
        </button>
      </header>
      <div className="info-list">
        {rows.map(({ icon: Icon, label, value }) => (
          <div className="info-row" key={label}>
            <Icon size={17} />
            <div>
              <span>{label}</span>
              <strong title={String(value)}>{value}</strong>
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
