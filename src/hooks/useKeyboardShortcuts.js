import { useEffect } from 'react';

export function useKeyboardShortcuts(callbacks) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (callbacks.onOpenFile) callbacks.onOpenFile();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (callbacks.onSearch) callbacks.onSearch();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (callbacks.onPrint) callbacks.onPrint();
      }
      if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        if (callbacks.onZoomIn) callbacks.onZoomIn();
      }
      if (e.ctrlKey && e.key === '-') {
        e.preventDefault();
        if (callbacks.onZoomOut) callbacks.onZoomOut();
      }
      if (e.key === 'PageDown') {
        e.preventDefault();
        if (callbacks.onNextPage) callbacks.onNextPage();
      }
      if (e.key === 'PageUp') {
        e.preventDefault();
        if (callbacks.onPrevPage) callbacks.onPrevPage();
      }
      if (e.key === 'F11') {
        e.preventDefault();
        if (callbacks.onFullscreen) callbacks.onFullscreen();
      }
      if (e.key === 'Escape') {
        if (callbacks.onEscape) callbacks.onEscape();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [callbacks]);
}
