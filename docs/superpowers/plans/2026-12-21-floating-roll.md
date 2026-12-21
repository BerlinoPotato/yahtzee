# Compact Roll implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Track the steps below.

**Goal** Show only rolls remaining over the player name in Offline Solo, at docked size.

**Architecture** Inherit responsive tray height from the page. Share count and name styles between the scorecard and expanded dice. Preserve command guards, settings and placement storage.

**Tech Stack** Vanilla JS, CSS and Playwright.

**Spec** Approved After view in the local 2026-12-21-floating-roll.html review. The compact button keeps scores visible. The wider three-line version was rejected.

## Global constraints
Keep localized accessible actions, keyboard focus and safe areas. No game data or network changes.

## Review focus
Check long names, empty rolls, landscape, disabled actions and other dice modes.

## Task 1. Match both floating buttons to the dock
- [x] Extend tests/offline-dice-controls.mjs to compare both docks, floating and expanded views and assert compact text, accessible action and zero rolls. Run with headless Edge and confirm failures.
- [x] Update dice-focus.js, dice-focus.css, dice-table.css and offline-ui.css to share responsive dimensions, count and name typography and empty state. Preserve other modes.
- [x] Bump package and offline worker to 0.30.1. Run offline-dice-controls, offline-placement and offline-cold-launch in Edge. Record results in docs/STATUS.md and commit by path. Review before delivery.
