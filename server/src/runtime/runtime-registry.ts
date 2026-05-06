import type { Runtime } from '../session/session.service.js';
import type { AgentRuntime } from './agent-runtime.js';
import { ClaudeRunner } from './claude-runner.js';
import { CodexRunner } from './codex-runner.js';

export class RuntimeRegistry {
  private readonly map = new Map<Runtime, AgentRuntime>();

  constructor() {
    this.map.set('claude', new ClaudeRunner());
    this.map.set('codex', new CodexRunner());
  }

  get(rt: Runtime): AgentRuntime {
    const r = this.map.get(rt);
    if (!r) throw new Error(`runtime_not_registered:${rt}`);
    return r;
  }
}
