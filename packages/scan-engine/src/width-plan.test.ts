import { describe, expect, it } from 'vitest';

import { buildWidthPlan } from './width-plan';

describe('width plan', () => {
  it('uses the balanced step and always includes the maximum', () => {
    expect(buildWidthPlan({ minimumWidth: 320, maximumWidth: 341, precision: 'balanced' })).toEqual(
      [320, 328, 336, 341],
    );
  });

  it('uses precise two-pixel sampling', () => {
    expect(buildWidthPlan({ minimumWidth: 320, maximumWidth: 324, precision: 'precise' })).toEqual([
      320, 322, 324,
    ]);
  });
});
