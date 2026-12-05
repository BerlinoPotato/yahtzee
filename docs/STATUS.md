# Yahtzee Live status

## Release 20261205.07, production acceptance record

**Physical v0.3.0 is live. Online v0.3.0 is verified locally.** [Open the live game](https://berlinopotato.github.io/yahtzee/). [GitHub Pages workflow 47515962538](https://github.com/BerlinoPotato/yahtzee/actions/runs/47515962538) built and published application commit a0dbdd5. The released site uses the existing Firebase project on Spark. No production rules or billing settings changed.

Four production Chrome sessions created a game, opened two private invitations and MAIN, confirmed an assisted score from five entered faces, confirmed manual scores, reloaded a locked card, and completed all six rounds tied at 21. The public homepage offered Physical creation only. A separate local four-context run completed a six-round Online game in the installed desktop Microsoft Edge browser. Both scans of the 57 staged source and documentation files passed before publication.

**Remaining gates.** Public Online play requires an approved continuously available trusted HTTPS service. Deploy the Online read rules and run production acceptance when that host exists. Actual Android Chrome, iPhone Safari, LINE and physical-device audio/performance still need device/browser verification. GitHub reported a non-blocking action runtime deprecation notice during a successful release. The public site can be used now without any owner setup.

Work resumed at 18:21 Bangkok on December 5 with a checkpoint due by 18:51. The local acceptance, architecture decision and prior production evidence follow.

## Release 20261205.06, application 0.3.0

Release acceptance passed locally. Both browser bundles built. The release ran 71 unit and regression checks, five Firebase database-rule scenarios, two trusted-service emulator scenarios, separate Physical and Online four-context Chrome games, and dedicated renderer and recovery checks. The WebGL test verified actual top-face orientations, touch controls, background recovery, and context loss. The frontend allowlist contains 20 staged files including generated config. A GitHub variable-name check found only FIREBASE_WEB_CONFIG. Production Online stays disabled. Production Physical acceptance is recorded above.

## Online candidate 0.3.0

An independent host, Alice, Bo and MAIN completed a six-round Online game on local Auth and RTDB emulators with the trusted service. The Chrome run exercised mobile touch targets, holding and releasing, a three-roll turn, selection visible to spectators, reconnect and refresh, scorecard review and automatic round progression. A screenshot inspection verified the angled 3D table with five distinct rendered dice at 360 CSS pixels. A separate fallback run finished the same game flow. Hardware Safari, Android and LINE acceptance remains open.

The backend passed 14 engine tests covering all supported lengths and timers, including ties, automatic zero-roll expiry, stale commands, duplicate receipts and both bonuses. Two service-to-emulator scenarios passed for token verification, competing requests, immutable scores, revoked identity and unattended expiry. Five database-rule scenarios passed. UI checks included 24 viewport and role combinations. The review found and corrected timer labeling, upper-bonus preview and timeout ranking, score history when the endpoint is disabled, IME preservation and a held-die overlay. Final candidate and delivery evidence follows when available.

## Hosting review, 18:31 Bangkok

The owner asked why Cloud Functions would be needed. The requirement is trusted dice and atomic turn handling. Cloud Functions is one hosting option; the implementation uses a portable Node service. Production default remains Spark for Physical and an empty Online endpoint. No billing or infrastructure upgrade authorized. A future public Online release needs a continuously available trusted HTTPS host or a separately accepted serverless deadline design. Existing Firebase project, private link authentication, records and Pages remain valid.

Local checks so far: five emulator rule scenarios passed. Four independent Physical Chrome sessions verified five-face Yahtzee assistance, manual zero, public realtime, history, rotation and recovery. All 7,776 possible ordered first rolls produced the expected category frequency counts. Final combined release acceptance remains pending.

## Previous releases

### Pages publication, release 20261205.04

Live at https://berlinopotato.github.io/yahtzee/. [Pages run 47513670822](https://github.com/BerlinoPotato/yahtzee/actions/runs/47513670822) published commit 382a9c2. A production Chrome test opened separate host, spectator and two player sessions, used private invites, observed realtime scores on MAIN, reloaded a locked scorecard and finished all six rounds tied at 21. Physical LINE/iOS and LINE/Android checks remain pending.

Production Firebase now permits reading an individual game by ID and denies directory listing. GitHub validated the public app settings. The first Pages deployment built the site but reported zero artifacts during deployment. The workflow now deploys after a completed upload job.

## Firebase migration, 5 December 2026

The owner approved Firebase Realtime Database on the free Spark plan. GitHub Pages remains the frontend. The prior Cloudflare release below is historical evidence. Local migration work started at 17:44 Bangkok time. Checkpoint due by 18:14. The owner supplied the dedicated project ID and Singapore database endpoint, and confirmed Email/Password is enabled. Project settings are kept outside git. Firebase CLI authorization, live rule verification and release are pending.

The Firebase browser bundle builds from 14 source modules. Pages stages only explicitly named frontend files and validates public SDK settings before including them. Browser storage, OAuth artifacts, emulator logs, local databases and service-account files are excluded from the Git release.

### Release 20261205.03 / application 0.2.0

Firebase local acceptance passed on 5 December 2026. GitHub Pages deployment uses GitHub Actions with a frontend file allowlist and a repository variable for public web settings. The live Firebase CLI session returned HTTP 403 when reading project registration, so production setup is continuing through the owner's Firebase console. Existing remote rules have not been overwritten by the CLI.

| Check | Result |
| --- | --- |
| `npm test` | 25 passed, 0 failed. Client state, rendering, Firebase model, generated rule structure, and safe Pages configuration parsing. |
| `node firebase/generate-rules.mjs --check` and `node --test tests/firebase-rules.mjs` | Generated policy matches source. All four scenario tests passed on real Auth and Database emulators, including atomic creation, closure of incomplete rounds, concurrent scores, duplicate category rejection, immutable writes, rotation, and bonus eligibility. |
| `npm run test:browser` | Exit 0. Four Chrome sessions at 360 and 390 px verified live updates, offline retry, post-commit reply loss, pre-commit writer disposal, hidden/resumed tabs, revoked open sessions and replacement links. Completed all three game lengths and verified totals 309/509. |
| Pages artifact | A build with synthetic public configuration produced ten allowlisted assets and no local logs, account files, source database, or tests. The browser SDK bundle imports Auth and RTDB. |

The first emulator startup rejected an unsupported name-validation regex. Its replacement passed actual blank and whitespace-name checks. The initial full browser run reached completed game fixtures but counted RTDB's leading null array entry as a score. The corrected check compares actual round keys. The full browser suite then passed.

The package audit reported high findings in Firestore and gRPC dependency paths installed through the umbrella Firebase package. The static app uses Auth and RTDB only. The SDK build checks its resolved imports and fails if Firestore, gRPC or the Firebase CLI enter the browser bundle. Native LINE share sheets and background/resume behavior still need physical-device verification.


## Implementation run, 5 December 2026

Started at 17:22 Bangkok time. First progress checkpoint due by 17:52. The initial workspace contained two reference scorecards, a starter Worker and schema, and no live frontend.

### Release 20261205.02 / application 0.1.0

Local acceptance passed on 5 December 2026. Production is pending Cloudflare account consent, the real D1 binding and the resulting Worker URL. GitHub Pages is disabled until the backend is reachable. The original reference files are unchanged.

| Command or check | Result |
| --- | --- |
| `npm run db:local` | Final schema applied successfully, 14 SQL statements, to local D1 containing games from earlier runs. Existing score keys were backfilled. Each future score also writes one immutable key. |
| `npm test` | 30 passed, 0 failed, 0 skipped. Twelve Worker/SQLite, seven client state, eleven rendering tests. Includes upgrade/reapply, 62/63/64 upper thresholds and role boundaries. |
| `npm run test:browser` | Passed on Chrome 158 with independent host, MAIN and two player contexts. Real Worker and local D1. Covered drafts, reload/resume, offline and lost reply, token rotation, share/copy fallback, multi-host link revocation, secret-free browser storage and pinned columns at mobile widths. Share sheet and clipboard used controlled browser stand-ins. |
| Complete local games | 6, 10 and 13 rounds with 2, 3 and 4 players finished. Ties, unused short-game categories and the 309/509 totals matched expectations on MAIN and individual cards. |
| Responsive review | 30 static browser layout cases across widths 360, 375, 390, 780 and 1280. No page-level overflow. Phone score inputs meet the 44px target. |
| `npx wrangler deploy --config backend/wrangler.toml --dry-run` | Production Worker bundled successfully (11.81 KiB, 3.43 KiB gzip) with the DB binding. No upload. |

### Verified during implementation

- The backend passed 10 focused Worker/SQLite tests, including atomic round advance, role checks, rotation, simultaneous submissions, immutable scores, eligibility for extra Yahtzees and safe database error handling. The starter failed 9 of these 10 tests.
- Wrangler 4.92.0 applied all 9 schema statements to local D1 and served the Worker on 127.0.0.1:8787. Node serves the frontend under the same /yahtzee/ path used on Pages.
- The first browser run timed out waiting for a 50 on MAIN after an offline retry. The second player had no saved score. The retry had checked for an existing confirmation while the first request's outcome was unknown. The interface now labels this action “Check saved score.” A subsequent four-context browser run passed after the test waited for the server read before explicitly retrying.
- GitHub reports admin and push access, Pages disabled. The existing remote main matches the local handover commit 74f37cb. Wrangler reported no authenticated Cloudflare session. Interactive OAuth timed out waiting for the authorization code. No remote database or Worker was created.

### Product decisions and release gates

- A host can start with 2–20 named players. Six- and ten-round games leave the remaining categories blank. Zero is valid for Chance, matching the reference. Finish is an explicit host action after the final confirmation.
- A player reports a physical roll. The server enforces prior Yahtzee eligibility, category values, and one bonus per turn. The interface explains Joker placement. Physical dice and Joker face are self-reported.
- The browser retains recent MAIN game IDs and titles. Host and player secrets stay in page memory. Save the host link and share private player links on creation. The host can generate replacements after reloading. Public MAIN shows scores, standings and player tabs.
- The local Worker uses local D1. The production origin and database identifier must be set after account authorization. Do not activate Pages with the empty production origin. Physical LINE/iOS and LINE/Android sharing and resume still need actual-device acceptance.

### Original handover

- Agreed: GitHub Pages + Cloudflare Worker + D1; private player links, MAIN, admin, 6/10/13 rounds, both bonuses, persistent locks and history.
- Repository metadata verified public main, empty; attempts to upload schema.sql, worker.js, wrangler.toml via ChatGPT integration returned 403. No successful commits were observed.
- Cloudflare account dashboard screenshot received. D1 database, Worker URL and GitHub Pages activation not verified. No API secrets requested.
- Existing HTML inspected and copied as reference. It uses localStorage and has no shared database. Multiplayer UI earlier shown as in-chat mockup only. It is not an implemented frontend.
- Backend starter reconstructed for handover; syntax/schema checks only if explicitly reported. Not deployed; needs review of validation, errors, CORS, player name, security, concurrency, Joker handling and tests.
- Next: inspect reference and starter, build frontend and complete API, test locally, then deploy through user accounts. Update this file after each verified milestone.

- Handover checks: Worker JavaScript parsed with Node; schema loaded into in-memory SQLite. No Worker runtime or multiplayer tests run.
