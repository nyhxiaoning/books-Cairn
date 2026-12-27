import type { Api, Model } from '@earendil-works/pi-ai';
import type { StreamFn } from '@earendil-works/pi-agent-core';
import type { ShellSettingsValues } from '../../shared/settings';
import { codexCredentials } from '../codex-provider';
import { piRegistry } from '../pi-provider';
import { resolveRoute } from '../route';

export class ChatModelError extends Error {
  constructor(readonly code: 'no_credential' | 'model_unavailable') {
    super(code);
    this.name = 'ChatModelError';
  }
}

export interface ChatModelResolution {
  readonly model: Model<Api>;
  readonly streamFn: StreamFn;
  readonly getApiKey: (provider: string) => Promise<string | undefined>;
}

export interface ChatModelResolverInputs {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly codex?: typeof codexCredentials;
}

/** Resolve the single configured Pi-agent route. */
export async function resolveChatModel(
  settings: ShellSettingsValues,
  inputs: ChatModelResolverInputs = {},
): Promise<ChatModelResolution> {
  const env = inputs.env ?? process.env;
  const codex = await (inputs.codex ?? codexCredentials)();
  const route = resolveRoute(settings, env, codex);
  if (!route) throw new ChatModelError('no_credential');

  const built = piRegistry(route.id, route.model, route.baseUrl || undefined, route.codex);
  if (!built) throw new ChatModelError('model_unavailable');

  const model = built.model as Model<Api>;
  return {
    model,
    streamFn: built.models.streamSimple.bind(built.models),
    getApiKey: async (requested) =>
      (requested === route.id || requested === model.provider ? route.apiKey : undefined),
  };
}
