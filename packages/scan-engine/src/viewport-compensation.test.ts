import { describe, expect, it } from 'vitest';

import { compensateOuterSize } from './viewport-compensation';

describe('viewport compensation', () => {
  it('adds the measured browser chrome delta to the requested viewport', () => {
    expect(
      compensateOuterSize({
        targetViewportWidth: 823,
        targetViewportHeight: 900,
        currentViewportWidth: 800,
        currentViewportHeight: 812,
        currentOuterWidth: 816,
        currentOuterHeight: 900,
      }),
    ).toEqual({ width: 839, height: 988 });
  });

  it('respects Chrome minimum popup dimensions', () => {
    expect(
      compensateOuterSize({
        targetViewportWidth: 200,
        targetViewportHeight: 200,
        currentViewportWidth: 300,
        currentViewportHeight: 400,
        currentOuterWidth: 300,
        currentOuterHeight: 400,
      }),
    ).toEqual({ width: 240, height: 320 });
  });
});
