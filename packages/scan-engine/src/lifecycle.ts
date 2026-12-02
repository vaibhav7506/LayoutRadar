import type { ScanStatus } from '@layoutradar/shared-types';

export type ScanLifecycleEvent =
  'prepared' | 'pause' | 'resume' | 'cancel' | 'cancelled' | 'complete' | 'fail';

const TRANSITIONS: Readonly<Record<ScanStatus, Partial<Record<ScanLifecycleEvent, ScanStatus>>>> = {
  preparing: { prepared: 'running', cancel: 'cancelling', fail: 'failed' },
  running: { pause: 'paused', cancel: 'cancelling', complete: 'completed', fail: 'failed' },
  paused: { resume: 'running', cancel: 'cancelling', fail: 'failed' },
  cancelling: { cancelled: 'cancelled', fail: 'failed' },
  completed: {},
  cancelled: {},
  failed: {},
};

export function transitionScanStatus(current: ScanStatus, event: ScanLifecycleEvent): ScanStatus {
  const next = TRANSITIONS[current][event];
  if (next === undefined) throw new Error(`Invalid scan transition: ${current} -> ${event}`);
  return next;
}
