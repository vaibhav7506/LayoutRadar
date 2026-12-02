import { describe, expect, it } from 'vitest';

import { calculateOverflowRegion } from './overlay';

describe('overlay geometry', () => {
  it('isolates the region extending beyond the parent and viewport boundary', () => {
    expect(
      calculateOverflowRegion(
        { x: 10, y: 20, left: 10, top: 20, right: 380, bottom: 60, width: 370, height: 40 },
        { x: 0, y: 0, left: 0, top: 0, right: 300, bottom: 100, width: 300, height: 100 },
        320,
      ),
    ).toEqual({
      x: 300,
      y: 20,
      left: 300,
      top: 20,
      right: 380,
      bottom: 60,
      width: 80,
      height: 40,
    });
  });

  it('does not paint a false overflow region', () => {
    expect(
      calculateOverflowRegion(
        { x: 0, y: 0, left: 0, top: 0, right: 299, bottom: 40, width: 299, height: 40 },
        undefined,
        320,
      ),
    ).toBeUndefined();
  });
});
