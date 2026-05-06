import { SLASH_COMMAND_SPECS } from './specs';
import type { SlashContext, SlashSpec } from './types';
import { clearHandler } from './handlers/clear';
import { helpHandler } from './handlers/help';
import { costHandler } from './handlers/cost';
import { modelHandler } from './handlers/model';
import { modeHandler } from './handlers/mode';
import { cwdHandler } from './handlers/cwd';
import { profileHandler } from './handlers/profile';
import { resumeHandler } from './handlers/resume';

const HANDLERS: Record<string, SlashSpec['exec']> = {
  '/clear': clearHandler,
  '/model': modelHandler,
  '/mode': modeHandler,
  '/cost': costHandler,
  '/cwd': cwdHandler,
  '/profile': profileHandler,
  '/resume': resumeHandler,
  '/help': helpHandler,
};

export const slashCommands: SlashSpec[] = SLASH_COMMAND_SPECS.map((s) => {
  const exec = HANDLERS[s.name];
  if (!exec) throw new Error(`slash handler missing: ${s.name}`);
  return { ...s, exec };
});

export function findCommand(name: string): SlashSpec | null {
  const norm = name.startsWith('/') ? name : '/' + name;
  return slashCommands.find((c) => c.name === norm) ?? null;
}

export interface ParsedSlash {
  command: string;
  args: string[];
  rawArgs: string;
}

export function parseSlashInput(text: string): ParsedSlash | null {
  const t = text.trimStart();
  if (!t.startsWith('/')) return null;
  const sp = t.indexOf(' ');
  if (sp === -1) {
    return { command: t.trim(), args: [], rawArgs: '' };
  }
  const cmd = t.slice(0, sp);
  const rawArgs = t.slice(sp + 1).trim();
  const args = rawArgs.length > 0 ? rawArgs.split(/\s+/) : [];
  return { command: cmd, args, rawArgs };
}

export async function dispatchSlash(ctx: SlashContext, text: string): Promise<boolean> {
  const parsed = parseSlashInput(text);
  if (!parsed) return false;
  const spec = findCommand(parsed.command);
  if (!spec) return false;
  await spec.exec(ctx, parsed.args, parsed.rawArgs);
  return true;
}
