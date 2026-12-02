import { useMemo, useState } from 'react';
import type {
  FailureType,
  GroupedIssue,
  ScanHistorySession,
  ScanResults,
  VerificationResult,
} from '@layoutradar/shared-types';
import { downloadReport } from '../history/report';

interface ResultsViewProps {
  results: ScanResults;
  elapsedMs: number;
  onSelectIssue: (groupKey: string) => void;
  onNewScan: () => void;
  verificationResults: Record<string, VerificationResult>;
  historySession: ScanHistorySession | undefined;
}

export function ResultsView({
  results,
  elapsedMs,
  onSelectIssue,
  onNewScan,
  verificationResults,
  historySession,
}: ResultsViewProps) {
  const [filter, setFilter] = useState<FailureType | 'all'>('all');
  const [playhead, setPlayhead] = useState(results.minimumWidth);
  const filtered = useMemo(
    () =>
      results.issueGroups.filter(
        (group) => filter === 'all' || group.representative.type === filter,
      ),
    [filter, results.issueGroups],
  );
  const types = [...new Set(results.issueGroups.map((group) => group.representative.type))].sort();
  const critical = results.issueGroups.filter(
    ({ representative }) => representative.severity === 'critical',
  ).length;

  function selectSegment(segment: ScanResults['widthMap'][number]) {
    setPlayhead(segment.startWidth);
    const groupKey = segment.issueGroupKeys[0];
    if (groupKey !== undefined) onSelectIssue(groupKey);
  }

  return (
    <main className="results-main">
      <section className="results-header">
        <p className="eyebrow">Responsive width radar</p>
        <h2>Scan results</h2>
        <p>Exact boundaries and ranked diagnoses from this local scan.</p>
      </section>

      <dl className="results-metrics" aria-label="Scan summary">
        <Metric label="Widths" value={results.testedWidthCount} />
        <Metric label="Issues" value={results.totalIssueGroupCount} />
        <Metric label="Critical" value={critical} />
        <Metric label="Warnings" value={results.issueGroups.length - critical} />
        <Metric
          label="Clean ranges"
          value={results.widthMap.filter(({ state }) => state === 'passing').length}
        />
        <Metric label="Duration" value={formatDuration(elapsedMs)} />
      </dl>

      <section className="radar-card" aria-labelledby="width-radar-title">
        <div className="section-title-row">
          <h3 id="width-radar-title">Width radar</h3>
          <span aria-live="polite">{playhead} px</span>
        </div>
        <div className="premium-width-map">
          {results.widthMap.map((segment) => (
            <button
              type="button"
              key={`${segment.startWidth}-${segment.endWidth}-${segment.state}`}
              className={segment.state}
              style={{ flexGrow: segment.endWidth - segment.startWidth + 1 }}
              aria-label={`${segment.startWidth} to ${segment.endWidth} pixels: ${segment.state}`}
              title={`${segment.startWidth}–${segment.endWidth} px · ${segment.state}`}
              onClick={() => selectSegment(segment)}
            >
              <span aria-hidden="true">{stateSymbol(segment.state)}</span>
            </button>
          ))}
          <i
            aria-hidden="true"
            style={{
              left: `${((playhead - results.minimumWidth) / (results.maximumWidth - results.minimumWidth)) * 100}%`,
            }}
          />
        </div>
        <div className="width-map-labels">
          <span>{results.minimumWidth} px</span>
          <span>{results.maximumWidth} px</span>
        </div>
        <label className="playhead-control">
          <span>Explore width</span>
          <input
            type="range"
            min={results.minimumWidth}
            max={results.maximumWidth}
            value={playhead}
            onChange={(event) => setPlayhead(Number(event.currentTarget.value))}
          />
          <span className="number-input compact-number">
            <input
              aria-label="Jump to exact width"
              type="number"
              min={results.minimumWidth}
              max={results.maximumWidth}
              value={playhead}
              onChange={(event) =>
                setPlayhead(
                  clamp(
                    Number(event.currentTarget.value),
                    results.minimumWidth,
                    results.maximumWidth,
                  ),
                )
              }
            />
            <small>px</small>
          </span>
        </label>
        <p className="radar-legend">
          <span>✓ Passing</span>
          <span>! Warning</span>
          <span>× Failing</span>
          <span>? Not tested</span>
        </p>
      </section>

      <section className="issue-results" aria-labelledby="issue-results-title">
        <div className="section-title-row">
          <h3 id="issue-results-title">Issues</h3>
          <label className="filter-control">
            <span className="sr-only">Filter by issue type</span>
            <select
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value as FailureType | 'all')}
            >
              <option value="all">All types</option>
              {types.map((type) => (
                <option value={type} key={type}>
                  {humanize(type)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filtered.length === 0 ? (
          <div className="empty-state">
            <strong>
              {results.totalIssueGroupCount === 0
                ? 'No layout failures detected across the tested range.'
                : 'No matching issues'}
            </strong>
            <p>
              {results.totalIssueGroupCount === 0
                ? 'Every tested viewport completed successfully.'
                : 'Change the filter to see other results.'}
            </p>
          </div>
        ) : (
          <ul className="premium-issue-list">
            {filtered.map((group) => (
              <IssueCard
                group={group}
                verification={verificationResults[group.groupKey]}
                onSelect={() => onSelectIssue(group.groupKey)}
                key={group.groupKey}
              />
            ))}
          </ul>
        )}
      </section>

      {historySession === undefined ? null : (
        <section className="report-actions" aria-label="Export report">
          <strong>Export this scan</strong>
          <button type="button" onClick={() => downloadReport(historySession, 'json')}>
            JSON
          </button>
          <button type="button" onClick={() => downloadReport(historySession, 'markdown')}>
            Markdown
          </button>
          <button type="button" onClick={() => downloadReport(historySession, 'diagnostic')}>
            Diagnostic log
          </button>
        </section>
      )}

      <button type="button" className="secondary-button results-new-scan" onClick={onNewScan}>
        New scan
      </button>
    </main>
  );
}

function IssueCard({
  group,
  onSelect,
  verification,
}: {
  group: GroupedIssue;
  onSelect: () => void;
  verification: VerificationResult | undefined;
}) {
  const range = group.ranges[0];
  const cause = group.rootCauseCandidates[0];
  return (
    <li>
      <button type="button" onClick={onSelect}>
        <span className="issue-card-topline">
          <span className={`severity-dot ${group.representative.severity}`} aria-hidden="true" />
          <strong>{group.representative.title}</strong>
          <small>{verification?.status ?? 'unverified'}</small>
        </span>
        <code>{group.representative.element.primarySelector}</code>
        <span className="issue-card-grid">
          <span>
            <small>Range</small>
            <b>{range === undefined ? '—' : `${range.startWidth}–${range.endWidth} px`}</b>
          </span>
          <span>
            <small>First fails</small>
            <b>{range?.firstFailingWidth ?? '—'} px</b>
          </span>
          <span>
            <small>Amount</small>
            <b>{group.representative.amount ?? '—'} px</b>
          </span>
        </span>
        <span className="cause-signature">
          {cause?.confidence ?? 'low'} · {cause?.title ?? 'Evidence incomplete'}
        </span>
      </button>
    </li>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
function stateSymbol(state: ScanResults['widthMap'][number]['state']): string {
  return state === 'passing' ? '✓' : state === 'warning' ? '!' : state === 'failing' ? '×' : '?';
}
function humanize(value: string): string {
  return value.replaceAll('-', ' ');
}
function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : minimum));
}
