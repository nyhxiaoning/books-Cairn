/**
 * The settings only the main process can hold, as the panel sees them.
 *
 * An interface rather than an import, for the same reason `LlmProvider` is one:
 * `packages/ui` must not know that a desktop shell or an RPC bridge exists.
 * `bun run dev` passes nothing here and the pages that need it say so instead
 * of pretending the controls work.
 */
/** Mirrors `ProviderId` in the desktop app's `shared/providers.ts`. */
export type ProviderId = string;

export interface ProviderModelInfo {
  readonly id: string;
  /** A proper noun — never translated. */
  readonly name: string;
  /** Whether the provider holds this model's reply to the schema server-side. */
  readonly strict: boolean;
}

/**
 * A provider as the panel draws it.
 *
 * Supplied by the shell rather than imported, for the same reason the rest of
 * this file is an interface: the catalog it is built from is pi-ai's, and
 * `packages/ui` must not know that a desktop app exists.
 */
export interface ProviderInfo {
  readonly id: ProviderId;
  /** A brand name — never translated. */
  readonly label: string;
  readonly getKeyUrl: string;
  readonly faviconDomain: string;
  readonly baseUrl: string;
  /** The environment variable the key field starts out naming, as `$NAME`. */
  readonly envKey?: string;
  /** Only a custom endpoint has none of its own. */
  readonly needsBaseUrl: boolean;
  /** Uses the account `codex login` signed in: no key field, no endpoint. */
  readonly signIn?: boolean;
  readonly models: readonly ProviderModelInfo[];
}

export interface ProviderProfile {
  readonly apiKey: string;
  /** Empty means the provider's own endpoint. */
  readonly baseUrl: string;
  /** Empty means the provider's default model. */
  readonly model: string;
}

export interface ModelStatus {
  /** The provider that will actually answer. Never translated. */
  readonly provider: string;
  readonly ready: boolean;
  /** An endpoint, a model name, or a reason. Never translated. */
  readonly detail: string;
}

export interface ShellPrefs {
  readonly providers: Readonly<Record<string, ProviderProfile | undefined>>;
  readonly provider: ProviderId;
}

export interface ShellSettings {
  readonly prefs: ShellPrefs;
  readonly setPref: <K extends keyof ShellPrefs>(key: K, value: ShellPrefs[K]) => void;
  /** Patch one provider's profile, leaving every other provider's key untouched. */
  readonly setProvider: (id: ProviderId, patch: Partial<ProviderProfile>) => void;
  /** Every provider the panel can offer, in display order. */
  readonly providers: readonly ProviderInfo[];
  /** What the model settings currently resolve to. */
  readonly modelStatus?: ModelStatus;
  readonly recheckModel: () => void;
}
