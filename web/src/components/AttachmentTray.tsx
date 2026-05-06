import { useEffect, useRef, useState } from 'react';
import {
  composerStore,
  type ComposerAttachment,
  type ComposerStoreState,
} from '../state/composer.store';
import {
  ATTACHMENT_MAX_BYTES,
  deleteAttachment,
  isAttachmentMimeAllowed,
  uploadAttachment,
} from '../lib/api';

export interface AttachmentTrayProps {
  sessionId: string | null;
  uploading?: boolean;
  uploadCount?: number;
  onUploadingChange?: (uploading: boolean) => void;
  onError?: (msg: string) => void;
}

interface RowState extends ComposerAttachment {
  removing?: boolean;
}

export function AttachmentTray({
  sessionId,
  uploading,
  uploadCount,
  onUploadingChange,
  onError,
}: AttachmentTrayProps) {
  const [state, setState] = useState<ComposerStoreState>(() => composerStore.getState());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removing, setRemoving] = useState<Set<string>>(new Set());
  const [localUploading, setLocalUploading] = useState(false);
  const [localCount, setLocalCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => composerStore.subscribe(setState), []);

  const isUploading = uploading ?? localUploading;
  const inflight = uploadCount ?? localCount;

  function reportError(msg: string): void {
    setError(msg);
    onError?.(msg);
  }

  async function handleFiles(files: FileList | File[]): Promise<void> {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setError(null);
    const valid: File[] = [];
    for (const f of arr) {
      if (f.size > ATTACHMENT_MAX_BYTES) {
        reportError(`${f.name} 超过 max 25MB（${(f.size / (1024 * 1024)).toFixed(1)}MB）`);
        continue;
      }
      if (!isAttachmentMimeAllowed(f.type || 'application/octet-stream')) {
        reportError(`${f.name} 类型不支持：${f.type || '未知'}`);
        continue;
      }
      valid.push(f);
    }
    if (valid.length === 0) return;
    setLocalUploading(true);
    setLocalCount((c) => c + valid.length);
    onUploadingChange?.(true);
    try {
      for (const f of valid) {
        try {
          const dto = await uploadAttachment(f, { sessionId });
          composerStore.addAttachments([
            {
              id: dto.id,
              name: dto.userLabel,
              size: dto.sizeBytes,
              contentType: dto.mime,
            },
          ]);
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          reportError(`上传失败：${f.name} · ${m}`);
        } finally {
          setLocalCount((c) => Math.max(0, c - 1));
        }
      }
    } finally {
      setLocalUploading(false);
      onUploadingChange?.(false);
    }
  }

  async function onRemove(id: string): Promise<void> {
    setRemoving((s) => new Set(s).add(id));
    try {
      try {
        await deleteAttachment(id);
      } catch {
        /* server-side may already be missing — still drop locally */
      }
      composerStore.removeAttachment(id);
    } finally {
      setRemoving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  return (
    <aside
      className="attachment-tray"
      data-testid="attachment-tray"
      style={trayStyle}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
      }}
    >
      <div style={trayHeaderStyle}>
        <span style={{ fontWeight: 500 }}>附件托盘</span>
        <span style={trayCountStyle} data-testid="attachment-tray-count">
          {state.attachments.length}
        </span>
      </div>

      <div style={trayActionsStyle}>
        <button
          type="button"
          data-testid="attachment-tray-upload"
          style={trayBtnStyle}
          disabled={isUploading}
          onClick={() => {
            setPickerOpen(true);
            fileRef.current?.click();
          }}
        >
          {isUploading ? `上传中… (${inflight})` : '+ 上传'}
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          data-testid="attachment-tray-file-input"
          style={{ display: 'none' }}
          onChange={(e) => {
            const fl = e.target.files;
            if (fl && fl.length) void handleFiles(fl);
            if (fileRef.current) fileRef.current.value = '';
            setPickerOpen(false);
          }}
        />
      </div>

      {error && (
        <div data-testid="attachment-tray-error" style={trayErrorStyle}>
          {error}
        </div>
      )}

      <div style={trayBodyStyle}>
        {state.attachments.length === 0 && !isUploading && (
          <div style={trayEmptyStyle} data-testid="attachment-tray-empty">
            尚无附件。可拖拽到此或点 [+ 上传]。
          </div>
        )}
        {state.attachments.map((a) => (
          <Row
            key={a.id}
            row={{ ...a, removing: removing.has(a.id) }}
            onRemove={() => void onRemove(a.id)}
          />
        ))}
        {isUploading && (
          <div data-testid="attachment-tray-uploading-mask" style={uploadMaskStyle}>
            上传中… ({inflight})
          </div>
        )}
      </div>

      <div style={trayFooterStyle}>{`${state.attachments.length} 项${pickerOpen ? '·选择中' : ''}`}</div>
    </aside>
  );
}

