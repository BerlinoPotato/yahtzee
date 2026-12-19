# Round flow implementation plan

**Goal** Deliver the approved revision 7 in Offline Solo and connected Online games.
**Architecture** Use the trusted engine for shared draws. Store local opening state in the existing saved match. Share accessible dialogs, 3D dice and result sounds between the two clients. Preserve Physical mode.
**Tech stack** Vanilla JS, IndexedDB, Firebase RTDB, Node, Playwright and the bundled Three.js scene.
December 19 verification completed at 15:28 Bangkok before the 15:39 checkpoint. See [verification record](../../STATUS.md). Reference [interactive review](../specs/2026-12-19-round-flow.html).

- [x] Trusted Online opening. In server/turn-engine.test.mjs exercise an opening race, high ties and a nonzero start. See tests fail before adding versioned seat-only commands in server/turn-engine.mjs. Check 13 turns each, unchanged stored seating and reconnect, emulator and compatibility.
- [x] Offline flow. Test tie redraws, wrap and legacy saves before implementing in offline-game.js. Exercise with a deterministic source and saved reload.
- [x] Dice presentation. Test 1/2/3 second motion, edge containment and blue number-first control. Update dice-table.js, dice-table.css, dice-scene-source.js and settings. Rebuild and check headless.
- [x] Shared presentation. Check private confirmation, bonus and face order, draggable placement, profile access and round totals. Implement round-ui.js and round-ui.css. Integrate in offline-ui.js and online-screen.js, retaining one tap and trusted confirmation. Wire assets and cache.
- [x] Verify both entry points with Chrome, affected unit tests, local Firebase rules and service emulators, review changes and record results. Bump client to 0.25.0 and trusted service to 0.14.0. Commit the local candidate. Production release is separate.
