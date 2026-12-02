# Security and privacy review

## Threat model

LayoutRadar processes untrusted page structure inside a bundled isolated-world content script. Every cross-context message is schema-validated, size-bounded, request-correlated where applicable, and rejected when it originates from a page tab instead of an extension page. The service worker alone owns tabs, windows, scripting, permissions, and storage.

## Findings

- No remote executable code, dynamic code evaluation, analytics, backend, cookies, or network upload exists.
- Host access is optional and requested for one HTTP(S) origin after a user gesture.
- Page values, HTML, full text, and unbounded computed styles are not collected.
- Reports exclude query strings, fragments, page text, accessible names, form values, raw snapshots, and authored CSS values.
- Scanner and overlay injection is explicit and cleaned on completion, cancellation, navigation, tab closure, timeout, or startup recovery.
- A session-backed managed-window registry closes stale scan, verification, and comparison popups after service-worker restart.
- Stored history is bounded to 20 sessions and approximately 3.5 MB with per-session and clear-all deletion.

## Residual risks

- Selectors and path-only routes can still contain identifiers chosen by the inspected site. Exports are always manual.
- Same-origin CSSOM access varies by stylesheet policy, so diagnostic attribution may be partial.
- Browser UI and Chrome Web Store submission remain manual trust boundaries.
