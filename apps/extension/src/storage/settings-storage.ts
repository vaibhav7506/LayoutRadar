import {
  DEFAULT_SETTINGS,
  settingsSchema,
  type LayoutRadarSettings,
} from '@layoutradar/shared-types';

const SETTINGS_KEY = 'layoutradar.settings.v1';

export async function loadSettings(): Promise<LayoutRadarSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const candidate =
    typeof stored[SETTINGS_KEY] === 'object' && stored[SETTINGS_KEY] !== null
      ? { ...DEFAULT_SETTINGS, ...stored[SETTINGS_KEY] }
      : DEFAULT_SETTINGS;
  const result = settingsSchema.safeParse(candidate);
  return result.success ? result.data : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: LayoutRadarSettings): Promise<void> {
  const validated = settingsSchema.parse(settings);
  await chrome.storage.local.set({ [SETTINGS_KEY]: validated });
}
