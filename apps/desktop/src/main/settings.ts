import { DATA_DIR } from './store';
import { createSettingsStore } from './settings-store';

const settingsStore = createSettingsStore(DATA_DIR);
export const readSettings = settingsStore.read;
export const writeSettings = settingsStore.write;
