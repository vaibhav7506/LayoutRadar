import { describe, expect, it } from 'vitest';

import { transitionScanStatus } from './lifecycle';

describe('scan lifecycle', () => {
  it('supports prepare, pause, resume, and completion', () => {
    expect(transitionScanStatus('preparing', 'prepared')).toBe('running');
    expect(transitionScanStatus('running', 'pause')).toBe('paused');
    expect(transitionScanStatus('paused', 'resume')).toBe('running');
    expect(transitionScanStatus('running', 'complete')).toBe('completed');
  });

  it('rejects impossible transitions', () => {
    expect(() => transitionScanStatus('completed', 'resume')).toThrow('Invalid scan transition');
  });
});
