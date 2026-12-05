# YAHTZEE LIVE — MASTER REQUIREMENTS UPDATE

## 01. CONTEXT

Continue from the original project handover ZIP and the current
implementation in this workspace.

This prompt consolidates ALL additional requirements approved by
the product owner since the original ZIP.

Do not restart the project.
Do not discard working implementations.
Review current development progress before making changes.
Reconcile these requirements with the existing implementation.

Update project documentation, architecture, backlog, dependencies,
implementation milestones and acceptance criteria.

## 02. ARCHITECTURE CHANGE

The product owner has decided to use Firebase instead of Cloudflare.

Approved architecture:
- GitHub Pages for frontend hosting.
- Firebase for authentication, database and real-time synchronization.
- Trusted backend execution for authoritative game logic.
- No Cloudflare Workers.
- No Cloudflare D1 SQLite.
- No Cloudflare Durable Objects.

Review the current Firebase implementation and reuse working components.

Evaluate:
- Firebase Authentication.
- Cloud Firestore or Firebase Realtime Database.
- Firebase Security Rules.
- Cloud Functions or equivalent trusted backend execution.
- Firebase App Check where appropriate.

Avoid using multiple databases unnecessarily.

Target minimum operating cost, preferably zero within free-tier limits.

Verify current Firebase pricing and billing requirements.
Do not activate paid services without user approval.
Do not sacrifice game integrity to avoid billing requirements.

## 03. PRODUCT VISION

Build a polished multiplayer Yahtzee game that feels like everyone
is sitting around the same physical dice table.

The application must be:
- Mobile-first.
- Extremely intuitive.
- Visually engaging.
- Interactive.
- Reliable.
- Secure.
- Easy to share through LINE.
- Low maintenance.

Design principle:
SIMPLE TO PLAY, SOPHISTICATED UNDERNEATH.

The application must feel like a game, not a business application.

## 04. TWO GAME MODES

Admin selects the game mode when creating a game.

MODE A: PHYSICAL GAME

For players using real physical dice.

- Manual score entry.
- Individual private player URLs.
- Admin-controlled round progression.
- Automatic score validation where possible.
- Automatic bonus calculation.
- Permanent score locking.
- Shared live scoreboard.
- Optional entry of five physical dice values.
- Automatic scoring assistance when dice values are supplied.
- Automatic Yahtzee detection when dice values are supplied.
- Retain trust-based scoring when actual dice values are not supplied.

MODE B: ONLINE GAME

For players playing remotely from different locations.

- Interactive 3D virtual dice.
- Server-authoritative dice results.
- Live multiplayer gameplay.
- Live view-only spectator experience.
- Automatic scoring.
- Automatic Yahtzee detection.
- Automatic bonus calculation.
- Realistic dice animation.
- Immersive sound effects.
- Synchronized countdown timer.
- Automatic turn and round progression.

Both modes must share the same scoring rules, player management,
scoreboards and historical game records.

## 05. ADMIN AND GAME MANAGEMENT

Admin can:
- Create games.
- Set game name.
- Select game mode.
- Select 6, 10 or 13 rounds.
- Add players.
- Define player turn order.
- Generate private player invitation URLs.
- Share player links through LINE.
- Share read-only MAIN scoreboard link.
- Start games.
- Monitor progress.
- Configure timers and timeout policies.
- Extend player time.
- Revoke and regenerate compromised player links.
- Access historical games and final results.

Online mode must not require admin intervention between normal turns.

Physical mode retains admin-controlled round progression.

## 06. PRIVATE PLAYER URLS

Each player receives a unique private URL.

- Use cryptographically secure random tokens.
- At least 128 bits of randomness.
- Prefer compact URL-safe identifiers.
- Never use player names as authorization identifiers.
- Do not expose private links to other players.
- Do not expose admin credentials.
- Opening a valid link directly opens the player's game.
- Avoid mandatory username/password registration.
- Integrate with Firebase authentication.
- Maintain secure player-to-game identity mapping.
- Allow admin to revoke and regenerate links.

