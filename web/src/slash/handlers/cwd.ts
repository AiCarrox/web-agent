import { localSeq, type SlashContext } from '../types';

export async function cwdHandler(ctx: SlashContext, _args: string[], rawArgs: string): Promise<void> {
  const target = rawArgs.trim();
  if (target) {
    await applyCwd(ctx, target);
    return;
  }
  ctx.openLocalPicker({
    kind: 'cwd',
    prompt: '请输入新的工作目录（绝对路径）',
    options: [],
    onResolve: (res) => {
      const v = pickValue(res, ['cwd', 'path', 'value']);
      if (v) void applyCwd(ctx, v);
    },
  });
}

async function applyCwd(ctx: SlashContext, cwd: string): Promise<void> {
  try {
    await ctx.patchSession({ cwd });
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'info', code: 'cwd_set', message: `已切换 cwd: ${cwd}` },
      createdAt: Date.now(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'cwd_failed', message },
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
