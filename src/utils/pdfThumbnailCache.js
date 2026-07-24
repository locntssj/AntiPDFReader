const MAX_THUMBNAIL_CACHE_ITEMS = 32;

const documentCaches = new WeakMap();

function getDocumentCache(pdfDoc) {
  let cache = documentCaches.get(pdfDoc);
  if (!cache) {
    cache = new Map();
    documentCaches.set(pdfDoc, cache);
  }
  return cache;
}

function evictOldest(cache) {
  while (cache.size > MAX_THUMBNAIL_CACHE_ITEMS) {
    const oldestKey = cache.keys().next().value;
    const oldest = cache.get(oldestKey);
    oldest?.bitmap?.close?.();
    cache.delete(oldestKey);
  }
}

export function getCachedThumbnail(pdfDoc, pageNum) {
  if (!pdfDoc) return null;
  const cache = documentCaches.get(pdfDoc);
  const cached = cache?.get(pageNum);
  if (!cached) return null;
  cache.delete(pageNum);
  cache.set(pageNum, cached);
  return cached;
}

export async function rememberThumbnail(pdfDoc, pageNum, canvas) {
  if (!pdfDoc || !canvas?.width || !canvas?.height || typeof createImageBitmap !== 'function') {
    return;
  }

  const bitmap = await createImageBitmap(canvas);
  const cache = getDocumentCache(pdfDoc);
  const previous = cache.get(pageNum);
  previous?.bitmap?.close?.();
  cache.set(pageNum, {
    bitmap,
    width: canvas.width,
    height: canvas.height
  });
  evictOldest(cache);
}
