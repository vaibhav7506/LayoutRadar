import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  acknowledgeContentReady,
  cancelContentReady,
  expectContentReady,
} from './content-readiness';

const sessionId = 'a9fdbf28-b66e-4f5d-9272-f09c9de9a09e';
const requestId = 'd8803c78-8031-4b1a-a7b2-22973ca841eb';

afterEach(() => {
  cancelContentReady(sessionId);
  vi.useRealTimers();
});

describe('content readiness handshake', () => {
  it('accepts readiness only from the expected scan tab', async () => {
    const ready = expectContentReady(sessionId, 42);
    const response = acknowledgeContentReady(
      {
        type: 'SCAN_CONTENT_READY',
        requestId,
        payload: {
          sessionId,
          tabId: 42,
          url: 'http://localhost:5173/',
          readyState: 'interactive',
        },
      },
      { tab: { id: 42 } as chrome.tabs.Tab },
    );

    await expect(ready).resolves.toBeUndefined();
    expect(response.type).toBe('SCAN_CONTENT_READY_ACKNOWLEDGED');
  });

  it('rejects a spoofed sender tab without resolving the expectation', () => {
    const ready = expectContentReady(sessionId, 42);
    void ready.catch(() => undefined);
    expect(() =>
      acknowledgeContentReady(
        {
          type: 'SCAN_CONTENT_READY',
          requestId,
          payload: {
            sessionId,
            tabId: 42,
            url: 'http://localhost:5173/',
            readyState: 'complete',
          },
        },
        { tab: { id: 99 } as chrome.tabs.Tab },
      ),
    ).toThrow(/did not match/);
  });

  it('fails with a typed error when readiness never arrives', async () => {
    vi.useFakeTimers();
    const ready = expectContentReady(sessionId, 42, 100);
    const assertion = expect(ready).rejects.toMatchObject({
      code: 'CONTENT_SCRIPT_UNAVAILABLE',
      retryable: true,
    });
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
  });
});
