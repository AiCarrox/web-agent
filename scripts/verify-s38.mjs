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
  // node 22 navigator getter
}
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLInputElement = window.HTMLInputElement;
globalThis.HTMLTextAreaElement = window.HTMLTextAreaElement;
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

// Mock navigator.clipboard.writeText (T38.2)
const clipboardCalls = [];
const fakeClipboard = {
  writeText: async (t) => {
    clipboardCalls.push(t);
  },
};
try {
  Object.defineProperty(window.navigator, 'clipboard', { value: fakeClipboard, configurable: true });
} catch {
  /* ignore */
}
try {
  Object.defineProperty(globalThis.navigator, 'clipboard', { value: fakeClipboard, configurable: true });
} catch {
  /* ignore */
}

// Mock fetch
const fetchCalls = [];
const envBody = {
  components: [
    { component: 'node', status: 'ok', level: 'required', version: 'v22.22.2' },
    { component: 'claude', status: 'missing', level: 'at_least_one', message: 'Claude Code CLI not installed' },
    { component: 'codex', status: 'ok', level: 'at_least_one', version: '1.2.3', path: '/usr/local/bin/codex' },
    { component: 'master_key', status: 'ok', level: 'required', path: '/app/data/secret.key' },
    { component: 'data_writable', status: 'ok', level: 'required', path: '/app/data' },
    { component: 'cwd_writable', status: 'ok', level: 'required', path: '/work' },
  ],
  ts: 1714838400000,
};
let installStreamFactory = null;

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  fetchCalls.push({ url: u, init });
  if (u === '/api/settings/environment' && (!init.method || init.method === 'GET')) {
    return mockJson(200, envBody);
  }
  if (u === '/api/settings/environment/install' && init?.method === 'POST') {
    if (installStreamFactory) return installStreamFactory(init);
    return mockJson(500, { error: { code: 'no_factory', message: 'no install stream' } });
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

function makeSseResponse(events) {
  const encoder = new TextEncoder();
  const chunks = events.map((e) => encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
  let i = 0;
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () => {
          await new Promise((r) => setTimeout(r, 1));
          if (i >= chunks.length) return { done: true, value: undefined };
          return { done: false, value: chunks[i++] };
        },
        releaseLock: () => {},
      }),
    },
    text: async () => '',
  };
}

const require = createRequire(import.meta.url);
const React = require('react');
const ReactDOMClient = require('react-dom/client');
const { act } = require('react-dom/test-utils');

const lib = require('/work/bundle.cjs');
const { EnvironmentTab, InstallStreamModal, getEnvironment, installEnvironmentComponent } = lib;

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
ok(typeof EnvironmentTab === 'function', 'sanity EnvironmentTab exported');
ok(typeof InstallStreamModal === 'function', 'sanity InstallStreamModal exported');
ok(typeof getEnvironment === 'function', 'sanity getEnvironment exported');
ok(typeof installEnvironmentComponent === 'function', 'sanity installEnvironmentComponent exported');

