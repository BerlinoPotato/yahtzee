# Offline Solo scorecard and controls

Approved against [the interactive design](../specs/2026-12-12-offline-scorecard.html). Work resumed around 19:35 Asia/Shanghai. Next checkpoint by 20:05.

1. Verify failures for new-match defaults, profile edits, score appearance and Roll gestures. Extend the saved-game actions using the existing version checks. Keep old saves and extensions compatible.
2. Opt the offline scorecard into compact category help, target colors, zero presentation and viewport sizing. Exercise the actual four-player card on the three requested portrait sizes.
3. Move match details and preferences into Settings. Hold Roll to open it and tap to roll. Keep the released dice row and support moving Show dice. Test human/robot transitions, unavailable rolls and cold resume.
4. Use one accepted-roll sound path and announce confirmed Yahtzee. Include the voice asset in local and published install manifests. Verify actual browser playback, mute and replay.
5. Run focused unit and offline browser suites, review the integrated changes, version and publish the frontend through the existing Pages workflow. Record deployed verification separately from hardware evidence.

Completed in b3e8226. Review findings on stale profile edits, finished-match navigation, the recap setting and robot announcements were fixed and re-reviewed. Local and public acceptance evidence is recorded in docs/STATUS.md.
