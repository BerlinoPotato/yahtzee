# Acceptance criteria / test plan
1. Create 6/10/13-round games; add 2–4 players; share unique links with no names. MAIN never contains private tokens. Invalid token fails. Rotation revokes old token. One player cannot write another player's score or advance game.
2. Before start no score accepted. In active round all unused categories available. Confirm zero and nonzero; previous categories locked. Duplicate category, duplicate round, stale/future round, invalid points and direct overwrites and deletions rejected by RTDB rules. Simultaneous submissions cannot create duplicates. Admin cannot advance while any player pending. Finished game rejects new scores.
3. Upper 62=>0, 63=>35, 64=>35. First Yahtzee 0/blank cannot earn extra; prior 50 can earn +100 on each qualifying subsequent turn, one per round. Screenshot fixture 309. Ensure MAIN and detail and PLAY totals identical. Test ties and final round; verify 6/10 modes leave unused categories blank.
4. MAIN summary and one tab per player, all rounds visible via horizontal scroll; dice examples on each row; large score; 360px/390px mobile widths, no global horizontal overflow, usable touch controls. Player only sees own editable scorecard. Realtime updates and reconnects preserve a draft. XSS names rendered as text.
5. Two or more isolated browser contexts with separate tokens: confirm, reload, switch away/back, see scores on MAIN through its database listener, next round unlocks only empty categories. Simulate offline and ambiguous network result; no false success. Record test commands and actual results. Physical LINE/iOS/Android verification by user remains a separate acceptance gate.

## Online release gates

Run four independent contexts for host, active player, next player and MAIN. Verify identical final faces, holds, proposed score, bonus, deadline and permanent record. Open and close a personal scorecard while broadcasts arrive. Refresh during a turn. Verify reconnect is silent and rotated identities lose authorization. Complete a game and check winners and ties.

Exercise each timer length and policy, including expiry without a roll. Test stale versions, concurrent actions and repeated confirmation. Verify orientations, reduced motion, fallback, muted and background play, personal notifications and event deduplication. Record desktop, simulated touch, actual Android/iOS and LINE results separately. Track the [master acceptance criteria](MASTER_REQUIREMENTS.md) against [milestone IDs](BACKLOG.md).
## Local 0.3.2 acceptance

- Use the host setup selector to choose 1–10 seconds or the retained quick setting. Start a game and roll all five dice. The first enabled hold tap must see the same face as the official result, including when animation frames are dropped.
- Hold two dice and reroll. Check both values and positions on the active and watching pages. A late HTTP acknowledgment or delayed renderer download must not replace a settled face.
- Use the full personal scorecard at phone width. Only legal active-round cells are selectable. All options tied for highest immediate gain get the light-blue star, other positive choices remain selectable, and a legal cross-out is marked separately. Select and confirm inside the chosen cell. Check manual and assisted Physical entry independently.
- Copy the player, MAIN and host links on both game types with native sharing available. Confirm Copy bypasses the share sheet, a copied invitation opens the intended private view, and a replaced invitation cannot be copied.
- Check actual listening quality on the target device. Automated audio tests measure that felt, wood and dice contacts produce distinct short sounds and that the track goes quiet between contacts. Run `node --test tests/dice-audio-render.mjs` for audio, `npm run test:dice` for WebGL, and `node tests/direct-copy.mjs` with the local service and emulators for link copying.

## Google admin and game retention

Verify all protected routes signed out, approved and unapproved accounts, current private player invitations, cross-admin management, and account revocation across tabs. Cancel and confirm manual deletion of newly created games. Verify automatic cleanup preserves games just under 72 hours old and removes eligible games at and beyond 72 hours. Verify both modes accept 1 to 50 whole rounds, offer square 5/10/15 presets, and produce a shareable offline HTML result. A deletion removes the game and invalidates all associated player invitations. Verify the same rules at the database or trusted API as in the browser.
