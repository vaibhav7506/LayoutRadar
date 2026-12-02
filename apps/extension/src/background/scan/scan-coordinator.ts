import {
  boundaryProbe,
  buildWidthPlan,
  buildWidthMap,
  budgetForScan,
  compareBoundary,
  compensateOuterSize,
  groupFailureRanges,
  issueGroupingKey,
  transitionScanStatus,
  unresolvedBoundaryIntervals,
} from '@layoutradar/scan-engine';
import { detectLayoutFailures, rankRootCauses } from '@layoutradar/diagnostic-engine';
import type {
  DetectedIssue,
  ExtensionMessage,
  GroupedIssue,
  LayoutSnapshot,
  ElementSnapshot,
  ScanConfiguration,
  ScanControlRequested,
  ScanMeasurement,
  ScanLifecycleState,
  ScanProgress,
  ScanResults,
  ScanStartRequested,
  ScanStatus,
  StyleSourceDiscovery,
} from '@layoutradar/shared-types';

import { cleanupScanner, measurePage, prepareScanner } from './page-messenger';
import { ScanCoordinatorError, scanError } from './scan-error';
import { createScanWindow, waitForTabComplete } from './scan-window';
import { registerManagedWindow, unregisterManagedWindow } from '../managed-windows';

interface ActiveScan {
  sessionId: string;
  sourceTabId: number;
  sourceUrl: string;
  configuration: ScanConfiguration;
  coarseWidths: number[];
  measurements: ScanMeasurement[];
  captures: Map<number, WidthCapture>;
  comparisonWidths: Set<number>;
  diagnosticEvidence: Map<
    string,
    { element?: ElementSnapshot; sourceDiscovery: StyleSourceDiscovery }
  >;
  issueKeys: Set<string>;
  latestIssues: DetectedIssue[];
  stage: ScanProgress['stage'];
  unresolvedBoundaryCount: number;
  results?: ScanResults;
  startedAt: number;
  status: ScanStatus;
  scanTabId?: number;
  scanWindowId?: number;
  navigationArmed: boolean;
  closingWindow: boolean;
  abortController: AbortController;
  externalError?: ScanCoordinatorError;
  resume: (() => void) | undefined;
  lifecycleState: ScanLifecycleState;
}

interface WidthCapture {
  measurement: ScanMeasurement;
  snapshot?: LayoutSnapshot;
  issues: DetectedIssue[];
}

const MAX_TESTED_WIDTHS = 5_000;
const MAX_RESULT_GROUPS = 100;
const MAX_RESULTS_BYTES = 1_500_000;

type EmitMessage = (message: ExtensionMessage) => Promise<void>;

export class ScanCoordinator {
  private active: ActiveScan | undefined;

  constructor(private readonly emit: EmitMessage) {}

  async start(message: ScanStartRequested): Promise<ExtensionMessage> {
    if (this.active !== undefined && !isTerminal(this.active.status)) {
      throw new ScanCoordinatorError(
        'SCAN_ALREADY_RUNNING',
        'Another LayoutRadar scan is already running.',
        false,
      );
    }

    const sourceTab = await chrome.tabs.get(message.payload.sourceTabId);
    if (sourceTab.url !== message.payload.sourceUrl) {
      throw new ScanCoordinatorError(
        'PAGE_NAVIGATED',
        'The selected page changed before the scan could start.',
        true,
      );
    }

    const originPattern = toOriginPattern(message.payload.sourceUrl);
    if (!(await chrome.permissions.contains({ origins: [originPattern] }))) {
      throw new ScanCoordinatorError(
        'PERMISSION_DENIED',
        'Site access is required before LayoutRadar can open a scan window.',
        true,
      );
    }

    const run: ActiveScan = {
      sessionId: message.payload.sessionId,
      sourceTabId: message.payload.sourceTabId,
      sourceUrl: message.payload.sourceUrl,
      configuration: message.payload.configuration,
      coarseWidths: buildWidthPlan(message.payload.configuration),
      measurements: [],
      captures: new Map(),
      comparisonWidths: new Set(),
      diagnosticEvidence: new Map(),
      issueKeys: new Set(),
      latestIssues: [],
      stage: 'coarse-sweep',
      unresolvedBoundaryCount: 0,
      startedAt: Date.now(),
      status: 'preparing',
      navigationArmed: false,
      closingWindow: false,
      abortController: new AbortController(),
      resume: undefined,
      lifecycleState: 'IDLE',
    };
    this.active = run;
    void this.execute(run);

    return {
      type: 'SCAN_ACCEPTED',
      requestId: message.requestId,
      payload: { sessionId: run.sessionId, status: run.status },
    };
  }

