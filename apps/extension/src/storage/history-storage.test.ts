import { describe, expect, it, vi } from 'vitest';
import type { ScanHistorySession } from '@layoutradar/shared-types';

import { boundHistorySessions, clearHistory, MAX_HISTORY_SESSIONS } from './history-storage';

function session(index: number): ScanHistorySession {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    status: 'completed',
    origin: 'https://example.com',
    route: `/route-${index}`,
    pageTitle: `Fixture ${index}`,
    startedAt: `2026-08-01T00:00:${String(index).padStart(2, '0')}.000Z`,
    completedAt: `2026-08-01T00:01:${String(index).padStart(2, '0')}.000Z`,
    configuration: {
      minimumWidth: 320,
      maximumWidth: 1_440,
      viewportHeight: 900,
      precision: 'balanced',
      freezeMotion: true,
      waitForFonts: true,
      keepScanWindowOpen: false,
      settleTimeoutMs: 3_000,
    },
    summary: {
      testedWidthCount: 12,
      issueCount: 0,
      criticalCount: 0,
      warningCount: 0,
      durationMs: 100,
    },
    issues: [],
  };
}

describe('history retention', () => {
  it('keeps the newest 20 sessions', () => {
    const bounded = boundHistorySessions(Array.from({ length: 25 }, (_, index) => session(index)));
    expect(bounded).toHaveLength(MAX_HISTORY_SESSIONS);
    expect(bounded[0]?.route).toBe('/route-24');
    expect(bounded.at(-1)?.route).toBe('/route-5');
  });

  it('drops oldest sessions until the byte budget is met', () => {
    expect(boundHistorySessions([session(1), session(2)], 700).length).toBeLessThan(2);
  });

  it('clears the dedicated local history key', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('chrome', { storage: { local: { remove } } });
    await clearHistory();
    expect(remove).toHaveBeenCalledWith('layoutradar.history.v1');
    vi.unstubAllGlobals();
  });
});
