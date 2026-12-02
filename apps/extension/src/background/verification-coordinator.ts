import {
  boundaryProbe,
  budgetForScan,
  buildWidthPlan,
  compensateOuterSize,
  fingerprintSimilarity,
  groupFailureRanges,
  unresolvedBoundaryIntervals,
} from '@layoutradar/scan-engine';
import { classifyVerification, detectLayoutFailures } from '@layoutradar/diagnostic-engine';
import type {
  DetectedIssue,
  ExtensionMessage,
  LayoutSnapshot,
  VerificationProgress,
  VerificationTarget,
  VerifyIssueRequested,
} from '@layoutradar/shared-types';

import { cleanupScanner, measurePage, prepareScanner } from './scan/page-messenger';
import { ScanCoordinatorError, scanError } from './scan/scan-error';
import { createScanWindow, waitForTabComplete } from './scan/scan-window';
import { registerManagedWindow, unregisterManagedWindow } from './managed-windows';

interface VerificationCapture {
  width: number;
  matchingIssue?: DetectedIssue;
  relatedFailureFound: boolean;
}

type Emit = (message: ExtensionMessage) => Promise<void>;

export class VerificationCoordinator {
  private activeId: string | undefined;

  constructor(private readonly emit: Emit) {}

  async start(message: VerifyIssueRequested): Promise<ExtensionMessage> {
    if (this.activeId !== undefined) {
      throw new ScanCoordinatorError(
        'SCAN_ALREADY_RUNNING',
        'Another targeted verification is already running.',
        false,
      );
    }
    await requireOriginAccess(message.payload.sourceUrl);
    this.activeId = message.payload.verificationId;
    void this.execute(message.payload);
    return {
      type: 'VERIFY_ISSUE_ACCEPTED',
      requestId: message.requestId,
      payload: {
        verificationId: message.payload.verificationId,
        groupKey: message.payload.groupKey,
      },
    };
  }

  private async execute(target: VerificationTarget): Promise<void> {
    const emit = this.emit;
    let windowId: number | undefined;
    let tabId: number | undefined;
    try {
      const minimumWidth = Math.max(
        240,
        Math.min(...target.originalRanges.map(({ startWidth }) => startWidth)) - target.buffer,
      );
      const maximumWidth = Math.min(
        10_000,
        Math.max(...target.originalRanges.map(({ endWidth }) => endWidth)) + target.buffer,
      );
      const configuration = {
        minimumWidth,
        maximumWidth,
        viewportHeight: target.viewportHeight,
        precision: 'balanced' as const,
        freezeMotion: target.freezeMotion,
        waitForFonts: target.waitForFonts,
        keepScanWindowOpen: false,
        settleTimeoutMs: 3_000,
      };
      const coarseWidths = buildWidthPlan(configuration);
      const captures = new Map<number, VerificationCapture>();
      const created = await createScanWindow({
        sourceUrl: target.sourceUrl,
        minimumWidth,
        viewportHeight: target.viewportHeight,
      });
      windowId = created?.id;
      const tab =
        created.tabs?.[0] ??
        (windowId === undefined ? undefined : (await chrome.tabs.query({ windowId }))[0]);
      tabId = tab?.id;
      if (windowId === undefined || tabId === undefined) {
        throw new ScanCoordinatorError(
          'SCAN_WINDOW_BLOCKED',
          'Chrome could not create the targeted verification window.',
          true,
        );
      }
      await registerManagedWindow({ id: windowId, kind: 'verification' });
      await waitForTabComplete(tabId, new AbortController().signal);
      if ((await chrome.tabs.get(tabId)).url !== target.sourceUrl) {
        throw new ScanCoordinatorError(
          'PAGE_NAVIGATED',
          'The verification page redirected, so no result was recorded.',
          true,
        );
      }
      await prepareScanner(tabId, target.verificationId, {
        freezeMotion: target.freezeMotion,
        waitForFonts: target.waitForFonts,
        settleTimeoutMs: configuration.settleTimeoutMs,
        budget: budgetForScan(configuration),
      });

      for (const width of coarseWidths) {
        await capture(width);
      }
      while (true) {
        const unresolved = unresolvedBoundaryIntervals(observations(captures));
        const next = unresolved[0];
        if (next === undefined) break;
        await capture(boundaryProbe(next));
      }

      const afterRanges = groupFailureRanges('target', observations(captures)).map(
        ({ startWidth, endWidth, firstFailingWidth, lastWorkingWidth }) => ({
          startWidth,
          endWidth,
          firstFailingWidth,
          ...(lastWorkingWidth === undefined ? {} : { lastWorkingWidth }),
        }),
      );
      const amounts = [...captures.values()].flatMap(({ matchingIssue }) =>
        matchingIssue?.amount === undefined ? [] : [matchingIssue.amount],
      );
      const result = classifyVerification({
        target,
        afterRanges,
        ...(amounts.length === 0 ? {} : { afterAmount: Math.max(...amounts) }),
        relatedFailureFound: [...captures.values()].some(
          ({ relatedFailureFound }) => relatedFailureFound,
        ),
        testedWidthCount: captures.size,
        verificationMinimumWidth: minimumWidth,
        verificationMaximumWidth: maximumWidth,
      });
      await this.emit({ type: 'ISSUE_VERIFICATION_COMPLETED', payload: result });

      async function capture(width: number): Promise<void> {
        if (captures.has(width) || tabId === undefined || windowId === undefined) return;
        await emitProgress(target, captures.size, coarseWidths.length, width);
        const snapshot = await measureAtWidth(
          tabId,
          windowId,
          target.verificationId,
          width,
          target.viewportHeight,
        );
        captures.set(width, classifyCapture(snapshot, target, width));
      }

      async function emitProgress(
        activeTarget: VerificationTarget,
        testedWidthCount: number,
        coarseCount: number,
        currentWidth: number,
      ): Promise<void> {
        const progress: VerificationProgress = {
          verificationId: activeTarget.verificationId,
          groupKey: activeTarget.groupKey,
          currentWidth,
          testedWidthCount,
          percentage: Math.min(99, Math.round((testedWidthCount / coarseCount) * 80)),
        };
        await emit({ type: 'VERIFICATION_PROGRESS_UPDATED', payload: progress });
      }
    } catch (error: unknown) {
      const failure = scanError(error);
      await this.emit({
        type: 'ISSUE_VERIFICATION_FAILED',
        payload: {
          verificationId: target.verificationId,
          groupKey: target.groupKey,
          message: failure.message,
        },
      });
    } finally {
      if (tabId !== undefined) await cleanupScanner(tabId, target.verificationId);
      if (windowId !== undefined) {
        try {
          await chrome.windows.remove(windowId);
        } catch {
          // The user may have closed the verification window.
        }
        await unregisterManagedWindow(windowId);
      }
      if (this.activeId === target.verificationId) this.activeId = undefined;
    }
  }
}

