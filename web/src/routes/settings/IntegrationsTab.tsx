import { useCallback, useEffect, useState } from 'react';
import {
  createMcpServer,
  createSkill,
  deleteMcpServer,
  deleteSkill,
  listMcpServers,
  listSkills,
  updateMcpServer,
  updateSkill,
  type CreateMcpInput,
  type CreateSkillInput,
  type McpServer,
  type McpTransport,
  type Skill,
} from '../../lib/api';

type McpModal =
  | { mode: 'create' }
  | { mode: 'edit'; mcp: McpServer }
  | null;

type SkillModal =
  | { mode: 'create' }
  | { mode: 'edit'; skill: Skill }
  | null;

const MCP_TRANSPORTS: McpTransport[] = ['stdio', 'sse', 'http'];

export function IntegrationsTab() {
  const [mcps, setMcps] = useState<McpServer[] | null>(null);
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mcpModal, setMcpModal] = useState<McpModal>(null);
  const [skillModal, setSkillModal] = useState<SkillModal>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [m, s] = await Promise.all([listMcpServers(), listSkills()]);
      setMcps(m.items);
      setSkills(s.items);
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(m.body?.error?.message ?? m.message ?? '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function toggleMcpEnabled(m: McpServer) {
    setBusyId(m.id);
    setError(null);
    try {
      await updateMcpServer(m.id, { enabled: !m.enabled });
      await refresh();
    } catch (e) {
      const ex = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(ex.body?.error?.message ?? ex.message ?? '切换失败');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteMcp(m: McpServer) {
    if (!window.confirm(`确认删除 MCP 服务器 "${m.name}"？`)) return;
    setBusyId(m.id);
    setError(null);
    try {
      await deleteMcpServer(m.id);
      await refresh();
    } catch (e) {
      const ex = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(ex.body?.error?.message ?? ex.message ?? '删除失败');
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSkillEnabled(s: Skill) {
    setBusyId(s.id);
    setError(null);
    try {
      await updateSkill(s.id, { enabled: !s.enabled });
      await refresh();
    } catch (e) {
      const ex = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(ex.body?.error?.message ?? ex.message ?? '切换失败');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteSkillRow(s: Skill) {
    if (!window.confirm(`确认删除 Skill "${s.name}"？`)) return;
    setBusyId(s.id);
    setError(null);
    try {
      await deleteSkill(s.id);
      await refresh();
    } catch (e) {
      const ex = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(ex.body?.error?.message ?? ex.message ?? '删除失败');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div data-testid="integrations-tab" style={containerStyle}>
      <header style={headerStyle}>
        <div>
          <h2 style={titleStyle}>集成（MCP / Skills）</h2>
          <p style={subtitleStyle}>
            管理 Model Context Protocol 服务器与 Skill 知识体；config / body 直接以 raw JSON / 文本编辑。
          </p>
        </div>
      </header>

      {error && (
        <div data-testid="integrations-error" style={errorBoxStyle}>
          {error}
        </div>
      )}
      {loading && !mcps && !skills && (
        <div data-testid="integrations-loading" style={loadingStyle}>加载中…</div>
      )}

      <section style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <h3 style={sectionTitleStyle}>MCP Servers</h3>
          <button
            type="button"
            data-testid="mcp-create-btn"
            onClick={() => setMcpModal({ mode: 'create' })}
            style={primaryBtnStyle}
          >
            + 新建 MCP
          </button>
        </div>
        <div style={tableWrapStyle}>
          <table data-testid="mcp-table" style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>名称</th>
                <th style={thStyle}>transport</th>
                <th style={thStyle}>config</th>
                <th style={thStyle}>密钥</th>
                <th style={thStyle}>启用</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {mcps && mcps.length === 0 && (
                <tr>
                  <td colSpan={6} style={emptyCellStyle} data-testid="mcp-empty">
                    暂无 MCP 服务器。
                  </td>
                </tr>
              )}
              {mcps?.map((m) => (
                <tr key={m.id} data-testid={`mcp-row-${m.id}`} style={rowStyle}>
                  <td style={tdStyle}>
                    <div data-testid={`mcp-name-${m.id}`} style={nameStyle}>{m.name}</div>
                    <div style={muteStyle}>{m.id}</div>
                  </td>
                  <td style={tdStyle}>
                    <span data-testid={`mcp-transport-${m.id}`} style={pillStyle}>{m.transport}</span>
                  </td>
                  <td style={tdStyle}>
                    <code data-testid={`mcp-config-${m.id}`} style={configCellStyle}>
                      {summarizeConfig(m.config)}
                    </code>
                  </td>
                  <td style={tdStyle}>
                    <span data-testid={`mcp-secrets-${m.id}`} style={muteStyle}>
                      {m.hasSecrets ? '已设置' : '-'}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <button
                      type="button"
                      data-testid={`mcp-enable-${m.id}`}
                      data-enabled={m.enabled ? 'true' : 'false'}
                      onClick={() => toggleMcpEnabled(m)}
                      disabled={busyId === m.id}
                      style={m.enabled ? toggleOnStyle : toggleOffStyle}
                    >
                      {m.enabled ? '已启用' : '已禁用'}
                    </button>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <div style={actionsStyle}>
                      <button
                        type="button"
                        data-testid={`mcp-edit-${m.id}`}
                        onClick={() => setMcpModal({ mode: 'edit', mcp: m })}
                        disabled={busyId === m.id}
                        style={busyId === m.id ? secondaryBtnDisabledStyle : secondaryBtnStyle}
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        data-testid={`mcp-delete-${m.id}`}
                        onClick={() => deleteMcp(m)}
                        disabled={busyId === m.id}
                        style={busyId === m.id ? dangerBtnDisabledStyle : dangerBtnStyle}
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <h3 style={sectionTitleStyle}>Skills</h3>
          <button
            type="button"
            data-testid="skill-create-btn"
            onClick={() => setSkillModal({ mode: 'create' })}
            style={primaryBtnStyle}
          >
            + 新建 Skill
          </button>
        </div>
        <div style={tableWrapStyle}>
          <table data-testid="skill-table" style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>名称</th>
                <th style={thStyle}>描述</th>
                <th style={thStyle}>body 长度</th>
                <th style={thStyle}>启用</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {skills && skills.length === 0 && (
                <tr>
                  <td colSpan={5} style={emptyCellStyle} data-testid="skill-empty">
                    暂无 Skill。
                  </td>
                </tr>
              )}
              {skills?.map((s) => (
                <tr key={s.id} data-testid={`skill-row-${s.id}`} style={rowStyle}>
                  <td style={tdStyle}>
                    <div data-testid={`skill-name-${s.id}`} style={nameStyle}>{s.name}</div>
                    <div style={muteStyle}>{s.id}</div>
                  </td>
                  <td style={tdStyle}>
                    <span data-testid={`skill-desc-${s.id}`} style={muteStyle}>
                      {s.description ?? '-'}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <code data-testid={`skill-body-len-${s.id}`} style={codeStyle}>
                      {s.body.length} chars
                    </code>
                  </td>
                  <td style={tdStyle}>
                    <button
                      type="button"
                      data-testid={`skill-enable-${s.id}`}
                      data-enabled={s.enabled ? 'true' : 'false'}
                      onClick={() => toggleSkillEnabled(s)}
                      disabled={busyId === s.id}
                      style={s.enabled ? toggleOnStyle : toggleOffStyle}
                    >
                      {s.enabled ? '已启用' : '已禁用'}
                    </button>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <div style={actionsStyle}>
                      <button
                        type="button"
                        data-testid={`skill-edit-${s.id}`}
                        onClick={() => setSkillModal({ mode: 'edit', skill: s })}
                        disabled={busyId === s.id}
                        style={busyId === s.id ? secondaryBtnDisabledStyle : secondaryBtnStyle}
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        data-testid={`skill-delete-${s.id}`}
                        onClick={() => deleteSkillRow(s)}
                        disabled={busyId === s.id}
                        style={busyId === s.id ? dangerBtnDisabledStyle : dangerBtnStyle}
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {mcpModal && (
        <McpFormModal
          mode={mcpModal.mode}
          initial={mcpModal.mode === 'edit' ? mcpModal.mcp : null}
          onCancel={() => setMcpModal(null)}
          onSaved={() => {
            setMcpModal(null);
            void refresh();
          }}
        />
      )}
      {skillModal && (
        <SkillFormModal
          mode={skillModal.mode}
          initial={skillModal.mode === 'edit' ? skillModal.skill : null}
          onCancel={() => setSkillModal(null)}
          onSaved={() => {
            setSkillModal(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

interface McpFormProps {
  mode: 'create' | 'edit';
  initial: McpServer | null;
  onCancel: () => void;
  onSaved: () => void;
}

function McpFormModal({ mode, initial, onCancel, onSaved }: McpFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [transport, setTransport] = useState<McpTransport>(initial?.transport ?? 'stdio');
  const [configText, setConfigText] = useState(
    initial ? JSON.stringify(initial.config, null, 2) : '{\n  \n}',
  );
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  function parseConfig(): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
    const t = configText.trim();
    if (t.length === 0) return { ok: true, value: {} };
    try {
      const parsed = JSON.parse(t);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, message: 'config 必须是 JSON 对象' };
      }
      return { ok: true, value: parsed as Record<string, unknown> };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'JSON parse error' };
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConfigError(null);
    if (name.trim().length === 0) {
      setError('name 不能为空');
      return;
    }
    const cfg = parseConfig();
    if (!cfg.ok) {
      setConfigError(`config JSON 解析失败：${cfg.message}`);
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'create') {
        const payload: CreateMcpInput = {
          name: name.trim(),
          transport,
          config: cfg.value,
          enabled,
        };
        await createMcpServer(payload);
      } else if (initial) {
        await updateMcpServer(initial.id, {
          name: name.trim(),
          transport,
          config: cfg.value,
          enabled,
        });
      }
      onSaved();
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(m.body?.error?.message ?? m.message ?? '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div data-testid="mcp-form-modal" data-mode={mode} style={modalOverlayStyle} onClick={onCancel} role="dialog">
      <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
        <header style={modalHeaderStyle}>
          <h3 style={modalTitleStyle}>{mode === 'create' ? '新建 MCP 服务器' : `编辑 · ${initial?.name}`}</h3>
          <button type="button" data-testid="mcp-form-close" onClick={onCancel} style={modalCloseBtnStyle} aria-label="关闭">×</button>
        </header>
        <form data-testid="mcp-form" onSubmit={onSubmit} style={formStyle}>
          <div style={fieldStyle}>
            <label style={labelStyle}>name</label>
            <input
              data-testid="mcp-form-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              style={inputStyle}
              placeholder="例如：github-mcp"
            />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>transport</label>
            <select
              data-testid="mcp-form-transport"
              value={transport}
              onChange={(e) => setTransport(e.target.value as McpTransport)}
              style={inputStyle}
            >
              {MCP_TRANSPORTS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>config（raw JSON 对象）</label>
            <textarea
              data-testid="mcp-form-config"
              value={configText}
              onChange={(e) => setConfigText(e.target.value)}
              rows={8}
              style={{ ...inputStyle, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12 }}
              placeholder='{"command": "uvx", "args": ["mcp-server-foo"]}'
            />
            {configError && (
              <div data-testid="mcp-form-config-error" style={errorTextStyle}>{configError}</div>
            )}
          </div>
          <div style={fieldStyle}>
            <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                data-testid="mcp-form-enabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              启用
            </label>
          </div>
          {error && (
            <div data-testid="mcp-form-error" style={errorTextStyle}>{error}</div>
          )}
          <div style={footerStyle}>
            <button type="button" data-testid="mcp-form-cancel" onClick={onCancel} style={secondaryBtnStyle}>取消</button>
            <button
              type="submit"
              data-testid="mcp-form-submit"
              disabled={submitting}
              style={submitting ? primaryBtnDisabledStyle : primaryBtnStyle}
            >
              {submitting ? '保存中…' : mode === 'create' ? '创建' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SkillFormProps {
  mode: 'create' | 'edit';
  initial: Skill | null;
  onCancel: () => void;
  onSaved: () => void;
}

function SkillFormModal({ mode, initial, onCancel, onSaved }: SkillFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length === 0) {
      setError('name 不能为空');
      return;
    }
    if (body.length === 0) {
      setError('body 不能为空');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'create') {
        const payload: CreateSkillInput = {
          name: name.trim(),
          body,
          description: description.trim() === '' ? null : description.trim(),
          enabled,
        };
        await createSkill(payload);
      } else if (initial) {
        await updateSkill(initial.id, {
          name: name.trim(),
          body,
          description: description.trim() === '' ? null : description.trim(),
          enabled,
        });
      }
      onSaved();
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(m.body?.error?.message ?? m.message ?? '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div data-testid="skill-form-modal" data-mode={mode} style={modalOverlayStyle} onClick={onCancel} role="dialog">
      <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
        <header style={modalHeaderStyle}>
          <h3 style={modalTitleStyle}>{mode === 'create' ? '新建 Skill' : `编辑 · ${initial?.name}`}</h3>
          <button type="button" data-testid="skill-form-close" onClick={onCancel} style={modalCloseBtnStyle} aria-label="关闭">×</button>
        </header>
        <form data-testid="skill-form" onSubmit={onSubmit} style={formStyle}>
          <div style={fieldStyle}>
            <label style={labelStyle}>name</label>
            <input
              data-testid="skill-form-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              style={inputStyle}
              placeholder="例如：rust-style-guide"
            />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>description（可选）</label>
            <input
              data-testid="skill-form-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={inputStyle}
              placeholder="一句话描述这个 skill 的用途"
            />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>body（Markdown / 文本）</label>
            <textarea
              data-testid="skill-form-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={10}
              style={{ ...inputStyle, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12 }}
              placeholder="# 风格说明…"
            />
          </div>
          <div style={fieldStyle}>
            <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                data-testid="skill-form-enabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              启用
            </label>
          </div>
          {error && (
            <div data-testid="skill-form-error" style={errorTextStyle}>{error}</div>
          )}
          <div style={footerStyle}>
            <button type="button" data-testid="skill-form-cancel" onClick={onCancel} style={secondaryBtnStyle}>取消</button>
            <button
              type="submit"
              data-testid="skill-form-submit"
              disabled={submitting}
              style={submitting ? primaryBtnDisabledStyle : primaryBtnStyle}
            >
              {submitting ? '保存中…' : mode === 'create' ? '创建' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function summarizeConfig(cfg: Record<string, unknown>): string {
  const keys = Object.keys(cfg);
  if (keys.length === 0) return '{}';
  const head = keys.slice(0, 3).join(', ');
  return keys.length > 3 ? `{${head}, …${keys.length - 3}}` : `{${head}}`;
}

const containerStyle: React.CSSProperties = { maxWidth: 1080 };
const headerStyle: React.CSSProperties = { marginBottom: 16 };
const titleStyle: React.CSSProperties = { margin: 0, fontSize: 20 };
const subtitleStyle: React.CSSProperties = { margin: '4px 0 0', color: '#666', fontSize: 13, maxWidth: 760 };
const sectionStyle: React.CSSProperties = { marginTop: 24 };
const sectionHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 8,
};
const sectionTitleStyle: React.CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 };
const errorBoxStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '8px 12px',
  borderRadius: 6,
  marginBottom: 12,
  fontSize: 13,
};
const loadingStyle: React.CSSProperties = { color: '#888', fontSize: 13, padding: '12px 0' };
const tableWrapStyle: React.CSSProperties = {
  background: '#fff',
  border: '1px solid #e0e0e0',
  borderRadius: 8,
  overflow: 'hidden',
};
const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse' };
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
const rowStyle: React.CSSProperties = { background: '#fff' };
const emptyCellStyle: React.CSSProperties = {
  padding: '20px 12px',
  textAlign: 'center',
  color: '#888',
  fontSize: 13,
};
const nameStyle: React.CSSProperties = { fontWeight: 500 };
const muteStyle: React.CSSProperties = { color: '#999', fontSize: 11, marginTop: 2 };
const codeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  color: '#1c4480',
};
const configCellStyle: React.CSSProperties = {
  ...codeStyle,
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
  overflow: 'hidden',
  maxWidth: 200,
  display: 'inline-block',
};
const pillStyle: React.CSSProperties = {
  background: '#eef3ff',
  color: '#1c4480',
  border: '1px solid #1c448033',
  padding: '2px 8px',
  borderRadius: 10,
  fontSize: 11,
  fontWeight: 500,
};
const actionsStyle: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
};
const toggleOnStyle: React.CSSProperties = {
  background: '#0a7d33',
  color: '#fff',
  border: 'none',
  padding: '4px 12px',
  borderRadius: 12,
  fontSize: 11,
  fontWeight: 500,
  cursor: 'pointer',
};
const toggleOffStyle: React.CSSProperties = {
  ...toggleOnStyle,
  background: '#bbb',
};
const primaryBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const primaryBtnDisabledStyle: React.CSSProperties = {
  ...primaryBtnStyle,
  background: '#7ea8ff',
  cursor: 'not-allowed',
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
const dangerBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  background: '#fff',
  color: '#a02020',
  border: '1px solid #f4b3b3',
  borderRadius: 4,
  fontSize: 12,
  cursor: 'pointer',
};
const dangerBtnDisabledStyle: React.CSSProperties = {
  ...dangerBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
const modalOverlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.35)',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  padding: '60px 20px 20px',
  zIndex: 1000,
};
const modalCardStyle: React.CSSProperties = {
  background: '#fff',
  borderRadius: 8,
  padding: '14px 18px 18px',
  width: 'min(640px, 100%)',
  maxHeight: 'calc(100vh - 80px)',
  overflowY: 'auto',
  boxShadow: '0 16px 40px rgba(0,0,0,0.22)',
};
const modalHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 12,
  borderBottom: '1px solid #f0f0f0',
  paddingBottom: 8,
};
const modalTitleStyle: React.CSSProperties = { margin: 0, fontSize: 16, fontWeight: 500 };
const modalCloseBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  fontSize: 22,
  lineHeight: 1,
  color: '#888',
  cursor: 'pointer',
  padding: '0 4px',
};
const formStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12 };
const fieldStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4 };
const labelStyle: React.CSSProperties = { fontSize: 12, fontWeight: 500, color: '#444' };
const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 13,
  background: '#fff',
};
const errorTextStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '6px 10px',
  borderRadius: 4,
  fontSize: 12,
};
const footerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 8,
  marginTop: 4,
};
