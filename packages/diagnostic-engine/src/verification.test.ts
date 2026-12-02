import { describe, expect, it } from 'vitest';
import type { VerificationTarget } from '@layoutradar/shared-types';

import { classifyVerification } from './verification';

const target: VerificationTarget = {
  verificationId: '11111111-1111-4111-8111-111111111111',
  scanSessionId: '22222222-2222-4222-8222-222222222222',
  groupKey: 'fixed:#target',
  sourceUrl: 'https://example.com/fixture',
  type: 'fixed-width-constraint',
  element: {
    primarySelector: '#target',
    fallbackSelectors: ['.target'],
    tagName: 'div',
    classes: ['target'],
    ancestrySignature: 'body>main',
  },
  originalRanges: [
    { startWidth: 639, endWidth: 700, firstFailingWidth: 639, lastWorkingWidth: 638 },
  ],
  originalAmount: 80,
  viewportHeight: 900,
  freezeMotion: true,
  waitForFonts: true,
  buffer: 16,
};

const verify = (
  afterRanges: VerificationTarget['originalRanges'],
  afterAmount?: number,
  relatedFailureFound = false,
) =>
  classifyVerification({
    target,
    afterRanges,
    ...(afterAmount === undefined ? {} : { afterAmount }),
    relatedFailureFound,
    testedWidthCount: 18,
    verificationMinimumWidth: 622,
    verificationMaximumWidth: 716,
    completedAt: '2026-08-02T00:00:00.000Z',
  });

describe('verification classification', () => {
  it('marks a removed fixture failure fixed', () => expect(verify([]).status).toBe('fixed'));
  it('marks a narrower and smaller failure improved', () =>
    expect(
      verify(
        [{ startWidth: 650, endWidth: 680, firstFailingWidth: 650, lastWorkingWidth: 649 }],
        30,
      ).status,
    ).toBe('improved'));
  it('marks a materially unchanged failure still failing', () =>
    expect(verify(target.originalRanges, 79).status).toBe('still-failing'));
  it('marks a wider failure regressed', () =>
    expect(
      verify(
        [{ startWidth: 630, endWidth: 710, firstFailingWidth: 630, lastWorkingWidth: 629 }],
        100,
      ).status,
    ).toBe('regressed'));
  it('marks a replacement failure changed', () =>
    expect(verify([], undefined, true).status).toBe('changed'));
});
