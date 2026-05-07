import { useEffect, useMemo, useRef, useState } from 'react';
import type { TimelineEvent } from './EventTimeline';
import { SlashCommandMenu } from './SlashCommandMenu';
import { LocalPickerDialog, openLocalPicker } from './LocalPickerDialog';
import {
  filterByPrefix,
  type SlashCommandSpec,
} from '../slash/specs';
import { dispatchSlash, parseSlashInput } from '../slash/registry';
import type { SlashContext } from '../slash/types';
import {
  ATTACHMENT_MAX_BYTES,
  getCostSummary,
  isAttachmentMimeAllowed,
  listProfiles,
  listSessions,
  patchSession,
  uploadAttachment,
} from '../lib/api';
import {
  composerAttachmentFromDto,
  composerStore,
  type ComposerAttachment,
} from '../state/composer.store';

export const COMPOSER_MAX_ATTACHMENTS = 10;

interface Props {
  sessionId: string | null;
  disabledHint?: string;
  onLocalEvent(ev: TimelineEvent): void;
  send(msg: Record<string, unknown>): void;
  onUploadingChange?: (uploading: boolean) => void;
}

export function InputComposer({
  sessionId,
  disabledHint,
  onLocalEvent,
  send,
  onUploadingChange,
}: Props) {
  const [text, setText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [uploadCount, setUploadCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [slashError, setSlashError] = useState<string | null>(null);
  const [composerAttachments, setComposerAttachments] = useState<ComposerAttachment[]>(
    () => composerStore.getState().attachments,
  );
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  const uploading = uploadCount > 0;

  useEffect(() => {
    onUploadingChange?.(uploading);
  }, [uploading, onUploadingChange]);

  useEffect(() => composerStore.subscribe((s) => setComposerAttachments(s.attachments)), []);

  const menuItems: SlashCommandSpec[] = useMemo(() => {
    const t = text.trimStart();
    if (!t.startsWith('/')) return [];
    if (t.includes(' ')) return [];
    return filterByPrefix(t);
  }, [text]);

  useEffect(() => {
    if (activeIndex >= menuItems.length) setActiveIndex(0);
  }, [menuItems.length, activeIndex]);

  const ctx: SlashContext = useMemo(() => ({
    sessionId,
    send,
    appendLocal: onLocalEvent,
    async patchSession(patch) {
      if (!sessionId) throw new Error('no_session');
      await patchSession(sessionId, patch);
    },
    async getCostSummary() {
      if (!sessionId) throw new Error('no_session');
      const r = await getCostSummary(sessionId);
      return {
        sessionId: r.sessionId,
        totalCostUsd: r.totalCostUsd,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        events: r.events,
      };
    },
    async listProfiles() {
      const r = await listProfiles();
      return r.items.map((p) => ({ id: p.id, name: p.name, runtime: p.runtime }));
    },
    async listSessionsForResume() {
      const r = await listSessions({ limit: 20 });
      return r.items.map((s) => ({ id: s.id, title: s.title }));
    },
    openLocalPicker(args) {
      openLocalPicker(args);
    },
  }), [sessionId, send, onLocalEvent]);

  function pickIndex(i: number): void {
    const it = menuItems[i];
    if (!it) return;
    setText(it.name + ' ');
    setActiveIndex(0);
    requestAnimationFrame(() => taRef.current?.focus());
  }

  async function uploadFiles(
    files: File[],
    opts: { insertIntoText?: boolean; selectionStart?: number; selectionEnd?: number } = {},
  ): Promise<void> {
    if (files.length === 0) return;
    setError(null);
    const currentAttachments = composerStore.getState().attachments;
    const current = currentAttachments.length;
    const room = COMPOSER_MAX_ATTACHMENTS - current;
    if (room <= 0) {
      setError(`已达到附件数量上限 ${COMPOSER_MAX_ATTACHMENTS}`);
      return;
    }
    const valid: File[] = [];
    for (const f of files) {
      if (valid.length >= room) {
        setError(
          `已达到附件数量上限 ${COMPOSER_MAX_ATTACHMENTS}，已忽略 ${files.length - valid.length} 项`,
        );
        break;
      }
      if (f.size > ATTACHMENT_MAX_BYTES) {
        setError(`${f.name} 超过 max 25MB（${(f.size / (1024 * 1024)).toFixed(1)}MB）`);
        continue;
      }
      const mime = f.type || 'application/octet-stream';
      if (!isAttachmentMimeAllowed(mime)) {
        setError(`${f.name} 类型不支持：${mime}`);
        continue;
      }
      valid.push(f);
    }
    if (valid.length === 0) return;
    setUploadCount((c) => c + valid.length);
    const snippets: string[] = [];
    let imageCount = currentAttachments.filter((a) => a.kind === 'image').length;
    for (const f of valid) {
      try {
        const dto = await uploadAttachment(f, { sessionId });
        const attachment = composerAttachmentFromDto(dto);
        composerStore.addAttachments([attachment]);
        if (opts.insertIntoText) {
          if (attachment.kind === 'image') {
            imageCount += 1;
            snippets.push(`[Image #${imageCount}]`);
          } else if (attachment.absPath) {
            snippets.push(attachment.absPath);
          }
        }
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        setError(`上传失败：${f.name} · ${m}`);
      } finally {
        setUploadCount((c) => Math.max(0, c - 1));
      }
    }
    if (opts.insertIntoText && snippets.length > 0) {
      insertTextAtRange(snippets.join(' '), opts.selectionStart, opts.selectionEnd);
    }
  }

  function insertTextAtRange(snippet: string, start?: number, end?: number): void {
    setText((prev) => {
      const s = clampIndex(start ?? prev.length, prev.length);
      const e = clampIndex(end ?? s, prev.length);
      const before = prev.slice(0, s);
      const after = prev.slice(e);
      const prefix = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
      const suffix = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
      const insertion = `${prefix}${snippet}${suffix}`;
      const next = `${before}${insertion}${after}`;
      const pos = before.length + insertion.length;
      requestAnimationFrame(() => {
        const ta = taRef.current;
        if (!ta) return;
        ta.focus();
        ta.setSelectionRange(pos, pos);
      });
      return next;
    });
  }

  async function trySubmit(): Promise<void> {
    if (uploading) return;
    const value = text;
    const parsed = parseSlashInput(value);
    if (parsed) {
      const ok = await dispatchSlash(ctx, value);
      if (!ok) {
        setSlashError(`未知命令 ${parsed.command}，可输入 /help 查看`);
        return;
      }
      setSlashError(null);
      setText('');
      setActiveIndex(0);
      return;
    }
    if (!sessionId) return;
    setSlashError(null);
    setText('');
    setActiveIndex(0);
    const attachments = composerStore.getState().attachments;
    const msg: Record<string, unknown> = {
      type: 'message.send',
      clientOpId: crypto.randomUUID(),
      sessionId,
      text: value,
      attachments: attachments.map((a) => a.id),
    };
    send(msg);
    if (attachments.length > 0) composerStore.clear();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (menuItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % menuItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + menuItems.length) % menuItems.length);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        pickIndex(activeIndex);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (text.trim() === menuItems[activeIndex]?.name || text.trim().split(/\s/).length === 1) {
          pickIndex(activeIndex);
        } else {
          void trySubmit();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setText('');
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void trySubmit();
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>): void {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || it.kind !== 'file') continue;
      const f = it.getAsFile();
      if (f) files.push(f);
    }
    if (files.length === 0) return;
    e.preventDefault();
    const target = e.currentTarget;
    void uploadFiles(files, {
      insertIntoText: true,
      selectionStart: target.selectionStart,
      selectionEnd: target.selectionEnd,
    });
  }

  const trimmed = text.trim();
  const isSlash = trimmed.startsWith('/');
  const hasAttachments = composerAttachments.length > 0;
  const sendDisabled = uploading || (!hasAttachments && trimmed.length === 0) || (!sessionId && !isSlash);

  return (
    <>
      <div
        className="composer"
        data-testid="input-composer"
        data-uploading={uploading ? 'true' : 'false'}
        style={composerStyle}
      >
        <div style={textareaWrapStyle}>
          {menuItems.length > 0 && (
            <SlashCommandMenu
              text={text}
              items={menuItems}
              activeIndex={activeIndex}
              onPick={(spec) => {
                setText(spec.name + ' ');
                setActiveIndex(0);
                requestAnimationFrame(() => taRef.current?.focus());
              }}
              onHover={(i) => setActiveIndex(i)}
            />
          )}
          <textarea
            ref={taRef}
            data-testid="composer-textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (slashError) setSlashError(null);
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={
              sessionId
                ? '输入消息或 / 唤起命令；可粘贴图片自动上传'
                : disabledHint ?? '请先选择会话'
            }
            disabled={!sessionId && !isSlash}
            style={textareaStyle}
            rows={2}
          />
          {slashError && (
            <div data-testid="composer-unknown-slash" style={errorStyle}>
              {slashError}
            </div>
          )}
          {error && (
            <div data-testid="composer-error" style={errorStyle}>
              {error}
            </div>
          )}
          {uploading && (
            <div data-testid="composer-uploading" style={uploadingStyle}>
              上传中…（{uploadCount}）
            </div>
          )}
        </div>
        <button
          type="button"
          data-testid="composer-send"
          onClick={() => void trySubmit()}
          disabled={sendDisabled}
          style={sendDisabled ? sendBtnDisabledStyle : sendBtnStyle}
        >
          {uploading ? '上传中…' : '发送'}
        </button>
      </div>
      <LocalPickerDialog />
    </>
  );
}

function clampIndex(v: number, max: number): number {
  if (!Number.isFinite(v)) return max;
  return Math.max(0, Math.min(max, Math.trunc(v)));
}

const composerStyle: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  padding: 12,
  borderTop: '1px solid #e0e0e0',
  background: '#fff',
};
const textareaWrapStyle: React.CSSProperties = {
  flex: 1,
  position: 'relative',
};
const textareaStyle: React.CSSProperties = {
  width: '100%',
  resize: 'none',
  padding: 8,
  border: '1px solid #ccc',
  borderRadius: 6,
  font: 'inherit',
  fontSize: 13,
  boxSizing: 'border-box',
};
const sendBtnStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const sendBtnDisabledStyle: React.CSSProperties = {
  ...sendBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
const errorStyle: React.CSSProperties = {
  marginTop: 6,
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '4px 8px',
  borderRadius: 4,
  fontSize: 12,
};
const uploadingStyle: React.CSSProperties = {
  marginTop: 6,
  fontSize: 12,
  color: '#0b5fff',
};
