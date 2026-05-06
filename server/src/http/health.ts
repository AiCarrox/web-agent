import { Hono } from 'hono';

export const APP_VERSION = '0.1.0';

export const healthRouter = new Hono();

healthRouter.get('/healthz', (c) =>
  c.json({ ok: true, version: APP_VERSION, ts: Date.now() }),
);

healthRouter.get('/readyz', (c) =>
  c.json({ ok: true, version: APP_VERSION, ts: Date.now() }),
);
