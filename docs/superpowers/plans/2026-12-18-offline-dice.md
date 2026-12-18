# Offline dice finishes implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal** Give each Offline Solo player the visual picker approved in 2026-12-18-offline-table.html.

**Architecture** Keep diceSet intact and store dotStyle and light on the offline player. Share bounded finish settings between the WebGL tray and enlarged view. Use a lightweight SVG equivalent for live examples and fallback.

**Tech stack** Vanilla JS, Three.js, IndexedDB, Node tests and headless Playwright.

## Global constraints
No account, rules, physics, scoring, setup or audio changes. Existing matches retain classic dots. New seats start raised with light at -7. Keep the light in integer steps from -12 to 12.

## Review focus
Missing fields on legacy players, stale saves, inactive robot edits, WebGL loss and cache upgrade.

- [x] Add tests in tests/offline-game.test.mjs for defaults, malformed settings, legacy edits and unchanged turns. Run node --test tests/offline-game.test.mjs before and after updating offline-game.js. Preserve omitted profile fields.
- [x] Exercise the visual buttons, slider, player switches, save, cancel and reload offline in tests/offline-profiles-browser.mjs. Update offline.html, offline-profile.js and offline-profile.css. Preserve the six numbered SVG faces and accessible names.
- [x] Carry dotStyle and light through offline-ui.js, dice-table.js and dice-focus.js to dice-scene-source.js. Use curved geometry, local lighting and shadows per scene. Compare both views and fallback in separate browser contexts. Rebuild with npm run build:dice and run npm run test:dice.
- [ ] Bump package files and offline-sw.js to 0.21.0. Run npm test, local offline and emulator checks, review changes, update docs/STATUS.md and commit. Fast-forward main and publish through pages.yml after checks. Verify the live worker, assets and offline profiles.

## Execution ledger
Base 0b20b6e. Checkpoint due 19:50 Bangkok. Use the existing checkout on an isolated branch to preserve unrelated untracked work. User authorized publication from main.

Red checks caught absent new-seat defaults, zero visual choices and unchanged renderings. Green results are recorded in docs/STATUS.md. The independent review found two example discrepancies. Regression checks reproduced both before correction and passed afterward. Ruling: keep SVG for the small settings examples to avoid an extra mobile graphics context. The actual table uses the approved geometry. A separate live test profile holds a pre-update roll for release verification.
