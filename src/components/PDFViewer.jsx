import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileInput, Trash2 } from 'lucide-react';
import AnnotationLayer from './AnnotationLayer';
import PDFPage from './PDFPage';
import SnapshotTool from './SnapshotTool';

function getBufferedPages(intersectingPages, currentPage, totalPages) {
  const buffered = new Set([currentPage]);
  for (const page of intersectingPages) {
    buffered.add(page);
    if (page > 1) buffered.add(page - 1);
    if (page < totalPages) buffered.add(page + 1);
  }
  return buffered;
}

async function captureRegion(container, region) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(region.width * dpr));
  output.height = Math.max(1, Math.round(region.height * dpr));
  const context = output.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, output.width, output.height);

  const containerRect = container.getBoundingClientRect();
  const shells = container.querySelectorAll('.pdf-page-shell');

  for (const shell of shells) {
    const shellRect = shell.getBoundingClientRect();
    const pageX = shellRect.left - containerRect.left + container.scrollLeft;
    const pageY = shellRect.top - containerRect.top + container.scrollTop;
    const left = Math.max(region.x, pageX);
    const top = Math.max(region.y, pageY);
    const right = Math.min(region.x + region.width, pageX + shellRect.width);
    const bottom = Math.min(region.y + region.height, pageY + shellRect.height);
    if (right <= left || bottom <= top) continue;

    const cssSource = {
      x: left - pageX,
      y: top - pageY,
      width: right - left,
      height: bottom - top
    };
    const destination = {
      x: (left - region.x) * dpr,
      y: (top - region.y) * dpr,
      width: (right - left) * dpr,
      height: (bottom - top) * dpr
    };

    for (const canvas of shell.querySelectorAll('canvas')) {
      if (!canvas.width || !canvas.height) continue;
      const scaleX = canvas.width / shellRect.width;
      const scaleY = canvas.height / shellRect.height;
      context.drawImage(
        canvas,
        cssSource.x * scaleX,
        cssSource.y * scaleY,
        cssSource.width * scaleX,
        cssSource.height * scaleY,
        destination.x,
        destination.y,
        destination.width,
        destination.height
      );
    }
  }

  const createBlob = (type, quality) => new Promise((resolve, reject) => {
    output.toBlob(
      blob => blob ? resolve(blob) : reject(new Error(`Không thể tạo ảnh ${type}`)),
      type,
      quality
    );
  });

  const [pngBlob, jpegBlob] = await Promise.all([
    createBlob('image/png'),
    createBlob('image/jpeg', 0.92)
  ]);

  return { canvas: output, pngBlob, jpegBlob };
}

