# Offline Solo strategies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Choose a fixed style per robot before starting Offline Solo.

**Architecture:** Store validated IDs on new robot seats. A pure decision function evaluates legal outcomes and returns one existing action. Use native radios and decorative inline SVG.

**Tech Stack:** Vanilla JS, IndexedDB, Node tests and headless Chrome.

**Spec:** ../specs/2026-12-19-robot-strategy-design.html

## Global Constraints
Preserve randomFace, the shared rolling path, scoring, hosted play and old saves. Default to Balanced. No difficulty or paid dependencies.

## Review Focus
Check held dice convergence, score bonuses and Joker placement, stale tabs, hidden choices after count changes and cache completeness.

### Task 1 — Decisions and storage
- [x] Add tests/robot-strategy.test.mjs for the three example hands, invalid strategy IDs, legacy saves, profile and round continuity and equal face draws. Run node --test tests/robot-strategy.test.mjs and expect missing strategy behavior.
- [x] Add js/robot-strategy.mjs with strategy IDs and chooseMove(game). Evaluate weighted combinations through remaining rolls using scoreOptions. Connect offline-game.js via newOfflineGame({strategies}) and robotAction. Register module in scripts/assets.js, offline-sw.js and tests/offline-storage-browser.mjs.
- [x] Run node --test tests/robot-strategy.test.mjs tests/offline-game.test.mjs. Commit green decisions.

### Task 2 — Setup and delivery
- [ ] Add tests/robot-strategy-browser.mjs for visible choices, keyboard, reload and a full five-robot round. Run against local site and expect missing radios.
- [ ] Update offline.html, offline-ui.css and offline-ui.js to expose count and strategy radio groups with approved icons, preserve hidden picks and submit active IDs only. Update affected browser selectors and version package files and service worker to 0.22.0.
- [ ] Run focused browser, cache, restart and storage checks, npm test and Firebase emulator rules checks. Record evidence in docs/STATUS.md and usage in README.md. Commit and request branch review.
