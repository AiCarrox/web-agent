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
  /* ignore */
}
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLInputElement = window.HTMLInputElement;
globalThis.HTMLTextAreaElement = window.HTMLTextAreaElement;
globalThis.HTMLSelectElement = window.HTMLSelectElement;
globalThis.HTMLDivElement = window.HTMLDivElement;
globalThis.HTMLButtonElement = window.HTMLButtonElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.MouseEvent = window.MouseEvent;
globalThis.KeyboardEvent = window.KeyboardEvent;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

window.confirm = () => true;

// --- Fake server state ---
const mcps = new Map(); // id -> dto
const skills = new Map();
let nextMcpId = 1;
let nextSkillId = 1;

// rotate-key state machine
let rotateMode = 'ok'; // 'ok' | '503' | 'fail'
let rotateCalls = 0;
let rotatedRowsTotal = 0;
let lastRotatedAt = 0;

const fetchCalls = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  fetchCalls.push({ url: u, method, init });

  // --- MCP ---
  if (u === '/api/settings/integrations/mcp' && method === 'GET') {
    return mockJson(200, { items: [...mcps.values()].sort((a, b) => b.createdAt - a.createdAt) });
  }
  if (u === '/api/settings/integrations/mcp' && method === 'POST') {
    const body = JSON.parse(init.body);
    const id = `m${nextMcpId++}`;
    const now = Date.now();
    const dto = {
      id,
      profileId: body.profileId ?? null,
      name: body.name,
      transport: body.transport,
      config: body.config,
      hasSecrets: !!body.secrets && Object.keys(body.secrets).length > 0,
      enabled: body.enabled ?? true,
      createdAt: now,
      updatedAt: now,
    };
    mcps.set(id, dto);
    return mockJson(201, dto);
  }
  const mMcp = u.match(/^\/api\/settings\/integrations\/mcp\/([^/]+)$/);
  if (mMcp && method === 'PATCH') {
    const id = decodeURIComponent(mMcp[1]);
    const existing = mcps.get(id);
    if (!existing) return mockJson(404, { error: { code: 'mcp_not_found', message: 'not found' } });
    const body = JSON.parse(init.body);
    const updated = { ...existing, ...body, updatedAt: Date.now() };
    if ('secrets' in body) {
      updated.hasSecrets = !!body.secrets && Object.keys(body.secrets).length > 0;
      delete updated.secrets;
    }
    mcps.set(id, updated);
    return mockJson(200, updated);
  }
  if (mMcp && method === 'DELETE') {
    mcps.delete(decodeURIComponent(mMcp[1]));
    return { status: 204, ok: true, headers: { get: () => null }, text: async () => '', json: async () => null };
  }

  // --- Skills ---
  if (u === '/api/settings/integrations/skills' && method === 'GET') {
    return mockJson(200, { items: [...skills.values()].sort((a, b) => b.createdAt - a.createdAt) });
  }
  if (u === '/api/settings/integrations/skills' && method === 'POST') {
    const body = JSON.parse(init.body);
    const id = `s${nextSkillId++}`;
    const now = Date.now();
    const dto = {
      id,
      profileId: body.profileId ?? null,
      name: body.name,
      description: body.description ?? null,
      body: body.body,
      enabled: body.enabled ?? true,
      createdAt: now,
      updatedAt: now,
    };
    skills.set(id, dto);
    return mockJson(201, dto);
  }
  const mSkill = u.match(/^\/api\/settings\/integrations\/skills\/([^/]+)$/);
  if (mSkill && method === 'PATCH') {
    const id = decodeURIComponent(mSkill[1]);
    const existing = skills.get(id);
    if (!existing) return mockJson(404, { error: { code: 'skill_not_found', message: 'not found' } });
    const body = JSON.parse(init.body);
    const updated = { ...existing, ...body, updatedAt: Date.now() };
    skills.set(id, updated);
    return mockJson(200, updated);
  }
  if (mSkill && method === 'DELETE') {
    skills.delete(decodeURIComponent(mSkill[1]));
    return { status: 204, ok: true, headers: { get: () => null }, text: async () => '', json: async () => null };
  }

  // --- rotate-key ---
  if (u === '/api/settings/security/rotate-key' && method === 'POST') {
    rotateCalls += 1;
    if (rotateMode === '503') {
      return mockJson(503, { error: { code: 'service_unavailable', message: 'rotating' } });
    }
    if (rotateMode === 'fail') {
      return mockJson(500, { error: { code: 'rotate_failed', message: '加密器初始化失败' } });
    }
    rotatedRowsTotal += 5;
    lastRotatedAt = Date.now();
    return mockJson(200, { rotatedRows: 5, rotatedAt: lastRotatedAt });
  }

  return mockJson(404, { error: { code: 'not_found', message: u } });
};

