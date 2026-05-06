import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';

const TOKEN = process.env.WA_TOKEN;
const SID = process.env.WA_SESSION_ID;
if (!TOKEN || !SID) throw new Error('missing env');

async function open() {
  const ws = new WebSocket('ws://127.0.0.1:3000/ws');
  ws.events = [];
  await new Promise((resolve, reject) => {
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: TOKEN })));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      ws.events.push(msg);
      if (msg.type === 'auth.ok') resolve(ws);
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error('timeout')), 5000);
  });
  return ws;
}

async function waitFor(ws, pred, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (ws.events.some(pred)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

// 1) 第一次连接: 订阅 + 起 run, 记下最后 seq
const w1 = await open();
w1.send(JSON.stringify({ type: 'subscribe', sessionId: SID }));
w1.send(JSON.stringify({
  type: 'run.create', clientOpId: randomUUID(),
  sessionId: SID,
  message: 'reply exactly: SEQ1',
}));
await waitFor(w1, (m) => m.type === 'run.status' && (m.status === 'completed' || m.status === 'failed'), 45000);

const seqsBefore = w1.events.filter((m) => m.type === 'event').map((m) => m.seq);
const maxSeqBefore = Math.max(...seqsBefore);
console.log('first_round_event_seqs:', JSON.stringify(seqsBefore));

w1.close();

// 2) 断开后：不订阅，发一条 run（通过新 ws，不 subscribe SID，只看 DB 侧累积 seq）
const w2 = await open();
// 不订阅, 发 run.create
w2.send(JSON.stringify({
  type: 'run.create', clientOpId: randomUUID(),
  sessionId: SID,
  message: 'reply exactly: SEQ2',
}));
await waitFor(w2, (m) => m.type === 'run.status' && (m.status === 'completed' || m.status === 'failed'), 45000);
console.log('second_round_done, W2 events types:', w2.events.map(m => m.type));
w2.close();

// wait a bit
await new Promise((r) => setTimeout(r, 800));

// 3) 重新 subscribe fromSeq=maxSeqBefore, 期待服务端重放新的 event
const w3 = await open();
w3.send(JSON.stringify({ type: 'subscribe', sessionId: SID, fromSeq: maxSeqBefore }));
await new Promise((r) => setTimeout(r, 2000));

const replayed = w3.events.filter((m) => m.type === 'event');
console.log('REPLAYED_COUNT:', replayed.length);
console.log('REPLAYED_SEQS:', replayed.map((m) => m.seq));
console.log('REPLAYED_TYPES:', replayed.map((m) => m.eventType));
const hasNewSeq = replayed.some((m) => m.seq > maxSeqBefore);
console.log('HAS_NEW_SEQ_AFTER_MAX_BEFORE:', hasNewSeq);

w3.close();
process.exit(0);
