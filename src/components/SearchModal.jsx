import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';

function highlightsForItem(item, query, pageNumber, viewport) {
  const text = item.str || '';
  const lowerText = text.toLocaleLowerCase('vi');
  const matches = [];
  let offset = lowerText.indexOf(query);
  if (offset < 0 || !text.length) return matches;

  const transform = pdfjsLib.Util.transform(viewport.transform, item.transform);
  const fontHeight = Math.max(Math.hypot(transform[2], transform[3]), item.height || 8);
  const itemWidth = Math.max(item.width || 0, text.length * fontHeight * 0.25);

  while (offset >= 0) {
    const start = offset / text.length;
    const length = Math.min(query.length, text.length - offset) / text.length;
    matches.push({
      page: pageNumber,
      source: 'text',
      x: (transform[4] + itemWidth * start) / viewport.width,
      y: (transform[5] - fontHeight) / viewport.height,
      width: Math.max((itemWidth * length) / viewport.width, 0.003),
      height: fontHeight / viewport.height,
      preview: text
    });
    offset = lowerText.indexOf(query, offset + Math.max(query.length, 1));
  }

  return matches;
}

export default function SearchModal({
  pdfDoc, totalPages, isOpen, onClose, onNavigateToResult, ocrPages = {}
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [progress, setProgress] = useState(null);
  const inputRef = useRef(null);
  const searchRunRef = useRef(0);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const handleSearch = async () => {
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    if (!normalizedQuery || !pdfDoc) return;

    const runId = ++searchRunRef.current;
    setResults([]);
    setActiveIndex(-1);
    setProgress({ current: 0, total: totalPages });
    const found = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      if (runId !== searchRunRef.current) return;
      let page = null;
      try {
        page = await pdfDoc.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1, rotation: 0 });
        const textContent = await page.getTextContent();
        for (const item of textContent.items) {
          found.push(...highlightsForItem(item, normalizedQuery, pageNumber, viewport));
        }

        for (const word of ocrPages[pageNumber]?.words || []) {
          if (word.text.toLocaleLowerCase('vi').includes(normalizedQuery)) {
            found.push({ page: pageNumber, source: 'ocr', preview: word.text, ...word });
          }
        }
      } catch (error) {
        console.error(`Không thể tìm ở trang ${pageNumber}:`, error);
      } finally {
        page?.cleanup();
      }
      setProgress({ current: pageNumber, total: totalPages });
    }

    if (runId !== searchRunRef.current) return;
    setResults(found);
    setProgress(null);
    if (found.length) {
      setActiveIndex(0);
      onNavigateToResult(found, 0);
    }
  };

  const navigate = direction => {
    if (!results.length) return;
    const next = (activeIndex + direction + results.length) % results.length;
    setActiveIndex(next);
    onNavigateToResult(results, next);
  };

  if (!isOpen) return null;

  return (
    <div className="search-modal glass animate-slide-in-up">
      <div className="search-input-group">
        <Search size={17} />
        <input
          ref={inputRef}
          className="search-input"
          placeholder="Tìm trong tài liệu"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.shiftKey ? navigate(-1) : (results.length ? navigate(1) : handleSearch());
            }
            if (event.key === 'Escape') onClose();
          }}
        />
        <button className="compact-icon-btn" onClick={onClose} title="Đóng tìm kiếm" aria-label="Đóng tìm kiếm">
          <X size={16} />
        </button>
      </div>
      <div className="search-controls">
        <span>
          {progress
            ? `Đang tìm trang ${progress.current}/${progress.total}`
            : results.length
              ? `${activeIndex + 1} / ${results.length} kết quả`
              : 'Nhập từ khóa và nhấn Enter'}
        </span>
        <div className="search-actions">
          <button onClick={() => navigate(-1)} disabled={!results.length} title="Kết quả trước"><ChevronUp size={17} /></button>
          <button onClick={() => navigate(1)} disabled={!results.length} title="Kết quả sau"><ChevronDown size={17} /></button>
          <button className="search-submit" onClick={handleSearch} disabled={Boolean(progress)}>Tìm</button>
        </div>
      </div>
    </div>
  );
}