Possession of a valid private invitation may grant player access.
Protect these tokens accordingly.

Authorization must be enforced by the backend, not just the UI.

## 07. ONLINE TURN MANAGEMENT

- Only the authorized active player can control dice.
- Other players automatically become spectators.
- Display active player and next player.
- Automatically start the next player's turn.
- Automatically advance the round when everyone has played.
- Automatically complete the game after the final round.
- Automatically announce winner or tied winners.

Each player has up to three rolls per turn.

Rules:
- First roll rolls all five dice.
- Subsequent rolls affect only unheld dice.
- Players can hold and release dice between rolls.
- Players can choose a scoring category after any completed roll.
- Players cannot score before the first completed roll.
- Maximum three rolls enforced by backend.
- Players cannot roll after confirming a score.
- Players cannot skip another player's turn.
- Prevent duplicate and simultaneous actions from corrupting state.

Do not require Ready, Continue, Next Player or Resume buttons
during normal gameplay.

## 08. INTERACTIVE 3D DICE ENGINE

Use actual rendered 3D dice.

Do not use flat dice images or simple 2D rotation as the primary
online gameplay experience.

Recommended technologies:
- Three.js.
- cannon-es or suitable lightweight physics engine.
- Web Audio API.

Evaluate libraries against the existing project.

Keep the dice renderer modular and independent from:
- Game rules.
- Scoring.
- Networking.
- Authentication.
- Authorization.

VISUAL DESIGN

Create a premium virtual dice table:
- Green felt playing surface.
- Wooden tray edges.
- Realistic ivory-colored dice.
- Rounded edges.
- Correct pip arrangement on all six faces.
- Natural lighting and shadows.
- Responsive camera positioning.
- Separate held-dice area.
- Large and readable dice values.

ROLLING ANIMATION

- Dice are thrown onto the table.
- Dice spin, tumble and bounce.
- Dice collide with each other and the table.
- Dice gradually slow down and settle.
- Slightly staggered landing times.
- Realistic synchronized collision and landing sounds.
- Final visible dice faces must match authoritative results.

IMPORTANT:
The physics engine must never determine official dice results.

Generate official results on the trusted backend.
Animate the dice to settle on those exact results.

HOLDING DICE

- Tap or click actual dice to hold them.
- Selected dice smoothly move into a separate holding area.
- Tap held dice again to release them.
- Released dice return to the rolling area.
- Clearly distinguish held and available dice.
- Held dice remain stationary during rerolls.
- Held dice retain their exact values.

REROLLING

- Automatically identify which dice are available.
- Only unheld dice animate and receive new values.
- Display remaining rolls.
- Display number of dice to reroll.
- Disable rolling when all dice are held.
- Disable rolling after three rolls.
- Prevent conflicting actions during rolling.

## 09. LIVE GAMEPLAY BROADCASTING

This is a mandatory requirement.

When the active player rolls dice on their own device,
ALL connected players and MAIN viewers must see the live gameplay.

Broadcast and synchronize:
- Active player.
- Dice rolling.
- Dice spinning.
- Dice bouncing.
- Dice settling.
- Final dice values.
- Dice selection.
- Dice deselection.
- Dice moving into holding area.
- Dice released back to playing area.
- Rerolling.
- Remaining rolls.
- Countdown timer.
- Yahtzee detection.
- Yahtzee celebration.
- Score review during the active turn.
- Selected scoring category.
- Proposed score.
- Score confirmation.
- Score locking.
- Updated bonuses.
- Turn transition.
- Round transition.
- Final results.

Other players must be able to watch the entire turn in VIEW-ONLY mode.

They should see the same animated 3D dice table and hear synchronized
sound effects according to their personal audio settings.

Do not broadcast actual video streams or screen recordings.

Broadcast structured game events, authoritative dice results,
timestamps and animation parameters.

Render the corresponding experience locally on each device.

All devices must display identical official dice values and held states.

Pixel-identical physics animation is not mandatory, but gameplay
sequence and final results must remain consistent.

