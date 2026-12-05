# Architecture

The static vanilla JavaScript frontend on GitHub Pages talks directly to Firebase Authentication and Realtime Database on Spark. Browser connections use the bundled Firebase SDK. The scorecard listens for changes from the database. A separate write connection prevents a local speculative event from looking like a confirmed score.

## Access and data

- Google identifies an admin through a verified Google sign-in token. RTDB rules and the Online service check the private email allowlist for privileged reads and writes. Admins share the catalog, creation, MAIN, and management across both modes. Membership can only be changed through project-owner access to Firebase.
- Private player links use independent, in-memory Firebase identities. Each current link grants access to its game or scorecard and permitted player actions. Players enter no login credentials. Generated admin and MAIN links contain a game ID. Old admin secrets convey no authority.
- Admin authentication persists independently of player links. The frontend monitors allowlist membership and clears protected state when access ends. Locked scores and round progression remain enforced by RTDB rules or the trusted Online service.
- An approved administrator can manually delete a game at any age. A trusted scheduled sweep checks the 72-hour lifetime against server time. New games have a write-once creation time. For legacy games, Online uses a surviving creation event when available; otherwise the earliest verified observation starts a conservative clock.
- The production project and regional database URL are injected into the Pages artifact from the public web configuration. Git contains only local demo settings. Local builds use the demo project and loopback Auth and Database emulators.

The Worker/D1 design and its original evidence are available in commit 77d7d75. Existing Cloudflare test results apply to that release only.

## Online trust boundary

Firebase Auth and RTDB serve both modes. Existing Physical games retain their data and scoring rules. Online games live under a separate collection. Approved admins and current members can listen to a single game snapshot. The trusted service verifies the bearer identity, current role, expected version and turn on each mutation. Credentials, owner bindings and request receipts stay outside the public tree.

A game transaction owns the turn, deadline, events and score records. The service generates unbiased random faces, computes legal scores and commits confirmed points, bonuses and turn progression together. Retries use the original command identifier. Viewers animate timestamped events locally and reconcile to the authoritative snapshot. Reconnecting clients restore silently. Local graphics and sound never supply game results.

App Check can reduce unauthorized use from outside the app. Player authorization and game rules still require separate checks. Evaluate web attestation on physical LINE/iOS and Android devices before enabling enforcement. [Firebase App Check](https://firebase.google.com/docs/app-check)
## Provider decision

Keep GitHub Pages for files and a single Firebase Realtime Database for scores and live turns. Continue using Firebase Authentication for private links. There is no migration prerequisite for Physical games. A browser cannot attest that its own roll was unbiased. Database rules can reject an invalid face, but any valid face could have been chosen by the browser. Online games therefore use a trusted process to draw official results and advance the state.

**Recommended first release:** retain Spark and the existing public Physical game. Run Online acceptance locally on the Firebase emulators. Publish Online only after the owner chooses a trusted HTTPS host. The current Node service can use an existing always-on host. Deploying Cloud Functions is optional and would require a separate billing decision plus a durable timer trigger. A temporary tunnel or a development machine that sleeps cannot provide reliable public turn deadlines.

## Game and rendering events

A roll event carries the turn ID, sequence, server time, final faces, hold mask and settlement deadline. Clients use the same event for the throw, impacts, settlement and Yahtzee celebration. Holding changes broadcast the resulting mask. A selected category remains a preview until confirmation. Confirmed score, bonus, turn-completed, round-completed and next-turn or game-completed events can share one transaction version and have distinct event sequences. The bounded event history animates recent changes; full snapshots supply state after a longer absence.


## Scorecard format compatibility

New games store ruleset column13 at creation. Its absence selects the historical single-entry format. Physical column entries live at games/{game}/players/{slot}/cards/{round}/{ordinal}; each immutable entry includes its category, ordinal, points, extra bonus flag and a cross marker when scored zero. Database rules check turn order against committed entries, unique categories within the column and completion before a host can advance. A private scorecard derives its active slot from the same public roster as MAIN while retaining its private membership check.

Online records are written by the trusted service. The current turn identifier includes column, ordinal and player. Existing games keep the original identifiers and scoring behavior. A public snapshot remains enough to recover the turn after reconnect. Roll events include their authoritative start and settlement time; a late spectator renders only the remainder.
