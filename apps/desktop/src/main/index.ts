import { ApplicationMenu, BrowserView, BrowserWindow, Updater } from 'electrobun/main';
import { createHandlers } from './rpc';
import { installMenu, OPEN_INSPECTOR, OPEN_SETTINGS } from './menu';
import { DATA_DIR, library } from './store';
import type { CairnRPC } from '../shared/schema';
import type { UiLocale } from '../shared/settings';

const DEV_SERVER = 'http://localhost:5173';
const devBuild = (await Updater.localInfo.channel()) === 'dev';
const menu = (locale: UiLocale = 'en'): void => installMenu(locale, { inspector: devBuild });

async function viewUrl(): Promise<string> {
  if (!devBuild) return 'views://mainview/index.html';
  try {
    await fetch(DEV_SERVER, { method: 'HEAD' });
    return DEV_SERVER;
  } catch {
    return 'views://mainview/index.html';
  }
}

menu();

const handlers = createHandlers({
  library,
  dataDir: DATA_DIR,
  menu,
  emit: (event) => rpc.send.companion(event),
});

ApplicationMenu.on('application-menu-clicked', (event) => {
  const action = (event as { data?: { action?: string } }).data?.action;
  if (action === OPEN_SETTINGS) rpc.send.openSettings(null);
  if (action === OPEN_INSPECTOR) mainWindow.webview?.openDevTools();
});

const rpc = BrowserView.defineRPC<CairnRPC>({ handlers: { requests: handlers, messages: {} } });

const mainWindow = new BrowserWindow({
  title: 'Cairn',
  url: await viewUrl(),
  frame: { width: 1400, height: 900, x: 80, y: 60 },
  rpc,
});

await mainWindow.show();