  async control(message: ScanControlRequested): Promise<ExtensionMessage> {
    const run = this.requireActive(message.payload.sessionId);
    const { action } = message.payload;

    if (action === 'pause' && run.status === 'running') {
      run.status = transitionScanStatus(run.status, 'pause');
    } else if (action === 'resume' && run.status === 'paused') {
      run.status = transitionScanStatus(run.status, 'resume');
      run.resume?.();
      run.resume = undefined;
    } else if (action === 'cancel' && !isTerminal(run.status) && run.status !== 'cancelling') {
      run.status = transitionScanStatus(run.status, 'cancel');
      run.abortController.abort();
      run.resume?.();
      run.resume = undefined;
    }

    await this.emitProgress(run);
    return {
      type: 'SCAN_ACCEPTED',
      requestId: message.requestId,
      payload: { sessionId: run.sessionId, status: run.status },
    };
  }

  handleTabRemoved(tabId: number): void {
    const run = this.active;
    if (run === undefined || isTerminal(run.status)) return;
    if (tabId === run.sourceTabId || (tabId === run.scanTabId && !run.closingWindow)) {
      this.abortExternally(run, 'TAB_CLOSED', 'A page required by the scan was closed.', false);
    }
  }

  handleWindowRemoved(windowId: number): void {
    const run = this.active;
    if (
      run !== undefined &&
      !isTerminal(run.status) &&
      windowId === run.scanWindowId &&
      !run.closingWindow
    ) {
      this.abortExternally(run, 'TAB_CLOSED', 'The temporary scan window was closed.', true);
    }
  }

  handleTabUpdated(tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo): void {
    const run = this.active;
    if (run === undefined || !run.navigationArmed || isTerminal(run.status)) {
      return;
    }
    if (
      (tabId === run.scanTabId || tabId === run.sourceTabId) &&
      (changeInfo.status === 'loading' || changeInfo.url !== undefined)
    ) {
      this.abortExternally(
        run,
        'PAGE_NAVIGATED',
        'The scan page navigated while measurements were running.',
        true,
      );
    }
  }

