# Requirements

## Shared administration

The start page, MAIN, game catalog and both modes' admin pages require a verified, allowlisted Google account. Approved admins may manage any game. Existing private player invitations continue to work with no login prompt. Admins can delete any game immediately with a named confirmation. Games expire after 72 hours from trusted creation time, including active games. Both modes accept 1 to 50 whole rounds with 5, 10 and 15 presets. Admins can export and share results as standalone HTML. An undated existing game starts a conservative retention clock on its first admin observation.

## Original release requirements (legacy round format)
- Admin creates a named game, chooses 6, 10 or 13 rounds, adds players, generates and shares individual private links via LINE. Classic = 13 rounds; 6 and 10 are house variants. Players may enter/confirm their own display name before start (admin may prefill); freeze roster/names when game starts.
- MAIN is a read-only dashboard with a MAIN summary tab and one tab per player. Summary shows round-by-round points for all players, separate upper and extra Yahtzee bonuses, total, ranking, confirmation status, winner/ties. Individual tabs show all 13 categories with dice examples and all selected game rounds side by side, sticky category labels and total. Large bold current/final score. Clearly distinguish blank from zero. Mobile first; scroll table, not entire page.
- PLAY: individual unique URL, no name in URL, no account. All unused categories open in current round; choose exactly one score, confirm with irreversible warning, then close editing until next round. All previous scores stay locked. Show all rounds and optional current-round view. Players are trusted to report physical dice honestly. This manual flow applies to Physical games.
- Admin controls start and next round; all players must confirm first. At final round completion, finish automatically or provide a clearly labeled Finish action. Never reopen a confirmed category. Admin can regenerate individual link, invalidating old one. No edits/deletes to confirmed score even by admin. Keep historical game records and make them reopenable with saved main/admin links. Prefer a simple local recent-games list; no global public history directory.
- Auto-refresh MAIN and PLAY with visible connection status; do not clobber in-progress inputs. On mobile app switching/reopening fetch server state, preserve confirmed scores across devices. Handle failed or uncertain submissions with refetch, never pretend success. Firebase listeners carry live changes and refresh on resume.
- Share MAIN read-only URL separately from private player/admin links. Use system share or copy fallback, never show player secrets on MAIN. No login for players. No paid domain. Keep operating cost within free quotas.

## Two-mode specification

The [approved master requirements](MASTER_REQUIREMENTS.md) govern both modes. Sections 4–7 define game setup, private links and turns. Sections 8–18 define the table, audio, countdown, scoring, spectators and mobile interaction. Sections 19–23 define security, state recovery and acceptance. Firebase listeners broadcast Online gameplay. Existing Physical games retain their identifiers, score records and host-controlled progression.
## Local preview feedback

For new Online games the host can choose the quick 0.9-second roll or any whole second from 1 through 10. Five seconds is the default. Games created before this setting was introduced retain their previous settlement time. Shared timestamps determine when the final result is actionable.

After a roll, eligible boxes in the active player's scorecard show calculated points. Choose a box to preview its score and use its inline confirmation to commit it. A brief highlight draws attention to available choices. A static highlight serves players who prefer reduced motion. A green check identifies a held die.

New Physical and Online games use 13 scoring turns per player in each round column, with up to three rolls and holds per turn. Players alternate after scoring or crossing one unused box. Boxes and bonuses reset at the next column. Crossed boxes contribute zero, remain locked and are distinct from unused boxes. Existing games retain their original rules. See [game rules](GAME_RULES.md).


## Full scorecard and direct copying

Local 0.3.2 shows score selection inside the player's complete round-by-round matrix. Light-blue starred squares mark all legal choices tied for the largest immediate gain including bonuses. Other positive scores and legal cross-outs have separate styles. Tapping a choice previews it, and confirmation locks it in that cell. The same matrix supports assisted Physical scoring when five dice are entered. Player eligibility and Joker restrictions remain authoritative.

Every available player invitation has separate Share and Copy buttons. Host and MAIN links also have direct Copy actions wherever they can be shared. Validate a private player invitation before copying it. A public MAIN viewer can copy only the public link.

Each audible roll plays the supplied final-bounce recording once at its natural speed, timed to finish at settlement. The host controls the visual roll duration independently. Official faces must already be visible before the first hold or scoring input is enabled. Rerolling other dice preserves a held die's face, position and orientation throughout.

The private Online player view places the personal scorecard immediately below the dice table and controls. The scorecard includes personal totals. Shared standings and other players’ score announcements belong on MAIN.

## Solo Online play and dice size

Existing admins and solo-approved Google accounts can start unlimited solo games with one to three server-controlled robots. An admin can issue a private invitation to one solo room. Robots roll, hold and score using the standard rules. The Online dice table offers M (default), L and XL on each device. Changing size preserves rolls, holds and scores.
