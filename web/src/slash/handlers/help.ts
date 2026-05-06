import { localSeq, type SlashContext } from '../types';
import { SLASH_COMMAND_SPECS } from '../specs';

export function helpHandler(ctx: SlashContext): void {
  ctx.appendLocal({
    seq: localSeq(),
    runId: 'local',
    eventType: 'slash.help',
    payload: { commands: SLASH_COMMAND_SPECS },
    createdAt: Date.now(),
  });
}
