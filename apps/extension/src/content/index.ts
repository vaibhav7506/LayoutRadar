import {
  parseExtensionMessage,
  type ExtensionMessage,
  type ScanBudget,
} from '@layoutradar/shared-types';

import { collectLayoutSnapshot } from './snapshot/collector';
import { removeOverlay, renderOverlay } from './overlay';

declare global {
  var __layoutRadarContentReady: boolean | undefined;
}

interface ScannerSession {
  id: string;
  freezeMotion: boolean;
  waitForFonts: boolean;
  settleTimeoutMs: number;
  budget: ScanBudget;
  diagnosticStyle?: HTMLStyleElement;
}

let activeSession: ScannerSession | undefined;

if (globalThis.__layoutRadarContentReady !== true) {
  globalThis.__layoutRadarContentReady = true;

  chrome.runtime.onMessage.addListener((rawMessage: unknown, _sender, sendResponse) => {
    let message: ExtensionMessage;
    try {
      message = parseExtensionMessage(rawMessage);
    } catch {
      return false;
    }

    if (message.type === 'PING_REQUESTED') {
      sendResponse({
        type: 'PING_RESPONDED',
        requestId: message.requestId,
        payload: pageDimensions(),
      } satisfies ExtensionMessage);
      return true;
    }

    if (message.type === 'SCAN_PREPARE_REQUESTED') {
      void announceReady(message.payload.sessionId, message.payload.scanTabId)
        .then(() => prepare(message.payload))
        .then(() =>
          sendResponse({
            type: 'SCAN_PREPARED',
            requestId: message.requestId,
            payload: { sessionId: message.payload.sessionId },
          } satisfies ExtensionMessage),
        )
        .catch((error: unknown) =>
          sendResponse(
            contentProtocolError(message.requestId, error, 'CONTENT_SCRIPT_UNAVAILABLE'),
          ),
        );
      return true;
    }

    if (message.type === 'SCAN_MEASURE_REQUESTED') {
      void measure(message.payload.sessionId, message.payload.targetWidth)
        .then((capture) =>
          sendResponse({
            type: 'WIDTH_MEASURED',
            requestId: message.requestId,
            payload: { sessionId: message.payload.sessionId, ...capture },
          } satisfies ExtensionMessage),
        )
        .catch((error: unknown) =>
          sendResponse(contentProtocolError(message.requestId, error, 'SNAPSHOT_INVALID')),
        );
      return true;
    }

    if (message.type === 'SCAN_CLEANUP_REQUESTED') {
      cleanup(message.payload.sessionId);
      sendResponse({
        type: 'SCAN_CLEANED',
        requestId: message.requestId,
        payload: { sessionId: message.payload.sessionId },
      } satisfies ExtensionMessage);
      return true;
    }

    if (message.type === 'OVERLAY_RENDER_REQUESTED') {
      void nextFrames(2).then(() => {
        renderOverlay(message.payload);
        sendResponse({
          type: 'OVERLAY_RENDERED',
          requestId: message.requestId,
          payload: {
            sessionId: message.payload.sessionId,
            viewportWidth: document.documentElement.clientWidth,
            viewportHeight: document.documentElement.clientHeight,
          },
        } satisfies ExtensionMessage);
      });
      return true;
    }

    if (message.type === 'OVERLAY_CLOSE_REQUESTED') {
      removeOverlay();
      sendResponse({
        type: 'OVERLAY_CLOSED',
        requestId: message.requestId,
        payload: { sessionId: message.payload.sessionId },
      } satisfies ExtensionMessage);
      return true;
    }

    return false;
  });
}

async function prepare(options: {
  sessionId: string;
  scanTabId: number;
  freezeMotion: boolean;
  waitForFonts: boolean;
  settleTimeoutMs: number;
  budget: ScanBudget;
}): Promise<void> {
  if (activeSession !== undefined) cleanup(activeSession.id);

  activeSession = {
    id: options.sessionId,
    freezeMotion: options.freezeMotion,
    waitForFonts: options.waitForFonts,
    settleTimeoutMs: options.settleTimeoutMs,
    budget: options.budget,
  };

  const style = document.createElement('style');
  style.dataset.layoutradarDiagnostic = options.sessionId;
  style.textContent = options.freezeMotion
    ? `
      *, *::before, *::after {
        animation-play-state: paused !important;
        transition-duration: 0s !important;
        scroll-behavior: auto !important;
      }
    `
    : `
      *, *::before, *::after {
        scroll-behavior: auto !important;
      }
    `;
  (document.head ?? document.documentElement).append(style);
  activeSession.diagnosticStyle = style;

  if (await settlePage(activeSession)) {
    throw new PageSettleError('The page did not become stable within the configured timeout.');
  }
}

async function announceReady(sessionId: string, tabId: number): Promise<void> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'SCAN_CONTENT_READY',
    requestId,
    payload: {
      sessionId,
      tabId,
      url: location.href.slice(0, 4096),
      readyState: document.readyState,
    },
  } satisfies ExtensionMessage);
  const response = parseExtensionMessage(raw);
  if (
    response.type !== 'SCAN_CONTENT_READY_ACKNOWLEDGED' ||
    response.requestId !== requestId ||
    response.payload.sessionId !== sessionId
  ) {
    throw new Error('The scan background did not acknowledge content readiness.');
  }
}

