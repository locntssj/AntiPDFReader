import { PDFDocument, rgb } from 'pdf-lib';

function asPdfBytes(bytes) {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

function normalizeRangeText(value) {
  return String(value || '').trim().toLowerCase();
}

export function parsePageRange(value, totalPages) {
  const normalized = normalizeRangeText(value);
  if (!normalized || normalized === 'all' || normalized === 'tất cả' || normalized === 'tat ca') {
    return Array.from({ length: totalPages }, (_, index) => index);
  }

  const pages = new Set();
  for (const part of normalized.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages || start > end) {
        throw new Error(`Dải trang "${token}" không hợp lệ.`);
      }
      for (let page = start; page <= end; page += 1) pages.add(page - 1);
      continue;
    }

    const page = Number(token);
    if (!Number.isInteger(page) || page < 1 || page > totalPages) {
      throw new Error(`Trang "${token}" không hợp lệ.`);
    }
    pages.add(page - 1);
  }

  if (!pages.size) throw new Error('Chưa có trang nào được chọn.');
  return [...pages].sort((a, b) => a - b);
}

function pageNumbersToIndices(pageNumbers, totalPages) {
  if (!Array.isArray(pageNumbers)) return parsePageRange(pageNumbers, totalPages);
  const indices = new Set();
  for (const page of pageNumbers) {
    if (!Number.isInteger(page) || page < 1 || page > totalPages) {
      throw new Error(`Trang "${page}" không hợp lệ.`);
    }
    indices.add(page - 1);
  }
  if (!indices.size) throw new Error('Chưa có trang nào được chọn.');
  return [...indices].sort((a, b) => a - b);
}

export async function insertPdfPages(baseBytes, sourceBytes, options) {
  const target = await PDFDocument.load(asPdfBytes(baseBytes));
  const source = await PDFDocument.load(asPdfBytes(sourceBytes));
  const selectedIndices = new Set(pageNumbersToIndices(
    options.sourcePages ?? options.sourceRange,
    source.getPageCount()
  ));
  const sourceIndices = source.getPageIndices().filter(index => selectedIndices.has(index));
  const copiedPages = await target.copyPages(source, sourceIndices);
  const currentIndex = Math.max(0, Math.min(options.currentPage - 1, target.getPageCount() - 1));
  const insertionIndex = {
    start: 0,
    end: target.getPageCount(),
    'before-current': currentIndex,
    'after-current': currentIndex + 1
  }[options.position] ?? target.getPageCount();

  copiedPages.forEach((page, index) => target.insertPage(insertionIndex + index, page));
  return target.save();
}

export async function deletePdfPages(baseBytes, pageSelection) {
  const document = await PDFDocument.load(asPdfBytes(baseBytes));
  const indices = pageNumbersToIndices(pageSelection, document.getPageCount());
  if (indices.length >= document.getPageCount()) {
    throw new Error('PDF phải còn lại ít nhất một trang.');
  }
  [...indices].sort((a, b) => b - a).forEach(index => document.removePage(index));
  return document.save();
}

function hexToRgb(hex) {
  const value = String(hex || '#1f2937').replace('#', '');
  const normalized = value.length === 3
    ? value.split('').map(character => character + character).join('')
    : value.padEnd(6, '0').slice(0, 6);
  return {
    red: Number.parseInt(normalized.slice(0, 2), 16),
    green: Number.parseInt(normalized.slice(2, 4), 16),
    blue: Number.parseInt(normalized.slice(4, 6), 16)
  };
}

function renderTextPng(text, fontSize, color) {
  const scale = 3;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  context.font = `500 ${fontSize * scale}px "Segoe UI", Arial, sans-serif`;
  const metrics = context.measureText(text);
  const width = Math.max(1, Math.ceil(metrics.width + 4 * scale));
  const height = Math.max(1, Math.ceil(fontSize * 1.6 * scale));
  canvas.width = width;
  canvas.height = height;
  context.font = `500 ${fontSize * scale}px "Segoe UI", Arial, sans-serif`;
  context.textBaseline = 'middle';
  const { red, green, blue } = hexToRgb(color);
  context.fillStyle = `rgb(${red}, ${green}, ${blue})`;
  context.fillText(text, 2 * scale, height / 2);

  const dataUrl = canvas.toDataURL('image/png');
  const binary = atob(dataUrl.split(',')[1]);
  return {
    bytes: Uint8Array.from(binary, character => character.charCodeAt(0)),
    width: width / scale,
    height: height / scale
  };
}

function resolveTemplate(template, page, pages) {
  return String(template || '')
    .replaceAll('{page}', String(page))
    .replaceAll('{pages}', String(pages));
}

function alignedX(alignment, pageWidth, imageWidth, margin) {
  if (alignment === 'left') return margin;
  if (alignment === 'right') return Math.max(margin, pageWidth - margin - imageWidth);
  return Math.max(margin, (pageWidth - imageWidth) / 2);
}

