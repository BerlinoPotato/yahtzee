# Yahtzee Live

Choose **TH · ไทย** or **EN · English** on the start screen or in player settings. English is the default. The choice is saved in this browser when storage is available. Offline Solo includes both languages.

Hosts can choose Thai on an invitation badge or under Game results. Opening a new Thai badge or pasting its link opens the validated seat in Thai. Returning to the same saved seat respects a later language change. Manual codes and older links use the existing language. Player names, scores and game rules stay the same.

When the trusted service supports invitation codes, hosts can choose **Get new code** next to a player. Open **Join with code** in the Yahtzee lobby, enter the six digits and four-digit PIN, then confirm the game and player name. The pair expires after 24 hours. Use **Return to my game** on the same device after joining.

Yahtzee Live supports a shared physical scorecard. The Online expansion adds a virtual table with trusted dice and live spectators. See the release status for current availability. The host creates a 6-, 10- or 13-round game and shares a private link with each player. In the published v0.3.0 game, players enter one score per round. The host opens the next round after everyone confirms. MAIN is the read-only scoreboard.

## Round controls in the local 0.25.0 build

In Offline Solo and new multiplayer rooms on Online service 0.14.0, tap your die to compete for the first turn. The highest roll starts. Only tied leaders reroll. Play moves right and wraps around the table. Your column stays first. Hosts can open **Player links** during the draw.

Tap your column name to edit your profile. Offline, tap a robot’s name to edit its dice or strategy. Choose 1, 2 or 3 seconds in Offline Settings or when creating an Online room.

Tap a score to check the category, points and scoring dice. Drag the heading to move the panel. **Center** resets it. **Auto** moves it away from the selected row. The panel only lists bonuses earned by that choice. Online one-tap locking still skips this step when enabled.

Results show each round score followed by the running total in parentheses. The final podium ranks running totals. **View scorecard** closes the overlay and **Results** opens it again. Celebration sounds follow your audio settings.

## Online player readiness

Open your own Online player link or confirm your seat with the invitation code and PIN. Keep the player screen visible and connected. When the service supports automatic readiness, the host sees Ready beside your name. The host starts the first round with **Start game**. Every seat still needs a name.

Results remain over the scorecard until dismissed. In rooms with automatic readiness, closing results marks your seat ready. The last arrival starts the next opening draw in new rooms. The turn timer starts after the draw. Ready records an arrival and stays set if you later disconnect. If you see **Readiness not confirmed**, reconnect and choose **Retry**. Replacing a private link clears that seat’s readiness.

Hosts and MAIN viewers cannot mark a player ready. Score confirmation, Physical dice and Solo controls are unchanged. Older Online services keep the manual Ready button.

## Open a LINE invitation in the Home Screen app

Copy your private player link from LINE. Open **Yahtzee** on your Home Screen, select **Join with invite**, paste the link and choose **Join game**. In the browser player view, **Play in Home Screen app** also lets you copy the invitation. Physical and Online player links both open the invited seat.

## Offline Solo on your phone

Open **Offline Solo** from the start screen while connected. Wait for **Ready for offline play**, then bookmark that page or add it to your home screen. On iPhone, open it in Safari, choose Share, then Add to Home Screen. On Android, use your browser's install or add-to-home-screen action. Open the saved Offline Solo page once in that browsing context before disconnecting.

Choose one to five robots and 1 to 100 rounds (100 by default). Pick a strategy for each robot before starting. Balanced weighs points against spending a category. Conservative favors sure scores. Aggressive chases big hands. Bonus Hunter prioritizes the upper bonus. Opportunist maximizes expected points this turn. Competitive takes more risks when behind and protects a lead.

Tap a robot’s name on the scorecard, select a strategy and choose Save player. The change takes effect on its next turn and survives reloads and extra rounds. New seats start on Balanced. Matches saved before 0.22.0 keep Original as a selectable option. Robots only decide what to hold, when to reroll and which legal score to take. Everyone uses the same dice generator. Rolls, holds, scores and bot turns are saved on this device. Reopen the same page in the same browser or installed app to resume. Clearing site data removes the save. At the planned last round, choose how many rounds to add (1–50 at a time) or finish the game. Each extension keeps the players, completed rounds and running scores.

Touch one of the last four total rows to reveal **Show dice**. Open it to keep the dice expanded across turns, including robot turns. You can select and confirm scores through the exposed card. Drag the dice if they cover a value, or choose **Back to scorecard** to return to the tray.

Tap a player name for **Settings**. Choose the top or bottom tray, larger totals or a larger tray, and each player’s dice color and print. Drag **Roll** onto either end of the dice row to make room beside all five dice. Drag it onto the scorecard to float freely, move it with arrow keys while focused, or pick a corner in Settings. **Restart game** opens the start page. **Resume current game** keeps the saved hand, and **Start new match** replaces it.

