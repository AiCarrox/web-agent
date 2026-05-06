import { localSeq, type SlashContext } from '../types';

export async function resumeHandler(ctx: SlashContext): Promise<void> {
  let items: { id: string; title: string }[] = [];
  try {
    items = await ctx.listSessionsForResume();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'resume_list_failed', message },
      createdAt: Date.now(),
    });
    return;
  }
  const options = [
    { label: '继续当前会话 (continue)', value: 'continue' },
    { label: '新建会话 (new)', value: 'new' },
    ...items.map((s) => ({ label: `恢复: ${s.title || s.id}`, value: s.id })),
  ];
  ctx.openLocalPicker({
    kind: 'resume',
    prompt: '请选择会话恢复目标',
    options,
    onResolve: (res) => {
      const v = pickValue(res, ['resumeTarget', 'value', 'id']);
      if (v) void applyResume(ctx, v);
    },
  });
}

async function applyResume(ctx: SlashContext, resumeTarget: string): Promise<void> {
  try {
    await ctx.patchSession({ resumeTarget });
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: {
        level: 'info',
        code: 'resume_set',
        message: `已设置恢复目标: ${resumeTarget}`,
      },
      createdAt: Date.now(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'resume_failed', message },
      createdAt: Date.now(),
    });
  }
}

function pickValue(res: unknown, keys: string[]): string | null {
  if (typeof res === 'string') return res;
  if (res && typeof res === 'object') {
    const r = res as Record<string, unknown>;
    for (const k of keys) {
      if (typeof r[k] === 'string') return r[k] as string;
    }
  }
  return null;
}
