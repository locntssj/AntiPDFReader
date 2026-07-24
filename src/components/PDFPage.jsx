import React, { useRef, useEffect, useMemo, useState } from 'react';
import { TextLayer } from 'pdfjs-dist';
import { releaseCanvas, schedulePdfRender } from '../utils/pdfRenderQueue';

const FALLBACK_PAGE_SIZE = { width: 600, height: 800 };

function normalizedRotation(rotation) {
  return ((rotation % 360) + 360) % 360;
}

function getPageLayout(pageSize, zoom, rotation, availableWidth, availableHeight, viewMode) {
  const base = pageSize || FALLBACK_PAGE_SIZE;
  const rotate = normalizedRotation(rotation);
  const rotatedSize = rotate === 90 || rotate === 270
    ? { width: base.height, height: base.width }
    : base;
  let scale = 1;

  if (zoom === 'fit-width') {
    const targetWidth = viewMode === 'two-page'
      ? Math.max(280, (availableWidth - 88) / 2)
      : Math.max(320, availableWidth - 56);
    scale = targetWidth / rotatedSize.width;
  } else if (zoom === 'fit-page') {
    const targetWidth = viewMode === 'two-page'
      ? Math.max(280, (availableWidth - 88) / 2)
      : Math.max(320, availableWidth - 56);
    scale = Math.min(
      targetWidth / rotatedSize.width,
      Math.max(320, availableHeight - 48) / rotatedSize.height
    );
  } else if (typeof zoom === 'number' && !isNaN(zoom) && zoom > 0) {
    scale = zoom;
  }

  if (isNaN(scale) || scale <= 0) scale = 1;

  return {
    scale,
    width: rotatedSize.width * scale,
    height: rotatedSize.height * scale
  };
}

