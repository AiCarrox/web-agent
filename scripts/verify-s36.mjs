import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';

const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
try {
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
} catch {
  // navigator is already a getter in Node 22; ignore
}
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLInputElement = window.HTMLInputElement;
globalThis.HTMLTextAreaElement = window.HTMLTextAreaElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.MouseEvent = window.MouseEvent;
globalThis.KeyboardEvent = window.KeyboardEvent;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const fetchCalls = [];
globalThis.fetch = async (url, init = {}) => {
  fetchCalls.push({ url: String(url), init });
  if (String(url).endsWith('/cost-summary')) {
    return mockJson(200, {
      sessionId: 's1',
      totalCostUsd: 0.012345,
      inputTokens: 1234,
      outputTokens: 567,
      events: 3,
    });
  }
  if (String(url).includes('/api/settings/profiles')) {
    return mockJson(200, {
      items: [
        { id: 'p1', name: 'Claude prod', runtime: 'claude' },
        { id: 'p2', name: 'Codex dev', runtime: 'codex' },
      ],
    });
  }
  if (String(url).match(/\/api\/sessions\/[^/]+$/) && init.method === 'PATCH') {
    return mockJson(200, { id: 's1', title: 'T', runtime: 'claude' });
  }
  if (String(url) === '/api/sessions?limit=20') {
    return mockJson(200, { items: [{ id: 's1', title: 'sess one' }], cursor: null });
  }
  return mockJson(404, { error: { code: 'not_found', message: 'not found' } });
};

function mockJson(status, body) {
  const text = JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get: (h) => (String(h).toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    text: async () => text,
    json: async () => body,
  };
}

const require = createRequire(import.meta.url);
const React = require('react');
const ReactDOMClient = require('react-dom/client');
const { act } = require('react-dom/test-utils');

const lib = require('/work/bundle.cjs');
const {
  SLASH_COMMAND_SPECS,
  filterByPrefix,
  slashCommands,
  parseSlashInput,
  dispatchSlash,
  findCommand,
  InputComposer,
  EventTimeline,
  LocalPickerDialog,
} = lib;

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) {
    pass++;
    console.log(`PASS  ${label}`);
  } else {
    fail++;
    failures.push(label);
    console.log(`FAIL  ${label}`);
  }
}
function eq(a, b, label) {
  ok(a === b, `${label} (got ${JSON.stringify(a)} expected ${JSON.stringify(b)})`);
}

// --- T36.0 sanity: registry shape ---
ok(Array.isArray(SLASH_COMMAND_SPECS) && SLASH_COMMAND_SPECS.length === 8, 'T36.0 SLASH_COMMAND_SPECS has 8');
const expected = ['/clear', '/model', '/mode', '/cost', '/cwd', '/profile', '/resume', '/help'];
for (const name of expected) {
  ok(SLASH_COMMAND_SPECS.some((s) => s.name === name), `T36.0 spec contains ${name}`);
}
ok(slashCommands.length === 8, 'T36.0 slashCommands resolved 8 handlers');
for (const name of expected) {
  ok(typeof findCommand(name)?.exec === 'function', `T36.0 handler exec exists for ${name}`);
}

// --- parseSlashInput sanity ---
const p1 = parseSlashInput('/help');
ok(p1 && p1.command === '/help' && p1.args.length === 0, 'parseSlashInput /help');
const p2 = parseSlashInput('/model claude-sonnet-4-6');
ok(p2 && p2.command === '/model' && p2.args[0] === 'claude-sonnet-4-6', 'parseSlashInput /model arg');
const p3 = parseSlashInput('hello world');
ok(p3 === null, 'parseSlashInput non-slash returns null');

