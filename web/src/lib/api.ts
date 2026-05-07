const TOKEN_KEY = 'web-agent-token';

export interface ApiError {
  status: number;
  code: string;
  message: string;
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(t: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, t);
  } catch {
    /* ignore */
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

interface RequestOpts extends RequestInit {
  auth?: boolean;
}

async function request<T>(path: string, init: RequestOpts = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.auth !== false) {
    const t = getToken();
    if (t) headers.set('Authorization', `Bearer ${t}`);
  }
  if (init.body && !headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, { ...init, headers });
  if (res.status === 204) return undefined as T;
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    let code = 'http_error';
    let message = `HTTP ${res.status}`;
    if (body && typeof body === 'object' && 'error' in body) {
      const e = (body as { error: unknown }).error;
      if (typeof e === 'object' && e !== null) {
        const ec = (e as { code?: unknown }).code;
        const em = (e as { message?: unknown }).message;
        if (typeof ec === 'string') code = ec;
        if (typeof em === 'string') message = em;
      } else if (typeof e === 'string') {
        code = e;
        message = e;
      }
    }
    const err: ApiError = { status: res.status, code, message };
    throw err;
  }
  return body as T;
}

export interface Healthz {
  ok: boolean;
  version: string;
  ts: number;
}
export function getHealthz(): Promise<Healthz> {
  return request<Healthz>('/healthz', { method: 'GET', auth: false });
}

export interface LoginResponse {
  token: string;
  mustChangePassword: boolean;
  expiresAt: number | null;
}
export function login(password: string): Promise<LoginResponse> {
  return request<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
    auth: false,
  });
}

export interface MeResponse {
  ok: true;
  tokenId: string;
  mustChangePassword: boolean;
}
export function getMe(): Promise<MeResponse> {
  return request<MeResponse>('/api/auth/me', { method: 'GET' });
}

export function changePassword(oldPassword: string, newPassword: string): Promise<void> {
  return request<void>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
}

export async function logout(): Promise<void> {
  try {
    await request<void>('/api/auth/logout', { method: 'POST' });
  } finally {
    clearToken();
  }
}

export interface Session {
  id: string;
  title: string;
  runtime: 'claude' | 'codex';
  cwd: string;
  profileId: string | null;
  model: string | null;
  permissionMode: 'standard' | 'yolo';
  resumeTarget: string | null;
  status: 'idle' | 'running' | 'aborted' | 'error' | 'closed';
  lastSeq: number;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
}

export interface SessionListResponse {
  items: Session[];
  cursor: string | null;
}

