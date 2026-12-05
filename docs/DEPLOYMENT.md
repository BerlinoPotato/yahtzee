# Deployment

The static entry is index.html at the repository root. Production uses GitHub Pages at https://berlinopotato.github.io/yahtzee/ and a separate Cloudflare Worker with one D1 binding named DB. See docs/STATUS.md for the actual deployment state.

## Local acceptance

Use the README commands from the repository root with Node 24. The pinned Wrangler configuration in backend/wrangler.local.toml uses a local-only database ID and enables the loopback frontend origin. The production config omits that origin. The browser tests require the local Worker, static server and Chrome.

## Cloudflare

1. Sign in with the interactive command below. Select the intended Workers Free account. Review existing D1 databases and the existing Worker in the dashboard before creating resources. Reuse the project's database if present. If the database or Worker name belongs to a different application, choose a distinct name before deployment.
2. If needed, create the D1 database. Copy the database ID returned by Cloudflare into backend/wrangler.toml. This identifier is configuration. Never put OAuth credentials in files or chat.
3. Apply the additive schema and deploy the Worker. Verify that its workers.dev URL answers an HTTPS request for /game?id=missing with 404 JSON and sends the Pages CORS header when requested from the Pages origin. Then set productionOrigin in config.js to that verified HTTPS origin, without a trailing slash.

Run these commands from the repository root. Run the create command only for a new project database.

~~~sh
npx wrangler login
npx wrangler d1 list
npx wrangler d1 create yahtzee
npx wrangler d1 execute yahtzee --config backend/wrangler.toml --remote --file backend/schema.sql
npx wrangler deploy --config backend/wrangler.toml
~~~

## GitHub Pages and acceptance

Commit the verified production origin and deploy from main / (root) in Settings → Pages. The root .nojekyll file enables direct static serving. Check the Pages build status and open the production URL. Use a new game to verify create, private naming, two independent score confirmations, MAIN polling, advance, and locked state after reload. Treat the native LINE browsers on iOS and Android as separate acceptance checks.

## Cost and access

The application needs Workers Free, D1 Free and public-repository Pages. Seven browser clients with a four-second refresh interval generate about 6,300 scheduled reads of the API in one hour if each stays visible, plus actions and preflight requests. A read of the API can read multiple database rows. The free quotas are shared with other usage in the same Cloudflare account. Free-tier exhaustion can interrupt a game. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

Possession of a MAIN link permits reading names and scores. Recent MAIN games are saved in local browser storage, which all projects on the same GitHub Pages origin share. Save the host link privately, and share each generated player link directly with its player. Reopen a saved host link to generate a replacement if needed. There is no lost-host-link recovery or public game directory.

Game creation is public and has no application-level rate limit. Other clients can consume the account’s free capacity. CORS controls browser access by origin. The Worker verifies bearer capabilities on private reads and writes.
