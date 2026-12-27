import type { ModelStatus } from '../shared/settings';
import { codexCredentials } from './codex-provider';
import { resolveRoute } from './route';
import { readSettings } from './settings';

export async function modelStatus(): Promise<ModelStatus> {
  const settings = await readSettings();
  const route = resolveRoute(settings, process.env, await codexCredentials());
  return route
    ? { provider: route.id, ready: true, detail: route.model }
    : { provider: settings.provider, ready: false, detail: 'no-api-key' };
}
