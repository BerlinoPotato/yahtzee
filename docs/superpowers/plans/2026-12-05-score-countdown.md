# Three-second score confirmation

The approved interaction applies to calculated Online, Solo and Physical scorecard choices. Manual points entry keeps its existing confirmation.

1. Exercise the selectable scorecard in the emulator. Start, cancel, switch and interrupt a pending choice. Verify cross-outs still need an explicit action.
2. Render a three-second timer in the selected cell. Keep it local and check connectivity, page visibility and turn state before using the existing score write path.
3. Verify one durable lock with independent Playwright sessions, then publish the frontend and check the deployed assets.
