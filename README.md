# Yahtzee Live

A shared scorecard for games played with physical dice. The host creates a 6-, 10- or 13-round game and shares a private link with each player. Players enter one score per round. The host opens the next round after everyone confirms. MAIN is the read-only scoreboard.

## Run locally

Use Node.js 24, npm and a local Chrome installation. From the repository root run `npm ci` and `npm run db:local`. Start `npm run api:local` and `npm run site:local` in separate terminals, then open http://127.0.0.1:4173/yahtzee/. Both servers bind to loopback. Local D1 files stay under backend/.wrangler and persist across Worker restarts.

Run `npm test` for focused checks. With both servers running, `npm run test:browser` uses separate Chrome contexts and fresh local games. Set BROWSER_CHANNEL to msedge to use installed Edge.

## Play and host

1. Create a game and save the private host link. Add players and share each private player link directly with its owner. Players can choose a name before the game starts.
2. Share MAIN with spectators. Anyone with that link can read names and scores. Save it to revisit the final results.
3. Start the game. Each player enters a score in one unused category, including zero, and confirms it. The confirmation is permanent. The host advances each completed round and selects Finish game after the final round.
4. A player who loses a link can ask the host to generate a replacement. Replacing a link revokes the previous one and preserves the scorecard.

See [verified progress](docs/STATUS.md), [deployment](docs/DEPLOYMENT.md), [acceptance criteria](docs/ACCEPTANCE.md) and [scoring rules](docs/GAME_RULES.md).

## Original handover
Target: a live mobile multiplayer scorecard for real physical dice, hosted at https://berlinopotato.github.io/yahtzee/ with Cloudflare Worker API and D1 (SQLite). Repository: https://github.com/BerlinoPotato/yahtzee.git.

Start with AGENTS.md, docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/GAME_RULES.md, docs/ACCEPTANCE.md, docs/DEPLOYMENT.md and docs/STATUS.md.

reference/original.html is the latest individual scorecard; it includes dice pip graphics, all-round matrix, validation, local storage, bonuses, sharing. It is not connected to a shared database. reference/first-multiplayer-local.html is an older single-device experiment. The screenshot illustrates a score of 309. backend is a reconstructed starter implementation, not a tested release. No deployed frontend is included; Codex must build it using the existing reference design.
