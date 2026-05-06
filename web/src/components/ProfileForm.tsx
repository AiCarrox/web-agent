import { useEffect, useMemo, useState } from 'react';
import {
  createProfile,
  updateProfile,
  type CreateProfileInput,
  type Profile,
  type UpdateProfileInput,
} from '../lib/api';

export interface ProfileFormProps {
  mode: 'create' | 'edit';
  initial?: Profile | null;
  onCancel: () => void;
  onSaved: (p: Profile) => void;
}

interface FormState {
  name: string;
  runtime: 'claude' | 'codex';
  baseUrl: string;
  apiKey: string;
  apiKeyTouched: boolean;
  model: string;
  reasoningEffort: string;
  permissionMode: 'standard' | 'yolo';
  extraText: string;
}

const REASONING_OPTIONS = ['', 'minimal', 'low', 'medium', 'high'];

function initFromProfile(p: Profile | null | undefined): FormState {
  return {
    name: p?.name ?? '',
    runtime: p?.runtime ?? 'claude',
    baseUrl: p?.baseUrl ?? '',
    apiKey: '',
    apiKeyTouched: false,
    model: p?.model ?? '',
    reasoningEffort: p?.reasoningEffort ?? '',
    permissionMode: p?.permissionMode ?? 'standard',
    extraText: p?.extra ? JSON.stringify(p.extra, null, 2) : '',
  };
}

