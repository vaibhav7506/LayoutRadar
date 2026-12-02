import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, settingsSchema } from './settings';

describe('settings validation', () => {
  it('accepts the product defaults', () => {
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it('requires an ordered viewport range', () => {
    expect(
      settingsSchema.safeParse({ ...DEFAULT_SETTINGS, minimumWidth: 900, maximumWidth: 800 })
        .success,
    ).toBe(false);
  });
});
