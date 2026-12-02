import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InspectedPage, LayoutRadarSettings, ScanProgress } from '@layoutradar/shared-types';

import {
  diagnosticLog,
  downloadReport,
  historySessionFromScan,
  jsonReport,
  markdownReport,
} from './report';

afterEach(() => vi.unstubAllGlobals());

describe('sanitized scan reports', () => {
  it('omits page text, authored values, query strings, and fragments', () => {
    const page: InspectedPage = {
      tabId: 7,
      title: 'Fixture',
      url: 'https://example.com/account?token=SECRET_QUERY#SECRET_FRAGMENT',
      origin: 'https://example.com',
      availability: 'ready',
    };
    const settings: LayoutRadarSettings = {
      minimumWidth: 320,
      maximumWidth: 800,
      viewportHeight: 900,
      precision: 'balanced',
      freezeMotion: true,
      waitForFonts: true,
      keepScanWindowOpen: false,
      theme: 'system',
    };
    const progress = {
      sessionId: '11111111-1111-4111-8111-111111111111',
      status: 'completed',
      elapsedMs: 500,
      results: {
        testedWidthCount: 3,
        issueGroups: [
          {
            groupKey: 'overflow:#target',
            representative: {
              type: 'element-escape',
              title: 'Element escapes',
              severity: 'critical',
              confidence: 'high',
              amount: 20,
              element: { primarySelector: '#target', accessibleName: 'SECRET_PAGE_TEXT' },
            },
            ranges: [{ startWidth: 320, endWidth: 400, firstFailingWidth: 400 }],
            rootCauseCandidates: [
              {
                title: 'Fixed constraint',
                confidence: 'high',
                score: 90,
                suggestedInvestigation: 'Inspect width.',
                properties: [{ property: 'width', authoredRule: { value: 'SECRET_CSS_VALUE' } }],
              },
            ],
          },
        ],
      },
    } as unknown as ScanProgress;
    const session = historySessionFromScan(page, settings, progress, '2026-08-02T00:00:00.000Z');
    const combined = [jsonReport(session), markdownReport(session), diagnosticLog(session)].join(
      '\n',
    );
    expect(combined).not.toContain('SECRET_');
    expect(session.route).toBe('/account');
    expect(combined).toContain('#target');

    const click = vi.fn();
    const remove = vi.fn();
    const append = vi.fn();
    const revokeObjectURL = vi.fn();
    const anchor = { href: '', download: '', click, remove };
    vi.stubGlobal('document', { createElement: vi.fn(() => anchor), body: { append } });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:report'), revokeObjectURL });
    vi.stubGlobal('window', {
      setTimeout: (callback: () => void) => {
        callback();
        return 1;
      },
    });
    downloadReport(session, 'json');
    expect(append).toHaveBeenCalledWith(anchor);
    expect(click).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:report');
  });
});