Spectators cannot:
- Roll dice.
- Hold or release dice.
- Select another player's score.
- Confirm another player's score.

Spectators automatically become active players when their turn begins.

## 10. PRIMARY GAMEPLAY SCREEN

Keep normal gameplay on one primary screen.

Display:
- Compact player names and scores.
- Active player.
- Next player.
- Current round.
- Current total score.
- YOUR TURN or WATCHING PLAYER indicator.
- Large interactive 3D dice table.
- Separate held-dice area.
- Remaining rolls.
- Large countdown timer.
- Large Roll Dice button.
- Automatically available scoring options.
- Scorecard completion indicators.
- Sound controls.
- Connection status.

Use large icons, large numbers and direct screen interactions.

Avoid excessive text and complicated navigation.

Design for comfortable one-handed mobile operation.

## 11. OPTIONAL SCORECARD REVIEW

Players decide whether they want to review their detailed scores.

Keep the primary interface focused on the live dice table by default.

Provide:
- Expandable personal scorecard.
- Compact scoring-category completion indicators.
- Visibly filled boxes for completed categories.
- Available and unused categories.
- Locked score indicators.
- Upper subtotal.
- Upper bonus progress.
- Additional Yahtzee bonuses.
- Current total score.
- Full round history when expanded.

Reviewing or hiding the scorecard should require only one action.

Opening the scorecard must not interrupt:
- Live gameplay broadcasting.
- Event listeners.
- Countdown timer.
- Connection state.
- Game progression.

## 12. AUTOMATIC SCORING AND VALIDATION

ONLINE MODE

Players must not manually type arbitrary scores.

Automatically calculate all eligible scoring values from the
authoritative dice results.

Display scoring categories as large selectable rows.

Clearly distinguish:
- Available.
- Available but worth zero.
- Recommended, if recommendations are provided.
- Currently selected.
- Previously confirmed and locked.
- Ineligible under Joker rules.

Allow the player to change their selection before confirmation.

Show the proposed score and applicable bonuses.

Broadcast current scoring selection to spectators as temporary,
unconfirmed information.

Unconfirmed scores must not affect official totals.

PHYSICAL MODE

Preserve manual score entry.

Validate:
- Numeric values.
- Valid ranges.
- Valid increments.
- Fixed-value scoring categories.
- Category availability.
- Bonus eligibility.
- Duplicate submissions.
- Stale submissions.

If players supply actual physical dice values, calculate eligible
scores automatically.

Without dice values, acknowledge that validation can establish
plausibility but cannot prove what was actually rolled.

## 13. YAHTZEE SCORING RULES

Support all 13 standard categories.

UPPER SECTION
- Ones.
- Twos.
- Threes.
- Fours.
- Fives.
- Sixes.

LOWER SECTION
- Three of a kind.
- Four of a kind.
- Full house.
- Small straight.
- Large straight.
- Yahtzee.
- Chance.

Follow official Yahtzee scoring rules, including valid zero scores.

UPPER BONUS

- Award 35 points when upper subtotal reaches at least 63.
- Calculate automatically.
- Display progress toward bonus.
- Display bonus separately.
- Include bonus in total.

AUTOMATIC YAHTZEE DETECTION

After every completed virtual dice roll:
- Detect five identical dice automatically.
- Highlight the dice.
- Display a large YAHTZEE announcement.
- Play celebration audio.
- Broadcast celebration to all viewers.
- Highlight eligible Yahtzee scoring opportunity.

Do not automatically consume the initial Yahtzee scoring category
without player confirmation.

ADDITIONAL YAHTZEE BONUS

- Award 100 points for each qualifying additional Yahtzee.
- Original Yahtzee category must previously have scored 50.
- No additional bonus if original Yahtzee scored zero.
- Maximum one additional bonus per confirmed turn.
- Implement official Joker rules and category-placement priorities.
- Automatically calculate applicable bonuses in Online mode.
- Record bonuses against corresponding confirmed turns.
- Prevent duplicate bonus awards.
- Prevent duplicate celebrations caused by repeated events.

