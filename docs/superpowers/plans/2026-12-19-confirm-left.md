# Score confirmation controls implementation plan

**Goal** Put Confirm within reach of the scoring column and make Cancel easy to distinguish.
**Spec** Approved December 19 offline review in 2026-12-19-roll-confirm.html.
**Architecture** Change the markup and layout of the shared confirmation footer only. Preserve action handlers, drag behavior and scoring.
**Tech stack** Vanilla JavaScript, CSS and Playwright.

## Review focus
Zero scores, combined bonuses, keyboard order, narrow screens, short landscape screens and avoiding accidental confirmation on drag.

### Task 1. Footer
- [x] Extend tests/round-polish-browser.mjs to verify left-first order, size and color. Run against the old UI and observe failure.
- [x] Reorder the two buttons in round-ui.js. In round-ui.css use a two-to-one grid, a 68 px primary button, 56 px in short landscape, and a light-red Cancel with high contrast support.
- [x] Verify both drag targets, focus order, cancellation, confirmation and saved state.

### Task 2. Release
- [x] Update package.json, package-lock.json and offline-sw.js. Review and merge after checks pass.
- [ ] Publish Pages and verify assets, worker and live interaction. Record evidence in docs/STATUS.md.