function mockJson(status, body) {
  const text = JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (h) => (String(h).toLowerCase() === 'content-type' ? 'application/json' : null) },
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
  IntegrationsTab,
  SecurityTab,
  listMcpServers,
  createMcpServer,
  updateMcpServer,
  deleteMcpServer,
  listSkills,
  rotateMasterKey,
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

ok(typeof IntegrationsTab === 'function', 'sanity IntegrationsTab exported');
ok(typeof SecurityTab === 'function', 'sanity SecurityTab exported');
ok(typeof listMcpServers === 'function', 'sanity listMcpServers exported');
ok(typeof createMcpServer === 'function', 'sanity createMcpServer exported');
ok(typeof updateMcpServer === 'function', 'sanity updateMcpServer exported');
ok(typeof deleteMcpServer === 'function', 'sanity deleteMcpServer exported');
ok(typeof listSkills === 'function', 'sanity listSkills exported');
ok(typeof rotateMasterKey === 'function', 'sanity rotateMasterKey exported');

function setFieldValue(el, value) {
  const proto =
    el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : el.tagName === 'SELECT'
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function clickEl(el) {
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
}

async function tick(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

// --- T40.1: MCP create + edit raw JSON 后落 DB ---
async function runT401() {
  mcps.clear();
  skills.clear();
  nextMcpId = 1;
  nextSkillId = 1;
  fetchCalls.length = 0;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(IntegrationsTab));
  });
  await tick(40);

  // empty
  ok(!!root.querySelector('[data-testid="mcp-empty"]'), 'T40.1 mcp-empty shown initially');
  const createBtn = root.querySelector('[data-testid="mcp-create-btn"]');
  ok(!!createBtn, 'T40.1 mcp-create-btn rendered');
  await act(async () => {
    clickEl(createBtn);
  });
  await tick(10);

  const modal = root.querySelector('[data-testid="mcp-form-modal"]');
  ok(!!modal, 'T40.1 mcp-form-modal opens after create-btn click');
  eq(modal?.getAttribute('data-mode'), 'create', 'T40.1 mcp-form-modal data-mode=create');

  // Fill name + transport=http + config
  await act(async () => {
    setFieldValue(root.querySelector('[data-testid="mcp-form-name"]'), 'github-mcp');
  });
  await act(async () => {
    setFieldValue(root.querySelector('[data-testid="mcp-form-transport"]'), 'http');
  });
  await act(async () => {
    setFieldValue(
      root.querySelector('[data-testid="mcp-form-config"]'),
      '{\n  "url": "https://api.github.com/mcp",\n  "headers": {"X-Foo": "bar"}\n}',
    );
  });

  await act(async () => {
    clickEl(root.querySelector('[data-testid="mcp-form-submit"]'));
  });
  await tick(60);

  const post = fetchCalls.find(
    (c) => c.url === '/api/settings/integrations/mcp' && c.method === 'POST',
  );
  ok(!!post, 'T40.1 POST /api/settings/integrations/mcp fired');
  let body = {};
  try {
    body = JSON.parse(post?.init?.body ?? '{}');
  } catch {
    /* ignore */
  }
  eq(body.name, 'github-mcp', 'T40.1 POST body.name=github-mcp');
  eq(body.transport, 'http', 'T40.1 POST body.transport=http');
  eq(body.enabled, true, 'T40.1 POST body.enabled=true (default)');
  ok(
    body.config && body.config.url === 'https://api.github.com/mcp',
    'T40.1 POST body.config.url parsed from raw JSON',
  );
  ok(
    body.config?.headers && body.config.headers['X-Foo'] === 'bar',
    'T40.1 POST body.config.headers.X-Foo=bar',
  );

  ok(!root.querySelector('[data-testid="mcp-form-modal"]'), 'T40.1 modal closed after create');

  const row = root.querySelector('[data-testid="mcp-row-m1"]');
  ok(!!row, 'T40.1 mcp-row-m1 rendered after create');
  const nameCell = root.querySelector('[data-testid="mcp-name-m1"]');
  eq(nameCell?.textContent, 'github-mcp', 'T40.1 mcp name cell shows github-mcp');
  const transportPill = root.querySelector('[data-testid="mcp-transport-m1"]');
  eq(transportPill?.textContent, 'http', 'T40.1 mcp transport pill shows http');

  // --- Edit and change config raw JSON ---
  const editBtn = root.querySelector('[data-testid="mcp-edit-m1"]');
  ok(!!editBtn, 'T40.1 mcp-edit-m1 rendered');
  await act(async () => {
    clickEl(editBtn);
  });
  await tick(10);

  const editModal = root.querySelector('[data-testid="mcp-form-modal"]');
  ok(!!editModal, 'T40.1 edit modal opens');
  eq(editModal?.getAttribute('data-mode'), 'edit', 'T40.1 edit modal data-mode=edit');

  // textarea should pre-populated with existing config JSON
  const cfgTa = root.querySelector('[data-testid="mcp-form-config"]');
  ok(cfgTa?.value.includes('"url"'), 'T40.1 edit config textarea pre-fills with current JSON');

  await act(async () => {
    setFieldValue(cfgTa, '{"url":"https://example.com/v2","timeoutMs":5000}');
  });

  await act(async () => {
    clickEl(root.querySelector('[data-testid="mcp-form-submit"]'));
  });
  await tick(60);

  const patch = fetchCalls.find(
    (c) => c.url === '/api/settings/integrations/mcp/m1' && c.method === 'PATCH',
  );
  ok(!!patch, 'T40.1 PATCH /api/settings/integrations/mcp/m1 fired');
  let pbody = {};
  try {
    pbody = JSON.parse(patch?.init?.body ?? '{}');
  } catch {
    /* ignore */
  }
  ok(pbody.config?.url === 'https://example.com/v2', 'T40.1 PATCH body.config.url updated');
  eq(pbody.config?.timeoutMs, 5000, 'T40.1 PATCH body.config.timeoutMs=5000');

  // DB-side: cache snapshot reflects update
  const stored = mcps.get('m1');
  ok(stored?.config?.url === 'https://example.com/v2', 'T40.1 server state reflects updated config.url');

  // --- Negative: invalid JSON shows config-error and does NOT post ---
  await act(async () => {
    clickEl(root.querySelector('[data-testid="mcp-edit-m1"]'));
  });
  await tick(10);
  const cfgTa2 = root.querySelector('[data-testid="mcp-form-config"]');
  await act(async () => {
    setFieldValue(cfgTa2, '{not valid json');
  });
  const patchCountBefore = fetchCalls.filter(
    (c) => c.url === '/api/settings/integrations/mcp/m1' && c.method === 'PATCH',
  ).length;
  await act(async () => {
    clickEl(root.querySelector('[data-testid="mcp-form-submit"]'));
  });
  await tick(20);
  const cfgErr = root.querySelector('[data-testid="mcp-form-config-error"]');
  ok(!!cfgErr, 'T40.1 invalid JSON shows mcp-form-config-error');
  const patchCountAfter = fetchCalls.filter(
    (c) => c.url === '/api/settings/integrations/mcp/m1' && c.method === 'PATCH',
  ).length;
  eq(patchCountAfter, patchCountBefore, 'T40.1 no PATCH fired when JSON invalid');
  // also: array rejected
  await act(async () => {
    setFieldValue(cfgTa2, '[1,2,3]');
  });
  await act(async () => {
    clickEl(root.querySelector('[data-testid="mcp-form-submit"]'));
  });
  await tick(20);
  ok(
    !!root.querySelector('[data-testid="mcp-form-config-error"]'),
    'T40.1 array config rejected with config-error',
  );

  // close modal
  await act(async () => {
    clickEl(root.querySelector('[data-testid="mcp-form-cancel"]'));
  });
  await tick(10);

  rr.unmount();
  root.remove();
}

