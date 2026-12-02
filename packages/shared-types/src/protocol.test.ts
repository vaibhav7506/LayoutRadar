import { describe, expect, it } from 'vitest';

import { parseExtensionMessage } from './protocol';
import { overlayModeSchema } from './overlay';

describe('extension message validation', () => {
  it('accepts a valid ping request', () => {
    const request = {
      type: 'PING_REQUESTED',
      requestId: 'd8803c78-8031-4b1a-a7b2-22973ca841eb',
    };

    expect(parseExtensionMessage(request)).toEqual(request);
  });

  it('rejects unknown message types', () => {
    expect(() =>
      parseExtensionMessage({
        type: 'RUN_PAGE_CODE',
        requestId: 'd8803c78-8031-4b1a-a7b2-22973ca841eb',
      }),
    ).toThrow();
  });

  it('rejects malformed identifiers', () => {
    expect(() =>
      parseExtensionMessage({ type: 'PING_REQUESTED', requestId: 'not-a-uuid' }),
    ).toThrow();
  });

  it('accepts a bounded scan start command', () => {
    const command = {
      type: 'SCAN_START_REQUESTED',
      requestId: 'd8803c78-8031-4b1a-a7b2-22973ca841eb',
      payload: {
        sessionId: 'a9fdbf28-b66e-4f5d-9272-f09c9de9a09e',
        sourceTabId: 42,
        sourceUrl: 'http://localhost:5173/pricing',
        configuration: {
          minimumWidth: 320,
          maximumWidth: 1440,
          viewportHeight: 900,
          precision: 'balanced',
          freezeMotion: true,
          waitForFonts: true,
          keepScanWindowOpen: false,
          settleTimeoutMs: 3_000,
        },
      },
    };

    expect(parseExtensionMessage(command)).toEqual(command);
  });

  it('rejects a scan with an inverted viewport range', () => {
    expect(() =>
      parseExtensionMessage({
        type: 'SCAN_START_REQUESTED',
        requestId: 'd8803c78-8031-4b1a-a7b2-22973ca841eb',
        payload: {
          sessionId: 'a9fdbf28-b66e-4f5d-9272-f09c9de9a09e',
          sourceTabId: 42,
          sourceUrl: 'https://example.com',
          configuration: {
            minimumWidth: 900,
            maximumWidth: 320,
            viewportHeight: 900,
            precision: 'fast',
            freezeMotion: false,
            waitForFonts: false,
            keepScanWindowOpen: false,
            settleTimeoutMs: 3_000,
          },
        },
      }),
    ).toThrow();
  });

  it('accepts only supported visual comparison modes', () => {
    expect(overlayModeSchema.parse('overlay')).toBe('overlay');
    expect(overlayModeSchema.parse('side-by-side')).toBe('side-by-side');
    expect(overlayModeSchema.parse('flicker')).toBe('flicker');
    expect(() => overlayModeSchema.parse('page-rewrite')).toThrow();
  });

  it('accepts a bounded content-script readiness handshake', () => {
    const ready = {
      type: 'SCAN_CONTENT_READY',
      requestId: 'd8803c78-8031-4b1a-a7b2-22973ca841eb',
      payload: {
        sessionId: 'a9fdbf28-b66e-4f5d-9272-f09c9de9a09e',
        tabId: 42,
        url: 'http://localhost:5173/',
        readyState: 'interactive',
      },
    };
    expect(parseExtensionMessage(ready)).toEqual(ready);
  });
});
