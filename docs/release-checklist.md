# Release checklist

- [ ] Update `package.json` and `apps/extension/manifest.json` to the same version.
- [ ] Run `node scripts/generate-release-assets.mjs`.
- [ ] Run strict TypeScript, ESLint, Prettier, and the complete Vitest suite.
- [ ] Build the responsive lab and extension.
- [ ] Run `node scripts/verify-extension.mjs`.
- [ ] Complete the documented unpacked-extension smoke test on Windows, macOS, and Linux Chrome stable.
- [ ] Confirm scan cancellation, navigation failure, service-worker restart recovery, and resource cleanup.
- [ ] Audit optional host permissions, CSP, privacy text, and Chrome Web Store disclosures.
- [ ] Capture a current 1280x800 or 640x400 product screenshot.
- [ ] Run `node scripts/package-release.mjs` and upload the generated ZIP without modification.
- [ ] Follow `docs/reviewer-instructions.md` in the exact packaged build.
- [ ] Tag the release as `v<manifest version>` only after Web Store submission artifacts are frozen.
