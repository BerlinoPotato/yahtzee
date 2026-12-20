# Play Together turn alerts and responsive dice implementation plan

> Use superpowers:executing-plans or superpowers:subagent-driven-development for the chosen execution method.

**Working notes** Resumed 05:26 UTC on December 20. Next checkpoint by 05:39 UTC. Combined client 0.30.0 and server 0.15.0 for review. Local foreground and simulated sender checks passed. Provider and hardware checks remain gated.

**Execution record** The shared client and server changes were recorded as a single integrated candidate, followed by a review correction commit. Local release checks are recorded in [STATUS](../../STATUS.md). Review identified a lost placement listener on restart, a stale snapshot in a delayed prompt, stale Games returns, Online Solo styling, Thai menu text, notification binding order, deadlines and tab visibility. Corrections passed targeted tests. The checklist below is the original scope. Unchecked items include mixed local and hardware acceptance, not a claim of live delivery. No production push, hosting, iPad hardware or closed-app delivery sign-off.

**Goal** Give players a clear turn cue, a movable Roll control, a fitted scorecard, quick re-entry and square opening dice.

**Architecture** Keep roll authority in the existing game service. A shared player-only dialog follows live game state. Separate optional push delivery from the foreground release.

**Tech stack** Vanilla JS, CSS, Firebase Auth and RTDB, Node, Playwright, Web Push.

[Offline design](../specs/2026-12-20-opening-dice.html)

## Global constraints

Preserve hash routes, existing confirmations, identities, scores, Solo and spectator controls. Keep Spark billing disabled. Test headlessly with sample seats. Keep names and private links out of push payloads. Maintain English and Thai.

## Review focus

Short labels in WebKit, missed taps beside the menu, repeated snapshots after resume, overlapping confirmation dialogs and stale subscriptions each have a check below.

## 0. Shared player scorecard

- [x] Add tests/shared-card.test.mjs for Offline Solo, Online Solo and both Play Together modes. Assert the label is exactly “Bonus (63) + 35” in English and “โบนัส (63) +35” in Thai in the game and personal review. Assert upper bonuses [0,35,35] for subtotals [62,63,64]. Run node --test tests/shared-card.test.mjs to record current differences.
- [x] Share the Offline Solo labels, row order, dice graphics, score styling, active column and tap-for-rule behavior in views.js, online-views.js, online.css and offline-ui.css. Use the existing js/thai.js translation. Separate the presentation choice from offline scoring, crossing out, authority and profile access. Keep physical entry and online timers, robot indicators and game-specific menus.
- [ ] Rerun the unit tests and check the four live scorecards at phone and tablet sizes in Thai and English. Verify all category rules, player names, role-specific actions, crossed and zero scores, personal reviews and totals. Commit verified changes.

## 1. Responsive opening and Roll targets

- [x] Add tests/responsive-dice.mjs. Assert equal canvas edges under constrained grid sizing, four equal dice with varied names, and containment on 320, 390, 744, 820 and 1366 px screens in both orientations. Assert a 105 × 76 px Roll target at 390 px within one pixel and no separate arrow when Roll is usable. Run node tests/responsive-dice.mjs and record current failures.
- [x] In round-ui.css give each opening button a full-width track and bound the square canvas by available space and the 72–140 px height-based size.
- [x] After larger target approval, scope physical-score.css to the virtual multiplayer tray. Set Roll width to clamp(86px,27vw,132px), minimum height 76 px. Return the menu column to the dice. Hold Roll for 500 ms or use Shift + F10 to open settings without rolling. Keep an accessible menu action and show Menu when rolling is unavailable, including physical play. Reuse the Offline Solo button from dice-table.js and dice-table.css. Only show the count above the player name, with the existing responsive 39 px and 15 px type caps. Retain localized accessible action names. Verify the visible count changes from 3 to 2 after a tap and the name stays put. Preserve disabled states, tray settings and hold gestures.
- [ ] Rerun the browser checks. Check edge taps, menu, hold, all five dice, third roll, long names and both dock positions. Run node tests/opening-dice-browser.mjs on the local site. Commit verified layout changes.

## 1a. Placement and full scorecard

