import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, LoaderCircle, X } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { currentMonitor, getCurrentWindow, PhysicalPosition, PhysicalSize } from '@tauri-apps/api/window';

import AnnotationPanel from './components/AnnotationPanel';
import DocumentInfoPanel from './components/DocumentInfoPanel';
import DropZone from './components/DropZone';
import PDFViewer from './components/PDFViewer';
import PdfEditBar from './components/PdfEditBar';
import PdfSaveDialog from './components/PdfSaveDialog';
import SearchModal from './components/SearchModal';
import Sidebar from './components/Sidebar';
import SnapshotActionBar from './components/SnapshotActionBar';
import OcrResultDialog from './components/OcrResultDialog';
import HeaderFooterDialog from './components/HeaderFooterDialog';
import InsertPagesDialog from './components/InsertPagesDialog';
import TabBar from './components/TabBar';
import TitleBar from './components/TitleBar';
import Toolbar from './components/Toolbar';

import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { usePDF } from './hooks/usePDF';
import { useTheme } from './hooks/useTheme';
import { recognizeCanvas } from './utils/ocr';
import { getPdfDocument } from './utils/pdfSetup';
import { releaseCanvas, schedulePdfRender } from './utils/pdfRenderQueue';
import {
  addRecentFile, clearRecentFiles, getDocumentState, getRecentFiles,
  getStartupPdf, openFileDialog, openPdfDefaultAppsSettings, overwriteBinaryFile, removeRecentFile, saveBinaryFile,
  saveDocumentState, saveSettings, saveTextFile, updateRecentFilePage, isTauriRuntime,
  readFileBytes
} from './utils/tauriBridge';

const DEFAULT_READER_STATE = {
  currentPage: 1,
  zoom: 'fit-width',
  rotation: 0,
  sidebarOpen: true,
  viewMode: 'continuous',
  bookmarks: [],
  annotations: {},
  ocrPages: {}
};

function clampPage(page, totalPages) {
  return Math.min(Math.max(Number(page) || 1, 1), Math.max(totalPages, 1));
}

function restoreReaderState(saved, recentPage, totalPages) {
  const state = { ...DEFAULT_READER_STATE, ...(saved || {}) };
  return {
    ...state,
    currentPage: clampPage(saved?.currentPage || recentPage || 1, totalPages),
    zoom: typeof state.zoom === 'number' || ['fit-width', 'fit-page'].includes(state.zoom)
      ? state.zoom
      : 'fit-width',
    rotation: Number.isFinite(state.rotation) ? state.rotation : 0,
    sidebarOpen: state.sidebarOpen !== false,
    viewMode: ['continuous', 'single', 'two-page'].includes(state.viewMode)
      ? state.viewMode
      : 'continuous',
    bookmarks: Array.isArray(state.bookmarks)
      ? state.bookmarks.filter(page => page >= 1 && page <= totalPages)
      : [],
    annotations: state.annotations && typeof state.annotations === 'object' ? state.annotations : {},
    ocrPages: state.ocrPages && typeof state.ocrPages === 'object' ? state.ocrPages : {}
  };
}

function serializableState(tab) {
  return {
    ...tab.readerState,
    annotations: tab.history[tab.historyIndex] || {}
  };
}

function countAnnotations(annotationMap) {
  return Object.values(annotationMap || {}).reduce(
    (total, pageAnnotations) => total + (Array.isArray(pageAnnotations) ? pageAnnotations.length : 0),
    0
  );
}

function cloneValue(value) {
  return JSON.parse(JSON.stringify(value));
}

function destroyPdfDocument(document) {
  Promise.resolve(document?.pdfDoc?.destroy?.()).catch(error => {
    console.warn('Không thể giải phóng tài liệu PDF:', error);
  });
}

function remapPageObject(pageObject, operation) {
  const next = {};
  for (const [key, value] of Object.entries(pageObject || {})) {
    const page = Number(key);
    if (!Number.isInteger(page)) continue;
    if (operation.mode === 'delete') {
      if (page === operation.page) continue;
      next[page > operation.page ? page - 1 : page] = value;
    } else {
      next[page >= operation.insertionPage ? page + operation.count : page] = value;
    }
  }
  return next;
}

