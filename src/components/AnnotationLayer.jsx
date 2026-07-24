import React, { useEffect, useMemo, useRef, useState } from 'react';

function denormalizeAnnotation(annotation, width, height) {
  if (!annotation.normalized || !width || !height) return { ...annotation };
  const next = { ...annotation, normalized: false };
  if (annotation.points) {
    next.points = annotation.points.map(point => ({ x: point.x * width, y: point.y * height }));
  } else {
    next.startX = annotation.startX * width;
    next.startY = annotation.startY * height;
    if (annotation.endX !== undefined) {
      next.endX = annotation.endX * width;
      next.endY = annotation.endY * height;
    }
  }
  return next;
}

function normalizeAnnotation(annotation, width, height) {
  if (!width || !height) return annotation;
  const next = { ...annotation, normalized: true };
  if (annotation.points) {
    next.points = annotation.points.map(point => ({ x: point.x / width, y: point.y / height }));
  } else {
    next.startX = annotation.startX / width;
    next.startY = annotation.startY / height;
    if (annotation.endX !== undefined) {
      next.endX = annotation.endX / width;
      next.endY = annotation.endY / height;
    }
  }
  return next;
}

export default function AnnotationLayer({
  pageNum, mode, tool, penColor, penWidth, textFont, textAlign,
  annotations: storedAnnotations, onAnnotationChange: saveAnnotations
}) {
  const canvasRef = useRef(null);
  const inputRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  
  const [isDrawingLocal, setIsDrawingLocal] = useState(false);
  const [currentAnnotation, setCurrentAnnotation] = useState(null);
  const [activeTextInput, setActiveTextInput] = useState(null);
  
  // Selection state
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [dragAction, setDragAction] = useState(null); // 'move', 'resize-tl', 'resize-tr', 'resize-bl', 'resize-br'
  const [dragStart, setDragStart] = useState(null);
  const [originalAnnotation, setOriginalAnnotation] = useState(null);
  const textStyleRef = useRef({ penColor, penWidth, textFont, textAlign });
  const annotations = useMemo(
    () => storedAnnotations.map(annotation => denormalizeAnnotation(annotation, canvasSize.width, canvasSize.height)),
    [storedAnnotations, canvasSize]
  );
  const onAnnotationChange = next => {
    saveAnnotations(next.map(annotation => normalizeAnnotation(annotation, canvasSize.width, canvasSize.height)));
  };

  useEffect(() => {
    const previous = textStyleRef.current;
    const changed = previous.penColor !== penColor
      || previous.penWidth !== penWidth
      || previous.textFont !== textFont
      || previous.textAlign !== textAlign;
    textStyleRef.current = { penColor, penWidth, textFont, textAlign };
    if (!changed || selectedIndex === null || dragAction || activeTextInput) return;
    const selected = annotations[selectedIndex];
    if (!selected || selected.tool !== 'text') return;
    const next = [...annotations];
    next[selectedIndex] = {
      ...selected,
      color: penColor,
      width: penWidth,
      font: textFont,
      align: textAlign
    };
    onAnnotationChange(next);
  }, [
    activeTextInput, annotations, dragAction, penColor, penWidth,
    selectedIndex, textAlign, textFont
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent) return;
    const updateSize = () => {
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      setCanvasSize(previous => (
        previous.width === width && previous.height === height ? previous : { width, height }
      ));
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [pageNum]);

  useEffect(() => {
    if (tool !== 'select') {
      setSelectedIndex(null);
    }
  }, [tool]);

  useEffect(() => {
    if (activeTextInput && inputRef.current) {
      const timer = setTimeout(() => {
        if (inputRef.current) inputRef.current.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [activeTextInput]);

  const getAnnotationBounds = (ann) => {
    if (ann.tool === 'text') {
      const h = (ann.width || 4) * 4;
      // Make width estimation more generous
      const w = Math.max(50, ((ann.text || '').length * h) * 0.7);
      let lx = ann.startX;
      if (ann.align === 'center') lx -= w / 2;
      if (ann.align === 'right') lx -= w;
      return { minX: lx, minY: ann.startY, maxX: lx + w, maxY: ann.startY + h * 1.2 };
    }
    if (ann.tool === 'pen' || ann.tool === 'highlighter') {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      if (ann.points && ann.points.length > 0) {
        ann.points.forEach(p => {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        });
      } else {
        return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      }
      return { minX, minY, maxX, maxY };
    }
    const minX = Math.min(ann.startX, ann.endX);
    const maxX = Math.max(ann.startX, ann.endX);
    const minY = Math.min(ann.startY, ann.endY);
    const maxY = Math.max(ann.startY, ann.endY);
    return { minX, minY, maxX, maxY };
  };

  const drawShape = (ctx, ann) => {
    if (ann.tool === 'text') {
      ctx.font = `${(ann.width || 4) * 4}px ${ann.font || 'Inter'}, sans-serif`;
      ctx.fillStyle = ann.color;
      ctx.textBaseline = 'top';
      ctx.textAlign = ann.align || 'left';
      ctx.globalAlpha = 1.0;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillText(ann.text, ann.startX, ann.startY);
      return;
    }

    ctx.beginPath();
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = ann.width || 4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    
    if (ann.tool === 'highlighter') {
      ctx.globalAlpha = 0.4;
      ctx.globalCompositeOperation = 'multiply';
    } else {
      ctx.globalAlpha = 1.0;
      ctx.globalCompositeOperation = 'source-over';
    }

    if (ann.tool === 'pen' || ann.tool === 'highlighter') {
      if (ann.points && ann.points.length > 0) {
        ann.points.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
      }
    } else if (ann.tool === 'rect') {
      const { startX, startY, endX, endY } = ann;
      ctx.rect(startX, startY, endX - startX, endY - startY);
      ctx.stroke();
    } else if (ann.tool === 'circle') {
      const { startX, startY, endX, endY } = ann;
      const radiusX = Math.abs(endX - startX) / 2;
      const radiusY = Math.abs(endY - startY) / 2;
      const centerX = Math.min(startX, endX) + radiusX;
      const centerY = Math.min(startY, endY) + radiusY;
      ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
      ctx.stroke();
    } else if (ann.tool === 'arrow') {
      const { startX, startY, endX, endY } = ann;
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      const headlen = 15 + (ann.width || 4); 
      const angle = Math.atan2(endY - startY, endX - startX);
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - headlen * Math.cos(angle - Math.PI / 6), endY - headlen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - headlen * Math.cos(angle + Math.PI / 6), endY - headlen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
    
    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = 'source-over';
  };

  const drawSelectionBox = (ctx, ann) => {
    const b = getAnnotationBounds(ann);
    const pad = 6;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(b.minX - pad, b.minY - pad, b.maxX - b.minX + pad * 2, b.maxY - b.minY + pad * 2);
    ctx.setLineDash([]);
    
    // Draw handles
    const handleSize = 8;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5;
    
    const drawHandle = (x, y) => {
      ctx.fillRect(x - handleSize/2, y - handleSize/2, handleSize, handleSize);
      ctx.strokeRect(x - handleSize/2, y - handleSize/2, handleSize, handleSize);
    };
    
    drawHandle(b.minX - pad, b.minY - pad); // TL
    drawHandle(b.maxX + pad, b.minY - pad); // TR
    drawHandle(b.minX - pad, b.maxY + pad); // BL
    drawHandle(b.maxX + pad, b.maxY + pad); // BR
  };

  const redraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (canvas.width !== parent.clientWidth || canvas.height !== parent.clientHeight) {
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
    }
    
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    annotations.forEach((ann, idx) => {
      // If currently modifying this annotation, don't draw the original (draw currentAnnotation instead)
      if (idx !== selectedIndex || dragAction === null) {
        drawShape(ctx, ann);
      }
    });
    
    if (currentAnnotation) {
      drawShape(ctx, currentAnnotation);
    }
    
    if (selectedIndex !== null && annotations[selectedIndex] && !dragAction && !currentAnnotation) {
      drawSelectionBox(ctx, annotations[selectedIndex]);
    }
  };

  useEffect(() => {
    redraw();
  }, [annotations, currentAnnotation, mode, activeTextInput, selectedIndex, dragAction, canvasSize]);

  function pointToSegmentDistance(px, py, ax, ay, bx, by) {
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    if (l2 === 0) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2;
    t = Math.max(0, Math.min(1, t));
    const projX = ax + t * (bx - ax);
    const projY = ay + t * (by - ay);
    return Math.hypot(px - projX, py - projY);
  }

  const isHit = (x, y, ann) => {
    let threshold = (ann.width || 4) / 2 + 5;
    if (ann.tool === 'text') threshold += 15; // Make text much easier to click

    const b = getAnnotationBounds(ann);
    if (x >= b.minX - threshold && x <= b.maxX + threshold && y >= b.minY - threshold && y <= b.maxY + threshold) {
      if (ann.tool === 'rect' || ann.tool === 'text') return true;
      if (ann.tool === 'circle') {
        const rx = Math.abs(ann.endX - ann.startX) / 2;
        const ry = Math.abs(ann.endY - ann.startY) / 2;
        const cx = Math.min(ann.startX, ann.endX) + rx;
        const cy = Math.min(ann.startY, ann.endY) + ry;
        if (rx === 0 || ry === 0) return false;
        const normDist = Math.sqrt(((x - cx)/rx)**2 + ((y - cy)/ry)**2); 
        const actualDist = Math.abs(normDist - 1) * ((rx + ry) / 2);
        return actualDist < threshold;
      }
      if (ann.tool === 'arrow') {
        return pointToSegmentDistance(x, y, ann.startX, ann.startY, ann.endX, ann.endY) < threshold + 10;
      }
      if (ann.tool === 'pen' || ann.tool === 'highlighter') {
        if (!ann.points || ann.points.length < 2) return true;
        for (let i = 0; i < ann.points.length - 1; i++) {
          if (pointToSegmentDistance(x, y, ann.points[i].x, ann.points[i].y, ann.points[i+1].x, ann.points[i+1].y) < threshold) return true;
        }
      }
    }
    return false;
  };

  const getResizeHandleHit = (x, y, ann) => {
    const b = getAnnotationBounds(ann);
    const pad = 6;
    const hs = 10; // hit threshold for handle
    const hit = (hx, hy) => Math.abs(x - hx) < hs && Math.abs(y - hy) < hs;
    if (hit(b.minX - pad, b.minY - pad)) return 'resize-tl';
    if (hit(b.maxX + pad, b.minY - pad)) return 'resize-tr';
    if (hit(b.minX - pad, b.maxY + pad)) return 'resize-bl';
    if (hit(b.maxX + pad, b.maxY + pad)) return 'resize-br';
    return null;
  };

  const findHitAnnotationIndex = (x, y, predicate = () => true) => {
    for (let i = annotations.length - 1; i >= 0; i -= 1) {
      if (predicate(annotations[i]) && isHit(x, y, annotations[i])) return i;
    }
    return -1;
  };

  const beginEditTextAnnotation = index => {
    const ann = annotations[index];
    if (!ann || ann.tool !== 'text') return false;
    setSelectedIndex(index);
    setActiveTextInput({
      x: ann.startX,
      y: ann.startY,
      text: ann.text || '',
      editIndex: index,
      color: ann.color || penColor,
      width: ann.width || penWidth,
      font: ann.font || textFont,
      align: ann.align || textAlign
    });
    return true;
  };

  const startDrawing = (e) => {
    if (mode === 'off' && !activeTextInput) return;
    
    if (mode === 'text' && tool === 'text') {
      e.preventDefault();
    }

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activeTextInput) {
      commitTextAnnotation();
      return;
    }

    const editableTextIndex = findHitAnnotationIndex(x, y, ann => ann.tool === 'text');
    if (mode === 'text' && tool === 'text' && editableTextIndex >= 0) {
      if (e.detail >= 2) {
        beginEditTextAnnotation(editableTextIndex);
        return;
      }
      setSelectedIndex(editableTextIndex);
      setDragAction('move');
      setDragStart({ x, y });
      setOriginalAnnotation(JSON.parse(JSON.stringify(annotations[editableTextIndex])));
      setCurrentAnnotation(JSON.parse(JSON.stringify(annotations[editableTextIndex])));
      setIsDrawingLocal(true);
      return;
    }

    if (tool === 'select') {
      if (selectedIndex !== null) {
        const ann = annotations[selectedIndex];
        if (e.detail >= 2 && isHit(x, y, ann) && beginEditTextAnnotation(selectedIndex)) return;
        const handle = getResizeHandleHit(x, y, ann);
        if (handle) {
          setDragAction(handle);
          setDragStart({ x, y });
          setOriginalAnnotation(JSON.parse(JSON.stringify(ann))); // deep copy
          setCurrentAnnotation(JSON.parse(JSON.stringify(ann)));
          setIsDrawingLocal(true);
          return;
        }
        if (isHit(x, y, ann)) {
          setDragAction('move');
          setDragStart({ x, y });
          setOriginalAnnotation(JSON.parse(JSON.stringify(ann)));
          setCurrentAnnotation(JSON.parse(JSON.stringify(ann)));
          setIsDrawingLocal(true);
          return;
        }
      }
      // Check if clicking another annotation
      const hitIndex = findHitAnnotationIndex(x, y);
      if (hitIndex >= 0) {
        if (e.detail >= 2 && beginEditTextAnnotation(hitIndex)) return;
        setSelectedIndex(hitIndex);
        setDragAction('move');
        setDragStart({ x, y });
        setOriginalAnnotation(JSON.parse(JSON.stringify(annotations[hitIndex])));
        setCurrentAnnotation(JSON.parse(JSON.stringify(annotations[hitIndex])));
        setIsDrawingLocal(true);
        return;
      }
      setSelectedIndex(null);
      return;
    }

    if (mode === 'text' && tool === 'text') {
      if (activeTextInput) {
        commitTextAnnotation();
      } else {
        setActiveTextInput({ x, y, text: '' });
      }
      return;
    }

    if (mode !== 'draw') return;

    setIsDrawingLocal(true);
    
    if (tool === 'eraser') {
      const newAnns = annotations.filter(ann => !isHit(x, y, ann));
      if (newAnns.length !== annotations.length) {
        onAnnotationChange(newAnns);
      }
      return;
    }

    if (tool === 'pen' || tool === 'highlighter') {
      setCurrentAnnotation({ tool, color: penColor, width: tool === 'highlighter' ? penWidth * 3 : penWidth, points: [{ x, y }] });
    } else {
      setCurrentAnnotation({ tool, color: penColor, width: penWidth, startX: x, startY: y, endX: x, endY: y });
    }
  };

  const draw = (e) => {
    if (!isDrawingLocal) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    if (dragAction && originalAnnotation) {
      const dx = x - dragStart.x;
      const dy = y - dragStart.y;
      
      const newAnn = JSON.parse(JSON.stringify(originalAnnotation));
      
      if (dragAction === 'move') {
        if (newAnn.points) {
          newAnn.points.forEach(p => { p.x += dx; p.y += dy; });
        } else {
          newAnn.startX += dx;
          newAnn.startY += dy;
          if (newAnn.endX !== undefined) {
            newAnn.endX += dx;
            newAnn.endY += dy;
          }
        }
      } else if (dragAction.startsWith('resize')) {
        const b = getAnnotationBounds(originalAnnotation);
        let newMinX = b.minX;
        let newMinY = b.minY;
        let newMaxX = b.maxX;
        let newMaxY = b.maxY;
        
        if (dragAction === 'resize-tl') { newMinX = x; newMinY = y; }
        if (dragAction === 'resize-tr') { newMaxX = x; newMinY = y; }
        if (dragAction === 'resize-bl') { newMinX = x; newMaxY = y; }
        if (dragAction === 'resize-br') { newMaxX = x; newMaxY = y; }
        
        if (newMinX > newMaxX) { let t = newMinX; newMinX = newMaxX; newMaxX = t; }
        if (newMinY > newMaxY) { let t = newMinY; newMinY = newMaxY; newMaxY = t; }
        
        const oldW = Math.max(1, b.maxX - b.minX);
        const oldH = Math.max(1, b.maxY - b.minY);
        const newW = Math.max(1, newMaxX - newMinX);
        const newH = Math.max(1, newMaxY - newMinY);
        const scaleX = newW / oldW;
        const scaleY = newH / oldH;
        
        if (newAnn.tool === 'text') {
          const ratio = Math.max(0.2, newW / oldW);
          newAnn.width = Math.max(1, newAnn.width * ratio);
          newAnn.startX = newMinX;
          if (newAnn.align === 'center') newAnn.startX = newMinX + newW / 2;
          if (newAnn.align === 'right') newAnn.startX = newMaxX;
          newAnn.startY = newMinY;
        } else if (newAnn.points) {
          newAnn.points.forEach(p => {
            p.x = newMinX + (p.x - b.minX) * scaleX;
            p.y = newMinY + (p.y - b.minY) * scaleY;
          });
        } else {
          // rect, circle, arrow
          newAnn.startX = newMinX + (originalAnnotation.startX - b.minX) * scaleX;
          newAnn.startY = newMinY + (originalAnnotation.startY - b.minY) * scaleY;
          newAnn.endX = newMinX + (originalAnnotation.endX - b.minX) * scaleX;
          newAnn.endY = newMinY + (originalAnnotation.endY - b.minY) * scaleY;
        }
      }
      
      setCurrentAnnotation(newAnn);
      return;
    }

    if (mode !== 'draw') return;
    
    if (tool === 'eraser') {
      const newAnns = annotations.filter(ann => !isHit(x, y, ann));
      if (newAnns.length !== annotations.length) {
        onAnnotationChange(newAnns);
      }
      return;
    }
    
    if (!currentAnnotation) return;

    if (tool === 'pen' || tool === 'highlighter') {
      setCurrentAnnotation(prev => ({
        ...prev,
        points: [...prev.points, { x, y }]
      }));
    } else {
      setCurrentAnnotation(prev => ({
        ...prev,
        endX: x,
        endY: y
      }));
    }
  };

  const endDrawing = () => {
    if (!isDrawingLocal) return;
    setIsDrawingLocal(false);
    
    if (dragAction && currentAnnotation) {
      const newAnns = [...annotations];
      newAnns[selectedIndex] = currentAnnotation;
      onAnnotationChange(newAnns);
      setDragAction(null);
      setCurrentAnnotation(null);
      setOriginalAnnotation(null);
      return;
    }

    if (mode !== 'draw') return;
    if (tool === 'eraser') return;
    if (currentAnnotation) {
      onAnnotationChange([...annotations, currentAnnotation]);
    }
    setCurrentAnnotation(null);
  };

  const commitTextAnnotation = () => {
    if (activeTextInput && activeTextInput.text.trim()) {
      const textAnnotation = {
        tool: 'text',
        text: activeTextInput.text,
        color: activeTextInput.color || penColor,
        width: activeTextInput.width || penWidth,
        font: activeTextInput.font || textFont,
        align: activeTextInput.align || textAlign,
        startX: activeTextInput.x,
        startY: activeTextInput.y
      };
      if (Number.isInteger(activeTextInput.editIndex)) {
        const next = [...annotations];
        next[activeTextInput.editIndex] = {
          ...annotations[activeTextInput.editIndex],
          ...textAnnotation
        };
        onAnnotationChange(next);
        setSelectedIndex(activeTextInput.editIndex);
      } else {
        onAnnotationChange([...annotations, textAnnotation]);
        setSelectedIndex(annotations.length);
      }
    }
    setActiveTextInput(null);
  };

  const cursorStyle = () => {
    if (tool === 'select') {
      if (dragAction) return 'grabbing';
      if (selectedIndex !== null) return 'grab';
      return 'default';
    }
    if (mode === 'text') return 'text';
    if (mode === 'draw') return 'crosshair';
    return 'default';
  };

  return (
    <>
      <canvas 
        ref={canvasRef}
        className={`annotation-canvas ${mode !== 'off' ? 'drawing' : ''}`}
        onMouseDown={startDrawing}
        onMouseMove={draw}
        onMouseUp={endDrawing}
        onMouseLeave={endDrawing}
        style={{ cursor: cursorStyle() }}
      />
      {activeTextInput && (
        <input 
          ref={inputRef}
          type="text"
          value={activeTextInput.text}
          onChange={e => setActiveTextInput(prev => ({...prev, text: e.target.value}))}
          onBlur={commitTextAnnotation}
          onKeyDown={e => {
            if (e.key === 'Enter') commitTextAnnotation();
            if (e.key === 'Escape') setActiveTextInput(null);
            e.stopPropagation(); 
          }}
          placeholder="Nhập chữ..."
          style={{
            position: 'absolute',
            left: activeTextInput.x,
            top: activeTextInput.y,
            transform: activeTextInput.align === 'center' ? 'translateX(-50%)' : activeTextInput.align === 'right' ? 'translateX(-100%)' : 'none',
            fontSize: `${(activeTextInput.width || penWidth) * 4}px`,
            color: activeTextInput.color || penColor,
            background: 'rgba(255, 255, 255, 0.8)',
            border: '2px solid var(--accent-blue)',
            borderRadius: '4px',
            outline: 'none',
            fontFamily: `${activeTextInput.font || textFont}, sans-serif`,
            textAlign: activeTextInput.align || textAlign,
            zIndex: 100,
            padding: '2px 4px',
            minWidth: '150px'
          }}
        />
      )}
    </>
  );
}
