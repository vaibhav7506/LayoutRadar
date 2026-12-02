import { z } from 'zod';

export const scanPrecisionSchema = z.enum(['fast', 'balanced', 'precise']);
export const themePreferenceSchema = z.enum(['system', 'light', 'dark']);

export const settingsSchema = z
  .object({
    minimumWidth: z.number().int().min(240).max(10_000),
    maximumWidth: z.number().int().min(240).max(10_000),
    viewportHeight: z.number().int().min(320).max(10_000),
    precision: scanPrecisionSchema,
    theme: themePreferenceSchema,
    freezeMotion: z.boolean(),
    waitForFonts: z.boolean(),
    keepScanWindowOpen: z.boolean(),
  })
  .refine((settings) => settings.minimumWidth < settings.maximumWidth, {
    message: 'Minimum width must be less than maximum width.',
    path: ['maximumWidth'],
  });

export type LayoutRadarSettings = z.infer<typeof settingsSchema>;
export type ThemePreference = z.infer<typeof themePreferenceSchema>;

export const DEFAULT_SETTINGS: LayoutRadarSettings = {
  minimumWidth: 320,
  maximumWidth: 1440,
  viewportHeight: 900,
  precision: 'balanced',
  theme: 'system',
  freezeMotion: true,
  waitForFonts: true,
  keepScanWindowOpen: false,
};
