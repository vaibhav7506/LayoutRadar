import { useId } from 'react';

import {
  themePreferenceSchema,
  type InspectedPage,
  type LayoutRadarSettings,
} from '@layoutradar/shared-types';

interface SetupViewProps {
  page: InspectedPage | undefined;
  settings: LayoutRadarSettings;
  loading: boolean;
  settingsError: string;
  launchError: string;
  connection: 'idle' | 'checking' | 'connected' | 'failed';
  connectionMessage: string;
  onCheckConnection: () => void;
  onSettingsChange: (settings: LayoutRadarSettings) => void;
  onLaunchScan: () => void;
}

const RESTRICTED_COPY =
  'LayoutRadar cannot inspect this browser-managed page. Open a normal website or localhost application.';

export function SetupView(props: SetupViewProps) {
  const update = (changes: Partial<LayoutRadarSettings>) =>
    props.onSettingsChange({ ...props.settings, ...changes });

  return (
    <>
      <main>
        <section aria-labelledby="page-heading" className="panel-section">
          <SectionHeading number="01" title="Page" id="page-heading" />
          {props.loading ? (
            <p className="muted" role="status">
              Reading the active tab...
            </p>
          ) : (
            <PageSummary page={props.page} />
          )}
          <button
            className="secondary-button"
            type="button"
            disabled={props.page?.availability !== 'ready' || props.connection === 'checking'}
            onClick={props.onCheckConnection}
          >
            {props.connection === 'checking' ? 'Checking...' : 'Test page connection'}
          </button>
          <p className={`connection-note ${props.connection}`} role="status" aria-live="polite">
            <span aria-hidden="true">{props.connection === 'connected' ? '●' : '○'}</span>
            {props.connectionMessage}
          </p>
        </section>

        <section aria-labelledby="range-heading" className="panel-section">
          <SectionHeading number="02" title="Viewport range" id="range-heading" />
          <div className="field-grid">
            <NumberField
              label="Minimum"
              value={props.settings.minimumWidth}
              onChange={(minimumWidth) => update({ minimumWidth })}
            />
            <NumberField
              label="Maximum"
              value={props.settings.maximumWidth}
              onChange={(maximumWidth) => update({ maximumWidth })}
            />
            <NumberField
              label="Height"
              value={props.settings.viewportHeight}
              onChange={(viewportHeight) => update({ viewportHeight })}
            />
          </div>
          {props.settingsError !== '' && (
            <p className="field-error" role="alert">
              {props.settingsError}
            </p>
          )}
        </section>

        <section aria-labelledby="precision-heading" className="panel-section">
          <SectionHeading number="03" title="Scan precision" id="precision-heading" />
          <fieldset className="precision-grid">
            <legend className="sr-only">Choose scan precision</legend>
            {(['fast', 'balanced', 'precise'] as const).map((precision) => (
              <label
                key={precision}
                className={props.settings.precision === precision ? 'selected' : ''}
              >
                <input
                  type="radio"
                  name="precision"
                  value={precision}
                  checked={props.settings.precision === precision}
                  onChange={() => update({ precision })}
                />
                <span>{capitalize(precision)}</span>
                <small>
                  {precision === 'fast' ? '16 px' : precision === 'balanced' ? '8 px' : '2 px'}
                </small>
              </label>
            ))}
          </fieldset>
        </section>

        <section aria-labelledby="behavior-heading" className="panel-section compact">
          <SectionHeading number="04" title="Page behavior" id="behavior-heading" />
          <Toggle
            label="Freeze animations"
            checked={props.settings.freezeMotion}
            onChange={(freezeMotion) => update({ freezeMotion })}
          />
          <Toggle
            label="Wait for web fonts"
            checked={props.settings.waitForFonts}
            onChange={(waitForFonts) => update({ waitForFonts })}
          />
          <Toggle
            label="Keep scan window open"
            checked={props.settings.keepScanWindowOpen}
            onChange={(keepScanWindowOpen) => update({ keepScanWindowOpen })}
          />
        </section>

        <section aria-labelledby="appearance-heading" className="panel-section compact">
          <SectionHeading number="05" title="Appearance" id="appearance-heading" />
          <label className="select-field">
            <span>Theme</span>
            <select
              value={props.settings.theme}
              onChange={(event) =>
                update({ theme: themePreferenceSchema.parse(event.target.value) })
              }
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </section>
      </main>

      <footer className="action-bar">
        <div>
          <span className="action-label">Temporary scan window</span>
          <span className="action-detail">Access requested for this site only</span>
          {props.launchError !== '' && (
            <span className="action-error" role="alert">
              {props.launchError}
            </span>
          )}
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={props.page?.availability !== 'ready' || props.settingsError !== ''}
          onClick={props.onLaunchScan}
        >
          Scan layout
        </button>
      </footer>
    </>
  );
}

function SectionHeading({ id, number, title }: { id: string; number: string; title: string }) {
  return (
    <h2 id={id}>
      <span>{number}</span>
      {title}
    </h2>
  );
}

function PageSummary({ page }: { page: InspectedPage | undefined }) {
  if (page === undefined)
    return <p className="error-card">The active tab could not be read. Try reopening the panel.</p>;
  if (page.availability !== 'ready')
    return <p className="error-card">{page.reason ?? RESTRICTED_COPY}</p>;
  return (
    <div className="page-card">
      <div className="page-favicon" aria-hidden="true">
        {page.origin.charAt(8).toUpperCase() || 'W'}
      </div>
      <div>
        <strong>{page.title}</strong>
        <span>{page.origin}</span>
        <code title={page.url}>{compactUrl(page.url)}</code>
      </div>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <label htmlFor={id}>
      <span>{label}</span>
      <span className="number-input">
        <input
          id={id}
          type="number"
          min="240"
          max="10000"
          value={value}
          onChange={(event) => {
            const next = event.currentTarget.valueAsNumber;
            if (Number.isFinite(next)) onChange(next);
          }}
        />
        <small>px</small>
      </span>
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="toggle-track" aria-hidden="true">
        <span />
      </span>
    </label>
  );
}

function compactUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}`.slice(0, 90) || '/';
  } catch {
    return value.slice(0, 90);
  }
}
function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
