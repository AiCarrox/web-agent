import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SessionList } from '../components/SessionList';
import { CreateSessionModal } from '../components/CreateSessionModal';
import { EventTimeline, type TimelineEvent } from '../components/EventTimeline';
import { InteractionDialog } from '../components/InteractionDialog';
import { InputComposer } from '../components/InputComposer';
import { AttachmentTray } from '../components/AttachmentTray';
import { MobileDrawer } from '../components/MobileDrawer';
import { interactionStore } from '../state/interaction.store';
import {
  getToken,
  listSessions,
  deleteSession,
  type ApiError,
  type Session,
} from '../lib/api';
import { createWsClient, defaultWsUrl, type WsClient, type WsConnState } from '../ws/client';

const MOBILE_BREAKPOINT = 768;

export function Home() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [eventsBySession, setEventsBySession] = useState<Record<string, TimelineEvent[]>>({});
  const [wsState, setWsState] = useState<WsConnState>('idle');
  const [isMobile, setIsMobile] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [composerUploading, setComposerUploading] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const wsRef = useRef<WsClient | null>(null);

  useEffect(() => {
    function onResize() {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;
    listSessions({ limit: 50 })
      .then((r) => {
        if (cancelled) return;
        setSessions(r.items);
        if (r.items.length > 0 && !activeId) setActiveId(r.items[0]!.id);
      })
      .catch((e: ApiError) => {
        if (!cancelled) setListError(e.message ?? '加载会话失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const c = createWsClient({ url: defaultWsUrl(), token });
    wsRef.current = c;
    interactionStore.setSender((m) => c.send(m));
    const offState = c.onState((s) => setWsState(s));
    const offMsg = c.onMessage((msg) => {
      if (msg.type === 'event') {
        const ev = msg as {
          type: 'event';
          sessionId: string;
          runId: string;
          seq: number;
          eventType: string;
          payload: unknown;
          createdAt: number;
        };
        setEventsBySession((prev) => {
          const list = prev[ev.sessionId] ?? [];
          if (list.some((x) => x.seq === ev.seq)) return prev;
          const merged = [...list, {
            seq: ev.seq,
            runId: ev.runId,
            eventType: ev.eventType,
            payload: ev.payload,
            createdAt: ev.createdAt,
          }].sort((a, b) => a.seq - b.seq);
          return { ...prev, [ev.sessionId]: merged };
        });
      } else if (msg.type === 'interaction.pending') {
        const p = msg as {
          type: 'interaction.pending';
          sessionId: string;
          runId: string;
          interactionId: string;
          kind: string;
          prompt: unknown;
          options?: unknown[];
          ts: number;
        };
        interactionStore.onPending({
          sessionId: p.sessionId,
          runId: p.runId,
          interactionId: p.interactionId,
          kind: p.kind,
          prompt: p.prompt,
          options: p.options,
          ts: p.ts,
        });
      } else if (msg.type === 'interaction.resolved') {
        const r = msg as {
          type: 'interaction.resolved';
          sessionId: string;
          interactionId: string;
          resolution: unknown;
          resolver?: string;
          ts: number;
        };
        interactionStore.onResolved({
          sessionId: r.sessionId,
          interactionId: r.interactionId,
          resolution: r.resolution,
          resolver: r.resolver,
          ts: r.ts,
        });
      }
    });
    c.start();
    return () => {
      offState();
      offMsg();
      interactionStore.setSender(null);
      c.stop();
      wsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const c = wsRef.current;
    if (!c || !activeId) return;
    c.subscribe(activeId);
    return () => c.unsubscribe(activeId);
  }, [activeId]);

  async function onCreateSession() {
    setCreateModalOpen(true);
  }

  function onSessionCreated(s: { id: string }) {
    // Re-fetch to get full session object with all fields
    listSessions({ limit: 50 }).then((r) => {
      setSessions(r.items);
      setActiveId(s.id);
    });
    setCreateModalOpen(false);
    if (isMobile) setDrawerOpen(false);
  }

  function onSelect(id: string) {
    setActiveId(id);
    if (isMobile) setDrawerOpen(false);
  }

  async function onDeleteSession(session: Session) {
    if (session.status === 'running') {
      setListError('运行中的会话不能删除，请先停止 run。');
      return;
    }
    const ok = window.confirm(
      `确定删除会话「${session.title || session.id}」吗？\n\n这会同时删除 web-agent 记录以及 Claude/Codex 原生历史，无法恢复。`,
    );
    if (!ok) return;
    setDeletingId(session.id);
    setListError(null);
    try {
      await deleteSession(session.id);
      setEventsBySession((prev) => {
        const next = { ...prev };
        delete next[session.id];
        return next;
      });
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== session.id);
        if (activeId === session.id) setActiveId(next[0]?.id ?? null);
        return next;
      });
    } catch (e) {
      const err = e as ApiError;
      setListError(err.message ?? '删除会话失败');
    } finally {
      setDeletingId(null);
    }
  }

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? null,
    [sessions, activeId],
  );
  const events = activeId ? eventsBySession[activeId] ?? [] : [];

  const appendLocalEvent = useCallback(
    (ev: TimelineEvent) => {
      if (!activeId) return;
      setEventsBySession((prev) => {
        const list = prev[activeId] ?? [];
        if (list.some((x) => x.seq === ev.seq)) return prev;
        const merged = [...list, ev].sort((a, b) => a.seq - b.seq);
        return { ...prev, [activeId]: merged };
      });
    },
    [activeId],
  );

  const sendWs = useCallback((msg: Record<string, unknown>) => {
    wsRef.current?.send(msg);
  }, []);

  return (
    <div className="home-shell" style={isMobile ? mobileShellStyle : desktopShellStyle}>
      {isMobile && (
        <div style={mobileBarStyle}>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            style={mobileBtnStyle}
            aria-label="打开会话列表"
          >
            ☰ 会话
          </button>
          <div style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>
            {activeSession?.title ?? 'web-agent'}
          </div>
          <span style={stateBadgeStyle(wsState)}>{wsLabel(wsState)}</span>
        </div>
      )}

      {!isMobile && (
        <SessionList
          sessions={sessions}
          activeId={activeId}
          loading={loading}
          onSelect={onSelect}
          onCreate={onCreateSession}
          onDelete={onDeleteSession}
          deletingId={deletingId}
          error={listError}
        />
      )}

      {isMobile && (
        <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} side="left" width={280}>
          <SessionList
            sessions={sessions}
            activeId={activeId}
            loading={loading}
            onSelect={onSelect}
            onCreate={onCreateSession}
            onDelete={onDeleteSession}
            deletingId={deletingId}
            error={listError}
          />
        </MobileDrawer>
      )}

      <section className="timeline" style={timelineStyle}>
        {!isMobile && (
          <div style={timelineHeader}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>
              {activeSession?.title ?? '请选择或创建一个会话'}
            </div>
            <span style={stateBadgeStyle(wsState)}>{wsLabel(wsState)}</span>
          </div>
        )}
        <div style={eventsScrollStyle}>
          <EventTimeline
            events={events}
            emptyHint={
              activeSession ? '还没有事件，输入消息以开始第一个 run。' : '请新建会话开始'
            }
          />
        </div>
        <InputComposer
          sessionId={activeId}
          onLocalEvent={appendLocalEvent}
          send={sendWs}
          disabledHint={activeSession ? undefined : '请先选择会话'}
          onUploadingChange={setComposerUploading}
        />
      </section>

      {!isMobile && (
        <AttachmentTray
          sessionId={activeId}
          uploading={composerUploading}
        />
      )}

      <InteractionDialog />

      <CreateSessionModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={onSessionCreated}
      />
    </div>
  );
}

