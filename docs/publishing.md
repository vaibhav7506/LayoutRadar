# Publishing

The release pipeline produces a versioned Chrome Web Store ZIP:

1. Install dependencies with `pnpm install`.
2. Run `pnpm build`.
3. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
4. Select `apps/extension/dist`.
5. Open a normal website or `pnpm dev:lab`, click the LayoutRadar action, and use **Test page connection**.
6. Choose a narrow range such as 320-360 px, press **Scan layout**, grant access to that origin, and verify one temporary window opens without repeatedly taking focus.
7. Pause and resume after at least one width, then cancel and confirm the temporary window closes. Repeat and allow completion; verify the tested-width count.
8. Navigate or close the scan window during another run and verify a typed, retryable error appears with preserved widths.

9. Run `node scripts/generate-release-assets.mjs`, rebuild, and run `node scripts/verify-extension.mjs`.
10. Run `node scripts/package-release.mjs`. Upload the versioned ZIP from `release/` without modifying it.
11. Complete [the release checklist](release-checklist.md) and follow [the reviewer instructions](reviewer-instructions.md) against the packaged build.

The managed test browser cannot install unpacked local extensions, so steps 3-8 remain required on Chrome stable before submission.
