import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { createWriteStream, cpSync, mkdirSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import type { DB } from '../db/database.js';
import type { EventLogService } from '../session/event-log.service.js';
import type { Runtime, PermissionMode } from '../session/session.service.js';
import type { AgentRuntime } from '../runtime/agent-runtime.js';
import { readNativeTitle } from '../runtime/title-reader.js';
import type { SecretBox } from '../crypto/secret.js';
import { materializeProfile } from '../runtime/profile-materializer.js';
import { cwdExists, findActiveRunsAtCwd } from './cwd-guard.js';
import type { RuntimeAttachmentRef } from '@web-agent/shared';

export type SpawnFn = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;

export type RunLifecycleStatus =
  | 'starting'
  | 'running'
  | 'completed'
  | 'failed'
  | 'aborted';

export interface RunStatusEvent {
  sessionId: string;
  runId: string;
  status: RunLifecycleStatus;
  exitCode?: number;
  abortReason?: string;
}

export interface InteractionPendingEvent {
  sessionId: string;
  runId: string;
  interactionId: string;
  kind: string;
  prompt: unknown;
  options?: unknown[];
}

export interface ProcessRegistryHooks {
  onRunStatus?: (e: RunStatusEvent) => void;
  onInteractionPending?: (e: InteractionPendingEvent) => void;
}

export interface ProcessRegistryOptions {
  dataRoot: string;
  spawnImpl?: SpawnFn;
  now?: () => number;
  idGen?: () => string;
  hooks?: ProcessRegistryHooks;
  secretBox?: SecretBox;
}

export interface StartInput {
  sessionId: string;
  message: string;
  attachments?: RuntimeAttachmentRef[];
  permissionModeOverride?: PermissionMode;
}

export interface StartResult {
  runId: string;
  status: 'running' | 'awaiting_interaction';
  interactionId?: string;
}

export interface PendingRunInputSnapshot {
  message: string;
  attachments?: RuntimeAttachmentRef[];
  permissionModeOverride?: PermissionMode;
}

export type CwdConfirmResult =
  | { ok: true; action: 'accepted'; newRunId: string; newStatus: StartResult['status']; newInteractionId?: string }
  | { ok: true; action: 'declined' }
  | { ok: false; code: string };

export interface AbortResult {
  ok: boolean;
  reason?: string;
}

interface SessionRow {
  id: string;
  runtime: string;
  cwd: string;
  profile_id: string | null;
  model: string | null;
  permission_mode: string;
  resume_target: string | null;
}

interface ProfileRow {
  id: string;
  name: string;
  runtime: string;
  model: string | null;
  permission_mode: string;
  config: string;
  secrets: string | null;
}

interface InsertRunArgs {
  id: string;
  sessionId: string;
  runtime: string;
  permissionMode: string;
  cwd: string;
  profileSnapshot: string;
  argv: string;
  envKeys: string;
  status: string;
  rawDir: string;
  homeDir: string;
  startedAt: number;
}

interface ActiveProcess {
  child: ChildProcess;
  sessionId: string;
}

export class ProcessRegistry {
  private readonly dataRoot: string;
  private readonly spawnImpl: SpawnFn;
  private readonly now: () => number;
  private readonly idGen: () => string;
  private readonly hooks: ProcessRegistryHooks;
  private readonly secretBox: SecretBox | null;
  private readonly active = new Map<string, ActiveProcess>();

  constructor(
    private readonly db: DB,
    private readonly eventLog: EventLogService,
    private readonly getRuntime: (rt: Runtime) => AgentRuntime,
    opts: ProcessRegistryOptions,
  ) {
    this.dataRoot = opts.dataRoot;
    this.spawnImpl = opts.spawnImpl ?? (nodeSpawn as SpawnFn);
    this.now = opts.now ?? (() => Date.now());
    this.idGen = opts.idGen ?? (() => randomUUID());
    this.hooks = opts.hooks ?? {};
    this.secretBox = opts.secretBox ?? null;
  }

  hasActiveRun(sessionId: string): boolean {
    for (const v of this.active.values()) {
      if (v.sessionId === sessionId) return true;
    }
    return false;
  }

  async start(input: StartInput): Promise<StartResult> {
    const session = this.db
      .prepare(
        'SELECT id, runtime, cwd, profile_id, model, permission_mode, resume_target FROM sessions WHERE id = ?',
      )
      .get(input.sessionId) as SessionRow | undefined;
    if (!session) throw new Error('session_not_found');

    if (this.hasActiveRun(session.id)) {
      throw new Error('session_busy');
    }

    const profile = this.loadProfile(session);
    const profileConfig = parseJsonObject(profile.config);
    const profileSecrets = profile.secrets ? this.decryptSecrets(profile.secrets) : null;
    const profileSnapshot = JSON.stringify({
      id: profile.id,
      name: profile.name,
      runtime: profile.runtime,
      permissionMode: profile.permission_mode,
      model: profile.model,
      config: profileConfig,
      secrets: profileSecrets,
    });

    const runId = this.idGen();
    const runDir = path.join(this.dataRoot, 'runs', runId);
    const homeDir = path.join(runDir, 'home');
    const rawDir = path.join(runDir, 'raw');
    const startedAt = this.now();
    const effectivePermissionMode: PermissionMode =
      input.permissionModeOverride ?? (session.permission_mode as PermissionMode);

    if (!cwdExists(session.cwd)) {
      this.insertRun({
        id: runId,
        sessionId: session.id,
        runtime: session.runtime,
        permissionMode: effectivePermissionMode,
        cwd: session.cwd,
        profileSnapshot,
        argv: '[]',
        envKeys: '[]',
        status: 'starting',
        rawDir,
        homeDir,
        startedAt,
      });
      this.emitRunStatus({ sessionId: session.id, runId, status: 'starting' });
      const interactionId = this.idGen();
      const prompt = `cwd does not exist: ${session.cwd}. Create it?`;
      const pendingRunInput: PendingRunInputSnapshot = {
        message: input.message,
        ...(input.attachments !== undefined ? { attachments: input.attachments } : {}),
        ...(input.permissionModeOverride !== undefined
          ? { permissionModeOverride: input.permissionModeOverride }
          : {}),
      };
      const options = {
        cwd: session.cwd,
        action: 'create_directory' as const,
        pendingRunInput,
      };
      this.db
        .prepare(
          `INSERT INTO interactions (id, run_id, session_id, kind, prompt, options, status, created_at)
           VALUES (?, ?, ?, 'confirm', ?, ?, 'pending', ?)`,
        )
        .run(
          interactionId,
          runId,
          session.id,
          prompt,
          JSON.stringify(options),
          startedAt,
        );
      if (this.hooks.onInteractionPending) {
        this.hooks.onInteractionPending({
          sessionId: session.id,
          runId,
          interactionId,
          kind: 'confirm',
          prompt,
          options: [options],
        });
      }
      return { runId, status: 'awaiting_interaction', interactionId };
    }

    mkdirSync(rawDir, { recursive: true });
    mkdirSync(homeDir, { recursive: true });

    // Copy conversation data from previous run's HOME so --resume works
    if (session.resume_target) {
      const prevRun = this.db
        .prepare(
          `SELECT home_dir FROM runs
           WHERE session_id = ? AND status IN ('completed', 'failed', 'aborted') AND id != ?
           ORDER BY started_at DESC LIMIT 1`,
        )
        .get(session.id, runId) as { home_dir: string } | undefined;
      if (prevRun) {
        const srcClaude = path.join(prevRun.home_dir, '.claude');
        const srcCodex = path.join(prevRun.home_dir, '.codex');
        for (const src of [srcClaude, srcCodex]) {
          if (existsSync(src)) {
            const dest = path.join(homeDir, path.basename(src));
            cpSync(src, dest, { recursive: true });
          }
        }
      }
    }

    materializeProfile({
      homeDir,
      runtime: session.runtime as 'claude' | 'codex',
      profileConfig,
      profileSecrets,
      model: profile.model ?? session.model ?? null,
    });

    const runtime = this.getRuntime(session.runtime as Runtime);
    const spec = runtime.buildSpawnSpec({
      runId,
      sessionId: session.id,
      runtime: session.runtime as Runtime,
      cwd: session.cwd,
      permissionMode: effectivePermissionMode,
      model: session.model ?? null,
      profileSnapshot: JSON.parse(profileSnapshot),
      message: input.message,
      attachments: input.attachments ?? [],
      resumeTarget: session.resume_target ?? undefined,
      homeDir,
      rawDir,
    });

    this.insertRun({
      id: runId,
      sessionId: session.id,
      runtime: session.runtime,
      permissionMode: effectivePermissionMode,
      cwd: session.cwd,
      profileSnapshot,
      argv: JSON.stringify(spec.args),
      envKeys: JSON.stringify(Object.keys(spec.env).sort()),
      status: 'starting',
      rawDir,
      homeDir,
      startedAt,
    });
    this.emitRunStatus({ sessionId: session.id, runId, status: 'starting' });

    const conflicts = findActiveRunsAtCwd(this.db, session.cwd, runId);
    if (conflicts.length > 0) {
      this.eventLog.append(session.id, runId, 'notice', {
        level: 'warn',
        code: 'cwd_conflict',
        message: `Another run is active in cwd ${session.cwd}`,
        conflictingRunIds: conflicts.map((r) => r.id),
      });
    }

    const child = this.spawnImpl(spec.command, spec.args, {
      cwd: spec.cwd,
      env: spec.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.active.set(runId, { child, sessionId: session.id });

    const stdoutFile = createWriteStream(path.join(rawDir, 'stdout.jsonl'));
    const stderrFile = createWriteStream(path.join(rawDir, 'stderr.log'));
    if (child.stdout) {
      child.stdout.pipe(stdoutFile);
      const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on('line', (line) => {
        for (const ev of runtime.parseOutputLine(line)) {
          if (ev.type === 'runtime_session') {
            const target =
              (ev.payload as { resumeTarget?: string | null } | null)?.resumeTarget ?? null;
            this.db
              .prepare('UPDATE sessions SET resume_target = ?, updated_at = ? WHERE id = ?')
              .run(target, this.now(), session.id);
            if (target) {
              const nativeTitle = readNativeTitle(homeDir, session.runtime as 'claude' | 'codex', target);
              if (nativeTitle) {
                const defaultTitle = `${session.runtime} session`;
                this.db
                  .prepare('UPDATE sessions SET title = ? WHERE id = ? AND title = ?')
                  .run(nativeTitle, session.id, defaultTitle);
              }
            }
            continue;
          }
          try {
            this.eventLog.append(session.id, runId, ev.type, ev.payload);
          } catch {
            /* swallow event-log errors to keep run alive */
          }
        }
      });
    }
    if (child.stderr) child.stderr.pipe(stderrFile);

    if (spec.stdin !== undefined && child.stdin) {
      child.stdin.write(spec.stdin);
    }
    child.stdin?.end();

    const pid = child.pid ?? null;
    this.db
      .prepare("UPDATE runs SET pid = ?, status = 'running' WHERE id = ?")
      .run(pid, runId);
    this.db
      .prepare("UPDATE sessions SET status = 'running', updated_at = ? WHERE id = ?")
      .run(this.now(), session.id);
    this.emitRunStatus({ sessionId: session.id, runId, status: 'running' });

    child.on('exit', (code, signal) => {
      this.active.delete(runId);
      this.eventLog.appendNow(session.id);
      const exitCode = typeof code === 'number' ? code : null;
      const status: RunLifecycleStatus =
        code === 0 ? 'completed' : signal ? 'aborted' : 'failed';
      this.db
        .prepare('UPDATE runs SET status = ?, exit_code = ?, ended_at = ? WHERE id = ?')
        .run(status, exitCode, this.now(), runId);
      this.db
        .prepare("UPDATE sessions SET status = 'idle', updated_at = ? WHERE id = ?")
        .run(this.now(), session.id);
      this.emitRunStatus({
        sessionId: session.id,
        runId,
        status,
        ...(exitCode !== null ? { exitCode } : {}),
        ...(signal ? { abortReason: `signal:${signal}` } : {}),
      });
    });
    child.on('error', (err) => {
      this.active.delete(runId);
      this.eventLog.appendNow(session.id);
      try {
        this.eventLog.append(session.id, runId, 'error', {
          code: 'spawn_failed',
          message: err instanceof Error ? err.message : String(err),
        });
      } catch {
        /* ignore */
      }
      this.db
        .prepare("UPDATE runs SET status = 'failed', ended_at = ? WHERE id = ?")
        .run(this.now(), runId);
      this.db
        .prepare("UPDATE sessions SET status = 'error', updated_at = ? WHERE id = ?")
        .run(this.now(), session.id);
      this.emitRunStatus({ sessionId: session.id, runId, status: 'failed' });
    });

    return { runId, status: 'running' };
  }

  async resolveCwdConfirm(
    runId: string,
    accept: boolean,
  ): Promise<CwdConfirmResult> {
    const row = this.db
      .prepare(
        `SELECT id, run_id, session_id, kind, status, options
         FROM interactions WHERE run_id = ? AND kind = 'confirm'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(runId) as
      | { id: string; run_id: string; session_id: string; kind: string; status: string; options: string | null }
      | undefined;
    if (!row) return { ok: false, code: 'interaction_not_found' };
    const opts = row.options ? parseJsonObject(row.options) : {};
    if (opts.action !== 'create_directory') {
      return { ok: false, code: 'not_cwd_confirm' };
    }
    const cwd = typeof opts.cwd === 'string' ? opts.cwd : null;
    if (!cwd) return { ok: false, code: 'cwd_missing' };

    const placeholder = this.db
      .prepare('SELECT id, session_id, status FROM runs WHERE id = ?')
      .get(runId) as { id: string; session_id: string; status: string } | undefined;
    if (!placeholder) return { ok: false, code: 'run_not_found' };

    if (!accept) {
      const endedAt = this.now();
      this.db
        .prepare(
          "UPDATE runs SET status = 'aborted', abort_reason = ?, ended_at = ? WHERE id = ? AND status = 'starting'",
        )
        .run('cwd_create_declined', endedAt, runId);
      this.db
        .prepare("UPDATE sessions SET status = 'idle', updated_at = ? WHERE id = ?")
        .run(endedAt, placeholder.session_id);
      try {
        this.eventLog.append(placeholder.session_id, runId, 'notice', {
          level: 'warn',
          code: 'cwd_create_declined',
          message: `cwd create declined: ${cwd}`,
          cwd,
        });
      } catch {
        /* ignore */
      }
      this.emitRunStatus({
        sessionId: placeholder.session_id,
        runId,
        status: 'aborted',
        abortReason: 'cwd_create_declined',
      });
      return { ok: true, action: 'declined' };
    }

    try {
      mkdirSync(cwd, { recursive: true });
    } catch (e) {
      const endedAt = this.now();
      const message = e instanceof Error ? e.message : String(e);
      this.db
        .prepare(
          "UPDATE runs SET status = 'failed', abort_reason = ?, ended_at = ? WHERE id = ? AND status = 'starting'",
        )
        .run(`mkdir_failed:${message}`, endedAt, runId);
      this.db
        .prepare("UPDATE sessions SET status = 'error', updated_at = ? WHERE id = ?")
        .run(endedAt, placeholder.session_id);
      try {
        this.eventLog.append(placeholder.session_id, runId, 'error', {
          code: 'cwd_mkdir_failed',
          message,
          cwd,
        });
      } catch {
        /* ignore */
      }
      this.emitRunStatus({
        sessionId: placeholder.session_id,
        runId,
        status: 'failed',
        abortReason: 'mkdir_failed',
      });
      return { ok: false, code: 'mkdir_failed' };
    }

    const endedAt = this.now();
    this.db
      .prepare(
        "UPDATE runs SET status = 'aborted', abort_reason = ?, ended_at = ? WHERE id = ? AND status = 'starting'",
      )
      .run('cwd_confirm_resolved', endedAt, runId);
    this.emitRunStatus({
      sessionId: placeholder.session_id,
      runId,
      status: 'aborted',
      abortReason: 'cwd_confirm_resolved',
    });

    const pending = (opts.pendingRunInput ?? {}) as Record<string, unknown>;
    const message = typeof pending.message === 'string' ? pending.message : '';
    const attachments = Array.isArray(pending.attachments)
      ? (pending.attachments as RuntimeAttachmentRef[])
      : undefined;
    const permissionModeOverride =
      typeof pending.permissionModeOverride === 'string'
        ? (pending.permissionModeOverride as PermissionMode)
        : undefined;

    const started = await this.start({
      sessionId: placeholder.session_id,
      message,
      ...(attachments !== undefined ? { attachments } : {}),
      ...(permissionModeOverride !== undefined ? { permissionModeOverride } : {}),
    });
    return {
      ok: true,
      action: 'accepted',
      newRunId: started.runId,
      newStatus: started.status,
      ...(started.interactionId !== undefined
        ? { newInteractionId: started.interactionId }
        : {}),
    };
  }

  abort(runId: string, reason?: string): AbortResult {
    const entry = this.active.get(runId);
    if (!entry) {
      const row = this.db
        .prepare('SELECT status FROM runs WHERE id = ?')
        .get(runId) as { status: string } | undefined;
      if (!row) return { ok: false, reason: 'run_not_found' };
      if (row.status !== 'running' && row.status !== 'starting') {
        return { ok: false, reason: 'run_not_active' };
      }
      return { ok: false, reason: 'process_not_tracked' };
    }
    if (reason !== undefined) {
      this.db
        .prepare('UPDATE runs SET abort_reason = ? WHERE id = ?')
        .run(reason, runId);
    }
    try {
      entry.child.kill('SIGTERM');
    } catch {
      return { ok: false, reason: 'kill_failed' };
    }
    return { ok: true };
  }

  private emitRunStatus(e: RunStatusEvent): void {
    if (this.hooks.onRunStatus) {
      try {
        this.hooks.onRunStatus(e);
      } catch {
        /* ignore */
      }
    }
  }

  private decryptSecrets(ciphertext: string): Record<string, unknown> {
    if (!this.secretBox) return {};
    try {
      return parseJsonObject(this.secretBox.decrypt(ciphertext));
    } catch {
      return {};
    }
  }

  private loadProfile(session: SessionRow): ProfileRow {
    if (session.profile_id) {
      const row = this.db
        .prepare(
          'SELECT id, name, runtime, model, permission_mode, config, secrets FROM profiles WHERE id = ?',
        )
        .get(session.profile_id) as ProfileRow | undefined;
      if (row) return row;
    }
    const active = this.db
      .prepare(
        'SELECT id, name, runtime, model, permission_mode, config, secrets FROM profiles WHERE runtime = ? AND is_active = 1',
      )
      .get(session.runtime) as ProfileRow | undefined;
    if (active) return active;
    const fallback = this.db
      .prepare(
        'SELECT id, name, runtime, model, permission_mode, config, secrets FROM profiles WHERE runtime = ? ORDER BY created_at LIMIT 1',
      )
      .get(session.runtime) as ProfileRow | undefined;
    if (!fallback) throw new Error('profile_not_found');
    return fallback;
  }

  private insertRun(r: InsertRunArgs): void {
    this.db
      .prepare(
        `INSERT INTO runs (
           id, session_id, runtime, permission_mode, cwd,
           profile_snapshot, argv, env_keys, status,
           started_at, raw_dir, home_dir
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.id,
        r.sessionId,
        r.runtime,
        r.permissionMode,
        r.cwd,
        r.profileSnapshot,
        r.argv,
        r.envKeys,
        r.status,
        r.startedAt,
        r.rawDir,
        r.homeDir,
      );
  }
}

function parseJsonObject(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  return {};
}