  private async execute(run: ActiveScan): Promise<void> {
    try {
      await this.transition(run, 'CREATING_SCAN_WINDOW');
      await this.emitProgress(run);
      const created = await createScanWindow({
        sourceUrl: run.sourceUrl,
        minimumWidth: run.configuration.minimumWidth,
        viewportHeight: run.configuration.viewportHeight,
      });
      if (created.id === undefined) {
        throw new ScanCoordinatorError(
          'SCAN_WINDOW_BLOCKED',
          'Chrome did not create the temporary scan window.',
          true,
        );
      }
      const scanTab = created.tabs?.[0] ?? (await chrome.tabs.query({ windowId: created.id }))[0];
      if (scanTab?.id === undefined) {
        throw new ScanCoordinatorError(
          'SCAN_WINDOW_BLOCKED',
          'Chrome created a scan window without an accessible page tab.',
          true,
        );
      }
      run.scanWindowId = created.id;
      run.scanTabId = scanTab.id;
      await registerManagedWindow({ id: created.id, kind: 'scan' });

      await this.transition(run, 'NAVIGATING');
      await waitForTabComplete(scanTab.id, run.abortController.signal);
      const loadedTab = await chrome.tabs.get(scanTab.id);
      if (loadedTab.url !== run.sourceUrl) {
        throw new ScanCoordinatorError(
          'PAGE_NAVIGATED',
          'The temporary page was redirected. LayoutRadar did not scan the unexpected destination.',
          true,
        );
      }
      await this.emitProgress(run, run.coarseWidths[0]);
      await prepareScanner(scanTab.id, run.sessionId, {
        freezeMotion: run.configuration.freezeMotion,
        waitForFonts: run.configuration.waitForFonts,
        settleTimeoutMs: run.configuration.settleTimeoutMs,
        budget: budgetForScan(run.configuration),
        onState: (state) => this.transition(run, state),
      });
      run.navigationArmed = true;
      run.status = transitionScanStatus(run.status, 'prepared');
      await this.emitProgress(run);

      for (const targetWidth of run.coarseWidths) await this.captureWidth(run, targetWidth);

      run.stage = 'boundary-narrowing';
      while (true) {
        const unresolved = unresolvedBoundaryIntervals(observationsFor(run));
        run.unresolvedBoundaryCount = unresolved.length;
        if (unresolved.length === 0) break;
        if (run.captures.size >= MAX_TESTED_WIDTHS) {
          throw new ScanCoordinatorError(
            'SNAPSHOT_INVALID',
            'The page changed at too many responsive boundaries to finish within the safe scan budget.',
            true,
          );
        }
        const nextBoundary = unresolved[0];
        if (nextBoundary === undefined) break;
        await this.captureWidth(run, boundaryProbe(nextBoundary));
      }

      run.results = buildResults(run);
      run.stage = 'complete';

      run.status = transitionScanStatus(run.status, 'complete');
      await this.transition(run, 'COMPLETED', undefined, false);
      const completed = progressFor(run);
      try {
        await chrome.storage.local.set({ 'layoutradar.last-completed-scan.v1': completed });
      } catch (error: unknown) {
        throw new ScanCoordinatorError(
          'STORAGE_FAILURE',
          error instanceof Error
            ? `The completed scan could not be saved: ${error.message}`
            : 'The completed scan could not be saved.',
          true,
        );
      }
      await this.emit({ type: 'SCAN_COMPLETED', payload: completed });
    } catch (error: unknown) {
      if (run.status === 'cancelling' || run.abortController.signal.aborted) {
        if (run.externalError !== undefined) await this.emitFailure(run, run.externalError);
        else {
          run.status = transitionScanStatus('cancelling', 'cancelled');
          await this.transition(run, 'CANCELLED');
          await this.emit({ type: 'SCAN_CANCELLED', payload: progressFor(run) });
        }
      } else {
        const failure = scanError(error);
        run.status =
          run.status === 'completed' ? 'failed' : transitionScanStatus(run.status, 'fail');
        await this.emitFailure(run, failure);
      }
    } finally {
      run.navigationArmed = false;
      if (run.scanTabId !== undefined) await cleanupScanner(run.scanTabId, run.sessionId);
      if (!run.configuration.keepScanWindowOpen && run.scanWindowId !== undefined) {
        run.closingWindow = true;
        try {
          await chrome.windows.remove(run.scanWindowId);
        } catch {
          // The user may have already closed the temporary window.
        }
      }
      if (run.scanWindowId !== undefined) await unregisterManagedWindow(run.scanWindowId);
      if (this.active === run) this.active = undefined;
    }
  }

  private async captureWidth(run: ActiveScan, targetWidth: number): Promise<void> {
    if (run.captures.has(targetWidth)) return;
    await this.waitUntilRunnable(run);
    this.throwIfAborted(run);
    await this.transition(run, 'MEASURING_WIDTH', targetWidth);
    const { measurement, snapshot } = await this.measureAtWidth(run, targetWidth);
    await this.transition(run, 'PROCESSING_SNAPSHOT', targetWidth);
    const issues = detectLayoutFailures(snapshot);
    for (const issue of issues) {
      const groupKey = issueGroupingKey(issue);
      run.issueKeys.add(groupKey);
      const element = snapshot.elements.find(
        (candidate) => candidate.fingerprint.primarySelector === issue.element.primarySelector,
      );
      run.diagnosticEvidence.set(groupKey, {
        ...(element === undefined ? {} : { element }),
        sourceDiscovery: snapshot.styleSourceDiscovery,
      });
    }
    if (issues.length > 0) run.latestIssues = issues.slice(0, 10);
    run.measurements.push(measurement);
    run.captures.set(targetWidth, { measurement, snapshot, issues });
    if (run.stage === 'coarse-sweep') retainCoarseBoundarySnapshots(run, targetWidth);
    await this.transition(run, 'ADVANCING_WIDTH', targetWidth);
    await this.emitProgress(run, targetWidth);
  }

