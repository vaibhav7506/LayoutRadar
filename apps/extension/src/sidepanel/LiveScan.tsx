import type {
  GeometryChange,
  ScanFailure,
  ScanProgress,
  ScanResults,
  ScanStatus,
  RootCauseCandidate,
} from '@layoutradar/shared-types';

interface LiveScanProps {
  status: ScanStatus;
  progress: ScanProgress | undefined;
  failure: ScanFailure | undefined;
  keepWindowOpen: boolean;
  onControl: (action: 'pause' | 'resume' | 'cancel') => void;
  onDone: () => void;
}

export function LiveScan({
  status,
  progress,
  failure,
  keepWindowOpen,
  onControl,
  onDone,
}: LiveScanProps) {
  const percentage = progress?.percentage ?? 0;
  const currentWidth = progress?.currentWidth;
  const completed = progress?.testedWidths.length ?? failure?.preservedWidths.length ?? 0;

  if (status === 'failed' && failure !== undefined) {
    return (
      <main className="scan-main">
        <section className="scan-state-card failed" aria-labelledby="scan-failed-title">
          <p className="eyebrow">{failure.code.replaceAll('_', ' ')}</p>
          <h2 id="scan-failed-title">Scan stopped safely</h2>
          <p>{failure.message}</p>
          <dl className="scan-metrics">
            <div>
              <dt>Preserved</dt>
              <dd>{failure.preservedWidths.length} widths</dd>
            </div>
            <div>
              <dt>Retry</dt>
              <dd>{failure.retryable ? 'Safe' : 'Not advised'}</dd>
            </div>
          </dl>
          <button type="button" className="secondary-button" onClick={onDone}>
            Return to setup
          </button>
        </section>
      </main>
    );
  }

  if (status === 'completed' || status === 'cancelled') {
    const finalDocumentWidth = Math.max(
      0,
      ...(progress?.measurements.map((item) => item.documentScrollWidth) ?? []),
    );
    return (
      <main className="scan-main">
        <section className={`scan-state-card ${status}`} aria-labelledby="scan-terminal-title">
          <p className="eyebrow">Width sweep</p>
          <h2 id="scan-terminal-title">
            {status === 'completed' ? 'Measurements complete' : 'Scan cancelled'}
          </h2>
          <p>
            {status === 'completed'
              ? 'Responsive failure boundaries were narrowed to 1 CSS px and grouped into stable ranges.'
              : 'Temporary page modifications were removed. Completed measurements were preserved in this view.'}
          </p>
          <dl className="scan-metrics">
            <div>
              <dt>Tested</dt>
              <dd>{completed}</dd>
            </div>
            <div>
              <dt>Final document</dt>
              <dd>{finalDocumentWidth} px</dd>
            </div>
            <div>
              <dt>Suspected issues</dt>
              <dd>{progress?.suspectedIssueCount ?? 0}</dd>
            </div>
          </dl>
          {progress?.results === undefined ? (
            <IssuePreview progress={progress} />
          ) : (
            <ScanResultSummary results={progress.results} />
          )}
          <button type="button" className="secondary-button" onClick={onDone}>
            Return to setup
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="scan-main">
      <section className="live-heading" aria-labelledby="live-scan-title">
        <p className="eyebrow">Temporary scan window</p>
        <h2 id="live-scan-title">{statusLabel(status)}</h2>
        <p>
          The page is measured locally. LayoutRadar will{' '}
          {keepWindowOpen ? 'clean up and leave' : 'close'} the temporary window when the sweep
          finishes.
        </p>
      </section>

      <section className="current-width" aria-live="polite">
        <span>
          {progress?.stage === 'boundary-narrowing'
            ? `Narrowing ${progress.unresolvedBoundaryCount} boundaries`
            : 'Current layout viewport'}
        </span>
        <strong>
          {currentWidth === undefined ? '—' : currentWidth}
          <small>{currentWidth === undefined ? '' : ' px'}</small>
        </strong>
      </section>

      {import.meta.env.DEV && (
        <section className="scan-state-card" data-layoutradar-devtool="scan-diagnostics">
          <p className="eyebrow">Development diagnostics</p>
          <dl className="live-metrics">
            <div>
              <dt>Lifecycle</dt>
              <dd>{progress?.lifecycleState ?? 'IDLE'}</dd>
            </div>
            <div>
              <dt>Requested viewport</dt>
              <dd>{currentWidth === undefined ? '—' : `${currentWidth} px`}</dd>
            </div>
            <div>
              <dt>Measured viewport</dt>
              <dd>{measurementValue(progress, 'viewportWidth')}</dd>
            </div>
            <div>
              <dt>Browser outer width</dt>
              <dd>{measurementValue(progress, 'outerWidth')}</dd>
            </div>
          </dl>
        </section>
      )}

      <section className="scan-progress" aria-label={`Scan ${percentage}% complete`}>
        <div className="progress-labels">
          <span>{completed} tested</span>
          <span>{percentage.toFixed(1)}%</span>
        </div>
        <div className="progress-track">
          <span style={{ width: `${percentage}%` }} />
        </div>
        <div className="range-labels">
          <span>{firstTarget(progress)} px</span>
          <span>{progress?.totalWidths ?? '—'} widths</span>
        </div>
      </section>

      <dl className="live-metrics">
        <div>
          <dt>Elapsed</dt>
          <dd>{formatDuration(progress?.elapsedMs ?? 0)}</dd>
        </div>
        <div>
          <dt>Settling</dt>
          <dd>{lastSettle(progress)}</dd>
        </div>
        <div>
          <dt>Document width</dt>
          <dd>{lastMeasurement(progress, 'documentScrollWidth')}</dd>
        </div>
        <div>
          <dt>Candidates</dt>
          <dd>{lastSnapshotCount(progress)}</dd>
        </div>
        <div>
          <dt>Suspected</dt>
          <dd>{progress?.suspectedIssueCount ?? 0}</dd>
        </div>
      </dl>

      <div className="scan-actions">
        {status === 'paused' ? (
          <button type="button" className="primary-button" onClick={() => onControl('resume')}>
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="secondary-button"
            disabled={status !== 'running'}
            onClick={() => onControl('pause')}
          >
            Pause
          </button>
        )}
        <button
          type="button"
          className="danger-button"
          disabled={status === 'cancelling'}
          onClick={() => onControl('cancel')}
        >
          {status === 'cancelling' ? 'Cancelling…' : 'Cancel scan'}
        </button>
      </div>
    </main>
  );
}

function IssuePreview({ progress }: { progress: ScanProgress | undefined }) {
  if ((progress?.latestIssues.length ?? 0) === 0) return null;
  return (
    <ul className="issue-preview" aria-label="Latest suspected issues">
      {progress?.latestIssues.map((issue) => (
        <li key={issue.issueKey}>
          <strong>{issue.title}</strong>
          <code>{issue.element.primarySelector}</code>
          <span>
            {issue.width} px · {issue.confidence} confidence
          </span>
        </li>
      ))}
    </ul>
  );
}

function ScanResultSummary({ results }: { results: ScanResults }) {
  return (
    <section className="result-summary" aria-labelledby="result-summary-title">
      <div className="result-heading">
        <h3 id="result-summary-title">Width map</h3>
        <span>
          {results.testedWidthCount} tested · {results.adaptiveWidthCount} adaptive
        </span>
      </div>
      <div className="width-map" aria-label="Responsive scan width map">
        {results.widthMap.map((segment) => (
          <span
            key={`${segment.startWidth}-${segment.endWidth}-${segment.state}`}
            className={segment.state}
            style={{ flexGrow: segment.endWidth - segment.startWidth + 1 }}
            title={`${segment.startWidth}–${segment.endWidth} px: ${segment.state}`}
          />
        ))}
      </div>
      <div className="width-map-labels">
        <span>{results.minimumWidth} px</span>
        <span>{results.maximumWidth} px</span>
      </div>
      {results.resultsTruncated && (
        <p className="result-note">
          Result detail was safely bounded. {results.issueGroups.length} of{' '}
          {results.totalIssueGroupCount} issue groups are shown.
        </p>
      )}

      {results.issueGroups.length === 0 ? (
        <p className="clean-result">No core layout failures were detected in the scanned range.</p>
      ) : (
        <ul className="result-issues" aria-label="Grouped responsive issues">
          {results.issueGroups.map((group) => (
            <li key={group.groupKey}>
              <div className="result-issue-title">
                <strong>{group.representative.title}</strong>
                <span className={group.representative.severity}>
                  {group.representative.severity}
                </span>
              </div>
              <code>{group.representative.element.primarySelector}</code>
              {group.ranges.map((range) => (
                <div className="failure-range" key={`${range.startWidth}-${range.endWidth}`}>
                  <span>
                    Failure range{' '}
                    <strong>
                      {range.startWidth}–{range.endWidth} px
                    </strong>
                  </span>
                  <span>
                    Boundary:{' '}
                    {range.lastWorkingWidth === undefined
                      ? `at or below ${range.firstFailingWidth} px`
                      : `${range.lastWorkingWidth} px works → ${range.firstFailingWidth} px fails`}
                  </span>
                  {(range.comparison?.geometryChanges.length ?? 0) > 0 && (
                    <ul className="boundary-changes">
                      {range.comparison?.geometryChanges.slice(0, 3).map((change) => (
                        <li key={change.metric}>{formatGeometryChange(change)}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              <RootCauseSummary
                candidate={group.rootCauseCandidates[0]}
                completeness={group.diagnosis.completeness}
                message={group.diagnosis.message}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RootCauseSummary({
  candidate,
  completeness,
  message,
}: {
  candidate: RootCauseCandidate | undefined;
  completeness: 'complete' | 'partial' | 'computed-only';
  message: string;
}) {
  if (candidate === undefined) return null;
  const source = candidate.properties.find(
    ({ authoredRule }) => authoredRule !== undefined,
  )?.authoredRule;
  return (
    <section className="root-cause" aria-label="Top ranked root cause">
      <div className="root-cause-heading">
        <span>Top cause · {candidate.score}/100</span>
        <strong>{candidate.confidence} confidence</strong>
      </div>
      <h4>{candidate.title}</h4>
      <p>{candidate.explanation}</p>
      <ul>
        {candidate.evidence.slice(0, 3).map((evidence) => (
          <li key={`${evidence.kind}-${evidence.label}`}>
            <span>{evidence.label}</span>
            <code>{evidence.value}</code>
          </li>
        ))}
      </ul>
      {source !== undefined && (
        <p className="source-attribution">
          Source: {source.stylesheetName} · <code>{source.selector}</code>
          {source.mediaQuery === undefined ? '' : ` · @media ${source.mediaQuery}`} · line
          unavailable
        </p>
      )}
      <p className="investigation">{candidate.suggestedInvestigation}</p>
      <p className="diagnosis-note">
        {completeness.replace('-', ' ')} evidence · {message}
      </p>
    </section>
  );
}

function formatGeometryChange(change: GeometryChange): string {
  return `${change.metric.replaceAll('-', ' ')}: ${change.before} → ${change.after}`;
}

function statusLabel(status: ScanStatus): string {
  if (status === 'preparing') return 'Preparing page';
  if (status === 'paused') return 'Scan paused';
  if (status === 'cancelling') return 'Cleaning up';
  return 'Scanning layout';
}

function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function lastSettle(progress?: ScanProgress): string {
  const last = progress?.measurements.at(-1);
  if (last === undefined) return 'Waiting';
  return last.settleTimedOut ? 'Timed out' : `${Math.round(last.settleDurationMs)} ms`;
}

function lastMeasurement(progress: ScanProgress | undefined, key: 'documentScrollWidth'): string {
  const value = progress?.measurements.at(-1)?.[key];
  return value === undefined ? '—' : `${value} px`;
}

function firstTarget(progress?: ScanProgress): number | string {
  return progress?.testedWidths[0] ?? progress?.currentWidth ?? '—';
}

function lastSnapshotCount(progress?: ScanProgress): string {
  const last = progress?.measurements.at(-1);
  if (last === undefined) return '—';
  return `${last.snapshotElementCount}${last.sampled ? ' sampled' : ''}`;
}

function measurementValue(
  progress: ScanProgress | undefined,
  key: 'viewportWidth' | 'outerWidth',
): string {
  const value = progress?.measurements.at(-1)?.[key];
  return value === undefined ? '—' : `${value} px`;
}
