let workerPromise = null;
let activeProgressHandler = null;

function flattenWords(blocks = []) {
  const words = [];
  for (const block of blocks || []) {
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        for (const word of line.words || []) {
          if (word.text?.trim() && word.bbox) {
            words.push({ text: word.text.trim(), bbox: word.bbox });
          }
        }
      }
    }
  }
  return words;
}

async function getWorker(onProgress) {
  activeProgressHandler = onProgress;
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(async ({ createWorker }) => {
      return createWorker(['vie', 'eng'], 1, {
        logger: message => activeProgressHandler?.(message)
      });
    }).catch(error => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

export async function recognizeCanvas(canvas, onProgress) {
  try {
    const worker = await getWorker(onProgress);
    const result = await worker.recognize(canvas, {}, { blocks: true });
    const width = canvas.width || 1;
    const height = canvas.height || 1;

    return {
      text: result.data.text || '',
      words: flattenWords(result.data.blocks).map(word => ({
        text: word.text,
        x: word.bbox.x0 / width,
        y: word.bbox.y0 / height,
        width: (word.bbox.x1 - word.bbox.x0) / width,
        height: (word.bbox.y1 - word.bbox.y0) / height
      }))
    };
  } finally {
    activeProgressHandler = null;
  }
}
