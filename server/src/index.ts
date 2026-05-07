import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { healthRouter } from './http/health.js';
import { createSessionsRouter } from './http/routes/sessions.js';
import { createAttachmentsRouter } from './http/routes/attachments.js';
import { createEnvironmentRouter } from './http/routes/environment.js';
import { createProfilesRouter } from './http/routes/profiles.js';
import { createIntegrationsRouter } from './http/routes/integrations.js';
import { createRunsRawRouter } from './http/routes/runs-raw.js';
import { createCostRouter } from './http/routes/cost.js';
import {
  createAuthPublicRouter,
  createAuthPrivateRouter,
} from './http/routes/auth.js';
import { openDb } from './db/database.js';
import { migrate } from './db/migrate.js';
import { SessionService } from './session/session.service.js';
import { AttachmentService } from './attachments/attachment.service.js';
import { EnvironmentService } from './settings/environment.service.js';
import { ProfileService } from './settings/profile.service.js';
import { McpServerService, SkillService } from './settings/integrations.service.js';
import { SecurityService } from './settings/security.service.js';
import { AuthService } from './auth/auth.service.js';
import {
  createAuthMiddleware,
  createMustChangePasswordGate,
} from './auth/auth.middleware.js';
import { loadMasterKey, createSecretBox, SecretBoxHolder } from './crypto/secret.js';
import { createWsServer } from './ws/ws-server.js';
import { EventLogService } from './session/event-log.service.js';
import { ProcessRegistry } from './process/process-registry.js';
import { RuntimeRegistry } from './runtime/runtime-registry.js';
import { IdempotencyService } from './idempotency/idempotency.service.js';

const dbPath = process.env.WEB_AGENT_DB_PATH ?? '/app/data/web-agent.db';
const secretKeyPath = process.env.WEB_AGENT_SECRET_KEY_PATH ?? '/app/data/secret.key';
const webDistDir = process.env.WEB_AGENT_WEB_DIST ?? '/app/web/dist';
const dataRoot = process.env.WEB_AGENT_DATA_ROOT ?? '/app/data';
const db = openDb(dbPath);
migrate(db);

const masterKey = loadMasterKey(secretKeyPath);
const secretBoxHolder = new SecretBoxHolder(createSecretBox(masterKey));

const sessions = new SessionService(db);
const attachments = new AttachmentService(db);
const environment = new EnvironmentService();
const profiles = new ProfileService(db, secretBoxHolder);
const mcp = new McpServerService(db, secretBoxHolder);
const skills = new SkillService(db);
const security = new SecurityService(db, secretKeyPath, secretBoxHolder);
const auth = new AuthService(db);
const eventLog = new EventLogService(db);
const idempotency = new IdempotencyService(db);
const runtimeRegistry = new RuntimeRegistry();

const bootstrap = await auth.bootstrap();
if (bootstrap.generated) {
  console.log(`auth bootstrap: initial password written to ${bootstrap.initialPasswordPath}`);
} else {
  console.log('auth bootstrap: existing auth.json detected, no initial password written');
}

const app = new Hono();

app.route('/', healthRouter);
app.route('/', createAuthPublicRouter({ auth }));

app.use('/api/*', createAuthMiddleware(auth));
app.use('/api/*', createMustChangePasswordGate(auth));

app.route('/', createAuthPrivateRouter({ auth }));
app.route('/', createSessionsRouter({ db, sessions }));
app.route('/', createCostRouter({ db, sessions }));
app.route('/', createAttachmentsRouter({ attachments }));
app.route('/', createEnvironmentRouter({ environment }));
app.route('/', createProfilesRouter({ profiles }));
app.route('/', createIntegrationsRouter({ mcp, skills, security }));
app.route('/', createRunsRawRouter({ db }));

const SPA_INDEX_PATH = `${webDistDir}/index.html`;
const SPA_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const SPA_BLOCKED_EXACT: ReadonlySet<string> = new Set(['/healthz', '/readyz', '/ws']);
const SPA_BLOCKED_PREFIXES: readonly string[] = ['/api/', '/ws/'];

function safeJoinUnderRoot(root: string, requestPath: string): string | null {
  let rel: string;
  try {
    rel = decodeURIComponent(requestPath.replace(/^\/+/, ''));
  } catch {
    return null;
  }
  if (rel.includes('\0')) return null;
  const target = resolve(root, rel);
  const rootResolved = resolve(root);
  if (target !== rootResolved && !target.startsWith(rootResolved + '/')) return null;
  return target;
}

app.get('*', (c) => {
  const path = c.req.path;
  if (
    SPA_BLOCKED_EXACT.has(path) ||
    SPA_BLOCKED_PREFIXES.some((p) => path.startsWith(p))
  ) {
    return c.json({ error: { code: 'not_found', message: 'not found' } }, 404);
  }
  const tried = safeJoinUnderRoot(webDistDir, path);
  if (tried && existsSync(tried) && statSync(tried).isFile()) {
    const ext = extname(tried).toLowerCase();
    const buf = readFileSync(tried);
    c.header('Content-Type', SPA_MIME[ext] ?? 'application/octet-stream');
    return c.body(buf);
  }
  if (existsSync(SPA_INDEX_PATH)) {
    const html = readFileSync(SPA_INDEX_PATH, 'utf8');
    c.header('Content-Type', 'text/html; charset=utf-8');
    return c.body(html);
  }
  return c.text('SPA not built', 503);
});

const port = Number(process.env.WEB_AGENT_PORT ?? 3000);
const host = process.env.WEB_AGENT_BIND ?? '0.0.0.0';

const wsHandle: { current: ReturnType<typeof createWsServer> | null } = { current: null };

const processRegistry = new ProcessRegistry(
  db,
  eventLog,
  (rt) => runtimeRegistry.get(rt),
  {
    dataRoot,
    secretBox: secretBoxHolder,
    hooks: {
      onRunStatus: (e) => {
        wsHandle.current?.broadcastRunStatus(e);
      },
      onInteractionPending: (e) => {
        wsHandle.current?.broadcastInteractionPending(e);
      },
    },
  },
);

eventLog.onAppended((e) => {
  wsHandle.current?.broadcastEvent({
    sessionId: e.sessionId,
    runId: e.runId,
    seq: e.seq,
    eventType: e.type,
    payload: e.payload,
    createdAt: e.createdAt,
  });
});

const ws = createWsServer({
  authService: auth,
  db,
  sessions,
  attachments,
  processRegistry,
  idempotency,
  noServer: true,
});
wsHandle.current = ws;

const httpServer = serve({ fetch: app.fetch, port, hostname: host }, () => {
  console.log(`listening on ${host}:${port}`);
}) as unknown as HttpServer;

httpServer.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
  let pathname = '/';
  try {
    pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  } catch {
    pathname = '/';
  }
  if (pathname === '/ws') {
    ws.wss.handleUpgrade(req, socket, head, (wsConn) => {
      ws.wss.emit('connection', wsConn, req);
    });
    return;
  }
  socket.destroy();
});