Verify official scoring and Joker rules before implementation.

GAME LENGTH

- 6 rounds: shortened custom game.
- 10 rounds: shortened custom game.
- 13 rounds: standard game.

Retain normal bonus thresholds in shortened modes.

## 14. SCORE CONFIRMATION AND PERMANENT LOCKING

Confirmation is required because score submission is irreversible.

Flow:
1. Player selects an eligible scoring category.
2. Display score and applicable bonuses.
3. Player presses one large Confirm Score button.
4. Backend validates and saves the result.
5. Score and bonuses become permanently locked.
6. All scoreboards update automatically.
7. Online mode automatically passes to the next player.

Do not show an additional success dialog requiring dismissal.

Requirements:
- Zero scores are valid completed records.
- Previously confirmed categories remain locked.
- Reopening rounds does not unlock confirmed scores.
- Confirmed scores cannot be overwritten.
- Duplicate confirmation requests cannot create duplicate records.
- Score confirmation and turn progression must be atomic or safely
  recoverable and idempotent.

## 15. MAIN SCOREBOARD

Preserve the original MAIN scoreboard and player-tab requirements.

MAIN tab displays:
- All player names.
- Live rankings.
- Current game mode.
- Current round.
- Active player.
- Next player.
- All rounds summarized.
- Upper subtotal.
- Upper bonus.
- Lower subtotal.
- Additional Yahtzee bonuses.
- Total score.
- Completion status.
- Final winner.

Display final scores in LARGE BOLD FONT.

Include a live dice table or expandable live-play area in Online mode.

Keep MAIN visually organized and easy to understand.

INDIVIDUAL PLAYER TABS

One tab per player.

Show:
- Complete individual scorecard.
- All scoring categories.
- Dice illustrations beside scoring categories.
- All rounds side by side.
- Filled and locked scores.
- Bonus details.
- Round history.
- Large total score.

Horizontal scrolling is acceptable for detailed round history,
but not for the primary gameplay screen.

## 16. IMMERSIVE AUDIO

Implement realistic sound effects.

Required sounds:
- Dice being thrown.
- Dice rattling.
- Dice rolling.
- Dice collisions.
- Dice bouncing against table.
- Individual dice landing.
- Hold dice.
- Release dice.
- Clock ticking.
- Final countdown warning.
- Your-turn notification.
- Score confirmation.
- Turn transition.
- Yahtzee celebration.
- Winner celebration.

All connected players should hear shared gameplay sounds when enabled.

Personal turn notifications target the relevant player.

Requirements:
- Synchronize sound with animation.
- Prevent duplicate playback.
- Do not replay historical sounds after reconnecting.
- Large mute/unmute control.
- Individual volume control.
- Independent timer ticking control.
- Save personal audio preferences locally.
- Use original or appropriately licensed sound assets.
- Stop unnecessary audio when game ends or app enters background.
- Handle browser autoplay restrictions naturally.
- Provide a one-time Enable Sound interaction where necessary.

Audio failure must never prevent gameplay.

## 17. SYNCHRONIZED COUNTDOWN TIMER

Admin can configure:
- Unlimited.
- 30 seconds.
- 60 seconds.
- 90 seconds.
- 120 seconds.

Default: 60 seconds per complete player turn, not per roll.

Display:
- Large countdown.
- Visual progress indicator.
- Warning colors and text.
- Final 10-second warning.
- Clock ticking sound.

TICKING OPTIONS
- Throughout the turn.
- Only during last 10 seconds.
- Off.

TIMEOUT OPTIONS
- Warning only.
- Wait for authorized admin intervention.
- Allow admin time extension.
- Automatically select a valid score under a documented policy.

Use warning-only or admin intervention as initial default.

Do not silently assign arbitrary scores.

Define what happens when time expires before a player has rolled.

TIMER INTEGRITY

- Use authoritative server timestamps and deadlines.
- Synchronize remaining time across devices.
- Do not rely only on browser countdown timers.
- Switching applications must not reset timer.
- Refresh and reconnect restore correct remaining time.
- Prevent duplicate timeout processing.
- Prevent duplicate turn transitions.

