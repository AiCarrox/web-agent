import type { RuntimeInput, SpawnSpec, ParsedEvent } from '@web-agent/shared';

export interface AgentRuntime {
  buildSpawnSpec(input: RuntimeInput): SpawnSpec;
  parseOutputLine(line: string): ParsedEvent[];
}
