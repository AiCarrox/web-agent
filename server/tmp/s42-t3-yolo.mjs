import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';

const TOKEN = process.env.WA_TOKEN;
const SESSION_ID = process.env.WA_SESSION_ID;
const MODE = process.env.WA_MODE ?? 'yolo';
if (!TOKEN || !SESSION_ID) throw new Error('missing env');

const ws = new WebSocket('ws://127.0.0.1:3000/ws');
const log = (m) => console.log(JSON.stringify(m));

ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: TOKEN })));

ws.on('message', async (raw) => {
  const msg = JSON.parse(raw.toString());
  log({ rx: msg.type, sub: msg.subtype, status: msg.status, event: msg.eventType });
  if (msg.type === 'auth.ok') {
    ws.send(JSON.stringify({ type: 'subscribe', sessionId: SESSION_ID }));
    ws.send(JSON.stringify({
      type: 'run.create',
      clientOpId: randomUUID(),
      sessionId: SESSION_ID,
      message: 'reply exactly: YO',
      permissionMode: MODE,
    }));
  }
  if (msg.type === 'run.status' && (msg.status === 'completed' || msg.status === 'failed' || msg.status === 'aborted')) {
    setTimeout(() => { ws.close(); process.exit(0); }, 500);
  }
});
setTimeout(() => { console.error('timeout'); process.exit(2); }, 60000);
