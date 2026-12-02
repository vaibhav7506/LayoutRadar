import { useState } from 'react';
import type {
  GeometryChange,
  GroupedIssue,
  VerificationProgress,
  VerificationResult,
} from '@layoutradar/shared-types';

export function IssueDetailView({
  issue,
  onBack,
  onCompare,
  onVerify,
  verification,
  verificationProgress,
  verificationError,
  verifying,
}: {
  issue: GroupedIssue;
  onBack: () => void;
  onCompare: () => void;
  onVerify: () => void;
  verification: VerificationResult | undefined;
  verificationProgress: VerificationProgress | undefined;
  verificationError: string | undefined;
  verifying: boolean;
}) {
  const [copyState, setCopyState] = useState('Copy selector');
  const range = issue.ranges[0];
  const comparison = range?.comparison;

  async function copySelector() {
    try {
      await navigator.clipboard.writeText(issue.representative.element.primarySelector);
      setCopyState('Copied');
    } catch {
      setCopyState('Copy unavailable');
    }
  }

  return (
    <main className="issue-detail-main">
      <button type="button" className="back-button" onClick={onBack}>
        ← Results
      </button>
      <header className="issue-detail-header">
        <div className="detail-badges">
          <span className={issue.representative.severity}>{issue.representative.severity}</span>
          <span>
            {issue.rootCauseCandidates[0]?.confidence ?? issue.representative.confidence} confidence
          </span>
          <span>{verification?.status ?? 'unverified'}</span>
        </div>
        <h2>{issue.representative.title}</h2>
        <p>
          {range === undefined ? 'Range unavailable' : `${range.startWidth}–${range.endWidth} px`}
        </p>
      </header>

      <section className="detail-section verification-panel" aria-labelledby="verification-title">
        <h3 id="verification-title">Verify the fix</h3>
        <p className="muted">Rescan only this issue's previous range plus a 16 px safety buffer.</p>
        <button type="button" className="primary-button" disabled={verifying} onClick={onVerify}>
          {verificationProgress !== undefined
            ? `Testing ${verificationProgress.currentWidth} px (${verificationProgress.percentage}%)`
            : verifying
              ? 'Starting targeted scan...'
              : 'Verify fix'}
        </button>
        {verification === undefined ? null : (
          <div className={`verification-result ${verification.status}`}>
            <strong>{verification.status.replace('-', ' ')}</strong>
            <p>{verification.evidence[0]}</p>
            <small>{verification.testedWidthCount} targeted widths tested</small>
          </div>
        )}
        {verificationError === undefined ? null : <p className="form-error">{verificationError}</p>}
      </section>

      <section className="detail-section" aria-labelledby="detail-element-title">
        <h3 id="detail-element-title">Element</h3>
        <strong>{elementLabel(issue)}</strong>
        <code className="selector-code">{issue.representative.element.primarySelector}</code>
        <dl className="inline-details">
          <div>
            <dt>Tag</dt>
            <dd>{issue.representative.element.tagName}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{issue.representative.element.role ?? 'None'}</dd>
          </div>
        </dl>
        <div className="detail-actions">
          <button type="button" className="secondary-button" onClick={() => void copySelector()}>
            {copyState}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={comparison === undefined}
            title={
              comparison === undefined
                ? 'An adjacent working boundary is required'
                : 'Open visual comparison'
            }
            onClick={onCompare}
          >
            Inspect on page
          </button>
        </div>
      </section>

      <section className="detail-section boundary-panel" aria-labelledby="detail-boundary-title">
        <h3 id="detail-boundary-title">Boundary</h3>
        <div>
          <span>
            Last working
            <strong>
              {range?.lastWorkingWidth ?? 'Outside range'}
              <small>{range?.lastWorkingWidth === undefined ? '' : ' px'}</small>
            </strong>
          </span>
          <i aria-hidden="true">→</i>
          <span>
            First failing
            <strong>
              {range?.firstFailingWidth ?? '—'}
              <small>{range === undefined ? '' : ' px'}</small>
            </strong>
          </span>
        </div>
      </section>

      <section className="detail-section" aria-labelledby="what-changed-title">
        <h3 id="what-changed-title">What changed</h3>
        {comparison === undefined || comparison.geometryChanges.length === 0 ? (
          <p className="muted">
            The failure starts at the configured edge, so an adjacent working comparison is
            unavailable.
          </p>
        ) : (
          <table className="comparison-table">
            <thead>
              <tr>
                <th>Measurement</th>
                <th>Working</th>
                <th>Failing</th>
              </tr>
            </thead>
            <tbody>
              {comparison.geometryChanges.map((change) => (
                <ChangeRow change={change} key={change.metric} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="detail-section" aria-labelledby="causes-title">
        <h3 id="causes-title">Ranked likely causes</h3>
        <p className="diagnosis-banner">
          {issue.diagnosis.completeness.replace('-', ' ')} evidence · {issue.diagnosis.message}
        </p>
        <ol className="ranked-causes">
          {issue.rootCauseCandidates.map((candidate, index) => (
            <li key={`${candidate.type}-${candidate.title}`}>
              <div>
                <span>#{index + 1}</span>
                <strong>{candidate.title}</strong>
                <small>
                  {candidate.score}/100 · {candidate.confidence}
                </small>
              </div>
              <p>{candidate.explanation}</p>
              <ul>
                {candidate.evidence.map((evidence) => (
                  <li key={`${evidence.kind}-${evidence.label}`}>
                    <span>{evidence.label}</span>
                    <code>{evidence.value}</code>
                  </li>
                ))}
              </ul>
              <p className="suggestion">
                <strong>Suggested investigation</strong>
                {candidate.suggestedInvestigation}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="detail-section" aria-labelledby="css-title">
        <h3 id="css-title">Related CSS</h3>
        <RelatedCss issue={issue} />
      </section>
    </main>
  );
}

function RelatedCss({ issue }: { issue: GroupedIssue }) {
  const evidence = issue.rootCauseCandidates
    .flatMap((candidate) => candidate.properties)
    .slice(0, 12);
  if (evidence.length === 0) return <p className="muted">No safe CSS attribution is available.</p>;
  return (
    <ul className="related-css">
      {evidence.map((property, index) => (
        <li key={`${property.owner}-${property.property}-${index}`}>
          <div>
            <code>
              {property.property}: {property.computedValue ?? 'unavailable'}
            </code>
            <span>{property.owner}</span>
          </div>
          {property.authoredRule === undefined ? (
            <small>Computed value only · source unavailable</small>
          ) : (
            <small>
              {property.authoredRule.stylesheetName} · {property.authoredRule.selector}
              {property.authoredRule.mediaQuery === undefined
                ? ''
                : ` · @media ${property.authoredRule.mediaQuery}`}{' '}
              · line unavailable
            </small>
          )}
        </li>
      ))}
    </ul>
  );
}

function ChangeRow({ change }: { change: GeometryChange }) {
  return (
    <tr>
      <th>{change.metric.replaceAll('-', ' ')}</th>
      <td>{change.before}</td>
      <td>{change.after}</td>
    </tr>
  );
}
function elementLabel(issue: GroupedIssue): string {
  const element = issue.representative.element;
  return (
    element.accessibleName ??
    element.id ??
    `${element.tagName}${element.classes[0] === undefined ? '' : `.${element.classes[0]}`}`
  );
}
