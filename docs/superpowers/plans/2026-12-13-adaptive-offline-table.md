# Adaptive Offline Solo implementation plan

> Execute with Superpowers subagent-driven-development. Approved spec: ../specs/2026-12-13-adaptive-offline-table.html

Goal: deliver the approved responsive Offline Solo table, preserving private local matches and existing online and physical behavior.
Stack: vanilla JS/CSS, IndexedDB, Three.js, service worker, GitHub Pages. No provider or billing changes.
Development started at 13:09 Bangkok, first checkpoint due 13:39. Real-device status-bar and orientation evidence tracked separately in STATUS. Review risks: legacy dice profiles; six-player round completion; landscape and long names; gesture cancellation; service-worker upgrade continuity.

- [x] Profiles and finishes. Pin a red six-player and legacy-save test. Extend offline-game.js and the offline setup/profile editor; reuse the dice set resolver, including opaque base, faint art and all pips on six faces. Check JS and actual rendered controls.
- [x] Scorecard. Pin red browser layout assertions; change offline rendering in views.js and offline-ui.css, preserving category help, current-column highlighting and historical read-only scores. Test two to six columns, both orientations, totals, square score choices and navy confirmation.
- [x] Dice controls. Pin red gesture tests. Extend offline-only paths in dice-focus.js, dice-table.js and their styles; square opener, hold menu, independent grip and grouped dice movement, centered robot rolls, size and speed. Check touch cancellation, keyboard and shared live callers.
- [x] Integration. Move history to Settings and compare to opener menu; persist local tone, timing, scale and automatic view preferences. Use approved audio sample for committed offline Yahtzee. Bump frontend and cache version. Verify saved match, build assets, browser offline behavior and component boundaries. Review and publish via existing manual Pages workflow; check public install and report hardware evidence separately.