// --- T38.1: 6 rows + 3 level badge colors ---
async function runT381() {
  fetchCalls.length = 0;
  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(EnvironmentTab));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

  const rows = root.querySelectorAll('[data-testid^="env-row-"]');
  eq(rows.length, 6, 'T38.1 6 rows rendered');

  const expected = ['node', 'claude', 'codex', 'master_key', 'data_writable', 'cwd_writable'];
  for (const c of expected) {
    ok(!!root.querySelector(`[data-testid="env-row-${c}"]`), `T38.1 row env-row-${c} present`);
  }

  // Level labels (3 distinct levels show up: required + at_least_one)
  const levelNode = root.querySelector('[data-testid="env-level-node"]');
  ok(levelNode?.textContent === '必装', `T38.1 node level "必装" (got ${levelNode?.textContent})`);
  const levelClaude = root.querySelector('[data-testid="env-level-claude"]');
  ok(levelClaude?.textContent === '二选一', `T38.1 claude level "二选一" (got ${levelClaude?.textContent})`);
  const levelCodex = root.querySelector('[data-testid="env-level-codex"]');
  ok(levelCodex?.textContent === '二选一', 'T38.1 codex level "二选一"');
  const levelMaster = root.querySelector('[data-testid="env-level-master_key"]');
  ok(levelMaster?.textContent === '必装', 'T38.1 master_key level "必装"');

  // Level badge colors (T38.1 acceptance: required vs at_least_one render different colors)
  const reqColor = levelNode?.style?.color ?? '';
  const reqColorOk = /#a02020/i.test(reqColor) || /rgb\(\s*160\s*,\s*32\s*,\s*32\s*\)/i.test(reqColor);
  ok(reqColorOk, `T38.1 required color #a02020 / rgb(160,32,32) (got ${reqColor})`);
  const altColor = levelClaude?.style?.color ?? '';
  const altColorOk = /#a06a00/i.test(altColor) || /rgb\(\s*160\s*,\s*106\s*,\s*0\s*\)/i.test(altColor);
  ok(altColorOk, `T38.1 at_least_one color #a06a00 / rgb(160,106,0) (got ${altColor})`);
  ok(reqColor !== altColor, 'T38.1 required and at_least_one badges differ in color');

  // Status badges
  const stNode = root.querySelector('[data-testid="env-status-node"]');
  ok(stNode?.textContent === '已就绪', 'T38.1 node status 已就绪');
  const stClaude = root.querySelector('[data-testid="env-status-claude"]');
  ok(stClaude?.textContent === '未安装', 'T38.1 claude status 未安装');

  // Refresh ts visible
  const tsEl = root.querySelector('[data-testid="env-refresh-ts"]');
  ok(!!tsEl && tsEl.textContent.includes('上次刷新'), 'T38.1 env-refresh-ts shown');

  // Version / path text
  const verNode = root.querySelector('[data-testid="env-version-node"]');
  ok(verNode?.textContent === 'v22.22.2', `T38.1 node version v22.22.2 (got ${verNode?.textContent})`);
  const verCodex = root.querySelector('[data-testid="env-version-codex"]');
  ok(verCodex?.textContent === '1.2.3', 'T38.1 codex version 1.2.3');

  // GET /api/settings/environment fired
  ok(fetchCalls.some((c) => c.url === '/api/settings/environment'), 'T38.1 GET /api/settings/environment fired');

  rr.unmount();
  root.remove();
}

// --- T38.2: copy command writes correct text via navigator.clipboard.writeText ---
async function runT382() {
  clipboardCalls.length = 0;
  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(EnvironmentTab));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

  // Only claude/codex have copy buttons; required components do NOT
  ok(!root.querySelector('[data-testid="env-copy-node"]'), 'T38.2 no copy button on node (required)');
  ok(!root.querySelector('[data-testid="env-copy-master_key"]'), 'T38.2 no copy button on master_key');

  const claudeCopy = root.querySelector('[data-testid="env-copy-claude"]');
  ok(!!claudeCopy, 'T38.2 env-copy-claude button rendered');
  await act(async () => {
    claudeCopy.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 10));
  });
  eq(clipboardCalls.length, 1, 'T38.2 navigator.clipboard.writeText called once after claude copy');
  eq(
    clipboardCalls[0],
    'bash scripts/install-runtime.sh install claude',
    'T38.2 claude copy text == "bash scripts/install-runtime.sh install claude"',
  );
  ok(claudeCopy.textContent === '已复制', `T38.2 button shows "已复制" (got ${claudeCopy.textContent})`);

  const codexCopy = root.querySelector('[data-testid="env-copy-codex"]');
  await act(async () => {
    codexCopy.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 10));
  });
  eq(clipboardCalls.length, 2, 'T38.2 codex copy adds second clipboard call');
  eq(
    clipboardCalls[1],
    'bash scripts/install-runtime.sh install codex',
    'T38.2 codex copy text == "bash scripts/install-runtime.sh install codex"',
  );

  rr.unmount();
  root.remove();
}

