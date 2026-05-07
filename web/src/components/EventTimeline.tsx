import { useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { ToolCard } from './ToolCard';

export interface TimelineEvent {
  seq: number;
  runId: string;
  eventType: string;
  payload: unknown;
  createdAt: number;
}

type TimelineItem =
  | { kind: 'event'; event: TimelineEvent }
  | { kind: 'tool-group'; runId: string; events: TimelineEvent[] };

interface Props {
  events: TimelineEvent[];
  emptyHint?: string;
}

export function EventTimeline({ events, emptyHint }: Props) {
  const items = useMemo(() => groupTimelineItems(events), [events]);
  if (events.length === 0) {
    return <div style={emptyStyle}>{emptyHint ?? '尚无事件。'}</div>;
  }
  return (
    <div className="event-timeline" style={timelineStyle}>
      {items.map((item) =>
        item.kind === 'event' ? (
          <EventRow key={`${item.event.runId}-${item.event.seq}`} ev={item.event} />
        ) : (
          <ToolGroupRow
            key={`${item.runId}-tools-${item.events[0]?.seq ?? 'empty'}`}
            events={item.events}
          />
        ),
      )}
    </div>
  );
}

function groupTimelineItems(events: TimelineEvent[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  let current: TimelineEvent[] = [];
  for (const ev of events) {
    if (ev.eventType === 'tool_call' || ev.eventType === 'tool_result') {
      current.push(ev);
      continue;
    }
    if (current.length > 0) {
      items.push({ kind: 'tool-group', runId: current[0]!.runId, events: current });
      current = [];
    }
    items.push({ kind: 'event', event: ev });
  }
  if (current.length > 0) {
    items.push({ kind: 'tool-group', runId: current[0]!.runId, events: current });
  }
  return items;
}

function ToolGroupRow({ events }: { events: TimelineEvent[] }) {
  const [open, setOpen] = useState(false);
  const failed = events.some((ev) => isRecord(ev.payload) && ev.payload.is_error === true);
  const names = Array.from(new Set(events.map(toolEventName).filter(Boolean))).slice(0, 3);
  const label = names.length > 0 ? names.join(' / ') : '工具调用';
  return (
    <div className="event-row event-tool-group" style={toolGroupStyle(failed)}>
      <button type="button" onClick={() => setOpen((v) => !v)} style={toolGroupHeaderStyle}>
        <span style={toolGroupChevronStyle}>{open ? '▾' : '▸'}</span>
        <span style={toolGroupTitleStyle}>工具调用</span>
        <span style={toolGroupMetaStyle}>{events.length} 条 · {label}</span>
      </button>
      {open && (
        <div style={toolGroupBodyStyle}>
          {events.map((ev) => (
            <ToolCard key={`${ev.runId}-${ev.seq}`} event={ev} />
          ))}
        </div>
      )}
    </div>
  );
}

function toolEventName(ev: TimelineEvent): string {
  const payload = isRecord(ev.payload) ? ev.payload : {};
  const input = isRecord(payload.input) ? payload.input : payload;
  const v = payload.name ?? payload.tool_name ?? input.name ?? '';
  return typeof v === 'string' ? v : '';
}

function EventRow({ ev }: { ev: TimelineEvent }) {
  switch (ev.eventType) {
    case 'text_delta':
      return <TextDeltaRow ev={ev} />;
    case 'tool_call':
    case 'tool_result':
      return <ToolCard event={ev} />;
    case 'notice':
      return <NoticeRow ev={ev} />;
    case 'error':
      return <ErrorRow ev={ev} />;
    case 'cost':
      return <CostRow ev={ev} />;
    case 'done':
      return <DoneRow ev={ev} />;
    case 'slash.help':
      return <SlashHelpRow ev={ev} />;
    case 'slash.cost':
      return <SlashCostRow ev={ev} />;
    default:
      return <DefaultRow ev={ev} />;
  }
}

function SlashHelpRow({ ev }: { ev: TimelineEvent }) {
  const payload = isRecord(ev.payload) ? ev.payload : {};
  const raw = payload.commands;
  const commands: Array<{ name: string; hint: string; params?: string }> = Array.isArray(raw)
    ? (raw as unknown[]).flatMap((c) => {
        if (!isRecord(c) || typeof c.name !== 'string' || typeof c.hint !== 'string') return [];
        const params = typeof c.params === 'string' ? c.params : undefined;
        return [{ name: c.name, hint: c.hint, params }];
      })
    : [];
  return (
    <div className="event-row event-slash-help" data-testid="slash-help-card" style={cardStyle}>
      <EventMeta ev={ev} label="slash · help" labelColor="#0b5fff" />
      <div style={cardTitleStyle}>Slash 命令 ({commands.length})</div>
      <div style={cardListStyle}>
        {commands.map((c) => (
          <div
            key={c.name}
            data-testid={`slash-help-row-${c.name.slice(1)}`}
            style={cardRowStyle}
          >
            <code style={cardCodeStyle}>{c.name}</code>
            {c.params && <code style={cardParamStyle}>{c.params}</code>}
            <span style={cardHintStyle}>{c.hint}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlashCostRow({ ev }: { ev: TimelineEvent }) {
  const payload = isRecord(ev.payload) ? ev.payload : {};
  const cost = typeof payload.totalCostUsd === 'number' ? payload.totalCostUsd : 0;
  const inputT = typeof payload.inputTokens === 'number' ? payload.inputTokens : 0;
  const outputT = typeof payload.outputTokens === 'number' ? payload.outputTokens : 0;
  const events = typeof payload.events === 'number' ? payload.events : 0;
  return (
    <div className="event-row event-slash-cost" data-testid="slash-cost-card" style={cardStyle}>
      <EventMeta ev={ev} label="slash · cost" labelColor="#0b5fff" />
      <div style={cardTitleStyle}>本会话累计成本</div>
      <div style={cardKvGrid}>
        <span style={cardKvLabel}>cost_usd</span>
        <code data-testid="slash-cost-cost-usd" style={cardKvValue}>
          {cost.toFixed(6)}
        </code>
        <span style={cardKvLabel}>input_tokens</span>
        <code data-testid="slash-cost-input-tokens" style={cardKvValue}>
          {inputT}
        </code>
        <span style={cardKvLabel}>output_tokens</span>
        <code data-testid="slash-cost-output-tokens" style={cardKvValue}>
          {outputT}
        </code>
        <span style={cardKvLabel}>events</span>
        <code style={cardKvValue}>{events}</code>
      </div>
    </div>
  );
}

function TextDeltaRow({ ev }: { ev: TimelineEvent }) {
  const html = useMemo(() => renderMarkdownSafe(extractText(ev.payload)), [ev.payload]);
  return (
    <div className="event-row event-text-delta" style={textDeltaStyle}>
      <EventMeta ev={ev} label="text" labelColor="#444" />
      <div
        className="event-md"
        style={mdStyle}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

function NoticeRow({ ev }: { ev: TimelineEvent }) {
  const payload = isRecord(ev.payload) ? ev.payload : {};
  const lvl = payload.level === 'warn' ? 'warn' : payload.level === 'error' ? 'error' : 'info';
  const code = typeof payload.code === 'string' ? payload.code : null;
  const message =
    typeof payload.message === 'string' ? payload.message : safeStringify(ev.payload);
  return (
    <div
      className={`event-row event-notice notice-${lvl}`}
      style={noticeStyle(lvl)}
    >
      <span style={noticeIconStyle(lvl)}>{noticeIcon(lvl)}</span>
      <span className="notice-body" style={noticeBodyStyle}>
        {code && <strong style={noticeCodeStyle}>{code}</strong>}
        <span>{message}</span>
      </span>
      <span style={noticeMetaStyle}>
        seq {ev.seq} · {new Date(ev.createdAt).toLocaleTimeString()}
      </span>
    </div>
  );
}

function ErrorRow({ ev }: { ev: TimelineEvent }) {
  const payload = isRecord(ev.payload) ? ev.payload : {};
  const code = typeof payload.code === 'string' ? payload.code : 'error';
  const message =
    typeof payload.message === 'string' ? payload.message : safeStringify(ev.payload);
  return (
    <div className="event-row event-error" style={errorStyle}>
      <EventMeta ev={ev} label={`error · ${code}`} labelColor="#a02020" />
      <div style={errorBodyStyle}>{message}</div>
    </div>
  );
}

function CostRow({ ev }: { ev: TimelineEvent }) {
  return <div className="event-row event-cost" style={costLineStyle}>{formatCostSummary(ev.payload)}</div>;
}

function formatCostSummary(payload: unknown): string {
  const p = isRecord(payload) ? payload : {};
  const usage = isRecord(p.usage) ? p.usage : {};
  const runtime = p.runtime === 'codex' ? 'codex' : 'claude';
  if (runtime === 'codex') {
    return [
      `输入 ${formatNum(usage.input_tokens)}`,
      `缓存输入 ${formatNum(usage.cached_input_tokens)}`,
      `输出 ${formatNum(usage.output_tokens)}`,
      `推理输出 ${formatNum(usage.reasoning_output_tokens)}`,
    ].join(' · ');
  }
  return [
    `耗时 ${formatDuration(p.duration_ms)}`,
    `输入 ${formatNum(usage.input_tokens)}`,
    `缓存创建输入 ${formatNum(usage.cache_creation_input_tokens)}`,
    `缓存读取输入 ${formatNum(usage.cache_read_input_tokens)}`,
    `输出 ${formatNum(usage.output_tokens)}`,
  ].join(' · ');
}

function formatNum(v: unknown): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString() : '-';
}

function formatDuration(v: unknown): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '-';
  return `${v.toLocaleString()}ms`;
}

function DoneRow({ ev }: { ev: TimelineEvent }) {
  const payload = isRecord(ev.payload) ? ev.payload : {};
  const sub = typeof payload.subtype === 'string' ? payload.subtype : 'done';
  return (
    <div className="event-row event-done" style={doneStyle}>
      <EventMeta ev={ev} label={`done · ${sub}`} labelColor="#0a7d33" />
    </div>
  );
}

function DefaultRow({ ev }: { ev: TimelineEvent }) {
  return (
    <div className="event-row event-other" style={defaultStyle}>
      <EventMeta ev={ev} label={ev.eventType} labelColor="#666" />
      <pre style={subtlePreStyle}>{safeStringify(ev.payload)}</pre>
    </div>
  );
}

function EventMeta({
  ev,
  label,
  labelColor,
}: {
  ev: TimelineEvent;
  label: string;
  labelColor: string;
}) {
  return (
    <div style={metaStyle}>
      <span style={{ color: labelColor, fontWeight: 500 }}>{label}</span>
      <span style={{ color: '#bbb' }}>seq {ev.seq}</span>
      <span style={{ color: '#999', marginLeft: 'auto' }}>
        {new Date(ev.createdAt).toLocaleTimeString()}
      </span>
    </div>
  );
}

export function renderMarkdownSafe(text: string): string {
  if (!text) return '';
  const raw = marked.parse(text, { breaks: true, gfm: true, async: false }) as string;
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}

function extractText(payload: unknown): string {
  if (typeof payload === 'string') return payload;
  if (isRecord(payload)) {
    if (typeof payload.text === 'string') return payload.text;
    if (typeof payload.content === 'string') return payload.content;
  }
  return safeStringify(payload);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function safeStringify(v: unknown): string {
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

function noticeIcon(lvl: 'info' | 'warn' | 'error'): string {
  if (lvl === 'error') return '✕';
  if (lvl === 'warn') return '!';
  return 'i';
}

const timelineStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};
const emptyStyle: React.CSSProperties = {
  textAlign: 'center',
  color: '#888',
  padding: '60px 20px',
  fontSize: 13,
};
const metaStyle: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  alignItems: 'center',
  fontSize: 11,
  marginBottom: 4,
};

const textDeltaStyle: React.CSSProperties = {
  borderBottom: '1px solid #eee',
  padding: '8px 0',
};
const mdStyle: React.CSSProperties = {
  fontSize: 14,
  lineHeight: 1.55,
  color: '#222',
  wordBreak: 'break-word',
};

function noticeStyle(lvl: 'info' | 'warn' | 'error'): React.CSSProperties {
  const palette =
    lvl === 'error'
      ? { bg: '#fff0f0', border: '#f4b3b3', fg: '#8a1f1f' }
      : lvl === 'warn'
        ? { bg: '#fff7e0', border: '#f1d089', fg: '#7a5300' }
        : { bg: '#eef5ff', border: '#b6c9eb', fg: '#1c4480' };
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    background: palette.bg,
    border: `1px solid ${palette.border}`,
    borderLeft: `4px solid ${palette.fg}`,
    color: palette.fg,
    padding: '8px 12px',
    borderRadius: 4,
    margin: '8px 0',
    fontSize: 13,
    fontWeight: 500,
  };
}
function noticeIconStyle(lvl: 'info' | 'warn' | 'error'): React.CSSProperties {
  const fg = lvl === 'error' ? '#8a1f1f' : lvl === 'warn' ? '#7a5300' : '#1c4480';
  return {
    display: 'inline-flex',
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    border: `1px solid ${fg}`,
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 700,
    flexShrink: 0,
  };
}
const noticeBodyStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  gap: 8,
  alignItems: 'baseline',
  flexWrap: 'wrap',
};
const noticeCodeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  background: 'rgba(0,0,0,0.05)',
  padding: '1px 6px',
  borderRadius: 3,
};
const noticeMetaStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 400,
  opacity: 0.7,
  whiteSpace: 'nowrap',
};

const errorStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '8px 12px',
  borderRadius: 4,
  margin: '8px 0',
};
const errorBodyStyle: React.CSSProperties = {
  fontSize: 13,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
};

const costLineStyle: React.CSSProperties = {
  color: '#888',
  fontSize: 11,
  lineHeight: 1.4,
  padding: '4px 0 8px',
  borderBottom: '1px solid #eee',
};
const doneStyle: React.CSSProperties = {
  borderBottom: '1px solid #eee',
  padding: '6px 0',
};
const defaultStyle: React.CSSProperties = {
  borderBottom: '1px solid #eee',
  padding: '6px 0',
};
const subtlePreStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  background: '#f5f5f5',
  padding: 6,
  borderRadius: 4,
  color: '#555',
};

function toolGroupStyle(failed: boolean): React.CSSProperties {
  return {
    border: `1px solid ${failed ? '#f4b3b3' : '#e3e8f2'}`,
    background: failed ? '#fff7f7' : '#f8f9fb',
    borderRadius: 6,
    margin: '6px 0',
  };
}
const toolGroupHeaderStyle: React.CSSProperties = {
  width: '100%',
  border: 'none',
  background: 'transparent',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 10px',
  cursor: 'pointer',
  textAlign: 'left',
  font: 'inherit',
};
const toolGroupChevronStyle: React.CSSProperties = { color: '#777', fontSize: 11 };
const toolGroupTitleStyle: React.CSSProperties = { color: '#555', fontSize: 12, fontWeight: 500 };
const toolGroupMetaStyle: React.CSSProperties = { color: '#888', fontSize: 11 };
const toolGroupBodyStyle: React.CSSProperties = { padding: '0 8px 8px' };

const cardStyle: React.CSSProperties = {
  border: '1px solid #c5d6f5',
  background: '#f6faff',
  borderRadius: 6,
  padding: '10px 12px',
  margin: '8px 0',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};
const cardTitleStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: '#1c4480',
};
const cardListStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};
const cardRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 8,
  fontSize: 12,
};
const cardCodeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  color: '#0b5fff',
  fontWeight: 500,
};
const cardParamStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  color: '#6b7280',
  fontSize: 11,
};
const cardHintStyle: React.CSSProperties = {
  color: '#374151',
  fontSize: 12,
};
const cardKvGrid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'auto 1fr',
  gap: '4px 12px',
  fontSize: 12,
};
const cardKvLabel: React.CSSProperties = {
  color: '#5b6573',
};
const cardKvValue: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  color: '#1c4480',
};