function observations(captures: Map<number, VerificationCapture>) {
  return [...captures.values()].map((capture) => ({
    width: capture.width,
    issues:
      capture.matchingIssue === undefined
        ? []
        : [{ issueKey: 'target', severity: capture.matchingIssue.severity }],
  }));
}

function classifyCapture(
  snapshot: LayoutSnapshot,
  target: VerificationTarget,
  requestedWidth: number,
): VerificationCapture {
  const issues = detectLayoutFailures(snapshot);
  const similarity = (issue: DetectedIssue) => fingerprintSimilarity(issue.element, target.element);
  const matchingIssue = issues
    .filter((issue) => issue.type === target.type && similarity(issue) >= 0.6)
    .sort((left, right) => similarity(right) - similarity(left))[0];
  return {
    width: requestedWidth,
    ...(matchingIssue === undefined ? {} : { matchingIssue }),
    relatedFailureFound: issues.some(
      (issue) => issue.type !== target.type && similarity(issue) >= 0.6,
    ),
  };
}

async function measureAtWidth(
  tabId: number,
  windowId: number,
  sessionId: string,
  targetWidth: number,
  targetHeight: number,
): Promise<LayoutSnapshot> {
  let windowInfo = await chrome.windows.get(windowId);
  let viewportWidth = windowInfo.width ?? targetWidth + 24;
  let viewportHeight = windowInfo.height ?? targetHeight + 96;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const outerWidth = windowInfo.width ?? targetWidth + 24;
    const outerHeight = windowInfo.height ?? targetHeight + 96;
    await chrome.windows.update(
      windowId,
      compensateOuterSize({
        targetViewportWidth: targetWidth,
        targetViewportHeight: targetHeight,
        currentViewportWidth: viewportWidth,
        currentViewportHeight: viewportHeight,
        currentOuterWidth: outerWidth,
        currentOuterHeight: outerHeight,
      }),
    );
    const capture = await measurePage(tabId, sessionId, targetWidth);
    viewportWidth = capture.measurement.viewportWidth;
    viewportHeight = capture.measurement.viewportHeight;
    if (
      Math.abs(viewportWidth - targetWidth) <= 1 &&
      Math.abs(viewportHeight - targetHeight) <= 1
    ) {
      return capture.snapshot;
    }
    windowInfo = await chrome.windows.get(windowId);
  }
  throw new ScanCoordinatorError(
    'SNAPSHOT_INVALID',
    `Chrome could not establish the ${targetWidth} px verification viewport.`,
    true,
  );
}

async function requireOriginAccess(sourceUrl: string): Promise<void> {
  const url = new URL(sourceUrl);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ScanCoordinatorError(
      'PAGE_NOT_ACCESSIBLE',
      'Only normal HTTP and HTTPS pages can be verified.',
      false,
    );
  }
  if (!(await chrome.permissions.contains({ origins: [`${url.origin}/*`] }))) {
    throw new ScanCoordinatorError(
      'PERMISSION_DENIED',
      'Site access is required to verify this issue.',
      true,
    );
  }
}
