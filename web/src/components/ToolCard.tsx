import type { TimelineEvent } from './EventTimeline';

interface Props {
  event: TimelineEvent;
}

export function ToolCard({ event }: Props) {
  const isCall = event.eventType === 'tool_call';
  const payload = isRecord(event.payload) ? event.payload : {};
  const name = pickString(payload, ['name', 'tool_name']) ?? '(unknown)';
  const id = pickString(payload, ['id', 'tool_use_id']) ?? '';
  const isError = payload.is_error === true;
  const kind = classifyTool(name);

  return (
    <div
      className={`event-row event-tool ${isCall ? 'tool-call' : 'tool-result'} tool-${kind}`}
      data-testid={`tool-card-${kind}`}
      data-tool-name={name}
      data-tool-kind={kind}
      style={cardStyle(isError)}
    >
      <div style={headerStyle}>
        <span style={badgeStyle(isCall, isError)}>
          {isCall ? '工具调用' : isError ? '工具失败' : '工具结果'}
        </span>
        <span style={nameStyle}>{name}</span>
        {id && <span style={idStyle}>#{id.slice(0, 8)}</span>}
        <span style={timeStyle}>
          {new Date(event.createdAt).toLocaleTimeString()}
        </span>
        <span style={seqStyle}>seq {event.seq}</span>
      </div>
      <Body kind={kind} isCall={isCall} payload={payload} />
    </div>
  );
}

type ToolKind = 'read' | 'edit' | 'write' | 'bash' | 'default';

function classifyTool(name: string): ToolKind {
  const n = name.toLowerCase();
  if (n === 'read' || n === 'readfile' || n === 'read_file') return 'read';
  if (n === 'edit' || n === 'edit_file' || n === 'str_replace' || n === 'multiedit') return 'edit';
  if (n === 'write' || n === 'write_file' || n === 'create_file') return 'write';
  if (n === 'bash' || n === 'shell' || n === 'command_execution' || n === 'exec') return 'bash';
  return 'default';
}

function Body({
  kind,
  isCall,
  payload,
}: {
  kind: ToolKind;
  isCall: boolean;
  payload: Record<string, unknown>;
}) {
  const input = isRecord(payload.input) ? payload.input : payload;
  switch (kind) {
    case 'read':
      return <ReadBody isCall={isCall} input={input} payload={payload} />;
    case 'edit':
      return <EditBody isCall={isCall} input={input} payload={payload} />;
    case 'write':
      return <WriteBody isCall={isCall} input={input} payload={payload} />;
    case 'bash':
      return <BashBody isCall={isCall} input={input} payload={payload} />;
    default:
      return (
        <pre style={preStyle} data-testid="tool-card-default-pre">
          {safeStringify(payload)}
        </pre>
      );
  }
}

function ReadBody({
  isCall,
  input,
  payload,
}: {
  isCall: boolean;
  input: Record<string, unknown>;
  payload: Record<string, unknown>;
}) {
  const path =
    pickString(input, ['file_path', 'path', 'filePath']) ??
    pickString(payload, ['file_path', 'path']) ??
    '(path?)';
  const offset = pickNumber(input, ['offset', 'start_line']);
  const limit = pickNumber(input, ['limit', 'lines']);
  const resultText = isCall ? null : extractStringContent(payload);
  const lineCount = resultText ? resultText.split(/\r?\n/).length : null;
  return (
    <div style={kvStyle}>
      <KV label="path">
        <code data-testid="tool-read-path" style={codeStyle}>{path}</code>
      </KV>
      {!isCall && lineCount !== null && (
        <KV label="lines">
          <code data-testid="tool-read-lines" style={codeStyle}>{lineCount}</code>
        </KV>
      )}
      {isCall && (offset !== null || limit !== null) && (
        <KV label="range">
          <code style={codeStyle}>
            offset={offset ?? 0}{limit !== null ? ` limit=${limit}` : ''}
          </code>
        </KV>
      )}
      {!isCall && resultText && (
        <pre style={preStyle} data-testid="tool-read-preview">{truncate(resultText, 600)}</pre>
      )}
    </div>
  );
}

function EditBody({
  isCall,
  input,
  payload,
}: {
  isCall: boolean;
  input: Record<string, unknown>;
  payload: Record<string, unknown>;
}) {
  const path =
    pickString(input, ['file_path', 'path', 'filePath']) ??
    pickString(payload, ['file_path', 'path']) ??
    '(path?)';
  const oldStr = pickString(input, ['old_string', 'oldString']) ?? '';
  const newStr = pickString(input, ['new_string', 'newString']) ?? '';
  const diffLines = diffPreview(oldStr, newStr);
  return (
    <div style={kvStyle}>
      <KV label="path">
        <code data-testid="tool-edit-path" style={codeStyle}>{path}</code>
      </KV>
      {isCall && (oldStr || newStr) && (
        <pre style={diffStyle} data-testid="tool-edit-diff">
          {diffLines.map((l, i) => (
            <span key={i} style={diffLineStyle(l.kind)}>{l.text}{'\n'}</span>
          ))}
        </pre>
      )}
      {!isCall && (
        <pre style={preStyle} data-testid="tool-edit-result">
          {extractStringContent(payload) || safeStringify(payload)}
        </pre>
      )}
    </div>
  );
}

function WriteBody({
  isCall,
  input,
  payload,
}: {
  isCall: boolean;
  input: Record<string, unknown>;
  payload: Record<string, unknown>;
}) {
  const path =
    pickString(input, ['file_path', 'path', 'filePath']) ??
    pickString(payload, ['file_path', 'path']) ??
    '(path?)';
  const content = pickString(input, ['content', 'text']);
  const size = content !== null ? content.length : pickNumber(payload, ['size', 'bytes']);
  return (
    <div style={kvStyle}>
      <KV label="path">
        <code data-testid="tool-write-path" style={codeStyle}>{path}</code>
      </KV>
      {size !== null && (
        <KV label="size">
          <code data-testid="tool-write-size" style={codeStyle}>{size}B</code>
        </KV>
      )}
      {isCall && content && (
        <pre style={preStyle} data-testid="tool-write-preview">{truncate(content, 600)}</pre>
      )}
      {!isCall && (
        <pre style={preStyle} data-testid="tool-write-result">
          {extractStringContent(payload) || safeStringify(payload)}
        </pre>
      )}
    </div>
  );
}

function BashBody({
  isCall,
  input,
  payload,
}: {
  isCall: boolean;
  input: Record<string, unknown>;
  payload: Record<string, unknown>;
}) {
  const command =
    pickString(input, ['command', 'cmd', 'script']) ??
    pickString(payload, ['command', 'cmd', 'script']) ??
    '(cmd?)';
  const exit = pickNumber(payload, ['exit_code', 'exitCode', 'returncode']);
  const stdout = pickString(payload, ['stdout', 'output']) ?? extractStringContent(payload);
  const stderr = pickString(payload, ['stderr']);
  return (
    <div style={kvStyle}>
      <KV label="command">
        <code data-testid="tool-bash-command" style={codeStyle}>{command}</code>
      </KV>
      {!isCall && exit !== null && (
        <KV label="exit_code">
          <code
            data-testid="tool-bash-exit-code"
            style={{ ...codeStyle, color: exit === 0 ? '#0a7d33' : '#a02020' }}
          >
            {exit}
          </code>
        </KV>
      )}
      {!isCall && stdout && (
        <pre style={preStyle} data-testid="tool-bash-stdout">{truncate(stdout, 800)}</pre>
      )}
      {!isCall && stderr && (
        <pre style={{ ...preStyle, color: '#8a1f1f' }} data-testid="tool-bash-stderr">
          {truncate(stderr, 600)}
        </pre>
      )}
    </div>
  );
}

function KV({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={kvRowStyle}>
      <span style={kvLabelStyle}>{label}</span>
      <span style={kvValueStyle}>{children}</span>
    </div>
  );
}

function diffPreview(oldStr: string, newStr: string): Array<{ kind: 'add' | 'del' | 'ctx'; text: string }> {
  const lines: Array<{ kind: 'add' | 'del' | 'ctx'; text: string }> = [];
  if (oldStr) for (const l of oldStr.split(/\r?\n/).slice(0, 20)) lines.push({ kind: 'del', text: `- ${l}` });
  if (newStr) for (const l of newStr.split(/\r?\n/).slice(0, 20)) lines.push({ kind: 'add', text: `+ ${l}` });
  if (lines.length === 0) lines.push({ kind: 'ctx', text: '(空 diff)' });
  return lines;
}

function extractStringContent(payload: Record<string, unknown>): string {
  if (typeof payload.content === 'string') return payload.content;
  if (Array.isArray(payload.content)) {
    const parts: string[] = [];
    for (const p of payload.content) {
      if (typeof p === 'string') parts.push(p);
      else if (isRecord(p) && typeof p.text === 'string') parts.push(p.text);
    }
    if (parts.length > 0) return parts.join('\n');
  }
  if (typeof payload.text === 'string') return payload.text;
  if (typeof payload.result === 'string') return payload.result;
  return '';
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + `\n… (${s.length - max} more chars truncated)`;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return null;
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

function safeStringify(v: unknown): string {
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

function cardStyle(isError: boolean): React.CSSProperties {
  return {
    border: `1px solid ${isError ? '#f4b3b3' : '#cfd8e8'}`,
    background: isError ? '#fff7f7' : '#f5f8ff',
    borderRadius: 6,
    padding: '8px 12px',
    margin: '8px 0',
  };
}
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 12,
  marginBottom: 6,
};
function badgeStyle(isCall: boolean, isError: boolean): React.CSSProperties {
  const color = isError ? '#a02020' : isCall ? '#0b5fff' : '#0a7d33';
  const bg = isError ? '#fdecec' : isCall ? '#eaf1ff' : '#e7f5ec';
  return {
    color,
    background: bg,
    border: `1px solid ${color}33`,
    borderRadius: 10,
    padding: '1px 8px',
    fontSize: 11,
    fontWeight: 500,
  };
}
const nameStyle: React.CSSProperties = {
  fontWeight: 500,
  color: '#222',
};
const idStyle: React.CSSProperties = {
  color: '#888',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};
const timeStyle: React.CSSProperties = { color: '#999', marginLeft: 'auto' };
const seqStyle: React.CSSProperties = { color: '#bbb', fontSize: 11 };
const preStyle: React.CSSProperties = {
  margin: '4px 0 0',
  fontSize: 12,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  background: '#fff',
  padding: 8,
  borderRadius: 4,
  border: '1px solid #e6ecf5',
  maxHeight: 240,
  overflow: 'auto',
};
const kvStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 12,
};
const kvRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  alignItems: 'baseline',
};
const kvLabelStyle: React.CSSProperties = {
  color: '#5b6573',
  minWidth: 64,
  fontSize: 11,
};
const kvValueStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
};
const codeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  color: '#1c4480',
  fontSize: 12,
  wordBreak: 'break-all',
};
const diffStyle: React.CSSProperties = {
  ...preStyle,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 11,
  background: '#0b1426',
  color: '#e6ecf5',
  border: 'none',
};
function diffLineStyle(kind: 'add' | 'del' | 'ctx'): React.CSSProperties {
  if (kind === 'add') return { color: '#73e0a9' };
  if (kind === 'del') return { color: '#ff9aa8' };
  return { color: '#8aa0c0' };
}
