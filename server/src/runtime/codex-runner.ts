import type { RuntimeInput, SpawnSpec, ParsedEvent } from '@web-agent/shared';
import type { AgentRuntime } from './agent-runtime.js';
import { formatAttachmentPrompt } from './attachment-prompt.js';

export const CODEX_COMMAND = 'codex';
export const CODEX_EXEC_BASE_ARGS: readonly string[] = [
  'exec',
  '--json',
  '--skip-git-repo-check',
];
export const CODEX_RESUME_VERB = 'resume';
export const CODEX_STDIN_SENTINEL = '-';
export const CODEX_YOLO_FLAG = '--dangerously-bypass-approvals-and-sandbox';
export const CODEX_RESUME_CONTINUE_TOKEN = 'continue';

export class CodexRunner implements AgentRuntime {
  buildSpawnSpec(input: RuntimeInput): SpawnSpec {
    const args: string[] = [];
    const isResume =
      typeof input.resumeTarget === 'string' &&
      input.resumeTarget.length > 0 &&
      input.resumeTarget !== CODEX_RESUME_CONTINUE_TOKEN;

    if (isResume) {
      args.push(CODEX_RESUME_VERB, input.resumeTarget as string);
    } else {
      args.push(...CODEX_EXEC_BASE_ARGS);
    }

    if (input.permissionMode === 'yolo') args.push(CODEX_YOLO_FLAG);

    for (const a of input.attachments ?? []) {
      if (a.kind === 'image') args.push('--image', a.absolutePath);
    }

    if (isResume) args.push(CODEX_STDIN_SENTINEL);

    const env: Record<string, string> = { HOME: input.homeDir };
    if (process.env.PATH) env.PATH = process.env.PATH;
    if (process.env.LANG) env.LANG = process.env.LANG;
    if (process.env.LC_ALL) env.LC_ALL = process.env.LC_ALL;
    if (process.env.NODE_EXTRA_CA_CERTS) env.NODE_EXTRA_CA_CERTS = process.env.NODE_EXTRA_CA_CERTS;
    for (const [k, v] of Object.entries(process.env)) {
      if (
        (k.startsWith('OPENAI_') || k.startsWith('CODEX_')) &&
        typeof v === 'string'
      ) {
        env[k] = v;
      }
    }

    const prefix = formatAttachmentPrompt(input.attachments ?? []);
    const stdin = prefix ? `${prefix}\n\n${input.message}` : input.message;

    return { command: CODEX_COMMAND, args, cwd: input.cwd, env, stdin };
  }

  parseOutputLine(line: string): ParsedEvent[] {
    const trimmed = line.trim();
    if (trimmed === '') return [];

    let obj: unknown;
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return [
        {
          type: 'error',
          payload: {
            code: 'invalid_json',
            message: e instanceof Error ? e.message : String(e),
            line: trimmed.length > 200 ? `${trimmed.slice(0, 200)}…` : trimmed,
          },
        },
      ];
    }

    if (!isRecord(obj)) return [];

    const out: ParsedEvent[] = [];
    switch (obj['type']) {
      case 'thread.started': {
        out.push({
          type: 'runtime_session',
          payload: {
            resumeTarget:
              typeof obj['thread_id'] === 'string' ? obj['thread_id'] : null,
          },
        });
        break;
      }
      case 'item.completed': {
        const item = isRecord(obj['item']) ? obj['item'] : null;
        if (!item) break;
        const itype = item['type'];
        if (itype === 'reasoning' || itype === 'text' || itype === 'agent_message') {
          out.push({
            type: 'text_delta',
            payload: { text: typeof item['text'] === 'string' ? item['text'] : '' },
          });
        } else if (
          itype === 'command_execution' ||
          itype === 'command' ||
          itype === 'file_change'
        ) {
          out.push({
            type: 'tool_call',
            payload: {
              name: typeof itype === 'string' ? itype : 'item',
              id: typeof item['id'] === 'string' ? item['id'] : null,
              input: item,
            },
          });
        }
        break;
      }
      case 'turn.completed': {
        out.push({
          type: 'cost',
          payload: { runtime: 'codex', usage: obj['usage'] ?? null },
        });
        out.push({
          type: 'done',
          payload: { subtype: 'success', is_error: false },
        });
        break;
      }
      case 'turn.failed': {
        const errObj = isRecord(obj['error']) ? obj['error'] : null;
        out.push({
          type: 'error',
          payload: {
            code: 'turn_failed',
            message:
              errObj && typeof errObj['message'] === 'string'
                ? errObj['message']
                : 'turn_failed',
          },
        });
        break;
      }
      default:
        break;
    }
    return out;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
