# Solo Online games

A player approved in Firebase signs in with Google, opens Play alone and chooses one, two or three robot opponents. They can start another game as often as they want. The existing Online dice table, scorecard, rounds, bonuses, score locks and retention policy apply.

## Access

The owner manages soloPlayerEmails separately from adminEmails, using the same Firebase email-key convention. An existing admin can play alone with their admin approval and current Google session. The Online server checks verified Google identity, current approval and room ownership. Solo access grants no admin rights. An admin can also create a specific solo room and share its private player link. The link grants access to that room only.

## Robot turns

Each named robot rolls visibly, chooses holds and rerolls within the three-roll limit. It selects an available score or crosses out a category. Its decisions use the visible dice and scorecard. The Online server uses existing legal actions and saves each step so a refresh or a duplicate request cannot grant an extra roll or lock a score twice.

## Acceptance

Verify approvals, revocation, repeat games, admin invitations and isolation between players. Exercise one and three robots, held dice, refresh during robot play, score locking and round completion in emulator-backed sessions. Check existing multiplayer controls.