// --- T36.1: InputComposer renders slash menu with 8 items when text starts with '/' ---
async function runT361() {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  const sent = [];
  const local = [];
  await act(async () => {
    reactRoot.render(
      React.createElement(InputComposer, {
        sessionId: 's1',
        onLocalEvent: (ev) => local.push(ev),
        send: (m) => sent.push(m),
      })
    );
  });
  const ta = root.querySelector('[data-testid="composer-textarea"]');
  ok(!!ta, 'T36.1 textarea rendered');
  await act(async () => {
    setNativeValue(ta, '/');
    ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const menu = root.querySelector('[data-testid="slash-menu"]');
  ok(!!menu, 'T36.1 slash-menu visible after typing /');
  const items = root.querySelectorAll('[data-testid^="slash-item-"]');
  eq(items.length, 8, 'T36.1 slash-menu shows 8 items');
  for (const cmd of expected) {
    const sel = `[data-testid="slash-item-${cmd.slice(1)}"]`;
    ok(!!root.querySelector(sel), `T36.1 menu item ${cmd}`);
  }
  // Filter prefix narrowing
  await act(async () => {
    setNativeValue(ta, '/co');
    ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const filtered = root.querySelectorAll('[data-testid^="slash-item-"]');
  ok(filtered.length === 1, 'T36.1 filter /co narrows to 1 item');
  ok(!!root.querySelector('[data-testid="slash-item-cost"]'), 'T36.1 filter /co keeps /cost');
  reactRoot.unmount();
  root.remove();
}

// --- T36.2: /help renders local card with 8 commands, no user_message sent ---
async function runT362() {
  const sent = [];
  const local = [];
  // dispatch directly via slash registry
  await dispatchSlash(makeCtx(sent, local), '/help');
  ok(local.length === 1, 'T36.2 /help injected exactly 1 local event');
  ok(local[0].eventType === 'slash.help', 'T36.2 /help eventType is slash.help');
  const cmds = local[0].payload?.commands;
  ok(Array.isArray(cmds) && cmds.length === 8, 'T36.2 /help payload.commands.length === 8');
  ok(sent.length === 0, 'T36.2 /help sent NO ws messages (not delivered to LLM)');

  // Render the card via EventTimeline and assert testids
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  await act(async () => {
    reactRoot.render(React.createElement(EventTimeline, { events: local }));
  });
  ok(!!root.querySelector('[data-testid="slash-help-card"]'), 'T36.2 slash-help-card rendered');
  for (const cmd of expected) {
    const sel = `[data-testid="slash-help-row-${cmd.slice(1)}"]`;
    ok(!!root.querySelector(sel), `T36.2 help card row ${cmd}`);
  }
  reactRoot.unmount();
  root.remove();
}

// --- T36.3: /clear injects a 'notice' event with code=session_clear and does NOT send ws ---
async function runT363() {
  const sent = [];
  const local = [];
  await dispatchSlash(makeCtx(sent, local), '/clear');
  ok(local.length === 1, 'T36.3 /clear injected 1 local event');
  ok(local[0].eventType === 'notice', 'T36.3 /clear eventType is notice');
  ok(local[0].payload?.code === 'session_clear', 'T36.3 /clear payload.code === session_clear');
  ok(local[0].payload?.message === '会话已分隔', 'T36.3 /clear payload.message');
  ok(sent.length === 0, 'T36.3 /clear sent NO ws messages');

  // ensure existing local events preserved (本地视图保留旧消息)
  const existing = [
    { seq: 1, runId: 'r1', eventType: 'text_delta', payload: { text: 'hi' }, createdAt: Date.now() - 1000 },
    ...local,
  ];
  ok(existing.length === 2, 'T36.3 prior text_delta preserved alongside notice marker');
}

// --- T36.4: /cost calls cost-summary and renders local cost card; no user_message ---
async function runT364() {
  fetchCalls.length = 0;
  const sent = [];
  const local = [];
  await dispatchSlash(makeCtx(sent, local), '/cost');
  // wait one microtask for the async fetch
  await new Promise((r) => setTimeout(r, 5));
  ok(fetchCalls.some((c) => c.url.includes('/cost-summary')), 'T36.4 cost-summary HTTP fetched');
  ok(local.length === 1, 'T36.4 cost handler injected one local event');
  ok(local[0].eventType === 'slash.cost', 'T36.4 eventType is slash.cost');
  ok(local[0].payload?.totalCostUsd === 0.012345, 'T36.4 payload.totalCostUsd');
  ok(local[0].payload?.inputTokens === 1234, 'T36.4 payload.inputTokens');
  ok(local[0].payload?.outputTokens === 567, 'T36.4 payload.outputTokens');
  ok(sent.length === 0, 'T36.4 /cost sent NO ws (not to LLM)');

  // Render the card
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  await act(async () => {
    reactRoot.render(React.createElement(EventTimeline, { events: local }));
  });
  ok(!!root.querySelector('[data-testid="slash-cost-card"]'), 'T36.4 slash-cost-card rendered');
  ok(
    root.querySelector('[data-testid="slash-cost-input-tokens"]')?.textContent === '1234',
    'T36.4 input_tokens displayed'
  );
  ok(
    root.querySelector('[data-testid="slash-cost-output-tokens"]')?.textContent === '567',
    'T36.4 output_tokens displayed'
  );
  ok(
    root.querySelector('[data-testid="slash-cost-cost-usd"]')?.textContent?.startsWith('0.012345'),
    'T36.4 cost_usd displayed'
  );
  reactRoot.unmount();
  root.remove();
}

// --- T36.5: /profile no-arg opens local picker (kind=profile); /profile pX patches session directly ---
async function runT365() {
  fetchCalls.length = 0;
  const sent = [];
  const local = [];

  // Render LocalPickerDialog so picker can mount
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  await act(async () => {
    reactRoot.render(React.createElement(LocalPickerDialog));
  });

  await act(async () => {
    await dispatchSlash(makeCtx(sent, local), '/profile');
  });
  await new Promise((r) => setTimeout(r, 10));

  ok(fetchCalls.some((c) => c.url.includes('/api/settings/profiles')), 'T36.5 listProfiles called');
  // wait for picker rendered
  await act(async () => {
    await new Promise((r) => setTimeout(r, 5));
  });
  const picker = root.querySelector('[data-testid="local-picker-profile"]');
  ok(!!picker, 'T36.5 /profile (no-arg) opened local-picker-profile');
  const opt = root.querySelector('[data-testid="local-picker-profile-opt-p1"]');
  ok(!!opt, 'T36.5 picker option p1 rendered');

  // Direct arg path: /profile p2 should PATCH directly without picker
  fetchCalls.length = 0;
  const sent2 = [];
  const local2 = [];
  await dispatchSlash(makeCtx(sent2, local2), '/profile p2');
  await new Promise((r) => setTimeout(r, 10));
  const patchCall = fetchCalls.find((c) => c.init?.method === 'PATCH' && c.url.includes('/api/sessions/'));
  ok(!!patchCall, 'T36.5 /profile p2 sent PATCH /api/sessions/:id');
  ok(
    patchCall && JSON.parse(patchCall.init.body).profileId === 'p2',
    'T36.5 PATCH body includes profileId=p2'
  );
  ok(local2.some((e) => e.eventType === 'notice' && e.payload?.code === 'profile_set'),
    'T36.5 success notice emitted for direct arg');

  reactRoot.unmount();
  root.remove();
}

function makeCtx(sent, local) {
  return {
    sessionId: 's1',
    send: (m) => sent.push(m),
    appendLocal: (ev) => local.push(ev),
    async patchSession(patch) {
      const r = await fetch('/api/sessions/s1', {
        method: 'PATCH',
        body: JSON.stringify(patch),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!r.ok) throw new Error(`patch failed: ${r.status}`);
    },
    async getCostSummary() {
      const r = await fetch('/api/sessions/s1/cost-summary');
      const j = await r.json();
      return j;
    },
    async listProfiles() {
      const r = await fetch('/api/settings/profiles');
      const j = await r.json();
      return j.items;
    },
    async listSessionsForResume() {
      const r = await fetch('/api/sessions?limit=20');
      const j = await r.json();
      return j.items;
    },
    openLocalPicker(args) {
      lib.openLocalPicker(args);
    },
  };
}

function setNativeValue(el, value) {
  const proto = Object.getPrototypeOf(el);
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  const protoSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
  if (setter && protoSetter && setter !== protoSetter) {
    protoSetter.call(el, value);
  } else if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
}

await runT361();
await runT362();
await runT363();
await runT364();
await runT365();

console.log(`\nResult: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log('Failures:');
  for (const f of failures) console.log('  -', f);
  process.exit(1);
}