// --- T40.2: enable toggle 后 GET 列表反映 ---
async function runT402() {
  mcps.clear();
  skills.clear();
  nextMcpId = 1;
  fetchCalls.length = 0;

  const now = Date.now();
  mcps.set('m1', {
    id: 'm1',
    profileId: null,
    name: 'github-mcp',
    transport: 'http',
    config: { url: 'https://api.github.com/mcp' },
    hasSecrets: false,
    enabled: true,
    createdAt: now - 1000,
    updatedAt: now - 1000,
  });
  nextMcpId = 2;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(IntegrationsTab));
  });
  await tick(40);

  const toggle = root.querySelector('[data-testid="mcp-enable-m1"]');
  ok(!!toggle, 'T40.2 mcp-enable-m1 rendered');
  eq(toggle?.getAttribute('data-enabled'), 'true', 'T40.2 toggle initially data-enabled=true');
  eq(toggle?.textContent, '已启用', 'T40.2 toggle text "已启用"');

  // click → flips to false
  await act(async () => {
    clickEl(toggle);
  });
  await tick(60);

  const patches = fetchCalls.filter(
    (c) => c.url === '/api/settings/integrations/mcp/m1' && c.method === 'PATCH',
  );
  ok(patches.length === 1, `T40.2 single PATCH fired (got ${patches.length})`);
  let pbody = {};
  try {
    pbody = JSON.parse(patches[0]?.init?.body ?? '{}');
  } catch {
    /* ignore */
  }
  eq(pbody.enabled, false, 'T40.2 PATCH body.enabled=false');

  // Refresh GET should have been called after PATCH
  const gets = fetchCalls.filter(
    (c) => c.url === '/api/settings/integrations/mcp' && c.method === 'GET',
  );
  ok(gets.length >= 2, `T40.2 list GET re-fetched after toggle (${gets.length} calls, ≥2)`);

  // Server state should reflect new enabled
  ok(mcps.get('m1')?.enabled === false, 'T40.2 server side: m1.enabled=false after toggle');

  const toggleAfter = root.querySelector('[data-testid="mcp-enable-m1"]');
  eq(toggleAfter?.getAttribute('data-enabled'), 'false', 'T40.2 toggle now data-enabled=false');
  eq(toggleAfter?.textContent, '已禁用', 'T40.2 toggle text "已禁用"');

  // Click again → back to true
  await act(async () => {
    clickEl(toggleAfter);
  });
  await tick(60);
  ok(mcps.get('m1')?.enabled === true, 'T40.2 server side: m1.enabled=true after second toggle');
  const t3 = root.querySelector('[data-testid="mcp-enable-m1"]');
  eq(t3?.getAttribute('data-enabled'), 'true', 'T40.2 toggle back to data-enabled=true');

  rr.unmount();
  root.remove();
}

