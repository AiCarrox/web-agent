import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';

const TOKEN = process.env.WA_TOKEN;
const SID1 = process.env.WA_SID1;
const SID2 = process.env.WA_SID2;
if (!TOKEN || !SID1 || !SID2) throw new Error('missing env');

async function openAndSub(sessionId, label) {
  const ws = new WebSocket('ws://127.0.0.1:3000/ws');
  ws.events = [];
  ws.label = label;
  await new Promise((resolve, reject) => {
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: TOKEN })));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      ws.events.push(msg);
      if (msg.type === 'auth.ok') {
        ws.send(JSON.stringify({ type: 'subscribe', sessionId }));
        resolve(ws);
      }
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error('timeout')), 5000);
  });
  return ws;
}

const w1 = await openAndSub(SID1, 'S1');
const w2 = await openAndSub(SID2, 'S2');

// 先启动 S1 run（长任务保持 running 状态）
w1.send(JSON.stringify({
  type: 'run.create', clientOpId: randomUUID(),
  sessionId: SID1,
  message: 'write a 500-word essay about concurrent rust programming, take your time',
}));

// 等 S1 进入 running
async function waitFor(ws, pred, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (ws.events.some(pred)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}
await waitFor(w1, (m) => m.type === 'run.status' && m.status === 'running', 10000);
console.log('S1_running');

// 立即在 S2 启动 run，同 cwd
w2.send(JSON.stringify({
  type: 'run.create', clientOpId: randomUUID(),
  sessionId: SID2,
  message: 'hi',
}));

await waitFor(w2, (m) => m.type === 'event' && m.eventType === 'notice', 10000);

// 等 S2 run 完成，避免脏数据
await waitFor(w2, (m) => m.type === 'run.status' && (m.status === 'completed' || m.status === 'failed' || m.status === 'aborted'), 60000);

// 找出 S2 收到的 notice event
const notice = w2.events.find((m) => m.type === 'event' && m.eventType === 'notice');
console.log('NOTICE_ON_S2:', JSON.stringify(notice));

// 同时检查 S1 是否也收到 notice（理论上不会）
const s1Notice = w1.events.find((m) => m.type === 'event' && m.eventType === 'notice');
console.log('NOTICE_ON_S1:', JSON.stringify(s1Notice));

w1.close();
w2.close();
process.exit(0);
