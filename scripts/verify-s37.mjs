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
globalThis.HTMLDivElement = window.HTMLDivElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.MouseEvent = window.MouseEvent;
globalThis.KeyboardEvent = window.KeyboardEvent;
globalThis.DragEvent = window.DragEvent;
globalThis.File = window.File;
globalThis.FileList = window.FileList;
globalThis.Blob = window.Blob;
globalThis.FormData = window.FormData;
globalThis.DataTransfer = window.DataTransfer ?? class {
  constructor() {
    this.items = { length: 0 };
    this.files = [];
  }
};
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const fetchCalls = [];
let nextAttachmentId = 1;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  fetchCalls.push({ url: u, init });
  if (u === '/api/attachments' && init.method === 'POST') {
    const id = `att-${nextAttachmentId++}`;
    let userLabel = 'upload.bin';
    let mime = 'application/octet-stream';
    let sizeBytes = 0;
    const body = init.body;
    if (body && typeof body.get === 'function') {
      const f = body.get('file');
      if (f) {
        userLabel = f.name ?? userLabel;
        mime = f.type ?? mime;
        sizeBytes = typeof f.size === 'number' ? f.size : 0;
      }
    }
    return mockJson(200, { id, userLabel, mime, sizeBytes });
  }
  if (u.startsWith('/api/attachments/') && init.method === 'DELETE') {
    return mockJson(200, { ok: true });
  }
  return mockJson(404, { error: { code: 'not_found', message: u } });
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
  InputComposer,
  AttachmentTray,
  MobileDrawer,
  EventTimeline,
  ToolCard,
  composerStore,
  ATTACHMENT_MAX_BYTES,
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

function makeFile(name, mime, size) {
  // jsdom File honours .size from blobParts; fabricate an array of given byte length
  const buf = new Uint8Array(size);
  return new window.File([buf], name, { type: mime });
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

// --- Sanity ---
ok(typeof InputComposer === 'function', 'sanity InputComposer exported');
ok(typeof AttachmentTray === 'function', 'sanity AttachmentTray exported');
ok(typeof MobileDrawer === 'function', 'sanity MobileDrawer exported');
ok(typeof ToolCard === 'function', 'sanity ToolCard exported');
ok(typeof EventTimeline === 'function', 'sanity EventTimeline exported');
ok(composerStore && typeof composerStore.addAttachments === 'function', 'sanity composerStore exported');
ok(ATTACHMENT_MAX_BYTES === 25 * 1024 * 1024, 'sanity ATTACHMENT_MAX_BYTES === 25MB');

// --- T37.1: 30MB file rejected client-side, error mentions "max 25MB", no fetch fired ---
async function runT371() {
  composerStore.clear();
  fetchCalls.length = 0;
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  const sent = [];
  await act(async () => {
    reactRoot.render(
      React.createElement(InputComposer, {
        sessionId: 's1',
        onLocalEvent: () => {},
        send: (m) => sent.push(m),
      })
    );
  });
  const ta = root.querySelector('[data-testid="composer-textarea"]');
  ok(!!ta, 'T37.1 textarea rendered');

  // Simulate paste of a 30MB png
  const big = makeFile('huge.png', 'image/png', 30 * 1024 * 1024);
  eq(big.size, 30 * 1024 * 1024, 'T37.1 fixture file size 30MB');

  const dt = {
    items: [
      {
        kind: 'file',
        type: 'image/png',
        getAsFile: () => big,
      },
    ],
  };
  await act(async () => {
    const ev = new window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    ta.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 5));
  });
  const errEl = root.querySelector('[data-testid="composer-error"]');
  ok(!!errEl, 'T37.1 composer-error rendered');
  const errText = errEl?.textContent ?? '';
  ok(errText.includes('max 25MB'), `T37.1 error text mentions "max 25MB" (got: ${JSON.stringify(errText)})`);
  ok(!fetchCalls.some((c) => c.url === '/api/attachments'), 'T37.1 no /api/attachments POST fired');
  eq(composerStore.getState().attachments.length, 0, 'T37.1 composerStore unchanged');

  reactRoot.unmount();
  root.remove();
}