## Run locally

Use Node.js 24, Java 21, npm and a local Chrome installation. Run `npm ci`, `npm run build:sdk` and `npm run build:dice`. Start `npm run emulators` and `npm run site:local` in separate terminals, then open http://127.0.0.1:4173/yahtzee/. The Firebase emulators use a local demo project.

Run `npm test` for focused checks, `npm run test:rules` for database authorization, and `npm run test:browser` for independent browser sessions. Run the last two with the emulators online. Browser tests also need the static server.

## Play and host

Admins can create games of 1 to 50 rounds, export or share a standalone HTML scorecard, and delete a game immediately after confirmation. Once scheduled cleanup is enabled, games become eligible for automatic deletion 72 hours after creation. Deleting a room removes its saved scores and invalidates invitations. The production rollout and account setup are tracked in [deployment](docs/DEPLOYMENT.md).

During your Online or Solo turn, tap **Show dice** at the bottom of the phone screen. Five dice gently rock while they wait for your first roll. After rolling, tap a die to keep it in place with a bright-green check. Tap the floating **Roll** button to throw the remaining dice, or drag the button to a comfortable spot. Swipe up or tap **Back to scorecard** to return to scoring. In Solo, tap a score or cross-out to preview it, then tap **Confirm** to save it. Long-press or right-click Roll for **Hide dice** and **Reset button position**. Pale-blue squares show available points or a red × for a cross-out. Each player's latest confirmed score has a dark-green circle with white text.

Open **Settings** for M, L and XL dice, sound, volume and timer sound. The browser remembers your choices. Solo games show each robot beside the human in the detailed scorecard. Scroll the scorecard horizontally on smaller screens. **Play alone** accepts existing admins and Google accounts approved specifically for solo play. Choose one to three robots or ask an admin for a private solo invitation. See [solo account setup](docs/DEPLOYMENT.md#approving-solo-players).

1. Sign in with an approved Google account on the start page and create a game. Add players and share each private player link directly with its owner. Players can choose a name before the game starts.
2. Approved admins can open MAIN or administer any game from All games. Players open their individual invitations without signing in.
3. Start the game. Each player enters a score in one unused category, including zero, and confirms it. The confirmation is permanent. The host advances each completed round and selects Finish game after the final round.
4. A player who loses a link can ask the host to generate a replacement. Replacing a link revokes the previous one and preserves the scorecard.

See [verified progress](docs/STATUS.md), [deployment](docs/DEPLOYMENT.md), [acceptance criteria](docs/ACCEPTANCE.md) and [scoring rules](docs/GAME_RULES.md).

## Original handover
Target: a live mobile multiplayer scorecard for real physical dice, hosted at https://berlinopotato.github.io/yahtzee/ with Cloudflare Worker API and D1 (SQLite). Repository: https://github.com/BerlinoPotato/yahtzee.git.

Start with AGENTS.md, docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/GAME_RULES.md, docs/ACCEPTANCE.md, docs/DEPLOYMENT.md and docs/STATUS.md.

reference/original.html is the latest individual scorecard; it includes dice pip graphics, all-round matrix, validation, local storage, bonuses, sharing. It is not connected to a shared database. reference/first-multiplayer-local.html is an older single-device experiment. The screenshot illustrates a score of 309. backend is a reconstructed starter implementation, not a tested release. No deployed frontend is included; Codex must build it using the existing reference design.

## Two game modes
In Physical mode a player may enter five dice for scoring assistance or enter points manually. Hosts advance completed rounds. Online mode gives each player a turn at the shared table. Hold dice between rolls, select a category and confirm once to pass play. Approved admins can watch on MAIN. Send private player links only to their intended recipients.

The live baseline is the Physical release. Online production availability requires a verified trusted HTTPS service. See [release status](docs/STATUS.md), [milestones](docs/BACKLOG.md) and the [approved master requirements](docs/MASTER_REQUIREMENTS.md).

For local Online play, also run `npm ci --prefix server`, `npm run build:dice` and `npm run online:local`. Select **Online dice** on the home screen. See the [trusted service setup](docs/DEPLOYMENT.md) for host configuration and the [provider decision](docs/ARCHITECTURE.md) for the Spark billing boundary.

The local v0.3.1 preview gives new games 13 scoring turns per player in each column. Players alternate after each score or cross. Bonuses reset for the next column. Reopen an existing game to continue under its original rules.

In the local 0.3.2 preview, choose a scoring square in the current column of the full scorecard. Light-blue stars mark the largest immediate score including bonuses. Hosts can set roll duration up to ten seconds and directly copy each invitation.
