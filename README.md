# LayoutRadar

**Find the exact width where your layout breaks - and the CSS constraint responsible.**

LayoutRadar is a local-first Chrome extension that scans a user-selected webpage across viewport widths, detects responsive-layout failures, and preserves the evidence needed to explain and verify them.

> Current status: Phase 10 release candidate. The full local-first workflow, service-worker restart recovery, release assets, audits, and versioned Chrome Web Store packaging are implemented.

## Why

Manual responsive previews sample a few familiar widths. Layout failures often begin between those presets, while the responsible min-content, grid, flex, or fixed-size constraint remains hidden. LayoutRadar is designed to find that exact transition and compare the last working layout with the first failing one.

## How the current scan works

1. The user selects a normal HTTP(S) page and presses **Scan layout**.
2. Chrome requests optional access for that origin only.
3. LayoutRadar opens one unfocused temporary window at the selected URL.
4. It compensates the outer window size until the measured CSS viewport reaches each target width.
5. The page settles across animation frames, optional font readiness, images, and a DOM-mutation quiet period.
6. It adaptively probes pass/fail transitions until their exact 1 px boundaries are known.
7. It ranks geometry, parent, flex, grid, intrinsic-width, text, and safe authored-rule evidence.
8. Issue detail can open a dedicated comparison window with overlay, side-by-side, and flicker modes.
9. A focused rescan can classify an issue as fixed, improved, still failing, regressed, or changed.
10. Completed scans are retained locally with delete, clear-all, and sanitized JSON, Markdown, and diagnostic-log exports.

Each settled width produces a bounded geometry/style snapshot and evidence-backed suspected issues. Completed scans open a dedicated results view with a non-colour-only width radar, exact-width playhead, filters, issue cards, mathematical comparisons, ranked causes, and cautious investigation guidance.

## Architecture

The React side panel sends validated commands to an MV3 service worker. The worker owns tab, window, permission, and lifecycle coordination. A bundled isolated-world content scanner performs bounded page settling and measurement. Pure width planning, lifecycle transitions, and viewport compensation remain independent of Chrome APIs and are covered by unit tests. See [the architecture plan](docs/architecture-plan.md) and [current architecture](docs/architecture.md).

## Privacy

There is no account, backend, analytics, remote code, or automatic upload. Settings and a bounded 20-session scan history are stored in `chrome.storage.local`. Reports omit page text, accessible names, authored CSS values, query strings, and fragments. See [privacy](docs/privacy.md) and [permissions](docs/permissions.md).

## Development

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm verify:extension
pnpm release:assets
pnpm release:package
```

Load `apps/extension/dist` as an unpacked Chrome extension. Run `pnpm dev:lab` for the local test target. The core detector fixture declares a known 639–700 px failure band for boundary smoke testing.

## Current limitations

- Collision, sticky-boundary, and occluded-interactive detectors still require richer stacking and visibility evidence.
- Chrome-managed pages and the Chrome Web Store cannot be inspected.
- Exact authored CSS source lines are not available for every stylesheet.
- Full recovery after arbitrary MV3 service-worker suspension remains a production-hardening gate.
- Reliable network-idle inspection is unavailable without stronger instrumentation; the safe fallback settles fonts, images, animation frames, and DOM mutations.

## Release

The ten-phase implementation plan is complete and tracked in [PROGRESS.md](PROGRESS.md). Before submission, complete the native Chrome matrix in [the release checklist](docs/release-checklist.md). Post-v1 possibilities - such as non-Chromium browsers, teams, CI, Figma, Storybook, source maps, and AI-assisted fixes - remain intentionally deferred.

## Contributing

Keep modules focused, add a deterministic fixture and regression test for detector changes, validate all cross-context input, and avoid collecting page content unnecessary for layout diagnosis.

## Chrome Web Store

Store link: _available after production hardening and review_.

## License

Copyright 2026. All rights reserved while the project license is being finalized.