## 18. MANDATORY UI/UX REQUIREMENTS

The interface must be extremely easy to use.

Direct interaction:
- Tap actual dice to hold and release.
- Large icons.
- Large screen-based actions.
- Large scoring rows.
- One obvious primary action.
- Immediate visual feedback.
- Comfortable thumb reach.
- Prefer touch targets of at least 48 x 48 CSS pixels.

MINIMUM CLICKS

Normal online turn:
1. Tap Roll.
2. Tap dice to hold or release.
3. Tap Roll again if desired.
4. Select scoring category.
5. Confirm score.

No additional mandatory navigation.

Scoring options become accessible automatically after completed rolls.

AUTOMATIC ACTIONS

Automatically:
- Open game from private link.
- Activate player's turn.
- Switch waiting players to spectator mode.
- Enable appropriate controls.
- Calculate scores.
- Detect Yahtzee.
- Calculate bonuses.
- Pass turn.
- Advance online rounds.
- Update scoreboards.
- Announce winner.
- Save game state.
- Recover after disconnection.

UNNECESSARY INTERACTIONS ARE UX DEFECTS

Do not introduce unnecessary:
- Continue buttons.
- Next Player buttons in Online mode.
- Ready confirmations.
- Roll confirmation dialogs.
- Hold confirmation dialogs.
- Release confirmation dialogs.
- Acknowledgement dialogs.
- Repeated login requests.
- Manual refresh requirements.
- Resume buttons.
- Multiple clicks to common functions.
- Success dialogs requiring dismissal.

Only confirm irreversible or destructive actions.

VISUAL COMMUNICATION

- Large recognizable icons.
- Large bold scores.
- Clear visual hierarchy.
- Smooth transitions.
- Clear active-player indicator.
- Clear spectator indicator.
- Use animation to explain actions.
- Do not rely exclusively on color.
- Avoid excessive text.
- Keep admin controls away from gameplay.

The game should be sufficiently intuitive that a first-time player
can open an invitation and play without separate instructions.

## 19. FIREBASE DATA AND STATE MODEL

Use the simplest Firebase architecture that meets the requirements.

PERSISTENT DATA

Maintain:
- Games.
- Game modes.
- Game settings.
- Players.
- Player identities.
- Player permissions.
- Turn order.
- Completed turns.
- Confirmed scores.
- Bonus records.
- Historical games.
- Final results.

AUTHORITATIVE LIVE STATE

Maintain recoverable state for:
- Game ID.
- Current player ID.
- Current round.
- Current turn ID.
- Player sequence.
- Five dice values.
- Five held flags.
- Roll count.
- Remaining rolls.
- Turn status.
- Selected scoring category.
- Timer start.
- Timer deadline.
- State version.
- Event sequence.
- Last updated timestamp.

Define clear ownership of authoritative state.

Avoid conflicting sources of truth.

Live state must survive refreshes, disconnections and backend restarts.

## 20. REAL-TIME EVENT SYNCHRONIZATION

Use Firebase listeners and an appropriate state/event model.

Relevant events:
- Game started.
- Turn started.
- Dice roll started.
- Dice roll completed.
- Dice held.
- Dice released.
- Yahtzee detected.
- Score review.
- Score selected.
- Score confirmed.
- Bonus awarded.
- Timer extended.
- Timer expired.
- Turn completed.
- Round completed.
- Game completed.

Each relevant event contains:
- Unique event ID.
- Game ID.
- Turn ID.
- Event sequence or version.
- Server timestamp.
- Relevant payload.
- Animation parameters where appropriate.

Handle:
- Delayed events.
- Out-of-order events.
- Duplicate events.
- Stale actions.
- Temporary disconnections.
- Page refresh.
- Switching applications.
- Reconnection.
- Recovery of interrupted gameplay.

Do not replay old audio or animation unnecessarily.

Keep official game state consistent across all devices.

