# Architecture

The implementation plan and current architectural decisions are documented in [architecture-plan.md](./architecture-plan.md). This document will evolve from the plan into the production reference as phases are completed.

## Phase 1 context map

- `apps/extension/src/sidepanel`: React presentation, accessible setup controls, and ephemeral panel state.
- `apps/extension/src/background`: MV3 service worker, active-tab classification, content injection, and validated routing.
- `apps/extension/src/content`: isolated-world receiver for safe, bounded page metadata.
- `apps/extension/src/storage`: validated `chrome.storage.local` settings adapter.
- `packages/shared-types`: cross-context schemas and TypeScript types.
- `apps/responsive-lab`: local browser target that later phases will expand into deterministic fixtures.

No DOM-dependent logic runs in the service worker. No privileged Chrome APIs are called directly from product components. The content script is bundled locally and does not evaluate page-provided code.

## Phase 2 scan lifecycle

After the user presses **Scan layout**, the side panel requests optional access only for the selected page's HTTP(S) origin. A denial leaves the page untouched and opens no window. When granted, the service worker verifies the source tab and permission, creates one unfocused popup at the exact selected URL, and injects the bundled scanner.

The scan state machine permits only these paths:

```text
preparing -> running -> completed
                 |  ^
                 v  |
               paused
preparing/running/paused -> cancelling -> cancelled
preparing/running/paused -> failed
```

The coordinator creates a coarse width plan from the selected precision. Because Chrome resizes a window's outer bounds rather than its CSS layout viewport, each measurement reads `document.documentElement.clientWidth`, calculates the browser-chrome delta, and adjusts the outer window up to four times. A width is accepted only within one CSS pixel of the requested viewport.

At each width the content scanner waits for animation frames, optional font readiness, image completion, and a quiet DOM-mutation period under a shared maximum timeout. Smooth scrolling is always disabled temporarily. The freeze-motion policy also pauses animations and removes transition duration. The diagnostic style and every observer/timer are removed after completion, cancellation, or failure.

Progress messages contain the tested-width list and only the latest measurement, keeping cross-context payloads below the protocol budget. Closing either required tab, closing the scan window, navigating, redirecting, losing content-script contact, or timing out produces a typed user-facing failure. Partial tested widths remain visible. The scan window closes automatically unless the user explicitly keeps it open.

### Current reliability boundary

Phase 2 orchestration is held active by regular progress messages while the side panel is open. Full recovery after arbitrary MV3 service-worker suspension is a Phase 10 hardening gate and is not yet claimed. Network-idle inspection is intentionally not implemented because doing it reliably would require stronger APIs or permissions; Phase 2 uses fonts, images, animation frames, and DOM mutation quietness as the safe fallback.

## Phase 3 snapshot engine

After settling, the content scanner visits at most 5,000 body elements, performs a geometry-read pass, ranks visible layout-relevant candidates, and retains a precision-dependent maximum of 160-400 elements. Interactive controls, compact text, overflow signals, viewport escape, and stable identifiers receive higher priority. A sampled flag and candidate/visited counts make incomplete coverage explicit.

Each retained element contains its resilient fingerprint, bounding geometry, scroll/client/offset dimensions, viewport-visible area, bounded text-line count, relevant computed styles only, and parent fingerprint/geometry/content box/styles. Input values, HTML, full page text, and complete computed-style objects are never collected. Text identity uses a short local hash; accessible names are capped at 80 characters.

Snapshots are validated with Zod on receipt by the service worker. The per-message ceiling is 2 MiB and element arrays are schema bounded. During the coarse sweep, the coordinator releases snapshots that cannot be boundary evidence while retaining their small issue observations. Candidate endpoint and adaptive snapshots remain available for comparisons, then all captures are released with the ephemeral scan coordinator and are not persisted.

## Phase 4 diagnostic pass

The framework-independent diagnostic engine runs pure detectors immediately against each snapshot. It currently covers document overflow, parent escape, fixed-width constraints, flex shrink failures, grid track overflow, text clipping, and compact-control wrapping. Width-specific observations carry geometry evidence, confidence, a stable issue key, and cautious investigation language.

