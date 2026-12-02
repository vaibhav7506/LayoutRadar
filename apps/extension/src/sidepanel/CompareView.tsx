import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ElementGeometry,
  GroupedIssue,
  OverlayMode,
  OverlayRenderPayload,
} from '@layoutradar/shared-types';

import { closeOverlay, showOverlay } from '../shared/chrome-api';

interface CompareViewProps {
  issue: GroupedIssue;
  issueIndex: number;
  issueCount: number;
  sourceUrl: string;
  viewportHeight: number;
  onBack: () => void;
  onPrevious: () => void;
  onNext: () => void;
}

export function CompareView({
  issue,
  issueIndex,
  issueCount,
  sourceUrl,
  viewportHeight,
  onBack,
  onPrevious,
  onNext,
}: CompareViewProps) {
  const comparisonRange = issue.ranges.find(({ comparison }) => comparison !== undefined);
  const comparison = comparisonRange?.comparison;
  const sessionId = useRef(crypto.randomUUID());
  const [mode, setMode] = useState<OverlayMode>('overlay');
  const [visible, setVisible] = useState(true);
  const [locked, setLocked] = useState(false);
  const [playhead, setPlayhead] = useState(
    comparison?.failingWidth ?? issue.ranges[0]?.firstFailingWidth ?? 320,
  );
  const [state, setState] = useState<'idle' | 'opening' | 'open' | 'failed'>('idle');
  const [message, setMessage] = useState(
    'Open a dedicated comparison window to inspect this issue.',
  );

  useEffect(() => {
    setPlayhead(comparison?.failingWidth ?? issue.ranges[0]?.firstFailingWidth ?? 320);
  }, [comparison?.failingWidth, issue.groupKey, issue.ranges]);

  const handleFailure = useCallback((error: unknown) => {
    setState('failed');
    setMessage(
      error instanceof Error ? error.message : 'The comparison window could not be opened.',
    );
  }, []);

  const updateOverlay = useCallback(async () => {
    if (comparison === undefined) return;
    const payload: OverlayRenderPayload = {
      sessionId: sessionId.current,
      sourceUrl,
      targetWidth: playhead,
      viewportHeight,
      title: issue.representative.title,
      selector: issue.representative.element.primarySelector,
      mode,
      visible,
      locked,
      comparison,
    };
    await showOverlay(payload);
    setState('open');
    setMessage(`Comparison window synchronized at ${playhead} px.`);
  }, [
    comparison,
    issue.representative,
    locked,
    mode,
    playhead,
    sourceUrl,
    viewportHeight,
    visible,
  ]);

  useEffect(() => {
    if (state !== 'open' || comparison === undefined) return;
    const timer = window.setTimeout(() => {
      void updateOverlay().catch(handleFailure);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [comparison, handleFailure, state, updateOverlay]);

  useEffect(
    () => () => {
      if (state === 'open') void closeOverlay(sessionId.current);
    },
    [state],
  );

  async function openOverlay() {
    setState('opening');
    setMessage('Opening the isolated comparison window…');
    try {
      await updateOverlay();
    } catch (error: unknown) {
      await closeOverlay(sessionId.current).catch(() => undefined);
      handleFailure(error);
    }
  }

  if (comparison === undefined) {
    return (
      <main className="compare-main">
        <button type="button" className="back-button" onClick={onBack}>
          ← Issue detail
        </button>
        <section className="empty-state compare-empty">
          <strong>Comparison unavailable</strong>
          <p>
            This issue begins at the configured scan edge, so LayoutRadar has no adjacent working
            geometry to display.
          </p>
        </section>
      </main>
    );
  }

  const minimum = comparisonRange?.lastWorkingWidth ?? comparison.workingWidth;
  const maximum = comparisonRange?.endWidth ?? comparison.failingWidth;
  return (
    <main className="compare-main">
      <button type="button" className="back-button" onClick={onBack}>
        ← Issue detail
      </button>
      <header className="compare-header">
        <p className="eyebrow">Visual evidence</p>
        <h2>Compare boundary</h2>
        <p>{issue.representative.title}</p>
      </header>

      <section className="comparison-preview" aria-label="Side-by-side geometry comparison">
        <GeometryPreview
          label="Last working"
          width={comparison.workingWidth}
          kind="working"
          geometry={comparison.elementBefore.geometry}
        />
        <GeometryPreview
          label="First failing"
          width={comparison.failingWidth}
          kind="failing"
          geometry={comparison.elementAfter.geometry}
        />
      </section>

      <section className="compare-controls" aria-labelledby="compare-mode-title">
        <h3 id="compare-mode-title">Page overlay mode</h3>
        <fieldset className="mode-switcher">
          <legend className="sr-only">Comparison mode</legend>
          {(['overlay', 'side-by-side', 'flicker'] as const).map((item) => (
            <label className={mode === item ? 'selected' : ''} key={item}>
              <input
                type="radio"
                name="compare-mode"
                value={item}
                checked={mode === item}
                onChange={() => setMode(item)}
              />
              <span>{item.replace('-', ' ')}</span>
            </label>
          ))}
        </fieldset>
        <label className="compare-playhead">
          <span>Viewport</span>
          <input
            type="range"
            min={minimum}
            max={maximum}
            value={playhead}
            onChange={(event) => setPlayhead(Number(event.currentTarget.value))}
          />
          <output>{playhead} px</output>
        </label>
        <div className="overlay-toggles">
          <label className="toggle">
            <span>Show overlay</span>
            <input
              type="checkbox"
              checked={visible}
              onChange={(event) => setVisible(event.currentTarget.checked)}
            />
            <span className="toggle-track" aria-hidden="true">
              <span />
            </span>
          </label>
          <label className="toggle">
            <span>Lock recorded geometry</span>
            <input
              type="checkbox"
              checked={locked}
              onChange={(event) => setLocked(event.currentTarget.checked)}
            />
            <span className="toggle-track" aria-hidden="true">
              <span />
            </span>
          </label>
        </div>
        <button
          type="button"
          className="primary-button compare-open"
          disabled={state === 'opening'}
          onClick={() => void openOverlay()}
        >
          {state === 'open'
            ? 'Resync comparison'
            : state === 'opening'
              ? 'Opening…'
              : 'Open comparison window'}
        </button>
        <p className={`compare-message ${state}`} aria-live="polite">
          {message}
        </p>
      </section>

      <section className="cycle-controls" aria-label="Cycle affected elements">
        <button
          type="button"
          className="secondary-button"
          disabled={issueCount <= 1}
          onClick={onPrevious}
        >
          ← Previous
        </button>
        <span>
          {issueIndex + 1} / {issueCount}
        </span>
        <button
          type="button"
          className="secondary-button"
          disabled={issueCount <= 1}
          onClick={onNext}
        >
          Next →
        </button>
      </section>
      <p className="compare-footnote">
        The inspection window is extension-managed. Its Shadow DOM overlay does not enter page flow
        or capture page clicks.
      </p>
    </main>
  );
}

function GeometryPreview({
  label,
  width,
  kind,
  geometry,
}: {
  label: string;
  width: number;
  kind: string;
  geometry: ElementGeometry;
}) {
  const scale = Math.min(1, 130 / Math.max(width, geometry.right, 1));
  return (
    <div className={`geometry-preview ${kind}`}>
      <strong>{label}</strong>
      <span>{width} px</span>
      <div>
        <i
          style={{
            left: geometry.left * scale,
            top: Math.max(0, geometry.top) * 0.08,
            width: Math.max(3, geometry.width * scale),
            height: Math.max(3, geometry.height * 0.08),
          }}
        />
      </div>
      <code>
        {geometry.width} × {geometry.height}
      </code>
    </div>
  );
}
