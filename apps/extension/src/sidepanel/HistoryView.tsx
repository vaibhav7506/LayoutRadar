import { useState } from 'react';
import type { ScanHistorySession } from '@layoutradar/shared-types';

import { downloadReport } from '../history/report';

export function HistoryView({
  sessions,
  onDelete,
  onClear,
}: {
  sessions: ScanHistorySession[];
  onDelete: (id: string) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState<string>();
  const [confirmClear, setConfirmClear] = useState(false);
  return (
    <main className="history-main">
      <header className="utility-header">
        <p className="eyebrow">Local only</p>
        <h2>Scan history</h2>
        <p>Up to 20 recent sessions, grouped by origin and route.</p>
      </header>
      {sessions.length === 0 ? (
        <section className="empty-state">
          <strong>No saved scans</strong>
          <p>Completed scans appear here.</p>
        </section>
      ) : (
        <ul className="history-list">
          {sessions.map((session) => (
            <li key={session.id}>
              <button
                type="button"
                className="history-summary"
                onClick={() => setExpanded(expanded === session.id ? undefined : session.id)}
              >
                <strong>{session.pageTitle || session.origin}</strong>
                <code>
                  {session.origin}
                  {session.route}
                </code>
                <span>
                  {new Date(session.completedAt).toLocaleString()} · {session.summary.issueCount}{' '}
                  issues · {session.status}
                </span>
              </button>
              {expanded === session.id ? (
                <div className="history-detail">
                  <p>
                    {session.summary.testedWidthCount} widths · {session.configuration.minimumWidth}
                    -{session.configuration.maximumWidth} px
                  </p>
                  <ul>
                    {session.issues.map((issue) => (
                      <li key={issue.groupKey}>
                        <strong>{issue.title}</strong>
                        <span>{issue.verification?.status ?? 'unverified'}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="history-actions">
                    <button type="button" onClick={() => downloadReport(session, 'json')}>
                      JSON
                    </button>
                    <button type="button" onClick={() => downloadReport(session, 'markdown')}>
                      Markdown
                    </button>
                    <button type="button" onClick={() => downloadReport(session, 'diagnostic')}>
                      Diagnostic log
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      onClick={() => onDelete(session.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="secondary-button history-clear"
        disabled={sessions.length === 0}
        onClick={() => {
          if (confirmClear) {
            onClear();
            setConfirmClear(false);
          } else setConfirmClear(true);
        }}
      >
        {confirmClear ? 'Confirm clear all' : 'Clear all history'}
      </button>
    </main>
  );
}