  private async measureAtWidth(
    run: ActiveScan,
    targetWidth: number,
  ): ReturnType<typeof measurePage> {
    if (run.scanTabId === undefined || run.scanWindowId === undefined) {
      throw new ScanCoordinatorError('TAB_CLOSED', 'The scan window is no longer available.', true);
    }

    let windowInfo = await chrome.windows.get(run.scanWindowId);
    let capture: Awaited<ReturnType<typeof measurePage>> | undefined;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      this.throwIfAborted(run);
      const currentOuterWidth = windowInfo.width ?? targetWidth + 24;
      const currentOuterHeight = windowInfo.height ?? run.configuration.viewportHeight + 96;
      const currentViewportWidth = capture?.measurement.viewportWidth ?? currentOuterWidth - 24;
      const currentViewportHeight = capture?.measurement.viewportHeight ?? currentOuterHeight - 96;

      await chrome.windows.update(
        run.scanWindowId,
        compensateOuterSize({
          targetViewportWidth: targetWidth,
          targetViewportHeight: run.configuration.viewportHeight,
          currentViewportWidth,
          currentViewportHeight,
          currentOuterWidth,
          currentOuterHeight,
        }),
      );
      capture = await measurePage(run.scanTabId, run.sessionId, targetWidth);
      if (
        Math.abs(capture.measurement.viewportWidth - targetWidth) <= 1 &&
        Math.abs(capture.measurement.viewportHeight - run.configuration.viewportHeight) <= 1
      ) {
        return capture;
      }
      windowInfo = await chrome.windows.get(run.scanWindowId);
    }

    throw new ScanCoordinatorError(
      'SNAPSHOT_INVALID',
      `Chrome could not establish a ${targetWidth} CSS px layout viewport.`,
      true,
    );
  }

  private async waitUntilRunnable(run: ActiveScan): Promise<void> {
    if (run.status !== 'paused') return;
    await new Promise<void>((resolve) => {
      run.resume = resolve;
    });
  }

  private throwIfAborted(run: ActiveScan): void {
    if (run.abortController.signal.aborted) throw new Error('Scan aborted.');
  }

  private abortExternally(
    run: ActiveScan,
    code: 'TAB_CLOSED' | 'PAGE_NAVIGATED',
    message: string,
    retryable: boolean,
  ): void {
    run.externalError = new ScanCoordinatorError(code, message, retryable);
    if (run.status !== 'cancelling') run.status = transitionScanStatus(run.status, 'cancel');
    run.abortController.abort();
    run.resume?.();
    run.resume = undefined;
  }

  private requireActive(sessionId: string): ActiveScan {
    if (this.active?.sessionId !== sessionId) {
      throw new ScanCoordinatorError('SCAN_CANCELLED', 'This scan is no longer active.', false);
    }
    return this.active;
  }

  private async emitProgress(run: ActiveScan, currentWidth?: number): Promise<void> {
    await this.emit({ type: 'SCAN_PROGRESS_UPDATED', payload: progressFor(run, currentWidth) });
  }

  private async emitFailure(run: ActiveScan, error: ScanCoordinatorError): Promise<void> {
    if (run.status !== 'failed') run.status = 'failed';
    await this.transition(run, 'FAILED');
    await this.emit({
      type: 'SCAN_FAILED',
      payload: {
        sessionId: run.sessionId,
        code: error.code,
        message: error.message,
        preservedWidths: run.measurements.map(({ targetWidth }) => targetWidth),
        retryable: error.retryable,
      },
    });
  }

  private async transition(
    run: ActiveScan,
    state: ScanLifecycleState,
    currentWidth?: number,
    emitProgress = true,
  ): Promise<void> {
    run.lifecycleState = state;
    console.info('[LayoutRadar scan]', {
      sessionId: run.sessionId,
      sourceTabId: run.sourceTabId,
      scanTabId: run.scanTabId,
      scanWindowId: run.scanWindowId,
      state,
      currentWidth,
      testedWidthCount: run.measurements.length,
    });
    if (emitProgress) await this.emitProgress(run, currentWidth);
  }
}

