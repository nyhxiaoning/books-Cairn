import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LinkProvider, SettingsProvider } from '@cairn/ui';
import { App } from './App';
import { inShell, openExternal } from './bridge';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <LinkProvider open={inShell ? openExternal : undefined}>
        <App />
      </LinkProvider>
    </SettingsProvider>
  </StrictMode>,
);
