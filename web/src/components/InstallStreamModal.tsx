import { useEffect, useRef, useState } from 'react';
import { installEnvironmentComponent, type ApiError, type InstallSseLine } from '../lib/api';

interface Line {
  kind: 'stdout' | 'stderr' | 'error' | 'done';
  text: string;
}

interface InstallStreamModalProps {
  open: boolean;
  component: 'claude' | 'codex';
  onClose: () => void;
  onDone?: (exitCode: number | null) => void;
}

export function InstallStreamModal({ open, component, onClose, onDone }: InstallStreamModalProps) {
  const [lines, setLines] = useState<Line[]>([]);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!open) return;
    setLines([]);
    setExitCode(null);
    setDone(false);
    setError(null);
    setRunning(true);
    const ctl = new AbortController();
    abortRef.current = ctl;

    void installEnvironmentComponent(component, {
      signal: ctl.signal,
      onLine: (l: InstallSseLine) => {
        if ('stream' in l && (l.stream === 'stdout' || l.stream === 'stderr')) {
          setLines((prev) => [...prev, { kind: l.stream, text: l.line }]);
        } else if ('error' in l && l.error === true) {
          setLines((prev) => [...prev, { kind: 'error', text: `error (exitCode=${l.exitCode ?? 'null'})` }]);
        } else if ('done' in l && l.done === true) {
          setLines((prev) => [...prev, { kind: 'done', text: `done (exitCode=${l.exitCode ?? 'null'})` }]);
        }
      },
      onError: (err: ApiError) => {
        setError(err.message ?? String(err.code));
        setRunning(false);
      },
      onDone: (ec) => {
        setExitCode(ec);
        setDone(true);
        setRunning(false);
        onDoneRef.current?.(ec);
      },
    });

    return () => {
      ctl.abort();
      abortRef.current = null;
    };
  }, [open, component]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  if (!open) return null;

  function handleCancelClose() {
    if (running) {
      abortRef.current?.abort();
      setRunning(false);
    }
    onClose();
  }

  const status = error
    ? `错误：${error}`
    : done
      ? exitCode === 0
        ? `完成 (exit ${exitCode})`
        : `失败 (exit ${exitCode ?? 'null'})`
      : '运行中…';
  const statusKind: 'running' | 'success' | 'fail' = error
    ? 'fail'
    : done
      ? exitCode === 0
        ? 'success'
        : 'fail'
      : 'running';

  return (
    <div style={scrimStyle} data-testid="install-modal-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-modal-title"
        style={dialogStyle}
        data-testid="install-modal"
        data-component={component}
        data-status={statusKind}
      >
        <div style={headerStyle}>
          <div>
            <div id="install-modal-title" style={titleStyle}>
              安装 <span data-testid="install-modal-component">{component}</span>
            </div>
            <div style={subtitleStyle}>SSE 实时流式日志</div>
          </div>
          <span style={statusBadgeStyle(statusKind)} data-testid="install-modal-status">
            {status}
          </span>
        </div>
        <div ref={scrollRef} style={logBodyStyle}>
          {lines.length === 0 && !error && (
            <div style={emptyHintStyle} data-testid="install-modal-empty">
              等待输出…
            </div>
          )}
          {lines.map((ln, i) => (
            <div
              key={i}
              data-testid="install-modal-line"
              data-kind={ln.kind}
              style={lineStyle(ln.kind)}
            >
              {ln.text}
            </div>
          ))}
          {error && (
            <div style={lineStyle('error')} data-testid="install-modal-error">
              {error}
            </div>
          )}
        </div>
        <div style={footerStyle}>
          <button
            type="button"
            onClick={handleCancelClose}
            style={primaryBtnStyle}
            data-testid="install-modal-close"
          >
            {running ? '取消' : '关闭'}
          </button>
        </div>
      </div>
    </div>
  );
}

const scrimStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 60,
};
const dialogStyle: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: 8,
  width: 'min(720px, calc(100vw - 32px))',
  maxHeight: 'calc(100vh - 64px)',
  boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  padding: '14px 18px',
  borderBottom: '1px solid #eef0f4',
  gap: 12,
};
const titleStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 600,
  color: '#1f2937',
};
const subtitleStyle: React.CSSProperties = {
  fontSize: 11,
  color: '#5b6573',
  marginTop: 2,
};
const logBodyStyle: React.CSSProperties = {
  padding: '12px 16px',
  background: '#0f1219',
  color: '#cbd5e1',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  lineHeight: 1.5,
  minHeight: 220,
  maxHeight: '50vh',
  overflowY: 'auto',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
};
const emptyHintStyle: React.CSSProperties = {
  color: '#64748b',
  fontStyle: 'italic',
};
const footerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  padding: '10px 16px',
  borderTop: '1px solid #eef0f4',
  background: '#fafbfc',
};
const primaryBtnStyle: React.CSSProperties = {
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 4,
  padding: '6px 14px',
  fontSize: 13,
  cursor: 'pointer',
};

function lineStyle(kind: Line['kind']): React.CSSProperties {
  if (kind === 'stderr') return { color: '#fda4a4' };
  if (kind === 'error') return { color: '#ff6b6b', fontWeight: 600 };
  if (kind === 'done') return { color: '#86efac', fontWeight: 600 };
  return { color: '#cbd5e1' };
}

function statusBadgeStyle(kind: 'running' | 'success' | 'fail'): React.CSSProperties {
  const palette: Record<typeof kind, { color: string; bg: string }> = {
    running: { color: '#a06a00', bg: '#fff5e0' },
    success: { color: '#0a7d33', bg: '#e7f5ec' },
    fail: { color: '#a02020', bg: '#fdecec' },
  };
  const p = palette[kind];
  return {
    color: p.color,
    background: p.bg,
    border: `1px solid ${p.color}33`,
    borderRadius: 10,
    padding: '4px 10px',
    fontSize: 11,
    fontWeight: 500,
    whiteSpace: 'nowrap',
  };
}
