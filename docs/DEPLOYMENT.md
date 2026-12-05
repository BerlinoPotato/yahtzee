# Firebase deployment

Yahtzee Live uses GitHub Pages, Firebase Authentication and Firebase Realtime Database on the Spark plan. The app needs a single dedicated Yahtzee database. No Cloud Functions or paid services are required. The previous Cloudflare implementation is archived in git at 77d7d75.

## Local acceptance

Install Node 24 and Java 21, then run the following in the repository root. Start the emulators and static server in separate terminals. Use the demo project ID for local tests. This isolates tests from your Firebase account.

~~~sh
npm ci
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

The app reads the production project only when opened away from loopback. Test fixtures target the local demo emulators. A host can save the admin link privately, share a player link directly, and regenerate a lost link. Anyone with a MAIN URL can read that game's names and scores. Browser history stores recent MAIN game IDs and titles; projects on the same Pages origin share access to that history.
