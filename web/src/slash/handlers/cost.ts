import { localSeq, type SlashContext } from '../types';

export async function costHandler(ctx: SlashContext): Promise<void> {
  if (!ctx.sessionId) {
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'warn', code: 'no_session', message: '请先选择会话' },
      createdAt: Date.now(),
    });
    return;
  }
  try {
    const summary = await ctx.getCostSummary();
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'slash.cost',
      payload: summary,
      createdAt: Date.now(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'cost_failed', message },
      createdAt: Date.now(),
    });
  }
}
