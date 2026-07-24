import React from 'react';
import { FileText, Plus, X } from 'lucide-react';

export default function TabBar({ tabs, activeTabId, onActivate, onClose, onNewTab }) {
  if (!tabs.length) return null;

  return (
    <div className="tab-bar" role="tablist" aria-label="Tai lieu dang mo">
      <div className="tab-strip">
        {tabs.map(tab => (
          <div
            key={tab.id}
            className={`document-tab ${tab.id === activeTabId ? 'active' : ''}`}
            role="tab"
            aria-selected={tab.id === activeTabId}
            onClick={() => onActivate(tab.id)}
            title={tab.path}
          >
            <FileText size={15} />
            <span>{tab.fileName}</span>
            <button
              onClick={event => {
                event.stopPropagation();
                onClose(tab.id);
              }}
              title={`Dong ${tab.fileName}`}
              aria-label={`Dong ${tab.fileName}`}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      <button className="new-tab-btn" onClick={onNewTab} title="Tab moi" aria-label="Tab moi">
        <Plus size={17} />
      </button>
    </div>
  );
}
