import { useId } from 'react';
import type { ReactElement } from 'react';
import { Link } from '../Link';
import { useUi } from './SettingsProvider';
import { isEnvRef, Offline, Row, SecretField, Section, Select, StackedRow } from './rows';
import type { ProviderInfo, ShellSettings } from './shell';

export function ModelsPage({ shell }: { shell?: ShellSettings }): ReactElement {
  const { t } = useUi();
  if (!shell) return <Offline title={t.settings.pages.models} />;

  const current = shell.providers.find((provider) => provider.id === shell.prefs.provider)
    ?? shell.providers[0];
  return (
    <div className="set-split">
      <aside className="set-providers">
        <span className="set-providers-title">{t.settings.models.providers}</span>
        {shell.providers.map((provider) => (
          <button
            key={provider.id}
            type="button"
            className="set-provider"
            aria-current={current?.id === provider.id ? 'true' : undefined}
            onClick={() => shell.setPref('provider', provider.id)}
          >
            <Favicon domain={provider.faviconDomain} />
            <span className="set-provider-name">{provider.label}</span>
            {current?.id === provider.id ? <span className="set-provider-tag">{t.settings.models.active}</span> : null}
            {current?.id !== provider.id && isTypedKey(shell.prefs.providers[provider.id]?.apiKey)
              ? <span className="set-provider-dot" aria-hidden="true" /> : null}
          </button>
        ))}
      </aside>
      <div className="set-split-body">
        {current ? <ProviderDetail shell={shell} provider={current} /> : null}
      </div>
    </div>
  );
}

function ProviderDetail({ shell, provider }: { shell: ShellSettings; provider: ProviderInfo }): ReactElement {
  const { t } = useUi();
  const keyId = useId();
  const urlId = useId();
  const modelId = useId();
  const profile = shell.prefs.providers[provider.id];
  const offered = [...provider.models].sort((a, b) => Number(b.strict) - Number(a.strict));
  const chosen = profile?.model ?? '';

  return (
    <Section title={provider.label}>
      {provider.signIn ? (
        <div className="set-row"><span className="set-hint">{t.settings.models.signedInAccount}</span></div>
      ) : (
        <>
          <StackedRow
            label={t.settings.models.apiKey}
            htmlFor={keyId}
            aside={provider.getKeyUrl ? <Link className="set-link" href={provider.getKeyUrl}>{t.settings.models.getKey}</Link> : undefined}
          >
            <SecretField
              id={keyId}
              value={profile?.apiKey ?? (provider.envKey ? `$${provider.envKey}` : '')}
              onChange={(value) => shell.setProvider(provider.id, { apiKey: value })}
              showLabel={t.settings.models.showKey}
              hideLabel={t.settings.models.hideKey}
            />
          </StackedRow>
          <Row
            label={t.settings.models.baseUrl}
            {...(provider.needsBaseUrl ? { hint: t.settings.models.baseUrlRequired } : {})}
            htmlFor={urlId}
          >
            <input
              id={urlId}
              className="set-input"
              value={profile?.baseUrl ?? ''}
              placeholder={provider.baseUrl || t.settings.models.baseUrlPlaceholder}
              onChange={(event) => shell.setProvider(provider.id, { baseUrl: event.target.value })}
            />
          </Row>
        </>
      )}
      {provider.models.length > 0 ? (
        <Row label={t.settings.models.modelName} hint={t.settings.models.modelHint} htmlFor={modelId}>
          <Select
            id={modelId}
            value={chosen}
            choices={[{ value: '', label: t.settings.models.modelDefault }, ...offered.map((model) => ({ value: model.id, label: model.name }))]}
            onPick={(value) => shell.setProvider(provider.id, { model: value })}
          />
        </Row>
      ) : (
        <Row label={t.settings.models.modelName} hint={t.settings.models.modelCustom} htmlFor={modelId}>
          <input
            id={modelId}
            className="set-input"
            value={chosen}
            onChange={(event) => shell.setProvider(provider.id, { model: event.target.value })}
          />
        </Row>
      )}
      <Row label={t.settings.models.status} hint={shell.modelStatus ? (
        <span className={shell.modelStatus.ready ? 'set-hint ok' : 'set-hint warn'}>
          {shell.modelStatus.ready
            ? t.settings.models.statusReady(shell.modelStatus.provider, shell.modelStatus.detail)
            : t.settings.models.statusNoKey}
        </span>
      ) : undefined}>
        <button type="button" className="set-btn" onClick={shell.recheckModel}>{t.settings.models.recheck}</button>
      </Row>
    </Section>
  );
}

function Favicon({ domain }: { domain: string }): ReactElement {
  if (!domain) return <span className="set-provider-icon" aria-hidden="true" />;
  return (
    <img
      className="set-provider-icon"
      src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`}
      alt=""
      onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }}
    />
  );
}

function isTypedKey(key: string | undefined): boolean {
  return Boolean(key) && !isEnvRef(key ?? '');
}
