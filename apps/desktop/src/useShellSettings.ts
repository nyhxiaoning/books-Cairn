import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ShellSettings } from '@cairn/ui';
import { getSettings, inShell, modelStatus, setSettings } from './bridge';
import { DEFAULT_SHELL_SETTINGS, type ProviderId, type ProviderProfile, type ShellSettingsValues } from './shared/settings';
import { OFFERED_PROVIDERS } from './shared/providers';

export function useShellSettings(): ShellSettings | undefined {
  const [values, setValues] = useState<ShellSettingsValues>();
  const [status, setStatus] = useState<Awaited<ReturnType<typeof modelStatus>>>();

  useEffect(() => {
    if (!inShell) return;
    let live = true;
    void Promise.all([getSettings(), modelStatus()]).then(([settings, model]) => {
      if (!live) return;
      setValues(settings ?? DEFAULT_SHELL_SETTINGS); setStatus(model);
    }).catch((cause: unknown) => console.error('settings load failed', cause));
    return () => { live = false; };
  }, []);

  const setPref = useCallback(<K extends keyof ShellSettingsValues>(key: K, value: ShellSettingsValues[K]) => {
    setValues((current) => current ? { ...current, [key]: value } : current);
    void setSettings({ [key]: value } as Partial<ShellSettingsValues>).then(setValues)
      .catch(() => void getSettings().then((stored) => stored && setValues(stored)));
  }, []);

  const setProvider = useCallback((id: ProviderId, patch: Partial<ProviderProfile>) => {
    const provider = id as keyof ShellSettingsValues['providers'];
    setValues((current) => {
      if (!current) return current;
      const next = { apiKey: '', baseUrl: '', model: '', ...current.providers[provider], ...patch };
      const providers = { ...current.providers, [provider]: next };
      void setSettings({ providers: { [provider]: next } }).then((stored) => {
        setValues(stored); void modelStatus().then(setStatus);
      }).catch(() => void getSettings().then((stored) => stored && setValues(stored)));
      return { ...current, providers };
    });
  }, []);

  const recheckModel = useCallback(() => { void modelStatus().then(setStatus); }, []);
  return useMemo(() => {
    if (!inShell || !values) return undefined;
    return {
      prefs: values,
      setPref: setPref as ShellSettings['setPref'],
      setProvider,
      providers: OFFERED_PROVIDERS,
      ...(status ? { modelStatus: status } : {}),
      recheckModel,
    } satisfies ShellSettings;
  }, [values, setPref, setProvider, status, recheckModel]);
}
