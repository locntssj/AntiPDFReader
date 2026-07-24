import * as pdfjsLib from 'pdfjs-dist';

const assetUrl = path => new URL(path, globalThis.location?.origin || document.baseURI).toString();

pdfjsLib.GlobalWorkerOptions.workerSrc = assetUrl('/pdf.worker.min.mjs');

export const PDF_DOCUMENT_OPTIONS = {
  cMapUrl: assetUrl('/cmaps/'),
  cMapPacked: true,
  iccUrl: assetUrl('/iccs/'),
  standardFontDataUrl: assetUrl('/standard_fonts/'),
  wasmUrl: assetUrl('/wasm/'),
  useWasm: true,
  useWorkerFetch: false,
  isImageDecoderSupported: false,
  isOffscreenCanvasSupported: true,
  canvasMaxAreaInBytes: 32 * 1024 * 1024
};

export function getPdfDocument(source) {
  return pdfjsLib.getDocument({
    ...PDF_DOCUMENT_OPTIONS,
    ...source
  });
}

export default pdfjsLib;
