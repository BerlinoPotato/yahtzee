# Round celebration implementation plan

December 5 at 23:30 Bangkok. Next progress checkpoint by 00:00.

- Add a centered accessible round podium to Online, Solo and Physical views. Use the stored score entries and bonuses for the completed round. Show tied winners and all places. Keep dismissal local and allow reopening.
- Opt new Online games into a persisted intermission. Enforce continuation by host or solo human on the game server. Disable scheduled turns during intermission and start the next timer only on continuation. Keep existing games compatible.
- Reuse Physical round advancement and add the celebration at the completed-round boundary.
- Verify tied ranks and escaping, server transitions and permissions, two browser sizes and modal actions using isolated Playwright. Publish the Pages and server sources, then check Pages and the Render health capability separately.