function remapBookmarks(bookmarks, operation) {
  if (operation.mode === 'delete') {
    return bookmarks
      .filter(page => page !== operation.page)
      .map(page => page > operation.page ? page - 1 : page);
  }
  return bookmarks.map(page => (
    page >= operation.insertionPage ? page + operation.count : page
  ));
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    pdfDoc, totalPages, metadata, outline, loading, error, loadPDF, activateDocument
  } = usePDF();

  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [recentFiles, setRecentFiles] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const [annotationMode, setAnnotationMode] = useState('off');
  const [annotationTool, setAnnotationTool] = useState('pen');
  const [penColor, setPenColor] = useState('#eab308');
  const [penWidth, setPenWidth] = useState(4);
  const [textFont, setTextFont] = useState('Inter');
  const [textAlign, setTextAlign] = useState('left');
  const [snapshotMode, setSnapshotMode] = useState(false);
  const [capturedSnapshot, setCapturedSnapshot] = useState(null);
  const [snapshotOcrText, setSnapshotOcrText] = useState(null);
  const [insertDialog, setInsertDialog] = useState(null);
  const [headerFooterOpen, setHeaderFooterOpen] = useState(false);
  const [savePdfOpen, setSavePdfOpen] = useState(false);
  const [pdfEditSession, setPdfEditSession] = useState(null);
  const [pdfEditStatus, setPdfEditStatus] = useState(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [ocrStatus, setOcrStatus] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const tabsRef = useRef(tabs);
  const activeTabIdRef = useRef(activeTabId);
  const openingPathsRef = useRef(new Set());
  const startupHandledRef = useRef(false);
  const normalWindowStateRef = useRef(null);
  const pdfEditSessionRef = useRef(pdfEditSession);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);
  useEffect(() => {
    pdfEditSessionRef.current = pdfEditSession;
  }, [pdfEditSession]);

  useEffect(() => () => {
    for (const tab of tabsRef.current) {
      destroyPdfDocument(tab.document);
    }
    for (const entry of pdfEditSessionRef.current?.history || []) {
      Promise.resolve(entry.pdfDoc?.destroy?.()).catch(() => {});
    }
  }, []);

  const activeTab = useMemo(
    () => tabs.find(tab => tab.id === activeTabId) || null,
    [tabs, activeTabId]
  );
  const readerState = activeTab?.readerState || DEFAULT_READER_STATE;
  const annotations = activeTab
    ? activeTab.history[activeTab.historyIndex] || {}
    : {};
  const latestPdfEdit = pdfEditSession?.history.at(-1);
  const workingPdfDoc = latestPdfEdit?.pdfDoc || pdfDoc;
  const workingTotalPages = latestPdfEdit?.totalPages || totalPages;
  const workingCurrentPage = clampPage(readerState.currentPage, workingTotalPages);
  const pageChangeCount = pdfEditSession?.history.length || 0;
  const annotationCount = countAnnotations(annotations);
  const hasPendingPdfChanges = pageChangeCount > 0 || annotationCount > 0;

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const updateActiveTab = useCallback(updater => {
    const targetId = activeTabIdRef.current;
    if (!targetId) return;
    setTabs(previous => previous.map(tab => {
      if (tab.id !== targetId) return tab;
      return typeof updater === 'function' ? updater(tab) : { ...tab, ...updater };
    }));
  }, []);

  const updateReaderState = useCallback(patch => {
    updateActiveTab(tab => ({
      ...tab,
      readerState: {
        ...tab.readerState,
        ...(typeof patch === 'function' ? patch(tab.readerState) : patch)
      }
    }));
  }, [updateActiveTab]);

  const refreshRecent = useCallback(async () => {
    setRecentFiles(await getRecentFiles());
  }, []);

  const activateTab = useCallback(id => {
    if (
      id !== activeTabIdRef.current
      && pdfEditSessionRef.current?.history.length
    ) {
      showToast('Hãy lưu hoặc hoàn tác các thay đổi trang trước khi chuyển tài liệu.', 'error');
      return;
    }
    const tab = tabsRef.current.find(candidate => candidate.id === id);
    if (!tab) return;
    setActiveTabId(id);
    activateDocument(tab.document);
    setSearchResults([]);
    setActiveSearchIndex(-1);
    setSearchOpen(false);
    setInfoOpen(false);
    setSnapshotMode(false);
    setCapturedSnapshot(null);
    setSnapshotOcrText(null);
    setInsertDialog(null);
    setHeaderFooterOpen(false);
    setSavePdfOpen(false);
    setPdfEditSession(null);
  }, [activateDocument, showToast]);

  const openNewTabStart = useCallback(() => {
    if (pdfEditSessionRef.current?.history.length) {
      showToast('Hãy lưu hoặc hoàn tác các thay đổi trang trước khi mở tab mới.', 'error');
      return;
    }
    activeTabIdRef.current = null;
    setActiveTabId(null);
    activateDocument(null);
    setSearchResults([]);
    setActiveSearchIndex(-1);
    setSearchOpen(false);
    setInfoOpen(false);
    setSnapshotMode(false);
    setCapturedSnapshot(null);
    setSnapshotOcrText(null);
    setInsertDialog(null);
    setHeaderFooterOpen(false);
    setSavePdfOpen(false);
    setPdfEditSession(null);
  }, [activateDocument, showToast]);

  const handleOpenFile = useCallback(async pathOverride => {
    if (activeTabIdRef.current && pdfEditSessionRef.current?.history.length) {
      showToast('Hãy lưu hoặc hoàn tác các thay đổi trang trước khi mở tài liệu khác.', 'error');
      return;
    }
    const selected = (typeof pathOverride === 'string' && pathOverride) || pathOverride instanceof File
      ? pathOverride
      : await openFileDialog();
    if (!selected) return;
    const browserFile = selected instanceof File;
    const selectedPath = browserFile
      ? `browser:${selected.name}:${selected.size}:${selected.lastModified}`
      : selected;
    if (openingPathsRef.current.has(selectedPath)) return;

    const existing = tabsRef.current.find(tab => tab.path === selectedPath);
    if (existing) {
      activateTab(existing.id);
      return;
    }

    openingPathsRef.current.add(selectedPath);
    try {
      const document = await loadPDF(selected, false);
      if (!document) {
        showToast('Không thể mở tài liệu PDF này.', 'error');
        return;
      }
      const saved = await getDocumentState(selectedPath);
      const recent = (await getRecentFiles()).find(file => file.file_path === selectedPath);
      const state = restoreReaderState(saved, recent?.last_page, document.totalPages);
      const fileName = document.metadata?.file_name
        || selectedPath.split(/[/\\]/).pop()
        || 'Tài liệu PDF';
      const tab = {
        id: selectedPath,
        path: selectedPath,
        source: selected,
        fileName,
        document,
        readerState: state,
        history: [state.annotations],
        historyIndex: 0
      };

      setTabs(previous => [...previous, tab]);
      tabsRef.current = [...tabsRef.current, tab];
      setActiveTabId(tab.id);
      activateDocument(document);
      setSearchResults([]);
      setActiveSearchIndex(-1);
      if (!browserFile) {
        await addRecentFile({
          file_name: fileName,
          file_path: selectedPath,
          file_size: document.metadata?.file_size || 0,
          last_page: state.currentPage,
          timestamp: Date.now()
        });
        await refreshRecent();
      }
    } finally {
      openingPathsRef.current.delete(selectedPath);
    }
  }, [activateDocument, activateTab, loadPDF, refreshRecent, showToast]);

  useEffect(() => {
    refreshRecent();
    if (!startupHandledRef.current) {
      startupHandledRef.current = true;
      getStartupPdf().then(path => {
        if (path) handleOpenFile(path);
      });
    }

    let unlistenOpenPdf;
    let unlistenDragDrop;
    if (isTauriRuntime()) {
      listen('open-pdf', event => handleOpenFile(event.payload)).then(cleanup => {
        unlistenOpenPdf = cleanup;
      });
      getCurrentWindow().onDragDropEvent(event => {
        if (event.payload.type !== 'drop') return;
        const path = event.payload.paths?.find(candidate => candidate.toLowerCase().endsWith('.pdf'));
        if (path) handleOpenFile(path);
      }).then(cleanup => {
        unlistenDragDrop = cleanup;
      });
    }

    return () => {
      unlistenOpenPdf?.();
      unlistenDragDrop?.();
    };
  }, [handleOpenFile, refreshRecent]);

  useEffect(() => {
    if (!tabs.length) return;
    const timer = window.setTimeout(() => {
      for (const tab of tabs) {
        const state = serializableState(tab);
        saveDocumentState(tab.path, state);
        updateRecentFilePage(tab.path, state.currentPage);
      }
      if (activeTab) {
        saveSettings({
          theme,
          default_zoom: typeof readerState.zoom === 'number' ? readerState.zoom : 1,
          sidebar_open: readerState.sidebarOpen,
          view_mode: readerState.viewMode,
          language: 'vi'
        });
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTab, readerState, theme]);

  const closeTab = useCallback(id => {
    const currentTabs = tabsRef.current;
    const index = currentTabs.findIndex(tab => tab.id === id);
    if (index < 0) return;
    const closing = currentTabs[index];
    saveDocumentState(closing.path, serializableState(closing));
    updateRecentFilePage(closing.path, closing.readerState.currentPage);

    const nextTabs = currentTabs.filter(tab => tab.id !== id);
    setTabs(nextTabs);
    tabsRef.current = nextTabs;
    const editDocuments = activeTabIdRef.current === id
      ? pdfEditSessionRef.current?.history || []
      : [];
    window.setTimeout(() => destroyPdfDocument(closing.document), 0);
    window.setTimeout(() => {
      for (const entry of editDocuments) {
        Promise.resolve(entry.pdfDoc?.destroy?.()).catch(() => {});
      }
    }, 0);
    if (activeTabIdRef.current !== id) return;

    setAnnotationMode('off');
    setSnapshotMode(false);
    setInsertDialog(null);
    setHeaderFooterOpen(false);
    setSavePdfOpen(false);
    setPdfEditSession(null);
    pdfEditSessionRef.current = null;
    const nextActive = nextTabs[Math.min(index, nextTabs.length - 1)] || null;
    setActiveTabId(nextActive?.id || null);
    activateDocument(nextActive?.document || null);
    setSearchResults([]);
    setInfoOpen(false);
  }, [activateDocument]);

  const pushAnnotationState = useCallback((page, nextPageAnnotations) => {
    updateActiveTab(tab => {
      const current = tab.history[tab.historyIndex] || {};
      const nextAnnotations = { ...current, [page]: nextPageAnnotations };
      const history = [...tab.history.slice(0, tab.historyIndex + 1), nextAnnotations];
      return { ...tab, history, historyIndex: history.length - 1 };
    });
  }, [updateActiveTab]);

  const undo = useCallback(() => {
    updateActiveTab(tab => ({ ...tab, historyIndex: Math.max(0, tab.historyIndex - 1) }));
  }, [updateActiveTab]);
  const redo = useCallback(() => {
    updateActiveTab(tab => ({
      ...tab,
      historyIndex: Math.min(tab.history.length - 1, tab.historyIndex + 1)
    }));
  }, [updateActiveTab]);

  const toggleBookmark = useCallback(page => {
    updateReaderState(state => ({
      bookmarks: state.bookmarks.includes(page)
        ? state.bookmarks.filter(value => value !== page)
        : [...state.bookmarks, page]
    }));
  }, [updateReaderState]);

  const openPdfDefaults = useCallback(async () => {
    const opened = await openPdfDefaultAppsSettings();
    showToast(opened
      ? 'Đã đăng ký app và mở cài đặt ứng dụng mặc định. Hãy chọn Anti PDF Reader cho file .pdf.'
      : 'Chức năng đặt app PDF mặc định chỉ hỗ trợ khi chạy bản desktop trên Windows.',
      opened ? 'success' : 'error'
    );
  }, [showToast]);

  useEffect(() => {
    const syncFullscreenState = async () => {
      if (isTauriRuntime()) {
        try {
          setIsFullscreen(await getCurrentWindow().isFullscreen());
        } catch {
          setIsFullscreen(false);
        }
      } else {
        setIsFullscreen(Boolean(document.fullscreenElement));
      }
      window.dispatchEvent(new Event('resize'));
    };

    syncFullscreenState();
    window.addEventListener('resize', syncFullscreenState);
    document.addEventListener('fullscreenchange', syncFullscreenState);
    return () => {
      window.removeEventListener('resize', syncFullscreenState);
      document.removeEventListener('fullscreenchange', syncFullscreenState);
    };
  }, []);

  const resizeWindowToMonitor = useCallback(async windowHandle => {
    const monitor = await currentMonitor();
    if (!monitor) return;
    await windowHandle.setPosition(new PhysicalPosition(monitor.position.x, monitor.position.y));
    await windowHandle.setSize(new PhysicalSize(monitor.size.width, monitor.size.height));
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isTauriRuntime()) {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      const windowHandle = getCurrentWindow();
      const nextFullscreen = !(await windowHandle.isFullscreen());

      if (nextFullscreen) {
        normalWindowStateRef.current = {
          isMaximized: await windowHandle.isMaximized().catch(() => false),
          position: await windowHandle.outerPosition().catch(() => null),
          size: await windowHandle.innerSize().catch(() => null)
        };
        await windowHandle.unmaximize().catch(() => {});
        await windowHandle.setFullscreen(true);
        await new Promise(resolve => window.setTimeout(resolve, 80));
        await resizeWindowToMonitor(windowHandle);
      } else {
        await windowHandle.setFullscreen(false);
        const previous = normalWindowStateRef.current;
        normalWindowStateRef.current = null;
        if (previous?.position) {
          await windowHandle.setPosition(new PhysicalPosition(previous.position.x, previous.position.y)).catch(() => {});
        }
        if (previous?.size) {
          await windowHandle.setSize(new PhysicalSize(previous.size.width, previous.size.height)).catch(() => {});
        }
        if (previous?.isMaximized) {
          await windowHandle.maximize().catch(() => {});
        }
      }

      setIsFullscreen(nextFullscreen);
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      return;
    }

    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }, [resizeWindowToMonitor]);

  useKeyboardShortcuts({
    onOpenFile: handleOpenFile,
    onSearch: () => setSearchOpen(value => !value),
    onPrint: () => window.print(),
    onZoomIn: () => updateReaderState(state => ({
      zoom: Math.min(4, (typeof state.zoom === 'number' ? state.zoom : 1) + 0.1)
    })),
    onZoomOut: () => updateReaderState(state => ({
      zoom: Math.max(0.5, (typeof state.zoom === 'number' ? state.zoom : 1) - 0.1)
    })),
    onNextPage: () => updateReaderState(state => ({
      currentPage: clampPage(state.currentPage + 1, totalPages)
    })),
    onPrevPage: () => updateReaderState(state => ({
      currentPage: clampPage(state.currentPage - 1, totalPages)
    })),
    onFullscreen: toggleFullscreen,
    onEscape: () => {
      setSearchOpen(false);
      setSnapshotMode(false);
      setCapturedSnapshot(null);
      setSnapshotOcrText(null);
      setInfoOpen(false);
      setAnnotationMode('off');
    }
  });

  useEffect(() => {
    const handleHistoryShortcut = event => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
      }
      if (
        (event.ctrlKey && event.key.toLowerCase() === 'y')
        || (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'z')
      ) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleHistoryShortcut);
    return () => window.removeEventListener('keydown', handleHistoryShortcut);
  }, [redo, undo]);

  const handleSnapshotCapture = useCallback(snapshot => {
    setCapturedSnapshot(snapshot);
  }, []);

  const copySnapshot = useCallback(async () => {
    if (!capturedSnapshot) return;
    try {
      if (navigator.clipboard?.write && window.ClipboardItem) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': capturedSnapshot.pngBlob })
        ]);
        showToast('Đã sao chép ảnh vào clipboard.');
        setCapturedSnapshot(null);
      } else {
        throw new Error('Clipboard ảnh không khả dụng');
      }
    } catch {
      showToast('Không thể sao chép ảnh vào clipboard.', 'error');
    }
  }, [capturedSnapshot, showToast]);

  const saveSnapshotAsJpeg = useCallback(async () => {
    if (!capturedSnapshot) return;
    try {
      const bytes = new Uint8Array(await capturedSnapshot.jpegBlob.arrayBuffer());
      const saved = await saveBinaryFile(
        `snapshot-trang-${readerState.currentPage}.jpg`,
        bytes,
        'jpg'
      );
      if (saved) {
        showToast('Đã lưu ảnh JPG.');
        setCapturedSnapshot(null);
      }
    } catch {
      showToast('Không thể lưu ảnh JPG.', 'error');
    }
  }, [capturedSnapshot, readerState.currentPage, showToast]);

  const runSnapshotOcr = useCallback(async () => {
    if (!capturedSnapshot || ocrStatus) return;
    setOcrStatus({ message: 'Đang chuẩn bị OCR vùng chụp', progress: 0 });
    try {
      const result = await recognizeCanvas(capturedSnapshot.canvas, message => {
        setOcrStatus({
          message: message.status === 'recognizing text'
            ? 'Đang nhận dạng vùng chụp'
            : 'Đang tải bộ OCR',
          progress: Math.round((message.progress || 0) * 100)
        });
      });
      setSnapshotOcrText(result.text.trim());
      setCapturedSnapshot(null);
      showToast('OCR vùng chụp đã hoàn tất.');
    } catch (ocrError) {
      console.error(ocrError);
      showToast('OCR không thành công. Hãy kiểm tra kết nối mạng ở lần chạy đầu.', 'error');
    } finally {
      setOcrStatus(null);
    }
  }, [capturedSnapshot, ocrStatus, showToast]);

  const copySnapshotOcrText = useCallback(async () => {
    if (!snapshotOcrText) return;
    try {
      await navigator.clipboard.writeText(snapshotOcrText);
      showToast('Đã sao chép văn bản OCR.');
    } catch {
      showToast('Không thể sao chép văn bản.', 'error');
    }
  }, [showToast, snapshotOcrText]);

  const chooseInsertPdf = useCallback(async () => {
    const source = await openFileDialog();
    if (!source) return null;
    const document = await loadPDF(source, false);
    if (!document) {
      showToast('Không thể đọc PDF nguồn.', 'error');
      return null;
    }
    return {
      source,
      document,
      name: source instanceof File
        ? source.name
        : source.split(/[/\\]/).pop() || 'Tài liệu PDF'
    };
  }, [loadPDF, showToast]);

  const stagePdfEdit = useCallback(async options => {
    if (!activeTab || pdfEditStatus) return false;
    setPdfEditStatus({ message: 'Đang áp dụng thay đổi' });
    try {
      const session = pdfEditSession || { baseBytes: null, history: [] };
      let baseBytes = session.history.at(-1)?.bytes || session.baseBytes;
      if (!baseBytes) {
        const fileBytes = await readFileBytes(activeTab.source || activeTab.path);
        if (!fileBytes) throw new Error('Không thể đọc PDF hiện tại.');
        baseBytes = new Uint8Array(fileBytes);
      }

      const editor = await import('./utils/pdfEditor');
      const workingTotalPages = session.history.at(-1)?.totalPages || totalPages;
      let outputBytes;
      let label;
      let operation = null;

      if (options.mode === 'insert') {
        if (!options.insertFile?.source) throw new Error('Chưa chọn PDF nguồn.');
        const sourceBytes = await readFileBytes(options.insertFile.source);
        if (!sourceBytes) throw new Error('Không thể đọc PDF nguồn.');
        const targetPage = clampPage(options.currentPage, workingTotalPages);
        outputBytes = await editor.insertPdfPages(baseBytes, sourceBytes, {
          currentPage: targetPage,
          position: options.position,
          sourcePages: options.sourcePages
        });
        label = `Đã chèn ${options.sourcePages.length} trang`;
        operation = {
          mode: 'insert',
          insertionPage: options.position === 'before-current' ? targetPage : targetPage + 1,
          count: options.sourcePages.length
        };
      } else if (options.mode === 'delete') {
        outputBytes = await editor.deletePdfPages(baseBytes, options.pageNumbers);
        label = `Đã xóa ${options.pageNumbers.length} trang`;
        operation = { mode: 'delete', page: options.pageNumbers[0] };
      } else {
        if (!options.header.trim() && !options.footer.trim()) {
          throw new Error('Header và Footer đang để trống.');
        }
        outputBytes = await editor.addHeaderFooter(baseBytes, options);
        label = 'Đã thêm Header / Footer';
      }

      outputBytes = new Uint8Array(outputBytes);
      const previewTask = getPdfDocument({ data: new Uint8Array(outputBytes) });
      const previewPdfDoc = await previewTask.promise;
      const nextEntry = {
        bytes: outputBytes,
        pdfDoc: previewPdfDoc,
        totalPages: previewPdfDoc.numPages,
        label,
        readerSnapshot: operation ? cloneValue({
          currentPage: readerState.currentPage,
          bookmarks: readerState.bookmarks,
          ocrPages: readerState.ocrPages,
          annotations
        }) : null
      };

      setPdfEditSession(current => ({
        baseBytes: current?.baseBytes || baseBytes,
        history: [...(current?.history || []), nextEntry]
      }));

      if (operation) {
        setSearchResults([]);
        setActiveSearchIndex(-1);
        updateActiveTab(tab => {
          const currentAnnotations = tab.history[tab.historyIndex] || {};
          const nextAnnotations = remapPageObject(currentAnnotations, operation);
          const nextOcrPages = remapPageObject(tab.readerState.ocrPages, operation);
          const nextBookmarks = remapBookmarks(tab.readerState.bookmarks, operation);
          const nextCurrentPage = operation.mode === 'delete'
            ? (tab.readerState.currentPage > operation.page
              ? tab.readerState.currentPage - 1
              : Math.min(tab.readerState.currentPage, previewPdfDoc.numPages))
            : (tab.readerState.currentPage >= operation.insertionPage
              ? tab.readerState.currentPage + operation.count
              : tab.readerState.currentPage);
          const history = [
            ...tab.history.slice(0, tab.historyIndex + 1),
            nextAnnotations
          ];
          return {
            ...tab,
            readerState: {
              ...tab.readerState,
              currentPage: clampPage(nextCurrentPage, previewPdfDoc.numPages),
              bookmarks: nextBookmarks,
              ocrPages: nextOcrPages
            },
            history,
            historyIndex: history.length - 1
          };
        });
      }

      showToast('Đã áp dụng thay đổi. File chưa được lưu.');
      return true;
    } catch (editError) {
      console.error(editError);
      showToast(editError.message || 'Không thể chỉnh sửa PDF.', 'error');
      return false;
    } finally {
      setPdfEditStatus(null);
    }
  }, [
    activeTab, annotations, pdfEditSession, pdfEditStatus, readerState, showToast,
    totalPages, updateActiveTab
  ]);

  const undoPdfEdit = useCallback(() => {
    const removed = pdfEditSession?.history.at(-1);
    if (!removed || pdfEditStatus) return;
    Promise.resolve(removed.pdfDoc?.destroy?.()).catch(() => {});
    if (removed.readerSnapshot) {
      updateActiveTab(tab => {
        const restoredAnnotations = cloneValue(removed.readerSnapshot.annotations || {});
        const history = [
          ...tab.history.slice(0, tab.historyIndex + 1),
          restoredAnnotations
        ];
        return {
          ...tab,
          readerState: {
            ...tab.readerState,
            currentPage: removed.readerSnapshot.currentPage,
            bookmarks: cloneValue(removed.readerSnapshot.bookmarks || []),
            ocrPages: cloneValue(removed.readerSnapshot.ocrPages || {})
          },
          history,
          historyIndex: history.length - 1
        };
      });
    }
    setPdfEditSession(current => ({
      ...current,
      history: current.history.slice(0, -1)
    }));
    showToast('Đã hoàn tác thay đổi cuối.');
  }, [pdfEditSession, pdfEditStatus, showToast, updateActiveTab]);

  const requestInsertPages = useCallback(async (page, position) => {
    if (pdfEditStatus) return;
    const insertFile = await chooseInsertPdf();
    if (!insertFile) return;
    setInsertDialog({ page, position, insertFile });
  }, [chooseInsertPdf, pdfEditStatus]);

  const applyInsertPages = useCallback(async sourcePages => {
    if (!insertDialog) return;
    const applied = await stagePdfEdit({
      mode: 'insert',
      insertFile: insertDialog.insertFile,
      currentPage: insertDialog.page,
      position: insertDialog.position,
      sourcePages
    });
    if (applied) setInsertDialog(null);
  }, [insertDialog, stagePdfEdit]);

  const saveEditedPdf = useCallback(async saveMode => {
    if (!activeTab || pdfEditStatus) return;
    if (saveMode === 'overwrite' && (!isTauriRuntime() || typeof activeTab.source !== 'string')) {
      showToast('Không thể ghi đè file được mở từ trình duyệt.', 'error');
      return;
    }

    setPdfEditStatus({ message: 'Đang đóng ghi chú và lưu PDF' });
    try {
      let outputBytes = pdfEditSession?.history.at(-1)?.bytes
        || pdfEditSession?.baseBytes;
      if (!outputBytes) {
        const fileBytes = await readFileBytes(activeTab.source || activeTab.path);
        if (!fileBytes) throw new Error('Không thể đọc PDF hiện tại.');
        outputBytes = new Uint8Array(fileBytes);
      }

      if (countAnnotations(annotations) > 0) {
        const editor = await import('./utils/pdfEditor');
        outputBytes = await editor.flattenAnnotations(outputBytes, annotations);
      }
      outputBytes = new Uint8Array(outputBytes);

      const baseName = activeTab.fileName.replace(/\.pdf$/i, '');
      const outputName = `${baseName}-da-chinh-sua.pdf`;
      const saved = saveMode === 'overwrite'
        ? await overwriteBinaryFile(activeTab.path, outputBytes)
        : await saveBinaryFile(outputName, outputBytes, 'pdf');
      if (!saved) return;

      for (const entry of pdfEditSession?.history || []) {
        Promise.resolve(entry.pdfDoc?.destroy?.()).catch(() => {});
      }
      pdfEditSessionRef.current = null;
      setPdfEditSession(null);

      if (saveMode === 'overwrite') {
        const refreshed = await loadPDF(activeTab.path, false);
        if (!refreshed) throw new Error('Đã ghi file nhưng không thể tải lại tài liệu.');
        const nextState = {
          ...readerState,
          currentPage: clampPage(readerState.currentPage, refreshed.totalPages),
          annotations: {}
        };
        const replacement = {
          ...activeTab,
          document: refreshed,
          readerState: nextState,
          history: [{}],
          historyIndex: 0
        };
        setTabs(previous => previous.map(tab => (
          tab.id === activeTab.id ? replacement : tab
        )));
        tabsRef.current = tabsRef.current.map(tab => (
          tab.id === activeTab.id ? replacement : tab
        ));
        activateDocument(refreshed);
        window.setTimeout(() => destroyPdfDocument(activeTab.document), 0);
        await saveDocumentState(activeTab.path, { ...nextState, annotations: {} });
      } else {
        const originalSnapshot = pdfEditSession?.history
          .find(entry => entry.readerSnapshot)?.readerSnapshot;
        if (originalSnapshot) {
          const restoredOriginal = {
            ...activeTab,
            readerState: {
              ...activeTab.readerState,
              currentPage: originalSnapshot.currentPage,
              bookmarks: cloneValue(originalSnapshot.bookmarks || []),
              ocrPages: cloneValue(originalSnapshot.ocrPages || {}),
              annotations: cloneValue(originalSnapshot.annotations || {})
            },
            history: [cloneValue(originalSnapshot.annotations || {})],
            historyIndex: 0
          };
          setTabs(previous => previous.map(tab => (
            tab.id === activeTab.id ? restoredOriginal : tab
          )));
          tabsRef.current = tabsRef.current.map(tab => (
            tab.id === activeTab.id ? restoredOriginal : tab
          ));
        }

        if (typeof saved === 'string') {
          await handleOpenFile(saved);
        } else {
          await handleOpenFile(new File([outputBytes], outputName, { type: 'application/pdf' }));
        }
      }

      setSavePdfOpen(false);
      showToast(saveMode === 'overwrite'
        ? 'Đã ghi đè PDF cùng toàn bộ ghi chú.'
        : 'Đã tạo PDF mới cùng toàn bộ ghi chú.');
    } catch (editError) {
      console.error(editError);
      showToast(editError.message || 'Không thể lưu PDF đã chỉnh sửa.', 'error');
    } finally {
      setPdfEditStatus(null);
    }
  }, [
    activeTab, activateDocument, annotations, handleOpenFile, loadPDF, pdfEditSession,
    pdfEditStatus, readerState, showToast
  ]);

  const exportAnnotations = useCallback(async () => {
    if (!activeTab) return;
    const payload = {
      format: 'antipdf-annotations',
      version: 1,
      document: {
        fileName: activeTab.fileName,
        filePath: activeTab.path,
        pageCount: activeTab.document.totalPages
      },
      bookmarks: readerState.bookmarks,
      annotations,
      exportedAt: new Date().toISOString()
    };
    const baseName = activeTab.fileName.replace(/\.pdf$/i, '');
    const saved = await saveTextFile(
      `${baseName}.antipdf.json`,
      JSON.stringify(payload, null, 2)
    );
    if (saved) showToast('Đã xuất ghi chú và đánh dấu.');
  }, [activeTab, annotations, readerState.bookmarks, showToast]);

  const runOcr = useCallback(async () => {
    if (!workingPdfDoc || ocrStatus) return;
    const pageNumber = readerState.currentPage;
    let page = null;
    let canvas = null;
    let renderTask = null;
    setOcrStatus({ message: 'Đang chuẩn bị OCR', progress: 0 });
    try {
      page = await workingPdfDoc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 2, rotation: 0 });
      canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      renderTask = schedulePdfRender(
        () => page.render({ canvasContext: canvas.getContext('2d'), viewport }),
        120
      );
      await renderTask.promise;
      const result = await recognizeCanvas(canvas, message => {
        setOcrStatus({
          message: message.status === 'recognizing text' ? 'Đang nhận dạng văn bản' : 'Đang tải bộ OCR',
          progress: Math.round((message.progress || 0) * 100)
        });
      });
      updateReaderState(state => ({
        ocrPages: { ...state.ocrPages, [pageNumber]: result }
      }));
      showToast(`OCR hoàn tất trang ${pageNumber}: ${result.words.length} từ.`);
    } catch (ocrError) {
      console.error(ocrError);
      showToast('OCR không thành công. Hãy kiểm tra kết nối mạng ở lần chạy đầu.', 'error');
    } finally {
      renderTask?.cancel();
      releaseCanvas(canvas);
      Promise.resolve(renderTask?.promise)
        .catch(() => {})
        .finally(() => page?.cleanup());
      setOcrStatus(null);
    }
  }, [ocrStatus, readerState.currentPage, showToast, updateReaderState, workingPdfDoc]);

  const canUndo = Boolean(activeTab && activeTab.historyIndex > 0);
  const canRedo = Boolean(activeTab && activeTab.historyIndex < activeTab.history.length - 1);

  return (
    <div className={`app-container ${isFullscreen ? 'is-fullscreen' : ''}`}>
      <TitleBar documentName={
        activeTab ? `${activeTab.fileName}${hasPendingPdfChanges ? ' *' : ''}` : undefined
      } />
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onActivate={activateTab}
        onClose={closeTab}
        onNewTab={openNewTabStart}
      />

      {activeTab && (
        <>
          <Toolbar
            currentPage={workingCurrentPage}
            totalPages={workingTotalPages}
            zoom={readerState.zoom}
            onZoomChange={zoom => updateReaderState({ zoom })}
            onPageChange={page => updateReaderState({
              currentPage: clampPage(page, workingTotalPages)
            })}
            onRotate={degrees => updateReaderState(state => ({ rotation: state.rotation + degrees }))}
            onOpenFile={handleOpenFile}
            onToggleSearch={() => setSearchOpen(value => !value)}
            onToggleSidebar={() => updateReaderState(state => ({ sidebarOpen: !state.sidebarOpen }))}
            onToggleTheme={toggleTheme}
            theme={theme}
            onPrint={() => window.print()}
            onFullscreen={toggleFullscreen}
            annotationMode={annotationMode}
            onSetAnnotationMode={mode => {
              setAnnotationMode(mode);
              setSnapshotMode(false);
            }}
            onUndo={undo}
            onRedo={redo}
            canUndo={canUndo}
            canRedo={canRedo}
            viewMode={readerState.viewMode}
            onViewModeChange={viewMode => updateReaderState({ viewMode })}
            onSnapshot={() => {
              setSnapshotMode(value => !value);
              setCapturedSnapshot(null);
              setAnnotationMode('off');
            }}
            snapshotMode={snapshotMode}
            isBookmarked={readerState.bookmarks.includes(readerState.currentPage)}
            onToggleBookmark={() => toggleBookmark(readerState.currentPage)}
            onToggleInfo={() => setInfoOpen(value => !value)}
            onExportAnnotations={exportAnnotations}
            onRunOcr={runOcr}
            ocrRunning={Boolean(ocrStatus)}
            onHeaderFooter={() => setHeaderFooterOpen(true)}
            onOpenPdfDefaults={openPdfDefaults}
          />
          {hasPendingPdfChanges && (
            <PdfEditBar
              pageChangeCount={pageChangeCount}
              annotationCount={annotationCount}
              lastChange={latestPdfEdit?.label || ''}
              busy={Boolean(pdfEditStatus)}
              onUndo={undoPdfEdit}
              onSave={() => setSavePdfOpen(true)}
            />
          )}
          {annotationMode !== 'off' && (
            <AnnotationPanel
              mode={annotationMode}
              tool={annotationTool}
              onSetTool={setAnnotationTool}
              penColor={penColor}
              onSetPenColor={setPenColor}
              penWidth={penWidth}
              onSetPenWidth={setPenWidth}
              textFont={textFont}
              onSetTextFont={setTextFont}
              textAlign={textAlign}
              onSetTextAlign={setTextAlign}
              onClearAnnotations={() => pushAnnotationState(readerState.currentPage, [])}
            />
          )}
        </>
      )}

      <main className={`main-content ${annotationMode !== 'off' ? 'with-annotation-panel' : ''}`}>
        {activeTab && (
          <Sidebar
            isOpen={readerState.sidebarOpen}
            pdfDoc={workingPdfDoc}
            currentPage={workingCurrentPage}
            totalPages={workingTotalPages}
            onGoToPage={page => updateReaderState({
              currentPage: clampPage(page, workingTotalPages)
            })}
            bookmarks={readerState.bookmarks}
            onToggleBookmark={toggleBookmark}
            outline={outline}
          />
        )}

        {activeTab ? (
          <PDFViewer
            pdfDoc={workingPdfDoc}
            totalPages={workingTotalPages}
            currentPage={workingCurrentPage}
            zoom={readerState.zoom}
            rotation={readerState.rotation}
            viewMode={readerState.viewMode}
            onPageChange={page => updateReaderState({ currentPage: page })}
            searchResults={searchResults}
            activeSearchIndex={activeSearchIndex}
            annotations={annotations}
            onAnnotationAdd={pushAnnotationState}
            annotationMode={annotationMode}
            annotationTool={annotationTool}
            penColor={penColor}
            penWidth={penWidth}
            textFont={textFont}
            textAlign={textAlign}
            snapshotMode={snapshotMode}
            onSnapshotCapture={handleSnapshotCapture}
            onSnapshotDeactivate={() => setSnapshotMode(false)}
            onDeletePage={page => stagePdfEdit({ mode: 'delete', pageNumbers: [page] })}
            onInsertPages={requestInsertPages}
            editBusy={Boolean(pdfEditStatus)}
          />
        ) : (
          <DropZone
            onOpenFile={handleOpenFile}
            recentFiles={recentFiles}
            onRemoveRecent={async path => {
              await removeRecentFile(path);
              await refreshRecent();
            }}
            onClearRecent={async () => {
              await clearRecentFiles();
              await refreshRecent();
            }}
            onOpenPdfDefaults={openPdfDefaults}
          />
        )}

        {activeTab && (
          <>
            <SearchModal
              isOpen={searchOpen}
              onClose={() => setSearchOpen(false)}
              pdfDoc={workingPdfDoc}
              totalPages={workingTotalPages}
              ocrPages={readerState.ocrPages}
              onNavigateToResult={(results, index) => {
                setSearchResults(results);
                setActiveSearchIndex(index);
                updateReaderState({ currentPage: results[index].page });
              }}
            />
            <DocumentInfoPanel
              open={infoOpen}
              metadata={metadata}
              totalPages={workingTotalPages}
              onClose={() => setInfoOpen(false)}
            />
          </>
        )}
      </main>

      {(loading || ocrStatus || pdfEditStatus) && (
        <div className="task-progress" role="status">
          <LoaderCircle size={18} className="spin" />
          <div>
            <strong>{pdfEditStatus?.message || ocrStatus?.message || 'Đang mở tài liệu'}</strong>
            {ocrStatus && <span>{ocrStatus.progress}%</span>}
          </div>
        </div>
      )}

      <SnapshotActionBar
        open={Boolean(capturedSnapshot)}
        busy={Boolean(ocrStatus)}
        onCopy={copySnapshot}
        onSave={saveSnapshotAsJpeg}
        onOcr={runSnapshotOcr}
        onClose={() => setCapturedSnapshot(null)}
      />

      <OcrResultDialog
        text={snapshotOcrText}
        onCopy={copySnapshotOcrText}
        onClose={() => setSnapshotOcrText(null)}
      />

      <InsertPagesDialog
        open={Boolean(insertDialog)}
        targetPage={insertDialog?.page || workingCurrentPage}
        position={insertDialog?.position || 'after-current'}
        insertFile={insertDialog?.insertFile || null}
        busy={Boolean(pdfEditStatus)}
        onChooseFile={async () => {
          const insertFile = await chooseInsertPdf();
          if (insertFile) setInsertDialog(current => ({ ...current, insertFile }));
        }}
        onApply={applyInsertPages}
        onClose={() => setInsertDialog(null)}
      />

      <HeaderFooterDialog
        open={headerFooterOpen}
        pdfDoc={workingPdfDoc}
        currentPage={workingCurrentPage}
        busy={Boolean(pdfEditStatus)}
        onApply={stagePdfEdit}
        onClose={() => setHeaderFooterOpen(false)}
      />

      <PdfSaveDialog
        open={savePdfOpen}
        fileName={activeTab?.fileName || ''}
        pageChangeCount={pageChangeCount}
        annotationCount={annotationCount}
        canOverwrite={Boolean(
          activeTab && isTauriRuntime() && typeof activeTab.source === 'string'
        )}
        busy={Boolean(pdfEditStatus)}
        onSave={saveEditedPdf}
        onClose={() => setSavePdfOpen(false)}
      />

      {error && (
        <div className="error-banner">
          <AlertCircle size={17} />
          Không thể đọc tài liệu PDF.
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Đóng"><X size={15} /></button>
        </div>
      )}
    </div>
  );
}
