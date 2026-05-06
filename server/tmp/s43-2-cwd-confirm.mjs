import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

const TOKEN = process.env.WA_TOKEN;
const PROFILE = process.env.WA_PROFILE_ID ?? '00000000-0000-0000-0000-00000000c1ad';
const SCENARIO = process.env.WA_SCENARIO ?? 'accept';
const CWD = process.env.WA_CWD;
if (!TOKEN || !CWD) throw new Error('missing env');

function openWs() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:3000/ws');
    ws.events = [];
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: TOKEN })));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      ws.events.push(msg);
      if (msg.type === 'auth.ok') resolve(ws);
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error('auth timeout')), 5000);
  });
}

async function waitFor(ws, pred, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (ws.events.some(pred)) return ws.events.find(pred);
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

const ws = await openWs();
const sessionOpId = randomUUID();
ws.send(JSON.stringify({
  type: 'session.create',
  clientOpId: sessionOpId,
  runtime: 'claude',
  cwd: CWD,
  profileId: PROFILE,
}));
const created = await waitFor(ws, (m) => m.type === 'session.created' && m.clientOpId === sessionOpId, 5000);
if (!created) throw new Error('session.created not received');
const sessionId = created.session.id;
console.log(JSON.stringify({ sessionId, cwd: CWD, scenario: SCENARIO }));

ws.send(JSON.stringify({ type: 'subscribe', sessionId }));

const runOpId = randomUUID();
ws.send(JSON.stringify({
  type: 'run.create',
  clientOpId: runOpId,
  sessionId,
  message: 'reply exactly: CWD-OK',
}));

const pending = await waitFor(ws, (m) => m.type === 'interaction.pending', 5000);
if (!pending) {
  console.log('NO_PENDING_SEEN events=', JSON.stringify(ws.events.slice(-10), null, 2));
  process.exit(3);
}
console.log('PENDING', JSON.stringify({
  interactionId: pending.interactionId,
  kind: pending.kind,
  options: pending.options,
}));

const cwdBeforeResolve = existsSync(CWD);
console.log('CWD_BEFORE_RESOLVE_EXISTS=' + cwdBeforeResolve);

const resolveOpId = randomUUID();
ws.send(JSON.stringify({
  type: 'interaction.resolve',
  clientOpId: resolveOpId,
  interactionId: pending.interactionId,
  resolution: { accept: SCENARIO === 'accept' },
}));

const resolved = await waitFor(ws, (m) => m.type === 'interaction.resolved', 5000);
console.log('RESOLVED', JSON.stringify({ resolver: resolved?.resolver, resolution: resolved?.resolution }));

if (SCENARIO === 'accept') {
  const completed = await waitFor(
    ws,
    (m) => m.type === 'run.status' && m.status === 'completed',
    120000,
  );
  console.log('COMPLETED', JSON.stringify({
    runId: completed?.runId,
    exitCode: completed?.exitCode,
    status: completed?.status,
  }));
} else {
  const aborted = await waitFor(
    ws,
    (m) => m.type === 'run.status' && m.status === 'aborted',
    10000,
  );
  console.log('ABORTED', JSON.stringify({ runId: aborted?.runId, status: aborted?.status, reason: aborted?.abortReason }));
}

await new Promise((r) => setTimeout(r, 2000));
const statusList = ws.events.filter((m) => m.type === 'run.status').map((m) => ({
  runId: m.runId,
  status: m.status,
  reason: m.abortReason,
  exitCode: m.exitCode,
}));
const eventRows = ws.events.filter((m) => m.type === 'event').map((m) => ({
  runId: m.runId,
  eventType: m.eventType,
  seq: m.seq,
}));
console.log('RUN_STATUS_TRACE', JSON.stringify(statusList));
console.log('EVENT_TRACE', JSON.stringify(eventRows.slice(0, 60)));
console.log('CWD_AFTER_EXISTS=' + existsSync(CWD));
console.log('SESSION_ID', sessionId);
ws.close();
process.exit(0);
