import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { releaseCanvas, schedulePdfRender } from '../utils/pdfRenderQueue';

function PdfThumbnail({ pdfDoc, pageNumber, large = false }) {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [ratio, setRatio] = useState(0.72);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new IntersectionObserver(entries => {
      setVisible(entries.some(entry => entry.isIntersecting));
    }, { rootMargin: '240px' });
    observer.observe(host);
    return () => observer.disconnect();
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    if (!visible || !pdfDoc) return;
    let active = true;
    let renderTask = null;
    let page = null;

    const render = async () => {
      try {
        page = await pdfDoc.getPage(pageNumber);
        if (!active) return;
        const baseViewport = page.getViewport({ scale: 1 });
        setRatio(baseViewport.width / baseViewport.height);
        const maxWidth = large ? 420 : 118;
        const maxHeight = large ? 540 : 154;
        const scale = Math.min(maxWidth / baseViewport.width, maxHeight / baseViewport.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = `${viewport.width / dpr}px`;
        canvas.style.height = `${viewport.height / dpr}px`;
        renderTask = schedulePdfRender(
          () => page.render({
            canvasContext: canvas.getContext('2d'),
            viewport
          }),
          large ? 20 : 10
        );
        await renderTask.promise;
      } catch (error) {
        if (error?.name !== 'RenderingCancelledException') console.error(error);
      }
    };

    render();
    return () => {
      active = false;
      renderTask?.cancel();
      releaseCanvas(canvasRef.current);
      Promise.resolve(renderTask?.promise)
        .catch(() => {})
        .finally(() => page?.cleanup());
    };
  }, [large, pdfDoc, pageNumber, visible]);

  return (
    <div
      ref={hostRef}
      className={`editor-thumbnail-canvas ${large ? 'large' : ''}`}
      style={{ '--page-ratio': ratio }}
    >
      {visible && <canvas ref={canvasRef} />}
    </div>
  );
}

export function PagePreviewPicker({
  pdfDoc, totalPages, selectedPages, onToggle, disabled, emptyLabel
}) {
  const selected = useMemo(() => new Set(selectedPages), [selectedPages]);
  if (!pdfDoc || !totalPages) {
    return <div className="editor-preview-empty">{emptyLabel || 'Chưa có PDF để xem trước'}</div>;
  }

  return (
    <div className="editor-page-grid">
      {Array.from({ length: totalPages }, (_, index) => index + 1).map(pageNumber => {
        const isSelected = selected.has(pageNumber);
        return (
          <button
            key={pageNumber}
            type="button"
            className={`editor-page-tile ${isSelected ? 'selected' : ''}`}
            aria-pressed={isSelected}
            aria-label={`${isSelected ? 'Bỏ chọn' : 'Chọn'} trang ${pageNumber}`}
            onClick={() => onToggle(pageNumber)}
            disabled={disabled}
          >
            <PdfThumbnail pdfDoc={pdfDoc} pageNumber={pageNumber} large />
            <span className="editor-page-number">{pageNumber}</span>
            <span className="editor-page-check"><Check size={14} /></span>
          </button>
        );
      })}
    </div>
  );
}

export function HeaderFooterPreview({
  pdfDoc, pageNumber, header, footer, alignment, color, fontSize
}) {
  const alignClass = `align-${alignment}`;
  const previewSize = Math.max(8, Math.min(Number(fontSize) || 10, 20));
  const resolve = value => String(value || '')
    .replaceAll('{page}', String(pageNumber))
    .replaceAll('{pages}', '…');

  return (
    <div className="editor-header-footer-preview">
      <div className="editor-preview-page">
        <PdfThumbnail pdfDoc={pdfDoc} pageNumber={pageNumber} large />
        {header && (
          <span className={`editor-preview-header ${alignClass}`} style={{ color, fontSize: previewSize }}>
            {resolve(header)}
          </span>
        )}
        {footer && (
          <span className={`editor-preview-footer ${alignClass}`} style={{ color, fontSize: previewSize }}>
            {resolve(footer)}
          </span>
        )}
      </div>
      <span className="editor-preview-page-label">Trang {pageNumber}</span>
    </div>
  );
}
