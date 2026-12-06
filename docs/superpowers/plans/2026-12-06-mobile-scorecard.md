# Mobile scorecard and Roll control

**Goal.** Make scoring choices easier to read, identify each player's last confirmed move, and put Roll within thumb reach on phones.

**Design.** Use the existing scorecard typography with larger navy values on pale blue and a bold red X for a cross-out. Keep the best-score star and bonus readable. Use white type on dark green for each player's latest confirmed score. On that player's next confirmation, fade the previous mark to its ordinary saved appearance. Respect reduced motion. Keep the tray Roll control and add a translucent draggable copy at the lower right on phones.

**Implementation.** Use the existing vanilla JS scorecard and dice controls. The scorecard can derive recency from saved round and turn order. Both Roll controls must use the same action and availability checks.

- [x] Cover positive choices, cross-outs, confirmed moves by two players, previews, and reload in the existing scorecard tests. Verify the new assertions fail first.
- [x] Update the shared cell rendering in `views.js` and scorecard styles. Keep compare badges and confirmation controls usable at 320 px. Verify a fade occurs once when a confirmation supersedes the previous score.
- [x] Add mobile browser coverage for a tap, drag, canceled drag, next turn and viewport resize. Check the button stays inside the safe area and a drag cannot consume a roll.
- [x] Implement the mobile copy using the existing eligibility logic in `onlineControls` and the table styling. Check the renderer fallback, spectator view, settings and desktop layout.
- [x] Bump the frontend package version. Run focused view tests and emulator-backed browser checks in independent contexts. Document observed results in `docs/STATUS.md`.

Next active-work checkpoint due by 12:03 Bangkok on December 6.
