import React, { useEffect, useRef, useState } from 'react';

const EDGE_MARGIN = 72;
const MAX_SCROLL_STEP = 28;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getPoint(event, bounds) {
  return {
    x: clamp(event.clientX - bounds.left, 0, bounds.width),
    y: clamp(event.clientY - bounds.top, 0, bounds.height)
  };
}

export default function SnapshotTool({ isActive, onCapture, onDeactivate, containerRef }) {
  const [start, setStart] = useState(null);
  const [end, setEnd] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [scrollPos, setScrollPos] = useState({ left: 0, top: 0 });
  const boundsRef = useRef(null);
  const startRef = useRef(null);
  const endRef = useRef(null);
  const scrollRef = useRef({ left: 0, top: 0 });
  const frameRef = useRef(0);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!isActive) {
      setStart(null);
      setEnd(null);
      setBounds(null);
      setScrollPos({ left: 0, top: 0 });
      boundsRef.current = null;
      startRef.current = null;
      endRef.current = null;
      scrollRef.current = { left: 0, top: 0 };
      draggingRef.current = false;
      cancelAnimationFrame(frameRef.current);
      return;
    }

    const updateBounds = () => {
      const nextBounds = containerRef.current?.getBoundingClientRect() || null;
      const container = containerRef.current;
      boundsRef.current = nextBounds;
      setBounds(nextBounds);
      if (container) {
        const nextScroll = { left: container.scrollLeft, top: container.scrollTop };
        scrollRef.current = nextScroll;
        setScrollPos(nextScroll);
      }
    };

    updateBounds();
    const container = containerRef.current;
    window.addEventListener('resize', updateBounds);
    container?.addEventListener('scroll', updateBounds, { passive: true });
    return () => {
      window.removeEventListener('resize', updateBounds);
      container?.removeEventListener('scroll', updateBounds);
    };
  }, [containerRef, isActive]);

  useEffect(() => {
    if (!isActive || !start) return;

    const container = containerRef.current;
    const handleMouseMove = event => {
      if (!boundsRef.current || !container) return;
      endRef.current = getPoint(event, boundsRef.current);
      setEnd(endRef.current);
    };

    const finishCapture = event => {
      if (!draggingRef.current || !startRef.current || !endRef.current || !boundsRef.current || !container) {
        onDeactivate();
        return;
      }

      const startContent = {
        x: startRef.current.x + startRef.current.scrollLeft,
        y: startRef.current.y + startRef.current.scrollTop
      };
      const endContent = {
        x: endRef.current.x + scrollRef.current.left,
        y: endRef.current.y + scrollRef.current.top
      };
      const x1 = Math.min(startContent.x, endContent.x);
      const y1 = Math.min(startContent.y, endContent.y);
      const width = Math.abs(endContent.x - startContent.x);
      const height = Math.abs(endContent.y - startContent.y);

      if (width >= 8 && height >= 8) {
        onCapture({ x: x1, y: y1, width, height });
      }
      draggingRef.current = false;
      onDeactivate();
      event.preventDefault();
    };

    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        draggingRef.current = false;
        onDeactivate();
      }
    };

    const tick = () => {
      if (!draggingRef.current || !container || !boundsRef.current || !endRef.current) return;
      const pointerY = endRef.current.y;
      const viewportHeight = boundsRef.current.height;
      let delta = 0;

      if (pointerY > viewportHeight - EDGE_MARGIN) {
        delta = Math.min(MAX_SCROLL_STEP, Math.ceil((pointerY - (viewportHeight - EDGE_MARGIN)) / 3));
      } else if (pointerY < EDGE_MARGIN) {
        delta = -Math.min(MAX_SCROLL_STEP, Math.ceil((EDGE_MARGIN - pointerY) / 3));
      }

      if (delta !== 0) {
        const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
        const nextTop = clamp(container.scrollTop + delta, 0, maxScrollTop);
        if (nextTop !== container.scrollTop) {
          container.scrollTop = nextTop;
          const nextScroll = { left: container.scrollLeft, top: nextTop };
          scrollRef.current = nextScroll;
          setScrollPos(nextScroll);
        }
      }

      frameRef.current = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', finishCapture);
    window.addEventListener('keydown', handleKeyDown);
    frameRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', finishCapture);
      window.removeEventListener('keydown', handleKeyDown);
      cancelAnimationFrame(frameRef.current);
    };
  }, [containerRef, isActive, onCapture, onDeactivate, start]);

  if (!isActive || !bounds) return null;

  const box = start && end ? (() => {
    const startContent = {
      x: start.x + start.scrollLeft,
      y: start.y + start.scrollTop
    };
    const endContent = {
      x: end.x + scrollPos.left,
      y: end.y + scrollPos.top
    };
    const left = Math.min(startContent.x, endContent.x) - scrollPos.left;
    const top = Math.min(startContent.y, endContent.y) - scrollPos.top;
    return {
      left,
      top,
      width: Math.abs(endContent.x - startContent.x),
      height: Math.abs(endContent.y - startContent.y)
    };
  })() : null;

  return (
    <div
      className="snapshot-overlay"
      style={{ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }}
      onMouseDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        const point = getPoint(event, bounds);
        const container = containerRef.current;
        const nextStart = {
          ...point,
          scrollLeft: container?.scrollLeft || 0,
          scrollTop: container?.scrollTop || 0
        };
        draggingRef.current = true;
        startRef.current = nextStart;
        endRef.current = point;
        scrollRef.current = { left: nextStart.scrollLeft, top: nextStart.scrollTop };
        setStart(nextStart);
        setEnd(point);
        setScrollPos(scrollRef.current);
      }}
    >
      <div className="snapshot-hint">Kéo để chọn vùng cần chụp · Giữ chuột ở mép để cuộn · Esc để hủy</div>
      {box && <div className="snapshot-selection" style={box} />}
    </div>
  );
}
