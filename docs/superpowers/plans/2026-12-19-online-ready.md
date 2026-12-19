# Online player readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Automatically mark visible private Online seats ready. Retain host Start and explicit scoring.

**Architecture:** A session capability enables setup arrivals and automatic intermission readiness. The server owns seat authorization, phase checks, deduplication and atomic round advance.

**Tech Stack:** Vanilla JS, Firebase Auth and RTDB emulators, Node and headless Chrome.

**Spec:** ../specs/2026-12-19-online-ready-design.html

## Global Constraints
No changes to Physical, Solo, invitation confirmation, scoring or Firebase rules. Preserve older clients and service fallback. Keep credentials private.

## Review Focus
Stale setup arrivals, rotated seats, duplicate tabs, pending writes, hidden and replay screens.

### Task 1 — Trusted service
- [x] Add server/turn-engine.test.mjs cases for authorized arrivals, duplicate sessions, simultaneous starts, role denial, stale rounds and replacement. Run node --test server/turn-engine.test.mjs expecting missing capability.
- [x] Implement autoReadySupported in server/turn-engine.mjs and server/http.mjs. Reserve ready round 0 for setup. Isolate setup state and clear on start and rotation. Keep host edits safe when only readiness changed. Bump server package files to 0.13.0.
- [x] Repeat service tests and commit.

### Task 2 — Online screens and checks
- [x] Add tests in tests/online-client.test.mjs and tests/online-browser.mjs for gated arrivals, retry, legacy Ready and automatic advancement. Observe missing behavior.
- [x] Update online-views.js, online-screen.js and online.css to show host and player status, send ready for the authenticated visible player after the result dialog closes, and reconcile retries. Bump frontend package files and offline-sw.js to 0.23.0.
- [x] Run unit tests, emulator rules and service checks, Online and PIN browser flows. Check replay, disconnect, reconnect, host and MAIN isolation. Update README.md and docs/STATUS.md and commit. Review the branch before delivery.
