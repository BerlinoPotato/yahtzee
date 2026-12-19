# Physical Dice boarding pass implementation plan

**Goal** Give hosts the approved boarding pass for existing and new Physical Dice games.
**Architecture** Share the issue-code action and local pass renderer between the two host views. Use the saved game length when the existing service omits it. Leave codes, private links, access checks and scoring on their existing paths.
**Tech stack** Vanilla JavaScript, Firebase emulators and Playwright.
**Spec** The Physical Dice extension of option D in the local 2026-12-19-invite-badges.html review.

## Review focus
Private link continuity, code replacement, legacy service responses, PIN separation and image failure.

### Task 1. Existing game controls
- [x] Add a rendering assertion in tests/views.test.mjs and extend tests/invite-pin-browser.mjs for reopened Physical games. Observe the old button and missing pass.
- [x] Use Invite badge for the player action in views.js and online-views.js. Pass the configured round count to invite-ui.js and use boarding-pass.js for both modes.
- [x] Verify the saved link stays usable, PIN replacement, wrong PIN, guest entry and an unchanged Online route.

### Task 2. Release
- [x] Bump client and worker versions. Run focused suites and review the diff.
- [x] Record results in docs/STATUS.md and publish only with approval. Verify published assets and the public code entry screen.
