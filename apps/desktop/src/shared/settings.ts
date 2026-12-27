import { defaultModelOf, PROVIDER_IDS, providerById, type ProviderId } from './providers';

export { PROVIDER_IDS, type ProviderId } from './providers';

export interface ProviderProfile {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
}

export type ProviderProfiles = Readonly<Partial<Record<ProviderId, ProviderProfile>>>;

export interface ModelStatus {
  readonly provider: ProviderId;
  readonly ready: boolean;
  readonly detail: string;
}

export interface ShellSettingsValues {
  readonly providers: ProviderProfiles;
  readonly provider: ProviderId;
}

export const DEFAULT_SHELL_SETTINGS: ShellSettingsValues = {
  providers: {},
  provider: 'openai',
};

const ENV_REF = /^\$([A-Za-z_][A-Za-z0-9_]*)$/;
export const envRef = (name: string): string => `$${name}`;

export function envNameOf(value: string): string | undefined {
  return ENV_REF.exec(value.trim())?.[1];
}

export function resolveSecret(
  value: string,
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  const name = envNameOf(value);
  return (name ? env[name]?.trim() : value.trim()) || undefined;
}

export function defaultApiKey(id: ProviderId): string {
  const name = providerById(id)?.envKey;
  return name ? envRef(name) : '';
}

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value);
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseProfiles(value: unknown): ProviderProfiles {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const result: Partial<Record<ProviderId, ProviderProfile>> = {};
  for (const [id, valueForProvider] of Object.entries(value)) {
    if (!isProviderId(id) || typeof valueForProvider !== 'object' || valueForProvider === null) continue;
    const profile = valueForProvider as Record<string, unknown>;
    result[id] = {
      apiKey: string(profile.apiKey),
      baseUrl: string(profile.baseUrl),
      model: string(profile.model),
    };
  }
  return result;
}

const OPENAI_BASE_URL = 'https://api.openai.com/v1';

function legacyProvider(raw: Record<string, unknown>): ProviderId | undefined {
  const generation = raw.generationProvider;
  if (isProviderId(generation)) return generation;
  const model = typeof raw.model === 'object' && raw.model !== null
    ? raw.model as Record<string, unknown>
    : undefined;
  if (!model) return undefined;
  if (model.source === 'codex') return 'openai-codex';
  if (model.source !== 'key') return undefined;
  const baseUrl = string(model.baseUrl).trim();
  return baseUrl && baseUrl !== OPENAI_BASE_URL ? 'custom' : 'openai';
}

function migrate(raw: Record<string, unknown>): ShellSettingsValues {
  const providers = parseProfiles(raw.providers) as Partial<Record<ProviderId, ProviderProfile>>;
  const model = typeof raw.model === 'object' && raw.model !== null
    ? raw.model as Record<string, unknown>
    : undefined;
  const legacyChat = typeof raw.chatModel === 'object' && raw.chatModel !== null
    ? raw.chatModel as Record<string, unknown>
    : undefined;

  if (model?.source === 'key') {
    const id = legacyProvider({ model });
    if (id) {
      const existing = providers[id];
      providers[id] = {
        apiKey: string(model.apiKey) || existing?.apiKey || '',
        baseUrl: string(model.baseUrl) || existing?.baseUrl || '',
        model: string(model.model) || existing?.model || '',
      };
    }
  }

  const legacyChatProvider = legacyChat && isProviderId(legacyChat.source)
    ? legacyChat.source
    : undefined;
  if (legacyChat && legacyChatProvider) {
    const existing = providers[legacyChatProvider];
    providers[legacyChatProvider] = {
      apiKey: string(legacyChat.apiKey) || existing?.apiKey || '',
      baseUrl: string(legacyChat.baseUrl) || existing?.baseUrl || '',
      model: string(legacyChat.model) || existing?.model || '',
    };
  }

  const explicitChatProvider = isProviderId(raw.chatProvider)
    ? raw.chatProvider
    : legacyChatProvider;
  const oldChatInherits = raw.chatProvider === 'inherit' || legacyChat?.source === 'inherit';
  const provider = explicitChatProvider ?? (oldChatInherits ? legacyProvider(raw) : undefined)
    ?? (isProviderId(raw.provider) ? raw.provider : undefined)
    ?? legacyProvider(raw) ?? DEFAULT_SHELL_SETTINGS.provider;

  const chatModel = typeof raw.chatModel === 'string' ? raw.chatModel : '';
  const existing = providers[provider];
  if (chatModel && chatModel !== existing?.model) {
    providers[provider] = {
      apiKey: existing?.apiKey ?? '',
      baseUrl: existing?.baseUrl ?? '',
      model: chatModel,
    };
  }

  return { providers, provider };
}

export function parseSettings(
  value: unknown,
  fallback: ShellSettingsValues = DEFAULT_SHELL_SETTINGS,
): ShellSettingsValues {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;
  const raw = value as Record<string, unknown>;
  const migrated = migrate(raw);
  return {
    providers: migrated.providers,
    provider: isProviderId(raw.provider) ? raw.provider
      : isProviderId(raw.chatProvider) ? raw.chatProvider
        : isProviderId(raw.generationProvider) ? raw.generationProvider
          : migrated.provider ?? fallback.provider,
  };
}

/** Old settings used empty keys to mean "read the environment". */
export function upgradeLegacyKeys(raw: Record<string, unknown>): Record<string, unknown> {
  const migrated = migrate(raw);
  const providers = { ...migrated.providers } as Partial<Record<ProviderId, ProviderProfile>>;
  for (const id of PROVIDER_IDS) {
    const profile = providers[id];
    if (profile && !profile.apiKey.trim()) {
      const name = providerById(id)?.envKey;
      if (name) providers[id] = { ...profile, apiKey: envRef(name) };
    }
  }
  return { ...raw, providers, provider: migrated.provider };
}

export function modelOf(settings: ShellSettingsValues, id: ProviderId): string {
  return settings.providers[id]?.model.trim() || defaultModelOf(id);
}