function wsLabel(s: WsConnState): string {
  switch (s) {
    case 'idle':
      return 'WS 待启动';
    case 'connecting':
      return 'WS 连接中…';
    case 'authing':
      return 'WS 鉴权中';
    case 'open':
      return 'WS 在线';
    case 'closed':
      return 'WS 已断开';
  }
}

const desktopShellStyle: React.CSSProperties = {
  display: 'flex',
  height: 'calc(100vh - 56px)',
  minHeight: 400,
};
const mobileShellStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: 'calc(100vh - 56px)',
  minHeight: 400,
  position: 'relative',
};
const mobileBarStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '8px 12px',
  borderBottom: '1px solid #e0e0e0',
  background: '#fff',
};
const mobileBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid #ccc',
  padding: '6px 10px',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const timelineStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
};
const timelineHeader: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '12px 20px',
  borderBottom: '1px solid #e0e0e0',
};
const eventsScrollStyle: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: '12px 20px',
  background: '#fcfcfc',
};
function stateBadgeStyle(s: WsConnState): React.CSSProperties {
  const color =
    s === 'open' ? '#0a7d33' : s === 'connecting' || s === 'authing' ? '#a06a00' : '#a02020';
  const bg =
    s === 'open' ? '#e7f5ec' : s === 'connecting' || s === 'authing' ? '#fff5e0' : '#fdecec';
  return {
    fontSize: 11,
    color,
    background: bg,
    padding: '2px 8px',
    borderRadius: 10,
    border: `1px solid ${color}33`,
  };
}
