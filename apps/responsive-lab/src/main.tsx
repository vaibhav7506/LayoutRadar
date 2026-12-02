import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

export function Lab() {
  return (
    <main>
      <header>
        <span>LayoutRadar / Internal</span>
        <a href="#fixtures">Fixture index</a>
      </header>
      <section className="hero">
        <p className="kicker">Responsive test laboratory</p>
        <h1>
          Known failures.
          <br />
          Exact boundaries.
        </h1>
        <p>
          This local page is the controlled target for detector and browser orchestration tests. It
          includes deterministic passing, failing, and intentionally excluded layouts for local
          release testing.
        </p>
      </section>
      <section id="fixtures" className="fixtures" aria-labelledby="fixtures-title">
        <div>
          <p>Fixture set</p>
          <h2 id="fixtures-title">9 deterministic cases</h2>
        </div>
        <ol>
          <li>
            <span>01</span>Fixed-width overflow
          </li>
          <li>
            <span>02</span>Flex minimum sizing
          </li>
          <li>
            <span>03</span>Grid track overflow
          </li>
          <li>
            <span>04</span>Compact text wrapping
          </li>
          <li>
            <span>05</span>Intentional exclusions
          </li>
          <li>
            <span>06</span>
            <a href="/fixtures/static-snapshot.html">Static snapshot fixture</a>
          </li>
          <li>
            <span>07</span>
            <a href="/fixtures/core-detectors.html?fixture=overflow">Core detector fixtures</a>
          </li>
          <li>
            <span>08</span>Seven failure families
          </li>
          <li>
            <span>09</span>Intentional ellipsis exclusion
          </li>
        </ol>
      </section>
    </main>
  );
}

const root = document.querySelector('#root');
if (root === null) throw new Error('Lab root missing.');
createRoot(root).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
