# Mobile dice overlay implementation plan

**Goal.** Ship the approved stationary-check version of the mobile preview in Online and Solo games.

**Design.** The bottom control opens translucent 3D dice over a dimmed scorecard. Loose dice tumble and keep their landing angle. Tapping a die toggles its existing green check at its landing position. A single floating Roll button supports direct dragging, long press and right-click. Dismissal returns to the same scorecard.

**Architecture.** Wire the overlay to the active player's existing render state and roll/hold callbacks in online-screen.js and dice-table.js. Use the bundled dice-scene-source.js renderer, shared dice styles and authoritative results. Keep the preview's random number generator and practice data out of game routes. No change to game records, rules, account scope or backend.

**Verification and delivery**

- [ ] Add a failing mobile browser check for entry from the bottom, gesture disambiguation and live dice selection.
- [ ] Integrate the overlay and controls, preserve fallback and reduced motion, and dispose on turn or route change.
- [ ] Verify separate active player and observer sessions, Hold and Roll, scorecard continuity, changing turns and reopening. Exercise the Firebase emulators and existing affected checks.
- [ ] Bump the frontend version, review the release diff, push the verified increment and dispatch GitHub Pages. Check the public game URL and deployed version.
- [ ] Implement device-only Solo with IndexedDB transactions, bot turns and scoring, restore after closure, and an explicit choice to finish or extend the same match by a user-chosen number of rounds.
- [ ] Add an installable offline entry with a cached local shell. Test cold launch without network, bot progression, mid-turn recovery and repeated extensions past round 50. Cloud sessions retain their existing access controls.

**Review focus.** Late roll acknowledgement, route changes while the menu is open, touch cancellation, unavailable WebGL, and access changes while viewing the dice.
