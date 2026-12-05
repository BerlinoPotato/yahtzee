# Yahtzee Live implementation plan

Use subagent-driven development against docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/GAME_RULES.md and docs/ACCEPTANCE.md. Keep the existing Pages → Worker → D1 architecture and preserve reference/.

1. [x] P0. Verify the Worker contract and immutable D1 writes. Add setup-only player naming, authenticated admin reads, explicit expected round/status for advancement, atomic reads and appropriate error handling. Exercise all mutations, duplicate submissions, rotation, score boundaries and SQL locks. Validate against local Wrangler.
2. [x] P0. Implement root Pages entry, admin setup, private links, private player scoring, public MAIN and player tabs. Reuse the original pip illustrations and green scorecard. Check total 309/509, ties, 62/63/64, short games, setup and finish states. Never display secrets in public views.
3. [x] P1. Verify mobile usability, draft continuity, offline and ambiguous responses, stale requests and resume using independent browser contexts. Test 360 and 390 pixel layouts with sticky categories and scrollable rounds. Use a real Worker and local D1.
4. [ ] P1. Local acceptance and production bundle verification passed. Production awaits Cloudflare consent and a device check. Review the integrated implementation and freeze the candidate. Run complete acceptance once, document commands, versions and outstanding device checks. Deploy with existing authorized accounts after acceptance and verify Pages and the production Worker end to end. Keep account credentials out of project files and chat.
