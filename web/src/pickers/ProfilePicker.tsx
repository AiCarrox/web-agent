import { useEffect, useState } from 'react';
import { interactionStore } from '../state/interaction.store';
import { listProfiles, type ApiError, type Profile } from '../lib/api';
import {
  cancelBtnStyle,
  footerStyle,
  isRecord,
  pickerListStyle,
  pickerOptionActiveStyle,
  pickerOptionStyle,
  pickerSurfaceStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  promptStyle,
  readPromptText,
  type PickerProps,
} from './common';

function pickRuntimeFromPrompt(pending: PickerProps['pending']): 'claude' | 'codex' | null {
  if (isRecord(pending.prompt)) {
    const r = pending.prompt.runtime;
    if (r === 'claude' || r === 'codex') return r;
  }
  return null;
}

export function ProfilePicker({ pending }: PickerProps) {
  const filterRuntime = pickRuntimeFromPrompt(pending);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    listProfiles()
      .then((r) => {
        if (cancelled) return;
        setProfiles(r.items);
      })
      .catch((e: ApiError) => {
        if (cancelled) return;
        setError(e.message ?? '加载 profile 列表失败');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible =
    profiles === null
      ? []
      : filterRuntime
        ? profiles.filter((p) => p.runtime === filterRuntime)
        : profiles;
  const text = readPromptText(pending) || '请选择 profile';
  return (
    <div data-picker="profile" data-testid="picker-profile" style={pickerSurfaceStyle}>
      <div style={promptStyle}>{text}</div>
      {profiles === null && !error && (
        <div data-testid="picker-profile-loading" style={loadingStyle}>
          加载中…
        </div>
      )}
      {error && (
        <div data-testid="picker-profile-error" style={errorStyle}>
          {error}
        </div>
      )}
      {profiles !== null && (
        <div style={pickerListStyle} data-testid="picker-profile-list">
          {visible.length === 0 && (
            <div data-testid="picker-profile-empty" style={emptyStyle}>
              {filterRuntime ? `当前 runtime ${filterRuntime} 没有 profile` : '尚未创建 profile'}
            </div>
          )}
          {visible.map((p) => (
            <label
              key={p.id}
              data-testid={`picker-profile-opt-${p.id}`}
              style={value === p.id ? pickerOptionActiveStyle : pickerOptionStyle}
            >
              <input
                type="radio"
                name="profile"
                checked={value === p.id}
                onChange={() => setValue(p.id)}
              />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontWeight: 500 }}>{p.name}</span>
                <span style={{ color: '#6b7280', fontSize: 11 }}>
                  {p.runtime} · {p.model ?? '默认模型'} · {p.permissionMode}
                </span>
              </div>
            </label>
          ))}
        </div>
      )}
      <div style={footerStyle}>
        <button
          type="button"
          data-testid="picker-profile-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.cancel()}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-profile-ok"
          style={value ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={!value}
          onClick={() => value && interactionStore.resolve({ profileId: value })}
        >
          确认
        </button>
      </div>
    </div>
  );
}

const loadingStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#94a3b8',
  padding: '8px 0',
};
const errorStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#a02020',
  padding: '8px 0',
};
const emptyStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#6b7280',
  padding: '8px 0',
};