export function listSessions(params: { limit?: number; cursor?: string } = {}): Promise<SessionListResponse> {
  const q = new URLSearchParams();
  if (params.limit !== undefined) q.set('limit', String(params.limit));
  if (params.cursor !== undefined) q.set('cursor', params.cursor);
  const qs = q.toString();
  return request<SessionListResponse>(`/api/sessions${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export interface CreateSessionInput {
  runtime: 'claude' | 'codex';
  title?: string;
  cwd?: string;
  profileId?: string | null;
  model?: string | null;
  permissionMode?: 'standard' | 'yolo';
}

export function createSession(input: CreateSessionInput): Promise<Session> {
  return request<Session>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function deleteSession(id: string): Promise<void> {
  return request<void>(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface Profile {
  id: string;
  name: string;
  runtime: 'claude' | 'codex';
  baseUrl: string | null;
  apiKey: string | null;
  model: string | null;
  reasoningEffort: string | null;
  permissionMode: 'standard' | 'yolo';
  extra: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ProfileListResponse {
  items: Profile[];
}

export function listProfiles(): Promise<ProfileListResponse> {
  return request<ProfileListResponse>('/api/settings/profiles', { method: 'GET' });
}

export interface CreateProfileInput {
  name: string;
  runtime: 'claude' | 'codex';
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  permissionMode?: 'standard' | 'yolo';
  extra?: Record<string, unknown> | null;
}

export interface UpdateProfileInput {
  name?: string;
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  permissionMode?: 'standard' | 'yolo';
  extra?: Record<string, unknown> | null;
}

export function createProfile(input: CreateProfileInput): Promise<Profile> {
  return request<Profile>('/api/settings/profiles', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateProfile(id: string, patch: UpdateProfileInput): Promise<Profile> {
  return request<Profile>(`/api/settings/profiles/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteProfile(id: string): Promise<void> {
  return request<void>(`/api/settings/profiles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function activateProfile(id: string): Promise<Profile> {
  return request<Profile>(`/api/settings/profiles/${encodeURIComponent(id)}/activate`, {
    method: 'POST',
  });
}

export function patchSession(
  id: string,
  patch: { title?: string; cwd?: string; profileId?: string | null; model?: string | null; permissionMode?: 'standard' | 'yolo'; resumeTarget?: string | null },
): Promise<Session> {
  return request<Session>(`/api/sessions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export interface CostSummaryResponse {
  sessionId: string;
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  events: number;
}

export function getCostSummary(id: string): Promise<CostSummaryResponse> {
  return request<CostSummaryResponse>(
    `/api/sessions/${encodeURIComponent(id)}/cost-summary`,
    { method: 'GET' },
  );
}

export interface AttachmentDto {
  id: string;
  sessionId: string | null;
  runId: string | null;
  userLabel: string;
  storedName: string;
  absPath: string;
  insertText: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  createdAt: number;
  consumedAt: number | null;
}

export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const ATTACHMENT_MIME_WHITELIST: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'application/json',
]);
export function isAttachmentMimeAllowed(mime: string): boolean {
  if (!mime) return false;
  const m = mime.toLowerCase().trim();
  if (ATTACHMENT_MIME_WHITELIST.has(m)) return true;
  if (m.startsWith('text/x-')) return true;
  return false;
}

export function uploadAttachment(
  file: File,
  opts: { sessionId?: string | null; runId?: string | null } = {},
): Promise<AttachmentDto> {
  const form = new FormData();
  form.set('file', file);
  if (opts.sessionId) form.set('sessionId', opts.sessionId);
  if (opts.runId) form.set('runId', opts.runId);
  return request<AttachmentDto>('/api/attachments', {
    method: 'POST',
    body: form,
  });
}

export function deleteAttachment(id: string): Promise<void> {
  return request<void>(`/api/attachments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export type EnvComponent =
  | 'node'
  | 'claude'
  | 'codex'
  | 'master_key'
  | 'data_writable'
  | 'cwd_writable';
export type EnvStatus = 'ok' | 'missing' | 'outdated' | 'error';
export type EnvLevel = 'required' | 'at_least_one' | 'optional';

export interface EnvComponentStatus {
  component: EnvComponent;
  status: EnvStatus;
  level: EnvLevel;
  version?: string;
  path?: string;
  message?: string;
}

export interface EnvironmentResponse {
  components: EnvComponentStatus[];
  ts: number;
}

export function getEnvironment(): Promise<EnvironmentResponse> {
  return request<EnvironmentResponse>('/api/settings/environment', { method: 'GET' });
}

export type InstallSseLine =
  | { stream: 'stdout' | 'stderr'; line: string }
  | { error: true; exitCode: number | null }
  | { done: true; exitCode: number | null };

export interface InstallStreamCallbacks {
  onLine?: (line: InstallSseLine) => void;
  onError?: (err: ApiError) => void;
  onDone?: (exitCode: number | null) => void;
  signal?: AbortSignal;
}

export async function installEnvironmentComponent(
  component: 'claude' | 'codex',
  cb: InstallStreamCallbacks = {},
): Promise<void> {
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'text/event-stream');
  const t = getToken();
  if (t) headers.set('Authorization', `Bearer ${t}`);

  let res: Response;
  try {
    res = await fetch('/api/settings/environment/install', {
      method: 'POST',
      headers,
      body: JSON.stringify({ component, confirm: true }),
      signal: cb.signal,
    });
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return;
    const err: ApiError = { status: 0, code: 'network_error', message: e instanceof Error ? e.message : String(e) };
    cb.onError?.(err);
    throw err;
  }
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    let code = 'http_error';
    let message = `HTTP ${res.status}`;
    if (text) {
      try {
        const j = JSON.parse(text);
        if (j?.error?.code) code = String(j.error.code);
        if (j?.error?.message) message = String(j.error.message);
      } catch {
        message = text.slice(0, 200);
      }
    }
    const err: ApiError = { status: res.status, code, message };
    cb.onError?.(err);
    throw err;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buf = '';
  let exitCode: number | null = null;
  let sawDone = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const chunk = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const dataLines: string[] = [];
        for (const ln of chunk.split('\n')) {
          if (ln.startsWith('data:')) dataLines.push(ln.slice(5).replace(/^ /, ''));
        }
        if (dataLines.length === 0) continue;
        const payload = dataLines.join('\n');
        try {
          const parsed = JSON.parse(payload) as InstallSseLine;
          cb.onLine?.(parsed);
          if ((parsed as { done?: boolean }).done === true) {
            const ec = (parsed as { exitCode?: number | null }).exitCode;
            exitCode = typeof ec === 'number' ? ec : null;
            sawDone = true;
          }
        } catch {
          /* ignore non-JSON SSE noise */
        }
      }
    }
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return;
    const err: ApiError = { status: 0, code: 'stream_error', message: e instanceof Error ? e.message : String(e) };
    cb.onError?.(err);
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
  if (sawDone) cb.onDone?.(exitCode);
}

// --- Integrations: MCP servers ---
export type McpTransport = 'stdio' | 'sse' | 'http';

export interface McpServer {
  id: string;
  profileId: string | null;
  name: string;
  transport: McpTransport;
  config: Record<string, unknown>;
  hasSecrets: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface McpListResponse {
  items: McpServer[];
}

export interface CreateMcpInput {
  name: string;
  transport: McpTransport;
  config: Record<string, unknown>;
  profileId?: string | null;
  secrets?: Record<string, unknown> | null;
  enabled?: boolean;
}

export interface UpdateMcpInput {
  name?: string;
  transport?: McpTransport;
  config?: Record<string, unknown>;
  profileId?: string | null;
  secrets?: Record<string, unknown> | null;
  enabled?: boolean;
}

export function listMcpServers(): Promise<McpListResponse> {
  return request<McpListResponse>('/api/settings/integrations/mcp', { method: 'GET' });
}

export function createMcpServer(input: CreateMcpInput): Promise<McpServer> {
  return request<McpServer>('/api/settings/integrations/mcp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateMcpServer(id: string, patch: UpdateMcpInput): Promise<McpServer> {
  return request<McpServer>(`/api/settings/integrations/mcp/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteMcpServer(id: string): Promise<void> {
  return request<void>(`/api/settings/integrations/mcp/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// --- Integrations: Skills ---
export interface Skill {
  id: string;
  profileId: string | null;
  name: string;
  description: string | null;
  body: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SkillListResponse {
  items: Skill[];
}

export interface CreateSkillInput {
  name: string;
  body: string;
  description?: string | null;
  profileId?: string | null;
  enabled?: boolean;
}

export interface UpdateSkillInput {
  name?: string;
  body?: string;
  description?: string | null;
  profileId?: string | null;
  enabled?: boolean;
}

export function listSkills(): Promise<SkillListResponse> {
  return request<SkillListResponse>('/api/settings/integrations/skills', { method: 'GET' });
}

export function createSkill(input: CreateSkillInput): Promise<Skill> {
  return request<Skill>('/api/settings/integrations/skills', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateSkill(id: string, patch: UpdateSkillInput): Promise<Skill> {
  return request<Skill>(`/api/settings/integrations/skills/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteSkill(id: string): Promise<void> {
  return request<void>(`/api/settings/integrations/skills/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// --- Security: rotate master key ---
export interface RotateKeyResponse {
  rotatedRows: number;
  rotatedAt: number;
}

export function rotateMasterKey(): Promise<RotateKeyResponse> {
  return request<RotateKeyResponse>('/api/settings/security/rotate-key', {
    method: 'POST',
    body: JSON.stringify({ confirm: true }),
  });
}
