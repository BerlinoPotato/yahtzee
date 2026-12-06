# Firebase deployment

Yahtzee Live uses GitHub Pages, Firebase Authentication and Firebase Realtime Database on the Spark plan. The app needs a single dedicated Yahtzee database. Physical games require no paid services. The previous Cloudflare implementation is archived in git at 77d7d75.

## Google admin sign-in for version 0.4

1. Open the dedicated project in Firebase Console. In **Authentication > Sign-in method**, enable **Google**, choose the project support email, and save. Keep Email/Password enabled for existing private player links.
2. In **Authentication > Settings > Authorized domains**, add the GitHub Pages hostname (for example `your-account.github.io`). Enter just the hostname.
3. In **Realtime Database > Data**, add one child under `adminEmails` per approved Google account. Use its full lowercase email with each period replaced by a comma. Set the value to the boolean **true**. For example, the fictional `host.one@example.com` maps to `host,one@example,com`. Add an individual child with **+**. Keep the real list solely in Firebase. Remove an individual child to revoke that admin.
4. Coordinate the production rules, trusted service if enabled, and Pages frontend as one release. Publish the verified rules through the **Rules** tab. Signed-out users with old MAIN or admin links must receive the sign-in gate, and a private player invitation must continue to work. Run live acceptance with an approved Google account in a separate browser session before reporting the rollout complete.

Local emulator sign-in simulates the Google identity. Keep the Auth and RTDB emulators bound to loopback. A real production Google sign-in requires browser access to Google.

## Local Physical acceptance

Install Node 24 and Java 21, then run the following in the repository root. Start the emulators and static server in separate terminals. Use the demo project ID for local tests. This isolates tests from your Firebase account.

~~~sh
npm ci
npm ci --prefix server
npm run build:sdk
npm run emulators
npm run site:local
~~~

Open http://127.0.0.1:4173/yahtzee/. With both servers running, run the focused tests, the emulator-backed authorization tests and the independent-browser acceptance test.

~~~sh
npm test
npm run test:rules
npm run test:browser
~~~

Local emulator state is disposable. For a local game that needs to survive emulator restarts, use the Firebase CLI emulator export/import options. The production Realtime Database stores game records persistently.

## Browser-only setup

1. Open the dedicated project in Firebase Console. Under Build → Realtime Database, create or select the intended instance. For a new instance, start in locked mode. Under Authentication → Sign-in method, enable Email/Password.
2. Under Project settings → General → Your apps, select the web app or register one. GitHub Pages serves this site, so the Firebase Hosting option can stay off.
3. Under SDK setup and configuration, choose Config. Copy just the `const firebaseConfig = { ... };` block for the web app. In the GitHub repository open Settings → Secrets and variables → Actions → Variables → New repository variable. Use the name `FIREBASE_WEB_CONFIG` and paste the block in Value. Confirm the `databaseURL` belongs to the dedicated instance. This public SDK configuration identifies the app. Never use a service-account file or CLI token here.
4. Open [the database rules](../firebase/database.rules.json) on GitHub and use Copy raw file. In Firebase Console → Realtime Database → Rules, verify the selected instance. For a new dedicated instance with the default locked rules, paste the verified rules and click Publish. If existing rules or data support another app, preserve them and review before replacing anything.
5. In GitHub Settings → Pages choose GitHub Actions. Under Actions → Publish Yahtzee Live, run the workflow on main. Verify the resulting Pages URL with separate player and spectator sessions.

## CLI setup for a dedicated Firebase project

