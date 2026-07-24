import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Layers, List, Bookmark, Trash2 } from 'lucide-react';
import { releaseCanvas, schedulePdfRender } from '../utils/pdfRenderQueue';
import { getCachedThumbnail, rememberThumbnail } from '../utils/pdfThumbnailCache';

const THUMBNAIL_ITEM_HEIGHT = 176;
const THUMBNAIL_OVERSCAN = 8;

export default function Sidebar({ 
  pdfDoc, currentPage, totalPages, onGoToPage, 
  bookmarks, onToggleBookmark, isOpen, outline 
}) {
  const [activeTab, setActiveTab] = useState('thumbnails');
  
  if (!isOpen) return null;

  return (
    <div className="sidebar animate-slide-in-left">
      <div className="sidebar-tabs">
        <button 
          className={`sidebar-tab ${activeTab === 'thumbnails' ? 'active' : ''}`}
          onClick={() => setActiveTab('thumbnails')}
        >
          <Layers size={16} className="mx-auto mb-1" />
          <div style={{textAlign:'center', fontSize: '11px'}}>Trang</div>
        </button>
        <button 
          className={`sidebar-tab ${activeTab === 'outline' ? 'active' : ''}`}
          onClick={() => setActiveTab('outline')}
        >
          <List size={16} className="mx-auto mb-1" />
          <div style={{textAlign:'center', fontSize: '11px'}}>Mục lục</div>
        </button>
        <button 
          className={`sidebar-tab ${activeTab === 'bookmarks' ? 'active' : ''}`}
          onClick={() => setActiveTab('bookmarks')}
        >
          <Bookmark size={16} className="mx-auto mb-1" />
          <div style={{textAlign:'center', fontSize: '11px'}}>Đánh dấu</div>
        </button>
      </div>

      <div className="sidebar-content">
        {activeTab === 'thumbnails' && (
          <ThumbnailsList 
            pdfDoc={pdfDoc} 
            totalPages={totalPages} 
            currentPage={currentPage} 
            onGoToPage={onGoToPage} 
          />
        )}
        {activeTab === 'outline' && (
          <OutlineList outline={outline} onGoToPage={onGoToPage} pdfDoc={pdfDoc} />
        )}
        {activeTab === 'bookmarks' && (
          <BookmarksList 
            bookmarks={bookmarks} 
            onGoToPage={onGoToPage} 
            onToggleBookmark={onToggleBookmark} 
            currentPage={currentPage}
          />
        )}
      </div>
    </div>
  );
}

