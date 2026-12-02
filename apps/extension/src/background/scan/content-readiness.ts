import type { ExtensionMessage } from '@layoutradar/shared-types';

import { ScanCoordinatorError } from './scan-error';

interface PendingReady {
  tabId: number;
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, PendingReady>();

export function expectContentReady(sessionId: string, tabId: number, timeoutMs = 5_000) {
  cancelContentReady(sessionId);
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(sessionId);
      reject(
        new ScanCoordinatorError(
          'CONTENT_SCRIPT_UNAVAILABLE',
          'Timed out waiting for the LayoutRadar content script readiness handshake.',
          true,
        ),
      );
    }, timeoutMs);
    pending.set(sessionId, { tabId, resolve, reject, timer });
  });
}

export function acknowledgeContentReady(
  message: Extract<ExtensionMessage, { type: 'SCAN_CONTENT_READY' }>,
  sender: chrome.runtime.MessageSender,
): ExtensionMessage {
  const expected = pending.get(message.payload.sessionId);
  const senderTabId = sender.tab?.id;
  if (
    expected === undefined ||
    senderTabId === undefined ||
    senderTabId !== expected.tabId ||
    message.payload.tabId !== expected.tabId
  ) {
    console.warn('[LayoutRadar scan]', {
      state: 'WAITING_FOR_CONTENT_READY',
      sessionId: message.payload.sessionId,
      expectedTabId: expected?.tabId,
      receivedTabId: message.payload.tabId,
      senderTabId,
      reason: 'readiness identity mismatch',
    });
    throw new ScanCoordinatorError(
      'CONTENT_SCRIPT_UNAVAILABLE',
      'The content-script readiness message did not match the active scan tab.',
      true,
    );
  }
  clearTimeout(expected.timer);
  pending.delete(message.payload.sessionId);
  expected.resolve();
  return {
    type: 'SCAN_CONTENT_READY_ACKNOWLEDGED',
    requestId: message.requestId,
    payload: { sessionId: message.payload.sessionId },
  };
}

export function cancelContentReady(sessionId: string): void {
  const expected = pending.get(sessionId);
  if (expected === undefined) return;
  clearTimeout(expected.timer);
  pending.delete(sessionId);
  expected.reject(new Error('Content readiness wait was cancelled.'));
}
