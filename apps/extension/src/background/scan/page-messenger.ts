import {
  parseExtensionMessage,
  type ExtensionMessage,
  type LayoutSnapshot,
  type ScanBudget,
  type ScanMeasurement,
} from '@layoutradar/shared-types';

import { ScanCoordinatorError } from './scan-error';
import { cancelContentReady, expectContentReady } from './content-readiness';

export type PreparationState =
  'INJECTING_CONTENT_SCRIPT' | 'WAITING_FOR_CONTENT_READY' | 'WAITING_FOR_PAGE_SETTLE';

export async function prepareScanner(
  tabId: number,
  sessionId: string,
  options: {
    freezeMotion: boolean;
    waitForFonts: boolean;
    settleTimeoutMs: number;
    budget: ScanBudget;
    onState?: (state: PreparationState) => void | Promise<void>;
  },
): Promise<void> {
  const { onState, ...preparation } = options;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await onState?.('INJECTING_CONTENT_SCRIPT');
      await withTimeout(
        chrome.scripting.executeScript({ target: { tabId }, files: ['assets/content.js'] }),
        5_000,
        'Content-script injection timed out.',
      );
      const ready = expectContentReady(sessionId, tabId);
      await onState?.('WAITING_FOR_CONTENT_READY');
      const responsePromise = sendValidated(
        tabId,
        {
          type: 'SCAN_PREPARE_REQUESTED',
          requestId: crypto.randomUUID(),
          payload: { sessionId, scanTabId: tabId, ...preparation },
        },
        preparation.settleTimeoutMs + 2_000,
        'PAGE_SETTLE_TIMEOUT',
      );
      void responsePromise.catch(() => undefined);
      await Promise.race([ready, responsePromise.then(() => undefined)]);
      await onState?.('WAITING_FOR_PAGE_SETTLE');
      const response = await responsePromise;
      if (response.type === 'PROTOCOL_ERROR') {
        throw scanProtocolError(response);
      }
      if (response.type !== 'SCAN_PREPARED' || response.payload.sessionId !== sessionId) {
        throw new Error('The scan preparation response did not match the active session.');
      }
      return;
    } catch (error: unknown) {
      lastError = error;
      cancelContentReady(sessionId);
      if (error instanceof ScanCoordinatorError && error.code !== 'CONTENT_SCRIPT_UNAVAILABLE') {
        throw error;
      }
    }
  }
  if (lastError instanceof ScanCoordinatorError) throw lastError;
  throw new ScanCoordinatorError(
    'CONTENT_SCRIPT_UNAVAILABLE',
    lastError instanceof Error
      ? `The scan page scanner was unavailable after one retry: ${lastError.message}`
      : 'The scan page scanner was unavailable after one retry.',
    true,
  );
}

export async function measurePage(
  tabId: number,
  sessionId: string,
  targetWidth: number,
): Promise<{ measurement: ScanMeasurement; snapshot: LayoutSnapshot }> {
  const response = await sendValidated(
    tabId,
    {
      type: 'SCAN_MEASURE_REQUESTED',
      requestId: crypto.randomUUID(),
      payload: { sessionId, targetWidth },
    },
    20_000,
    'SNAPSHOT_INVALID',
  );
  if (response.type === 'PROTOCOL_ERROR') {
    throw scanProtocolError(response);
  }
  if (response.type !== 'WIDTH_MEASURED' || response.payload.sessionId !== sessionId) {
    throw new ScanCoordinatorError(
      'SNAPSHOT_INVALID',
      'The scan window returned an invalid width measurement.',
      true,
    );
  }
  return response.payload;
}

function scanProtocolError(
  response: Extract<ExtensionMessage, { type: 'PROTOCOL_ERROR' }>,
): ScanCoordinatorError {
  return new ScanCoordinatorError(
    response.payload.code === 'INVALID_MESSAGE'
      ? 'CONTENT_SCRIPT_UNAVAILABLE'
      : response.payload.code,
    response.payload.message,
    response.payload.retryable,
  );
}

export async function cleanupScanner(tabId: number, sessionId: string): Promise<void> {
  try {
    await sendValidated(tabId, {
      type: 'SCAN_CLEANUP_REQUESTED',
      requestId: crypto.randomUUID(),
      payload: { sessionId },
    });
  } catch {
    // The tab may already be gone. All injected resources disappear with its document.
  }
}

async function sendValidated(
  tabId: number,
  message: ExtensionMessage,
  timeoutMs = 5_000,
  timeoutCode:
    | 'CONTENT_SCRIPT_UNAVAILABLE'
    | 'PAGE_SETTLE_TIMEOUT'
    | 'SNAPSHOT_INVALID' = 'CONTENT_SCRIPT_UNAVAILABLE',
): Promise<ExtensionMessage> {
  try {
    const raw: unknown = await withTimeout(
      chrome.tabs.sendMessage(tabId, message),
      timeoutMs,
      `${message.type} acknowledgement timed out.`,
    );
    const response = parseExtensionMessage(raw);
    if (
      'requestId' in response &&
      'requestId' in message &&
      response.requestId !== message.requestId
    ) {
      throw new Error('The scanner response did not match its request.');
    }
    return response;
  } catch (error: unknown) {
    if (error instanceof ScanCoordinatorError) throw error;
    throw new ScanCoordinatorError(
      error instanceof MessageTimeoutError ? timeoutCode : 'CONTENT_SCRIPT_UNAVAILABLE',
      error instanceof Error
        ? `LayoutRadar lost contact with the scan page: ${error.message}`
        : 'LayoutRadar lost contact with the scan page.',
      true,
    );
  }
}

class MessageTimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new MessageTimeoutError(message)), timeoutMs);
    void promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error('The browser operation failed.'));
      },
    );
  });
}
