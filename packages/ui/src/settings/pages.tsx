import { useId } from 'react';
import type { ReactElement } from 'react';
import { LOCALES, type Locale } from '../i18n/locale';
import { useUi } from './SettingsProvider';
import { TEXT_SIZES, type TextSize, type ThemeChoice } from './prefs';
import { Row, Section, Segmented, Select, StackedRow } from './rows';

const LOCALE_LABEL: Readonly<Record<Locale, string>> = {
  en: 'English (US)',
  zh: '简体中文',
};

export function GeneralPage(): ReactElement {
  const { prefs, setPref, t } = useUi();
  const languageId = useId();
  const themes: readonly { value: ThemeChoice; label: string }[] = [
    { value: 'light', label: t.settings.general.themeLight },
    { value: 'dark', label: t.settings.general.themeDark },
    { value: 'system', label: t.settings.general.themeSystem },
  ];
  return (
    <Section title={t.settings.pages.general}>
      <Row label={t.settings.general.language} hint={t.settings.general.languageHint} htmlFor={languageId}>
        <Select
          id={languageId}
          value={prefs.locale}
          choices={LOCALES.map((locale) => ({ value: locale, label: LOCALE_LABEL[locale] }))}
          onPick={(value) => setPref('locale', value)}
        />
      </Row>
      <Row label={t.settings.general.theme}>
        <Segmented
          value={prefs.theme}
          choices={themes}
          onPick={(value) => setPref('theme', value)}
          label={t.settings.general.theme}
        />
      </Row>
    </Section>
  );
}

export function AppearancePage(): ReactElement {
  const { prefs, setPref, t } = useUi();
  const sizes: Readonly<Record<TextSize, string>> = {
    s: t.settings.appearance.sizeS,
    m: t.settings.appearance.sizeM,
    l: t.settings.appearance.sizeL,
    xl: t.settings.appearance.sizeXL,
  };
  return (
    <Section title={t.settings.pages.appearance}>
      <StackedRow
        label={t.settings.appearance.slideText}
        hint={t.settings.appearance.slideTextHint}
        aside={(
          <Segmented
            value={prefs.textSize}
            choices={TEXT_SIZES.map((value) => ({ value, label: sizes[value] }))}
            onPick={(value) => setPref('textSize', value)}
            label={t.settings.appearance.slideText}
          />
        )}
      >
        <p className="set-sample">
          {t.settings.appearance.sample}
          <span className="set-sample-cue">{t.settings.appearance.sampleCue}</span>
        </p>
      </StackedRow>
    </Section>
  );
}
