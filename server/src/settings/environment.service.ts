import { existsSync, accessSync, constants, writeFileSync, unlinkSync } from 'node:fs';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);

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

export interface EnvironmentServiceOptions {
  dataDir?: string;
  cwd?: string;
  secretKeyPath?: string;
  versionTimeoutMs?: number;
}

const COMPONENT_LEVEL: Record<EnvComponent, EnvLevel> = {
  node: 'required',
  claude: 'at_least_one',
  codex: 'at_least_one',
  master_key: 'required',
  data_writable: 'required',
  cwd_writable: 'required',
};

export const ENV_COMPONENTS_ORDER: readonly EnvComponent[] = [
  'node',
  'claude',
  'codex',
  'master_key',
  'data_writable',
  'cwd_writable',
];

export class EnvironmentService {
  private readonly dataDir: string;
  private readonly cwd: string;
  private readonly secretKeyPath: string;
  private readonly versionTimeoutMs: number;

  constructor(opts: EnvironmentServiceOptions = {}) {
    this.dataDir = opts.dataDir ?? '/app/data';
    this.cwd = opts.cwd ?? process.cwd();
    this.secretKeyPath = opts.secretKeyPath ?? path.join(this.dataDir, 'secret.key');
    this.versionTimeoutMs = opts.versionTimeoutMs ?? 5000;
  }

  async checkAll(): Promise<EnvComponentStatus[]> {
    const out: EnvComponentStatus[] = [];
    for (const c of ENV_COMPONENTS_ORDER) {
      out.push(await this.checkOne(c));
    }
    return out;
  }

  async checkOne(c: EnvComponent): Promise<EnvComponentStatus> {
    const level = COMPONENT_LEVEL[c];
    switch (c) {
      case 'node':
        return { component: 'node', status: 'ok', level, version: process.version };
      case 'claude':
        return this.checkBin('claude');
      case 'codex':
        return this.checkBin('codex');
      case 'master_key':
        return this.checkMasterKey();
      case 'data_writable':
        return this.checkWritable('data_writable', this.dataDir);
      case 'cwd_writable':
        return this.checkWritable('cwd_writable', this.cwd);
    }
  }

  private async checkBin(bin: 'claude' | 'codex'): Promise<EnvComponentStatus> {
    const level = COMPONENT_LEVEL[bin];
    try {
      const r = await execFileP(bin, ['--version'], { timeout: this.versionTimeoutMs });
      const version = String(r.stdout ?? '')
        .trim()
        .split(/\r?\n/)[0]
        ?.trim();
      if (!version) {
        return { component: bin, status: 'error', level, message: 'empty version output' };
      }
      return { component: bin, status: 'ok', level, version };
    } catch (e) {
      const code = (e as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'ENOENT') {
        return { component: bin, status: 'missing', level };
      }
      return {
        component: bin,
        status: 'error',
        level,
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }

  private checkMasterKey(): EnvComponentStatus {
    const level = COMPONENT_LEVEL.master_key;
    if (process.env['WEB_AGENT_SECRET_KEY']) {
      return { component: 'master_key', status: 'ok', level, path: 'env:WEB_AGENT_SECRET_KEY' };
    }
    if (existsSync(this.secretKeyPath)) {
      return { component: 'master_key', status: 'ok', level, path: this.secretKeyPath };
    }
    return { component: 'master_key', status: 'missing', level, path: this.secretKeyPath };
  }

  private checkWritable(c: 'data_writable' | 'cwd_writable', dir: string): EnvComponentStatus {
    const level = COMPONENT_LEVEL[c];
    try {
      accessSync(dir, constants.W_OK);
    } catch {
      return { component: c, status: 'error', level, path: dir, message: 'not accessible' };
    }
    const probe = path.join(dir, `.wtest.${process.pid}.${Date.now()}`);
    try {
      writeFileSync(probe, '');
      try {
        unlinkSync(probe);
      } catch {
        /* ignore */
      }
      return { component: c, status: 'ok', level, path: dir };
    } catch (e) {
      return {
        component: c,
        status: 'error',
        level,
        path: dir,
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }
}
