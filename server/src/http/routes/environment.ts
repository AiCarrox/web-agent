import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { EnvironmentService } from '../../settings/environment.service.js';

export interface EnvironmentRouterDeps {
  environment: EnvironmentService;
  installScript?: string;
}

const DEFAULT_SCRIPT = '/app/scripts/install-runtime.sh';
const ALLOWED_TARGETS: ReadonlySet<string> = new Set(['claude', 'codex']);

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function sseLine(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export function createEnvironmentRouter(deps: EnvironmentRouterDeps): Hono {
  const r = new Hono();
  const script = deps.installScript ?? DEFAULT_SCRIPT;

  r.get('/api/settings/environment', async (c) => {
    const components = await deps.environment.checkAll();
    return c.json({ components, ts: Date.now() });
  });

  r.post('/api/settings/environment/install', async (c) => {
    const body = (await c.req.json().catch(() => null)) as
      | { component?: unknown; confirm?: unknown }
      | null;
    if (!body || typeof body !== 'object') {
      return c.json(err('body_required', 'body required'), 400);
    }
    const component =
      typeof body.component === 'string' ? body.component.toLowerCase() : '';
    if (!ALLOWED_TARGETS.has(component)) {
      return c.json(err('component_invalid', 'component must be claude or codex'), 400);
    }
    if (body.confirm !== true) {
      return c.json(err('confirm_required', 'confirm: true required'), 400);
    }

    c.header('Content-Type', 'text/event-stream');
    c.header('Cache-Control', 'no-cache');
    c.header('Connection', 'keep-alive');
    c.header('X-Accel-Buffering', 'no');

    return stream(c, async (s) => {
      const child = spawn(script, ['install', component, '--via', 'ui'], {
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const rlOut = createInterface({ input: child.stdout, crlfDelay: Infinity });
      const rlErr = createInterface({ input: child.stderr, crlfDelay: Infinity });

      const writes: Promise<void>[] = [];
      const safeWrite = (text: string) => {
        const p = s
          .write(text)
          .then(() => undefined)
          .catch(() => undefined);
        writes.push(p);
      };

      rlOut.on('line', (line) => {
        safeWrite(sseLine({ stream: 'stdout', line }));
      });
      rlErr.on('line', (line) => {
        safeWrite(sseLine({ stream: 'stderr', line }));
      });

      const exitCode: number | null = await new Promise((resolve) => {
        let resolved = false;
        const settle = (code: number | null) => {
          if (!resolved) {
            resolved = true;
            resolve(code);
          }
        };
        child.on('exit', (code) => settle(typeof code === 'number' ? code : null));
        child.on('error', (e) => {
          safeWrite(sseLine({ stream: 'stderr', line: `spawn error: ${e.message}` }));
          settle(null);
        });
      });

      rlOut.close();
      rlErr.close();
      await Promise.allSettled(writes);

      if (exitCode === 0) {
        await s.write(sseLine({ done: true, exitCode: 0 }));
      } else {
        await s.write(sseLine({ error: true, exitCode }));
        await s.write(sseLine({ done: true, exitCode }));
      }
    });
  });

  return r;
}
