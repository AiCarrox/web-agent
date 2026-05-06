import type { SlashCommandSpec } from '../slash/specs';

interface Props {
  text: string;
  items: SlashCommandSpec[];
  activeIndex: number;
  onPick(spec: SlashCommandSpec): void;
  onHover(index: number): void;
}

export function SlashCommandMenu({ text, items, activeIndex, onPick, onHover }: Props) {
  if (!text.trimStart().startsWith('/') || items.length === 0) return null;
  return (
    <div
      role="listbox"
      aria-label="Slash 命令"
      data-testid="slash-menu"
      style={menuStyle}
    >
      {items.map((it, i) => (
        <div
          key={it.name}
          role="option"
          aria-selected={i === activeIndex}
          data-testid={`slash-item-${it.name.slice(1)}`}
          style={i === activeIndex ? itemActiveStyle : itemStyle}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(it);
          }}
          onMouseEnter={() => onHover(i)}
        >
          <span style={nameStyle}>{it.name}</span>
          {it.params && <span style={paramStyle}>{it.params}</span>}
          <span style={hintStyle}>{it.hint}</span>
        </div>
      ))}
    </div>
  );
}

const menuStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: '100%',
  left: 0,
  right: 0,
  marginBottom: 6,
  background: '#fff',
  border: '1px solid #d6dae2',
  borderRadius: 8,
  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
  maxHeight: 240,
  overflowY: 'auto',
  zIndex: 30,
};
const itemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 10,
  padding: '8px 12px',
  fontSize: 13,
  cursor: 'pointer',
  color: '#1f2937',
};
const itemActiveStyle: React.CSSProperties = {
  ...itemStyle,
  background: '#eaf1ff',
};
const nameStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontWeight: 500,
  color: '#0b5fff',
};
const paramStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  color: '#6b7280',
};
const hintStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#5b6573',
  marginLeft: 'auto',
};
