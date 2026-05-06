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
  // ignore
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

// jsdom does not implement window.confirm — auto-accept all confirms
window.confirm = () => true;

// --- Fake server state ---
const profiles = new Map(); // id -> profile dto
let nextId = 1;

function maskApiKey(raw) {
  if (!raw || raw.length < 4) return 'sk-***';
  return `sk-***${raw.slice(-4)}`;
}

function listFn() {
  // sort by createdAt desc for stable order
  return { items: [...profiles.values()].sort((a, b) => b.createdAt - a.createdAt) };
}

const fetchCalls = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  fetchCalls.push({ url: u, method, init });

  if (u === '/api/settings/profiles' && method === 'GET') {
    return mockJson(200, listFn());
  }
  if (u === '/api/settings/profiles' && method === 'POST') {
    const body = JSON.parse(init.body);
    const id = `p${nextId++}`;
    const now = Date.now();
    const dto = {
      id,
      name: body.name,
      runtime: body.runtime,
      baseUrl: body.baseUrl ?? null,
      apiKey: body.apiKey ? maskApiKey(body.apiKey) : null,
      model: body.model ?? null,
      reasoningEffort: body.reasoningEffort ?? null,
      permissionMode: body.permissionMode ?? 'standard',
      extra: body.extra ?? null,
      isActive: false,
      createdAt: now,
      updatedAt: now,
    };
    // 409 conflict if duplicate name
    for (const p of profiles.values()) {
      if (p.name === body.name) {
        return mockJson(409, { error: { code: 'profile_name_conflict', message: 'profile name in use' } });
      }
    }
    profiles.set(id, dto);
    return mockJson(201, dto);
  }
  const mPatch = u.match(/^\/api\/settings\/profiles\/([^/]+)$/);
  if (mPatch && method === 'PATCH') {
    const id = decodeURIComponent(mPatch[1]);
    const existing = profiles.get(id);
    if (!existing) return mockJson(404, { error: { code: 'profile_not_found', message: 'not found' } });
    const body = JSON.parse(init.body);
    const updated = { ...existing, ...body };
    if ('apiKey' in body) {
      updated.apiKey = body.apiKey ? maskApiKey(body.apiKey) : null;
    }
    updated.updatedAt = Date.now();
    profiles.set(id, updated);
    return mockJson(200, updated);
  }
  if (mPatch && method === 'DELETE') {
    const id = decodeURIComponent(mPatch[1]);
    profiles.delete(id);
    return { status: 204, ok: true, headers: { get: () => null }, text: async () => '', json: async () => null };
  }
  const mAct = u.match(/^\/api\/settings\/profiles\/([^/]+)\/activate$/);
  if (mAct && method === 'POST') {
    const id = decodeURIComponent(mAct[1]);
    const target = profiles.get(id);
    if (!target) return mockJson(404, { error: { code: 'profile_not_found', message: 'not found' } });
    // demote all peers in same runtime, promote target
    for (const p of profiles.values()) {
      if (p.runtime === target.runtime) {
        p.isActive = p.id === id;
        p.updatedAt = Date.now();
      }
    }
    return mockJson(200, profiles.get(id));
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
const { ProfilesTab, ProfileForm, listProfiles, createProfile, updateProfile, deleteProfile, activateProfile } = lib;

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

// --- Sanity ---
ok(typeof ProfilesTab === 'function', 'sanity ProfilesTab exported');
ok(typeof ProfileForm === 'function', 'sanity ProfileForm exported');
ok(typeof listProfiles === 'function', 'sanity listProfiles exported');
ok(typeof createProfile === 'function', 'sanity createProfile exported');
ok(typeof updateProfile === 'function', 'sanity updateProfile exported');
ok(typeof deleteProfile === 'function', 'sanity deleteProfile exported');
ok(typeof activateProfile === 'function', 'sanity activateProfile exported');

// helper: set value on input/textarea/select and fire change event
function setFieldValue(el, value) {
  const proto = el.tagName === 'TEXTAREA'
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

async function tick(ms = 20) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

// --- T39.1: create claude profile with full fields → list shows + apiKey mask ---
async function runT391() {
  profiles.clear();
  nextId = 1;
  fetchCalls.length = 0;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(ProfilesTab));
  });
  await tick(30);

  // Empty state
  ok(!!root.querySelector('[data-testid="profiles-empty"]'), 'T39.1 empty state shown initially');
  // Click create button
  const createBtn = root.querySelector('[data-testid="profiles-create-btn"]');
  ok(!!createBtn, 'T39.1 profiles-create-btn rendered');
  await act(async () => {
    clickEl(createBtn);
  });
  await tick(10);

  const modal = root.querySelector('[data-testid="profiles-form-modal"]');
  ok(!!modal, 'T39.1 modal opens after create-btn click');
  eq(modal?.getAttribute('data-mode'), 'create', 'T39.1 modal data-mode=create');

  const form = root.querySelector('[data-testid="profile-form"]');
  ok(!!form, 'T39.1 profile-form rendered inside modal');
  eq(form?.getAttribute('data-mode'), 'create', 'T39.1 profile-form data-mode=create');

  // Fill all fields
  const runtimeSel = root.querySelector('[data-testid="profile-form-runtime"]');
  ok(runtimeSel?.value === 'claude', 'T39.1 runtime defaults to claude');
  ok(!runtimeSel?.disabled, 'T39.1 runtime select enabled in create mode');

  const nameInput = root.querySelector('[data-testid="profile-form-name"]');
  await act(async () => {
    setFieldValue(nameInput, 'claude-prod');
  });
  const baseUrlInput = root.querySelector('[data-testid="profile-form-baseurl"]');
  await act(async () => {
    setFieldValue(baseUrlInput, 'https://newapi.example.com');
  });
  const apiKeyInput = root.querySelector('[data-testid="profile-form-apikey"]');
  ok(apiKeyInput?.type === 'password', 'T39.1 apiKey input is type=password by default');
  await act(async () => {
    setFieldValue(apiKeyInput, 'sk-livekey-123456');
  });
  // Toggle visibility
  const toggleBtn = root.querySelector('[data-testid="profile-form-apikey-toggle"]');
  await act(async () => {
    clickEl(toggleBtn);
  });
  ok(apiKeyInput.type === 'text', 'T39.1 apiKey toggle switches type to text');
  await act(async () => {
    clickEl(toggleBtn);
  });
  ok(apiKeyInput.type === 'password', 'T39.1 apiKey toggle switches back to password');

  const modelInput = root.querySelector('[data-testid="profile-form-model"]');
  await act(async () => {
    setFieldValue(modelInput, 'claude-sonnet-4-6');
  });
  const reasoningSel = root.querySelector('[data-testid="profile-form-reasoning"]');
  await act(async () => {
    setFieldValue(reasoningSel, 'high');
  });
  const permSel = root.querySelector('[data-testid="profile-form-permission"]');
  await act(async () => {
    setFieldValue(permSel, 'yolo');
  });
  const extraTa = root.querySelector('[data-testid="profile-form-extra"]');
  await act(async () => {
    setFieldValue(extraTa, '{"max_thinking_tokens": 8000}');
  });

  // Submit
  const submitBtn = root.querySelector('[data-testid="profile-form-submit"]');
  await act(async () => {
    clickEl(submitBtn);
  });
  await tick(60);

  // POST should have fired with full body
  const post = fetchCalls.find((c) => c.url === '/api/settings/profiles' && c.method === 'POST');
  ok(!!post, 'T39.1 POST /api/settings/profiles fired');
  let body = {};
  try {
    body = JSON.parse(post?.init?.body ?? '{}');
  } catch {
    /* ignore */
  }
  eq(body.name, 'claude-prod', 'T39.1 POST body.name=claude-prod');
  eq(body.runtime, 'claude', 'T39.1 POST body.runtime=claude');
  eq(body.baseUrl, 'https://newapi.example.com', 'T39.1 POST body.baseUrl');
  eq(body.apiKey, 'sk-livekey-123456', 'T39.1 POST body.apiKey raw');
  eq(body.model, 'claude-sonnet-4-6', 'T39.1 POST body.model');
  eq(body.reasoningEffort, 'high', 'T39.1 POST body.reasoningEffort');
  eq(body.permissionMode, 'yolo', 'T39.1 POST body.permissionMode');
  ok(
    body.extra && typeof body.extra === 'object' && body.extra.max_thinking_tokens === 8000,
    'T39.1 POST body.extra parsed as object with max_thinking_tokens=8000',
  );

  // Modal should have closed
  ok(!root.querySelector('[data-testid="profiles-form-modal"]'), 'T39.1 modal closes after successful submit');

  // Re-fetched GET
  const gets = fetchCalls.filter((c) => c.url === '/api/settings/profiles' && c.method === 'GET');
  ok(gets.length >= 2, `T39.1 list re-fetched after create (${gets.length} GETs, expected ≥2)`);

  // Row visible with masked apiKey
  const row = root.querySelector('[data-testid="profile-row-p1"]');
  ok(!!row, 'T39.1 row profile-row-p1 rendered');
  const nameCell = root.querySelector('[data-testid="profile-name-p1"]');
  eq(nameCell?.textContent, 'claude-prod', 'T39.1 name cell shows claude-prod');
  const runtimeCell = root.querySelector('[data-testid="profile-runtime-p1"]');
  eq(runtimeCell?.textContent, 'claude', 'T39.1 runtime cell shows claude');
  const modelCell = root.querySelector('[data-testid="profile-model-p1"]');
  eq(modelCell?.textContent, 'claude-sonnet-4-6', 'T39.1 model cell shows claude-sonnet-4-6');
  const apiCell = root.querySelector('[data-testid="profile-apikey-p1"]');
  eq(apiCell?.textContent, 'sk-***3456', 'T39.1 apiKey cell shows mask sk-***3456');
  const activeBadge = root.querySelector('[data-testid="profile-active-p1"]');
  eq(activeBadge?.getAttribute('data-active'), 'false', 'T39.1 new profile starts inactive');
  eq(activeBadge?.textContent, '未激活', 'T39.1 active badge text "未激活"');

  rr.unmount();
  root.remove();
}

