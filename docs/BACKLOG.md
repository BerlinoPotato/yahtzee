# Implementation milestones

| ID | Priority | Depends on | Acceptance gate | Status on December 5 |
|---|---|---|---|---|
| M1-01 | P0 | Dedicated Auth and RTDB | Independent host, two players and MAIN finish a game, private link rotation and immutable scores verified | Delivered Physical v0.2.0. See STATUS |
| M2-01 | P0 | M1 | Preserve historical routes. Choose Physical or configured Online at creation. Five entered faces produce legal Physical choices. Shared scorer handles all 13 boxes and Joker after zero | Verified locally |
| M3-01 | P0 | M2 scoring | Trusted draw, holds, rerolls, versioned identity checks and atomic idempotent score, bonuses and next turn | Verified locally |
| M4-01 | P0 | M3 | Three independent viewing sessions agree on snapshots, preview, dice, holds, locks and transitions. Reconnect silently | Local multiplayer, reconnect and retry verified |
| M5-01 | P1 | M4 event schema | Rounded 3D dice collide, settle on official values and respond to touch. Reduced motion and 2D fallback allow full play | Verified in Chrome with software WebGL, context loss and reduced motion |
| M6-01 | P1 | M3 clock, M4 events | Five clock lengths, four expiry policies, extension, recorded deadlines, local audio preferences and silent restore | Engine, simulated audio and local browser verified. Actual device audio pending |
| M7-01 | P0 | M2–M6 | Security, simultaneous and repeated commands, full multiplayer game, mobile viewport, usable controls, no horizontal overflow | Local acceptance verified. Physical devices tracked separately |
| M7-02 | P1 | M7-01 | Actual Android, iPhone and LINE share, reconnect, mute, dice selection and graphics recovery | Owner/device access needed |
| M8-01 | P0 | M7-01 and hosting authorization | Publish rules and trusted service, verify settings, run production multiplayer acceptance and confirm rollback | Physical 0.3.0 deployed and verified. Online awaiting host authorization |

Keep all game records during rollout. Owner decisions concern billing/hosting and hardware access. The detailed functional contract is in [the master requirements](MASTER_REQUIREMENTS.md).

## Local feedback increment

The 0.3.1 [feedback plan](superpowers/plans/2026-12-05-table-feedback.md) tracks face contrast, held checks, in-card scoring, 13-turn columns and timed roll audio. The [status record](STATUS.md) distinguishes local evidence from production.
