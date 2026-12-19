# Round polish and boarding pass implementation plan

**Goal** Ship the approved confirmation, tray, opening, intermission and invitation changes in 0.26.0.
**Architecture** Keep scoring and invitation authorization unchanged. Include the fixed round count in Online issue and PIN lookup responses. Use the shared round overlay for Solo and Online. Generate the pass locally for a newly issued Online code.
**Tech stack** Vanilla JS, Three.js, Firebase, Playwright, Pages.
**Spec** Approved 2026-12-19-roll-confirm.html and option D in 2026-12-19-invite-badges.html in the local review workspace.

## Review focus
Preserve access boundaries, existing saved games, muted audio, tied draws, keyboard access and final results. Avoid exposing private routes in invitations. Check the production service capabilities independently.

### Task 1. Boarding pass
- [x] Add failing tests for code-only public link, PIN separation, matching player, game, rounds and sharing in tests/.
- [x] Implement option D in invite-ui.js, online-views.js and related client assets. Prefill the existing join form. Preserve Physical and the administrator route. Clear sensitive data on close.
- [x] Verify the QR locally and test replacements, copy and download with simulated sharing. Commit only invitation files.

### Task 2. Confirmation and tray
- [x] Reproduce old controls and short tray button in a failing browser test.
- [x] Update round-ui.js, round-ui.css and offline-ui.css. Render the score, larger dice, earned +35 and +100 only. Allow whole-card drag and preserve button taps and focus.
- [x] Verify all five cases, keyboard, mobile and accidental drag suppression.

### Task 3. Opening and intermission
- [x] Assert real die frames, audio, one Next Round, extension and Settings finish in browser checks.
- [x] Reuse the dice renderer and recording in round-ui.js with cleanup and fallback. Update offline-ui.js, offline.html and online-screen.js with role-aware progression.
- [x] Verify saved scores, mute, reduced motion, settings, player and spectator progression and unchanged match results.

### Task 4. Release
- [x] Bump package, lock and worker. Check affected suites, service compatibility, emulator and isolated browser behavior.
- [x] Review branch, fix issues, merge verified changes to main, push and dispatch Pages. Verify published assets, saved game continuity and trusted service health. Record results in docs/STATUS.md.

- [ ] Publish the trusted service when the Render connection is available. Verify 0.14.1, autoReadySupported and openingRollSupported.
