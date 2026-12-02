import type {
  InspectedPage,
  LayoutRadarSettings,
  ScanHistorySession,
  ScanProgress,
} from '@layoutradar/shared-types';

export function historySessionFromScan(
  page: InspectedPage,
  settings: LayoutRadarSettings,
  progress: ScanProgress,
  startedAt: string,
): ScanHistorySession {
  if (progress.results === undefined) throw new Error('Completed scan results are required.');
  const url = new URL(page.url);
  const issues = progress.results.issueGroups.map((group) => {
    const cause = group.rootCauseCandidates[0];
    return {
      groupKey: group.groupKey,
      type: group.representative.type,
      title: group.representative.title,
      selector: group.representative.element.primarySelector,
      severity: group.representative.severity,
      confidence: group.representative.confidence,
      ...(group.representative.amount === undefined ? {} : { amount: group.representative.amount }),
      ranges: group.ranges.map(({ startWidth, endWidth, firstFailingWidth, lastWorkingWidth }) => ({
        startWidth,
        endWidth,
        firstFailingWidth,
        ...(lastWorkingWidth === undefined ? {} : { lastWorkingWidth }),
      })),
      topCause: {
        title: cause?.title ?? 'Evidence incomplete',
        confidence: cause?.confidence ?? 'low',
        score: cause?.score ?? 0,
        suggestedInvestigation:
          cause?.suggestedInvestigation ?? 'Reproduce the boundary and inspect the element.',
        properties: [...new Set(cause?.properties.map(({ property }) => property) ?? [])],
      },
    };
  });
  const criticalCount = issues.filter(({ severity }) => severity === 'critical').length;
  return {
    id: progress.sessionId,
    status: 'completed',
    origin: url.origin,
    // Query strings and fragments frequently contain tokens or user-entered values.
    route: url.pathname,
    pageTitle: page.title,
    startedAt,
    completedAt: new Date().toISOString(),
    configuration: {
      minimumWidth: settings.minimumWidth,
      maximumWidth: settings.maximumWidth,
      viewportHeight: settings.viewportHeight,
      precision: settings.precision,
      freezeMotion: settings.freezeMotion,
      waitForFonts: settings.waitForFonts,
      keepScanWindowOpen: settings.keepScanWindowOpen,
      settleTimeoutMs: 3_000,
    },
    summary: {
      testedWidthCount: progress.results.testedWidthCount,
      issueCount: issues.length,
      criticalCount,
      warningCount: issues.length - criticalCount,
      durationMs: progress.elapsedMs,
    },
    issues,
  };
}

export function jsonReport(session: ScanHistorySession): string {
  return JSON.stringify(session, undefined, 2);
}

export function markdownReport(session: ScanHistorySession): string {
  const lines = [
    '# LayoutRadar responsive scan',
    '',
    `- Page: ${session.origin}${session.route}`,
    `- Completed: ${session.completedAt}`,
    `- Widths tested: ${session.summary.testedWidthCount}`,
    `- Issues: ${session.summary.issueCount} (${session.summary.criticalCount} critical)`,
    '',
    '## Issues',
  ];
  for (const issue of session.issues) {
    lines.push(
      '',
      `### ${issue.title}`,
      '',
      `- Status: ${issue.verification?.status ?? 'unverified'}`,
      `- Element: \`${issue.selector}\``,
      `- Range: ${issue.ranges.map(({ startWidth, endWidth }) => `${startWidth}-${endWidth} px`).join(', ')}`,
      `- Likely cause: ${issue.topCause.title} (${issue.topCause.confidence})`,
      `- Next step: ${issue.topCause.suggestedInvestigation}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export function diagnosticLog(session: ScanHistorySession): string {
  const lines = [
    'LayoutRadar diagnostic log v1',
    `session=${session.id}`,
    `page=${session.origin}${session.route}`,
    `status=${session.status}`,
    `range=${session.configuration.minimumWidth}-${session.configuration.maximumWidth}`,
    `tested=${session.summary.testedWidthCount}`,
    `issues=${session.summary.issueCount}`,
  ];
  for (const [index, issue] of session.issues.entries()) {
    lines.push(
      `issue.${index + 1}.type=${issue.type}`,
      `issue.${index + 1}.selector=${issue.selector}`,
      `issue.${index + 1}.verification=${issue.verification?.status ?? 'unverified'}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export function downloadReport(
  session: ScanHistorySession,
  format: 'json' | 'markdown' | 'diagnostic',
): void {
  const exports = {
    json: { extension: 'json', mime: 'application/json', content: jsonReport(session) },
    markdown: { extension: 'md', mime: 'text/markdown', content: markdownReport(session) },
    diagnostic: { extension: 'log', mime: 'text/plain', content: diagnosticLog(session) },
  } as const;
  const selected = exports[format];
  const blobUrl = URL.createObjectURL(new Blob([selected.content], { type: selected.mime }));
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = `layoutradar-${session.id}.${selected.extension}`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1_000);
}
