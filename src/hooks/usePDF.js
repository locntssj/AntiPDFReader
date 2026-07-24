import { useState, useCallback } from 'react';
import { getPdfDocument } from '../utils/pdfSetup';
import { getTauriFileUrl, readFileBytes, getFileMetadata } from '../utils/tauriBridge';

export function usePDF() {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [metadata, setMetadata] = useState(null);
  const [outline, setOutline] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const activateDocument = useCallback((document) => {
    setPdfDoc(document?.pdfDoc || null);
    setTotalPages(document?.totalPages || 0);
    setMetadata(document?.metadata || null);
    setOutline(document?.outline || null);
    setError(null);
  }, []);

  const loadPDF = useCallback(async (filePath, activate = true) => {
    try {
      if (!filePath || (typeof filePath !== 'string' && !(filePath instanceof File))) {
        throw new Error("Invalid file path provided");
      }
      setLoading(true);
      setError(null);

      let doc = null;
      const fileUrl = getTauriFileUrl(filePath);
      if (fileUrl) {
        try {
          const loadingTask = getPdfDocument({
            url: fileUrl,
            disableRange: false,
            disableStream: false,
            rangeChunkSize: 1024 * 1024
          });
          doc = await loadingTask.promise;
        } catch (urlError) {
          console.warn('KhÃ´ng thá»ƒ má»Ÿ PDF qua URL ná»™i bá»™, thá»­ láº¡i báº±ng bytes:', urlError);
        }
      }

      if (!doc) {
        const fileBytes = await readFileBytes(filePath);
        if (!fileBytes) throw new Error("Could not read file");

        const data = fileBytes instanceof Uint8Array ? fileBytes : new Uint8Array(fileBytes);
        const loadingTask = getPdfDocument({ data });
        doc = await loadingTask.promise;
      }

      const [fileMeta, pdfMeta, out] = await Promise.all([
        getFileMetadata(filePath),
        doc.getMetadata().catch(() => null),
        doc.getOutline()
      ]);
      const meta = {
        ...fileMeta,
        title: pdfMeta?.info?.Title || fileMeta?.title || null,
        author: pdfMeta?.info?.Author || fileMeta?.author || null
      };
      const document = {
        pdfDoc: doc,
        totalPages: doc.numPages,
        metadata: meta,
        outline: out
      };

      if (activate) activateDocument(document);
      setLoading(false);
      return document;
    } catch (err) {
      console.error(err);
      setError(err);
      setLoading(false);
      return null;
    }
  }, [activateDocument]);

  const getPage = useCallback(async (pageNum) => {
    if (!pdfDoc) return null;
    return await pdfDoc.getPage(pageNum);
  }, [pdfDoc]);

  return {
    pdfDoc,
    totalPages,
    metadata,
    outline,
    loading,
    error,
    loadPDF,
    getPage,
    activateDocument
  };
}