// --- T37.2: while uploading, send button disabled even with text typed ---
async function runT372() {
  composerStore.clear();
  fetchCalls.length = 0;

  // Block the upload until we release it
  let release;
  const block = new Promise((r) => {
    release = r;
  });
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === '/api/attachments' && init?.method === 'POST') {
      await block;
    }
    return origFetch(url, init);
  };

  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  const sent = [];
  await act(async () => {
    reactRoot.render(
      React.createElement(InputComposer, {
        sessionId: 's1',
        onLocalEvent: () => {},
        send: (m) => sent.push(m),
      })
    );
  });

  const ta = root.querySelector('[data-testid="composer-textarea"]');
  // Type some text first
  await act(async () => {
    setNativeValue(ta, 'hello');
    ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  let sendBtn = root.querySelector('[data-testid="composer-send"]');
  eq(sendBtn?.disabled, false, 'T37.2 send enabled before upload starts');

  // Trigger upload via paste of small image
  const small = makeFile('s.png', 'image/png', 100);
  const dt = {
    items: [{ kind: 'file', type: 'image/png', getAsFile: () => small }],
  };
  await act(async () => {
    const ev = new window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    ta.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 5));
  });
  // Now upload is in-flight (fetch awaiting `block`)
  sendBtn = root.querySelector('[data-testid="composer-send"]');
  eq(sendBtn?.disabled, true, 'T37.2 send disabled while upload in-flight');
  const composer = root.querySelector('[data-testid="input-composer"]');
  eq(composer?.getAttribute('data-uploading'), 'true', 'T37.2 composer data-uploading=true');
  ok(!!root.querySelector('[data-testid="composer-uploading"]'), 'T37.2 composer-uploading shown');
  eq(sendBtn?.textContent, '上传中…', 'T37.2 send label shows 上传中…');

  // Try to submit while uploading; should NOT send
  await act(async () => {
    sendBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 5));
  });
  eq(sent.length, 0, 'T37.2 send blocked while uploading');

  // Release upload and let it settle
  release();
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  sendBtn = root.querySelector('[data-testid="composer-send"]');
  eq(sendBtn?.disabled, false, 'T37.2 send re-enabled after upload completes');
  eq(composerStore.getState().attachments.length, 1, 'T37.2 attachment recorded after settle');

  reactRoot.unmount();
  root.remove();
  globalThis.fetch = origFetch;
}

// --- T37.3: paste image triggers /api/attachments multipart upload ---
async function runT373() {
  composerStore.clear();
  fetchCalls.length = 0;
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);
  await act(async () => {
    reactRoot.render(
      React.createElement(InputComposer, {
        sessionId: 's1',
        onLocalEvent: () => {},
        send: () => {},
      })
    );
  });
  const ta = root.querySelector('[data-testid="composer-textarea"]');
  const png = makeFile('shot.png', 'image/png', 1024);
  const dt = {
    items: [{ kind: 'file', type: 'image/png', getAsFile: () => png }],
  };
  await act(async () => {
    const ev = new window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    ta.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 30));
  });
  const post = fetchCalls.find((c) => c.url === '/api/attachments' && c.init?.method === 'POST');
  ok(!!post, 'T37.3 POST /api/attachments fired');
  ok(post?.init?.body && typeof post.init.body.get === 'function', 'T37.3 body is FormData');
  const f = post?.init?.body?.get('file');
  ok(!!f && f.name === 'shot.png' && f.type === 'image/png', 'T37.3 FormData.file matches pasted image');
  // Header must NOT force application/json (api.ts guard)
  const headers = post?.init?.headers;
  const ct = headers && (typeof headers.get === 'function' ? headers.get('Content-Type') : headers['Content-Type']);
  ok(!ct || !String(ct).toLowerCase().includes('application/json'), 'T37.3 no JSON Content-Type override');
  // composerStore should now have one attachment
  eq(composerStore.getState().attachments.length, 1, 'T37.3 attachment added to store');
  const at = composerStore.getState().attachments[0];
  ok(at?.name === 'shot.png' && at?.contentType === 'image/png', 'T37.3 attachment metadata captured');

  reactRoot.unmount();
  root.remove();
}

