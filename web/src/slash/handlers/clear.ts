import { localSeq, type SlashContext } from '../types';

export function clearHandler(ctx: SlashContext): void {
  ctx.appendLocal({
    seq: localSeq(),
    runId: 'local',
    eventType: 'notice',
    payload: {
      level: 'info',
      code: 'session_clear',
      message: '会话已分隔',
    },
    createdAt: Date.now(),
  });
}
