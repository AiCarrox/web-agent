import { useCallback, useEffect, useState } from 'react';
import {
  getEnvironment,
  type EnvComponent,
  type EnvComponentStatus,
  type EnvLevel,
  type EnvStatus,
} from '../../lib/api';
import { InstallStreamModal } from '../../components/InstallStreamModal';

const COMPONENT_LABELS: Record<EnvComponent, string> = {
  node: 'Node.js',
  claude: 'Claude Code CLI',
  codex: 'Codex CLI',
  master_key: '主密钥 (master_key)',
  data_writable: 'Data 目录可写',
  cwd_writable: 'CWD 可写',
};

const LEVEL_LABELS: Record<EnvLevel, string> = {
  required: '必装',
  at_least_one: '二选一',
  optional: '可选',
};

const STATUS_LABELS: Record<EnvStatus, string> = {
  ok: '已就绪',
  missing: '未安装',
  outdated: '需更新',
  error: '错误',
};

export function EnvironmentTab() {
  const [components, setComponents] = useState<EnvComponentStatus[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTs, setRefreshTs] = useState<number | null>(null);
  const [refreshingOne, setRefreshingOne] = useState<EnvComponent | null>(null);
  const [installTarget, setInstallTarget] = useState<'claude' | 'codex' | null>(null);
  const [copied, setCopied] = useState<EnvComponent | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const r = await getEnvironment();
      setComponents(r.components);
      setRefreshTs(r.ts);
    } catch (e) {
      const m = (e as { message?: string })?.message ?? '加载失败';
      setError(m);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function recheckOne(c: EnvComponent) {
    setRefreshingOne(c);
    try {
      await loadAll();
    } finally {
      setRefreshingOne(null);
    }
  }

  async function copyCommand(c: EnvComponent) {
    if (c !== 'claude' && c !== 'codex') return;
    const cmd = `bash scripts/install-runtime.sh install ${c}`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(c);
      setTimeout(() => setCopied((cur) => (cur === c ? null : cur)), 1500);
    } catch {
      setError('复制失败：浏览器拒绝访问剪贴板');
    }
  }

  function onInstallDone(exitCode: number | null) {
    if (exitCode === 0) {
      void loadAll();
    }
  }
  const onInstallDoneCb = useCallback(onInstallDone, [loadAll]);

  return (
    <div data-testid="env-tab" style={containerStyle}>
      <header style={headerStyle}>
        <div>
          <h2 style={titleStyle}>环境检测</h2>
          <p style={subtitleStyle}>
            6 项必装组件状态。
            {refreshTs && (
              <span style={tsStyle} data-testid="env-refresh-ts">
                · 上次刷新 {new Date(refreshTs).toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          data-testid="env-refresh-all"
          onClick={() => {
            setLoading(true);
            void loadAll();
          }}
          style={refreshAllBtnStyle}
        >
          全部重检
        </button>
      </header>

      {error && (
        <div data-testid="env-error" style={errorBoxStyle}>
          {error}
        </div>
      )}

      <div style={tableWrapStyle}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>组件</th>
              <th style={thStyle}>状态</th>
              <th style={thStyle}>必装等级</th>
              <th style={thStyle}>版本 / 路径</th>
              <th style={thStyle}>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading && !components && (
              <tr>
                <td colSpan={5} style={emptyCellStyle} data-testid="env-loading">
                  加载中…
                </td>
              </tr>
            )}
            {components?.map((row) => (
              <Row
                key={row.component}
                row={row}
                onInstall={(c) => setInstallTarget(c)}
                onRecheck={recheckOne}
                onCopy={copyCommand}
                refreshing={refreshingOne === row.component}
                copied={copied === row.component}
              />
            ))}
          </tbody>
        </table>
      </div>

      <InstallStreamModal
        open={installTarget !== null}
        component={installTarget ?? 'claude'}
        onClose={() => setInstallTarget(null)}
        onDone={onInstallDoneCb}
      />
    </div>
  );
}

interface RowProps {
  row: EnvComponentStatus;
  onInstall: (c: 'claude' | 'codex') => void;
  onRecheck: (c: EnvComponent) => void;
  onCopy: (c: EnvComponent) => void;
  refreshing: boolean;
  copied: boolean;
}

function Row({ row, onInstall, onRecheck, onCopy, refreshing, copied }: RowProps) {
  const installable = row.component === 'claude' || row.component === 'codex';
  return (
    <tr data-testid={`env-row-${row.component}`} style={rowStyle}>
      <td style={tdStyle}>
        <div style={{ fontWeight: 500 }}>{COMPONENT_LABELS[row.component]}</div>
        <div style={muteStyle}>{row.component}</div>
      </td>
      <td style={tdStyle}>
        <span data-testid={`env-status-${row.component}`} style={statusBadgeStyle(row.status)}>
          {STATUS_LABELS[row.status]}
        </span>
      </td>
      <td style={tdStyle}>
        <span data-testid={`env-level-${row.component}`} style={levelBadgeStyle(row.level)}>
          {LEVEL_LABELS[row.level]}
        </span>
      </td>
      <td style={tdStyle}>
        <code data-testid={`env-version-${row.component}`} style={codeStyle}>
          {row.version ?? row.path ?? row.message ?? '-'}
        </code>
      </td>
      <td style={tdStyle}>
        <div style={actionsStyle}>
          {installable && (
            <button
              type="button"
              data-testid={`env-install-${row.component}`}
              onClick={() => onInstall(row.component as 'claude' | 'codex')}
              style={primaryBtnStyle}
            >
              安装
            </button>
          )}
          <button
            type="button"
            data-testid={`env-recheck-${row.component}`}
            onClick={() => onRecheck(row.component)}
            disabled={refreshing}
            style={refreshing ? secondaryBtnDisabledStyle : secondaryBtnStyle}
          >
            {refreshing ? '检测中…' : '重检'}
          </button>
          {installable && (
            <button
              type="button"
              data-testid={`env-copy-${row.component}`}
              onClick={() => onCopy(row.component)}
              style={secondaryBtnStyle}
            >
              {copied ? '已复制' : '复制命令'}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

function levelBadgeStyle(level: EnvLevel): React.CSSProperties {
  const palette: Record<EnvLevel, { color: string; bg: string }> = {
    required: { color: '#a02020', bg: '#fdecec' },
    at_least_one: { color: '#a06a00', bg: '#fff5e0' },
    optional: { color: '#5b6573', bg: '#f0f2f5' },
  };
  const p = palette[level];
  return {
    color: p.color,
    background: p.bg,
    border: `1px solid ${p.color}33`,
    borderRadius: 10,
    padding: '2px 10px',
    fontSize: 11,
    fontWeight: 500,
    whiteSpace: 'nowrap',
  };
}

function statusBadgeStyle(status: EnvStatus): React.CSSProperties {
  const palette: Record<EnvStatus, { color: string; bg: string }> = {
    ok: { color: '#0a7d33', bg: '#e7f5ec' },
    missing: { color: '#a02020', bg: '#fdecec' },
    outdated: { color: '#a06a00', bg: '#fff5e0' },
    error: { color: '#a02020', bg: '#fdecec' },
  };
  const p = palette[status];
  return {
    color: p.color,
    background: p.bg,
    border: `1px solid ${p.color}33`,
    borderRadius: 10,
    padding: '2px 10px',
    fontSize: 11,
    fontWeight: 500,
    whiteSpace: 'nowrap',
  };
}

const containerStyle: React.CSSProperties = {
  maxWidth: 980,
};
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  marginBottom: 16,
};
const titleStyle: React.CSSProperties = { margin: 0, fontSize: 20 };
const subtitleStyle: React.CSSProperties = { margin: '4px 0 0', color: '#666', fontSize: 13 };
const tsStyle: React.CSSProperties = { marginLeft: 4, fontSize: 12 };
const refreshAllBtnStyle: React.CSSProperties = {
  background: '#fff',
  border: '1px solid #ccc',
  padding: '6px 12px',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const errorBoxStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '8px 12px',
  borderRadius: 6,
  marginBottom: 12,
  fontSize: 13,
};
const tableWrapStyle: React.CSSProperties = {
  background: '#fff',
  border: '1px solid #e0e0e0',
  borderRadius: 8,
  overflow: 'hidden',
};
const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
};
const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 12px',
  background: '#fafbfc',
  fontSize: 12,
  fontWeight: 500,
  color: '#444',
  borderBottom: '1px solid #e0e0e0',
};
const tdStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderTop: '1px solid #f0f0f0',
  fontSize: 13,
  verticalAlign: 'top',
};
const rowStyle: React.CSSProperties = {
  background: '#fff',
};
const emptyCellStyle: React.CSSProperties = {
  padding: '24px 12px',
  textAlign: 'center',
  color: '#888',
  fontSize: 13,
};
const muteStyle: React.CSSProperties = { color: '#999', fontSize: 11, marginTop: 2 };
const codeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  color: '#1c4480',
  wordBreak: 'break-all',
};
const actionsStyle: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  flexWrap: 'wrap',
};
const primaryBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 4,
  fontSize: 12,
  cursor: 'pointer',
};
const secondaryBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  background: '#fff',
  color: '#333',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 12,
  cursor: 'pointer',
};
const secondaryBtnDisabledStyle: React.CSSProperties = {
  ...secondaryBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