// --- T40.3: rotate-key → 警告对话框 → 确认后真调 → 成功提示 ---
async function runT403() {
  rotateCalls = 0;
  rotateMode = 'ok';
  fetchCalls.length = 0;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(SecurityTab));
  });
  await tick(20);

  const panel = root.querySelector('[data-testid="rotate-key-panel"]');
  ok(!!panel, 'T40.3 rotate-key-panel rendered');
  eq(panel?.getAttribute('data-phase'), 'idle', 'T40.3 panel data-phase=idle initially');

  const btn = root.querySelector('[data-testid="rotate-key-btn"]');
  ok(!!btn, 'T40.3 rotate-key-btn rendered');
  ok(!btn.disabled, 'T40.3 rotate-key-btn enabled in idle state');

  // click → opens confirming modal, NO API call yet
  await act(async () => {
    clickEl(btn);
  });
  await tick(10);
  const modal = root.querySelector('[data-testid="rotate-key-modal"]');
  ok(!!modal, 'T40.3 rotate-key-modal opens after click');
  eq(modal?.getAttribute('data-phase'), 'confirming', 'T40.3 modal data-phase=confirming');
  eq(rotateCalls, 0, 'T40.3 NO API call fired by just opening modal');

  // cancel button works
  await act(async () => {
    clickEl(root.querySelector('[data-testid="rotate-key-modal-cancel"]'));
  });
  await tick(10);
  ok(!root.querySelector('[data-testid="rotate-key-modal"]'), 'T40.3 modal closes on cancel');
  eq(rotateCalls, 0, 'T40.3 still no API call after cancel');
  const panelAfterCancel = root.querySelector('[data-testid="rotate-key-panel"]');
  eq(panelAfterCancel?.getAttribute('data-phase'), 'idle', 'T40.3 panel back to idle after cancel');

  // re-open and confirm
  await act(async () => {
    clickEl(root.querySelector('[data-testid="rotate-key-btn"]'));
  });
  await tick(10);
  ok(!!root.querySelector('[data-testid="rotate-key-modal"]'), 'T40.3 modal reopens');

  const confirmBtn = root.querySelector('[data-testid="rotate-key-modal-confirm"]');
  ok(!!confirmBtn, 'T40.3 rotate-key-modal-confirm rendered');
  await act(async () => {
    clickEl(confirmBtn);
  });
  await tick(80);

  // API should have fired
  const post = fetchCalls.find(
    (c) => c.url === '/api/settings/security/rotate-key' && c.method === 'POST',
  );
  ok(!!post, 'T40.3 POST /api/settings/security/rotate-key fired after confirm');
  let body = {};
  try {
    body = JSON.parse(post?.init?.body ?? '{}');
  } catch {
    /* ignore */
  }
  eq(body.confirm, true, 'T40.3 POST body.confirm=true');
  eq(rotateCalls, 1, 'T40.3 server saw exactly 1 rotate call');

  // success state
  const success = root.querySelector('[data-testid="rotate-key-success"]');
  ok(!!success, 'T40.3 rotate-key-success shown');
  ok(/5/.test(success?.textContent ?? ''), 'T40.3 success text mentions rotated rows count "5"');
  const panelAfter = root.querySelector('[data-testid="rotate-key-panel"]');
  eq(panelAfter?.getAttribute('data-phase'), 'success', 'T40.3 panel data-phase=success');
  ok(!root.querySelector('[data-testid="rotate-key-modal"]'), 'T40.3 modal closed in success state');

  rr.unmount();
  root.remove();
}

