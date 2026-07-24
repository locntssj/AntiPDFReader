import React from 'react';
import { Pen, Highlighter, Square, Circle, ArrowUpRight, Trash2, Eraser, Type, AlignLeft, AlignCenter, AlignRight, MousePointer2 } from 'lucide-react';

const COLORS = [
  '#dc2626', // Red
  '#ea580c', // Orange
  '#eab308', // Yellow
  '#16a34a', // Green
  '#2563eb', // Blue
  '#9333ea', // Purple
  '#ec4899', // Pink
  '#000000', // Black
  '#ffffff', // White
];

const FONTS = [
  { id: 'Inter', label: 'Inter' },
  { id: 'Roboto', label: 'Roboto' },
  { id: 'Times New Roman', label: 'Times New' },
  { id: 'Courier New', label: 'Courier' },
];

export default function AnnotationPanel({
  mode, tool, onSetTool,
  penColor, onSetPenColor,
  penWidth, onSetPenWidth,
  textFont, onSetTextFont,
  textAlign, onSetTextAlign,
  onClearAnnotations
}) {
  const drawTools = [
    { id: 'select', icon: MousePointer2, label: 'Chọn & Di chuyển' },
    { id: 'pen', icon: Pen, label: 'Bút vẽ' },
    { id: 'highlighter', icon: Highlighter, label: 'Bút dạ' },
    { id: 'rect', icon: Square, label: 'Hình vuông' },
    { id: 'circle', icon: Circle, label: 'Hình tròn' },
    { id: 'arrow', icon: ArrowUpRight, label: 'Mũi tên' },
    { id: 'eraser', icon: Eraser, label: 'Cục tẩy' },
  ];

  const textTools = [
    { id: 'select', icon: MousePointer2, label: 'Chọn & Di chuyển' },
    { id: 'text', icon: Type, label: 'Nhập chữ' }
  ];

  const activeTools = mode === 'text' ? textTools : drawTools;

  React.useEffect(() => {
    if (mode === 'text' && !textTools.some(t => t.id === tool)) onSetTool('text');
    if (mode === 'draw' && tool === 'text') onSetTool('pen');
  }, [mode, tool, onSetTool]);

  return (
    <div className="annotation-panel glass glass-border-bottom animate-fade-in">
      {mode === 'draw' && (
        <div className="annotation-panel-section">
          {activeTools.map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={`tool-btn ${tool === t.id ? 'active' : ''}`}
                onClick={() => onSetTool(t.id)}
                title={t.label}
              >
                <Icon size={18} />
              </button>
            );
          })}
        </div>
      )}

      {mode === 'text' && (
        <div className="annotation-panel-section" style={{ gap: '8px' }}>
          {activeTools.map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={`tool-btn ${tool === t.id ? 'active' : ''}`}
                onClick={() => onSetTool(t.id)}
                title={t.label}
              >
                <Icon size={18} />
              </button>
            );
          })}

          <div className="toolbar-separator" style={{ margin: '0 4px', height: '24px' }} />

          <select 
            value={textFont} 
            onChange={(e) => onSetTextFont(e.target.value)}
            style={{ padding: '4px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', outline: 'none' }}
          >
            {FONTS.map(f => (
              <option key={f.id} value={f.id} style={{ fontFamily: f.id }}>{f.label}</option>
            ))}
          </select>

          <div style={{ display: 'flex', gap: '2px', border: '1px solid var(--border-color)', borderRadius: '4px', overflow: 'hidden' }}>
            <button className={`tool-btn ${textAlign === 'left' ? 'active' : ''}`} style={{ borderRadius: 0, width: '28px', height: '28px' }} onClick={() => onSetTextAlign('left')}><AlignLeft size={16} /></button>
            <button className={`tool-btn ${textAlign === 'center' ? 'active' : ''}`} style={{ borderRadius: 0, width: '28px', height: '28px' }} onClick={() => onSetTextAlign('center')}><AlignCenter size={16} /></button>
            <button className={`tool-btn ${textAlign === 'right' ? 'active' : ''}`} style={{ borderRadius: 0, width: '28px', height: '28px' }} onClick={() => onSetTextAlign('right')}><AlignRight size={16} /></button>
          </div>
        </div>
      )}

      <div className="toolbar-separator" style={{ margin: '0 8px', height: '24px' }} />

      <div className="annotation-panel-section">
        <div className="color-grid">
          {COLORS.map(c => (
            <button
              type="button"
              key={c}
              className={`color-swatch ${penColor === c ? 'active' : ''}`}
              style={{ backgroundColor: c }}
              onClick={() => onSetPenColor(c)}
              title={`Chọn màu ${c}`}
              aria-label={`Chọn màu ${c}`}
            />
          ))}
          <input 
            type="color"
            value={penColor}
            onChange={(e) => onSetPenColor(e.target.value)}
            className="color-picker-input"
            title="Màu tùy chỉnh"
          />
        </div>
      </div>

      <div className="toolbar-separator" style={{ margin: '0 8px', height: '24px' }} />

      <div className="annotation-panel-section" style={{ gap: '8px' }}>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Cỡ:</span>
        <input 
          type="range"
          min="1"
          max="20"
          value={penWidth}
          onChange={(e) => onSetPenWidth(parseInt(e.target.value))}
          className="size-slider"
          style={{ width: '80px', accentColor: penColor }}
        />
        <span style={{ fontSize: '12px', minWidth: '24px', color: 'var(--text-muted)' }}>{penWidth}</span>
      </div>

      <div style={{ flex: 1 }} />

      <div className="annotation-panel-section">
        <button className="toolbar-btn text-danger" onClick={onClearAnnotations} title="Xóa tất cả ghi chú trang này">
          <Trash2 size={18} />
        </button>
      </div>
    </div>
  );
}
