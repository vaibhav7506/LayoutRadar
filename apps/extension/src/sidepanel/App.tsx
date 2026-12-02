import { useEffect, useState } from 'react';

import {
  settingsSchema,
  type LayoutRadarSettings,
  type ScanHistorySession,
} from '@layoutradar/shared-types';

import {
  controlScan,
  getActivePage,
  pingActivePage,
  requestSiteAccess,
  startScan,
  startIssueVerification,
  subscribeToScanMessages,
} from '../shared/chrome-api';
import { loadSettings, saveSettings } from '../storage/settings-storage';
import {
  clearHistory,
  deleteHistorySession,
  loadHistory,
  saveHistorySession,
  updateHistoryVerification,
} from '../storage/history-storage';
import { historySessionFromScan } from '../history/report';
import { LiveScan } from './LiveScan';
import { ResultsView } from './ResultsView';
import { IssueDetailView } from './IssueDetailView';
import { SettingsView } from './SettingsView';
import { HelpView } from './HelpView';
import { CompareView } from './CompareView';
import { SetupView } from './SetupView';
import { HistoryView } from './HistoryView';
import { usePanelStore } from './store';
import { useTheme } from './use-theme';

export function App() {
  const state = usePanelStore();
  const {
    completeVerification,
    failScan,
    failVerification,
    setConnection,
    setPage,
    setSettings,
    updateScan,
    updateVerification,
  } = state;
  const [settingsError, setSettingsError] = useState('');
  const [launchError, setLaunchError] = useState('');
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<
    'setup' | 'live' | 'results' | 'issue' | 'compare' | 'settings' | 'help' | 'history'
  >('setup');
  const [selectedIssueKey, setSelectedIssueKey] = useState<string>();
  const [history, setHistory] = useState<ScanHistorySession[]>([]);
  useTheme(state.settings.theme);

  useEffect(() => {
    let active = true;
    void Promise.all([getActivePage(), loadSettings(), loadHistory()])
      .then(([page, settings, sessions]) => {
        if (!active) return;
        setPage(page);
        setSettings(settings);
        setHistory(sessions);
      })
      .catch((error: unknown) => {
        if (active) setConnection('failed', errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setConnection, setPage, setSettings]);

  useEffect(
    () =>
      subscribeToScanMessages((message) => {
        if (
          message.type === 'SCAN_PROGRESS_UPDATED' ||
          message.type === 'SCAN_COMPLETED' ||
          message.type === 'SCAN_CANCELLED'
        ) {
          updateScan(message.payload);
          if (message.type === 'SCAN_COMPLETED') {
            const snapshot = usePanelStore.getState();
            if (snapshot.page !== undefined && snapshot.scan !== undefined) {
              const session = historySessionFromScan(
                snapshot.page,
                snapshot.settings,
                message.payload,
                snapshot.scan.startedAt,
              );
              void saveHistorySession(session).then(() => loadHistory().then(setHistory));
            }
            setView('results');
          } else if (message.type === 'SCAN_CANCELLED') setView('live');
        } else if (message.type === 'SCAN_FAILED') {
          failScan(message.payload);
          setView('live');
        } else if (message.type === 'VERIFICATION_PROGRESS_UPDATED') {
          updateVerification(message.payload);
        } else if (message.type === 'ISSUE_VERIFICATION_COMPLETED') {
          completeVerification(message.payload);
          void updateHistoryVerification(message.payload).then(() =>
            loadHistory().then(setHistory),
          );
        } else if (message.type === 'ISSUE_VERIFICATION_FAILED') {
          failVerification(message.payload.groupKey, message.payload.message);
        }
      }),
    [completeVerification, failScan, failVerification, updateScan, updateVerification],
  );

  async function checkConnection() {
    setConnection('checking', 'Checking the content-script connection...');
    try {
      const response = await pingActivePage();
      setConnection(
        'connected',
        `Connected at ${response.viewportWidth} x ${response.viewportHeight} CSS px.`,
      );
    } catch (error: unknown) {
      setConnection('failed', errorMessage(error));
    }
  }

  async function updateSettings(next: LayoutRadarSettings) {
    const parsed = settingsSchema.safeParse(next);
    setSettings(next);
    if (!parsed.success) {
      setSettingsError(parsed.error.issues[0]?.message ?? 'Check the scan settings.');
      return;
    }
    setSettingsError('');
    await saveSettings(parsed.data);
  }

  async function launchScan() {
    if (
      state.scan !== undefined &&
      !['completed', 'cancelled', 'failed'].includes(state.scan.status)
    ) {
      setLaunchError('A scan is already running. Return to Live scan to pause or cancel it.');
      setView('live');
      return;
    }
    const page = state.page;
    if (page?.availability !== 'ready') return;
    const validated = settingsSchema.safeParse(state.settings);
    if (!validated.success) {
      setSettingsError(validated.error.issues[0]?.message ?? 'Check the scan settings.');
      return;
    }

    setLaunchError('');
    try {
      if (!(await requestSiteAccess(page.url))) {
        setLaunchError('Site access was not granted. No scan window was opened.');
        return;
      }
      const sessionId = crypto.randomUUID();
      state.beginScan(sessionId);
      setView('live');
      try {
        await startScan(page, validated.data, sessionId);
      } catch (error: unknown) {
        failScan({
          sessionId,
          code: 'SCAN_WINDOW_BLOCKED',
          message: errorMessage(error),
          preservedWidths: [],
          retryable: true,
        });
      }
    } catch (error: unknown) {
      setLaunchError(errorMessage(error));
    }
  }

  async function sendControl(action: 'pause' | 'resume' | 'cancel') {
    const scan = state.scan;
    if (scan === undefined) return;
    try {
      await controlScan(scan.sessionId, action);
    } catch (error: unknown) {
      failScan({
        sessionId: scan.sessionId,
        code: 'SCAN_CANCELLED',
        message: errorMessage(error),
        preservedWidths: scan.progress?.testedWidths ?? [],
        retryable: true,
      });
    }
  }

  async function verifyIssue() {
    const issue = selectedIssue;
    const page = state.page;
    const scan = state.scan;
    if (issue === undefined || page === undefined || scan === undefined) return;
    state.beginVerification(issue.groupKey);
    try {
      await startIssueVerification({
        verificationId: crypto.randomUUID(),
        scanSessionId: scan.sessionId,
        groupKey: issue.groupKey,
        sourceUrl: page.url,
        type: issue.representative.type,
        element: issue.representative.element,
        originalRanges: issue.ranges.map(
          ({ startWidth, endWidth, firstFailingWidth, lastWorkingWidth }) => ({
            startWidth,
            endWidth,
            firstFailingWidth,
            ...(lastWorkingWidth === undefined ? {} : { lastWorkingWidth }),
          }),
        ),
        ...(issue.representative.amount === undefined
          ? {}
          : { originalAmount: issue.representative.amount }),
        viewportHeight: state.settings.viewportHeight,
        freezeMotion: state.settings.freezeMotion,
        waitForFonts: state.settings.waitForFonts,
        buffer: 16,
      });
    } catch (error: unknown) {
      failVerification(issue.groupKey, errorMessage(error));
    }
  }

  const scanResults = state.scan?.progress?.results;
  const selectedIssue =
    scanResults?.issueGroups.find(({ groupKey }) => groupKey === selectedIssueKey) ??
    scanResults?.issueGroups[0];
  const selectedIssueIndex = Math.max(
    0,
    scanResults?.issueGroups.findIndex(({ groupKey }) => groupKey === selectedIssue?.groupKey) ?? 0,
  );
  const currentHistorySession = history.find(({ id }) => id === state.scan?.sessionId);

  function cycleIssue(direction: -1 | 1) {
    if (scanResults === undefined || scanResults.issueGroups.length === 0) return;
    const nextIndex =
      (selectedIssueIndex + direction + scanResults.issueGroups.length) %
      scanResults.issueGroups.length;
    setSelectedIssueKey(scanResults.issueGroups[nextIndex]?.groupKey);
  }

  return (
    <div className="app-shell">
      <AppHeader ready={state.page?.availability === 'ready'} />
      <nav className="view-tabs" aria-label="LayoutRadar views">
        <button
          type="button"
          aria-current={view === 'setup' ? 'page' : undefined}
          onClick={() => setView('setup')}
        >
          Setup
        </button>
        <button
          type="button"
          aria-current={view === 'live' ? 'page' : undefined}
          disabled={state.scan === undefined}
          onClick={() => setView('live')}
        >
          Live scan
        </button>
        <button
          type="button"
          aria-current={['results', 'issue', 'compare'].includes(view) ? 'page' : undefined}
          disabled={state.scan?.progress?.results === undefined}
          onClick={() => setView('results')}
        >
          Results
        </button>
        <button
          type="button"
          aria-current={view === 'history' ? 'page' : undefined}
          onClick={() => setView('history')}
        >
          History
        </button>
        <button
          type="button"
          aria-current={view === 'settings' ? 'page' : undefined}
          onClick={() => setView('settings')}
          aria-label="Settings"
        >
          ⚙
        </button>
        <button
          type="button"
          aria-current={view === 'help' ? 'page' : undefined}
          onClick={() => setView('help')}
          aria-label="Help and privacy"
        >
          ?
        </button>
      </nav>

      {view === 'setup' ? (
        <SetupView
          page={state.page}
          settings={state.settings}
          loading={loading}
          settingsError={settingsError}
          launchError={launchError}
          connection={state.connection}
          connectionMessage={state.connectionMessage}
          onCheckConnection={() => void checkConnection()}
          onSettingsChange={(settings) => void updateSettings(settings)}
          onLaunchScan={() => void launchScan()}
        />
      ) : view === 'settings' ? (
        <SettingsView
          settings={state.settings}
          onChange={(settings) => void updateSettings(settings)}
        />
      ) : view === 'help' ? (
        <HelpView />
      ) : view === 'history' ? (
        <HistoryView
          sessions={history}
          onDelete={(id) =>
            void deleteHistorySession(id).then(() => loadHistory().then(setHistory))
          }
          onClear={() => void clearHistory().then(() => setHistory([]))}
        />
      ) : view === 'results' && scanResults !== undefined ? (
        <ResultsView
          results={scanResults}
          elapsedMs={state.scan?.progress?.elapsedMs ?? 0}
          verificationResults={state.verification.results}
          historySession={currentHistorySession}
          onSelectIssue={(groupKey) => {
            setSelectedIssueKey(groupKey);
            setView('issue');
          }}
          onNewScan={() => {
            state.clearScan();
            setSelectedIssueKey(undefined);
            setView('setup');
          }}
        />
      ) : view === 'issue' && selectedIssue !== undefined ? (
        <IssueDetailView
          issue={selectedIssue}
          onBack={() => setView('results')}
          onCompare={() => setView('compare')}
          onVerify={() => void verifyIssue()}
          verification={state.verification.results[selectedIssue.groupKey]}
          verificationProgress={
            state.verification.activeGroupKey === selectedIssue.groupKey
              ? state.verification.progress
              : undefined
          }
          verificationError={
            state.verification.activeGroupKey === undefined ? state.verification.error : undefined
          }
          verifying={state.verification.activeGroupKey === selectedIssue.groupKey}
        />
      ) : view === 'compare' && selectedIssue !== undefined && state.page !== undefined ? (
        <CompareView
          issue={selectedIssue}
          issueIndex={selectedIssueIndex}
          issueCount={scanResults?.issueGroups.length ?? 0}
          sourceUrl={state.page.url}
          viewportHeight={state.settings.viewportHeight}
          onBack={() => setView('issue')}
          onPrevious={() => cycleIssue(-1)}
          onNext={() => cycleIssue(1)}
        />
      ) : state.scan !== undefined ? (
        <LiveScan
          status={state.scan.status}
          progress={state.scan.progress}
          failure={state.scan.failure}
          keepWindowOpen={state.settings.keepScanWindowOpen}
          onControl={(action) => void sendControl(action)}
          onDone={() => {
            state.clearScan();
            setView('setup');
          }}
        />
      ) : (
        <SetupView
          page={state.page}
          settings={state.settings}
          loading={loading}
          settingsError={settingsError}
          launchError={launchError}
          connection={state.connection}
          connectionMessage={state.connectionMessage}
          onCheckConnection={() => void checkConnection()}
          onSettingsChange={(settings) => void updateSettings(settings)}
          onLaunchScan={() => void launchScan()}
        />
      )}
    </div>
  );
}

function AppHeader({ ready }: { ready: boolean }) {
  return (
    <header className="app-header">
      <div className="brand-mark" aria-hidden="true">
        <span />
      </div>
      <div>
        <p className="eyebrow">Responsive diagnostics</p>
        <h1>LayoutRadar</h1>
      </div>
      <span className={`page-status ${ready ? 'ready' : 'unavailable'}`}>
        <span aria-hidden="true" />
        {ready ? 'Ready' : 'Unavailable'}
      </span>
    </header>
  );
}

function errorMessage(value: unknown) {
  return value instanceof Error ? value.message : 'An unexpected local error occurred.';
}
