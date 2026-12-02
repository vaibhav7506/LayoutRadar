# Chrome Web Store reviewer instructions

1. Load the submitted ZIP as an unpacked extension or install the review build.
2. Open `http://127.0.0.1:4173/fixtures/core-detectors.html?fixture=fixed` from the bundled responsive-lab instructions, or any normal HTTP(S) test page.
3. Click the LayoutRadar toolbar action. Confirm the native side panel opens and identifies the active page.
4. Select 620-720 px, choose balanced precision, and start a scan. Grant access to that origin when Chrome prompts.
5. Confirm one temporary unfocused scan window opens, progress updates, and the result identifies the known 639 px boundary.
6. Open issue detail and comparison. Confirm the isolated comparison popup renders the stored and live geometry, then closes cleanly.
7. Correct the fixture or use a non-failing page, choose **Verify fix**, and confirm the targeted result is classified.
8. Open History, export each report type, delete one session, and use the guarded clear-all action.
9. During a scan, reload the extension service worker. On the next extension interaction, confirm stale managed popups are closed and a new scan can start.

No account, external service, payment, or reviewer credential is required.