function progressFor(run: ActiveScan, currentWidth?: number): ScanProgress {
  const completed = run.measurements.length;
  const coarseCompleted = run.coarseWidths.filter((width) => run.captures.has(width)).length;
  const adaptiveCompleted = completed - coarseCompleted;
  const percentage =
    run.stage === 'complete'
      ? 100
      : run.stage === 'coarse-sweep'
        ? (coarseCompleted / run.coarseWidths.length) * 70
        : 70 +
          (adaptiveCompleted / Math.max(1, adaptiveCompleted + run.unresolvedBoundaryCount)) * 29;
  return {
    sessionId: run.sessionId,
    status: run.status,
    ...(currentWidth === undefined ? {} : { currentWidth }),
    testedWidths: run.measurements.map(({ targetWidth }) => targetWidth),
    totalWidths: Math.max(run.coarseWidths.length, completed + run.unresolvedBoundaryCount),
    percentage: Math.round(percentage * 10) / 10,
    elapsedMs: Date.now() - run.startedAt,
    // Progress messages stay bounded even for precise scans over very wide ranges.
    measurements: run.measurements.slice(-1),
    suspectedIssueCount: run.issueKeys.size,
    latestIssues: run.latestIssues,
    stage: run.stage,
    unresolvedBoundaryCount: run.unresolvedBoundaryCount,
    lifecycleState: run.lifecycleState,
    ...(run.results === undefined ? {} : { results: run.results }),
  };
}

function observationsFor(run: ActiveScan) {
  return [...run.captures.entries()].map(([width, capture]) => ({
    width,
    issues: capture.issues.map((issue) => ({
      issueKey: issueGroupingKey(issue),
      severity: issue.severity,
    })),
  }));
}

function buildResults(run: ActiveScan): ScanResults {
  const observations = observationsFor(run);
  const orderedGroupKeys = [...run.issueKeys].sort((left, right) => {
    const severityDifference =
      Number(groupHasCriticalIssue(run, right)) - Number(groupHasCriticalIssue(run, left));
    return severityDifference || left.localeCompare(right);
  });
  let rangeLimitReached = false;
  const issueGroups: GroupedIssue[] = orderedGroupKeys
    .slice(0, MAX_RESULT_GROUPS)
    .flatMap((groupKey) => {
      const failingCaptures = [...run.captures.values()]
        .filter((capture) => capture.issues.some((issue) => issueGroupingKey(issue) === groupKey))
        .sort((left, right) => left.measurement.targetWidth - right.measurement.targetWidth);
      const representative = failingCaptures[0]?.issues.find(
        (issue) => issueGroupingKey(issue) === groupKey,
      );
      if (representative === undefined) return [];
      const allRanges = groupFailureRanges(groupKey, observations);
      if (allRanges.length > 100) rangeLimitReached = true;
      const ranges = allRanges.slice(0, 100).map((range) => {
        if (range.lastWorkingWidth === undefined) return range;
        const working = run.captures.get(range.lastWorkingWidth)?.snapshot;
        const failing = run.captures.get(range.firstFailingWidth)?.snapshot;
        const boundaryIssue = run.captures
          .get(range.firstFailingWidth)
          ?.issues.find((issue) => issueGroupingKey(issue) === groupKey);
        if (working === undefined || failing === undefined || boundaryIssue === undefined)
          return range;
        const comparison = compareBoundary(boundaryIssue, working, failing);
        return comparison === undefined ? range : { ...range, comparison };
      });
      const boundaryComparison = ranges.find((range) => range.comparison !== undefined)?.comparison;
      const storedEvidence = run.diagnosticEvidence.get(groupKey);
      const ranked = rankRootCauses(
        representative,
        boundaryComparison?.elementAfter ?? storedEvidence?.element,
        boundaryComparison,
        storedEvidence?.sourceDiscovery,
      );
      return [
        {
          groupKey,
          representative,
          occurrenceCount: failingCaptures.length,
          testedFailureWidths: failingCaptures.map(({ measurement }) => measurement.targetWidth),
          ranges,
          diagnosis: ranked.diagnosis,
          rootCauseCandidates: ranked.candidates,
        },
      ];
    });
  const { widthMap, truncated: widthMapTruncated } = boundedWidthMap(
    run.configuration.minimumWidth,
    run.configuration.maximumWidth,
    issueGroups,
  );
  return fitResultsToPayload({
    minimumWidth: run.configuration.minimumWidth,
    maximumWidth: run.configuration.maximumWidth,
    testedWidthCount: run.captures.size,
    coarseWidthCount: run.coarseWidths.length,
    adaptiveWidthCount: run.captures.size - run.coarseWidths.length,
    totalIssueGroupCount: orderedGroupKeys.length,
    resultsTruncated:
      orderedGroupKeys.length > MAX_RESULT_GROUPS || rangeLimitReached || widthMapTruncated,
    issueGroups,
    widthMap,
  });
}

