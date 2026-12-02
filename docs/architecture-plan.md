# LayoutRadar architecture plan

## Product boundary

LayoutRadar has one job: locate, explain, and verify responsive-layout failures on a page the user explicitly chooses. The extension is local-only. It does not include accounts, telemetry, remote analysis, or automatic CSS editing.

## Delivery sequence

1. **Foundation:** establish the MV3 contexts, validated message protocol, settings persistence, side-panel shell, content connection, and responsive-lab shell.
2. **Scan orchestration:** request origin-scoped access after user intent, open one managed scan window, resize its content viewport, settle the page, and support cancellation and recovery.
3. **Snapshots:** collect a bounded set of layout-relevant elements, geometry, fingerprints, relevant styles, and parent evidence.
4. **Detectors:** produce evidence-backed failures with conservative exclusions.
5. **Boundaries:** coarse-sweep widths, narrow transitions to one CSS pixel, group stable issue identities, and preserve boundary comparisons.
6. **Diagnosis:** rank deterministic root-cause candidates and attribute authored CSS only when the browser exposes reliable source information.
7. **Product UI:** build the width radar and complete setup, progress, results, detail, compare, verification, settings, and privacy views.
8. **Overlay:** render isolated, non-layout-affecting evidence in a Shadow DOM root.
9. **Verification and export:** rescan a buffered issue range, classify the outcome, retain bounded local history, and export redacted reports.
10. **Hardening:** complete browser E2E coverage, performance/security/accessibility audits, store assets, packaging, and reviewer documentation.

Each phase is gated by type checking, linting, relevant tests, documentation, and a truthful entry in `PROGRESS.md`.

## Runtime contexts

```text
Side panel (React)
  | validated commands/results
  v
MV3 service worker ---- chrome.storage.local
  | tab-scoped validated messages
  v
Content script (isolated world)
  | safe DOM reads / Shadow DOM overlay
  v
User-selected page

Phase 2 adds:
Service worker ---- one extension-managed scan window
```

- The **side panel** owns presentation and ephemeral UI state.
- The **service worker** owns privileged Chrome API coordination and durable lifecycle state; it never performs DOM measurement.
- The **content script** is the only Phase 1 page-adjacent component. It accepts a small validated protocol and returns sanitized metadata.
- Pure scan and diagnosis algorithms live in packages without Chrome dependencies so they can run in unit tests and, later, workers.

## Message and trust boundary

All cross-context messages use a discriminated union defined in `@layoutradar/shared-types` and are parsed with Zod at the receiver. Phase 1 supports `PING_REQUESTED` and `PING_RESPONDED`. A response includes a request nonce, sanitized page metadata, and the sender tab identity added by the service worker. Unknown or oversized input is rejected. DOM nodes and page HTML never cross the boundary.

The panel talks to the active tab through a service-worker adapter. This keeps tab checks and restricted-page handling out of React. Later scan messages will additionally require cryptographically random session IDs and expected tab/window IDs.

## Permissions

Phase 1 requests `activeTab`, `scripting`, `storage`, `sidePanel`, and `tabs`. HTTP(S) access is optional and is not granted at installation. Static content-script matches are intentionally absent: after the user invokes LayoutRadar, the service worker injects the bundled content script into that active tab. Phase 2 will request origin-scoped optional access only after the user starts a scan.

## Storage

Phase 1 stores only user settings in `chrome.storage.local`, behind a typed adapter with schema validation and safe defaults. Scan sessions will use IndexedDB in Phase 9, with origin/route indexing, retention limits, explicit deletion, and no form values or full page content.

## Cleanup and recovery

The Phase 1 content script is idempotent and does not mutate page layout. Future scan resources—observers, freeze-motion styles, overlay roots, timers, and scan-window handles—must be registered with a per-session cleanup scope. The service worker will persist minimal orchestration state so suspension never implies that a scan silently succeeded.

## Browser limitations

Chrome does not expose a direct API for setting a normal tab's layout viewport to an arbitrary width. The planned scan window will resize browser outer bounds, then measure `document.documentElement.clientWidth` and iteratively compensate for window chrome. Exact source lines are not guaranteed for cross-origin or inaccessible stylesheets; computed-style evidence is the documented fallback.
