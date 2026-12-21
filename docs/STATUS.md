# Yahtzee Live status

## December 21 - Offline Solo 0.30.1 live

[Pages run 50745276141](https://github.com/BerlinoPotato/yahtzee/actions/runs/50745276141) published dcd2b8b. All four changed app assets matched Git and their fingerprints were present in the live offline worker. In isolated headless Edge at 430 × 874, a Thai sample showed 2 above Bee at 98 × 76 px at both docks, floating and with expanded dice. After offline reload, a tap in the expanded view reduced the count to 1 and returning to the scorecard preserved it. No physical phone test or backend changes.

Local headless Edge reproduced 65 px versus 76 px before the change. Afterward, tests/offline-dice-controls.mjs passed 12/12 including both docks, larger tray, landscape, long names and zero rolls. tests/offline-placement.mjs and tests/offline-cold-launch.mjs passed drag, rotation, saved placement and offline resume with a held die. tests/offline-install.test.mjs passed 3/3. The local Pages build also passed offline cold launch and tests/offline-table-preferences.mjs.

## December 20 · 0.30.0 client live · 0.15.0 server pending

[Pages run 50590264027](https://github.com/BerlinoPotato/yahtzee/actions/runs/50590264027) published 4d67ad6 on December 20. All 18 changed static files matched Git and their fingerprints appeared in the new offline worker. On the published site, headless Edge passed a sample turn prompt with a single tap, Offline Solo reload without network, square opening dice, totals with both tray positions, drag, hold and tap. Multiplayer layout checks used sample data. No production game was created. The service returned HTTP 200 with version 0.12.0 and no push capability. Render access is needed for the server update. No database rules or billing changes.

Shared Solo scorecard, fitted viewport and square starter dice, draggable count/name roll control with long-press menu, verified player return and bilingual turn prompts. Edge and WebKit passed square dice checks at ten simulated sizes, plus scorecard totals with both docks at 744 × 1101, 1133 × 712 and 390 × 844. Edge also passed physical and virtual play, invitation language, seat and notification-route returns, expired game cleanup, long press, drag, restart and overlapping turn dialogs. The physical scorecard fit check used Edge. The original narrow rendering was not reproduced on Apple hardware. The opening grid now gives each canvas a square area independent of name width. The scorecard previously extended 53 px below the simulated mini screen.

Local checks passed 215 client tests, 48 server tests, 10 service emulator cases and one additional sender emulator case. The sender used a simulated transport, including tab visibility, turn deduplication, revocation, opt-out and a 410 response. A separate browser test simulated notification permission and opt-in failure. The Pages dry run packaged 74 assets using synthetic configuration. Physical iPad verification remains pending.

Optional device alerts default off. Only enable on a verified trusted sender with YAHTZEE_TURN_PUSH=enabled, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT in server configuration. Never publish private values. Use the player menu to opt in on a supported browser or installed iPad Home Screen app. The server binds one seat per subscription, expires inactive registrations after seven days, and suppresses sends during visible heartbeats. Visibility races, a sleeping service and provider failures can delay or miss alerts. Before enabling live delivery test background, closed app, denial, opt-out and notification return on hardware. No change to billing or database rules.

## Thai player language · 0.29.0 live

[Plan](superpowers/plans/2026-12-19-thai.md). The client offers a per-browser Thai preference, a Thai invitation and separate result file language. The admin dashboard remains English. Offline assets include Noto Sans Thai under the SIL Open Font License. No rules, service or scoring change.

Local Chrome checks covered offline reload, cancellation, player names, round and final results, and separate Physical and Online sessions for direct and pasted invitations. QR decoding passed with the sample badge. Both independent review findings were reproduced and corrected. Custom names matching built-in robot names remain unchanged. Direct Thai transfers validate before choosing Thai, and the language hint is consumed on that navigation.

On 2026-12-19 all 208 unit and engine tests passed. Headless Chrome passed Offline Solo restart, profiles, strategy, round flow, confirmation, Thai and English restoration, both invitation modes, code and PIN races, QR decoding, returning seats and a full two-player Online round with a spectator on the local 0.14.1 service. Chrome simulation does not verify native share sheets or hardware.

[Pages run 50506880479](https://github.com/BerlinoPotato/yahtzee/actions/runs/50506880479) published 381f73f on 2026-12-19. All 13 checked client assets matched the release and the worker included the font module. On the published site, headless Chrome switched to Thai, reloaded a saved Solo hand offline with Noto Sans Thai, opened and cancelled score confirmation, and restored English with the same dice.

## Resume and cold-start sound · 0.28.0 live

[Plan](superpowers/plans/2026-12-19-resume-sound.md). A verified active pass resumes the same seat. A different invitation asks once and can be dismissed. Installed root launches check the last confirmed player link. Installation is optional in the game menu. The Offline Solo manifest is scoped to offline.html. Audio starts on a visible table or opening draw and offers Enable sound when playback is blocked.

Local checks include separate emulator sessions for returning players, cancellation, links and audio. Simulated Chrome device tests do not establish Samsung link dispatch or iPhone audio policy. The broader Physical picker test stops at Sky. Both the previous release and candidate fail to open its settings because the shared finish editor expects missing dot controls. A separate run excluding that step passed the Physical score handoff and reload. No picker change is included.

[Pages run 50480784629](https://github.com/BerlinoPotato/yahtzee/actions/runs/50480784629) published 9a3b96e. All 162 local automated checks passed alongside invitation, cold-start, offline, WebGL and QR browser checks. Production verification matched ten client assets and the worker audio fingerprint, tested the deployed pass with sample seats and played the robot clip offline after reload. Two HTML health replies preceded a successful HTTP 200 JSON response from the unchanged 0.12.0 service.

## Player passes and audio recovery · client 0.27.0 live

[Plan](superpowers/plans/2026-12-19-start-pass.md). The shared image and link grant player access. The host can revoke them by replacing the player link. Manual codes expire separately. Opening a pass reads the seat. Start Game enters it. The shared dice controllers restore interrupted audio on return and retry on input. No scoring, randomness, database or service changes.

Local verification on 2026-12-19 passed 162 checks including audio rendering, plus headless Chrome dice rendering, real clip playback after simulated background and context loss, QR decoding at both sizes, clipboard fallback, concurrent replacement and both Firebase emulator invite flows including revocation. No iPhone hardware or native messaging app verified.

[Pages run 50476956497](https://github.com/BerlinoPotato/yahtzee/actions/runs/50476956497) published 359c4bb. All nine changed static assets matched, and the deployed worker contained the updated round UI fingerprint. Headless Chrome verified the published badge and Start Game with simulated player data and tested next-roll playback offline after simulated backgrounding and closing the audio contexts. The live service still reports 0.12.0 with invitation codes enabled.

## Score confirmation · client 0.26.2 live

[Plan](superpowers/plans/2026-12-19-confirm-left.md). The shared confirmation dialog puts Confirm first in keyboard order and on the left. It uses two thirds of the button row and is 68 px tall, or 56 px on screens at most 400 px high. Cancel is light red. No changes to scoring or roll behavior.

December 19 local checks passed 38 focused tests, six confirmation cases, keyboard navigation, drag suppression from both buttons, cancellation, scoring, audio and persistence through rotation. The first flow run timed out waiting for a detached Start round control. The test now waits for the previous draw to clear before taking the next action and passed on rerun.

[Pages run 50473884358](https://github.com/BerlinoPotato/yahtzee/actions/runs/50473884358) published d6c6d46. Both changed client files matched the commit and the worker integrity check passed. Isolated headless Chrome verified the published confirmation controls for six hands, both drag targets and keyboard order. A previous saved hand with a held die survived the production upgrade, full tab closure, offline reload and cancellation.

## Physical Dice boarding pass · client 0.26.1 live

[Plan](superpowers/plans/2026-12-19-physical-badge.md). The Players list uses Invite badge for existing and new invitations. The pass uses the original code service and the game’s round count. Issuing a replacement retires the previous code and PIN but preserves the direct player link. If the image cannot load, the code and PIN remain available.

December 19 verification passed 47 focused checks and both invitation flows with separate host and guest sessions on the Auth and Database emulators. An in-progress Physical game passed reload, reissue, link continuity, manual and prefilled code entry, wrong PIN, concurrent claim and return. The initial guest check timed out on a game name hidden in the closed Game menu. Repeating it with the menu open verified the correct game. Native sharing and clipboard were simulated. No production game was changed.

[Pages run 50473224962](https://github.com/BerlinoPotato/yahtzee/actions/runs/50473224962) published 578bc63. A fingerprint check while deployment was running still saw the prior worker. After completion all three changed client files and the new worker matched. The live Physical host view rendered three invitation buttons and a six-round pass for Keng with simulated issuance. Direct QR seat entry is a separate proposal. Current QR links fill the code and still require the PIN.

## Round polish and boarding pass · 0.26.0 client live and 0.14.1 service pending

[Implementation plan](superpowers/plans/2026-12-19-round-polish.md). The compact confirmation card shows the score, five dice and only newly earned bonuses. Drag anywhere, including the buttons. The tray button uses the full safe height. Roll to start reuses the dice renderer and recorded roll sound. Next Round advances or adds one Offline round. Tap outside the results and open Settings to finish an Offline match. Final results and Physical play retain their controls.

Online hosts can issue a private boarding pass. The code travels in the URL fragment and the PIN is separate on the pass. The client can use the fixed room length on older services. The updated service also returns the round count after PIN verification.

December 19 local verification covered both invitation modes, a two-round Online game with separate host, MAIN and player sessions, all seven multiplayer emulator tests, ten Firebase rules tests, 260 layouts and eight safe-area configurations. A four-player opening at each speed matched the saved faces and respected mute. QR decoding passed at original size and at 420 pixels. Native sharing was simulated.

[Pages run 50471148291](https://github.com/BerlinoPotato/yahtzee/actions/runs/50471148291) published 120f472 on December 19. All 203 unit and engine tests passed after merge. All 13 changed client assets matched production and the worker included the new round UI integrity hash. A live sample link prefilled the code and left the PIN blank. No real invitation was sent. Local staging originally compared Windows paths with forward slashes. Normalizing separators verified all 67 assets.

The first upgrade check still saw four buttons while the older worker controlled the tab. Fully closing the test tab after the update and reopening activated the new cache. The held die and complete saved hand survived offline reload, preview and cancellation. Initial opening checks timed out on a detached Start round control or missed audio after synthetic DOM clicks. Waiting for the draw transition and using actual headless pointer input passed the live reroll, confirmation, placement, robot profile and result sounds. At one, two and three seconds all four live opening faces matched the saved draw. Audio counts were four, zero with mute, and four respectively.

The trusted service still reports 0.12.0. That service supports code and PIN invitations. Automatic readiness, the shared opening draw and the additional round count on PIN lookup require the 0.14.1 service from 120f472. No connected Render account or deployment hook was available. No production rules changes were made.

## Round flow · client 0.25.0 live · trusted service 0.14.0 pending

[Approved interactive design](superpowers/specs/2026-12-19-round-flow.html) and [implementation plan](superpowers/plans/2026-12-19-round-flow.md). A single opening die decides the starter in each new Offline Solo round and newly created multiplayer rooms on the updated service. Established turns and older Online rooms retain their existing order. Connected Solo keeps its existing opening. Physical rules are unchanged. The service deployment is still pending.

Score confirmation is local to the scoring player until submission. The movable dialog uses their dice and shows only newly earned bonuses. Round standings stay over the scorecard with separate first-place and runner-up cues. Profile headers expose only authorized seats. Compact roll controls show remaining rolls above the player name. Speed changes affect animation and settlement time, with no changes to the dice distribution.

December 19 local verification passed 202 unit and engine tests. Firebase rules passed 10 checks and the trusted service passed 7 multiplayer emulator cases. Review caught a blocked host invitation panel, a connected Solo readiness issue and a centering offset. The client now exposes player links during a draw, sends Solo readiness explicitly and measures the dialog before centering.

Headless Chrome passed the six-round multiplayer run with host, MAIN and two players. Another two rounds on the revised build verified access to player links during the draw, readiness, reconnects, spectator animation and final results. Connected Solo passed invitation, access revocation, reload, three-robot rotation and a full one-robot round. Offline checks passed a 78-turn match, saved strategy edits, stale profiles, score confirmation placement, both result audio cues and mute, cold offline launch, resume, restart, history, extension, finish, 260 layouts, eight safe-area configurations, all 11 dice controls and WebGL and fallback hit areas. The renderer suite checked XL edges at all three speeds. Physical devices remain untested.

On December 19, [Pages run 50465742841](https://github.com/BerlinoPotato/yahtzee/actions/runs/50465742841) published 0d8fe62. All 14 checked client files matched the commit. Initial production browser attempts timed out on setup, the confirmation canvas and a detached Start round button. Repeat checks passed the same saved hand with its held die after upgrade, offline reload, 3D confirmation and cancel. A fresh four-seat game passed draw, robot turns, placement, profile edits, score sounds, both result cues and mute with extended and standard timeouts. The Render health endpoint still returned 0.12.0 without automatic readiness or opening rolls. Deploy 0.14.0 from 0d8fe62 and verify the service before claiming these Online features are live.

## Offline Solo saved strategies and throws - 0.24.0

[Approved review](superpowers/specs/2026-12-19-edit-robot-strategy-design.html). Robot profiles now support strategy changes from the next turn. Older saves retain Original. The bonus row shows the 63 point threshold. Three compact tray animations cycle at existing speeds, with the same saved faces and score rules. The Online client keeps manual Ready until the service advertises automatic readiness.

Local verification on December 19 passed 196 unit tests, headless legacy save edits and restoration, three successive throws across both speeds, profile conflict handling, the five-robot 78-turn game and extension, held reload and finish flows, and the WebGL renderer suite. A failed landing check led to reusing the same throw on resume and allowing enough time to settle. Independent review found no blocker. The simulated 0.12.0 client retained manual Ready and code entry. Production service last reported 0.12.0 with automatic readiness unavailable.

## Online seat readiness - 0.23.0 and service 0.13.0

Approved [Online readiness review](superpowers/specs/2026-12-19-online-ready-design.html). The first round still requires host Start. A connected private player screen marks only its own seat ready at setup and after the round results close. The last arrival starts the next round. Replaced links lose readiness. The client retains manual Ready on older services.

Local checks on December 19 passed 194 unit tests, 10 Firebase rules checks, 9 service emulator tests and the code/PIN claim race. Verified concurrent arrivals and duplicate tabs in RTDB, rejection of stale and revoked commands, automatic advancement, profile close and reconnect. Corrected a legacy setup flag after independent review. The emulator regression covers the flag on service 0.13.0. The browser game uses the same service build before that flag-only correction and never sends the unused flag on arrival. Headless Chrome completed all 156 turns in six rounds with two player contexts, host and MAIN, including retry, hidden-tab return, round replay and reconnect. Physical explicit Ready and hosted Solo passed. The Physical browser test now uses the current Chance picker and visible round board instead of hidden legacy fields. Physical devices remain untested.

## Offline Solo robot strategies - 0.22.0

Approved [setup and icons](superpowers/specs/2026-12-19-robot-strategy-design.html) implemented locally on 2026-12-19. Six fixed strategies use the visible hand and scorecard. Competitive also uses opponents’ public totals. Existing matches keep the previous logic. The roll generator, scoring rules, Firebase and hosted Solo are unchanged.

Local checks passed 190 unit tests and 10 Auth/Database emulator tests. Headless Chrome passed offline setup, separate contexts, reload, a 78-turn round with five distinct strategies, round extension, restart, stale writes, player edits, cold launch, storage concurrency, table preferences and a three-robot game. Checked setup at 320, 390 and 1050 pixels and scorecards across phone rotations. Verified the local Pages build with demo configuration and checked the strategy module in its integrity manifest. After closing the old client and waiting for 0.22.0 activation, Chrome reopened a real 0.21.0 save offline with identical state. Reopening before activation can still show the old setup. Independent review found an early stop after scratching Yahtzee. Opportunist now evaluates rerolls on five matching dice and passed the three-roll regression. Physical phones and public deployment remain unverified.

## Offline Solo dice finishes - 0.21.0

Tap a player name on the scorecard to open the profile. Pick the original, recessed or raised dots by sight and adjust the light for the curved styles. New players and robots start with raised dots. Older matches retain their original dots until edited. Saved finishes apply to the tray and enlarged view. The picker uses SVG examples, with actual curved surfaces in WebGL and shaded dots in the flat fallback.

Local verification on 2026-12-18 passed 175 unit tests, 10 Auth and Realtime Database emulator checks, the WebGL renderer suite, 10 offline control checks, profile edits and stale writes, IndexedDB concurrency, offline cold launch and a full round with three robots. Headless Chrome covered a phone viewport, including holds, edits, close without saving, reload and enlarged dice. Physical phone performance and iOS Safari remain unverified. No hosted profile, permission, setup or audio changes.

## Score scaling and team tray menu - 0.20.0

The category score and its badge scale together across Offline, Online and Physical play. The team tray menu holds game details, score history, comparison and settings. Verified 174 unit tests, 260 default-size Offline layouts, six-seat score sizing in Chromium and WebKit at 100%, 150%, and 200%, six rounds of Online play and current and legacy Physical score workflows against local emulators. Real iOS Safari hardware was unavailable.

## Dice presentation 0.19.1

Settled digital dice share a heading and custom finishes use softer side pips. Docked Roll fills the usable tray with a small vertical gap. Local renderer checks and all 174 unit tests passed. Offline viewport measurements were 68/76 px on phone and 121/129 px on tablet.

## Play Together scorecard and dice tray - 0.19.0

The Physical and Online player screens use a current-round table with one column per authorized player. Your seat comes first and the active column is highlighted. Online uses server dice, tap-to-hold controls and equal resting angles. Physical uses five unknown dice and its existing score-entry dialog. Both trays support top and bottom docking.

Local acceptance passed all 174 unit tests, the two-seat Physical scoring and dock/reload test, and the full six-round Online browser game across separate host, player and scoreboard sessions. Three Online tray widths passed five-die hit checks. Six-player Physical samples fit the game viewport at 345, 430, 768 and 1366 pixels wide. These are browser checks, not physical-device measurements.

## Six-digit invitation codes and verification PINs - 0.18.0

Trusted service 0.12.0 issues a unique code and an independent four-digit PIN for a Physical or Online seat. Confirmation consumes the invitation. A replacement retires the previous pair and activation expires after 24 hours. The frontend shows code entry when the service advertises support. Emulator browser acceptance covered independent claimants, invalid PINs and returning to the claimed seat in both modes.

## Player invitation handoff - 0.17.2

The Home Screen lobby accepts private Physical and Online player links before admin sign-in. The browser player view provides a copy action for transferring an invitation from LINE.

## Online app artwork - 0.17.1

The online app uses the approved yahtzee_online.png artwork in its masthead, favicon, Apple touch icon and separate Yahtzee installation manifest.

## Physical player score entry - 0.17.0

The current round shows each authorized seat side by side. Tap the current player's open category for running dice totals, manual points, zero, and confirmation. Category locks and reconciliation use the existing score command. Dice finishes are saved per seat in the local browser. Private legacy rooms retain their authorized personal view.

Verified four independent emulator sessions for player scoring, settings, shared results and reload. All 169 unit checks, 10 database rules checks, and the existing Physical browser acceptance passed.

## Online design review

[My games preview](https://berlinopotato.github.io/yahtzee/preview/) presents the proposed multiplayer screens using simulated games and notifications.

## Confirmed interface milestone - 2026-12-13

The owner confirmed the shipped Offline Solo 0.16.1 interface as the baseline for future design reviews. Use [confirmed-interface-0.16.1](https://github.com/BerlinoPotato/yahtzee/tree/confirmed-interface-0.16.1) to compare proposed changes with the exact approved release (commit `bd9b74b`).

## Frontend 0.16.1 - iPhone Home Screen sizing and dice touch targets

The [offline comparison](superpowers/specs/2026-12-13-offline-iphone-repair.html) reproduces the reported 59 px gap using different viewport-unit and workspace heights. The game restores the default Home Screen status-bar mode from the earlier release and fits the scorecard to the measured workspace. Each compact die uses its full touch lane. Holding remains available after the first and second rolls. A [WebKit report](https://bugs.webkit.org/show_bug.cgi?id=313800) documents the matching standalone viewport discrepancy. Native iPhone verification remains pending.

Local Chrome and WebKit verified the independent-height regression and 260 layouts each. Chrome verified edge taps in WebGL and flat rendering, eight safe-area cases and an offline cold launch. All 168 unit checks and 10 emulator rules checks passed.

Published in [Pages run 49087345124](https://github.com/BerlinoPotato/yahtzee/actions/runs/49087345124). A live 0.16.0 match and its held die survived the upgrade and offline reload. The running total reached the test viewport edge and all five off-centre taps selected their intended dice.

## Frontend 0.16.0 - Snap Roll into the dice tray

The owner approved the [interactive tray review](superpowers/specs/2026-12-13-offline-snap-tray.html). Roll can snap beside all five dice or float over the scorecard. The active match uses the available height beneath an opaque status surface. In the bottom dock, the dice stage itself extends to the edge. In the top dock, the running total extends to the edge.

Local verification covered 260 layouts each in Chrome and WebKit, eight Chrome safe-area scenarios, and individual hold targets at three phone dimensions in both engines. The 167 unit checks, 10 Auth/Database emulator rules checks, and offline cold-launch check passed. Native iPhone system rendering requires physical-device confirmation.

Published commit 4c137cb in [Pages run 49085906827](https://github.com/BerlinoPotato/yahtzee/actions/runs/49085906827). The live check preserved a rolled hand and held die from 0.15.0 after closing and reopening the installed session. Offline on the published update, both snap sides cleared the dice and the last game row reached the bottom with either dock. At 568 x 320 landscape, six-player play can require a short scroll to see Running total.

## Frontend 0.15.0 - Offline Solo table and celebration

The owner approved the [interactive review](superpowers/specs/2026-12-13-offline-roll-celebration.html). The update includes visual dice finishes, neutral offline lighting, a stable compact landing angle, dockable dice, a movable Roll button, larger totals or tray, auto-hiding Show dice, scoring with the expanded dice visible, and safe replacement of an unfinished match. The 0.84-second winning call plays on settlement. Its source is the CC0 [recorded Yahtzee call by MutilatorBCB](https://freesound.org/people/MutilatorBCB/sounds/691376/).

Local verification passed 167 unit tests, 10 Firebase Auth/Database emulator rules tests, 240 layout scenarios, and affected Chrome and Edge interaction checks. These exercised human/robot roll timing, offline installation and cold relaunch, profile and placement persistence, scoring across turns, restart/resume, and stale writes. Safe-area checks used emulation. No physical handset or tablet was used for verification.

Published commit 77585e3 in [Pages run 49083458287](https://github.com/BerlinoPotato/yahtzee/actions/runs/49083458287). The live upgrade check started with a held hand on 0.14.0, reopened after the previous app closed, then verified the identical saved match offline on 0.15.0. It also verified the published shout bytes, bottom tray, print picker, and restart/resume flow.

## Frontend 0.14.0 ? Adaptive Offline Solo table

Owner approved the [interactive table design](superpowers/specs/2026-12-13-adaptive-offline-table.html). The public release supports one to five robots, a responsive scorecard and movable production 3D dice, independent colors and faint six-sided prints, saved presentation settings and the extended Yahtzee cue. History is in Settings; archived cards identify the viewed round and pause live actions.

Local verification used the actual app, 60 device/orientation/player-count combinations, Chrome and Edge, software WebGL and flat rendering, offline service-worker installs, legacy IndexedDB saves, cold launch, concurrent profile saves and the Auth/Database demo emulators. A 0.13.3 match retained its held die after installing the new worker and reloading offline. All 166 unit tests and 10 emulator rules tests passed. Edge and WebKit each passed the 60-case scorecard layout matrix.

Published 510030d in [Pages run 49076564175](https://github.com/BerlinoPotato/yahtzee/actions/runs/49076564175). Ten assets from the public site matched the verified release source or audio bytes. Public Chrome checks passed six-player table preferences, live portrait and landscape rotation with a pending score, human and robot roll presentation, profiles, cold offline WebGL launch and saved holds. A match created in a separate public 0.13.3 installation before publication reopened offline under 0.14.0 with its complete game record identical. Native iPhone/iPad rotation and installed status-bar rendering still require physical devices.

## 2026-12-13 ? Offline Solo design review

[Adaptive table review](superpowers/specs/2026-12-13-adaptive-offline-table.html) awaits owner approval. Before captures the running 0.13.3 local app. The offline Chrome review passed table bounds checks for six viewport presets, both orientations and two through six players (60 combinations). Score selection and confirmation, history, compare, theme selection, expanded dice, hold, roll and reset were exercised in the simulated After view. The revised review uses square proposed values, three pale tray tones, and separate center-dice and roll-speed controls. Fresh offline Chrome checks verified square geometry across all 60 layouts, all three tones, both human and robot samples across all six visibility/speed settings, and reduced motion. The next review revision enlarges total-row digits by 12% and replaces the round footer with a draggable 50-pixel Show dice button. Offline checks across the same 60 layouts verified that the larger type leaves row heights intact, four-digit totals fit, and the default button position clears score choices and totals. Drag, tap and menu actions were exercised. The preview now embeds the released dice tray and WebGL renderer, with a stronger shadow on category examples. Offline Chrome verified green hold checks, release and re-hold, a held face surviving a roll, human and robot roll animation, and the Pikachu theme. The scorecard passed the 60-layout check. The expanded review now uses the production focus view with group dragging, independent dice color and print buttons, six face samples, and faint body prints under the pips. Offline Chrome checks passed for mouse and emulated touch dragging, hold, roll, 10% scale, and active-column changes. The 66-pixel square opener passed the 60 layout presets. The next review revision makes the expanded dice opaque, removes the visible menu icon, separates Roll dragging from group dragging, emphasizes the name and remaining rolls, and provides a playable 1.47-second extended Yahtzee call. Category labels are uppercase and below-target digits appear red on blue. Fresh checks passed in offline Chrome for audio playback, both drag gestures with mouse and emulated touch, tap and hold controls, and 60 layout combinations. A printed die surface sample was pixel-identical over red and green backdrops. The latest review restores normal category capitalization and light red below-target boxes, removes the expanded-view swipe hint, and matches Show dice, Back to scorecard, and both Roll buttons to the light blue score box. Offline Chrome verified their computed colors and the absence of the gesture caption with 2, 1 and 0 rolls left. Physical rotation and installed status-bar appearance await hardware verification.

## Frontend 0.13.3 · Offline install identity

The public 0.13.2 release contained the approved scorecard and still advertised Yahtzee Solo with the previous artwork. This update uses the supplied yahtzee.png in the [home-screen review](superpowers/specs/2026-12-12-offline-app-icon.html). It supplies separate Apple touch, bookmark, standard and maskable assets, sets the offline app name to Yahtzee (offline), and preserves the existing app ID and offline entry. Published bb1c5e5 in [Pages run 48975349772](https://github.com/BerlinoPotato/yahtzee/actions/runs/48975349772). The public offline HTML and manifest advertised the exact new name. A fresh public Chrome install loaded its saved match without network and all five cached icon hashes matched their release files. A public upgrade check reopening immediately after tab closure timed out on the previous title. Locally, closing the old app and waiting for worker activation before reopening preserved the 0.13.2 match and showed the new name and icons offline. Native iOS Home Screen appearance has not been verified on physical hardware.

## Frontend 0.13.2 · Category dice

Approved [scorecard design](superpowers/specs/2026-12-12-category-labels.html). Use smaller charcoal labels and white example dice with black pips, a shaded lower face and a cast shadow. The first Pages run failed at npm ci with E404 for retry-0.13.2.tgz. Restored the existing retry dependency and verified a clean install. Published commit a6cb047 in [Pages run 48973744260](https://github.com/BerlinoPotato/yahtzee/actions/runs/48973744260). All 12 focused renderer/install tests passed. Local and public offline browser checks verified 19 px white faces, black pips, cast shadows, single-line labels and five-dice fit at 430x932, 440x956 and 744x1133. Physical devices were not tested.

## Frontend 0.13.1 · Active player column and score colors

Approved in the [interactive scorecard review](superpowers/specs/2026-12-12-category-labels.html). The current player has a white column and a Rolling label in Offline Solo. The newest positive entry uses medium green (#347952) and earlier positives use pale green (#ACF3AE). Category names are larger, and summary labels stay on one line at the three reviewed portrait sizes.

Published commit daba91b in [Pages run 48972329349](https://github.com/BerlinoPotato/yahtzee/actions/runs/48972329349). Public offline browser acceptance passed at all three reviewed sizes. A public screenshot confirmed white active cells and warm gray adjacent cells at the header, middle and running total. Physical hardware remains untested. All 159 unit tests passed locally. The offline browser scenarios passed at 430x932, 440x956 and 744x1133, including turn changes, saved-score colors, label wrapping, and round completion.

## Frontend 0.13.0 ? Offline Solo scorecard

Published commit b3e8226 in [Pages run 48970445132](https://github.com/BerlinoPotato/yahtzee/actions/runs/48970445132). The [public Offline Solo game](https://berlinopotato.github.io/yahtzee/offline.html) passed all three viewport scenarios in offline-scorecard-controls.mjs, the cold launch and offline WebGL resume checks in offline-cold-launch.mjs and the complete four-player match, extension and history checks in offline-solo-browser.mjs. The downloaded voice recording matched the release SHA-256.

The offline scorecard uses category targets, numeric cross-outs, quieter values and on-demand rules. New matches default to 100 rounds. Hold Roll for match details, left/right placement, preferences and editable robot profiles. Show dice can be moved. The roll sound starts at the beginning of each accepted roll and a confirmed Yahtzee or awarded bonus plays the packaged voice clip.

Local Chrome verified complete four-player tables on 430?932, 440?956 and 744?1133 viewports, confirmed and bonus announcements, the last robot cue across round completion, stale-tab robot editing, profile persistence, keyboard category help, a complete three-bot round, cold offline WebGL resume and held rerolls. The Node suite passed 158/158, the demo Auth/RTDB rules suite passed 10/10, and the focused audio/control/presentation suite passed 15/15. Browser playback is instrumented. Physical iPhone and iPad speaker verification remains open.

## Offline Solo scorecard design review · 2026-12-12

Review opened at 19:11 Asia/Shanghai with a checkpoint due by 19:41. [Interactive offline review](superpowers/specs/2026-12-12-offline-scorecard.html) uses the running frontend with an in-memory four-player fixture. The Chrome offline check passed at 430×932, 440×956 and 744×1133. The full table fit each simulated portrait viewport. Category help, Roll side, robot editing, dragging Show dice, a confirmed 50 and decoded playback of both embedded clips passed. Revised preview uses neutral category help, regular-weight values, bold totals and the original dice styling. Offline Chrome verified that holding Roll opens Settings without consuming a roll, a quick tap consumes one, and the active name follows the turn. The owner approved implementation after the revised review. Physical devices and the reported intermittent roll audio require verification during implementation.

## Frontend 0.12.4 · Offline Solo dice row

Published commit ca060cb in [Pages run 47635566162](https://github.com/BerlinoPotato/yahtzee/actions/runs/47635566162). The public build passed the 390px touch-browser checks for the sticky row, overlay visibility, cold offline play and held-die resume. Physical iPhone testing remains open.

Offline Solo now mounts the same compact, sticky player dice row as hosted Solo during play. Local simulated-phone checks verified one Roll button, a compact tray that stays at the top while scrolling, background dice hidden during focus, and restored held dice after closing and reopening offline. A three-bot offline match passed score confirmation, round completion, extension and history.

## Frontend 0.12.3 · Ready dice and score confirmation

Published commit 91769c4 in [Pages run 47634234491](https://github.com/BerlinoPotato/yahtzee/actions/runs/47634234491). Simulated phone checks on public Offline Solo passed for the waiting dance in WebGL and flat mode, reduced motion, larger bright-green held checks, cold offline resume, and explicit confirmation throughout a three-bot round. Physical iPhone testing remains open.

The tray shows five gently moving decorative dice before the first roll. Reduced-motion mode shows them at rest. Held checks cover about half the die width with a bright-green fill. In hosted and Offline Solo, a score or cross-out is saved only after the player taps Confirm in the selected cell. Existing games and their scoring history are compatible.

Local verification passed all 151 unit tests, first-roll and held-reroll checks, cold offline launch and resume, an offline three-bot round, hosted Solo confirmation, and Physical and multiplayer scoring preference checks.

## Frontend 0.12.2 · Mobile throw and scorecard return

Published commit 59937f6 in [Pages run 47633221899](https://github.com/BerlinoPotato/yahtzee/actions/runs/47633221899). On the published Offline Solo page, a simulated 390px phone measured 83 to 96px of travel on 3D rerolls, 71px with the flat fallback, and zero movement for the checked die. Cold offline launch and resume with three bots passed. Physical iPhone testing remains open.

Loose dice follow a more visible arc through the focus tray and tumble into their landing spots. Checked dice stay still. The tray supports swipe up and a visible Back to scorecard button. Show dice has a larger bottom-right touch target.

Local verification covered the WebGL and flat renderer through Offline Solo, per-frame layout and held positions, hosted Solo gestures, active-player and spectator reconciliation against the emulators, and offline cold launch and resume. All 150 unit tests passed.

## Frontend 0.12.1 · Mobile dice focus and round history

Published commit `5bd81b5` in [Pages run 47631814187](https://github.com/BerlinoPotato/yahtzee/actions/runs/47631814187). The public entry served 0.12.1. Simulated touch browsers verified a single visible hand on opening and restoration on dismissal at 320, 390 and 980 CSS pixels. At 390 px the measured held die was 109 px wide and Roll was 125 × 76 px. The public Offline Solo also passed cold launch, offline resume, a complete three-bot round, extension and round-history navigation. These are browser simulations; hardware testing remains open.

The focus overlay shows a single hand above a dark, softly blurred scorecard. Five larger 3D dice settle across two staggered rows. The movable Roll control includes its remaining count. Dismissing the overlay restores the scorecard and its original dice controls. Hosted and Offline Solo use Round history for past scorecards.

Local checks passed 150 unit tests, both WebGL and flat focus interactions, per-frame die separation and held-die continuity through rotation and resize. Firebase emulator checks covered a held reroll and a separate spectator. Simulated phone checks at 320, 390 and 980 CSS pixels covered duplicate-hand suppression, larger touch targets and dismissal. Production and hardware evidence are recorded separately.

## Frontend 0.12.0 · Offline Solo and mobile dice

Published commit `c4d887a` in [Pages run 47630173335](https://github.com/BerlinoPotato/yahtzee/actions/runs/47630173335). At the public Offline Solo URL, fresh simulated phone sessions downloaded the app, disconnected, cold-launched, and retained checked dice through a tab close and reroll. A separate disconnected session played a complete four-player round with 52 scores, extended its schedule from 1 to 51, reloaded and reviewed round-one history. The full online browser check also passed six rounds with two private player invitations and a separate host and scoreboard on the local emulators.

December 6. Local verification completed for the Offline Solo entry, device-only saves, one to three bots, user-selected round extensions, and the stationary-check mobile dice overlay. The Pages worker caches the offline shell and verifies the release asset hashes. It never saves cloud commands or account responses.

The unit suite passed 149 tests. Six server emulator checks passed. Browser checks exercised active-player and spectator permissions, delayed acknowledgments, fallback rendering, drag and long press, full Solo scoring with three robots, and IndexedDB conflicts across tabs. The rules test played through round 50, continued to 57, and continued again to 58. The built Pages artifact passed a cold offline launch and mid-turn resume test on a simulated 390px phone. Real-device testing remains open. The release plan is in docs/superpowers/plans/2026-12-06-mobile-dice-focus.md.

## Floating Roll on wider touch layouts, frontend 0.11.4

An active player at a 980 CSS-pixel touch viewport lost the floating Roll button because its visibility depended only on the 720 px breakpoint. Touch devices now get the control at wider layout widths. The stylesheet URL carries the release version so a reload can fetch the fix.

The new assertion in `tests/solo-scorecard-browser.mjs` failed on 0.11.3 and passed after the CSS change. Independent Firebase emulator sessions covered phone touch actions and a 1200 px mouse layout. A separate WebKit check placed Roll 12 px from the bottom and right after scrolling a 980 px touch viewport. These were simulated devices.

## Scorecard and mobile Roll, frontend 0.11.3

Calculated choices use pale blue, larger navy points and a red × for column cross-outs. Each player's newest confirmed score has a dark-green mark with white text. On confirmation, the previous mark fades for 850 ms, including across Physical redraws. Reduced-motion mode switches immediately. The active Online or Solo player can tap or drag a translucent Roll button on phones.

Local verification on December 6 passed all 143 unit tests. Four Chromium scripts passed: `solo-scorecard-browser.mjs`, `scorecard-browser.mjs`, `score-badges-browser.mjs` and `profile-browser.mjs`. Independent sessions on the local Firebase emulators covered drag, cancellation, single-tap reroll, resize, fallback controls, confirmation, fade, peer synchronization and reload. Phone sizes were simulated.

## Solo game handoff, frontend 0.11.2

A Solo owner link uses the Google account that created the game. On a second device with a different approved account, the old screen showed an unavailable private invitation and offered no account switch. The recovery screen now identifies the local account, offers switching on the same game URL and distinguishes a missing game. The owner can see their email under Google account on the original device. Other players cannot discover the owner's email through the link.

An isolated two-device Playwright test with the local auth, game service and database reproduced the missing switch, then verified wrong-account recovery, owner privacy, sign-in on the original URL and a synchronized roll. Seven focused sign-in and Solo client tests passed. Frontend-only release.

## Hold to compare, frontend 0.11.1

Locked scores hide differences by default. Hold to compare reveals the existing upper-section targets and signed differences beside every affected score. The control appears beside the round on the Solo table and in the sticky mobile player rail. A read-only browser fixture verified touch release and cancellation after scrolling, mouse release outside the control, keyboard release, unchanged row heights and cell fit at 320 and 1000 px. All 18 focused scorecard view tests passed. This change is entirely in Pages.

## Live Render and cleanup configuration verified

Render health now reports release 0.11.0. GitHub has the repository secret YAHTZEE_RETENTION_SECRET and the repository variable YAHTZEE_RETENTION_ENABLED equals true. At verification the latest cleanup run (47574024329) was skipped. The first successful hourly run will verify the shared secret end to end. Production Firebase rules publication has not been independently verified.

## Production deployment check, December 6 at 08:56 Bangkok

GitHub Pages run 47595466849 deployed application commit 6ef535d successfully. Isolated Playwright loaded the public site and counted 18 dice sets. Render health still reported 0.10.0. A fresh Firebase CLI database deployment to yahtzee-c37d3 failed with HTTP 403 during project lookup, before rule publication. The latest GitHub retention workflow was skipped. The repository has neither the retention enable variable nor a repository Actions secret for that workflow. Render deployment and scheduler secret setup require owner access. The real-device LINE sign-in remains unverified.

## Illustrated character dice, release 0.11.0

Eight sets join the ten original finishes. The gallery and scorecard icons use the same vector portraits as the visible dice side. The upper face continues to show the rolled value. Two independent Playwright sessions verified that Pikachu and Tabby Cat saved together and synchronized after reload. The Physical emulator verified dice-set ownership with Totoro. All 36 profile and Online engine tests passed. Renderer checks distinguished all 18 sets in both WebGL and fallback mode.

Production requires Pages, Render 0.11.0 and the matching Realtime Database rules for Physical games. Before publication, Render health reported 0.10.0. Production profile writes require a signed-in game or private player link.

## Locked-score badges, frontend 0.10.5

Locked scores and cross-outs use larger light green and light red circles. A signed lower-right badge shows the difference from three matching dice in Ones through Sixes. Cross-outs count as zero. Exact-standard scores and lower-section categories have no badge. The display uses existing scores without changing game totals. All 36 focused view tests passed. Isolated Chromium checked both circle colors, both badge colors and cell fit at 320 and 1000 px.

## Tray score overlay and turn prompt, frontend 0.10.4

The score recap is centered across the active dice on a translucent band. The waiting prompt gives the player name its own line and the portrait occupies 76% of the compact tray height. The recap remains non-interactive and honors the existing timing and preference. Isolated Playwright measured the portrait, caption placement and stable tray height at viewport widths of 360 and 1000 px.

## Compact confirmation, frontend 0.10.3

The selected score cell contains one green CONFIRM button. Its accessible name includes the category and points. The 48px button shares the choice's height. All 36 focused view tests passed. An isolated Playwright run at 360px measured every category row before and after selection in Online and Physical games and verified the heights stayed unchanged, including when navigating and locking the score.

## Shared profile save and blue score choices, 0.10.2

Player profiles now have one Save all changes action. Names, dice sets and photos are validated before writing. Physical uses one multi-path update and Online uses one server transaction with per-seat permission checks. All available score squares use the same light blue, including cross-outs. Locked values retain their circles.

Verified 36 focused unit tests, independent Solo player sessions with multi-profile changes and validation recovery, the Physical multiplayer browser suite, and computed score-choice colors in Solo and at 360 px in Online and Physical. Online multi-profile saving requires Render 0.10.2.

Frontend commit `e83c587` was deployed in [Pages run 47593510413](https://github.com/BerlinoPotato/yahtzee/actions/runs/47593510413). Isolated Playwright verified the shared Save all button and the matching blue square backgrounds on the published site. Render still reported 0.10.0 immediately after Pages deployment. Owner deployment of the new backend was requested.

## Visual dice picker, frontend 0.10.1

Each player profile shows all ten named dice previews as a responsive radio group. The preview uses the same body, pip colors and motifs as the player's dice. Two focused profile tests passed. Isolated Chromium verified the ten previews at widths of 360, 390 and 1100 px, changing a human and a robot independently, saving, reopening and synchronizing the change to a second browser session. This release uses the existing 0.10.0 server.

## Tabletop lobby and round changes, 0.10.0

December 6. The owner selected a felt lobby with player portraits, dice previews and one Start button. Isolated Chromium verified live seat changes and a single Start action at 360 and 1100 px. Each human taps Ready between rounds and robots are ready automatically. Independent local browser profiles verified that an Online invitation can be recovered after reload and rotated by another admin. Google account restoration was verified across browser restarts using the same local browser profile. A full Solo round, a three-robot game, Physical round transitions, early podium dismissal, concurrent readiness and private invitation revocation passed locally. The Firebase CLI returned HTTP 403 when publishing the rules. The owner subsequently confirmed publishing them in Firebase Console.

Release candidate checks passed all 138 unit tests, ten database access tests and both retention tests. Four independent browser sessions completed a six-round, 156-turn Online game with a 360 px player, a second private player, MAIN and an admin. Separate rendering and audio checks covered score feedback, persisted controls, dice skins and distinct bonus cues. A 44 px mobile hit target found during this run was increased and the six-round acceptance passed afterward. Source and staged additions were checked for private configuration before publication.

Published the application code at `8ea4c6f`. [GitHub Pages deployment](https://github.com/BerlinoPotato/yahtzee/actions/runs/47592110881) succeeded. A fresh isolated Chromium session loaded the production sign-in screen and verified the published lobby, three-seat preview and all ten dice settings. Render initially reported 0.9.0. After the owner initiated deployment its public health endpoint reported 0.10.0. On the live server, both session and invitation requests without authentication returned 401 and accepted the GitHub Pages origin. Full authenticated games were exercised locally against Firebase emulators. A real phone sign-in and a full game on the production database were not exercised.

## Fixed online rolls and turn headings, 0.9.5

December 6, 00:18 Bangkok. Next checkpoint by 00:48. Set new rolls to 900 ms, including robots and existing rooms. Preserve the published deadline of a roll already in flight. All 132 unit tests and four HTTP/Firebase emulator tests passed. Isolated Chromium verified separate active and spectator headings, exact 900 ms first and second rolls, holds and reconciliation. The client supplies 900 to older servers when creating a room. Full local Solo browser acceptance passed. GitHub Pages published 49198d0 (run 47547548076); isolated Playwright verified the published heading, setup forms and timing fallback at 390px and 1262px. Four production Render checks returned 0.9.0. Existing rooms with longer saved durations require Render deployment of 0.9.5 to adopt 900ms automatically.

## Mint held marker, 0.9.4

December 6, 00:06 Bangkok. Next checkpoint by 00:36. Reproduced a blank badge with older empty-span markup. Paint both the mint fill and dark check in the badge stylesheet so the mark also appears on existing markup. Dice-renderer checks passed. Pages deployed aa0083d (run 47546128697); screenshot pixel checks verified the dark tick inside the mint badge on published assets at 390px and 1262px across M/L/XL, including empty badge markup.

## Held-die marker, 0.9.3

December 6, 00:01 Bangkok. Checkpoint by 00:31. Center the larger green check on the lower half of held dice. Regression reproduced the original undersized marker. Isolated Chromium verified centering, a 24px minimum diameter and top-face clearance at 360, 390 and 1262px across M/L/XL. The complete dice-renderer test passed, including hold/reroll behavior. Inspected the 390px XL image. GitHub Pages published 663fa04 (run 47545615270); isolated Playwright verified the published badge at 390px and 1262px in all three sizes.

## Existing Online and Solo round celebrations, 0.9.2

December 5, 23:55 Bangkok. Next checkpoint by 00:25. Reproduced a missing podium after automatic round advancement. Show the latest completed round from saved scores and automatically open its podium on a live round transition. All 23 focused tests passed. Pages published 1cf5c1d (run 47544860927). Isolated Chromium tested the published assets with a synthetic pre-existing one-bot game at 390 and 1262 pixels: automatic podium, round-specific scores, dismissal and replay all passed. Live Render health also reported 0.9.0 with roundPodium true.

## Score confirmation, 0.9.1

December 5 at 23:45 Bangkok. Next checkpoint by 00:15. Replace automatic scoring after three seconds with an explicit preview and confirmation. Offer one-tap scoring in Settings and remember the choice in this browser. Local verification passed 142 unit tests and isolated Chromium checks for Physical, Online, and Solo. A preview remained uncommitted beyond the old deadline; selecting another category and explicit confirmation, one-tap scoring after reload, cross-outs, and multi-session score propagation passed. Pages deployed 143be52 (run 47544558308). Isolated Chromium verified both modes against published assets with sample scores at 390px and 1262px. The solo emulator full round passed. The broader Online suite stopped at its existing 48px die-target assertion; a diagnostic completed round one but the 0.8.0 local backend lacked intermission. This Pages-only scoring change works with that backend.

## Round podium, 0.9.0

December 5, 23:35 Bangkok. Verified round-only totals, bonuses, tied winners, optional photos, local dismissal and reopening. New Online and Solo games pause at intermission; existing rooms retain their original progression. The Physical host uses the existing round advance and final Finish game action. Legacy private Physical links without access to the roster have only their own card. The full unit run passed 141 checks; the final podium and Online view tests passed 22 checks. Isolated Playwright exercised two concurrent Firebase emulator sessions in both Online Solo and Physical, including dismissal, authorized continuation, persistence and live updates. GitHub Pages published commit 0954752 (run 47543009260). Isolated Playwright verified the published modal at 390 and 1262 pixels using synthetic scores, including dismissal and reopening. The four-session Physical emulator acceptance passed. After publication the exact production Render /health URL still reported 0.8.0; the live Online/Solo intermission requires the owner to deploy the latest main commit on Render and verify 0.9.0 with roundPodium true. The /health endpoint rejects query strings. A real production game was not used for acceptance.

## Consistent 3D dice, 0.8.1

December 5, 23:23 Bangkok. Next checkpoint by 23:53. Score confirmation used five cloned flat faces over the live canvas. Reused the live scene for scoring and increased only the upper pip radius from 0.094 to 0.114. The new browser regression reproduced the five unwanted tiles before the change. Isolated Playwright passed at 360, 390 and 1262 pixels after the fix, including an incoming roll interrupting the recap, settled values, holding, sizing and fallback controls. The emulator-backed solo browser suite passed a full one-robot round and a three-robot rotation. GitHub Pages published ec347a7 (run 47542160431). Isolated Playwright verified the deployed 3D roll and five recap face values using synthetic hands at 390px and 1262px.

## 3D rail and game profiles

December 5, 23:03 Bangkok. Next checkpoint by 23:33. The owner selected game-scoped profiles. Verify role-specific picture and name updates and restore visible 3D faces and roll animation in the compact player rail. Desktop WebGL die widths measured 41/54/69px at M/L/XL, and 27/35/46px on the two phone viewports. Bundled Chromium verified movement, holds and settlement. With the updated local API and rules, independent sessions verified robot rename and avatar upload/removal, live propagation, reload, and Physical host/player scope. Unit suite 130/130, server emulator suite 7/7, Physical rules/model/views 30/30. Production Firebase CLI access to the intended database returned HTTP 403. Pages deployed commit 5f862d1 (run 47540863956). Isolated Playwright verified the published WebGL canvas, increased XL scale, roll and settlement, and JPEG thumbnail conversion at 390px and 1262px using synthetic data. After publication Render still reported 0.6.0. Owner action remains for Render deployment and live Physical rules publication. The Online editor appears only on a server that advertises profile support.

## Desktop right rail, 0.7.4

The previous layout stopped at 720px. Active Online and Solo player tables now use the sticky right rail at desktop widths as well. Playwright verified a signed-in emulator game at 1262 x 1023, including the compact tray, one Roll button, concealed score badges, and holding across separate mobile and desktop sessions. A rendered table check passed at 320, 390 and 1262 pixels. All 18 affected view tests passed.

## Mobile right rail, 0.7.3

The selected Right rail layout applies to active Online and Solo player tables at widths up to 720px. Five dice stay in one row with Roll beside them. The sticky turn bar contains Scores and Settings. Playwright verified phone and desktop geometry, scorecard access while pinned, held-die continuity between independent sessions, size selection, and timed scoring. The local unit suite passed 126 tests. GitHub Pages published commit 9e11acc (workflow 47538690843). Isolated Playwright verified the deployed table assets at 320, 390 and 1100 pixels using a sample hand without writing a production game.

## Mobile table previews

Five standalone HTML layouts compare sticky dice trays and in-felt Roll buttons. Each places the scorecard immediately below the felt and hides score badges behind Scores. Isolated Playwright verified all five at 320, 390 and 1100 pixels, including pinned geometry, zero gap to the scorecard, holds, rerolls, score disclosure, and cancellation. Prototype choices are stored on the reviewing device. Live game data and rules are separate.

## Three-second scoring, 0.7.2

December 5, 22:30 Bangkok checkpoint. Next checkpoint by 23:00. Local Playwright verified switching, tap-to-cancel, interruption on background or offline, and explicit cross-outs. Two isolated solo sessions observed one server-confirmed score. The countdown runs on the selecting device. Existing server turn and version checks enforce the lock. Pages deployed commit 65d5f83 (workflow 47536944651). The live bundle displayed 24 in Sixes and its countdown elapsed after 3000 ms. Local verification passed 126 unit tests and isolated Playwright sessions covering Physical, Online and Solo. The production smoke check used a local preview cell and made no game writes.

## Scorecard contrast, 0.7.1

Locked scores have a gray background and a padlock. Available positive scores use white buttons with a blue outline. The highest scores retain their light-blue fill and star. Isolated Playwright checked the rendered styles and padlock at 360 and 1000 pixels.

## Table interaction and mobile sign-in

Pages 0.7.0 deployed successfully at d529a28 (workflow 47535217654). Isolated Playwright checks against the published site verified the LINE handoff link, the external sign-in entry and collapsed Settings with XL selection. Real iPhone Google sign-in remains unverified. Render health still reported 0.6.0. A focused scoring check verified four matching dice for all six upper categories, including 24 in open Sixes and exclusion of an already locked Sixes box.

December 5, 22:00 Bangkok. Next checkpoint by 22:30. Verify stable board position during rolls and holds, detailed solo comparisons, size and audio controls, confirmation feedback for humans and robots, and simultaneous sessions for the same approved account. Real iPhone OAuth and emulator sign-in are tracked separately. The owner confirmed the failure began in LINE and ended in Safari. Google sign-in now starts in the external browser when a LINE session needs authentication. Settings stay collapsed until opened. Local Playwright measured at most one pixel of board movement through roll, hold and selection, with the same held die visible in a second signed-in session. At 360px and 1200px the solo comparison supported all four seats, locked history and horizontal scroll. Tests covered muted and enabled preferences across reload, score and next-turn tones, final human and bot dice, and completion of a six-round multiplayer game. The LINE handoff and subsequent sign-in screen were tested with simulated mobile browser identities. A physical iPhone completing Google OAuth remains unverified.

## Publishing solo games for approved admins and players

December 5, 21:34 Bangkok. Next checkpoint by 22:04. Admin approval now grants self-service solo play, and the same signed-in Google session opens both routes. Removing both approvals revokes solo access. A private invitation continues to grant one seat in one room. The live Render health check reported version 0.5.0 before rollout. The focused emulator service suite passed seven tests. The unit suite passed 120 tests. Playwright passed in three isolated headless Chromium sessions at mobile width: admin-only approval and two bots from the signed-in dashboard, completion of a full round, three-bot rotation, reconnect, revocation and a one-room invitation. GitHub main received release f848b12 and Pages deployment 47531902249 succeeded. A separate Playwright session verified Play alone navigation and the signed-out gate on the public site. Render still reported 0.5.0 after Pages published. The owner can activate the 0.6.0 Online API with Manual Deploy / Deploy latest commit. A production bot game remains unverified.

## Live rollout and solo play

December 5, 21:09 Bangkok. Next checkpoint by 21:39. Owner confirmed publication of the 0.5.0 Firebase rules. Pages release 0.5.0 succeeded (workflow 47529044880), and the live export module returned HTTP 200. Render served the previous health response without a version. Owner was asked to deploy the latest main commit. Solo play requires a separate owner-managed Firebase allowlist, unlimited repeat games and 1 to 3 robot opponents. The owner approved server-run bots, repeated self-service games for Firebase-approved users, and admin invitations scoped to one room.

The owner confirmed publishing the solo rules on December 5. For version 0.6.0, the local unit suite passed 119 tests. The subsequent dual-role correction passed 38 engine and authorization checks. The final independent service/emulator run passed seven tests and the rules suite passed ten. Separate admin and player roles remain enforced when one account holds both approvals. A private invitation grants access to its own room. Deployment and a live signed-in game are separate acceptance steps.

## Dice sizes 0.5.1

GitHub Pages deployed commit d6f63be on December 5. Workflow 47530077703 succeeded, and a read of the production JavaScript verified the selector. The Online dice table offers M, L and XL in 3D and fallback rendering. Size is a local preference shared across rooms on the same browser. The existing M size is the default. Mobile Chrome tests cover increasing sizes, hold interactions, persistence after reload, XL lane separation and unchanged face values.

## Game length, retention and result files

Work started December 5 at 20:56 Bangkok. Next checkpoint by 21:26. Delivery criteria for both modes are an editable integer from 1 to 50 with square 5, 10 and 15 presets, immediate admin deletion with named confirmation, automatic cleanup after 72 hours measured from trusted creation time, and a standalone HTML result that admins can download or share. Validation will use synthetic rooms locally. Production activation of expiry must account for existing rooms and Render Free sleeping.

Version 0.5.0 passed the local mobile browser flow for both modes. A signed-in admin created games at the range boundaries, downloaded HTML, and immediately deleted each named fixture. A second browser test covered separate admins, signed-out denial, cancellation, and confirmed deletion. The local suite passed 110 tests and the generated Firebase rules passed 10 emulator tests. A two-player Online simulation completed 1,300 turns across 50 rounds. Chrome opened the exported 50-round file offline with scripts disabled. Native mobile sharing was simulated. The dedicated cleanup tests covered authorization and removal of due rooms in an isolated emulator namespace.

Production requires the updated Firebase rules, the matching Pages and Render releases, then private scheduler configuration. Automatic removal also covers active rooms, is batched, and can occur later than 72 hours. No production room was used for destructive testing.

## Online service on Render

On December 5 the production Online server deployed on Render Free in Singapore. Its health endpoint returned HTTP 200. The Pages origin passed the browser preflight, a signed-out catalog request returned 401, and an unrelated origin was denied. [Pages deployment 47527062521](https://github.com/BerlinoPotato/yahtzee/actions/runs/47527062521) succeeded and the published configuration points to the Render service. The signed-in production browser displayed the enabled Create online game button. A two-player production test, including rolls, held dice, scoring and expired-turn recovery, remains unverified. The automatic approval review declined creating a persistent production test game without specific approval. Free-instance idle sleep can delay the first request and unattended timeouts.

## Production release 0.4.0

GitHub Pages [deployed the admin release](https://github.com/BerlinoPotato/yahtzee/actions/runs/47524484528) from commit `14b1fd4` on December 5. The project owner confirmed Google provider activation and publication of the rules and showed the private allowlist entry. Firebase's public configuration confirmed the Pages domain is authorized. Production rejected anonymous reads of a Physical room path, an Online room snapshot path, and the administrator list with HTTP 401.

In a clean Chrome session, the live start, MAIN, and admin routes for both modes showed Google sign-in, and sign-in reached the Google account chooser. An invalid Physical player invitation reached its own unavailable-link screen without a Google prompt. Opening the live dashboard as the approved account still needs the owner's Google session. No production game was created or deleted during these checks. Production Online creation continues to require a trusted backend. The earlier preparation notes below describe the state before deployment.

## Google admin access and retention

The verified source was published on [the 0.4.0 release branch](https://github.com/BerlinoPotato/yahtzee/tree/release/google-admin-0.4.0). Its snapshot uses a no-reply author address and preserves the existing public branch history. Neither nominated admin email nor its database key appears in the release tree. The superseded address already exists in historical public Git author metadata. The GitHub Pages workflow is available for cutover after the live Firebase allowlist, authorized hostname, and database rules are in place. Publishing the release branch did not change the website.

Work began December 5 at 19:52 Bangkok; checkpoint due by 20:22. Version 0.4.0 is verified in the local preview. The owner approved shared Google administrator access and manual game deletion more than 72 hours after creation. Only valid player links bypass the admin sign-in screen. The replacement admin entry was saved and the earlier address removed in the emulator. Owner confirmed the Google provider is enabled in production. The existing CLI session returned HTTP 403 on project registration and could not read the production allowlist. The public Firebase configuration confirmed the Pages hostname was absent from authorized domains. Production permission rules, the live allowlist, domain approval and real Google sign-in still require cutover or verification.

Implementation order: enforce verified Google and private membership in RTDB and the trusted API; gate protected routes and expose shared game management; verify denial, player-link continuity, admin revocation, and the deletion cutoff in independent sessions. Existing undated rooms receive a server timestamp at their first admin observation to avoid guessing their age. No automatic deletion.

Local verification passed 103 unit checks, 11 RTDB policy/configuration checks, and four live Online emulator scenarios. Chrome verified two admins managing each other's games, confirmation and cancellation of eligible deletions, preservation of newer games, old admin-link protection, login-free player links, revocation offline and across tabs, Physical 6/10/13-round regression, and authenticated Online history. Online deletion retains only a private marker so delayed creation retries cannot recreate deleted games. The production-shaped Pages build contained the expected 21 assets plus generated config and excluded the local emulator sign-in helper.

The Online browser run committed all 156 turns; its final live MAIN assertion timed out while the emulator rules were being replaced. After correction, the same completed room reopened with 78 scores per player, and an isolated final-turn browser test verified live propagation to an independent signed-in MAIN viewer. The interrupted run is retained as partial evidence. The 360px scorecard, held-dice, lost-response recovery and separate Physical/Online direct-copy checks also passed.

## Local preview 0.3.6

December 5, 19:46 Bangkok, checkpoint due by 20:16. Simplified the private Online player route. During play, the personal scorecard follows the turn header and dice controls directly. Opponents’ totals, score announcements and proposals and the large personal score banner are omitted. Personal totals remain in the matrix. MAIN retains its public scoreboard and proposals.

All 28 Online and shared view tests passed. At 360px on the local preview, Chrome verified that the private scorecard immediately follows the dice section, the extra score panels are absent, and score selection and inline confirmation work through the handoff to the next player.

## Local preview 0.3.5

December 5, 19:44 Bangkok, checkpoint due by 20:14. Removed the extra synthesized throw, collision and landing sounds from Online rolls. Each audible roll uses the supplied 1.071-second recording once at natural speed, ending at the host-selected settlement time. Chrome decoded the real MP3 during a ten-second roll and verified silence before the clip, audio at landing, and silence afterward. Nine focused checks passed. Port 4175 served the updated modules, bundle and MP3.

## Local preview 0.3.4

Investigation began at 19:31 Bangkok, with a checkpoint due by 20:01. At the reported 528 × 303 tray size, a Chrome WebGL regression reproduced five tumbling dice appearing as three silhouettes at four timestamps. The camera projects depth across the same pixels, and the animation allows lateral travel and blends each die independently into its landing position. The updated renderer reserves horizontal clearance for the full tilted cube during both tumbling and landing. The live port 4175 preview served the rebuilt bundle.

Chrome verified visible separation between all five dice across 72 sampled frames (eight seeded nine-second rolls). The mobile WebGL suite passed, including holding, landing faces, reduced motion and spectator behavior. All nine dice presentation checks passed.

## Local preview 0.3.3

Investigation started at 19:29 Bangkok, checkpoint due by 19:59. The local Online API rejected the new port 4175 preview origin with HTTP 403 before the create action reached Firebase. Added port 4175 to the emulator-only list of permitted local origins.

After restarting the local API, the 4175 preflight returned 204. Chrome on that preview reproduced a pending create with six rounds and nine-second rolls, then successfully opened the admin view using Check action once connectivity was restored.

## Local feedback preview 0.3.2

The December 5 investigation began at 19:11 Bangkok, with a checkpoint due by 19:41. Local only. Production remains at the earlier verified release.

- **Dice.** A dropped first-roll frame let the selection callback see temporary rendered faces instead of the five official values. Final faces are now drawn before enabling hold or score controls. Reroll trajectories stay clear of the held rail. The loading fallback conceals moving dice until settlement; already-held dice remain visible. Chrome regression tests verified first-tap timing, a held reroll, late observers, delayed acknowledgments, and visible travel during a ten-second roll.
- **Sound and timing.** The previous roll produced a continuous filtered-noise tail without any contact. New short sounds follow release, physical contacts and landing; felt, wood and die collisions have different timbres. Three Chrome waveform checks passed, including quiet intervals with no impact. Audible realism still needs listener feedback. Hosts can choose quick (0.9 seconds) or any whole second from 1 to 10. The default remains five seconds.
- **Scorecards.** Immediate score gains include the upper bonus and additional Yahtzee bonus. Tied highest choices get light-blue starred squares, other positive choices have a secondary style, and legal cross-outs are marked separately. Selection and confirmation occur inside the current round of the full personal scorecard.
- **Copy.** Direct Copy buttons accompany Share wherever a link is available. A player invite must still pass its revocation check. Browser acceptance verified working private invitations, separate host and public MAIN links, bypassing the native share sheet, and refusal to copy a replaced invite in both modes.

Local verification passed all 101 automated tests. At 360px in Chrome, separate Physical and Online sessions verified 48px score targets, the active round beside the sticky category labels, bonus-aware choices, inline confirmation, and persisted scores and crosses. The first-roll, audio and sharing checks above ran against the local preview. Listening on a phone and validation inside LINE remain open.

The supplied stereo MP3 decodes to 1.071 seconds. The preview on localhost port 4175 plays it once during the final bounce. A Chrome Web Audio check loaded the actual file and verified scheduling for 0.9-, 5- and 10-second rolls, with no recorded cue scheduled while muted. The four-context Physical browser regression also passed.

## Local feedback preview 0.3.1

Local revision started 18:53 Bangkok, December 5, with checkpoint due by 19:23. The owner clarified that one column contains 13 scoring turns per player, each with up to three throws. Players alternate after each permanent score or cross. Both modes start fresh categories and bonuses in each new column. Already-created games keep their rules. These changes are available on the local preview; production remains at the verified release below.

The table now has brighter top faces with stronger pip contrast, muted side pips, and a green held check attached at the die's side. Select an eligible cell directly in the current scorecard and confirm in that cell. Active choices briefly highlight following a roll; reduced-motion users see a static cue. New games default to a five-second roll with host-selectable 0.9- and three-second alternatives. Synthesized rolling and collision sounds follow the server settlement time.

Verification: 91 unit/regression tests passed, including 25 trusted-engine tests for new and legacy games. Six Firebase rule scenarios passed, including an entire six-column Physical game and rejection of an extra bonus based on an earlier column. Two trusted-service emulator scenarios passed. Four Chrome sessions verified new Physical turns/crossing, then legacy private link, recovery and locking behavior. A first recovery test reused an existing browser connection while installing its packet hook; rerunning in a fresh document with historical listener behavior restored passed. Dedicated renderer tests covered actual rendered faces, late joins, five-second audio envelope, reduced motion and context loss. The visual review at 390px moved the green check clear of the upward pips. Sound character and physical LINE devices still require listening/device feedback.

Final local Online acceptance used four independent Chrome sessions on the real Auth and RTDB emulators. Two players completed six columns, 78 scoring turns each (156 locked entries), while the host and MAIN watched. The browser test checked the five-second creation default, selected the quick timing for the long game, held and released dice, previewed and confirmed from scorecard cells, restored a disconnected viewer and reached the final standings. The local source scan covered 39 files. No production deployment or billing change was made for this increment.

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
