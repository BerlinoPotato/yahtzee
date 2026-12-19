# Offline Solo 0.24.0 implementation plan

**Goal** Apply the approved saved robot profile, bonus label and throw preview.
**Architecture** Keep profile changes inside IndexedDB transactions. Share the setup radio template. Vary only the compact WebGL simulation after outcomes are known.
**Tech stack** Vanilla modules, Three.js, Cannon, Node tests and Playwright.
Checkpoint due 13:29 Bangkok on December 19.

- [ ] Add failing robot decision and legacy restoration checks in tests/robot-strategy.test.mjs. Validate profile edits in offline-game.js and retain the current hand's strategy.
- [ ] Check saved profiles, bonus text and throws in headless Chrome. Update offline-ui.js, offline.html, styles, views.js and dice-scene-source.js. Rebuild and rerun with both timings.
- [ ] Bump release, review diff, test local continuity and manual Online fallback, fast-forward main and verify Pages and service versions.