// --- T39.2: activate toggle → only one active per runtime ---
async function runT392() {
  profiles.clear();
  nextId = 1;
  fetchCalls.length = 0;
  // Pre-seed one inactive profile
  const now = Date.now();
  profiles.set('p1', {
    id: 'p1',
    name: 'claude-a',
    runtime: 'claude',
    baseUrl: null,
    apiKey: 'sk-***aaaa',
    model: 'claude-sonnet-4-6',
    reasoningEffort: null,
    permissionMode: 'standard',
    extra: null,
    isActive: false,
    createdAt: now - 1000,
    updatedAt: now - 1000,
  });
  nextId = 2;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(ProfilesTab));
  });
  await tick(30);

  const activateBtn = root.querySelector('[data-testid="profile-activate-p1"]');
  ok(!!activateBtn, 'T39.2 profile-activate-p1 rendered');
  ok(!activateBtn.disabled, 'T39.2 activate button enabled when profile inactive');
  eq(activateBtn.textContent, '激活', 'T39.2 button label "激活" before click');

  await act(async () => {
    clickEl(activateBtn);
  });
  await tick(40);

  const actCall = fetchCalls.find(
    (c) => c.url === '/api/settings/profiles/p1/activate' && c.method === 'POST',
  );
  ok(!!actCall, 'T39.2 POST /api/settings/profiles/p1/activate fired');

  const badge = root.querySelector('[data-testid="profile-active-p1"]');
  eq(badge?.getAttribute('data-active'), 'true', 'T39.2 badge data-active=true after activate');
  eq(badge?.textContent, '已激活', 'T39.2 badge text "已激活" after activate');

  const btnAfter = root.querySelector('[data-testid="profile-activate-p1"]');
  ok(btnAfter.disabled, 'T39.2 activate button disabled when already active');
  eq(btnAfter.textContent, '已激活', 'T39.2 button label switches to "已激活"');

  rr.unmount();
  root.remove();
}

