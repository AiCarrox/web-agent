import { localSeq, type SlashContext } from '../types';

const KNOWN_MODELS = [
  'claude-opus-4-7',
  'claude-sonnet-4-6',
  'claude-haiku-4-5-20251001',
];

export async function modelHandler(ctx: SlashContext, args: string[]): Promise<void> {
  const id = args[0]?.trim();
  if (id) {
    await applyModel(ctx, id);
    return;
  }
  ctx.openLocalPicker({
    kind: 'model',
    prompt: '请选择模型',
    options: KNOWN_MODELS.map((m) => ({ label: m, value: m })),
    onResolve: (res) => {
      const v = pickValue(res, ['model', 'value', 'id']);
      if (v) void applyModel(ctx, v);
    },
  });
}

async function applyModel(ctx: SlashContext, model: string): Promise<void> {
  try {
    await ctx.patchSession({ model });
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'info', code: 'model_set', message: `已切换模型: ${model}` },
      createdAt: Date.now(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'model_failed', message },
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
