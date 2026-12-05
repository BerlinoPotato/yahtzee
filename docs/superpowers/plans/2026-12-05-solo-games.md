# Solo implementation plan

1. Add trusted solo creation and robot turns to the Online engine. Test all seat counts, three-roll limits, held values, repeat delivery and a completed game.
2. Extend the Online HTTP service, Firebase store, scheduled turns and RTDB read rules. Verify approval checks, invitation access, revocation, retry safety and multiplayer isolation in emulators.
3. Add a separate solo sign-in route, setup controls and private-game entry to the frontend. Preserve admin and ordinary player behavior. Test approved and denied sessions independently.
4. Build Pages, run integrated game creation and reconnect tests, record release evidence and deploy where account permissions allow.