- [x] Extend tests/responsive-dice.mjs with actual rendered tables. Assert lastRow.bottom <= visualViewport.height at 744 × 1101 and 1133 × 712, before and after rolls, both docks and Physical. Reproduce the existing 53 px portrait overflow. Test a drag exceeding 10 px and a 500 ms hold consume zero rolls.
- [x] Adapt offline-placement.js for a separate Play Together mount through online-screen.js and dice-table.js. Keep Offline Solo defaults and storage intact. Offer left and right snap, corners, free drag, keyboard movement and a menu reset. Hide the button off turn and release listeners on teardown.
- [x] In physical-score.css and the live board mounts, size from actual available height including the tray, feedback and safe areas. Compact the landscape tray. Keep horizontal scrolling and vertical fallback for text zoom or small displays.
- [ ] Rerun node tests/responsive-dice.mjs. Check score entry, all dice, menu reachability, pointer cancellation, resizing, placement after reload and Offline Solo regression. Commit verified changes.

## 1b. Installed game return

- [x] In tests/player-return-browser.mjs join by a direct player route in a clean context. Verify that a fresh standalone root launch returns to the same live seat. Reproduce the missing save before editing.
- [x] In app.js and online-screen.js persist only a verified, non-Solo player seat through invite-ui.js. Reuse the encrypted last seat and validate it at standalone launch. Preserve explicit routes and the existing code and pass flow. Surface the return action above join options in index.html and style.css, with language support.
- [ ] Run node tests/player-return-browser.mjs against emulators. Verify direct links, PIN, pasted invites, game transfer, both modes, reconnect, stale or revoked seats, cleared storage, admin and spectator isolation. Avoid loops on missing access and retain the saved seat on transient errors. Commit verified changes.

## 2. Live turn cue

- [x] Add tests/turn-alerts.test.mjs for turnKey(state) returning null outside an eligible player turn and a stable game, seat and turn key otherwise. Test stale state, spectator, Solo, reconnect, duplicate events and roll already used. Run node --test tests/turn-alerts.test.mjs before and after implementation.
- [x] Create js/turn-alerts.js with a disposable controller updated from app.js and online-screen.js. Use game.activeSlot and round/ordinal for physical column13 and turn.id with onlineControls for virtual. Dismiss on lost eligibility, defer behind active dialogs, coordinate tabs, persist acknowledgement and revalidate before acting.
- [x] Render escaped names and localized actions in a centered dialog with round-ui.css. Use a small turn cue above the prominent name, a full-width primary button at least 60 px high and smaller secondary text with a 44 px touch target. Check long English and Thai names at 320 px. Route Roll dice through the existing guarded action once. Got it and View scorecard only dismiss.
- [ ] Exercise tests/turn-alerts-browser.mjs against local emulators and trusted server with two player contexts and a spectator. Check simultaneous taps, cross-tab resume, stale clicks, expired timer, physical score continuity and Thai. Commit verified cue.

## 3. Optional device notifications

- [ ] Add server/turn-push.test.mjs and emulator checks for authenticated seat binding, revoked seats, spoofed game IDs, duplicate turns, visible clients, subscription expiry and removal. Run node --test server/turn-push.test.mjs and record failures.
- [ ] Add server/turn-push.mjs behind explicit configuration in server/index.mjs and server/http.mjs. Use server-private registrations, verified Firebase identities and authoritative game reads. Evaluate committed transitions for both modes, deduplicate by device and turn, use short expiry and remove invalid subscriptions. Verify approved hosting supports delivery when all players leave the page.
- [x] Add opt-in in the player menu through views.js and online-views.js. Use a dedicated push worker with a separate scope from offline.html. Send generic turn text and reopen a locally saved seat after fresh verification. Never auto-roll on notification click.
- [ ] Run server tests and emulator cases again. Verify denied permission, opt-out, unsupported devices, background, closed app and stale return. Gate production activation on sender configuration and real device evidence. Commit the isolated integration.

## Release checks

- [x] Include new browser modules and the push worker in scripts/assets.js. Verify published asset paths and that offline-sw.js retains its offline.html scope. Keep private game data and subscription endpoints out of caches.
- [x] Bump client package, lock and offline-sw.js together for each coherent release. Bump server package and lock for service changes. Verify locally with npm run emulators, npm run site:local and npm run online:local plus the focused commands above. Review diffs and run affected browser regressions.
- [ ] Update docs/STATUS.md with dated results, version, hardware limits and remaining gates. Verify authorized deployment separately from local tests. Preserve unrelated work.
