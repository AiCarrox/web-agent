import { localSeq, type SlashContext } from '../types';

export async function modeHandler(ctx: SlashContext, args: string[]): Promise<void> {
  const arg = args[0]?.trim().toLowerCase();
  if (arg === 'standard' || arg === 'yolo') {
    await applyMode(ctx, arg);
    return;
  }
  ctx.openLocalPicker({
    kind: 'permission',
    prompt: '请选择权限模式',
    options: [
      { label: 'standard（按需确认）', value: 'standard' },
      { label: 'yolo（全部允许）', value: 'yolo' },
    ],
    onResolve: (res) => {
      const v = pickValue(res, ['mode', 'permissionMode', 'value']);
      if (v === 'standard' || v === 'yolo') void applyMode(ctx, v);
    },
  });
}

async function applyMode(ctx: SlashContext, mode: 'standard' | 'yolo'): Promise<void> {
  try {
    await ctx.patchSession({ permissionMode: mode });
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'info', code: 'mode_set', message: `已切换权限模式: ${mode}` },
      createdAt: Date.now(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'mode_failed', message },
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
