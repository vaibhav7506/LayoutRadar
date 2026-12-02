# Phase 10 performance audit

## Production artifacts

| Artifact                  |  Minified |     Gzip |
| ------------------------- | --------: | -------: |
| Side-panel JavaScript     | 332.32 kB | 96.82 kB |
| Side-panel CSS            |  27.18 kB |  5.46 kB |
| Service worker            | 176.13 kB | 40.55 kB |
| Content script            | 105.21 kB | 29.13 kB |
| Responsive-lab JavaScript | 194.96 kB | 61.21 kB |
| Responsive-lab CSS        |   1.36 kB |  0.62 kB |

Vite production minification and tree shaking are enabled. Production source maps are absent. There are no external fonts, images, scripts, stylesheets, preconnects, or runtime network dependencies. The side panel uses static CSS rather than CSS-in-JS.

## Runtime review

- The 320 px responsive-lab browser run had no horizontal document overflow.
- The 400 px side-panel run had no horizontal document overflow and no console errors.
- Scan progress retains only the latest measurement, while result, snapshot, issue, range, history, and message payloads all have explicit count or byte ceilings.
- Scanner MutationObservers, tab listeners, abort listeners, timers, overlay ports, page-hide listeners, blob URLs, and temporary windows have explicit cleanup paths.
- A session-backed registry closes stale managed windows after service-worker restart.

## Trace limitation

The dedicated Chrome DevTools performance-trace MCP service was not configured in the managed environment, so Phase 10 does not record or invent LCP, INP, CLS, FCP, TBT, or Speed Index values. Run a cold-load DevTools or Lighthouse trace against the packaged extension and responsive lab during the native Chrome release matrix. This missing measurement does not affect the static bundle, lifecycle, or local browser checks above.