1. Sign in with `npx firebase login` and verify the intended public project ID using `npx firebase projects:list`. Keep the project on the Spark plan.
2. In Firebase Authentication enable Email/Password. The app creates random identities for private game links. Players use their links without entering an email address or password.
3. In Realtime Database identify the dedicated database instance, its exact regional URL, and the existing rules and data before changing anything. The repository rules govern the whole target instance. Preserve any pre-existing application or rules in a different instance.
4. Register or reuse a web app in that project. Store its public SDK JSON, including `databaseURL`, in the GitHub Actions repository variable FIREBASE_WEB_CONFIG. The Pages build accepts only web SDK fields, then writes the five required public fields into the deployed artifact. This keeps project settings out of Git history. These web identifiers are visible to everyone who loads the app. Service account files and sign-in tokens are private and must stay out of the repository.
5. Deploy only the rules to the verified database instance. For a default instance, use `npx firebase deploy --only database --project PROJECT_ID`. For a named instance, use an explicit database deploy target and confirm the CLI names the intended instance.
6. In GitHub Pages select GitHub Actions as the source. Run the Publish Yahtzee Live workflow on main after the database rules are live. It publishes an explicit list of frontend assets. Test game creation, two independent private player links, scoring, rotation, realtime updates and reconnect on the actual Pages URL. Verify sharing and switching apps on physical LINE clients for iOS and Android.

The app reads the production project only when opened away from loopback. Test fixtures target the local demo emulators. A host can save the admin link privately, share a player link directly, and regenerate a lost link. In version 0.4, MAIN access requires an approved Google admin session. Browser history stores recent MAIN game IDs and titles; projects on the same Pages origin share access to that history.

## Online deployment boundary