export default function PDFPage({
  pageNum, pdfDoc, zoom, rotation, isVisible, searchHighlights,
  availableWidth = 800, availableHeight = 900, viewMode = 'continuous',
  renderPriority = 0
}) {
  const canvasRef = useRef(null);
  const textLayerRef = useRef(null);
  const renderTaskRef = useRef(null);
  const pageRef = useRef(null);
  const [pageSize, setPageSize] = useState(null);
  const [renderError, setRenderError] = useState(null);
  const [isRendering, setIsRendering] = useState(false);
  const [hasRenderedCanvas, setHasRenderedCanvas] = useState(false);
  const layout = useMemo(
    () => getPageLayout(pageSize, zoom, rotation, availableWidth, availableHeight, viewMode),
    [pageSize, zoom, rotation, availableWidth, availableHeight, viewMode]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasRenderedCanvas) return;
    canvas.style.width = `${layout.width}px`;
    canvas.style.height = `${layout.height}px`;
  }, [hasRenderedCanvas, layout.width, layout.height]);

  useEffect(() => {
    let active = true;
    if (!isVisible || !pdfDoc) return;

    const renderPage = async () => {
      let page = null;
      let renderCanvas = null;
      try {
        setIsRendering(true);
        page = await pdfDoc.getPage(pageNum);
        if (!active) return;
        pageRef.current = page;
        setRenderError(null);

        const naturalViewport = page.getViewport({ scale: 1, rotation: 0 });
        const naturalSize = {
          width: naturalViewport.width,
          height: naturalViewport.height
        };
        setPageSize(previous => (
          previous?.width === naturalSize.width && previous?.height === naturalSize.height
            ? previous
            : naturalSize
        ));
        const pageLayout = getPageLayout(
          naturalSize,
          zoom,
          rotation,
          availableWidth,
          availableHeight,
          viewMode
        );

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: pageLayout.scale * dpr, rotation });
        const cssViewport = page.getViewport({ scale: pageLayout.scale, rotation });

        const canvas = canvasRef.current;
        if (!canvas) return;

        renderCanvas = document.createElement('canvas');
        renderCanvas.height = Math.ceil(viewport.height);
        renderCanvas.width = Math.ceil(viewport.width);
        const context = renderCanvas.getContext('2d', { alpha: false });
        if (!context) return;
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, renderCanvas.width, renderCanvas.height);

        // Cancel previous render task synchronously
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch (e) {
            // Ignore cancellation errors
          }
          renderTaskRef.current = null;
        }

        const renderContext = {
          canvasContext: context,
          viewport: viewport
        };

        const task = schedulePdfRender(
          () => page.render(renderContext),
          renderPriority
        );
        renderTaskRef.current = task;
        await task.promise;
        renderTaskRef.current = null;

        if (!active) return;

        canvas.height = renderCanvas.height;
        canvas.width = renderCanvas.width;
        canvas.style.width = `${cssViewport.width}px`;
        canvas.style.height = `${cssViewport.height}px`;
        const visibleContext = canvas.getContext('2d', { alpha: false });
        if (!visibleContext) return;
        visibleContext.drawImage(renderCanvas, 0, 0);
        setHasRenderedCanvas(true);

        // Render TextLayer safely
        const textLayerDiv = textLayerRef.current;
        if (textLayerDiv) {
          textLayerDiv.innerHTML = ''; // clear
          try {
            const textContent = await page.getTextContent();
            if (!active) return;
            
            if (textContent.items.length > 0) {
              const textLayer = new TextLayer({
                textContentSource: textContent,
                container: textLayerDiv,
                viewport: cssViewport,
              });
              await textLayer.render();
            }
          } catch (textErr) {
            console.warn(`TextLayer error on page ${pageNum}:`, textErr);
          }
        }

      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error(`Page ${pageNum} render error:`, err);
          if (active) setRenderError('Không thể giải mã ảnh của trang này');
        }
      } finally {
        releaseCanvas(renderCanvas);
        if (active) setIsRendering(false);
        if (pageRef.current === page) {
          pageRef.current = null;
        }
        page?.cleanup();
      }
    };

    renderPage();

    return () => {
      active = false;
      const task = renderTaskRef.current;
      if (task) {
        try {
          task.cancel();
        } catch (e) {}
        renderTaskRef.current = null;
        const page = pageRef.current;
        pageRef.current = null;
        Promise.resolve(task.promise)
          .catch(() => {})
          .finally(() => page?.cleanup());
      }
    };
  }, [
    pdfDoc, pageNum, zoom, rotation, isVisible, availableWidth,
    availableHeight, viewMode, renderPriority
  ]);

  useEffect(() => {
    if (isVisible) return;
    const task = renderTaskRef.current;
    renderTaskRef.current = null;
    task?.cancel();
    releaseCanvas(canvasRef.current);
    setHasRenderedCanvas(false);
    setIsRendering(false);
    if (textLayerRef.current) textLayerRef.current.innerHTML = '';
    const page = pageRef.current;
    pageRef.current = null;
    Promise.resolve(task?.promise)
      .catch(() => {})
      .finally(() => page?.cleanup());
  }, [isVisible]);

  useEffect(() => () => {
    const task = renderTaskRef.current;
    renderTaskRef.current = null;
    task?.cancel();
    releaseCanvas(canvasRef.current);
    setHasRenderedCanvas(false);
    setIsRendering(false);
    if (textLayerRef.current) textLayerRef.current.innerHTML = '';
    const page = pageRef.current;
    pageRef.current = null;
    Promise.resolve(task?.promise)
      .catch(() => {})
      .finally(() => page?.cleanup());
  }, []);

  return (
    <div 
      className="pdf-page-container animate-fade-in"
      data-pdf-page={pageNum}
      style={{ width: layout.width, height: layout.height }}
    >
      <canvas
        ref={canvasRef}
        className="pdf-render-canvas"
        style={{
          display: 'block',
          opacity: hasRenderedCanvas ? 1 : 0,
          width: hasRenderedCanvas ? undefined : layout.width,
          height: hasRenderedCanvas ? undefined : layout.height
        }}
      />
      {isRendering && !hasRenderedCanvas && <div className="pdf-page-loading" />}
      <div 
        className="textLayer" 
        ref={textLayerRef} 
        style={{ width: layout.width, height: layout.height }} 
      />
      {renderError && <div className="pdf-page-error">{renderError}</div>}
      
      {/* Search Highlight Overlay */}
       {searchHighlights && searchHighlights.map((hl, i) => {
         const normalizedRotation = ((rotation % 360) + 360) % 360;
         let box = { x: hl.x, y: hl.y, width: hl.width, height: hl.height };
         if (normalizedRotation === 90) {
           box = { x: 1 - hl.y - hl.height, y: hl.x, width: hl.height, height: hl.width };
         } else if (normalizedRotation === 180) {
           box = { x: 1 - hl.x - hl.width, y: 1 - hl.y - hl.height, width: hl.width, height: hl.height };
         } else if (normalizedRotation === 270) {
           box = { x: hl.y, y: 1 - hl.x - hl.width, width: hl.height, height: hl.width };
         }
         return (
         <div 
           key={i} 
           className={`highlight ${hl.isActive ? 'active' : ''}`}
           style={{
             left: `${box.x * 100}%`,
             top: `${box.y * 100}%`,
             width: `${box.width * 100}%`,
             height: `${box.height * 100}%`
           }}
         />
         );
       })}
    </div>
  );
}
