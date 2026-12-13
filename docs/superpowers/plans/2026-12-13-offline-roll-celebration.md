# Offline Solo roll and table implementation

Approved design: [interactive review](../specs/2026-12-13-offline-roll-celebration.html).

1. Extend the existing dice profile editor and renderer. Test catalog coverage, accessible choices, face composition, and stable landing direction through holds and redraws.
2. Add persisted tray docking, scorecard space allocation, floating Roll placement and timed Show dice. Test touch, keyboard, rotation, six players and historical tables.
3. Let explicitly expanded dice carry across turns, with scoring available on the visible card. Check human and robot turns, manual exit and automatic display preferences.
4. Use the approved natural-speed winning call at visible settlement. Add reversible restart setup and an atomic version-checked replacement. Check existing saved scores on resume, concurrent modification, and clean new matches.
5. Bump the frontend version, verify the offline asset list and Pages build, run affected release checks and review the integrated increment.

Working checkpoint deadline: 15:05 Bangkok, December 13.