async function measure(sessionId: string, targetWidth: number) {
  const session = requireSession(sessionId);
  const startedAt = performance.now();
  const settleTimedOut = await settlePage(session);
  if (settleTimedOut) {
    throw new PageSettleError(
      `The page did not settle before measuring the ${targetWidth} px viewport.`,
    );
  }
  const root = document.documentElement;
  const snapshot = collectLayoutSnapshot(sessionId, session.budget);

  return {
    measurement: {
      targetWidth,
      viewportWidth: root.clientWidth,
      viewportHeight: root.clientHeight,
      documentScrollWidth: root.scrollWidth,
      documentScrollHeight: root.scrollHeight,
      settleDurationMs: Math.round((performance.now() - startedAt) * 10) / 10,
      settleTimedOut,
      snapshotElementCount: snapshot.elements.length,
      candidateElementCount: snapshot.candidateElementCount,
      sampled: snapshot.sampled,
      outerWidth: Math.max(0, Math.round(window.outerWidth)),
      outerHeight: Math.max(0, Math.round(window.outerHeight)),
    },
    snapshot,
  };
}

class PageSettleError extends Error {}

function contentProtocolError(
  requestId: string,
  error: unknown,
  fallbackCode: 'CONTENT_SCRIPT_UNAVAILABLE' | 'SNAPSHOT_INVALID',
): ExtensionMessage {
  const settleFailure = error instanceof PageSettleError;
  return {
    type: 'PROTOCOL_ERROR',
    requestId,
    payload: {
      code: settleFailure ? 'PAGE_SETTLE_TIMEOUT' : fallbackCode,
      message:
        error instanceof Error
          ? error.message.slice(0, 300)
          : 'The scan page could not complete the requested operation.',
      retryable: true,
    },
  };
}

function cleanup(sessionId: string): void {
  if (activeSession?.id !== sessionId) return;
  activeSession.diagnosticStyle?.remove();
  activeSession = undefined;
}

function requireSession(sessionId: string): ScannerSession {
  if (activeSession?.id !== sessionId) throw new Error('Unknown LayoutRadar scan session.');
  return activeSession;
}

async function settlePage(session: ScannerSession): Promise<boolean> {
  const deadline = performance.now() + session.settleTimeoutMs;
  if (document.readyState === 'loading' && !(await waitForDomReady(deadline))) return true;
  await nextFrames(2);

  if (session.waitForFonts && document.fonts.status !== 'loaded') {
    if (
      !(await withinDeadline(
        document.fonts.ready.then(() => undefined),
        deadline,
      ))
    )
      return true;
  }

  if (!(await waitForImages(deadline))) return true;
  if (!(await waitForMutationQuietPeriod(deadline))) return true;
  await nextFrames(1);
  return performance.now() > deadline;
}

async function waitForImages(deadline: number): Promise<boolean> {
  const images = [...document.images].filter((image) => !isExcludedNode(image));
  const individualDeadline = Math.min(deadline, performance.now() + 500);
  return withinDeadline(
    Promise.all(
      images.map(async (image) => {
        if (image.complete) return;
        await Promise.race([
          new Promise<void>((resolve) => {
            image.addEventListener('load', () => resolve(), { once: true });
            image.addEventListener('error', () => resolve(), { once: true });
          }),
          delay(remaining(individualDeadline)),
        ]);
      }),
    ).then(() => undefined),
    deadline,
  );
}

async function waitForMutationQuietPeriod(deadline: number): Promise<boolean> {
  const quietMs = 300;
  return new Promise<boolean>((resolve) => {
    let quietTimer = 0;
    const maxTimer = window.setTimeout(() => finish(false), remaining(deadline));
    const observer = new MutationObserver((records) => {
      if (records.some((record) => !isExcludedNode(record.target))) scheduleQuiet();
    });

    const finish = (settled: boolean) => {
      window.clearTimeout(quietTimer);
      window.clearTimeout(maxTimer);
      observer.disconnect();
      resolve(settled);
    };
    const scheduleQuiet = () => {
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(() => finish(true), quietMs);
    };

    observer.observe(document.documentElement, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    scheduleQuiet();
  });
}

async function waitForDomReady(deadline: number): Promise<boolean> {
  return withinDeadline(
    new Promise<void>((resolve) =>
      document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
    ),
    deadline,
  );
}

function isExcludedNode(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return (
    element?.closest(
      '#__layoutradar-overlay-host,[data-layoutradar-diagnostic],[data-layoutradar-devtool],plasmo-csui,plasmo-csui-root,#plasmo-shadow-container',
    ) !== null
  );
}

async function withinDeadline(promise: Promise<void>, deadline: number): Promise<boolean> {
  return Promise.race([promise.then(() => true), delay(remaining(deadline)).then(() => false)]);
}

function remaining(deadline: number): number {
  return Math.max(0, Math.ceil(deadline - performance.now()));
}

function nextFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const advance = (remainingFrames: number) => {
      if (remainingFrames === 0) resolve();
      else requestAnimationFrame(() => advance(remainingFrames - 1));
    };
    advance(count);
  });
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function pageDimensions() {
  return {
    title: document.title.slice(0, 200),
    url: location.href.slice(0, 4096),
    viewportWidth: document.documentElement.clientWidth,
    viewportHeight: document.documentElement.clientHeight,
  };
}
