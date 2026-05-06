import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';

const TOKEN = process.env.WA_TOKEN;
const SESSION_ID = process.env.WA_SESSION_ID;
if (!TOKEN || !SESSION_ID) throw new Error('missing env');

const ws = new WebSocket('ws://127.0.0.1:3000/ws');
const events = [];
const log = (m) => console.log(JSON.stringify(m));

ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: TOKEN })));

ws.on('message', async (raw) => {
  const msg = JSON.parse(raw.toString());
  events.push(msg);
  log({ rx: msg.type, status: msg.status, kind: msg.kind, code: msg.code });
  if (msg.type === 'auth.ok') {
    ws.send(JSON.stringify({ type: 'subscribe', sessionId: SESSION_ID }));
    ws.send(JSON.stringify({
      type: 'run.create',
      clientOpId: randomUUID(),
      sessionId: SESSION_ID,
      message: 'hi',
    }));
  }
  if (msg.type === 'interaction.pending') {
    log({ FULL: msg });
    // resolve accept
    ws.send(JSON.stringify({
      type: 'interaction.resolve',
      clientOpId: randomUUID(),
      interactionId: msg.interactionId,
      resolution: { accept: true },
    }));
  }
  if (msg.type === 'interaction.resolved') {
    log({ got: 'interaction.resolved', resolution: msg.resolution });
    setTimeout(() => { ws.close(); process.exit(0); }, 500);
  }
});
setTimeout(() => { console.error('timeout', JSON.stringify(events)); process.exit(2); }, 15000);
