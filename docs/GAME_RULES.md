# Game rules

## Original single-entry rounds (saved games)
One scoring category per round per player; one use per category, zero is a valid confirmed score. Category indexes: 0 Ones, 1 Twos, 2 Threes, 3 Fours, 4 Fives, 5 Sixes; 6 Three of a kind, 7 Four of a kind, 8 Full house, 9 Small straight, 10 Large straight, 11 Yahtzee, 12 Chance. Upper values are multiples of face from 0 to five times face. Kind categories sum all dice when qualified, otherwise 0; nonzero sums must be 5–30 at minimum validation. Chance sums all five dice (5–30; the original manual-entry house rule also allows an explicit zero). Full house 0/25, small straight 0/30, large straight 0/40, Yahtzee 0/50.
Upper bonus = 35 if upper subtotal >=63, otherwise 0. Additional Yahtzee bonus = 100 each, only when Yahtzee category was already scored 50 in a prior round. One extra per round, recorded with that round's selected category and locked atomically. Explain official Joker placement: matching upper category first if unused; otherwise unused lower category (fixed Joker scores for full house/straights), otherwise unused upper category scored zero. Physical manual entry checks that the points are plausible. Optional face entry computes the legal placements from the five reported dice. The server generates all Online faces. Short variants retain same bonuses.
Total = upper + lower + upper bonus + 100*eligible extras. Derive from immutable records. Screenshot fixture upper [5,6,9,16,10,18] =64, bonus35; lower [20,25,25,30,40,50,20]=210; final309. With two valid extras total509.

## Dice-assisted and Online turns

Three and four of a kind score the full dice sum when qualified. A normal full house requires a pair and a triple. Straights use consecutive distinct faces. When the Yahtzee box is filled (including zero), five of a kind must use the matching upper category if open, then any open lower category, then zero in another open upper category. Fixed lower Joker scores apply after a prior zero too. Only a prior 50 earns an extra 100. The bonus locks with the selected category. [Hasbro rules, pages 5–6](https://www.hasbro.com/common/instruct/yahtzee.pdf)

An Online turn allows up to three rolls. The first rolls all five. Selection previews a score; confirmation locks it and advances play. Turn order repeats each round. All players tied for the highest final score win.

A 60-second turn and warning-only expiry are defaults. Unlimited, 30, 90 and 120 seconds are also available. Host intervention pauses until adjudication or extension. Extension-only waits for more time. Automatic expiry rolls once on the server if no roll exists, then selects the highest eligible score including bonus. Lowest category index breaks ties. Warning-only permits play after expiry.


## New games: thirteen scoring turns in each column

Each R1, R2 and subsequent column is a complete 13-box card for every player. Players take one scoring turn at a time in roster order; after Alice scores Fives in R1, Bo starts their turn in R1. Once all players have played once, Alice takes scoring turn 2 of 13 in that same column. A turn permits up to three throws with holds. Choose one unused category and confirm. An unscorable choice is crossed out, earns zero and uses that box. A cross is permanent and visually distinct from an unused blank.

After all players confirm turn 13, Online automatically opens the next column. In Physical mode the host opens it. Every player gets all 13 categories again. Only scores and previous Yahtzees in that column count toward its +35 upper bonus, Joker placement and +100 additional Yahtzee bonuses. The final total adds the completed and in-progress column totals. A six-column game gives each player 78 scoring turns; ten columns give 130 and thirteen columns give 169.

Games created under the previous format keep their existing scorecards and progression. A new game's stored ruleset is immutable. Physical mode uses real dice and self-reported results. Its app enforces player order, one confirmed entry per turn, category locks and bonus eligibility. Online mode additionally enforces the official throw outcomes and maximum of three rolls.
