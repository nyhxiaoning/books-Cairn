import type { CodexCredentials } from '@cairn/core/runtime';
import type { ProviderId } from '../shared/providers';
import { defaultApiKey, modelOf, resolveSecret, type ShellSettingsValues } from '../shared/settings';

export interface Route {
  readonly id: ProviderId;
  readonly model: string;
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly codex?: CodexCredentials;
}

type Env = Readonly<Record<string, string | undefined>>;

export function resolveRoute(
  settings: ShellSettingsValues,
  env: Env,
  codex: CodexCredentials | undefined,
): Route | undefined {
  const id = settings.provider;
  const model = modelOf(settings, id);
  if (id === 'openai-codex') {
    return codex ? { id, model, apiKey: codex.apiKey, baseUrl: '', codex } : undefined;
  }
  const profile = settings.providers[id];
  const apiKey = resolveSecret(profile?.apiKey ?? defaultApiKey(id), env) ?? '';
  const baseUrl = profile?.baseUrl.trim() ?? '';
  return (id === 'custom' ? baseUrl.length > 0 : apiKey.length > 0)
    ? { id, model, apiKey, baseUrl }
    : undefined;
}