export default function PDFViewer({
  pdfDoc, totalPages, currentPage, zoom, rotation, viewMode,
  onPageChange, searchResults, activeSearchIndex,
  annotations, onAnnotationAdd, annotationMode, annotationTool, penColor, penWidth,
  textFont, textAlign, snapshotMode, onSnapshotCapture, onSnapshotDeactivate,
  onDeletePage, onInsertPages, editBusy
}) {
  const containerRef = useRef(null);
  const pageRefs = useRef(new Map());
  const [visiblePages, setVisiblePages] = useState(new Set([currentPage]));
  const [viewportSize, setViewportSize] = useState({ width: 900, height: 700 });
  const [contextMenu, setContextMenu] = useState(null);
  const suppressScrollRef = useRef(false);
  const programmaticPageRef = useRef(null);
  const scrollDrivenPageRef = useRef(null);
  const intersectingPagesRef = useRef(new Set());

  const pages = useMemo(() => {
    if (viewMode === 'single') return [currentPage];
    if (viewMode === 'two-page') {
      if (currentPage === 1) return [1];
      const first = currentPage % 2 === 0 ? currentPage : currentPage - 1;
      return [first, first + 1].filter(page => page <= totalPages);
    }
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }, [currentPage, totalPages, viewMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const update = () => setViewportSize({
      width: container.clientWidth,
      height: container.clientHeight
    });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    intersectingPagesRef.current.clear();
    setVisiblePages(new Set([currentPage]));
  }, [pdfDoc, viewMode]);

  useEffect(() => {
    if (viewMode !== 'continuous') return;
    setVisiblePages(getBufferedPages(
      intersectingPagesRef.current,
      currentPage,
      totalPages
    ));
  }, [currentPage, totalPages, viewMode]);

  useEffect(() => {
    if (viewMode !== 'continuous') return;
    if (scrollDrivenPageRef.current === currentPage) {
      scrollDrivenPageRef.current = null;
      return;
    }
    const element = pageRefs.current.get(currentPage);
    if (!element) return;
    suppressScrollRef.current = true;
    programmaticPageRef.current = currentPage;
    const container = containerRef.current;
    if (container) {
      const containerTop = container.getBoundingClientRect().top;
      const elementTop = element.getBoundingClientRect().top;
      const previousScrollBehavior = container.style.scrollBehavior;
      container.style.scrollBehavior = 'auto';
      container.scrollTop += elementTop - containerTop - 24;
      window.requestAnimationFrame(() => {
        container.style.scrollBehavior = previousScrollBehavior;
      });
    }
    const timer = window.setTimeout(() => {
      suppressScrollRef.current = false;
    }, 200);
    return () => window.clearTimeout(timer);
  }, [currentPage, viewMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || viewMode !== 'continuous') return;
    const clearProgrammaticPage = () => {
      programmaticPageRef.current = null;
      suppressScrollRef.current = false;
    };
    container.addEventListener('wheel', clearProgrammaticPage, { passive: true });
    container.addEventListener('pointerdown', clearProgrammaticPage, { passive: true });
    container.addEventListener('touchstart', clearProgrammaticPage, { passive: true });
    return () => {
      container.removeEventListener('wheel', clearProgrammaticPage);
      container.removeEventListener('pointerdown', clearProgrammaticPage);
      container.removeEventListener('touchstart', clearProgrammaticPage);
    };
  }, [viewMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || viewMode !== 'continuous') return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const page = Number(entry.target.dataset.page);
        if (entry.isIntersecting) {
          intersectingPagesRef.current.add(page);
        } else {
          intersectingPagesRef.current.delete(page);
        }
      }
      setVisiblePages(getBufferedPages(
        intersectingPagesRef.current,
        currentPage,
        totalPages
      ));
    }, { root: container, rootMargin: '60% 0px' });

    for (const element of pageRefs.current.values()) observer.observe(element);
    return () => observer.disconnect();
  }, [pages, totalPages, viewMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || viewMode !== 'continuous') return;
    const onScroll = () => {
      if (suppressScrollRef.current) return;
      if (programmaticPageRef.current) return;
      const center = container.getBoundingClientRect().top + container.clientHeight / 2;
      let nearest = currentPage;
      let distance = Number.POSITIVE_INFINITY;
      for (const [page, element] of pageRefs.current) {
        const rect = element.getBoundingClientRect();
        const candidate = Math.abs(rect.top + rect.height / 2 - center);
        if (candidate < distance) {
          distance = candidate;
          nearest = page;
        }
      }
      if (nearest !== currentPage) {
        scrollDrivenPageRef.current = nearest;
        onPageChange(nearest);
      }
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [currentPage, onPageChange, viewMode]);

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const closeOnEscape = event => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('pointerdown', closeMenu);
    document.addEventListener('keydown', closeOnEscape);
    containerRef.current?.addEventListener('scroll', closeMenu, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', closeMenu);
      document.removeEventListener('keydown', closeOnEscape);
      containerRef.current?.removeEventListener('scroll', closeMenu);
    };
  }, [contextMenu]);

  const highlights = useMemo(() => {
    const byPage = {};
    searchResults.forEach((result, index) => {
      (byPage[result.page] ||= []).push({ ...result, isActive: index === activeSearchIndex });
    });
    return byPage;
  }, [searchResults, activeSearchIndex]);

  const handleCapture = async region => {
    const snapshot = await captureRegion(containerRef.current, region);
    onSnapshotCapture(snapshot);
  };

  return (
    <div className={`pdf-viewer-container view-${viewMode}`} ref={containerRef}>
      <div className={viewMode === 'two-page' ? 'page-spread' : 'page-flow'}>
        {pages.map(pageNum => (
          <div
            className="pdf-page-shell"
            key={pageNum}
            data-page={pageNum}
            onContextMenu={event => {
              event.preventDefault();
              setContextMenu({
                page: pageNum,
                x: Math.min(event.clientX, window.innerWidth - 232),
                y: Math.min(event.clientY, window.innerHeight - 154)
              });
            }}
            ref={element => {
              if (element) pageRefs.current.set(pageNum, element);
              else pageRefs.current.delete(pageNum);
            }}
          >
            <PDFPage
              pageNum={pageNum}
              pdfDoc={pdfDoc}
              zoom={zoom}
              rotation={rotation}
              isVisible={viewMode !== 'continuous' || visiblePages.has(pageNum)}
              searchHighlights={highlights[pageNum] || []}
              availableWidth={viewportSize.width}
              availableHeight={viewportSize.height}
              viewMode={viewMode}
              renderPriority={pageNum === currentPage ? 100 : 80}
            />
            {(viewMode !== 'continuous' || visiblePages.has(pageNum))
              && (annotationMode !== 'off' || annotations[pageNum]?.length > 0) && (
                <AnnotationLayer
                  pageNum={pageNum}
                  mode={annotationMode}
                  tool={annotationTool}
                  penColor={penColor}
                  penWidth={penWidth}
                  textFont={textFont}
                  textAlign={textAlign}
                  annotations={annotations[pageNum] || []}
                  onAnnotationChange={next => onAnnotationAdd(pageNum, next)}
                />
              )}
          </div>
        ))}
      </div>
      {contextMenu && (
        <div
          className="pdf-page-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={event => event.stopPropagation()}
          role="menu"
          aria-label={`Thao tác trang ${contextMenu.page}`}
        >
          <div className="pdf-page-context-title">Trang {contextMenu.page}</div>
          <button
            onClick={() => {
              const page = contextMenu.page;
              setContextMenu(null);
              onInsertPages(page, 'before-current');
            }}
            disabled={editBusy}
          >
            <FileInput size={16} />
            Chèn PDF trước trang này
          </button>
          <button
            onClick={() => {
              const page = contextMenu.page;
              setContextMenu(null);
              onInsertPages(page, 'after-current');
            }}
            disabled={editBusy}
          >
            <FileInput size={16} />
            Chèn PDF sau trang này
          </button>
          <div className="pdf-page-context-divider" />
          <button
            className="danger"
            onClick={() => {
              const page = contextMenu.page;
              setContextMenu(null);
              onDeletePage(page);
            }}
            disabled={editBusy || totalPages <= 1}
          >
            <Trash2 size={16} />
            Xóa trang này
          </button>
        </div>
      )}
      <SnapshotTool
        isActive={snapshotMode}
        onCapture={handleCapture}
        onDeactivate={onSnapshotDeactivate}
        containerRef={containerRef}
      />
    </div>
  );
}