// --- T38.3: install button → opens modal → SSE → done → close ---
async function runT383() {
  fetchCalls.length = 0;
  installStreamFactory = (init) => {
    const body = JSON.parse(init.body);
    return makeSseResponse([
      { stream: 'stdout', line: `installing ${body.component}...` },
      { stream: 'stdout', line: 'completed successfully' },
      { done: true, exitCode: 0 },
    ]);
  };
  const root = document.createElement('div');
  document.body.appendChild(root);
  const rr = ReactDOMClient.createRoot(root);
  await act(async () => {
    rr.render(React.createElement(EnvironmentTab));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

  ok(!root.querySelector('[data-testid="install-modal"]'), 'T38.3 modal closed before click');
  const installBtn = root.querySelector('[data-testid="env-install-claude"]');
  ok(!!installBtn, 'T38.3 env-install-claude button rendered');

  await act(async () => {
    installBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 5));
  });

  const modal = root.querySelector('[data-testid="install-modal"]');
  ok(!!modal, 'T38.3 install-modal opened after click');
  eq(modal?.getAttribute('data-component'), 'claude', 'T38.3 modal data-component=claude');
  const compLabel = root.querySelector('[data-testid="install-modal-component"]');
  ok(compLabel?.textContent === 'claude', 'T38.3 install-modal-component label=claude');

  // Initial state: running, button label 取消
  const closeBtnInitial = root.querySelector('[data-testid="install-modal-close"]');
  eq(closeBtnInitial?.textContent, '取消', 'T38.3 close button label "取消" while running');

  // Wait for SSE stream to drain (3 events × 1ms read delay + flush)
  await act(async () => {
    await new Promise((r) => setTimeout(r, 80));
  });

  const lines = root.querySelectorAll('[data-testid="install-modal-line"]');
  ok(lines.length >= 3, `T38.3 ≥3 install-modal-line rendered (got ${lines.length})`);
  ok(
    Array.from(lines).some((n) => n.textContent.includes('installing claude')),
    'T38.3 stdout line "installing claude..." rendered',
  );
  ok(
    Array.from(lines).some((n) => n.textContent.includes('completed successfully')),
    'T38.3 stdout line "completed successfully" rendered',
  );
  ok(
    Array.from(lines).some((n) => n.getAttribute('data-kind') === 'done'),
    'T38.3 done line emitted with data-kind=done',
  );

  const status = root.querySelector('[data-testid="install-modal-status"]');
  ok(status?.textContent.includes('完成'), `T38.3 status contains "完成" (got ${status?.textContent})`);
  ok(status?.textContent.includes('exit 0'), 'T38.3 status shows "exit 0"');
  eq(modal?.getAttribute('data-status'), 'success', 'T38.3 modal data-status=success');

  const closeBtn = root.querySelector('[data-testid="install-modal-close"]');
  ok(closeBtn?.textContent === '关闭', `T38.3 close button label switches to "关闭" after done (got ${closeBtn?.textContent})`);

  // Verify install endpoint was called with correct body
  const post = fetchCalls.find((c) => c.url === '/api/settings/environment/install' && c.init?.method === 'POST');
  ok(!!post, 'T38.3 POST /api/settings/environment/install fired');
  let body = {};
  try {
    body = JSON.parse(post?.init?.body ?? '{}');
  } catch {
    /* ignore */
  }
  eq(body.component, 'claude', 'T38.3 install request body.component=claude');
  eq(body.confirm, true, 'T38.3 install request body.confirm=true');
  const acceptHeader = post?.init?.headers?.get?.('Accept');
  ok(acceptHeader === 'text/event-stream', `T38.3 Accept header = text/event-stream (got ${acceptHeader})`);

  // onInstallDone(exit=0) inside EnvironmentTab triggers loadAll → second GET /api/settings/environment
  const envGets = fetchCalls.filter((c) => c.url === '/api/settings/environment' && (!c.init?.method || c.init.method === 'GET'));
  ok(envGets.length >= 2, `T38.3 onDone(exit=0) re-fetches env list (got ${envGets.length} GETs, expected ≥2)`);

  // Click close → modal unmounts
  await act(async () => {
    closeBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
  });
  ok(!root.querySelector('[data-testid="install-modal"]'), 'T38.3 modal unmounts after click 关闭');

  rr.unmount();
  root.remove();
}

await runT381();
await runT382();
await runT383();

console.log(`\nResult: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log('Failures:');
  for (const f of failures) console.log('  -', f);
  process.exit(1);
}