## 21. SECURITY AND GAME INTEGRITY

Online mode must use trusted authoritative gameplay.

- Generate official dice values using cryptographically secure,
  unbiased randomness on a trusted backend.
- Never trust client-generated official dice outcomes.
- Never trust arbitrary client-calculated scores.
- Validate current player, game, round, turn and state version.
- Enforce maximum three rolls.
- Prevent unauthorized dice control.
- Prevent unauthorized score submissions.
- Prevent invalid category selections.
- Prevent duplicate scores.
- Prevent modifications to confirmed scores.
- Enforce bonus and Joker rules.
- Use Firebase Authentication and Security Rules.
- Use trusted backend execution for authoritative operations.
- Use transactions or equivalent concurrency-safe mechanisms.
- Make critical operations idempotent.
- Apply reasonable rate limiting.
- Validate all inputs.
- Protect private invitation tokens.
- Never expose privileged credentials or service-account secrets.

Firebase Security Rules alone are not a substitute for trusted
random dice generation and authoritative game logic.

Document and directly test the security boundary.

## 22. MOBILE PERFORMANCE AND COMPATIBILITY

Support:
- Desktop Chrome.
- Desktop Edge.
- Android Chrome.
- iPhone Safari.
- LINE in-app browser where supported.

Requirements:
- Mobile-first responsive design.
- Portrait and landscape support.
- Optimize 3D rendering for mobile GPUs.
- Limit rendering resolution appropriately.
- Automatic graphics quality adjustment.
- Avoid excessive network requests.
- Minimize battery consumption.
- Preload essential audio assets.
- Respect reduced-motion preferences.
- Pause unnecessary rendering while app is in background.
- Recover authoritative game state when app becomes active.

Provide a lightweight 2D fallback if:
- WebGL unavailable.
- Device performance unacceptable.
- 3D rendering fails.

Fallback preserves:
- Authoritative dice results.
- Holding and releasing.
- Rerolls.
- Scoring.
- Turns.
- Synchronization.

Graphics and audio failures must never prevent gameplay.

## 23. TESTING AND ACCEPTANCE CRITERIA

Do not declare completion without verified evidence.

EXISTING FUNCTIONALITY
- Physical mode works.
- Admin creates games.
- Admin creates players.
- Private URLs work.
- MAIN scoreboard works.
- Individual player tabs work.
- Permanent score locking works.
- Both bonuses calculate correctly.
- Historical records are preserved.

ONLINE GAMEPLAY
- Multiple independent players can join.
- Only active player can interact.
- First roll rolls five dice.
- Held dice retain exact values.
- Only unheld dice reroll.
- Maximum three rolls enforced.
- 3D dice settle on exact authoritative faces.
- All scores calculate correctly.
- Yahtzee automatically detected.
- Qualifying additional bonuses awarded exactly once.
- Turn progression automatic.
- Round progression automatic.
- Winner and tied winners correctly calculated.

SPECTATOR BROADCASTING

Test at least three independent browser sessions:
- Active player.
- Waiting player.
- MAIN viewer.

Verify consistent:
- Dice rolling events.
- Dice animation sequence.
- Final dice values.
- Held states.
- Released dice.
- Rerolls.
- Selected scoring categories.
- Proposed scores.
- Confirmed scores.
- Bonuses.
- Countdown.
- Turn transitions.

Verify spectators cannot control gameplay.

Verify scorecard review does not interrupt synchronization.

AUDIO AND ANIMATION
- Realistic 3D rolling.
- Correct final dice orientation.
- Smooth holding animation.
- Smooth releasing animation.
- Synchronized rolling sound.
- Collision and landing sounds.
- Timer ticking.
- Countdown warnings.
- Personal turn notifications.
- Yahtzee celebrations.
- Individual audio controls.
- No duplicate playback.
- Gameplay works with audio disabled.

