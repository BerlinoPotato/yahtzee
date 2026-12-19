# Player pass implementation plan

Approved review in 2026-12-19-invite-badges.html. Use Superpowers executing-plans.

- [x] Add failing route and sharing checks for the private player pass. Keep legacy join and player routes.
- [x] Resolve the host's verified player link, render it in the QR and message, provide copy fallback and explain privacy.
- [x] Read the seat without triggering gameplay. Show the verified player and game, Start Game, waiting and error states.
- [x] Verify QR decoding, both emulator flows, code claims, disabled sharing, revocation and offline install.
- [x] Review and publish the verified Pages build.

## Approved sound recovery

- [x] Reproduce a lost context, then recover previously activated sound on visible, focus and pageshow. Retry on trusted input. Test the opening and table controllers, mute, volume and stale cues.
