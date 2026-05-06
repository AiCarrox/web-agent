import { localSeq, type SlashContext } from '../types';

export async function profileHandler(ctx: SlashContext, args: string[]): Promise<void> {
  const id = args[0]?.trim();
  if (id) {
    await applyProfile(ctx, id);
    return;
  }
  let profiles: { id: string; name: string; runtime: string }[] = [];
  try {
    profiles = await ctx.listProfiles();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'profiles_failed', message },
      createdAt: Date.now(),
    });
    return;
  }
  ctx.openLocalPicker({
    kind: 'profile',
    prompt: '请选择 profile',
    options: profiles.map((p) => ({ label: `${p.name} (${p.runtime})`, value: p.id })),
    onResolve: (res) => {
      const v = pickValue(res, ['profileId', 'value', 'id']);
      if (v) void applyProfile(ctx, v);
    },
  });
}

async function applyProfile(ctx: SlashContext, profileId: string): Promise<void> {
  try {
    await ctx.patchSession({ profileId });
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: {
        level: 'info',
        code: 'profile_set',
        message: `已切换 profile: ${profileId}`,
      },
      createdAt: Date.now(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.appendLocal({
      seq: localSeq(),
      runId: 'local',
      eventType: 'notice',
      payload: { level: 'error', code: 'profile_failed', message },
      createdAt: Date.now(),
    });
  }
}

function pickValue(res: unknown, keys: string[]): string | null {
  if (typeof res === 'string') return res;
  if (res && typeof res === 'object') {
    const r = res as Record<string, unknown>;
    for (const k of keys) {
      if (typeof r[k] === 'string') return r[k] as string;
    }
  }
  return null;
}