RECOVERY AND CONCURRENCY
- Refresh preserves current turn.
- Switching applications preserves state.
- Disconnect and reconnect restore state.
- Duplicate requests do not consume extra rolls.
- Simultaneous requests cannot corrupt state.
- Duplicate confirmations do not create duplicate scores.
- Stale requests rejected.
- Unauthorized Firebase reads and writes rejected.
- Private tokens remain confidential.
- Timer expiry produces at most one valid transition.

UX ACCEPTANCE
- Large touch targets.
- Direct dice interaction.
- Minimal clicks.
- No unnecessary Continue buttons.
- No unnecessary acknowledgements.
- Automatic progression.
- Clear active and spectator states.
- Easy personal scorecard review.
- One-handed mobile operation.
- First-time player understands gameplay without instructions.

Treat confusing navigation, unnecessary clicks, small controls
and excessive text as defects.

DEVICE TESTING

Document separately:
- Automated browser tests.
- Simulated mobile viewport tests.
- Actual mobile device tests.
- LINE browser tests.

Do not claim actual mobile compatibility based only on simulation.

## 24. IMPLEMENTATION MILESTONES

M1: EXISTING MULTIPLAYER FOUNDATION
- Review current implementation.
- Complete Firebase foundation.
- Admin.
- Players.
- Private links.
- MAIN.
- Score locking.

M2: DUAL GAME MODES
- Physical mode.
- Online mode.
- Shared scoring and historical records.

M3: AUTHORITATIVE ONLINE GAME ENGINE
- Turn control.
- Server-generated dice.
- Hold and release.
- Reroll.
- Automatic scoring.
- Yahtzee detection.
- Bonus calculation.
- Automatic progression.

M4: REAL-TIME SPECTATOR EXPERIENCE
- Firebase synchronization.
- Live gameplay broadcasting.
- Event processing.
- Score selection broadcasting.
- Recovery and reconnection.

M5: INTERACTIVE 3D DICE
- Rendering.
- Physics.
- Rolling and settling.
- Held-dice area.
- Mobile optimization.
- 2D fallback.

M6: IMMERSIVE AUDIO AND TIMER
- Sound effects.
- Countdown.
- Timeout policies.
- Admin timer controls.
- Personal audio preferences.

M7: UX AND PRODUCTION QUALITY
- Dedicated UX review.
- Remove unnecessary clicks.
- Multi-player testing.
- Security testing.
- Concurrency testing.
- Mobile performance testing.
- Fix identified defects.

M8: PRODUCTION DEPLOYMENT
- GitHub Pages.
- Firebase.
- Security Rules.
- Trusted backend where required.
- Deployment instructions.
- Rollback instructions.
- Final acceptance testing.

Adapt milestone sequencing to work already completed.
Do not repeat completed work unnecessarily.

## 25. DEVELOPMENT WORKING APPROACH

Review existing project files and current development status.

Update:
- AGENTS.md.
- README.md.
- Requirements.
- Architecture.
- Game rules.
- Backlog.
- Acceptance criteria.
- Deployment instructions.
- STATUS.md.

Remove or mark obsolete Cloudflare and SQLite instructions.

Maintain:
- Task IDs.
- Priorities.
- Dependencies.
- Acceptance criteria.
- Verified task status.

Record:
- Completed work.
- Current work.
- Next actions.
- Technical decisions.
- Known issues.
- Blockers.
- Test evidence.
- Required user actions.

Review the application from the perspectives of:
- Product owner.
- UI/UX designer.
- Game developer.
- Solution architect.
- Security engineer.
- QA engineer.
- Production engineer.

Work autonomously.

Only involve the user when:
- Account access is required.
- Authorization is required.
- A paid service requires approval.
- A material business decision is required.
- Actual device testing requires user participation.

Avoid redundant verification cycles.
Run focused tests after each implementation stage.
Run complete integrated acceptance tests before release.

Do not ask the user to repeat previously agreed requirements.
Do not claim completion without verification.

Focus on an enjoyable, polished and reliable multiplayer game,
not simply completing a feature checklist.

START NOW:
Review this master requirements update, reconcile it with current
development progress, update project documentation and backlog,
and continue implementation without restarting the project.