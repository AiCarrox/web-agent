import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

export interface MaterializeProfileInput {
  homeDir: string;
  runtime: 'claude' | 'codex';
  profileConfig: Record<string, unknown> | null;
  profileSecrets?: Record<string, unknown> | null;
  model?: string | null;
}

export interface MaterializedFiles {
  files: string[];
}

export function materializeProfile(input: MaterializeProfileInput): MaterializedFiles {
  const config = input.profileConfig ?? {};
  const secrets = input.profileSecrets ?? {};
  if (input.runtime === 'claude') {
    return materializeClaude(input.homeDir, config, secrets, input.model ?? null);
  }
  return materializeCodex(input.homeDir, config, secrets, input.model ?? null);
}

function materializeClaude(
  homeDir: string,
  config: Record<string, unknown>,
  secrets: Record<string, unknown>,
  model: string | null,
): MaterializedFiles {
  const dir = path.join(homeDir, '.claude');
  mkdirSync(dir, { recursive: true });

  const settings = pickPassthroughSettings(config, 'settings');
  const env: Record<string, string> = {};
  if (isStringRecord(settings['env'])) {
    for (const [k, v] of Object.entries(settings['env'] as Record<string, unknown>)) {
      if (typeof v === 'string') env[k] = v;
    }
  }

  const baseUrl = strOrNull(config['baseUrl']);
  const apiKey = strOrNull(secrets['apiKey']);
  if (baseUrl) env['ANTHROPIC_BASE_URL'] = baseUrl;
  if (apiKey) env['ANTHROPIC_AUTH_TOKEN'] = apiKey;
  if (model) {
    env['ANTHROPIC_MODEL'] = model;
    env['ANTHROPIC_DEFAULT_HAIKU_MODEL'] = model;
    env['ANTHROPIC_DEFAULT_SONNET_MODEL'] = model;
    env['ANTHROPIC_DEFAULT_OPUS_MODEL'] = model;
    env['ANTHROPIC_DEFAULT_REASONING_MODEL'] = model;
  }
  if (Object.keys(env).length > 0) settings['env'] = env;

  const settingsPath = path.join(dir, 'settings.json');
  writeFileSync(settingsPath, JSON.stringify(settings, null, 2), { encoding: 'utf8', mode: 0o600 });
  return { files: [settingsPath] };
}

function materializeCodex(
  homeDir: string,
  config: Record<string, unknown>,
  secrets: Record<string, unknown>,
  model: string | null,
): MaterializedFiles {
  const dir = path.join(homeDir, '.codex');
  mkdirSync(dir, { recursive: true });

  const baseUrl = strOrNull(config['baseUrl']);
  const apiKey = strOrNull(secrets['apiKey']);
  const reasoningEffort = strOrNull(config['reasoningEffort']);
  const passthrough = pickPassthroughSettings(config, 'config');

  const tomlObj: Record<string, unknown> = { ...passthrough };
  if (model) tomlObj['model'] = model;
  if (baseUrl) {
    tomlObj['model_provider'] = 'custom';
    const providers = isStringRecord(tomlObj['model_providers'])
      ? { ...(tomlObj['model_providers'] as Record<string, unknown>) }
      : {};
    providers['custom'] = {
      name: 'custom',
      base_url: baseUrl,
      wire_api: 'responses',
      requires_openai_auth: true,
    };
    tomlObj['model_providers'] = providers;
  }
  if (reasoningEffort) {
    const modelCfg = isStringRecord(tomlObj['model_reasoning'])
      ? { ...(tomlObj['model_reasoning'] as Record<string, unknown>) }
      : {};
    modelCfg['effort'] = reasoningEffort;
    tomlObj['model_reasoning'] = modelCfg;
  }

  const configPath = path.join(dir, 'config.toml');
  writeFileSync(configPath, toToml(tomlObj), { encoding: 'utf8', mode: 0o600 });

  const authObj: Record<string, unknown> = {};
  if (apiKey) authObj['OPENAI_API_KEY'] = apiKey;
  for (const [k, v] of Object.entries(secrets)) {
    if (k === 'apiKey') continue;
    authObj[k] = v;
  }
  const authPath = path.join(dir, 'auth.json');
  writeFileSync(authPath, JSON.stringify(authObj, null, 2), { encoding: 'utf8', mode: 0o600 });
  return { files: [configPath, authPath] };
}

function pickPassthroughSettings(
  config: Record<string, unknown>,
  key: 'settings' | 'config',
): Record<string, unknown> {
  const inner = config[key];
  if (isStringRecord(inner)) return { ...inner };
  return {};
}

function isStringRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function toToml(obj: Record<string, unknown>): string {
  const scalars: string[] = [];
  const sections: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (isScalar(v)) {
      scalars.push(`${k} = ${formatScalar(v)}`);
    } else if (typeof v === 'object' && !Array.isArray(v)) {
      const inner = v as Record<string, unknown>;
      const nestedSections: Array<[string, Record<string, unknown>]> = [];
      const ownScalars: string[] = [];
      for (const [k2, v2] of Object.entries(inner)) {
        if (v2 === null || v2 === undefined) continue;
        if (isScalar(v2)) {
          ownScalars.push(`${k2} = ${formatScalar(v2)}`);
        } else if (typeof v2 === 'object' && !Array.isArray(v2)) {
          nestedSections.push([k2, v2 as Record<string, unknown>]);
        }
      }
      if (ownScalars.length > 0) {
        sections.push('');
        sections.push(`[${k}]`);
        sections.push(...ownScalars);
      }
      for (const [k2, v2] of nestedSections) {
        sections.push('');
        sections.push(`[${k}.${k2}]`);
        for (const [k3, v3] of Object.entries(v2)) {
          if (v3 === null || v3 === undefined) continue;
          if (isScalar(v3)) sections.push(`${k3} = ${formatScalar(v3)}`);
        }
      }
    }
  }
  return [...scalars, ...sections].join('\n') + '\n';
}

function isScalar(v: unknown): v is string | number | boolean {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
}

function formatScalar(v: string | number | boolean): string {
  if (typeof v === 'string') return JSON.stringify(v);
  return String(v);
}
