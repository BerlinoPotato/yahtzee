# Yahtzee Live — continuation handover
Target: a live mobile multiplayer scorecard for real physical dice, hosted at https://berlinopotato.github.io/yahtzee/ with Cloudflare Worker API and D1 (SQLite). Repository: https://github.com/BerlinoPotato/yahtzee.git.

Start with AGENTS.md, docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/GAME_RULES.md, docs/ACCEPTANCE.md, docs/DEPLOYMENT.md and docs/STATUS.md.

reference/original.html is the latest individual scorecard; it includes dice pip graphics, all-round matrix, validation, local storage, bonuses, sharing. It is not connected to a shared database. reference/first-multiplayer-local.html is an older single-device experiment. The screenshot illustrates a score of 309. backend is a reconstructed starter implementation, not a tested release. No deployed frontend is included; Codex must build it using the existing reference design.
