# Architecture

The static vanilla JavaScript frontend on GitHub Pages talks directly to Firebase Authentication and Realtime Database on Spark. Browser connections use the bundled Firebase SDK. The scorecard listens for changes from the database. A separate write connection prevents a local speculative event from looking like a confirmed score.

## Access and data

- A random game ID in the MAIN hash grants read access to one scoreboard. Listing games is disabled. Private host/player secrets are random and stay in URL fragments or page memory. Host and player capabilities authenticate independent Firebase identities. Players never type an email or password.
- The public game tree contains round metadata, player names, and submitted scores. Private mappings bind each host and player identity to its game or roster slot. Rotating a link changes the current slot owner. Rules check that mapping before allowing a write.
- Database Security Rules are the authorization and validation boundary. They enforce immutable per-round scores, category uniqueness, valid points, eligibility for additional Yahtzees, and advancement only after every active slot confirms. The frontend derives rankings and bonuses from recorded scores.
- Auth uses memory-only persistence. Recent public results are stored locally for convenient reopening. The host saves its own private link and shares each generated player link with its intended owner.
- The production project and regional database URL are injected into the Pages artifact from the public web configuration. Git contains only local demo settings. Local builds use the demo project and loopback Auth and Database emulators.

The Worker/D1 design and its original evidence are available in commit 77d7d75. Existing Cloudflare test results apply to that release only.
