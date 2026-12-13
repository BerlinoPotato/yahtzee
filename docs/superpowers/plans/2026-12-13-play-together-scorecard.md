# Play Together scorecard implementation plan

1. Add a rendering regression for one current round with all seats and active-only scoring. Run it before adapting the shared round renderer in views.js and online-views.js.
2. Connect the existing Online roll/hold commands and Physical score picker. Scope the blue tray, equal settled angles and dock preference to multiplayer player screens. Preserve signed-out, admin, private-room and Offline Solo behavior.
3. Verify the active and waiting views using separate browser sessions against Firebase emulators. Build, bump the frontend version, publish Pages and check the published assets.