Spark permits up to 100 simultaneous RTDB connections, 1 GB stored and 10 GB downloaded per month. Tabs can count separately. Deploying Firebase Cloud Functions requires the Blaze billing plan. Some usage is covered by free allowances, and deployment storage or excess usage may incur charges. An existing trusted HTTPS Node service is an alternative. Use managed identity or a private service credential on that host. [Firebase pricing](https://firebase.google.com/pricing/) · [Functions billing](https://firebase.google.com/docs/functions/faq-and-troubleshooting)

Publish database policy through Realtime Database **Rules** or the authenticated CLI. The Data tab imports game data and can overwrite existing records. Preserve game records. Verify public-child access before enabling the endpoint in Pages.

For rollback, disable new Online creation and redeploy a verified Pages revision. Preserve RTDB history. Keep the compatible service available to current games during a planned rollback, or announce the outage until service is restored. Physical v0.2.0 can read pre-expansion Physical records.

## Trusted Node service

The server in `server/` runs independently of Pages. It needs Node 22 or later and a long-running process with outbound access to Firebase. The deadline listener must keep running while games are active, including when no browser is open. An HTTP-only function that sleeps between requests needs a separate durable deadline trigger before it is an equivalent deployment.

For local play, install the root and server lockfiles with `npm ci` and `npm ci --prefix server`, build the SDK and dice renderer, start Auth and RTDB emulators, then run `npm run local --prefix server` and `npm run site:local`. The demo backend listens on loopback port 8790. For a trusted host, deploy the full checkout, including the shared js/dice-scoring.mjs module. Run `npm start --prefix server` under a process supervisor with HTTPS at the reverse proxy. Set these environment variables privately on the host:

| Variable | Purpose |
|---|---|
| YAHTZEE_PROJECT_ID | Dedicated Firebase project |
| YAHTZEE_DATABASE_URL | Exact regional RTDB HTTPS URL |
| YAHTZEE_ALLOWED_ORIGINS | Comma-separated frontend origins, including the production Pages origin |
| YAHTZEE_BIND, PORT | Interface and port for the reverse proxy |
| NODE_ENV | Use production to reject emulator settings |

The process obtains Firebase Admin access via Application Default Credentials. Grant only the dedicated project's required database permissions. Restrict host access and avoid logging authorization headers or URL fragments. Set the public service base URL as the Pages Actions variable `ONLINE_ENDPOINT` only after testing HTTPS, origin restrictions, role checks, deadline recovery and realtime delivery. Keep the variable empty to leave Online disabled. Billing-plan approval alone does not provision a trusted server.

## Scheduled game deletion

The Render service accepts a trusted `POST /maintenance/retention` when its scoped secret is configured. Its clock determines eligibility. Each run processes up to 25 expired games per mode at or beyond 72 hours from creation, including active games. A Physical game with more than 100 invitations may take multiple runs to clear. If a run stops partway through, the next run resumes cleanup. Rooms retain only a consumed ID after deletion so old requests cannot recreate them. A legacy Online room can use its recorded creation event. An undated room otherwise receives its first trusted observation time.

Deploy the generated Firebase rules and indexes and the matching Render build first. Confirm the service version with `GET /health`. Exercise the cleanup on isolated fixtures with `node --test server/retention.test.mjs` while the local RTDB emulator is running on port 9000.

Activation permanently deletes qualifying existing games. Obtain owner approval for the existing-room cutover before provisioning the secret or enabling the schedule.

1. Generate a unique random 32-byte secret encoded as hex. Save the same value as `YAHTZEE_RETENTION_SECRET` in Render's private service environment and GitHub Actions repository secrets.
2. Confirm the existing GitHub repository variable `ONLINE_ENDPOINT` is the intended Render HTTPS origin. Set the repository variable `YAHTZEE_RETENTION_ENABLED` to `true`.
3. The workflow on the default branch runs hourly at minute 23 UTC. An authorized operator can also run **Clean up expired Yahtzee games** manually from Actions. The run reports counts by mode. Scheduling delay, a sleeping service, failures or queued batches can extend the time until physical removal. The hourly interval allows a free instance to sleep between runs.

To suspend scheduled requests, clear the enable variable. Removing the Render secret disables the endpoint itself. Rotate the secret in both locations before enabling the schedule again.

## Approving solo players

After deploying the solo release and its Firebase rules, open Firebase Console, Realtime Database, Data. Under the database root create a child named `soloPlayerEmails`. Add a Boolean child for each approved Google email, using lowercase and replacing every period with a comma. For example, `player@example,org` with Boolean value `true` approves `player@example.org`. Removing the entry revokes solo access for a player whose account has no independent admin approval. Keep real addresses in Firebase.

Existing admins can select **Play alone** from their signed-in dashboard using their admin approval.

Send the player the site's `#solo` link. They sign in with the approved Google account and choose one to three robots. They can create as many games as they want. For a single invitation, an admin opens Online dice and selects **Create a solo invitation**, then shares the private player link for that room.

### Google sign-in from LINE

Use the external-browser link (site URL followed by `?openExternalBrowser=1#solo`) when sharing solo sign-in in LINE. A signed-out LINE user can open the same route in their default browser before starting Google authentication. If the link stays inside LINE, use its menu to open the game in the browser. Private game invitations continue to work inside LINE. An approved account can sign in independently on multiple devices and open its same solo room. Sound, dice size and browser sign-in sessions are local to each device.


## Game profiles

Physical profiles use the generated Firebase database rules. Publish the matching rules from this release to enable game hosts to edit the roster and each private player to edit their own picture. Online and Solo profiles require Render to deploy the matching server. The online session advertises support after deployment, enabling **Player profiles** in the player Scores menu and the admin view. Existing rooms are supported. The editor crops and resizes uploads to a 96-pixel square JPEG and saves it with the room.
### Round readiness and invitation storage (0.10.0)

Publish the generated Realtime Database rules from `firebase/database.rules.json` in the project's **Realtime Database → Rules** editor. Deploy the matching Render server and check its version at `/health`. The Pages release needs both `lobby.js` and `js/dice-sets.mjs`. They are in the publish manifest.

After the first game start, each human uses their private playground to tap **Ready** between rounds. A robot counts as ready immediately. Skipping the five-second podium opens the playground for that viewer. The final round keeps its results available.

Admins can copy or share a current player invitation across devices. An old invitation created before secure server storage was introduced may need one explicit replacement. Replacing it revokes the previous invitation. Keep invitation URLs out of reports, screenshots and source control.
