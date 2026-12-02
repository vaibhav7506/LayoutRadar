import type { LayoutRadarSettings } from '@layoutradar/shared-types';

export function SettingsView({
  settings,
  onChange,
}: {
  settings: LayoutRadarSettings;
  onChange: (settings: LayoutRadarSettings) => void;
}) {
  return (
    <main className="utility-main">
      <section className="utility-header">
        <p className="eyebrow">Preferences</p>
        <h2>Settings</h2>
        <p>Local scanning and appearance preferences.</p>
      </section>
      <section className="detail-section">
        <h3>Appearance</h3>
        <label className="select-field">
          <span>Theme</span>
          <select
            value={settings.theme}
            onChange={(event) =>
              onChange({
                ...settings,
                theme: event.currentTarget.value as LayoutRadarSettings['theme'],
              })
            }
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </section>
      <section className="detail-section">
        <h3>Page behavior</h3>
        <SettingToggle
          label="Freeze animations while scanning"
          checked={settings.freezeMotion}
          onChange={(checked) => onChange({ ...settings, freezeMotion: checked })}
        />
        <SettingToggle
          label="Wait for document fonts"
          checked={settings.waitForFonts}
          onChange={(checked) => onChange({ ...settings, waitForFonts: checked })}
        />
        <SettingToggle
          label="Keep temporary window open"
          checked={settings.keepScanWindowOpen}
          onChange={(checked) => onChange({ ...settings, keepScanWindowOpen: checked })}
        />
      </section>
      <section className="privacy-card">
        <strong>Local by design</strong>
        <p>
          No account, backend, analytics, or automatic upload. Settings remain in Chrome local
          storage.
        </p>
      </section>
    </main>
  );
}

function SettingToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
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
