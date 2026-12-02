import { describe, expect, it } from 'vitest';

import { budgetForScan } from './budget';

const configuration = {
  minimumWidth: 320,
  maximumWidth: 1440,
  viewportHeight: 900,
  precision: 'balanced' as const,
  freezeMotion: true,
  waitForFonts: true,
  keepScanWindowOpen: false,
  settleTimeoutMs: 3_000,
};

describe('scan budgets', () => {
  it('reduces per-width retention for precise scans', () => {
    expect(
      budgetForScan({ ...configuration, precision: 'precise' }).maxElementsPerWidth,
    ).toBeLessThan(budgetForScan({ ...configuration, precision: 'fast' }).maxElementsPerWidth);
  });
});