function boundedWidthMap(
  minimumWidth: number,
  maximumWidth: number,
  issueGroups: readonly GroupedIssue[],
): { widthMap: ScanResults['widthMap']; truncated: boolean } {
  const fullWidthMap = buildWidthMap(
    minimumWidth,
    maximumWidth,
    issueGroups.map((group) => ({
      groupKey: group.groupKey,
      severity: group.representative.severity,
      ranges: group.ranges,
    })),
  );
  if (fullWidthMap.length <= 500) return { widthMap: fullWidthMap, truncated: false };
  return {
    widthMap: [
      ...fullWidthMap.slice(0, 499),
      {
        startWidth: fullWidthMap[499]?.startWidth ?? maximumWidth,
        endWidth: maximumWidth,
        state: 'not-tested',
        issueGroupKeys: [],
      },
    ],
    truncated: true,
  };
}

function fitResultsToPayload(results: ScanResults): ScanResults {
  while (JSON.stringify(results).length > MAX_RESULTS_BYTES) {
    let removedComparison = false;
    for (let groupIndex = results.issueGroups.length - 1; groupIndex >= 0; groupIndex -= 1) {
      const group = results.issueGroups[groupIndex];
      if (group === undefined) continue;
      for (let rangeIndex = group.ranges.length - 1; rangeIndex >= 0; rangeIndex -= 1) {
        const range = group.ranges[rangeIndex];
        if (range?.comparison === undefined) continue;
        delete range.comparison;
        removedComparison = true;
        results.resultsTruncated = true;
        break;
      }
      if (removedComparison) break;
    }
    if (removedComparison) continue;

    if (results.issueGroups.pop() === undefined) break;
    results.resultsTruncated = true;
    const rebuilt = boundedWidthMap(
      results.minimumWidth,
      results.maximumWidth,
      results.issueGroups,
    );
    results.widthMap = rebuilt.widthMap;
  }
  return results;
}

function retainCoarseBoundarySnapshots(run: ActiveScan, targetWidth: number): void {
  const index = run.coarseWidths.indexOf(targetWidth);
  const previousWidth = run.coarseWidths[index - 1];
  if (previousWidth !== undefined) {
    const previous = run.captures.get(previousWidth);
    const current = run.captures.get(targetWidth);
    if (previous !== undefined && current !== undefined && !sameIssueState(previous, current)) {
      run.comparisonWidths.add(previousWidth);
      run.comparisonWidths.add(targetWidth);
    }
  }
  const oldWidth = run.coarseWidths[index - 2];
  if (oldWidth !== undefined && !run.comparisonWidths.has(oldWidth)) {
    const oldCapture = run.captures.get(oldWidth);
    if (oldCapture !== undefined) delete oldCapture.snapshot;
  }
}

function sameIssueState(left: WidthCapture, right: WidthCapture): boolean {
  const leftKeys = left.issues.map(issueGroupingKey).sort();
  const rightKeys = right.issues.map(issueGroupingKey).sort();
  return (
    leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index])
  );
}

function groupHasCriticalIssue(run: ActiveScan, groupKey: string): boolean {
  return [...run.captures.values()].some((capture) =>
    capture.issues.some(
      (issue) => issueGroupingKey(issue) === groupKey && issue.severity === 'critical',
    ),
  );
}

function isTerminal(status: ScanStatus): boolean {
  return status === 'completed' || status === 'cancelled' || status === 'failed';
}

function toOriginPattern(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ScanCoordinatorError(
      'PAGE_NOT_ACCESSIBLE',
      'Only normal HTTP and HTTPS pages can be scanned.',
      false,
    );
  }
  return `${url.origin}/*`;
}