export async function addHeaderFooter(baseBytes, options) {
  const document = await PDFDocument.load(asPdfBytes(baseBytes));
  const totalPages = document.getPageCount();
  const targetIndices = new Set(parsePageRange(options.pageRange, totalPages));
  const fontSize = Math.max(6, Math.min(Number(options.fontSize) || 10, 32));
  const margin = Math.max(4, Math.min(Number(options.margin) || 24, 144));

  for (const [index, page] of document.getPages().entries()) {
    if (!targetIndices.has(index)) continue;
    const pageNumber = index + 1;
    const { width: pageWidth, height: pageHeight } = page.getSize();
    const entries = [
      { text: resolveTemplate(options.header, pageNumber, totalPages), location: 'header' },
      { text: resolveTemplate(options.footer, pageNumber, totalPages), location: 'footer' }
    ].filter(entry => entry.text);

    for (const entry of entries) {
      const rendered = renderTextPng(entry.text, fontSize, options.color);
      const image = await document.embedPng(rendered.bytes);
      const width = Math.min(rendered.width, Math.max(1, pageWidth - margin * 2));
      const x = alignedX(options.alignment, pageWidth, width, margin);
      const scale = width / rendered.width;
      const height = rendered.height * scale;
      const y = entry.location === 'header'
        ? Math.max(margin, pageHeight - margin - height)
        : margin;
      page.drawImage(image, {
        x,
        y,
        width,
        height
      });
    }
  }

  return document.save();
}

function annotationColor(hex) {
  const { red, green, blue } = hexToRgb(hex);
  return rgb(red / 255, green / 255, blue / 255);
}

function annotationPoint(annotation, point, pageWidth, pageHeight) {
  if (annotation.normalized !== false) {
    return {
      x: point.x * pageWidth,
      y: (1 - point.y) * pageHeight
    };
  }
  return {
    x: point.x,
    y: pageHeight - point.y
  };
}

function annotationAnchor(annotation, pageWidth, pageHeight, key = 'start') {
  return annotationPoint(annotation, {
    x: annotation[`${key}X`],
    y: annotation[`${key}Y`]
  }, pageWidth, pageHeight);
}

function drawArrowHead(page, start, end, color, thickness, opacity) {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const length = 10 + thickness * 2;
  for (const offset of [-Math.PI / 6, Math.PI / 6]) {
    page.drawLine({
      start: end,
      end: {
        x: end.x - length * Math.cos(angle + offset),
        y: end.y - length * Math.sin(angle + offset)
      },
      thickness,
      color,
      opacity
    });
  }
}

async function drawAnnotation(page, document, annotation) {
  const { width: pageWidth, height: pageHeight } = page.getSize();
  const color = annotationColor(annotation.color || '#eab308');
  const thickness = Math.max(0.6, Number(annotation.width) * 0.75 || 3);
  const opacity = annotation.tool === 'highlighter' ? 0.35 : 1;

  if (annotation.tool === 'pen' || annotation.tool === 'highlighter') {
    const points = (annotation.points || []).map(point => (
      annotationPoint(annotation, point, pageWidth, pageHeight)
    ));
    if (points.length === 1) {
      page.drawEllipse({
        x: points[0].x,
        y: points[0].y,
        xScale: thickness / 2,
        yScale: thickness / 2,
        color,
        opacity
      });
      return;
    }
    for (let index = 1; index < points.length; index += 1) {
      page.drawLine({
        start: points[index - 1],
        end: points[index],
        thickness,
        color,
        opacity
      });
    }
    return;
  }

  if (annotation.tool === 'text') {
    const fontSize = Math.max(6, Math.min((Number(annotation.width) || 4) * 3, 48));
    const rendered = renderTextPng(annotation.text || '', fontSize, annotation.color);
    const image = await document.embedPng(rendered.bytes);
    const anchor = annotationAnchor(annotation, pageWidth, pageHeight);
    let x = anchor.x;
    if (annotation.align === 'center') x -= rendered.width / 2;
    if (annotation.align === 'right') x -= rendered.width;
    page.drawImage(image, {
      x,
      y: anchor.y - rendered.height,
      width: rendered.width,
      height: rendered.height
    });
    return;
  }

  const start = annotationAnchor(annotation, pageWidth, pageHeight);
  const end = annotationAnchor(annotation, pageWidth, pageHeight, 'end');

  if (annotation.tool === 'rect') {
    page.drawRectangle({
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.max(0.1, Math.abs(end.x - start.x)),
      height: Math.max(0.1, Math.abs(end.y - start.y)),
      borderColor: color,
      borderWidth: thickness,
      borderOpacity: opacity
    });
    return;
  }

  if (annotation.tool === 'circle') {
    page.drawEllipse({
      x: (start.x + end.x) / 2,
      y: (start.y + end.y) / 2,
      xScale: Math.max(0.1, Math.abs(end.x - start.x) / 2),
      yScale: Math.max(0.1, Math.abs(end.y - start.y) / 2),
      borderColor: color,
      borderWidth: thickness,
      borderOpacity: opacity
    });
    return;
  }

  if (annotation.tool === 'arrow') {
    page.drawLine({ start, end, thickness, color, opacity });
    drawArrowHead(page, start, end, color, thickness, opacity);
  }
}

export async function flattenAnnotations(baseBytes, annotationMap) {
  const document = await PDFDocument.load(asPdfBytes(baseBytes));
  const pages = document.getPages();

  for (const [pageKey, pageAnnotations] of Object.entries(annotationMap || {})) {
    const pageIndex = Number(pageKey) - 1;
    if (!pages[pageIndex] || !Array.isArray(pageAnnotations)) continue;
    for (const annotation of pageAnnotations) {
      await drawAnnotation(pages[pageIndex], document, annotation);
    }
  }

  return document.save();
}
