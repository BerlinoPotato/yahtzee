# Local table feedback

Use the existing Firebase project, persisted scorecards and Online service. Validate the revised interaction in the local preview before publication.

| Task | Acceptance |
|---|---|
| FB-01 Face readability | The official upward face is visually brighter and its pips have stronger contrast than side pips on a settled die. Correct orientation survives reroll and hold. |
| FB-02 Held marker | A green check follows its die in the held area. The face stays visible. Keyboard and screen-reader held states still work. |
| FB-03 In-card scoring | After settlement an eligible active-round cell is visibly actionable. Tap to preview and confirm at that cell. Locked, unavailable and spectator cells stay read-only. Motion-sensitive users get a static cue. |
| FB-04 Round rules | Each player takes 13 alternating scoring turns per column, with up to three throws each. Cross unscorable boxes, reset categories and bonuses each column, and preserve existing records. |
| FB-05 Roll and sound | New Online games offer 0.9, 3 and 5 seconds with 5 selected. Existing games retain their prior timing. The roll, impacts and settlement follow authoritative timing with reduced-motion, mute and reconnect support. |

Exercise the changed behavior with the local trusted service, Firebase emulators and independent playing and watching browser sessions. Record the actual scope in STATUS.md.
