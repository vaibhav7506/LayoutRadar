import { describe, expect, it } from 'vitest';

import {
  buildElementFingerprint,
  escapeCssIdentifier,
  fingerprintSimilarity,
  textSignature,
} from './fingerprint';

const base = {
  tagName: 'BUTTON',
  id: 'save:button',
  classes: ['button', 'primary', 'css-a123456'],
  role: 'button',
  accessibleName: 'Save changes',
  ancestrySignature: 'main>form>button',
  siblingIndex: 0,
};

describe('element fingerprints', () => {
  it('prefers stable IDs and filters generated classes', () => {
    const fingerprint = buildElementFingerprint(base);
    expect(fingerprint.primarySelector).toBe('#save\\3a button');
    expect(fingerprint.classes).toEqual(['button', 'primary']);
  });

  it('reconnects rerendered elements using multiple identity signals', () => {
    const left = buildElementFingerprint({ ...base, id: undefined, textSignature: 't12-abc' });
    const right = buildElementFingerprint({ ...base, id: undefined, textSignature: 't12-abc' });
    expect(fingerprintSimilarity(left, right)).toBeGreaterThanOrEqual(0.8);
  });

  it('creates private, stable text hashes and escaped selectors', () => {
    expect(textSignature('  Save   changes ')).toBe(textSignature('Save changes'));
    expect(textSignature('Save changes')).not.toContain('Save');
    expect(escapeCssIdentifier('12:item')).toBe('\\31 2\\3a item');
  });
});