## Phase 5 adaptive boundary search

The coordinator first runs the configured coarse sweep. It then compares adjacent observations by semantic issue identity. Each pass/fail change wider than one CSS pixel becomes a narrowing interval; the midpoint is measured and all issues reuse that capture. This repeats until every observed transition is adjacent, resolving both the start and end of a failure band to 1 px without scanning every intervening width.

Grouping requires the same detector, responsible element fingerprint, evidence shape, and root-cause candidate. Consecutive failures become a range; disjoint bands remain separate ranges inside the same group. The first failing capture is compared with its adjacent last-working capture using resilient fingerprint matching. Results retain element and parent evidence, changed computed properties, and geometry deltas.

The width-map model partitions the full configured range into passing, warning, and failing segments. Scan results expose coarse/adaptive counts and grouped ranges in the terminal side-panel view. A 5,000-width ceiling stops pages with pathological responsive churn rather than exhausting extension memory.

Phase 9 adds a separate targeted-verification coordinator. It scans only the prior failure range plus a bounded buffer, reuses viewport compensation and adaptive 1 px narrowing, fingerprints the responsible element, and classifies the outcome as fixed, improved, still failing, regressed, or changed. Completed scans are converted to sanitized summaries and retained locally under both a 20-session and approximate 3.5 MB ceiling. The side panel owns explicit JSON, Markdown, and diagnostic-log downloads plus per-session and clear-all deletion.

## Phase 6 root-cause ranking

High-priority candidate elements receive bounded authored-rule evidence from accessible CSSOM stylesheets. The collector inspects at most 3,000 rules, associates at most 100 matches, retains at most 20 rules per element, and never reads inaccessible cross-origin rule bodies. It records complete, partial, or unavailable source discovery. Stylesheet labels, selectors, declarations, active media-query context, importance, and computed-value override signals are included where safe. Source lines are omitted because standard CSSOM does not reliably expose them.

The pure diagnostic engine ranks multiple candidates using detector relevance, a measured required-minus-available width equation, exact-boundary timing, layout-model relevance, active authored declarations, property changes, and intentional-layout penalties. Fixed sizing, parent constraints, flex minimums, grid tracks, intrinsic width, overflow policy, and text formatting have detector-specific candidates. Scores and confidence labels are deterministic; unsupported cases fall back to low-confidence computed evidence with an explicit completeness message.

## Phase 7 side-panel information architecture

The panel now has navigable Setup, Live scan, Results, Settings, and Help/privacy surfaces plus an issue-detail route. Completed scans open Results automatically. Its keyboard-operable radar encodes state with symbols as well as colour, supports segment selection, a range playhead, exact numeric widths, and issue-type filtering. Summary metrics and issue cards lead to boundary comparisons, ranked causes, related CSS, and copy-selector actions. Native controls, focus-visible styling, responsive grids, monospace measurements, empty/loading/error states, theme variables, and a 320–360 px fallback keep the interface usable in narrow side panels.

## Phase 8 overlay and comparison system

Issue detail opens a dedicated extension-managed popup at the exact comparison width; the original tab is never resized. The background coordinator validates existing origin access, preserves the exact URL, rejects redirects, injects only the bundled content script, and applies measured outer-window compensation until the CSS viewport is within 1 px.

The renderer mounts one fixed, layout-contained host with a closed Shadow DOM and `pointer-events: none`. It draws a solid failing outline, dashed last-working ghost, parent boundary, viewport edge, dimensions, striped overflow, and cross-hatched collision geometry when such evidence exists. Labels choose a light or dark high-contrast palette from the inspected element’s background. Overlay, side-by-side, and reduced-motion-safe flicker modes use stored comparison geometry; unlocked mode follows the live matched element while locked mode preserves recorded evidence.

The Compare view synchronizes the popup to a bounded playhead, toggles visibility and geometry locking, and cycles result elements. Explicit close/unmount messages remove the host and window; navigation, page teardown, a ten-minute safety expiry, and window closure also remove or invalidate the overlay. No overlay control is placed in the inspected page, so normal clicks and keyboard shortcuts are untouched.
