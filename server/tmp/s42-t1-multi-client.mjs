// T42.1 多端订阅同步: 两个 WS 客户端订阅同一 sessionId，
// 一端发 run.create，两端都应收到 event(text_delta) 和 run.status。
// 然后一端 unsubscribe / close，另一端仍能继续接收剩余事件。
import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';

const TOKEN = process.env.WA_TOKEN;
const SESSION_ID = process.env.WA_SESSION_ID;
const MSG = process.env.WA_MSG ?? 'reply exactly: PONG42';
const WS_URL = 'ws://127.0.0.1:3000/ws';
if (!TOKEN || !SESSION_ID) throw new Error('missing WA_TOKEN/WA_SESSION_ID');

function openClient(label) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    ws.label = label;
    ws.events = [];
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: TOKEN })));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      ws.events.push(msg);
      if (msg.type === 'auth.ok') {
        ws.send(JSON.stringify({ type: 'subscribe', sessionId: SESSION_ID }));
        resolve(ws);
      }
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error(`${label}: open timeout`)), 5000);
  });
}

function summarize(ws) {
  const counts = {};
  const eventTypes = {};
  const runStatuses = [];
  for (const m of ws.events) {
    counts[m.type] = (counts[m.type] ?? 0) + 1;
    if (m.type === 'event') eventTypes[m.eventType] = (eventTypes[m.eventType] ?? 0) + 1;
    if (m.type === 'run.status') runStatuses.push(m.status);
  }
  return { label: ws.label, counts, eventTypes, runStatuses };
}

const a = await openClient('A');
const b = await openClient('B');
console.log('both_subscribed');

// A 发起 run
const opId = randomUUID();
a.send(JSON.stringify({
  type: 'run.create',
  clientOpId: opId,
  sessionId: SESSION_ID,
  message: MSG,
}));

// 等 A / B 任一看到 run.status=completed 或 10s 超时
async function waitFor(ws, predicate, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (ws.events.some(predicate)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}
const doneA = await waitFor(a, (m) => m.type === 'run.status' && (m.status === 'completed' || m.status === 'failed' || m.status === 'aborted'), 45000);
const doneB = await waitFor(b, (m) => m.type === 'run.status' && (m.status === 'completed' || m.status === 'failed' || m.status === 'aborted'), 5000);

console.log(JSON.stringify({ phase: 'stage1_done', doneA, doneB, A: summarize(a), B: summarize(b) }, null, 2));

// stage 2: B 取消订阅, A 发第二条 run，B 不应再收到 event
b.send(JSON.stringify({ type: 'unsubscribe', sessionId: SESSION_ID }));
await new Promise((r) => setTimeout(r, 300));
const lenB1 = b.events.length;

const op2 = randomUUID();
a.send(JSON.stringify({
  type: 'run.create',
  clientOpId: op2,
  sessionId: SESSION_ID,
  message: MSG + ' #2',
}));

await waitFor(a, (m) => m.type === 'run.status' && (m.status === 'completed' || m.status === 'failed' || m.status === 'aborted') && a.events.filter(e => e.type === 'run.status').length >= 5, 45000);

await new Promise((r) => setTimeout(r, 1000));
const lenB2 = b.events.length;
console.log(JSON.stringify({ phase: 'stage2_done', lenB_before_unsub: lenB1, lenB_after: lenB2, delta: lenB2 - lenB1, A: summarize(a), B: summarize(b) }, null, 2));

a.close();
b.close();
process.exit(0);
