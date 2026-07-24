import React from 'react';
import { Minus, Square, X, BookOpen } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '../utils/tauriBridge';

function runWindowAction(action) {
  if (isTauriRuntime()) action(getCurrentWindow());
}

export default function TitleBar({ documentName }) {
  return (
    <div data-tauri-drag-region className="title-bar glass glass-border-bottom">
      <div className="title-bar-left" data-tauri-drag-region>
        <BookOpen size={16} className="text-accent" />
        <span data-tauri-drag-region>Anti PDF Reader</span>
        {documentName && <span className="title-document" data-tauri-drag-region>· {documentName}</span>}
      </div>
      <div className="title-bar-right">
        <button className="window-btn minimize" onClick={() => runWindowAction(windowHandle => windowHandle.minimize())} title="Thu nhỏ" aria-label="Thu nhỏ">
          <Minus size={16} />
        </button>
        <button className="window-btn maximize" onClick={() => runWindowAction(windowHandle => windowHandle.toggleMaximize())} title="Phóng to hoặc khôi phục" aria-label="Phóng to hoặc khôi phục">
          <Square size={12} />
        </button>
        <button className="window-btn close" onClick={() => runWindowAction(windowHandle => windowHandle.close())} title="Đóng ứng dụng" aria-label="Đóng ứng dụng">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