function ThumbnailsList({ pdfDoc, totalPages, currentPage, onGoToPage }) {
  const listRef = useRef(null);
  const scrollParentRef = useRef(null);
  const [windowRange, setWindowRange] = useState({ start: 0, end: 0 });

  const updateWindowRange = useCallback(() => {
    const scrollParent = scrollParentRef.current;
    if (!scrollParent) return;
    const visibleStart = Math.floor(scrollParent.scrollTop / THUMBNAIL_ITEM_HEIGHT);
    const visibleEnd = Math.ceil(
      (scrollParent.scrollTop + scrollParent.clientHeight) / THUMBNAIL_ITEM_HEIGHT
    );
    setWindowRange({
      start: Math.max(0, visibleStart - THUMBNAIL_OVERSCAN),
      end: Math.min(totalPages - 1, visibleEnd + THUMBNAIL_OVERSCAN)
    });
  }, [totalPages]);

  useEffect(() => {
    const scrollParent = listRef.current?.closest('.sidebar-content');
    if (!scrollParent) return;
    scrollParentRef.current = scrollParent;
    updateWindowRange();
    const observer = new ResizeObserver(updateWindowRange);
    observer.observe(scrollParent);
    scrollParent.addEventListener('scroll', updateWindowRange, { passive: true });
    return () => {
      observer.disconnect();
      scrollParent.removeEventListener('scroll', updateWindowRange);
    };
  }, [pdfDoc, updateWindowRange]);

  useEffect(() => {
    const scrollParent = scrollParentRef.current;
    if (!scrollParent) return;
    const itemTop = (currentPage - 1) * THUMBNAIL_ITEM_HEIGHT;
    const itemBottom = itemTop + THUMBNAIL_ITEM_HEIGHT;
    const viewTop = scrollParent.scrollTop;
    const viewBottom = viewTop + scrollParent.clientHeight;

    if (itemTop < viewTop) {
      scrollParent.scrollTop = itemTop;
    } else if (itemBottom > viewBottom) {
      scrollParent.scrollTop = Math.max(0, itemBottom - scrollParent.clientHeight);
    }
    updateWindowRange();
  }, [currentPage, pdfDoc, updateWindowRange]);

  if (!pdfDoc) return null;
  const pages = Array.from(
    { length: Math.max(0, windowRange.end - windowRange.start + 1) },
    (_, index) => windowRange.start + index + 1
  );

  return (
    <div
      ref={listRef}
      className="thumbnail-list-virtual"
      style={{ height: totalPages * THUMBNAIL_ITEM_HEIGHT }}
    >
      <div
        className="thumbnail-list-window"
        style={{ transform: `translateY(${windowRange.start * THUMBNAIL_ITEM_HEIGHT}px)` }}
      >
        {pages.map(page => (
          <div
            key={page}
            data-thumbnail-page={page}
            className={`thumbnail-item ${currentPage === page ? 'active' : ''}`}
            onClick={() => onGoToPage(page)}
          >
            <div className="thumbnail-canvas-container">
              <ThumbnailCanvas
                pdfDoc={pdfDoc}
                pageNum={page}
                isCurrent={currentPage === page}
              />
            </div>
            <div className="thumbnail-label">{page}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ThumbnailCanvas({ pdfDoc, pageNum, isCurrent }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!pdfDoc) {
      releaseCanvas(canvasRef.current);
      return;
    }
    let delayTimer = null;
    let renderTask = null;
    let isActive = true;
    let page = null;

    const renderPage = async () => {
      try {
        const canvas = canvasRef.current;
        const cached = getCachedThumbnail(pdfDoc, pageNum);
        if (canvas && cached?.bitmap) {
          canvas.width = cached.width;
          canvas.height = cached.height;
          const context = canvas.getContext('2d', { alpha: false });
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.drawImage(cached.bitmap, 0, 0);
          return;
        }

        page = await pdfDoc.getPage(pageNum);
        if (!isActive) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(100 / baseViewport.width, 146 / baseViewport.height);
        const viewport = page.getViewport({ scale });
        if (!canvasRef.current) return;
        const context = canvasRef.current.getContext('2d', { alpha: false });
        canvasRef.current.height = Math.ceil(viewport.height);
        canvasRef.current.width = Math.ceil(viewport.width);

        const renderContext = {
          canvasContext: context,
          viewport: viewport
        };
        renderTask = schedulePdfRender(
          () => page.render(renderContext),
          isCurrent ? 35 : -30
        );
        await renderTask.promise;
        if (isActive) {
          await rememberThumbnail(pdfDoc, pageNum, canvasRef.current);
        }
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error(err);
        }
      } finally {
        page?.cleanup();
        page = null;
      }
    };

    delayTimer = window.setTimeout(renderPage, isCurrent ? 40 : 180);
    return () => {
      isActive = false;
      window.clearTimeout(delayTimer);
      renderTask?.cancel();
      releaseCanvas(canvasRef.current);
      Promise.resolve(renderTask?.promise)
        .catch(() => {})
        .finally(() => page?.cleanup());
    };
  }, [isCurrent, pdfDoc, pageNum]);

  return (
    <div className="thumbnail-render-host">
      <canvas
        ref={canvasRef}
        style={{ display: 'block', maxWidth: '100px', height: 'auto' }}
      />
    </div>
  );
}

function OutlineList({ outline, onGoToPage, pdfDoc }) {
  if (!outline || outline.length === 0) {
    return <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: '20px' }}>Không có mục lục</div>;
  }

  const handleDest = async (dest) => {
    if (!dest || !pdfDoc) return;
    try {
      let destArray = dest;
      if (typeof dest === 'string') {
        destArray = await pdfDoc.getDestination(dest);
      }
      if (destArray && destArray[0]) {
        const pageIndex = await pdfDoc.getPageIndex(destArray[0]);
        onGoToPage(pageIndex + 1);
      }
    } catch(e) { console.error(e); }
  };

  const renderItems = (items, level = 0) => {
    return items.map((item, idx) => (
      <div key={idx} style={{ paddingLeft: `${level * 12}px` }}>
        <div className="outline-item" onClick={() => handleDest(item.dest)}>
          {item.title}
        </div>
        {item.items && item.items.length > 0 && renderItems(item.items, level + 1)}
      </div>
    ));
  };

  return <div>{renderItems(outline)}</div>;
}

function BookmarksList({ bookmarks, onGoToPage, onToggleBookmark, currentPage }) {
  return (
    <div>
      <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'center' }}>
        <button 
          className="open-file-btn" 
          style={{ padding: '8px 16px', fontSize: '13px', marginTop: 0 }}
          onClick={() => onToggleBookmark(currentPage)}
        >
          {bookmarks.includes(currentPage) ? 'Bỏ đánh dấu trang này' : 'Đánh dấu trang hiện tại'}
        </button>
      </div>
      
      {bookmarks.length === 0 ? (
        <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Chưa có trang nào được đánh dấu</div>
      ) : (
        [...bookmarks].sort((a,b)=>a-b).map(b => (
          <div key={b} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
            <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => onGoToPage(b)}>
              Trang {b}
            </div>
            <button className="toolbar-btn" style={{ width: '28px', height: '28px' }} onClick={() => onToggleBookmark(b)}>
              <Trash2 size={14} color="#ef4444" />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
