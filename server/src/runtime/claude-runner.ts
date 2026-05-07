import type { RuntimeInput, SpawnSpec, ParsedEvent } from '@web-agent/shared';
import type { AgentRuntime } from './agent-runtime.js';
import { formatAttachmentPrompt } from './attachment-prompt.js';

export const CLAUDE_BASE_ARGS: readonly string[] = [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
];
export const CLAUDE_YOLO_FLAG = '--dangerously-skip-permissions';
export const CLAUDE_RESUME_CONTINUE_TOKEN = 'continue';

export class ClaudeRunner implements AgentRuntime {
  buildSpawnSpec(input: RuntimeInput): SpawnSpec {
    const args: string[] = [...CLAUDE_BASE_ARGS];
    if (input.permissionMode === 'yolo') args.push(CLAUDE_YOLO_FLAG);
    if (input.resumeTarget) {
      if (input.resumeTarget === CLAUDE_RESUME_CONTINUE_TOKEN) {
        args.push('--continue');
      } else {
        args.push('--resume', input.resumeTarget);
      }
    }

    const env: Record<string, string> = { HOME: input.homeDir };
    if (process.env.PATH) env.PATH = process.env.PATH;
    if (process.env.LANG) env.LANG = process.env.LANG;
    if (process.env.LC_ALL) env.LC_ALL = process.env.LC_ALL;
    if (process.env.NODE_EXTRA_CA_CERTS) env.NODE_EXTRA_CA_CERTS = process.env.NODE_EXTRA_CA_CERTS;
    for (const [k, v] of Object.entries(process.env)) {
      if (k.startsWith('ANTHROPIC_') && typeof v === 'string') {
        env[k] = v;
      }
    }
    if (input.permissionMode === 'yolo') env.IS_SANDBOX = '1';

    const prefix = formatAttachmentPrompt(input.attachments ?? []);
    const stdin = prefix ? `${prefix}\n\n${input.message}` : input.message;

    return {
      command: 'claude',
      args,
      cwd: input.cwd,
      env,
      stdin,
    };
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
      case 'system': {
        if (obj['subtype'] === 'init') {
          out.push({
            type: 'runtime_session',
            payload: {
              resumeTarget: typeof obj['session_id'] === 'string' ? obj['session_id'] : null,
            },
          });
        }
        break;
      }
      case 'assistant': {
        const msg = obj['message'];
        const content = isRecord(msg) ? msg['content'] : undefined;
        if (Array.isArray(content)) {
          for (const c of content) {
            if (!isRecord(c)) continue;
            if (c['type'] === 'text' && typeof c['text'] === 'string') {
              out.push({ type: 'text_delta', payload: { text: c['text'] } });
            } else if (c['type'] === 'tool_use') {
              out.push({
                type: 'tool_call',
                payload: {
                  id: typeof c['id'] === 'string' ? c['id'] : null,
                  name: typeof c['name'] === 'string' ? c['name'] : null,
                  input: c['input'] ?? null,
                },
              });
            }
          }
        }
        break;
      }
      case 'user': {
        const msg = obj['message'];
        const content = isRecord(msg) ? msg['content'] : undefined;
        if (Array.isArray(content)) {
          for (const c of content) {
            if (!isRecord(c)) continue;
            if (c['type'] === 'tool_result') {
              const payload: Record<string, unknown> = {
                tool_use_id: typeof c['tool_use_id'] === 'string' ? c['tool_use_id'] : null,
                content: c['content'] ?? null,
              };
              if (c['is_error'] !== undefined) payload['is_error'] = c['is_error'];
              out.push({ type: 'tool_result', payload });
            }
          }
        }
        break;
      }
      case 'result': {
        out.push({
          type: 'cost',
          payload: {
            runtime: 'claude',
            total_cost_usd: obj['total_cost_usd'] ?? null,
            duration_ms: obj['duration_ms'] ?? null,
            num_turns: obj['num_turns'] ?? null,
            ...(obj['usage'] !== undefined ? { usage: obj['usage'] } : {}),
          },
        });
        out.push({
          type: 'done',
          payload: {
            subtype: typeof obj['subtype'] === 'string' ? obj['subtype'] : null,
            is_error: obj['is_error'] === true,
            session_id: typeof obj['session_id'] === 'string' ? obj['session_id'] : null,
            ...(obj['result'] !== undefined ? { result: obj['result'] } : {}),
          },
        });
        break;
      }
      case 'error': {
        out.push({
          type: 'error',
          payload: {
            code: typeof obj['code'] === 'string' ? obj['code'] : 'runtime_error',
            message:
              typeof obj['message'] === 'string'
                ? obj['message']
                : 'unknown_error',
            ...(obj['cause'] !== undefined ? { cause: obj['cause'] } : {}),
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