export function ProfileForm({ mode, initial, onCancel, onSaved }: ProfileFormProps) {
  const [state, setState] = useState<FormState>(() => initFromProfile(initial ?? null));
  const [showApiKey, setShowApiKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extraError, setExtraError] = useState<string | null>(null);

  useEffect(() => {
    setState(initFromProfile(initial ?? null));
    setShowApiKey(false);
    setError(null);
    setExtraError(null);
  }, [initial?.id, mode]);

  const apiKeyMaskHint = useMemo(() => {
    if (mode !== 'edit') return null;
    if (state.apiKeyTouched) return null;
    return initial?.apiKey ?? null;
  }, [mode, state.apiKeyTouched, initial?.apiKey]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setState((prev) => ({ ...prev, [key]: value }));
  }

  function parseExtra(): { ok: true; value: Record<string, unknown> | null } | { ok: false; message: string } {
    const t = state.extraText.trim();
    if (t.length === 0) return { ok: true, value: null };
    let parsed: unknown;
    try {
      parsed = JSON.parse(t);
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'JSON parse error' };
    }
    if (parsed === null) return { ok: true, value: null };
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, message: 'extra must be a JSON object or null' };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setExtraError(null);
    if (state.name.trim().length === 0) {
      setError('name 不能为空');
      return;
    }
    const ex = parseExtra();
    if (!ex.ok) {
      setExtraError(`extra JSON 解析失败：${ex.message}`);
      return;
    }
    setSubmitting(true);
    try {
      let saved: Profile;
      if (mode === 'create') {
        const payload: CreateProfileInput = {
          name: state.name.trim(),
          runtime: state.runtime,
          baseUrl: state.baseUrl.trim() === '' ? null : state.baseUrl.trim(),
          apiKey: state.apiKey.length === 0 ? null : state.apiKey,
          model: state.model.trim() === '' ? null : state.model.trim(),
          reasoningEffort: state.reasoningEffort === '' ? null : state.reasoningEffort,
          permissionMode: state.permissionMode,
          extra: ex.value,
        };
        saved = await createProfile(payload);
      } else if (initial) {
        const patch: UpdateProfileInput = {
          name: state.name.trim(),
          baseUrl: state.baseUrl.trim() === '' ? null : state.baseUrl.trim(),
          model: state.model.trim() === '' ? null : state.model.trim(),
          reasoningEffort: state.reasoningEffort === '' ? null : state.reasoningEffort,
          permissionMode: state.permissionMode,
          extra: ex.value,
        };
        if (state.apiKeyTouched) {
          patch.apiKey = state.apiKey.length === 0 ? null : state.apiKey;
        }
        saved = await updateProfile(initial.id, patch);
      } else {
        throw new Error('edit mode requires initial profile');
      }
      onSaved(saved);
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      const msg = m.body?.error?.message ?? m.message ?? '保存失败';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form data-testid="profile-form" data-mode={mode} onSubmit={onSubmit} style={formStyle}>
      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-runtime">runtime</label>
        <select
          id="profile-form-runtime"
          data-testid="profile-form-runtime"
          value={state.runtime}
          onChange={(e) => update('runtime', e.target.value as 'claude' | 'codex')}
          disabled={mode === 'edit'}
          style={inputStyle}
        >
          <option value="claude">claude</option>
          <option value="codex">codex</option>
        </select>
        {mode === 'edit' && <div style={hintStyle}>edit 模式下 runtime 不可改</div>}
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-name">name</label>
        <input
          id="profile-form-name"
          data-testid="profile-form-name"
          type="text"
          value={state.name}
          onChange={(e) => update('name', e.target.value)}
          required
          style={inputStyle}
          placeholder="例如：claude-newapi-prod"
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-baseurl">baseUrl</label>
        <input
          id="profile-form-baseurl"
          data-testid="profile-form-baseurl"
          type="text"
          value={state.baseUrl}
          onChange={(e) => update('baseUrl', e.target.value)}
          style={inputStyle}
          placeholder="https://newapi.example.com"
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-apikey">apiKey</label>
        <div style={inputRowStyle}>
          <input
            id="profile-form-apikey"
            data-testid="profile-form-apikey"
            type={showApiKey ? 'text' : 'password'}
            value={state.apiKey}
            onChange={(e) => setState((prev) => ({ ...prev, apiKey: e.target.value, apiKeyTouched: true }))}
            style={{ ...inputStyle, flex: 1 }}
            placeholder={apiKeyMaskHint ? `已设置（${apiKeyMaskHint}），留空保持原值` : '留空表示不设置'}
            autoComplete="new-password"
          />
          <button
            type="button"
            data-testid="profile-form-apikey-toggle"
            onClick={() => setShowApiKey((v) => !v)}
            style={iconBtnStyle}
            aria-label="切换 apiKey 可见"
          >
            {showApiKey ? '隐藏' : '显示'}
          </button>
        </div>
        {mode === 'edit' && !state.apiKeyTouched && apiKeyMaskHint && (
          <div data-testid="profile-form-apikey-mask" style={hintStyle}>
            当前掩码：<code style={codeStyle}>{apiKeyMaskHint}</code>（留空提交即不修改）
          </div>
        )}
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-model">model</label>
        <input
          id="profile-form-model"
          data-testid="profile-form-model"
          type="text"
          value={state.model}
          onChange={(e) => update('model', e.target.value)}
          style={inputStyle}
          placeholder="例如：claude-sonnet-4-6"
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-reasoning">reasoningEffort</label>
        <select
          id="profile-form-reasoning"
          data-testid="profile-form-reasoning"
          value={state.reasoningEffort}
          onChange={(e) => update('reasoningEffort', e.target.value)}
          style={inputStyle}
        >
          {REASONING_OPTIONS.map((opt) => (
            <option key={opt || 'none'} value={opt}>
              {opt === '' ? '(默认)' : opt}
            </option>
          ))}
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-permission">permissionMode</label>
        <select
          id="profile-form-permission"
          data-testid="profile-form-permission"
          value={state.permissionMode}
          onChange={(e) => update('permissionMode', e.target.value as 'standard' | 'yolo')}
          style={inputStyle}
        >
          <option value="standard">standard</option>
          <option value="yolo">yolo</option>
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="profile-form-extra">extra（JSON 对象）</label>
        <textarea
          id="profile-form-extra"
          data-testid="profile-form-extra"
          value={state.extraText}
          onChange={(e) => update('extraText', e.target.value)}
          rows={5}
          style={{ ...inputStyle, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12 }}
          placeholder='{"key": "value"} 或留空'
        />
        {extraError && (
          <div data-testid="profile-form-extra-error" style={errorStyle}>
            {extraError}
          </div>
        )}
      </div>

      {error && (
        <div data-testid="profile-form-error" style={errorStyle}>
          {error}
        </div>
      )}

      <div style={footerStyle}>
        <button
          type="button"
          data-testid="profile-form-cancel"
          onClick={onCancel}
          style={cancelBtnStyle}
        >
          取消
        </button>
        <button
          type="submit"
          data-testid="profile-form-submit"
          disabled={submitting}
          style={submitting ? submitBtnDisabledStyle : submitBtnStyle}
        >
          {submitting ? '保存中…' : mode === 'create' ? '创建' : '保存'}
        </button>
      </div>
    </form>
  );
}

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: '4px 2px',
};
const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};
const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: '#444',
};
const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 13,
  background: '#fff',
};
const inputRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
};
const iconBtnStyle: React.CSSProperties = {
  padding: '6px 10px',
  background: '#fff',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 12,
  cursor: 'pointer',
};
const hintStyle: React.CSSProperties = {
  color: '#888',
  fontSize: 11,
};
const errorStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '6px 10px',
  borderRadius: 4,
  fontSize: 12,
};
const codeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 11,
  background: '#f4f4f4',
  padding: '1px 4px',
  borderRadius: 3,
  color: '#1c4480',
};
const footerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 8,
  marginTop: 4,
};
const cancelBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: '#fff',
  color: '#333',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 13,
  cursor: 'pointer',
};
const submitBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 4,
  fontSize: 13,
  cursor: 'pointer',
};
const submitBtnDisabledStyle: React.CSSProperties = {
  ...submitBtnStyle,
  background: '#7ea8ff',
  cursor: 'not-allowed',
};
