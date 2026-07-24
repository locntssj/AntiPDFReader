import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark, BookOpen, Camera, ChevronLeft, ChevronRight, Download,
  FileCog, FolderOpen, Highlighter, Info, Maximize, Moon, MoreHorizontal,
  PanelLeft, PenLine, Printer, Redo, RotateCcw, RotateCw, Rows3,
  ScanText, Search, Sun, TextCursorInput, Undo, ZoomIn, ZoomOut
} from 'lucide-react';

const VIEW_MODES = [
  { id: 'continuous', label: 'Cuộn liên tục', icon: Rows3 },
  { id: 'single', label: 'Một trang', icon: BookOpen },
  { id: 'two-page', label: 'Hai trang', icon: PanelLeft }
];

export default function Toolbar({
  currentPage, totalPages, zoom, onZoomChange, onPageChange,
  onRotate, onOpenFile, onToggleSearch, onToggleSidebar,
  onToggleTheme, theme, onPrint, onFullscreen,
  annotationMode, onSetAnnotationMode, onUndo, onRedo, canUndo, canRedo,
  viewMode, onViewModeChange, onSnapshot, snapshotMode,
  isBookmarked, onToggleBookmark, onToggleInfo, onExportAnnotations,
  onRunOcr, ocrRunning, onHeaderFooter, onOpenPdfDefaults
}) {
  const [pageInput, setPageInput] = useState(currentPage);
  const menuRef = useRef(null);

  useEffect(() => setPageInput(currentPage), [currentPage]);

  useEffect(() => {
    const closeWhenOutside = event => {
      const menu = menuRef.current;
      if (menu?.open && !menu.contains(event.target)) menu.removeAttribute('open');
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') menuRef.current?.removeAttribute('open');
    };

    document.addEventListener('pointerdown', closeWhenOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeWhenOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  const commitPage = () => {
    const page = Number.parseInt(pageInput, 10);
    if (Number.isInteger(page) && page >= 1 && page <= totalPages) onPageChange(page);
    else setPageInput(currentPage);
  };

  const numericZoom = typeof zoom === 'number' ? zoom : 1;
  const closeMenu = callback => () => {
    menuRef.current?.removeAttribute('open');
    callback();
  };

  return (
    <div className="toolbar glass glass-border-bottom" role="toolbar" aria-label="Công cụ đọc PDF">
      <div className="toolbar-group toolbar-primary">
        <button className="toolbar-btn" onClick={() => onOpenFile()} title="Mở PDF (Ctrl+O)" aria-label="Mở PDF">
          <FolderOpen size={18} />
        </button>
        <button className="toolbar-btn" onClick={onToggleSidebar} title="Ẩn hoặc hiện thanh bên" aria-label="Thanh bên">
          <PanelLeft size={18} />
        </button>
      </div>

      <div className="toolbar-separator" />

      <div className="toolbar-group page-controls">
        <button className="toolbar-btn" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage <= 1} title="Trang trước">
          <ChevronLeft size={18} />
        </button>
        <div className="page-counter">
          <input
            className="page-input"
            value={pageInput}
            inputMode="numeric"
            aria-label="Trang hiện tại"
            onChange={event => setPageInput(event.target.value)}
            onBlur={commitPage}
            onKeyDown={event => {
              if (event.key === 'Enter') commitPage();
            }}
          />
          <span>/ {totalPages}</span>
        </div>
        <button className="toolbar-btn" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage >= totalPages} title="Trang sau">
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="toolbar-separator toolbar-wide" />

      <div className="toolbar-group zoom-controls">
        <button className="toolbar-btn" onClick={() => onZoomChange(Math.max(0.5, numericZoom - 0.1))} title="Thu nhỏ (Ctrl+-)">
          <ZoomOut size={18} />
        </button>
        <select
          className="zoom-select"
          value={zoom}
          onChange={event => {
            const value = event.target.value;
            onZoomChange(value.startsWith('fit-') ? value : Number.parseFloat(value));
          }}
          aria-label="Mức thu phóng"
        >
          <option value="fit-width">Vừa chiều rộng</option>
          <option value="fit-page">Vừa trang</option>
          {[0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map(value => (
            <option key={value} value={value}>{Math.round(value * 100)}%</option>
          ))}
        </select>
        <button className="toolbar-btn" onClick={() => onZoomChange(Math.min(4, numericZoom + 0.1))} title="Phóng to (Ctrl++)">
          <ZoomIn size={18} />
        </button>
      </div>

      <div className="toolbar-separator toolbar-wide" />

      <div className="view-segmented toolbar-wide" aria-label="Chế độ đọc">
        {VIEW_MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={viewMode === id ? 'active' : ''}
            onClick={() => onViewModeChange(id)}
            title={label}
            aria-label={label}
            aria-pressed={viewMode === id}
          >
            <Icon size={17} />
          </button>
        ))}
      </div>

      <div className="toolbar-spacer" />

      <div className="toolbar-group">
        <button className="toolbar-btn" onClick={onToggleSearch} title="Tìm kiếm (Ctrl+F)" aria-label="Tìm kiếm">
          <Search size={18} />
        </button>
        <button
          className={`toolbar-btn ${isBookmarked ? 'active' : ''}`}
          onClick={onToggleBookmark}
          title={isBookmarked ? 'Bỏ đánh dấu trang' : 'Đánh dấu trang'}
          aria-label="Đánh dấu trang"
        >
          <Bookmark size={18} fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>
        <button
          className={`toolbar-btn ${snapshotMode ? 'active' : ''}`}
          onClick={onSnapshot}
          title="Chụp một vùng"
          aria-label="Chụp một vùng"
        >
          <Camera size={18} />
        </button>
        <button
          className={`toolbar-btn ${annotationMode === 'draw' ? 'active' : ''}`}
          onClick={() => onSetAnnotationMode(annotationMode === 'draw' ? 'off' : 'draw')}
          title="Vẽ và tô sáng"
          aria-label="Vẽ và tô sáng"
        >
          <PenLine size={18} />
        </button>
        <button
          className={`toolbar-btn ${annotationMode === 'text' ? 'active' : ''}`}
          onClick={() => onSetAnnotationMode(annotationMode === 'text' ? 'off' : 'text')}
          title="Thêm ghi chú"
          aria-label="Thêm ghi chú"
        >
          <Highlighter size={18} />
        </button>
      </div>

      <details className="toolbar-menu" ref={menuRef}>
        <summary className="toolbar-btn" title="Thêm công cụ" aria-label="Thêm công cụ">
          <MoreHorizontal size={19} />
        </summary>
        <div className="toolbar-menu-popover">
          <button onClick={closeMenu(onUndo)} disabled={!canUndo}><Undo size={17} />Hoàn tác</button>
          <button onClick={closeMenu(onRedo)} disabled={!canRedo}><Redo size={17} />Làm lại</button>
          <div className="menu-divider" />
          <button onClick={closeMenu(() => onRotate(-90))}><RotateCcw size={17} />Xoay trái</button>
          <button onClick={closeMenu(() => onRotate(90))}><RotateCw size={17} />Xoay phải</button>
          <button onClick={closeMenu(onHeaderFooter)}>
            <TextCursorInput size={17} />
            Header / Footer
          </button>
          <button onClick={closeMenu(onRunOcr)} disabled={ocrRunning}><ScanText size={17} />{ocrRunning ? 'Đang nhận dạng...' : 'OCR trang này'}</button>
          <button onClick={closeMenu(onExportAnnotations)}><Download size={17} />Xuất ghi chú JSON</button>
          <button onClick={closeMenu(onOpenPdfDefaults)}><FileCog size={17} />Đặt làm app PDF mặc định</button>
          <button onClick={closeMenu(onToggleInfo)}><Info size={17} />Thông tin tài liệu</button>
          <div className="menu-divider" />
          <button onClick={closeMenu(onPrint)}><Printer size={17} />In tài liệu</button>
          <button onClick={closeMenu(onToggleTheme)}>{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}Đổi giao diện</button>
          <button onClick={closeMenu(onFullscreen)}><Maximize size={17} />Toàn màn hình</button>
        </div>
      </details>
    </div>
  );
}