// --- T39.3: same runtime second profile no conflict, second activate flips first ---
async function runT393() {
  profiles.clear();
  nextId = 1;
  fetchCalls.length = 0;

  const now = Date.now();
  profiles.set('p1', {
    id: 'p1',
    name: 'claude-a',
    runtime: 'claude',
    baseUrl: null,
    apiKey: 'sk-***aaaa',
    model: null,
    reasoningEffort: null,
    permissionMode: 'standard',
    extra: null,
    isActive: true, // p1 is active
    createdAt: now - 2000,
    updatedAt: now - 2000,
  });
  nextId = 2;

  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(ProfilesTab));
  });
  await tick(30);

  // First, create a second claude profile (must NOT 409 since name differs and same runtime is allowed)
  const createBtn = root.querySelector('[data-testid="profiles-create-btn"]');
  await act(async () => {
    clickEl(createBtn);
  });
  await tick(10);

  const nameInput = root.querySelector('[data-testid="profile-form-name"]');
  await act(async () => {
    setFieldValue(nameInput, 'claude-b');
  });
  const apiKeyInput = root.querySelector('[data-testid="profile-form-apikey"]');
  await act(async () => {
    setFieldValue(apiKeyInput, 'sk-bbbb-9999');
  });
  const submitBtn = root.querySelector('[data-testid="profile-form-submit"]');
  await act(async () => {
    clickEl(submitBtn);
  });
  await tick(60);

  // No error shown
  ok(!root.querySelector('[data-testid="profile-form-error"]'), 'T39.3 no error on second same-runtime profile create');
  ok(!root.querySelector('[data-testid="profiles-form-modal"]'), 'T39.3 modal closed after create');

  // Both rows present, p1 active, p2 inactive
  const row1 = root.querySelector('[data-testid="profile-row-p1"]');
  const row2 = root.querySelector('[data-testid="profile-row-p2"]');
  ok(!!row1 && !!row2, 'T39.3 two rows rendered after second create');
  const a1 = root.querySelector('[data-testid="profile-active-p1"]');
  const a2 = root.querySelector('[data-testid="profile-active-p2"]');
  eq(a1?.getAttribute('data-active'), 'true', 'T39.3 p1 active=true (initial)');
  eq(a2?.getAttribute('data-active'), 'false', 'T39.3 p2 active=false (initial)');

  // Activate p2 → p1 should become inactive on refresh
  const actBtn2 = root.querySelector('[data-testid="profile-activate-p2"]');
  ok(!actBtn2.disabled, 'T39.3 p2 activate button enabled before click');
  await act(async () => {
    clickEl(actBtn2);
  });
  await tick(40);

  const actCall = fetchCalls.find(
    (c) => c.url === '/api/settings/profiles/p2/activate' && c.method === 'POST',
  );
  ok(!!actCall, 'T39.3 POST /api/settings/profiles/p2/activate fired');

  const a1After = root.querySelector('[data-testid="profile-active-p1"]');
  const a2After = root.querySelector('[data-testid="profile-active-p2"]');
  eq(a2After?.getAttribute('data-active'), 'true', 'T39.3 p2 active=true after activate');
  eq(a1After?.getAttribute('data-active'), 'false', 'T39.3 p1 demoted to active=false');
  const btn1 = root.querySelector('[data-testid="profile-activate-p1"]');
  ok(!btn1.disabled, 'T39.3 p1 activate button re-enabled after demotion');
  const btn2 = root.querySelector('[data-testid="profile-activate-p2"]');
  ok(btn2.disabled, 'T39.3 p2 activate button disabled (now active)');

  rr.unmount();
  root.remove();
}

await runT391();
await runT392();
await runT393();

console.log(`\nResult: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log('Failures:');
  for (const f of failures) console.log('  -', f);
  process.exit(1);
}