function Row({ row, onRemove }: { row: RowState; onRemove: () => void }) {
  return (
    <div
      data-testid={`attachment-tray-row-${row.id}`}
      style={rowStyle}
    >
      <div style={rowMainStyle}>
        <span style={rowNameStyle}>{row.name ?? row.id.slice(0, 8)}</span>
        <span style={rowMetaStyle}>
          {humanSize(row.size)} · {row.contentType ?? 'application/octet-stream'}
        </span>
      </div>
      <button
        type="button"
        data-testid={`attachment-tray-remove-${row.id}`}
        style={rowRemoveBtnStyle}
        disabled={row.removing}
        onClick={onRemove}
        aria-label={`删除 ${row.name ?? row.id}`}
      >
        {row.removing ? '…' : '×'}
      </button>
    </div>
  );
}

function humanSize(n?: number): string {
  if (!n || n <= 0) return '0B';
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / (1024 * 1024)).toFixed(2)}MB`;
}

const trayStyle: React.CSSProperties = {
  width: 260,
  borderLeft: '1px solid #e0e0e0',
  display: 'flex',
  flexDirection: 'column',
  background: '#fafafa',
  position: 'relative',
};
const trayHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '12px 16px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 13,
};
const trayCountStyle: React.CSSProperties = {
  marginLeft: 'auto',
  fontSize: 11,
  color: '#666',
  background: '#eee',
  padding: '1px 8px',
  borderRadius: 10,
};
const trayActionsStyle: React.CSSProperties = {
  padding: '8px 12px',
  borderBottom: '1px solid #e0e0e0',
};
const trayBtnStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 10px',
  background: '#fff',
  border: '1px dashed #b8b8b8',
  borderRadius: 6,
  fontSize: 12,
  cursor: 'pointer',
  color: '#333',
};
const trayBodyStyle: React.CSSProperties = {
  flex: 1,
  padding: 12,
  fontSize: 12,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};
const trayEmptyStyle: React.CSSProperties = {
  color: '#999',
  textAlign: 'center',
  padding: '20px 8px',
};
const trayErrorStyle: React.CSSProperties = {
  margin: '8px 12px 0',
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '6px 8px',
  borderRadius: 4,
  fontSize: 12,
};
const trayFooterStyle: React.CSSProperties = {
  padding: '6px 12px',
  borderTop: '1px solid #eaeaea',
  color: '#888',
  fontSize: 11,
};
const rowStyle: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  alignItems: 'center',
  border: '1px solid #e0e6ee',
  borderRadius: 4,
  background: '#fff',
  padding: '6px 8px',
};
const rowMainStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
};
const rowNameStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#222',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};
const rowMetaStyle: React.CSSProperties = {
  fontSize: 11,
  color: '#888',
};
const rowRemoveBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid #d0d0d0',
  width: 22,
  height: 22,
  borderRadius: 11,
  cursor: 'pointer',
  color: '#666',
};
const uploadMaskStyle: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  background: 'rgba(255,255,255,0.65)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 13,
  color: '#0b5fff',
  fontWeight: 500,
  pointerEvents: 'none',
};