// --- T37.4: ToolCard renders Read with path + lines, Bash with command + exit_code ---
async function runT374() {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);

  const events = [
    {
      seq: 1,
      runId: 'r1',
      eventType: 'tool_result',
      createdAt: Date.now(),
      payload: {
        name: 'Read',
        tool_use_id: 'tu_read_xxxx',
        input: { file_path: '/etc/hosts' },
        content: 'line one\nline two\nline three',
      },
    },
    {
      seq: 2,
      runId: 'r1',
      eventType: 'tool_result',
      createdAt: Date.now(),
      payload: {
        name: 'Bash',
        tool_use_id: 'tu_bash_yyyy',
        input: { command: 'ls -la /tmp' },
        exit_code: 0,
        stdout: 'total 12\ndrwxrwxrwt 1 root root 4096 May  5 hello',
      },
    },
    {
      seq: 3,
      runId: 'r1',
      eventType: 'tool_result',
      createdAt: Date.now(),
      payload: {
        name: 'Bash',
        tool_use_id: 'tu_bash_zzzz',
        input: { command: 'false' },
        exit_code: 1,
        stderr: 'something went wrong',
        is_error: true,
      },
    },
  ];

  await act(async () => {
    reactRoot.render(React.createElement(EventTimeline, { events }));
  });

  const readCard = root.querySelector('[data-testid="tool-card-read"]');
  ok(!!readCard, 'T37.4 Read tool-card rendered');
  const readPath = root.querySelector('[data-testid="tool-read-path"]');
  ok(readPath?.textContent === '/etc/hosts', `T37.4 Read path shown (${readPath?.textContent})`);
  const readLines = root.querySelector('[data-testid="tool-read-lines"]');
  eq(readLines?.textContent, '3', 'T37.4 Read lines computed === 3');
  const readPreview = root.querySelector('[data-testid="tool-read-preview"]');
  ok(readPreview && readPreview.textContent.includes('line one'), 'T37.4 Read preview shown');

  const bashCards = root.querySelectorAll('[data-testid="tool-card-bash"]');
  eq(bashCards.length, 2, 'T37.4 two Bash cards rendered');
  const cmds = root.querySelectorAll('[data-testid="tool-bash-command"]');
  ok(Array.from(cmds).some((n) => n.textContent === 'ls -la /tmp'), 'T37.4 Bash command "ls -la /tmp" rendered');
  ok(Array.from(cmds).some((n) => n.textContent === 'false'), 'T37.4 Bash command "false" rendered');
  const exits = root.querySelectorAll('[data-testid="tool-bash-exit-code"]');
  const exitTexts = Array.from(exits).map((n) => n.textContent);
  ok(exitTexts.includes('0'), 'T37.4 exit_code 0 rendered');
  ok(exitTexts.includes('1'), 'T37.4 exit_code 1 rendered');
  const stdout = root.querySelector('[data-testid="tool-bash-stdout"]');
  ok(stdout && stdout.textContent.includes('total 12'), 'T37.4 stdout rendered');
  const stderr = root.querySelector('[data-testid="tool-bash-stderr"]');
  ok(stderr && stderr.textContent.includes('something went wrong'), 'T37.4 stderr rendered for error case');

  reactRoot.unmount();
  root.remove();
}

// --- T37.5: MobileDrawer mounts off-screen, then animates to translateX(0) ---
async function runT375() {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const reactRoot = ReactDOMClient.createRoot(root);

  let openState = false;
  function Wrapper({ open }) {
    return React.createElement(
      MobileDrawer,
      {
        open,
        onClose: () => {},
        side: 'left',
        width: 280,
      },
      React.createElement('div', { 'data-testid': 'drawer-content' }, 'sessions panel')
    );
  }

  await act(async () => {
    reactRoot.render(React.createElement(Wrapper, { open: openState }));
  });
  // closed → not mounted
  ok(!root.querySelector('[data-testid="mobile-drawer"]'), 'T37.5 drawer not mounted while closed');

  // open → mounts off-screen, then animates in
  openState = true;
  await act(async () => {
    reactRoot.render(React.createElement(Wrapper, { open: openState }));
  });
  let panel = root.querySelector('[data-testid="mobile-drawer"]');
  ok(!!panel, 'T37.5 drawer mounted after open=true');
  eq(panel?.getAttribute('data-side'), 'left', 'T37.5 drawer side=left');
  eq(panel?.getAttribute('data-open'), 'false', 'T37.5 drawer initially off-screen (data-open=false)');
  ok(/translateX\(-100%\)/.test(panel?.style.transform ?? ''), `T37.5 initial transform off-screen (${panel?.style.transform})`);

  // wait for the 16ms requestAnimationFrame-like timeout to flip animateIn
  await act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
  panel = root.querySelector('[data-testid="mobile-drawer"]');
  eq(panel?.getAttribute('data-open'), 'true', 'T37.5 drawer animated in (data-open=true)');
  ok(/translateX\(0\)/.test(panel?.style.transform ?? ''), `T37.5 final transform translateX(0) (${panel?.style.transform})`);
  const scrim = root.querySelector('[data-testid="mobile-drawer-scrim"]');
  ok(!!scrim, 'T37.5 scrim rendered alongside panel');
  // children passed through
  ok(!!root.querySelector('[data-testid="drawer-content"]'), 'T37.5 children rendered inside drawer');

  // close → animate out, eventually unmount after 240ms
  openState = false;
  await act(async () => {
    reactRoot.render(React.createElement(Wrapper, { open: openState }));
  });
  panel = root.querySelector('[data-testid="mobile-drawer"]');
  ok(!!panel, 'T37.5 drawer still mounted while closing');
  eq(panel?.getAttribute('data-open'), 'false', 'T37.5 drawer flips data-open=false on close');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 280));
  });
  ok(!root.querySelector('[data-testid="mobile-drawer"]'), 'T37.5 drawer unmounted after exit animation');

  reactRoot.unmount();
  root.remove();
}

await runT371();
await runT372();
await runT373();
await runT374();
await runT375();

console.log(`\nResult: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log('Failures:');
  for (const f of failures) console.log('  -', f);
  process.exit(1);
}