// --- T40.3b: 503 path shows graceful message ---
async function runT403b() {
  rotateCalls = 0;
  rotateMode = '503';
  fetchCalls.length = 0;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(SecurityTab));
  });
  await tick(20);

  await act(async () => {
    clickEl(root.querySelector('[data-testid="rotate-key-btn"]'));
  });
  await tick(10);
  await act(async () => {
    clickEl(root.querySelector('[data-testid="rotate-key-modal-confirm"]'));
  });
  await tick(60);

  eq(rotateCalls, 1, 'T40.3b server saw 1 rotate call (503 path)');
  const errBox = root.querySelector('[data-testid="rotate-key-error"]');
  ok(!!errBox, 'T40.3b rotate-key-error shown after 503');
  ok(
    /503/.test(errBox?.textContent ?? '') || /重启/.test(errBox?.textContent ?? ''),
    'T40.3b 503 message mentions 503 or "重启"',
  );
  const panel = root.querySelector('[data-testid="rotate-key-panel"]');
  eq(panel?.getAttribute('data-phase'), 'failed', 'T40.3b panel data-phase=failed after 503');

  rr.unmount();
  root.remove();
}

await runT401();
await runT402();
await runT403();
await runT403b();

console.log(`\nResult: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log('Failures:');
  for (const f of failures) console.log('  -', f);
  process.exit(1);
}
