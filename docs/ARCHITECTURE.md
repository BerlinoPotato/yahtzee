# Architecture

The static vanilla JavaScript frontend on GitHub Pages talks directly to Firebase Authentication and Realtime Database on Spark. Browser connections use the bundled Firebase SDK. The scorecard listens for changes from the database. A separate write connection prevents a local speculative event from looking like a confirmed score.

## Access and data

- A random game ID in the MAIN hash grants read access to one scoreboard. Listing games is disabled. Private host/player secrets are random and stay in URL fragments or page memory. Host and player capabilities authenticate independent Firebase identities. Players never type an email or password.
- The public game tree contains round metadata, player names, and submitted scores. Private mappings bind each host and player identity to its game or roster slot. Rotating a link changes the current slot owner. Rules check that mapping before allowing a write.
- Database Security Rules are the authorization and validation boundary. They enforce immutable per-round scores, category uniqueness, valid points, eligibility for additional Yahtzees, and advancement only after every active slot confirms. The frontend derives rankings and bonuses from recorded scores.
- Auth uses memory-only persistence. Recent public results are stored locally for convenient reopening. The host saves its own private link and shares each generated player link with its intended owner.
- The production project and regional database URL are injected into the Pages artifact from the public web configuration. Git contains only local demo settings. Local builds use the demo project and loopback Auth and Database emulators.

The Worker/D1 design and its original evidence are available in commit 77d7d75. Existing Cloudflare test results apply to that release only.

## Online trust boundary

Firebase Auth and RTDB serve both modes. Existing Physical games retain their data and access rules. Online games live under a separate collection. Clients can listen to one known game’s public child. The trusted service verifies the bearer identity, current role, expected version and turn on each mutation. Credentials, owner bindings and request receipts stay outside the public tree.

A game transaction owns the turn, deadline, events and score records. The service generates unbiased random faces, computes legal scores and commits confirmed points, bonuses and turn progression together. Retries use the original command identifier. Viewers animate timestamped events locally and reconcile to the authoritative snapshot. Reconnecting clients restore silently. Local graphics and sound never supply game results.

App Check can reduce unauthorized use from outside the app. Player authorization and game rules still require separate checks. Evaluate web attestation on physical LINE/iOS and Android devices before enabling enforcement. [Firebase App Check](https://firebase.google.com/docs/app-check)
## Provider decision

Keep GitHub Pages for files and a single Firebase Realtime Database for scores and live turns. Continue using Firebase Authentication for private links. There is no migration prerequisite for Physical games. A browser cannot attest that its own roll was unbiased. Database rules can reject an invalid face, but any valid face could have been chosen by the browser. Online games therefore use a trusted process to draw official results and advance the state.

**Recommended first release:** retain Spark and the existing public Physical game. Run Online acceptance locally on the Firebase emulators. Publish Online only after the owner chooses a trusted HTTPS host. The current Node service can use an existing always-on host. Deploying Cloud Functions is optional and would require a separate billing decision plus a durable timer trigger. A temporary tunnel or a development machine that sleeps cannot provide reliable public turn deadlines.

## Game and rendering events

A roll event carries the turn ID, sequence, server time, final faces, hold mask and settlement deadline. Clients use the same event for the throw, impacts, settlement and Yahtzee celebration. Holding changes broadcast the resulting mask. A selected category remains a preview until confirmation. Confirmed score, bonus, turn-completed, round-completed and next-turn or game-completed events can share one transaction version and have distinct event sequences. The bounded event history animates recent changes; full snapshots supply state after a longer absence.
