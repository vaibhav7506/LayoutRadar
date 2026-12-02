export function HelpView() {
  return (
    <main className="utility-main">
      <section className="utility-header">
        <p className="eyebrow">Reference</p>
        <h2>Help & privacy</h2>
        <p>How to read LayoutRadar’s evidence.</p>
      </section>
      <section className="detail-section help-list">
        <h3>Reading results</h3>
        <dl>
          <div>
            <dt>Boundary</dt>
            <dd>The adjacent last-working and first-failing CSS viewport widths.</dd>
          </div>
          <div>
            <dt>Confidence</dt>
            <dd>
              A deterministic score based on geometry, timing, layout model, constraints, and safe
              CSS attribution.
            </dd>
          </div>
          <div>
            <dt>Computed only</dt>
            <dd>
              The browser exposed layout values but no matching authored rule. LayoutRadar will not
              invent a file or line.
            </dd>
          </div>
          <div>
            <dt>Unresolved</dt>
            <dd>The issue has been detected but not yet verified after a code change.</dd>
          </div>
        </dl>
      </section>
      <section className="privacy-card">
        <strong>What stays local</strong>
        <p>
          Settings and up to 20 bounded scan summaries remain in Chrome local storage until you
          delete them. Form values, full HTML, page text, query strings, and raw snapshots are not
          persisted or exported; every report download is manual.
        </p>
      </section>
      <section className="detail-section">
        <h3>Keyboard</h3>
        <p className="muted">
          Use Tab and Shift+Tab to move through controls, arrow keys on the width slider, Enter or
          Space to open a range, and Escape-equivalent back controls to return from issue detail.
        </p>
      </section>
    </main>
  );
}
