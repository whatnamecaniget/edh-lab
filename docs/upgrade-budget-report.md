# T-154: what a bigger budget buys, and does it win more?

Real data (data branch, 2026-12-08: cards, EDHREC normal and "Expensive" views, Spellbook combos, Tagger roles),
branch t/T-154. Forge 2.0.16 in GitHub Actions (forge-nightly with optimiser requests).

## What changed in the builder and the upgrader

- **What expensive decks play** (EDHREC "Expensive" view, `edhrec-expensive.json.gz`, now loaded by the builder
  and the upgrader after the page is ready). A card the most expensive decks of the commander play more often
  than the average deck gets its inclusion lifted toward theirs: lift = weight x n / (n + 100) x (expensive % -
  normal %), never lowered. n is the view's deck count (623 to 5,356 decks for the 500 commanders; a small view
  counts less). The weight is how far the budget eases the builder's limits: 0 up to 100 EUR (small budgets
  build exactly as before), about 0.23 at 200, 0.54 at 500, 0.77 at 1000, 1 from 2000. (T-157, owner 2026-12-09:
  now held at 0.54 from 500 EUR up; see "T-157" below.) Cards only the expensive
  decks play become candidates. Every page and entry of the file is checked; broken ones are skipped.
- **No price penalty on swaps.** The T-149 rule "a swap must gain 0.1 plus 0.1 per 100 EUR" is gone, and so is
  its UI sentence ("cards above about €300 are left out on purpose"). Price only decides what fits the budget.
  The first stage (the foundation) still applies the 0.1 per 100 EUR rule to the lands it buys (a bought land
  must beat a basic by 0.1 plus 0.1 per 100 EUR it costs), so it buys lands for value; dearer lands are not left
  out, they compete in the upgrade stage on their gain alone.
- **Premium cards are extras on top of a working deck** (owner's logic, 2026-12-09), for buys of 20 EUR or more:
  1. a role gap (ramp, draw, removal... below its minimum) is filled first, by the cheapest card that fills it;
     a premium card comes in earlier only if it fills a gap no cheaper buy fills, or completes a combo;
  2. a premium card must be clearly better (0.1) than the best cheaper buy that does the same job and is not in
     the deck yet (lands: makes the same colours, untapped; spells: has the same roles, lasting mana if it is);
  3. one expensive card against several cheap ones: answers are compared by the gain beyond "clearly better" of
     each swap, so marginal swaps cannot add up to beat a real one;
  4. unspent money is fine: the page says how much stays unspent and why ("Nothing else is clearly better than
     a card in the deck, at any price, so €3253.93 stays unspent.").
- **Lands.** In power mode a better land may now replace a weak nonbasic land (before, only basics could
  leave), but only a land the expensive view lifts (the evidence it is better). Off-list lands are offered as
  fixing only when tapping them alone makes the colours they name (no {1} filters, energy or conditional "any
  color" lands, which made The Ur-Dragon's 50 EUR deck 1.5 turns slower in the goldfish before this fix).
- **Theme.** Theme cards (synergy 0.05 or more on the commander's page) leave for off-theme cards only while the
  deck keeps 80 % of the theme cards it had. A Game Changer counts as a power card only when the commander's own
  page plays it; what only expensive decks play counts through its lifted inclusion.
- Kept: lasting mana sources leave only for other lasting sources; tapped-land and colour-source rules; role
  caps as T-149 eased them.

Where the owner's logic was followed and where the data would not support it:

- Followed: foundation first (the builder's stage 1 is unchanged; premium cards wait for role gaps); premium
  judged against the cheaper card doing the same job; total improvement compared by clear gain; unspent money
  explained.
- Partly: "the same job" is read from Tagger roles and land colours. Cards with no role (engines such as Esper
  Sentinel, Phyrexian Altar, The One Ring) have no stand-in, so they are judged alone. "Win condition" is
  informational (Tagger's tag lists only alternate-win cards), so a missing win condition is not a gap.
- Not supported: the foundation does not know which theme the owner wants when a commander has several (Atraxa:
  infect, counters, superfriends); theme is protected only as "positive synergy on the page".

## The 0 EUR decks (stand-in collections, never the owner's)

Each commander's 0 EUR deck is built from a made-up collection: a seeded random half of the cards on that
commander's EDHREC page that cost under 3 EUR (seed 1540 + the commander's place in the list), one copy each,
plus free basic lands. So the 0 EUR deck is a cheap, on-theme deck with gaps where the collection lacks cards.
Every budget below starts from the same collection; "spent" is on top of it.

| Commander                 | Stand-in collection | Value     | EDHREC page | of which under 3 EUR |
| ------------------------- | ------------------- | --------- | ----------- | -------------------- |
| Edgar Markov              | 91 cards            | about €64 | 250 cards   | 164                  |
| Atraxa, Praetors' Voice   | 72 cards            | about €59 | 250 cards   | 143                  |
| Zethi, Arcane Blademaster | 93 cards            | about €64 | 240 cards   | 167                  |
| The Ur-Dragon             | 59 cards            | about €53 | 244 cards   | 125                  |
| Krenko, Mob Boss          | 69 cards            | about €54 | 223 cards   | 150                  |

## Forge: do the bigger-budget decks win more and faster?

Method. Each deck (the 0 EUR deck and the 200, 500, 1000 and 2000 EUR decks, built as listed below) played
360 four-player games in Forge 2.0.16 (AI against AI) against the 30 archetype decks on the data branch: 45
opponent triples, each in 4 seat rotations, 2 games a pod. Every deck met exactly the same opponents in the same
seats with the same seeds (the optimiser's plan, T-094; three workflow runs on the same night date, and all 180
opponent groups were checked to match). 5,400 games in all. A win is a game the deck won; a game stopped by
Forge's 240-second clock counts as not won. "Round" is Forge's turn counter (every player's turn) divided by 4.
"Paired gain" is the mean, over the 180 groups, of the deck's win share minus the other deck's in the same group,
with a 95% interval: it uses the shared opponents and seeds, so it is tighter than comparing the two win rates.

Runs: 48220729041 (Edgar and Krenko at 0, 200, 2000), 48232921827 (Edgar and Krenko at 500, 1000),
48245462361 (Atraxa at 0 to 2000). Each published its optimise file on `data` (forge/optimise-2026-12-09-*.json.gz).

| Commander               | Budget | Spent | Games | Wins | Win rate [95% CI]  | Paired gain vs 0 EUR [95% CI] | Mean winning round [95% CI] | Mean place | Clock stops |
| ----------------------- | ------ | ----- | ----- | ---- | ------------------ | ----------------------------- | --------------------------- | ---------- | ----------- |
| Edgar Markov            | 0      | €0    | 360   | 90   | 25.0% [20.8, 29.7] | –                             | 10.65 [10.22, 11.08]        | 2.59       | 21          |
| Edgar Markov            | 200    | €197  | 360   | 102  | 28.3% [23.9, 33.2] | +3.3 [-3.0, 9.7]              | 9.65 [9.26, 10.04]          | 2.55       | 13          |
| Edgar Markov            | 500    | €470  | 360   | 152  | 42.2% [37.2, 47.4] | +17.2 [10.6, 23.8]            | 9.11 [8.73, 9.49]           | 2.32       | 13          |
| Edgar Markov            | 1000   | €593  | 360   | 117  | 32.5% [27.9, 37.5] | +7.5 [1.2, 13.8]              | 9.26 [8.84, 9.68]           | 2.54       | 15          |
| Edgar Markov            | 2000   | €1735 | 360   | 131  | 36.4% [31.6, 41.5] | +11.4 [4.8, 18.0]             | 9.39 [9.01, 9.78]           | 2.39       | 15          |
| Krenko, Mob Boss        | 0      | €0    | 360   | 21   | 5.8% [3.8, 8.8]    | –                             | 9.69 [8.81, 10.58]          | 2.95       | 34          |
| Krenko, Mob Boss        | 200    | €197  | 360   | 46   | 12.8% [9.7, 16.6]  | +6.9 [2.5, 11.4]              | 8.84 [8.24, 9.44]           | 2.97       | 30          |
| Krenko, Mob Boss        | 500    | €497  | 360   | 47   | 13.1% [10.0, 16.9] | +7.2 [3.1, 11.3]              | 8.60 [8.11, 9.08]           | 2.94       | 30          |
| Krenko, Mob Boss        | 1000   | €818  | 360   | 57   | 15.8% [12.4, 20.0] | +10.0 [5.3, 14.7]             | 8.62 [8.20, 9.05]           | 2.89       | 33          |
| Krenko, Mob Boss        | 2000   | €1260 | 360   | 65   | 18.1% [14.4, 22.4] | +12.2 [7.4, 17.0]             | 8.20 [7.84, 8.57]           | 2.89       | 25          |
| Atraxa, Praetors' Voice | 0      | €0    | 360   | 80   | 22.2% [18.2, 26.8] | –                             | 11.04 [10.42, 11.65]        | 2.30       | 10          |
| Atraxa, Praetors' Voice | 200    | €200  | 360   | 118  | 32.8% [28.1, 37.8] | +10.6 [4.2, 16.9]             | 10.36 [9.95, 10.76]         | 2.19       | 23          |
| Atraxa, Praetors' Voice | 500    | €482  | 360   | 144  | 40.0% [35.1, 45.1] | +17.8 [11.7, 23.8]            | 10.81 [10.36, 11.26]        | 2.05       | 8           |
| Atraxa, Praetors' Voice | 1000   | €877  | 360   | 95   | 26.4% [22.1, 31.2] | +4.2 [-1.7, 10.0]             | 10.39 [9.88, 10.91]         | 2.37       | 18          |
| Atraxa, Praetors' Voice | 2000   | €1725 | 360   | 113  | 31.4% [26.8, 36.4] | +9.2 [2.8, 15.5]              | 10.47 [9.98, 10.96]         | 2.31       | 15          |

Paired gains between budgets (win share points, 95% CI):

| Commander               | Comparison       | Paired gain         |
| ----------------------- | ---------------- | ------------------- |
| Edgar Markov            | 200 vs 0 EUR     | +3.3 [-3.0, 9.7]    |
| Edgar Markov            | 500 vs 200 EUR   | +13.9 [7.2, 20.6]   |
| Edgar Markov            | 1000 vs 500 EUR  | -9.7 [-16.5, -2.9]  |
| Edgar Markov            | 2000 vs 1000 EUR | +3.9 [-3.0, 10.8]   |
| Edgar Markov            | 2000 vs 500 EUR  | -5.8 [-12.9, 1.3]   |
| Edgar Markov            | 2000 vs 200 EUR  | +8.1 [2.0, 14.1]    |
| Krenko, Mob Boss        | 200 vs 0 EUR     | +6.9 [2.5, 11.4]    |
| Krenko, Mob Boss        | 500 vs 200 EUR   | +0.3 [-4.6, 5.2]    |
| Krenko, Mob Boss        | 1000 vs 500 EUR  | +2.8 [-2.4, 8.0]    |
| Krenko, Mob Boss        | 2000 vs 1000 EUR | +2.2 [-3.4, 7.8]    |
| Krenko, Mob Boss        | 2000 vs 500 EUR  | +5.0 [0.1, 9.9]     |
| Krenko, Mob Boss        | 2000 vs 200 EUR  | +5.3 [0.7, 9.8]     |
| Atraxa, Praetors' Voice | 200 vs 0 EUR     | +10.6 [4.2, 16.9]   |
| Atraxa, Praetors' Voice | 500 vs 200 EUR   | +7.2 [0.8, 13.6]    |
| Atraxa, Praetors' Voice | 1000 vs 500 EUR  | -13.6 [-19.8, -7.4] |
| Atraxa, Praetors' Voice | 2000 vs 1000 EUR | +5.0 [-0.9, 10.9]   |
| Atraxa, Praetors' Voice | 2000 vs 500 EUR  | -8.6 [-15.4, -1.8]  |
| Atraxa, Praetors' Voice | 2000 vs 200 EUR  | -1.4 [-8.5, 5.7]    |

### What the games say

- **Money helped every commander against the 0 EUR deck**: at each commander's best of the four budgets
  tested (200, 500, 1000, 2000), by +12 to +18 win-share points (Krenko +12.2 at 2000, Edgar +17.2 and Atraxa +17.8
  at 500), with intervals clear of zero. Not every budget beat the 0 EUR deck clearly: Edgar at 200 (+3.3 [-3.0,
9.7]) and Atraxa at 1000 (+4.2 [-1.7, 10.0]) did not. Krenko and Edgar also won sooner (Krenko's winning round 9.7 at 0 EUR, 8.2 at
  2000; Edgar's 10.7 at 0, 9.1 to 9.4 from 500 up). Atraxa's winning round barely moved (10.4 to 11.0).
- **Krenko: more money, more wins, steadily**: 5.8 % at 0, 12.8 % at 200, 13.1 % at 500, 15.8 % at 1000, 18.1 % at
  2000 (2000 beats 500 by +5.0 [0.1, 9.9]). Krenko still loses most games against these opponents: a mono-red
  goblin deck the AI plays in a 4-player pod.
- **Edgar and Atraxa: the 500 EUR deck won most; above it, more money did not win more.** Atraxa: 40.0 % at
  500, 26.4 % at 1000 (paired -13.6 [-19.8, -7.4]), 31.4 % at 2000 (against 500: -8.6 [-15.4, -1.8]); that drop is
  solid. Edgar: 42.2 % at 500, 32.5 % at 1000 (paired -9.7 [-16.5, -2.9]), 36.4 % at 2000 (against 500: -5.8
  [-12.9, 1.3]). Edgar's drop is borderline: the table holds 18 paired comparisons, so one or two 95 % intervals
  can miss zero by chance alone, and Edgar's 500 against 1000 is close to that line. Read it as "500 EUR was at
  least as good as 1000 and 2000 for Edgar", not as a proven loss.
- **What changes from 500 to 1000 EUR.** The expensive view's weight rises from 0.54 to 0.77, and the buys turn
  from proactive cards to the staples expensive decks share: Edgar swaps Legion's Landing, Forerunner of the
  Legion, Vengeful Bloodwitch and Crossway Troublemakers for Phyrexian Altar, Vampiric Tutor, Esper Sentinel and
  Oathsworn Vampire; Atraxa swaps infect creatures (Blightbelly Rat, Ixhel), removal (Assassin's Trophy, Drown in
  Ichor), Teferi planeswalkers and Kodama's Reach for Rhystic Study, Smothering Tithe, Necropotence, Sylvan
  Library, Demonic and Vampiric Tutor, Teferi's Protection, Deadly Rollick, Doubling Season and others. Likely
  reasons, which these games cannot separate: (a) Forge's AI gets little from tutors, tax engines (Rhystic Study,
  Smothering Tithe, Esper Sentinel), Necropotence and protection held for the right moment, cards whose value
  depends on the pilot; (b) in a 4-player game against mid-power decks, a creature or a removal spell on the
  table does more than card advantage that arrives later; (c) the most expensive decks lean toward cEDH play
  patterns that do not transfer to this pod. From 1000 to 2000, Edgar and Atraxa mostly add dual lands and fast
  mana, and win a little more again.
- **The goldfish disagreed with Forge.** The goldfish rates Edgar's and Atraxa's 1000 and 2000 EUR decks as faster
  than the 500 EUR one (Edgar -1.71 and -1.87 turns against -1.56; Atraxa -1.61 and -1.66 against -1.58); Forge
  says they win less. Speed to the plan is not winning, as earlier optimiser runs also found.
- **For the owner to decide** (not changed in T-154): whether to trust Forge here (then hold the expensive view's
  weight near its 500 EUR level, or keep engine and tax Game Changers out unless the page itself plays them), or
  to judge these decks by your own play. Zethi and The Ur-Dragon have upgrade lists but no Forge games.

### Against main: what changed at small budgets, and where the goldfish got slower

"Small budgets build as before" holds for the expensive view (its weight is 0 up to 100 EUR, tested), but not
for the whole builder: the owner's premium logic, the comparison by gain beyond "clearly better" and the land
fix apply at every budget, and they change small-budget decks against main.

- **50 EUR, Edgar: 6 upgrades on main, 3 now.** Main made six small swaps (Path to Exile, Anguished Unmaking,
  Ruthless Lawbringer, Bartolomé del Presidio, Stensia Masquerade, Marauding Blight-Priest; gains 0.10 to 0.28).
  Now one real swap, Welcoming Vampire (€2.96, gain 0.80, for Sorin, Vengeful Bloodlord), comes first and two
  small ones follow; answers are compared by the gain beyond 0.1 per swap, so six marginal swaps no longer add up
  to beat it. The goldfish is unchanged (-1.33 on main, -1.35 now).
- **50 EUR, Zethi: 10 upgrades on main, 4 now.** Eight of main's ten were lands bought for a basic Island:
  Shimmering Grotto, Terminal Moraine, Unknown Shores, Captivating Cave, Unexplored Territory, Aether Hub, Cave of
  Temptation, Surveillance Room. They "make" every colour only through a {1} filter, energy or a condition, so the
  land fix no longer offers them. Now: Curate, Stenn, Dramatic Reversal and one real dual (Cloudcrest Lake). The
  goldfish improved (+0.17 slower than 0 EUR on main, -0.02 now).
- **Edgar at 500 EUR is slower in the goldfish than on main** (-1.77 on main, -1.56 now, against the 0 EUR deck).
  Main bought Mana Vault, Esper Sentinel, Teferi's Protection and Deadly Rollick. Now Mana Vault comes in only from 2000 EUR (the premium rules make it compete with the cheaper ramp that does its job, and the money goes first to lands the expensive decks play
  (Bloodstained Mire, Marsh Flats, Arid Mesa, Savai Triome, Reflecting Pool, Cavern of Souls, Phyrexian Tower)
  replacing weak nonbasic lands (Rakdos Carnarium, Shineshadow Snarl, Reliquary Tower, ...), and to Legion's
  Landing, Crossway Troublemakers, Dark Ritual and Boros Charm). Fetchlands add no speed in the goldfish and Savai
  Triome enters tapped; fast mana is what the goldfish rewards most. Forge rated this 500 EUR deck the best Edgar
  deck (42 %).
- **The Ur-Dragon at 500 and 1000 EUR is slower in the goldfish than on main** (500: -0.10 on main, +0.06 now;
  1000: -0.22 on main, -0.02 now). Main's decks held the filter lands the fix removes, plus Necropotence, Sylvan
  Library and Worldly Tutor (500) or Kodama's Reach, Skyshroud Claim and Orb of Dragonkind (1000). Now the money
  goes to fetchlands and triomes the expensive decks play (Windswept Heath, Wooded Foothills, Bloodstained Mire,
  Flooded Strand, Ketria and Savai Triome, Forbidden Orchard) and to threats (Twinflame Tyrant, Scion of Draco,
  The Great Henge, Selvala). The goldfish counts fetchlands as no faster than basics, tapped triomes as slower, and
  values the ramp and draw that left; it cannot see what the threats and Cyclonic Rift do. No Forge games were
  played for The Ur-Dragon, so which deck wins more is not known.
- **Zethi is slower at 200 than at 50 EUR in the goldfish** (-0.02 at 50, +0.08 at 200, against the 0 EUR deck).
  The 200 EUR money goes to interaction and protection (Flawless Maneuver, Mystical and Enlightened Tutor, Grand Arbiter Augustin IV, Farewell, Isochron Scepter, Nexus of Fate) and lands (Flooded Strand, Fabled Passage, Turbulent Shore, Reliquary Tower) for Islands, which the goldfish does not value, in place of cheap spells
  that help Zethi's plan come online.

### Caveats

- Forge's AI is the judge here, with its known weaknesses (combos, counterspells, holding protection). The
  archetype opponents are EDHREC average decks of 30 popular commanders, mostly bracket 2 to 3.
- 360 games per deck: a single win rate is known to about +-5 points; the paired gains are tighter.
- The three runs published to `data` as optimiser runs do. The last one (Atraxa, 09:52 UTC) replaced
  `forge/results-2026-12-09.json.gz` and `latest.json`, so the app's Forge page shows these 1,800 games
  instead of the night's archetype round robin (run 48239932838) until the next nightly.
- On the pages, the expensive view (2.4 MB) is fetched only once a budget goes above 100 EUR. A build at such a
  budget waits for it, so a seed always gives the same deck; if the file cannot be loaded, the deck is built
  without it and the page says so. The upgrader makes its plan without it until it arrives, then again with it.
- The decks were built from this branch at the time of the runs; the deck keys are in the optimise files. The
  Edgar and Krenko lists did not change with the later land fix (checked by deck key).

## T-157: the expensive weight held at its 500 EUR level

Owner, 2026-12-09: keep the expensive view's weight near its 500 EUR level instead of letting it rise to 1 at
2000 EUR, and check whether fast mana makes decks win more. Branch t/T-157. Same data snapshot as T-154 (data
branch commit f05351601ac4130cf5e613e62e3e129fb1c2dcfc, the weekly build of 2026-12-08 22:29 UTC, card data built
2026-12-08 06:27 UTC; cards.json.gz blob 016d2d0f) and the same stand-in collections, so the decks without the cap
are exactly T-154's. The `data` branch is replaced on every publish, so that commit is not on it any more: the
nightly of 2026-12-09 03:30 UTC changed cards.json.gz (blob c399c51d), and today's data builds different
decks (other deck keys for 9 of the 12 Forge decks). The EDHREC, expensive-view, combo and role files are the same
blobs in both.

### What changed

- The weight is now `expensiveWeightFor(budget)` = budgetEase(min(budget, 500)): 0 up to 100 EUR, about 0.23 at
  200, 0.54 from 500 EUR up (before: 0.77 at 1000, 1 from 2000). The upgrader page rounds the weight to steps of
  0.05, so from 500 EUR up it uses 0.55, the same value as at 500: the cap holds there too. Only this weight is
  held; the other limits still ease up to 2000 EUR (the price penalty on buys, the inclusion floor, the ramp and
  tutor caps). The builder (`packages/core/src/build/build.ts`) and the upgrader page (`Upgrader.svelte`) use the
  same function. No UI text mentioned the weight, so no copy changed.
- Tests (`packages/core/test/upgrade/expensive.test.ts`, "T-157"): the weight equals budgetEase up to 500 EUR and
  stays at its 500 EUR value above; a card only a higher weight would buy is not bought at 1000, 2000 or 5000 EUR;
  a card the 500 EUR weight buys still is; builds up to 500 EUR equal the builder with budgetEase as before. Two
  page tests whose made-up "expensive" card relied on the full weight at 2000 and 5000 EUR now give it a higher
  share of the expensive decks (deckbuild.test.ts, e2e/upgrade.spec.ts; all 88 builder and upgrader e2e tests pass).
- Budgets up to 500 EUR build as before on real data too: the five commanders' 500 EUR decks are identical with
  and without the cap, and the Edgar, Atraxa and Krenko 500 EUR decks have the deck keys T-154 played in Forge.

### Rebuilt with and without the cap

| Commander                 | Budget | Spent, no cap | Spent, cap | Bought, no cap / cap | Game Changers, no cap / cap | Bracket, no cap / cap |
| ------------------------- | ------ | ------------- | ---------- | -------------------- | --------------------------- | --------------------- |
| Edgar Markov              | 500    | €469.88       | €469.88    | 58 / 58              | 3 / 3                       | 3 / 3                 |
| Edgar Markov              | 1000   | €593.04       | €852.83    | 60 / 62              | 4 / 3                       | 4 / 3                 |
| Edgar Markov              | 2000   | €1734.75      | €1553.27   | 67 / 63              | 8 / 5                       | 4 / 4                 |
| Atraxa, Praetors' Voice   | 500    | €482.22       | €482.22    | 64 / 64              | 6 / 6                       | 4 / 4                 |
| Atraxa, Praetors' Voice   | 1000   | €876.96       | €831.85    | 73 / 73              | 12 / 12                     | 4 / 4                 |
| Atraxa, Praetors' Voice   | 2000   | €1725.29      | €1697.58   | 74 / 74              | 12 / 12                     | 4 / 4                 |
| Zethi, Arcane Blademaster | 500    | €470.52       | €470.52    | 48 / 48              | 9 / 9                       | 4 / 4                 |
| Zethi, Arcane Blademaster | 1000   | €982.99       | €889.33    | 49 / 47              | 9 / 9                       | 4 / 4                 |
| Zethi, Arcane Blademaster | 2000   | €1012.29      | €884.60    | 50 / 48              | 9 / 9                       | 4 / 4                 |
| The Ur-Dragon             | 500    | €491.44       | €491.44    | 66 / 66              | 1 / 1                       | 3 / 3                 |
| The Ur-Dragon             | 1000   | €947.99       | €947.58    | 74 / 73              | 5 / 5                       | 4 / 4                 |
| The Ur-Dragon             | 2000   | €1824.43      | €939.68    | 78 / 73              | 7 / 6                       | 4 / 4                 |
| Krenko, Mob Boss          | 500    | €497.17       | €497.17    | 50 / 50              | 1 / 1                       | 3 / 3                 |
| Krenko, Mob Boss          | 1000   | €817.74       | €815.61    | 53 / 54              | 4 / 5                       | 4 / 4                 |
| Krenko, Mob Boss          | 2000   | €1260.43      | €1165.68   | 59 / 55              | 6 / 6                       | 4 / 4                 |

What the cap changes, by card (basic lands with their count when it changed):

| Commander                 | Budget | Only with the cap                                                                                                                                                                         | Only without the cap                                                                                                                                                     |
| ------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Edgar Markov              | 1000   | Forerunner of the Legion, Three Tree City, Scrubland                                                                                                                                      | Secluded Courtyard, Temple of Silence, Vampiric Tutor                                                                                                                    |
| Edgar Markov              | 2000   | Talisman of Conviction, Forerunner of the Legion, Blood Tribute, Secluded Courtyard, Clifftop Retreat, Esper Sentinel                                                                     | Reflecting Pool, Vampiric Tutor, Demonic Tutor, Black Market Connections, Urborg, Tomb of Yawgmoth, Chrome Mox                                                           |
| Atraxa, Praetors' Voice   | 1000   | Sandsteppe Citadel, Vault of Champions                                                                                                                                                    | Spara's Headquarters, Gemstone Caverns                                                                                                                                   |
| Atraxa, Praetors' Voice   | 2000   | Skrelv, Defector Mite, Experimental Augury, Sandsteppe Citadel, Bountiful Promenade, Indatha Triome, Glistening Sphere, Mana Drain                                                        | Oath of Teferi, Teferi, Master of Time, Spara's Headquarters, Noble Hierarch, Raffine's Tower, Gemstone Caverns, Ichormoon Gauntlet                                      |
| Zethi, Arcane Blademaster | 1000   | Bender's Waterskin, Path of Ancestry, Fierce Guardianship, Force of Negation                                                                                                              | Mana Vault, Prismatic Vista, Mox Amber, Mana Drain                                                                                                                       |
| Zethi, Arcane Blademaster | 2000   | Bender's Waterskin, Path of Ancestry, Fabled Passage, Enlightened Tutor, Mana Drain, Force of Will                                                                                        | Prismatic Vista, Mana Vault, Polluted Delta, Aetherflux Reservoir, Mox Amber, Fierce Guardianship                                                                        |
| The Ur-Dragon             | 1000   | Orb of Dragonkind, Hallowed Fountain, Smothering Tithe, Roaming Throne                                                                                                                    | Heroic Intervention, Unclaimed Territory, Necropotence, The Great Henge                                                                                                  |
| The Ur-Dragon             | 2000   | Silumgar, the Drifting Death, Swords to Plowshares, Herald's Horn, Rith, Liberated Primeval, Mystic Monastery, Watery Grave, Hallowed Fountain, Arid Mesa, Misty Rainforest, Necropotence | Marang River Regent // Coil and Catch, Polluted Delta, Verdant Catacombs, Balefire Dragon, Taiga, Teferi's Protection, The Great Henge, Demonic Tutor, Savannah, Plateau |
| Krenko, Mob Boss          | 1000   | Battle Cry Goblin, Mana Vault                                                                                                                                                             | Treasure Nabber, Deflecting Swat                                                                                                                                         |
| Krenko, Mob Boss          | 2000   | Gempalm Incinerator, Battle Cry Goblin, Mountain x22, Chaos Warp, Grim Monolith                                                                                                           | Treasure Nabber, Mountain x18, Gamble, Sokenzan, Crucible of Defiance, Gemstone Caverns, Arid Mesa, Scalding Tarn, Deflecting Swat, Wheel of Fortune                     |

- **At 1000 EUR the cap changes two to four cards per commander.** The swaps the T-154 report blamed for
  1000 EUR winning less than 500 stay: with the cap, Edgar's 1000 EUR deck still buys Phyrexian Altar, Esper
  Sentinel and Oathsworn Vampire for Legion's Landing, Vengeful Bloodwitch and Crossway Troublemakers (it drops
  Vampiric Tutor, so it falls to bracket 3, and puts that money into Scrubland, Three Tree City and Forerunner of
  the Legion: €853 spent instead of €593); Atraxa's still buys Rhystic Study, Smothering Tithe, Necropotence, Sylvan Library, Demonic and
  Vampiric Tutor, Teferi's Protection and Doubling Season for infect creatures and removal. Those cards already
  carry their lift at 500 EUR (the weight there is the same 0.54); the 500 EUR decks lack them because the money
  runs out (Edgar at 500: "The next card worth buying, Esper Sentinel, costs €41.45; €30.12 is left") and because
  the price penalty is still steeper at 500. So the cap alone will not make the 1000 EUR decks play like the 500
  EUR ones. If Forge still says 500 beats 1000 and 2000 with the cap, the next lever is the price penalty or the
  engine and tax cards themselves (the owner's other option in the T-154 report), not the weight.
- **At 2000 EUR the cap changes more and spends less.** Edgar drops Vampiric and Demonic Tutor, Black Market
  Connections, Chrome Mox, Reflecting Pool and Urborg for Forerunner of the Legion, Esper Sentinel, Blood Tribute,
  a Talisman and two lands (€1,553 instead of €1,735). The Ur-Dragon spends €940 instead of €1,824: Taiga, Savannah,
  Plateau, Demonic Tutor, Teferi's Protection and The Great Henge leave; dragons and Swords to Plowshares come in.
  Unspent at 2000 with the cap: Edgar €447, Atraxa €302, Zethi €1,115, The Ur-Dragon €1,060, Krenko €834.

### Fast mana: does the cap take it out?

Page % and Expensive % are the share of the commander's decks on EDHREC (all decks, and the most expensive
tenth) that play the card; "yes" means the deck holds it. Mox Diamond, Mox Opal and Lotus Petal are in no deck at
any budget, with or without the cap; Mana Crypt and Jeweled Lotus are banned and never offered.

| Commander (expensive decks)     | Card             | Page % | Expensive % | 500 | 1000 no cap | 1000 cap | 2000 no cap | 2000 cap |
| ------------------------------- | ---------------- | ------ | ----------- | --- | ----------- | -------- | ----------- | -------- |
| Edgar Markov (5356)             | Ancient Tomb     | 9.7    | 47.2        | –   | –           | –        | –           | –        |
| Edgar Markov (5356)             | Mana Vault       | –      | 22.4        | –   | –           | –        | yes         | yes      |
| Edgar Markov (5356)             | Chrome Mox       | –      | 30          | –   | –           | –        | yes         | –        |
| Atraxa, Praetors' Voice (4705)  | Gemstone Caverns | –      | 14.1        | –   | yes         | –        | yes         | –        |
| Zethi, Arcane Blademaster (691) | Ancient Tomb     | –      | 26.2        | yes | yes         | yes      | yes         | yes      |
| Zethi, Arcane Blademaster (691) | Mana Vault       | –      | 16.5        | –   | yes         | –        | yes         | –        |
| Zethi, Arcane Blademaster (691) | Mox Amber        | –      | 18.5        | –   | yes         | –        | yes         | –        |
| The Ur-Dragon (5236)            | Chrome Mox       | 6.5    | 28.7        | –   | yes         | yes      | yes         | yes      |
| Krenko, Mob Boss (4571)         | Ancient Tomb     | 10.5   | 67.3        | –   | yes         | yes      | yes         | yes      |
| Krenko, Mob Boss (4571)         | Grim Monolith    | –      | 13.4        | –   | –           | –        | –           | yes      |
| Krenko, Mob Boss (4571)         | Mana Vault       | 5.5    | 44.2        | –   | –           | yes      | yes         | yes      |
| Krenko, Mob Boss (4571)         | Chrome Mox       | 6.2    | 50.6        | yes | yes         | yes      | yes         | yes      |
| Krenko, Mob Boss (4571)         | Gemstone Caverns | –      | 32.2        | –   | –           | –        | yes         | –        |

- **The cap removes no fast mana the page itself plays heavily.** Ancient Tomb (47 % of Edgar's expensive decks,
  9.7 % of all) is in none of Edgar's decks at any budget, with or without the cap. The reason is not the weight:
  Edgar's lands already hold four the builder counts as making none of the deck's colours (Voldaren Estate,
  Unclaimed Territory, Secluded Courtyard, Cavern of Souls, whose coloured mana only casts creatures of one type),
  and a deck takes at most four such lands (MAX_COLOURLESS_LANDS), so Ancient Tomb has no room. That limit treats
  type-restricted lands as colourless; in a typal deck they do make its colours. A follow-up card could count them
  as coloured for a commander whose page plays them (not changed here). Krenko keeps Ancient Tomb (67 % of its
  expensive decks) at 1000 and 2000, and Zethi at every budget.
- The cap removes fast mana only the expensive decks play, not the page: Chrome Mox from Edgar at 2000, Mana Vault
  and Mox Amber from Zethi at 1000 and 2000, Gemstone Caverns from Atraxa and Krenko. It adds Mana Vault to Krenko at
  1000 and Grim Monolith at 2000 (money the cap leaves on lands goes there).
- Below 2000 EUR the decks hold almost no fast mana either way (Sol Ring is in every deck), as the T-157 card says.

### Forge A/B: results (Edgar run 48335123683, Atraxa run 48335214515, 2026-12-09)

360 games per deck, same opponents, seats and seeds across the four decks of a commander (180 opponent groups, two
games each). Win rate with a 95 % Wilson interval; the paired gain is the mean over the 180 groups of the later deck's
win share minus the earlier's, with a 95 % interval. The forge-plan artifact had expired, so the numbers come
straight from the shards' results.jsonl, grouped by opponents, seat and deck seat. Winning round is Forge's turn / 4.

| Deck             | Win rate (95 % interval) | Winning round | Mean place |
| ---------------- | ------------------------ | ------------- | ---------- |
| Edgar 500        | 43.1 % (38.0 to 48.2)    | 9.1           | 2.28       |
| Edgar 500fm      | 34.7 % (30.0 to 39.8)    | 8.9           | 2.42       |
| Edgar 2000nocap  | 37.2 % (32.4 to 42.3)    | 9.3           | 2.37       |
| Edgar 2000cap    | 38.9 % (34.0 to 44.0)    | 9.3           | 2.36       |
| Atraxa 500       | 40.6 % (35.6 to 45.7)    | 10.8          | 2.04       |
| Atraxa 500fm     | 31.9 % (27.3 to 36.9)    | 10.7          | 2.18       |
| Atraxa 2000nocap | 30.3 % (25.8 to 35.2)    | 10.4          | 2.31       |
| Atraxa 2000cap   | 36.9 % (32.1 to 42.0)    | 10.5          | 2.09       |

| Paired comparison             | Edgar                    | Atraxa                    |
| ----------------------------- | ------------------------ | ------------------------- |
| 500fm minus 500 (fast mana)   | -8.3 pts (-15.0 to -1.7) | -8.6 pts (-15.0 to -2.3)  |
| 2000cap minus 2000nocap (cap) | +1.7 pts (-5.0 to 8.3)   | +6.7 pts (-0.5 to 13.8)   |
| 2000cap minus 500             | -4.2 pts (-11.4 to 3.0)  | -3.6 pts (-10.9 to 3.7)   |
| 2000nocap minus 500           | -5.8 pts (-12.4 to 0.8)  | -10.3 pts (-17.0 to -3.5) |

What it says:

- **Fast mana hurts, both commanders, and the interval excludes zero.** Eight fast-mana cards in place of the weakest
  ramp lose about 8 points of win rate and win no earlier (round 8.9 against 9.1, 10.7 against 10.8, well inside
  noise). The owner's doubt is answered: fast mana does not raise the win rate here. Two likely reasons (not verified in the logs): the package
  removes the coloured rocks and land ramp the deck needs (Edgar's three Talismans and two Signets; Atraxa's land
  ramp), and Forge's AI plays Mana Vault, Chrome Mox, Mox Diamond and Mox Opal badly (drawbacks, imprint, discard,
  metalcraft). It was not checked card by card in the logs; that is the next step if anyone wants to know which card
  does the damage.
- **The cap helps or does nothing.** Capped 2000 EUR beats uncapped by +1.7 (Edgar) and +6.7 points (Atraxa), neither
  interval excludes zero, but both lean the same way. Uncapped 2000 EUR is clearly worse than 500 for Atraxa (-10.3),
  and the cap recovers more than half of that.
- **500 EUR is still the best deck.** Capped 2000 EUR is 4 points behind it for both commanders (intervals include
  zero). More money does not buy more wins past about 500 EUR with the current card choice; T-152 holds the work on why.
- Krenko was never dispatched, so there is no third commander.

### How the A/B was set up

Forge runs only in GitHub Actions. Three optimiser requests are ready, one per commander, built as T-154's (same
stand-in collections, seed 1, `purpose: "optimise"`, archetype opponents), 360 games per deck:

| Deck id            | What it is                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------- |
| t157-<c>-500       | the 500 EUR deck (baseline; the same deck T-154 played)                                   |
| t157-<c>-500fm     | the 500 EUR deck plus every legal fast mana card it lacks, each for its weakest ramp card |
| t157-<c>-2000nocap | the 2000 EUR deck without the cap (the same deck T-154 played)                            |
| t157-<c>-2000cap   | the 2000 EUR deck with the cap                                                            |

The fast mana package: Mox Diamond, Chrome Mox, Mox Opal, Mox Amber, Mana Vault, Lotus Petal, Ancient Tomb and Grim
Monolith, all legal in Commander (checked against the card data). Each replaces the deck's weakest card whose only
role is ramp (lowest EDHREC inclusion + 0.3 x synergy; Sol Ring stays), then, had ramp run out, its weakest card
with no role. Ancient Tomb counts as ramp here, so those decks have 38 lands.

| Commander    | In                                                | Out                                                                                                                                                    |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Edgar Markov | all eight                                         | Talisman of Conviction, Fellwar Stone, Talisman of Indulgence, Legion's Landing, Rakdos Signet, Patchwork Banner, Talisman of Hierarchy, Orzhov Signet |
| Atraxa       | all eight                                         | Kodama's Reach, Replicating Ring, Three Visits, Fellwar Stone, Birds of Paradise, Nature's Lore, Cultivate, Everflowing Chalice                        |
| Krenko       | seven (Chrome Mox is already in the 500 EUR deck) | Mana Echoes, Patchwork Banner, Heraldic Banner, Patriar's Seal, Treasure Nabber, Arcane Signet, Howlsquad Heavy                                        |

The package adds about €1,660 of cards (Mox Diamond alone €809). Things to keep in mind when reading the games:
Edgar's package removes its three Talismans, both guild Signets, Fellwar Stone and Patchwork Banner (it keeps Sol
Ring and Arcane Signet), so beyond those two rocks its colours come from lands alone; Atraxa's removes its
land ramp and Birds of Paradise; Krenko's removes two goblins (Treasure Nabber, Howlsquad Heavy). Mox Opal needs
three artifacts (these decks have few), Mox Amber a legendary creature or planeswalker on the battlefield, Mox
Diamond a land to discard, Chrome Mox a card to imprint, and Mana Vault does not untap by itself and deals damage:
Forge's AI may misuse them. A package that does not win more is a finding, to report as such.

Files (committed): `docs/t157-forge/make-requests.mjs` (builds the decks and the inputs files),
`docs/t157-forge/{edgar,atraxa,krenko}.inputs.json` (the workflow inputs: games 1440 and the request as a string),
`docs/t157-forge/analyse.mjs` (reads the runs). Deck keys:

| Commander | 500              | 500fm            | 2000nocap        | 2000cap          |
| --------- | ---------------- | ---------------- | ---------------- | ---------------- |
| Edgar     | 92d2a0230bc0c930 | 94726f92cf01ce15 | 8540155813b11314 | 969f49893b7628e8 |
| Atraxa    | a27f910be348712f | 4a7601f71dda0c73 | b8b57905935782fb | 4cf4e23fe2f2d1fa |
| Krenko    | eabf1f663eebe064 | 1ee4193c207845fe | ab59b684b414df61 | 9a62e0a8a70d4753 |

Checked locally with the runner's own planner (`pnpm --filter @edh-lab/forge-runner plan`, archetypes.json from
`data`, night 2026-12-09): each request plans 720 pods, 1,440 games, 180 opponent groups (45 triples x 4 seats),
no round-robin pods. The three requests' groups are identical to each other and to T-154's runs of 2026-12-09
(same night, same 45 triples), so runs planned on 2026-12-09 UTC replay T-154's pods for the 500 and 2000nocap
decks (same keys, same seeds): a check of run-to-run noise for free.

**Dispatch** (from the repo root, after T-156 is on main; it is, 50a0676). The workflow's concurrency group holds
one running and one pending run; a newer dispatch (or the 04:23 UTC nightly) cancels a pending one. So:

```sh
gh workflow run forge-nightly.yml --json < docs/t157-forge/edgar.inputs.json
gh run list --workflow forge-nightly.yml --limit 3     # wait until that run is in_progress
gh workflow run forge-nightly.yml --json < docs/t157-forge/atraxa.inputs.json
# when the Edgar run has completed and the Atraxa run is in_progress:
gh workflow run forge-nightly.yml --json < docs/t157-forge/krenko.inputs.json
```

Each run takes about 1 h 35 min (T-154's four-deck run 48232921827: 1 h 35 min), so about 5 hours for all three;
keep them clear of 04:23 UTC. The runs need not be planned on one UTC date: each commander's four decks are in one
run and always pair. The analysis keys opponent groups by their opponents, seats and seed, and the seeds follow the
plan's UTC date, so decks of different runs pair only when those runs were planned on the same date. Each run
publishes only `forge/optimise-<date>-<experiment>.json.gz`, its `.summary.json` and the optimise totals on `data`
(T-156); the night's results, latest.json and summary.json are left alone.

**Reading the results**: the optimise files hold wins per deck but no winning turns, so read the run artifacts
(forge-plan is kept 3 days, the shards 14):

```sh
for id in <edgar run id> <atraxa run id> <krenko run id>; do gh run download "$id" -D "runs/$id"; done
node docs/t157-forge/analyse.mjs runs/<edgar run id> runs/<atraxa run id> runs/<krenko run id>
```

It prints, per deck, games, wins, win rate with a 95 % interval, clock stops, mean winning round (turn / 4) with
a 95 % interval and mean place, then the paired gain for each pair of one commander's decks (later minus earlier in
budget order, mean over the 180 groups with a 95 % interval). The rows to report: 500fm vs 500 (fast mana),
2000cap vs 2000nocap (the cap), 2000cap vs 500. With T-154's run folders added (same date), t157-_-500 vs
t154-_-500 shows how far two runs of the same deck on the same seeds differ.

## T-152: big budgets follow-ups (goldfish speed, theme, ramp tags, fast mana, unspent money)

Branch t/T-152, rebased on main a6d6089f (T-170's bracket names are in the tables). Data: the `data` branch at
2836d138 (2026-12-14 22:50 UTC); "main" is main rebuilt on the same snapshot, so its numbers differ from the
sections above. The T-154 stand-in collections, plus Meren of Clan Nel Toth (seed 1545). Goldfish: 2,000 games per
deck, default play policy, the same games for every deck, so differences are paired; "plan online" is the turn
the commander is cast (or a combo assembled). Script `docs/t152/goldfish-budgets.mjs`; the same checks run as
`packages/core/test/gate/t152-real.test.ts` with EDH_DATA_DIR. After the first review: theme core and margin,
the foundation held at 500 EUR, the capped ramp floor, the fast mana split and the fuller stop sentence.

### What changed

1. **The ramp minimum takes mana sources only.** Legion's Landing, Carmen and Sun Titan keep Tagger's ramp tag
   (and count toward the cap) but no longer fill the minimum, where they took Talismans' slots.
2. **The foundation holds at its 500 EUR level.** Its price penalty and inclusion floor ease up to 500 EUR and
   stay there (as T-157 holds the expensive weight); above 500 EUR the money goes to swaps judged on their gain.
   Before, each budget re-picked the foundation, and a dearer one could drop mana sources a cheaper one played.
3. **A small ramp floor between 100 and 500 EUR.** A build above 100 EUR keeps the 100 EUR build's mana sources
   less one (RAMP_FLOOR_SLACK), never more than the base minimum + 2 (RAMP_FLOOR_EXTRA, so at most 12). On these
   six decks it binds only Meren (10 sources at 500 EUR on main, 12 now).
4. **A mana source leaves only for one as quick (power mode, a Forge-calibrated setting).** The goldfish profile
   says how soon a card makes mana: 2 the turn it lands (a Talisman), 1 a turn later (a dork, Fire Diamond), 0 not
   as the goldfish plays it (Chrome Mox, Mana Echoes). Krenko had traded Fire Diamond for Chrome Mox (-0.10 turns
   alone). Caveat: the evidence that this matters beyond the goldfish is T-157's Forge A/B, where eight fast mana
   cards together replaced the 500 EUR decks' weakest ramp, all coloured rocks included, and lost about 8 points;
   it does not show any single card is worse than a Talisman. The rule keeps the measured speed; it is a setting.
5. **Repeating Treasure makers and monoliths (decided).** Smothering Tithe, Tireless Provisioner and Black Market
   Connections are lasting ramp: the goldfish plays them as one mana a turn (only these three cards change in the
   whole pool). Galazeth Prismari (one Treasure on entering) and Bootleggers' Stash (a land's mana turned into a
   Treasure) are not ramp. Rocks that do not untap (Mana Vault, Grim and Basalt Monolith) keep the ramp role (a
   real turn of acceleration) but are no lasting source (paying to untap them makes no mana).
6. **Fast mana is not bought for being fast.** Two groups (build/power.ts), neither a power card, Game Changer or
   not. Real fast mana (Mana Vault, Grim Monolith, Ancient Tomb, Chrome Mox, Mox Diamond, Mox Opal, Mox Amber):
   ordinary cards on the page and the expensive view (Krenko's expensive decks: Ancient Tomb 67 %, bought from
   1000 EUR). cEDH-only (Lotus Petal, Lion's Eye Diamond, the Spirit Guides, Gemstone Caverns): no lift from the
   expensive view either. "Fast mana" now labels only Sol Ring; Arcane Signet reads "Mana rock".
7. **The theme's core needs a clear win.** The core is the 40 nonland cards with the most synergy on the
   commander's page (THEME_TOP, synergy 0.05 or more): relative to the page, so it holds Atraxa's infect cards
   (synergy 0.08 to 0.14, ranks 15 to 41) and leaves a typal deck's 0.06 fillers free. A card outside the core
   replaces a core card only when its gain clears minGain by THEME_MARGIN (0.15) too, at any price (no step at
   20 EUR). Other theme cards still leave down to 80 % (THEME_KEEP), as before.
8. **The stop says what is kept out on purpose**, after "stays unspent" and after "the next card worth buying".
9. **Smaller items.** The builder page's swap suggestions read roles as the builder does (a ritual no longer
   stands in for ramp at its minimum); card-pool caches notice a pool changed in place; basic lands are cached
   per pool; cheap-first top-ups stop at the money left (same plans, less work).

### A bigger budget is not slower

60 budget pairs (50 to 2000 EUR, six commanders): main has 9 whose 95 % interval lies above zero, T-152 has 3.
Rows: every pair either flags.

| Commander              | Comparison       | Main                 | T-152                |
| ---------------------- | ---------------- | -------------------- | -------------------- |
| Krenko, Mob Boss       | 200 vs 50 EUR    | +0.08 [+0.02, +0.15] | -0.02 [-0.08, +0.04] |
| Krenko, Mob Boss       | 500 vs 50 EUR    | +0.14 [+0.08, +0.21] | +0.01 [-0.05, +0.08] |
| Krenko, Mob Boss       | 500 vs 200 EUR   | +0.06 [+0.00, +0.12] | +0.04 [-0.02, +0.09] |
| Meren of Clan Nel Toth | 200 vs 50 EUR    | +0.18 [+0.10, +0.26] | +0.10 [+0.01, +0.19] |
| Meren of Clan Nel Toth | 500 vs 50 EUR    | +0.24 [+0.16, +0.32] | +0.09 [+0.00, +0.17] |
| Meren of Clan Nel Toth | 1000 vs 50 EUR   | +0.30 [+0.21, +0.39] | +0.08 [-0.01, +0.16] |
| Meren of Clan Nel Toth | 1000 vs 200 EUR  | +0.12 [+0.03, +0.22] | -0.02 [-0.11, +0.07] |
| Meren of Clan Nel Toth | 2000 vs 50 EUR   | +0.28 [+0.19, +0.37] | +0.08 [-0.01, +0.16] |
| Meren of Clan Nel Toth | 2000 vs 200 EUR  | +0.10 [+0.00, +0.19] | -0.02 [-0.11, +0.07] |
| Edgar Markov           | 2000 vs 1000 EUR | -0.22 [-0.31, -0.13] | +0.14 [+0.05, +0.23] |

- Meren 200 and 500 vs 50 (+0.10, +0.09): the capped floor (point 3) keeps 12 sources, not the 15 of its 50 EUR
  deck; a higher cap would cut Meren's removal and draw, which the review ruled out. Within the gate test's
  threshold (3 standard errors, for 30 comparisons).
- Edgar 2000 vs 1000 (+0.14): with the money, the upgrades take Necropotence, Phyrexian Altar, Deadly Rollick and
  Teferi's Protection for creatures, and Smothering Tithe instead of Black Market Connections; no single swap
  costs more than 0.06 turns. Real staples the goldfish does not value; still 0.19 turns faster than at 50 EUR.
- The card's own examples (key turn, larger minus smaller), main / T-152: Edgar 2000 vs 50: -0.55 [-0.67, -0.44] / -0.19 [-0.31, -0.08]; Zethi 2000 vs 50: -0.07 [-0.11, -0.02] / +0.01 [-0.04, +0.05]; Meren 2000 vs 200: +0.10 [+0.00, +0.19] / -0.02 [-0.11, +0.07].

### Builds up to 500 EUR, main against T-152

Every card that differs (basic lands left out), with why:

| Commander                 | Budget | Out (main only)                                                                                                           | In (T-152 only)                                                                                                      |
| ------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Edgar Markov              | 50     | Legion's Landing // Adanto, the First Fort, Carmen, Cruel Skymarcher                                                      | Black Market, Commander's Sphere                                                                                     |
| Edgar Markov              | 200    | Legion's Landing // Adanto, the First Fort, Carmen, Cruel Skymarcher, Baron Bertram Graywater                             | Black Market, Commander's Sphere, Vampire Nighthawk                                                                  |
| Edgar Markov              | 500    | Blood Tribute, Village Rites, Necropotence                                                                                | Commander's Sphere, Vengeful Bloodwitch, Black Market Connections                                                    |
| Atraxa, Praetors' Voice   | 50     | –                                                                                                                         | –                                                                                                                    |
| Atraxa, Praetors' Voice   | 200    | Hardened Scales                                                                                                           | Plague Myr                                                                                                           |
| Atraxa, Praetors' Voice   | 500    | Arcane Sanctum, Cyclonic Rift, Deadly Rollick                                                                             | Fellwar Stone, Smothering Tithe, Spara's Headquarters                                                                |
| Zethi, Arcane Blademaster | 50     | –                                                                                                                         | –                                                                                                                    |
| Zethi, Arcane Blademaster | 200    | Marble Diamond, Flawless Maneuver, Cyclonic Rift                                                                          | Single Combat, Kykar, Zephyr Awakener, Smothering Tithe                                                              |
| Zethi, Arcane Blademaster | 500    | Marble Diamond, Ancient Tomb                                                                                              | Thunderclap Drake, Prismatic Vista                                                                                   |
| The Ur-Dragon             | 50     | –                                                                                                                         | –                                                                                                                    |
| The Ur-Dragon             | 200    | –                                                                                                                         | –                                                                                                                    |
| The Ur-Dragon             | 500    | Orb of Dragonkind, Crucible of the Spirit Dragon, Twinflame Tyrant, Flawless Maneuver                                     | Commander's Sphere, Counterspell, Lightning Greaves, Arid Mesa                                                       |
| Krenko, Mob Boss          | 50     | Rundvelt Hordemaster, Hammer of Purphoros                                                                                 | Patchwork Banner, Mass Hysteria                                                                                      |
| Krenko, Mob Boss          | 200    | Treasure Nabber, Goblin Grenade, Sword of the Paruns, Mana Echoes                                                         | Fire Diamond, Cursed Mirror, Goblin Sharpshooter, Goblin Lackey                                                      |
| Krenko, Mob Boss          | 500    | Treasure Nabber, Faithless Looting, Rising of the Day, Fable of the Mirror-Breaker // Reflection of Kiki-Jiki, Chrome Mox | Fire Diamond, Commander's Sphere, Cursed Mirror, Hexing Squelcher, Bloodstained Mire, Wooded Foothills, Jeska's Will |
| Meren of Clan Nel Toth    | 50     | Rise of the Witch-king, Greater Good                                                                                      | Caustic Caterpillar, Nature's Lore                                                                                   |
| Meren of Clan Nel Toth    | 200    | Deadly Dispute, Viridian Emissary, Braids, Arisen Nightmare                                                               | Caustic Caterpillar, Talisman of Resilience, Crop Rotation                                                           |
| Meren of Clan Nel Toth    | 500    | Morbid Opportunist, Rise of the Dark Realms, Worldly Tutor                                                                | Golgari Signet, Birthing Pod, Elves of Deep Shadow                                                                   |

- Edgar 50 and 200: point 1 (Legion's Landing and Carmen no longer fill the ramp minimum; Commander's Sphere and
  Black Market do). Edgar 500: Black Market Connections is ramp now (point 5); Commander's Sphere as at 50.
- Atraxa 500: point 1 brings Fellwar Stone (a mana source for a ramp-tagged card that makes no mana); Smothering Tithe (point 5) takes the money main spent on Cyclonic Rift
  and Deadly Rollick (removal 11 → 9, its minimum is 8); 0.20 turns faster.
- Zethi: Smothering Tithe, now ramp (point 5), takes Marble Diamond's slot; Ancient Tomb is no power card
  (point 6), so 500 EUR buys Prismatic Vista and Thunderclap Drake; at 200 the upgrade path changes with it
  (Cyclonic Rift and Flawless Maneuver out, Single Combat and Kykar in). Same speed as main.
- The Ur-Dragon 500, Krenko: the pace rule (Krenko no longer trades Fire Diamond for Chrome Mox or Commander's
  Sphere for Mana Echoes) and the upgrades that follow from it; Krenko 500 is 0.15 turns faster than main.
- Meren: point 3 at 500 EUR (Golgari Signet, Elves of Deep Shadow and Birthing Pod for Morbid Opportunist, Rise
  of the Dark Realms and Worldly Tutor; draw 13 → 12, its minimum is 10); at 50 and 200 the upgrade paths.

### All budgets

| Commander                 | Budget | Spent, main / T-152 | Bracket | Plan online vs 0 EUR, main / T-152 [95 % CI] | Ramp    | Removal | Draw    | Tutors |
| ------------------------- | ------ | ------------------- | ------- | -------------------------------------------- | ------- | ------- | ------- | ------ |
| Edgar Markov              | 0      | €0 / €0             | 2 / 2   | +0.00 / +0.00 [+0.00, +0.00]                 | 8 / 8   | 16 / 16 | 13 / 13 | 2 / 2  |
| Edgar Markov              | 50     | €50 / €50           | 2 / 2   | -0.82 / -0.98 [-1.09, -0.87]                 | 10 / 10 | 10 / 10 | 12 / 13 | 1 / 1  |
| Edgar Markov              | 200    | €199 / €200         | 4 / 4   | -0.87 / -0.92 [-1.03, -0.80]                 | 10 / 10 | 8 / 8   | 10 / 10 | 1 / 1  |
| Edgar Markov              | 500    | €488 / €473         | 4 / 4   | -0.97 / -1.23 [-1.35, -1.11]                 | 8 / 10  | 8 / 8   | 10 / 10 | 1 / 1  |
| Edgar Markov              | 1000   | €648 / €976         | 4 / 4   | -1.15 / -1.31 [-1.43, -1.19]                 | 9 / 10  | 8 / 8   | 10 / 10 | 1 / 1  |
| Edgar Markov              | 2000   | €1830 / €1423       | 4 / 4   | -1.37 / -1.17 [-1.29, -1.05]                 | 10 / 10 | 8 / 8   | 10 / 10 | 1 / 1  |
| Edgar Markov              | 5000   | €1830 / €1423       | 4 / 4   | -1.37 / -1.17 [-1.29, -1.05]                 | 10 / 10 | 8 / 8   | 10 / 10 | 1 / 1  |
| Atraxa, Praetors' Voice   | 0      | €0 / €0             | 2 / 2   | +0.00 / +0.00 [+0.00, +0.00]                 | 9 / 9   | 11 / 11 | 12 / 12 | 1 / 1  |
| Atraxa, Praetors' Voice   | 50     | €50 / €50           | 3 / 3   | -0.68 / -0.69 [-0.81, -0.56]                 | 13 / 13 | 12 / 12 | 13 / 13 | 1 / 1  |
| Atraxa, Praetors' Voice   | 200    | €199 / €199         | 4 / 4   | -0.99 / -1.04 [-1.16, -0.92]                 | 12 / 13 | 11 / 11 | 15 / 15 | 1 / 1  |
| Atraxa, Praetors' Voice   | 500    | €492 / €494         | 4 / 4   | -1.27 / -1.47 [-1.59, -1.34]                 | 12 / 14 | 11 / 9  | 16 / 16 | 2 / 2  |
| Atraxa, Praetors' Voice   | 1000   | €842 / €879         | 5 / 5   | -1.32 / -1.47 [-1.58, -1.35]                 | 13 / 14 | 8 / 9   | 16 / 16 | 5 / 3  |
| Atraxa, Praetors' Voice   | 2000   | €1688 / €1813       | 5 / 5   | -1.38 / -1.52 [-1.64, -1.40]                 | 13 / 14 | 8 / 9   | 16 / 16 | 5 / 3  |
| Atraxa, Praetors' Voice   | 5000   | €3733 / €3204       | 5 / 5   | -1.67 / -1.73 [-1.85, -1.61]                 | 14 / 13 | 8 / 10  | 16 / 13 | 1 / 2  |
| Zethi, Arcane Blademaster | 0      | €0 / €0             | 2 / 2   | +0.00 / +0.00 [+0.00, +0.00]                 | 11 / 11 | 11 / 11 | 15 / 15 | 1 / 1  |
| Zethi, Arcane Blademaster | 50     | €50 / €50           | 4 / 4   | -0.12 / -0.12 [-0.18, -0.07]                 | 10 / 10 | 12 / 12 | 15 / 15 | 1 / 1  |
| Zethi, Arcane Blademaster | 200    | €191 / €198         | 4 / 4   | -0.10 / -0.08 [-0.14, -0.02]                 | 10 / 10 | 14 / 14 | 16 / 16 | 1 / 1  |
| Zethi, Arcane Blademaster | 500    | €435 / €360         | 5 / 5   | -0.08 / -0.08 [-0.14, -0.02]                 | 10 / 10 | 14 / 14 | 16 / 16 | 2 / 2  |
| Zethi, Arcane Blademaster | 1000   | €952 / €833         | 5 / 5   | -0.13 / -0.12 [-0.17, -0.06]                 | 10 / 10 | 12 / 13 | 16 / 16 | 2 / 2  |
| Zethi, Arcane Blademaster | 2000   | €1005 / €833        | 5 / 5   | -0.19 / -0.12 [-0.17, -0.06]                 | 11 / 10 | 12 / 13 | 16 / 16 | 2 / 2  |
| Zethi, Arcane Blademaster | 5000   | €1005 / €833        | 5 / 5   | -0.19 / -0.12 [-0.17, -0.06]                 | 11 / 10 | 12 / 13 | 16 / 16 | 2 / 2  |
| The Ur-Dragon             | 0      | €0 / €0             | 2 / 2   | +0.00 / +0.00 [+0.00, +0.00]                 | 19 / 19 | 12 / 12 | 14 / 14 | 0 / 0  |
| The Ur-Dragon             | 50     | €50 / €50           | 2 / 2   | +0.83 / +0.83 [+0.72, +0.94]                 | 16 / 16 | 12 / 12 | 13 / 13 | 1 / 1  |
| The Ur-Dragon             | 200    | €199 / €199         | 3 / 3   | +0.81 / +0.78 [+0.67, +0.89]                 | 17 / 17 | 11 / 11 | 10 / 10 | 1 / 1  |
| The Ur-Dragon             | 500    | €491 / €495         | 4 / 4   | +0.66 / +0.54 [+0.43, +0.65]                 | 18 / 18 | 8 / 8   | 10 / 10 | 2 / 2  |
| The Ur-Dragon             | 1000   | €906 / €789         | 4 / 4   | +0.60 / +0.40 [+0.29, +0.50]                 | 19 / 19 | 8 / 8   | 10 / 10 | 2 / 2  |
| The Ur-Dragon             | 2000   | €970 / €778         | 5 / 4   | +0.47 / +0.26 [+0.15, +0.37]                 | 17 / 20 | 8 / 8   | 10 / 10 | 3 / 2  |
| The Ur-Dragon             | 5000   | €970 / €778         | 5 / 4   | +0.47 / +0.26 [+0.15, +0.37]                 | 17 / 20 | 8 / 8   | 10 / 10 | 3 / 2  |
| Krenko, Mob Boss          | 0      | €0 / €0             | 2 / 2   | +0.00 / +0.00 [+0.00, +0.00]                 | 7 / 7   | 14 / 14 | 12 / 12 | 2 / 2  |
| Krenko, Mob Boss          | 50     | €49 / €50           | 4 / 4   | +0.00 / -0.01 [-0.07, +0.06]                 | 10 / 11 | 14 / 14 | 11 / 10 | 2 / 2  |
| Krenko, Mob Boss          | 200    | €194 / €199         | 4 / 4   | +0.09 / -0.03 [-0.10, +0.04]                 | 10 / 10 | 13 / 13 | 10 / 10 | 2 / 2  |
| Krenko, Mob Boss          | 500    | €483 / €474         | 4 / 4   | +0.15 / +0.00 [-0.06, +0.07]                 | 10 / 11 | 12 / 12 | 10 / 10 | 2 / 2  |
| Krenko, Mob Boss          | 1000   | €839 / €580         | 4 / 4   | -0.04 / -0.15 [-0.21, -0.08]                 | 10 / 11 | 11 / 12 | 10 / 10 | 2 / 2  |
| Krenko, Mob Boss          | 2000   | €1182 / €580        | 5 / 4   | -0.04 / -0.15 [-0.21, -0.08]                 | 10 / 11 | 12 / 12 | 10 / 10 | 2 / 2  |
| Krenko, Mob Boss          | 5000   | €1182 / €580        | 5 / 4   | -0.04 / -0.15 [-0.21, -0.08]                 | 10 / 11 | 12 / 12 | 10 / 10 | 2 / 2  |
| Meren of Clan Nel Toth    | 0      | €0 / €0             | 2 / 2   | +0.00 / +0.00 [+0.00, +0.00]                 | 14 / 14 | 21 / 21 | 8 / 8   | 1 / 1  |
| Meren of Clan Nel Toth    | 50     | €49 / €49           | 2 / 2   | -0.02 / -0.02 [-0.10, +0.06]                 | 16 / 16 | 14 / 14 | 15 / 14 | 2 / 2  |
| Meren of Clan Nel Toth    | 200    | €199 / €198         | 4 / 4   | +0.16 / +0.07 [-0.02, +0.17]                 | 14 / 14 | 14 / 14 | 12 / 10 | 3 / 4  |
| Meren of Clan Nel Toth    | 500    | €489 / €480         | 4 / 4   | +0.22 / +0.06 [-0.03, +0.15]                 | 10 / 12 | 14 / 14 | 13 / 12 | 6 / 6  |
| Meren of Clan Nel Toth    | 1000   | €708 / €897         | 5 / 4   | +0.29 / +0.06 [-0.03, +0.14]                 | 10 / 12 | 14 / 14 | 13 / 12 | 7 / 7  |
| Meren of Clan Nel Toth    | 2000   | €999 / €897         | 5 / 4   | +0.26 / +0.06 [-0.03, +0.14]                 | 10 / 12 | 14 / 14 | 13 / 12 | 7 / 7  |
| Meren of Clan Nel Toth    | 5000   | €999 / €897         | 5 / 4   | +0.26 / +0.06 [-0.03, +0.14]                 | 10 / 12 | 14 / 14 | 13 / 12 | 7 / 7  |

- **Theme (Atraxa)**, infect and proliferate cards and tutors, main / T-152: 0: 7/7 infect, 1/1 tutors; 50: 12/12 infect, 1/1 tutors; 200: 14/14 infect, 1/1 tutors; 500: 11/11 infect, 2/2 tutors; 1000: 7/10 infect, 5/3 tutors; 2000: 6/10 infect, 5/3 tutors; 5000: 6/10 infect, 1/2 tutors.
- **Spent at 2000 EUR**, main → T-152: Edgar Markov €1830 → €1423, Atraxa €1688 → €1813, Zethi €1005 → €833, The Ur-Dragon €970 → €778, Krenko €1182 → €580, Meren of Clan Nel Toth €999 → €897. Zethi and Atraxa spend more of a big budget than in the first
  round (Zethi €662 then); Krenko does not: nothing else is clearly better than a card in its deck except Chrome
  Mox, which the pace rule holds.
- **Build time**: 54 builds (six commanders at 200, 500 and 2000 EUR, three times) took about 200 ms each with
  T-152 against 136 to 165 ms on main, on this shared machine: holding the foundation at 500 EUR leaves more money
  to the upgrade planner (its cheap-first top-ups are most of the time). About 0.8 s on a phone 4 times slower; not
  measured on a phone. A follow-up could cache the planner's sorted list of cards that can leave.

### Unspent money

| Commander                 | Budget | Spent | Why it stops                                                                                                                                                                                                                                                |
| ------------------------- | ------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edgar Markov              | 2000   | €1423 | Nothing else is clearly better than a card in the deck, at any price, so €577.04 stays unspent. Not bought on purpose: Bartolomé del Presidio would cut a card of the deck's theme; Black Market Connections would replace a steadier mana source.          |
| Atraxa, Praetors' Voice   | 2000   | €1813 | The next card worth buying, Tundra, costs €421.69; €186.98 is left. Not bought on purpose: Deadly Rollick, Fierce Guardianship and 6 more would each cut a card of the deck's theme.                                                                        |
| Zethi, Arcane Blademaster | 500    | €360  | The next card worth buying, Tundra, costs €421.69; €139.72 is left. Not bought on purpose: Force of Negation, Force of Will and 1 more would each cut a card of the deck's theme.                                                                           |
| Zethi, Arcane Blademaster | 2000   | €833  | Nothing else is clearly better than a card in the deck, at any price, so €1,166.82 stays unspent.                                                                                                                                                           |
| The Ur-Dragon             | 2000   | €778  | Nothing else is clearly better than a card in the deck, at any price, so €1,222.44 stays unspent. Not bought on purpose: Roaming Throne and Cyclonic Rift would each cut a card of the deck's theme; Sarkhan Unbroken would replace a steadier mana source. |
| Krenko, Mob Boss          | 2000   | €580  | Nothing else is clearly better than a card in the deck, at any price, so €1,420.28 stays unspent. Not bought on purpose: Chrome Mox would replace a steadier mana source.                                                                                   |
| Meren of Clan Nel Toth    | 2000   | €897  | Nothing else is clearly better than a card in the deck, at any price, so €1,103.14 stays unspent.                                                                                                                                                           |

5000 EUR builds the 2000 EUR deck for every commander here but Atraxa. Past about 1000 EUR what is left either
fails to be clearly better than a card in the deck, or is held by the theme core or the pace rule, and the
sentence names those cards. No Forge games were played for T-152's decks: Krenko's and Atraxa's 500 and 2000 EUR
decks in T-157's setup would show whether the held-back money costs wins.

## Upgrade lists, every commander and budget

Below, per commander: the stand-in collection, then per budget what was bought in the foundation (stage 1) and
every upgrade (stage 2) with what it replaces, its price, its gain in the builder's quality model and its reasons,
and why buying stopped. The Ur-Dragon is the costly commander: compare its 2000 and 5000 EUR lists.

## All budgets: spend, bracket and goldfish speed (50 to 5000 EUR)

Goldfish column: mean turns to have the deck's plan online, minus the 0 EUR deck's, on the same 2,000 shuffles (negative = faster), with a 95% interval. The goldfish cannot see interaction, protection or card quality.

| Commander                 | Budget | Before T-154 (main): spent / upgrades / goldfish | T-154: spent / upgrades / goldfish   | Bracket | Build ms |
| ------------------------- | ------ | ------------------------------------------------ | ------------------------------------ | ------- | -------- |
| Edgar Markov              | 50     | €49.43 / 6 / -1.33 [-1.46, -1.21]                | €50.00 / 3 / -1.35 [-1.47, -1.23]    | 2       | 118      |
| Edgar Markov              | 200    | €196.16 / 14 / -1.40 [-1.53, -1.26]              | €197.04 / 11 / -1.33 [-1.46, -1.20]  | 3       | 106      |
| Edgar Markov              | 500    | €489.12 / 17 / -1.77 [-1.90, -1.64]              | €469.88 / 21 / -1.56 [-1.69, -1.42]  | 3       | 180      |
| Edgar Markov              | 1000   | €472.32 / 16 / -1.65 [-1.78, -1.53]              | €593.04 / 22 / -1.71 [-1.83, -1.58]  | 4       | 124      |
| Edgar Markov              | 2000   | €490.67 / 11 / -1.72 [-1.84, -1.59]              | €1734.75 / 25 / -1.87 [-2.00, -1.74] | 4       | 83       |
| Edgar Markov              | 5000   | €490.67 / 11 / -1.72 [-1.84, -1.59]              | €1734.75 / 25 / -1.87 [-2.00, -1.74] | 4       | 86       |
| Atraxa, Praetors' Voice   | 50     | €50.00 / 9 / -0.00 [-0.14, 0.14]                 | €49.99 / 7 / -0.82 [-0.94, -0.69]    | 3       | 145      |
| Atraxa, Praetors' Voice   | 200    | €199.93 / 13 / -1.13 [-1.26, -1.01]              | €199.59 / 11 / -1.14 [-1.26, -1.02]  | 3       | 98       |
| Atraxa, Praetors' Voice   | 500    | €493.44 / 20 / -1.25 [-1.37, -1.13]              | €482.22 / 26 / -1.58 [-1.70, -1.46]  | 4       | 139      |
| Atraxa, Praetors' Voice   | 1000   | €885.91 / 23 / -1.34 [-1.46, -1.22]              | €876.96 / 36 / -1.61 [-1.74, -1.49]  | 4       | 256      |
| Atraxa, Praetors' Voice   | 2000   | €1013.30 / 20 / -1.23 [-1.35, -1.10]             | €1725.29 / 38 / -1.66 [-1.79, -1.53] | 4       | 253      |
| Atraxa, Praetors' Voice   | 5000   | €1013.30 / 20 / -1.23 [-1.35, -1.10]             | €3709.52 / 35 / -1.98 [-2.10, -1.87] | 4       | 318      |
| Zethi, Arcane Blademaster | 50     | €49.96 / 10 / +0.17 [0.11, 0.24]                 | €49.99 / 4 / -0.02 [-0.07, 0.04]     | 3       | 37       |
| Zethi, Arcane Blademaster | 200    | €181.83 / 16 / +0.05 [-0.01, 0.11]               | €191.83 / 17 / +0.08 [0.02, 0.14]    | 4       | 93       |
| Zethi, Arcane Blademaster | 500    | €458.26 / 16 / +0.02 [-0.04, 0.08]               | €470.52 / 20 / +0.01 [-0.04, 0.07]   | 4       | 91       |
| Zethi, Arcane Blademaster | 1000   | €564.63 / 15 / -0.02 [-0.08, 0.04]               | €982.99 / 19 / +0.01 [-0.05, 0.07]   | 4       | 103      |
| Zethi, Arcane Blademaster | 2000   | €564.63 / 14 / -0.03 [-0.09, 0.03]               | €1012.29 / 19 / -0.04 [-0.11, 0.02]  | 4       | 107      |
| Zethi, Arcane Blademaster | 5000   | €564.63 / 14 / -0.03 [-0.09, 0.03]               | €1012.29 / 19 / -0.04 [-0.11, 0.02]  | 4       | 104      |
| The Ur-Dragon             | 50     | €49.54 / 21 / +1.50 [1.38, 1.63]                 | €49.80 / 19 / +0.28 [0.16, 0.41]     | 2       | 106      |
| The Ur-Dragon             | 200    | €197.08 / 14 / +0.25 [0.12, 0.38]                | €199.24 / 11 / +0.03 [-0.10, 0.16]   | 3       | 104      |
| The Ur-Dragon             | 500    | €484.18 / 22 / -0.10 [-0.24, 0.04]               | €491.44 / 17 / +0.06 [-0.07, 0.19]   | 3       | 159      |
| The Ur-Dragon             | 1000   | €713.51 / 19 / -0.22 [-0.36, -0.08]              | €947.99 / 29 / -0.02 [-0.15, 0.12]   | 4       | 237      |
| The Ur-Dragon             | 2000   | €737.33 / 18 / +0.13 [-0.01, 0.27]               | €1824.43 / 32 / -0.44 [-0.58, -0.30] | 4       | 243      |
| The Ur-Dragon             | 5000   | €737.33 / 18 / +0.13 [-0.01, 0.27]               | €4857.74 / 38 / -0.54 [-0.68, -0.40] | 4       | 309      |
| Krenko, Mob Boss          | 50     | €49.42 / 17 / +0.03 [-0.04, 0.10]                | €48.62 / 13 / +0.00 [-0.07, 0.07]    | 3       | 56       |
| Krenko, Mob Boss          | 200    | €195.88 / 22 / +0.13 [0.06, 0.21]                | €196.84 / 21 / +0.07 [-0.01, 0.15]   | 3       | 90       |
| Krenko, Mob Boss          | 500    | €409.12 / 19 / +0.12 [0.04, 0.19]                | €497.17 / 25 / +0.10 [0.03, 0.17]    | 3       | 107      |
| Krenko, Mob Boss          | 1000   | €417.01 / 19 / +0.12 [0.04, 0.19]                | €817.74 / 28 / +0.02 [-0.05, 0.09]   | 4       | 127      |
| Krenko, Mob Boss          | 2000   | €514.13 / 20 / +0.07 [-0.01, 0.14]               | €1260.43 / 32 / -0.00 [-0.08, 0.07]  | 4       | 130      |
| Krenko, Mob Boss          | 5000   | €514.13 / 20 / +0.07 [-0.01, 0.14]               | €1260.43 / 32 / -0.00 [-0.08, 0.07]  | 4       | 130      |

### Edgar Markov

The 0 EUR deck is built from a stand-in collection of 91 cards worth about €64 (a seeded random half of the 164 cards on the commander's EDHREC page that cost under 3 EUR; the page lists 250), plus basic lands. Bracket 2.

#### 50 EUR: spent €50.00, 31 cards bought, bracket 2

Why it stops: The next card worth buying, Ruthless Lawbringer, costs €0.21; €0.00 is left.

Foundation buys (28, €46.72): Arcane Signet €0.36, Sol Ring €0.79, Talisman of Hierarchy €0.27, Talisman of Indulgence €0.51, Commander's Sphere €0.10, Olivia's Wrath €1.17, Swords to Plowshares €1.19, Village Rites €0.27, Etchings of the Chosen €0.30, Swiftfoot Boots €0.96, Forerunner of the Legion €1.03, Cordial Vampire €1.82, Crossway Troublemakers €0.29, Vampire of the Dire Moon €0.44, Blood Artist €2.23, Twilight Prophet €2.26, Vampire Nighthawk €0.13, Bloodline Keeper // Lord of Lineage €4.96, Malakir Bloodwitch €3.54, Command Tower €0.09, Isolated Chapel €0.30, Tainted Field €0.44, Haunted Ridge €1.01, Fetid Heath €0.30, Foreboding Ruins €0.16, Godless Shrine €7.22, Blood Crypt €7.41, Sacred Foundry €7.17

Upgrades (3, €3.28):

| Buy                     | Replaces                  | Price | Gain | Why                                                                               |
| ----------------------- | ------------------------- | ----- | ---- | --------------------------------------------------------------------------------- |
| Welcoming Vampire       | Sorin, Vengeful Bloodlord | €2.96 | 0.80 | In 73% of decks, against 9% for Sorin, Vengeful Bloodlord. Strong synergy (+0.6). |
| Marauding Blight-Priest | Blasphemous Act           | €0.12 | 0.21 | In 28% of decks, against 17% for Blasphemous Act. Strong synergy (+0.24).         |
| Stensia Masquerade      | Bloodline Necromancer     | €0.20 | 0.14 | In 24% of decks, against 13% for Bloodline Necromancer. Strong synergy (+0.2).    |

#### 200 EUR: spent €197.04, 49 cards bought, bracket 3

Why it stops: The next card worth buying, Farewell, costs €4.03; €2.96 is left.

Foundation buys (38, €141.23): Sol Ring €0.79, Arcane Signet €0.36, Talisman of Hierarchy €0.27, Talisman of Indulgence €0.51, Patchwork Banner €1.92, Olivia's Wrath €1.17, Swords to Plowshares €1.19, Path to Exile €0.95, Welcoming Vampire €2.96, Village Rites €0.27, Etchings of the Chosen €0.30, Flawless Maneuver €7.55, Forerunner of the Legion €1.03, Cordial Vampire €1.82, Blood Artist €2.23, Bloodline Keeper // Lord of Lineage €4.96, Twilight Prophet €2.26, Crossway Troublemakers €0.29, Malakir Bloodwitch €3.54, Edgar, Charmed Groom // Edgar Markov's Coffin €4.08, Vampire of the Dire Moon €0.44, Sanguine Bond €3.81, Command Tower €0.09, Isolated Chapel €0.30, Tainted Field €0.44, Haunted Ridge €1.01, Fetid Heath €0.30, Foreboding Ruins €0.16, Godless Shrine €7.22, Blood Crypt €7.41, Sacred Foundry €7.17, Vault of Champions €6.76, Spectator Seating €5.76, Luxury Suite €8.86, City of Brass €9.28, Blazemire Verge €8.30, Bleachbone Verge €9.54, Mana Confluence €25.93

Upgrades (11, €55.81):

| Buy                          | Replaces                                    | Price  | Gain | Why                                                                                                                                                 |
| ---------------------------- | ------------------------------------------- | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vito, Thorn of the Dusk Rose | Blasphemous Act                             | €9.12  | 1.00 | In 65% of decks, 79% of expensive ones, against 17% for Blasphemous Act. Completes a combo: Target opponent loses the game. Strong synergy (+0.55). |
| Master of Dark Rites         | Bloodline Necromancer                       | €4.70  | 0.64 | In 61% of decks, 74% of expensive ones, against 13% for Bloodline Necromancer. Strong synergy (+0.53).                                              |
| Skullclamp                   | Ruinous Ultimatum                           | €4.29  | 0.56 | In 62% of decks, 79% of expensive ones, against 24% for Ruinous Ultimatum. Strong synergy (+0.32).                                                  |
| Bartolomé del Presidio       | Mortify                                     | €0.17  | 0.33 | In 24% of decks, against 24% for Mortify. Completes a combo: Infinite +1/+1 counters on most creatures you control.                                 |
| Elenda, the Dusk Rose        | Door of Destinies                           | €6.50  | 0.53 | In 58% of decks, against 17% for Door of Destinies. Strong synergy (+0.49).                                                                         |
| Sorin, Imperious Bloodlord   | Falkenrath Noble                            | €5.46  | 0.37 | In 47% of decks, against 18% for Falkenrath Noble. Strong synergy (+0.41).                                                                          |
| Anguished Unmaking           | Preacher of the Schism                      | €1.06  | 0.22 | In 42% of decks, 51% of expensive ones, against 20% for Preacher of the Schism.                                                                     |
| Cathars' Crusade             | Dusk Legion Zealot                          | €4.96  | 0.29 | In 20% of decks, against 20% for Dusk Legion Zealot. Completes a combo: Infinite +1/+1 counters on most creatures you control.                      |
| Bloodstained Mire            | Westvale Abbey // Ormendahl, Profane Prince | €17.87 | 0.54 | In 36% of decks, 85% of expensive ones, against 8% for Westvale Abbey // Ormendahl, Profane Prince. Makes B and R.                                  |
| Vampire Nighthawk            | Falkenrath Pit Fighter                      | €0.13  | 0.14 | In 33% of decks, against 20% for Falkenrath Pit Fighter. Strong synergy (+0.28).                                                                    |
| Shared Animosity             | Butcher of Malakir                          | €1.55  | 0.14 | In 36% of decks, against 25% for Butcher of Malakir. Strong synergy (+0.29).                                                                        |

#### 500 EUR: spent €469.88, 58 cards bought, bracket 3

Why it stops: The next card worth buying, Esper Sentinel, costs €41.45; €19.82 is left.

Foundation buys (37, €145.75): Sol Ring €0.79, Arcane Signet €0.36, Talisman of Hierarchy €0.27, Patchwork Banner €1.92, Talisman of Indulgence €0.51, Olivia's Wrath €1.17, Swords to Plowshares €1.19, Path to Exile €0.95, Welcoming Vampire €2.96, Skullclamp €4.29, Twilight Prophet €2.26, Village Rites €0.27, Flawless Maneuver €7.55, Forerunner of the Legion €1.03, Cordial Vampire €1.82, Blood Artist €2.23, Bloodline Keeper // Lord of Lineage €4.96, Edgar, Charmed Groom // Edgar Markov's Coffin €4.08, Malakir Bloodwitch €3.54, Elenda, the Dusk Rose €6.50, Sanguine Bond €3.81, Crossway Troublemakers €0.29, Farewell €4.03, Vampire of the Dire Moon €0.44, Command Tower €0.09, Isolated Chapel €0.30, Haunted Ridge €1.01, Godless Shrine €7.22, Tainted Field €0.44, Blood Crypt €7.41, Sacred Foundry €7.17, Vault of Champions €6.76, Spectator Seating €5.76, Luxury Suite €8.86, City of Brass €9.28, Blazemire Verge €8.30, Mana Confluence €25.93

Upgrades (21, €324.13):

| Buy                          | Replaces                                    | Price  | Gain | Why                                                                                                                                                        |
| ---------------------------- | ------------------------------------------- | ------ | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vito, Thorn of the Dusk Rose | Ruinous Ultimatum                           | €9.12  | 0.99 | In 65% of decks, 79% of expensive ones, against 24% for Ruinous Ultimatum. Completes a combo: Target opponent loses the game. Strong synergy (+0.55).      |
| Master of Dark Rites         | Door of Destinies                           | €4.70  | 0.63 | In 61% of decks, 74% of expensive ones, against 17% for Door of Destinies. Strong synergy (+0.53).                                                         |
| Marauding Blight-Priest      | Falkenrath Pit Fighter                      | €0.12  | 0.36 | In 28% of decks, against 20% for Falkenrath Pit Fighter. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.24).                            |
| Anguished Unmaking           | Falkenrath Noble                            | €1.06  | 0.27 | In 42% of decks, 51% of expensive ones, against 18% for Falkenrath Noble.                                                                                  |
| Bloodstained Mire            | Westvale Abbey // Ormendahl, Profane Prince | €17.87 | 0.68 | In 36% of decks, 85% of expensive ones, against 8% for Westvale Abbey // Ormendahl, Profane Prince. Makes B and R.                                         |
| Sorin, Imperious Bloodlord   | Dusk Legion Zealot                          | €5.46  | 0.35 | In 47% of decks, against 20% for Dusk Legion Zealot. Strong synergy (+0.41).                                                                               |
| Bloodthirsty Conqueror       | Mortify                                     | €28.61 | 0.78 | In 50% of decks, 71% of expensive ones, against 24% for Mortify. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.43).                    |
| Savai Triome                 | Rakdos Carnarium                            | €15.02 | 0.47 | In 36% of decks, 59% of expensive ones, against 14% for Rakdos Carnarium. Makes W, B and R.                                                                |
| Reflecting Pool              | Reliquary Tower                             | €4.73  | 0.27 | In 21% of expensive decks, against 14% for Reliquary Tower. Makes W, B and R.                                                                              |
| Exquisite Blood              | Butcher of Malakir                          | €30.74 | 0.68 | In 51% of decks, 61% of expensive ones, against 25% for Butcher of Malakir. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.43).         |
| Bloodletter of Aclazotz      | Olivia Voldaren                             | €27.64 | 0.61 | In 42% of decks, 61% of expensive ones, against 25% for Olivia Voldaren. Completes a combo: Infinite lifeloss for target opponent. Strong synergy (+0.34). |
| Bartolomé del Presidio       | New Blood                                   | €0.17  | 0.16 | In 24% of decks, against 34% for New Blood. Completes a combo: Infinite +1/+1 counters on most creatures you control.                                      |
| Boros Charm                  | Damn                                        | €4.52  | 0.21 | In 28% of decks, against 29% for Damn. Fills a removal gap. Fills a protection gap.                                                                        |
| Marsh Flats                  | Foreboding Ruins                            | €25.84 | 0.48 | In 33% of decks, 84% of expensive ones, against 12% for Foreboding Ruins. Makes W and B.                                                                   |
| Charismatic Conqueror        | Rakish Heir                                 | €25.28 | 0.45 | In 57% of decks, 79% of expensive ones, against 30% for Rakish Heir. Strong synergy (+0.46).                                                               |
| Bolas's Citadel              | Pact of the Serpent                         | €6.93  | 0.20 | Game Changer. In 20% of decks, 33% of expensive ones. Fills a draw gap.                                                                                    |
| Arid Mesa                    | Fetid Heath                                 | €27.84 | 0.43 | In 30% of decks, 82% of expensive ones, against 16% for Fetid Heath. Makes W and R.                                                                        |
| Cathars' Crusade             | Etchings of the Chosen                      | €4.96  | 0.12 | In 20% of decks, against 14% for Etchings of the Chosen. Completes a combo: Infinite +1/+1 counters on most creatures you control.                         |
| Phyrexian Tower              | Shineshadow Snarl                           | €18.82 | 0.23 | In 28% of decks, 65% of expensive ones, against 13% for Shineshadow Snarl.                                                                                 |
| Cavern of Souls              | Bleachbone Verge                            | €37.90 | 0.34 | In 34% of decks, 80% of expensive ones, against 12% for Bleachbone Verge. Strong synergy (+0.24).                                                          |
| Necropotence                 | Baron Bertram Graywater                     | €26.80 | 0.18 | Card engine. In 11% of decks, 30% of expensive ones. Fills a draw gap. Game Changer.                                                                       |

#### 1000 EUR: spent €593.04, 60 cards bought, bracket 4

Why it stops: Nothing else this budget can buy is clearly better. With more money, other swaps add more, such as Scrubland (€279.97), Badlands (€338.27), Plateau (€270.33).

Foundation buys (38, €165.60): Sol Ring €0.79, Arcane Signet €0.36, Talisman of Hierarchy €0.27, Patchwork Banner €1.92, Talisman of Indulgence €0.51, Olivia's Wrath €1.17, Swords to Plowshares €1.19, Sorin, Imperious Bloodlord €5.46, Path to Exile €0.95, Welcoming Vampire €2.96, Skullclamp €4.29, Twilight Prophet €2.26, Village Rites €0.27, Flawless Maneuver €7.55, Boros Charm €4.52, Cordial Vampire €1.82, Blood Artist €2.23, Bloodline Keeper // Lord of Lineage €4.96, Edgar, Charmed Groom // Edgar Markov's Coffin €4.08, Malakir Bloodwitch €3.54, Elenda, the Dusk Rose €6.50, Sanguine Bond €3.81, Bolas's Citadel €6.93, Farewell €4.03, Master of Dark Rites €4.70, Command Tower €0.09, Isolated Chapel €0.30, Godless Shrine €7.22, Blood Crypt €7.41, Sacred Foundry €7.17, Haunted Ridge €1.01, Vault of Champions €6.76, Tainted Field €0.44, Luxury Suite €8.86, Spectator Seating €5.76, City of Brass €9.28, Blazemire Verge €8.30, Mana Confluence €25.93

Upgrades (22, €427.44):

| Buy                          | Replaces                                    | Price  | Gain | Why                                                                                                                                                                           |
| ---------------------------- | ------------------------------------------- | ------ | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vito, Thorn of the Dusk Rose | Ruinous Ultimatum                           | €9.12  | 1.02 | In 65% of decks, 79% of expensive ones, against 24% for Ruinous Ultimatum. Completes a combo: Target opponent loses the game. Strong synergy (+0.55).                         |
| Vampire of the Dire Moon     | Door of Destinies                           | €0.44  | 0.45 | In 46% of decks, 56% of expensive ones, against 17% for Door of Destinies. Strong synergy (+0.4).                                                                             |
| Marauding Blight-Priest      | Falkenrath Pit Fighter                      | €0.12  | 0.34 | In 28% of decks, against 20% for Falkenrath Pit Fighter. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.24).                                               |
| Bloodstained Mire            | Westvale Abbey // Ormendahl, Profane Prince | €17.87 | 0.79 | In 36% of decks, 85% of expensive ones, against 8% for Westvale Abbey // Ormendahl, Profane Prince. Makes B and R.                                                            |
| Anguished Unmaking           | Falkenrath Noble                            | €1.06  | 0.29 | In 42% of decks, 51% of expensive ones, against 18% for Falkenrath Noble.                                                                                                     |
| Savai Triome                 | Rakdos Carnarium                            | €15.02 | 0.53 | In 36% of decks, 59% of expensive ones, against 14% for Rakdos Carnarium. Makes W, B and R.                                                                                   |
| Reflecting Pool              | Reliquary Tower                             | €4.73  | 0.31 | In 21% of expensive decks, against 14% for Reliquary Tower. Makes W, B and R.                                                                                                 |
| Oathsworn Vampire            | Vengeful Bloodwitch                         | €0.05  | 0.21 | In 21% of decks, 35% of expensive ones, against 35% for Vengeful Bloodwitch. Completes a combo: Infinite creature ETB.                                                        |
| Bloodthirsty Conqueror       | Pact of the Serpent                         | €28.61 | 0.79 | In 50% of decks, 71% of expensive ones, against 24% for Pact of the Serpent. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.43).                           |
| Bloodletter of Aclazotz      | Butcher of Malakir                          | €27.64 | 0.65 | In 42% of decks, 61% of expensive ones, against 25% for Butcher of Malakir. Completes a combo: Infinite lifeloss for target opponent. Strong synergy (+0.34).                 |
| Exquisite Blood              | Olivia Voldaren                             | €30.74 | 0.70 | In 51% of decks, 61% of expensive ones, against 25% for Olivia Voldaren. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.43).                               |
| Marsh Flats                  | Foreboding Ruins                            | €25.84 | 0.60 | In 33% of decks, 84% of expensive ones, against 12% for Foreboding Ruins. Makes W and B.                                                                                      |
| Bartolomé del Presidio       | New Blood                                   | €0.17  | 0.16 | In 24% of decks, against 34% for New Blood. Completes a combo: Infinite +1/+1 counters on most creatures you control.                                                         |
| Charismatic Conqueror        | Damn                                        | €25.28 | 0.55 | In 57% of decks, 79% of expensive ones, against 29% for Damn. Strong synergy (+0.46).                                                                                         |
| Arid Mesa                    | Fetid Heath                                 | €27.84 | 0.55 | In 30% of decks, 82% of expensive ones, against 16% for Fetid Heath. Makes W and R.                                                                                           |
| Cathars' Crusade             | Rakish Heir                                 | €4.96  | 0.17 | In 20% of decks, against 30% for Rakish Heir. Completes a combo: Infinite +1/+1 counters on most creatures you control.                                                       |
| Phyrexian Tower              | Shineshadow Snarl                           | €18.82 | 0.32 | In 28% of decks, 65% of expensive ones, against 13% for Shineshadow Snarl.                                                                                                    |
| Cavern of Souls              | Bleachbone Verge                            | €37.90 | 0.43 | In 34% of decks, 80% of expensive ones, against 12% for Bleachbone Verge. Strong synergy (+0.24).                                                                             |
| Phyrexian Altar              | Legion's Landing // Adanto, the First Fort  | €42.41 | 0.34 | In 20% of decks, 54% of expensive ones, against 17% for Legion's Landing // Adanto, the First Fort. Completes a combo: Infinite +1/+1 counters on most creatures you control. |
| Necropotence                 | Baron Bertram Graywater                     | €26.80 | 0.18 | Card engine. In 11% of decks, 30% of expensive ones. Fills a draw gap. Game Changer.                                                                                          |
| Vampiric Tutor               | Forerunner of the Legion                    | €40.57 | 0.20 | Tutor. In 29% of decks, 69% of expensive ones. Fills a tutor gap. Game Changer.                                                                                               |
| Esper Sentinel               | Crossway Troublemakers                      | €41.45 | 0.14 | Card engine. In 28% of expensive decks. Fills a draw gap.                                                                                                                     |

#### 2000 EUR: spent €1734.75, 67 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €253.93 stays unspent.

Foundation buys (42, €288.53): Sol Ring €0.79, Arcane Signet €0.36, Talisman of Hierarchy €0.27, Patchwork Banner €1.92, Talisman of Indulgence €0.51, Olivia's Wrath €1.17, Swords to Plowshares €1.19, Sorin, Imperious Bloodlord €5.46, Path to Exile €0.95, Welcoming Vampire €2.96, Skullclamp €4.29, Twilight Prophet €2.26, Bolas's Citadel €6.93, Village Rites €0.27, Flawless Maneuver €7.55, Teferi's Protection €33.70, Cordial Vampire €1.82, Blood Artist €2.23, Bloodline Keeper // Lord of Lineage €4.96, Edgar, Charmed Groom // Edgar Markov's Coffin €4.08, Elenda, the Dusk Rose €6.50, Malakir Bloodwitch €3.54, Sanguine Bond €3.81, Charismatic Conqueror €25.28, Farewell €4.03, Master of Dark Rites €4.70, Bloodthirsty Conqueror €28.61, Vito, Thorn of the Dusk Rose €9.12, Exquisite Blood €30.74, Command Tower €0.09, Isolated Chapel €0.30, Godless Shrine €7.22, Blood Crypt €7.41, Sacred Foundry €7.17, Vault of Champions €6.76, Haunted Ridge €1.01, Luxury Suite €8.86, Tainted Field €0.44, City of Brass €9.28, Spectator Seating €5.76, Blazemire Verge €8.30, Mana Confluence €25.93

Upgrades (25, €1446.22):

| Buy                      | Replaces                                    | Price   | Gain | Why                                                                                                                                                          |
| ------------------------ | ------------------------------------------- | ------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vampire of the Dire Moon | Falkenrath Noble                            | €0.44   | 0.46 | In 46% of decks, 56% of expensive ones, against 18% for Falkenrath Noble. Strong synergy (+0.4).                                                             |
| Marauding Blight-Priest  | Pact of the Serpent                         | €0.12   | 0.35 | In 28% of decks, against 24% for Pact of the Serpent. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.24).                                 |
| Bloodstained Mire        | Westvale Abbey // Ormendahl, Profane Prince | €17.87  | 0.90 | In 36% of decks, 85% of expensive ones, against 8% for Westvale Abbey // Ormendahl, Profane Prince. Makes B and R.                                           |
| Marsh Flats              | Reliquary Tower                             | €25.84  | 0.84 | In 33% of decks, 84% of expensive ones, against 14% for Reliquary Tower. Makes W and B.                                                                      |
| Savai Triome             | Rakdos Carnarium                            | €15.02  | 0.58 | In 36% of decks, 59% of expensive ones, against 14% for Rakdos Carnarium. Makes W, B and R.                                                                  |
| Bloodletter of Aclazotz  | Ruinous Ultimatum                           | €27.64  | 0.82 | In 42% of decks, 61% of expensive ones, against 24% for Ruinous Ultimatum. Completes a combo: Infinite lifeloss for target opponent. Strong synergy (+0.34). |
| Anguished Unmaking       | Butcher of Malakir                          | €1.06   | 0.22 | In 42% of decks, 51% of expensive ones, against 25% for Butcher of Malakir.                                                                                  |
| Oathsworn Vampire        | Blood Tribute                               | €0.05   | 0.19 | In 21% of decks, 35% of expensive ones, against 17% for Blood Tribute. Completes a combo: Infinite creature ETB.                                             |
| Arid Mesa                | Foreboding Ruins                            | €27.84  | 0.68 | In 30% of decks, 82% of expensive ones, against 12% for Foreboding Ruins. Makes W and R.                                                                     |
| Phyrexian Tower          | Shineshadow Snarl                           | €18.82  | 0.40 | In 28% of decks, 65% of expensive ones, against 13% for Shineshadow Snarl.                                                                                   |
| Cavern of Souls          | Fetid Heath                                 | €37.90  | 0.57 | In 34% of decks, 80% of expensive ones, against 16% for Fetid Heath. Strong synergy (+0.24).                                                                 |
| Reflecting Pool          | Temple of Silence                           | €4.73   | 0.17 | In 21% of expensive decks, against 18% for Temple of Silence. Makes W, B and R.                                                                              |
| Vampiric Tutor           | Olivia Voldaren                             | €40.57  | 0.41 | Tutor. In 29% of decks, 69% of expensive ones. Game Changer.                                                                                                 |
| Phyrexian Altar          | Vengeful Bloodwitch                         | €42.41  | 0.40 | In 20% of decks, 54% of expensive ones, against 35% for Vengeful Bloodwitch. Completes a combo: Infinite +1/+1 counters on most creatures you control.       |
| Cathars' Crusade         | Forerunner of the Legion                    | €4.96   | 0.11 | In 20% of decks, against 35% for Forerunner of the Legion. Completes a combo: Infinite +1/+1 counters on most creatures you control.                         |
| Demonic Tutor            | New Blood                                   | €43.20  | 0.31 | Tutor. In 29% of decks, 72% of expensive ones. Game Changer.                                                                                                 |
| Black Market Connections | Baron Bertram Graywater                     | €11.38  | 0.11 | In 25% of decks, 40% of expensive ones, against 25% for Baron Bertram Graywater. Fills a draw gap.                                                           |
| Deadly Rollick           | Damn                                        | €25.07  | 0.18 | Cheap interaction. In 15% of expensive decks. Fills a removal gap.                                                                                           |
| Urborg, Tomb of Yawgmoth | Secluded Courtyard                          | €35.16  | 0.22 | In 27% of decks, 70% of expensive ones, against 42% for Secluded Courtyard.                                                                                  |
| Mana Vault               | Legion's Landing // Adanto, the First Fort  | €61.85  | 0.29 | Fast mana. In 22% of expensive decks. Fills a ramp gap. Game Changer.                                                                                        |
| Necropotence             | Crossway Troublemakers                      | €26.80  | 0.14 | Card engine. In 11% of decks, 30% of expensive ones. Fills a draw gap. Game Changer.                                                                         |
| Scrubland                | Bleachbone Verge                            | €279.97 | 0.71 | In 12% of decks, 91% of expensive ones, against 12% for Bleachbone Verge. Makes W and B.                                                                     |
| Plateau                  | Scoured Barrens                             | €270.33 | 0.67 | In 87% of expensive decks, against 16% for Scoured Barrens. Makes W and R.                                                                                   |
| Badlands                 | Clifftop Retreat                            | €338.27 | 0.69 | In 12% of decks, 91% of expensive ones, against 28% for Clifftop Retreat. Makes B and R.                                                                     |
| Chrome Mox               | Talisman of Conviction                      | €88.92  | 0.19 | In 30% of expensive decks, against 17% for Talisman of Conviction. Fills a ramp gap. Game Changer.                                                           |

#### 5000 EUR: spent €1734.75, 67 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €3253.93 stays unspent.

Foundation buys (42, €288.53): Sol Ring €0.79, Arcane Signet €0.36, Talisman of Hierarchy €0.27, Patchwork Banner €1.92, Talisman of Indulgence €0.51, Olivia's Wrath €1.17, Swords to Plowshares €1.19, Sorin, Imperious Bloodlord €5.46, Path to Exile €0.95, Welcoming Vampire €2.96, Skullclamp €4.29, Twilight Prophet €2.26, Bolas's Citadel €6.93, Village Rites €0.27, Flawless Maneuver €7.55, Teferi's Protection €33.70, Cordial Vampire €1.82, Blood Artist €2.23, Bloodline Keeper // Lord of Lineage €4.96, Edgar, Charmed Groom // Edgar Markov's Coffin €4.08, Elenda, the Dusk Rose €6.50, Malakir Bloodwitch €3.54, Sanguine Bond €3.81, Charismatic Conqueror €25.28, Farewell €4.03, Master of Dark Rites €4.70, Bloodthirsty Conqueror €28.61, Vito, Thorn of the Dusk Rose €9.12, Exquisite Blood €30.74, Command Tower €0.09, Isolated Chapel €0.30, Godless Shrine €7.22, Blood Crypt €7.41, Sacred Foundry €7.17, Vault of Champions €6.76, Haunted Ridge €1.01, Luxury Suite €8.86, Tainted Field €0.44, City of Brass €9.28, Spectator Seating €5.76, Blazemire Verge €8.30, Mana Confluence €25.93

Upgrades (25, €1446.22):

| Buy                      | Replaces                                    | Price   | Gain | Why                                                                                                                                                          |
| ------------------------ | ------------------------------------------- | ------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vampire of the Dire Moon | Falkenrath Noble                            | €0.44   | 0.46 | In 46% of decks, 56% of expensive ones, against 18% for Falkenrath Noble. Strong synergy (+0.4).                                                             |
| Marauding Blight-Priest  | Pact of the Serpent                         | €0.12   | 0.35 | In 28% of decks, against 24% for Pact of the Serpent. Completes a combo: Infinite lifegain triggers. Strong synergy (+0.24).                                 |
| Bloodstained Mire        | Westvale Abbey // Ormendahl, Profane Prince | €17.87  | 0.90 | In 36% of decks, 85% of expensive ones, against 8% for Westvale Abbey // Ormendahl, Profane Prince. Makes B and R.                                           |
| Marsh Flats              | Reliquary Tower                             | €25.84  | 0.84 | In 33% of decks, 84% of expensive ones, against 14% for Reliquary Tower. Makes W and B.                                                                      |
| Savai Triome             | Rakdos Carnarium                            | €15.02  | 0.58 | In 36% of decks, 59% of expensive ones, against 14% for Rakdos Carnarium. Makes W, B and R.                                                                  |
| Bloodletter of Aclazotz  | Ruinous Ultimatum                           | €27.64  | 0.82 | In 42% of decks, 61% of expensive ones, against 24% for Ruinous Ultimatum. Completes a combo: Infinite lifeloss for target opponent. Strong synergy (+0.34). |
| Anguished Unmaking       | Butcher of Malakir                          | €1.06   | 0.22 | In 42% of decks, 51% of expensive ones, against 25% for Butcher of Malakir.                                                                                  |
| Oathsworn Vampire        | Blood Tribute                               | €0.05   | 0.19 | In 21% of decks, 35% of expensive ones, against 17% for Blood Tribute. Completes a combo: Infinite creature ETB.                                             |
| Arid Mesa                | Foreboding Ruins                            | €27.84  | 0.68 | In 30% of decks, 82% of expensive ones, against 12% for Foreboding Ruins. Makes W and R.                                                                     |
| Phyrexian Tower          | Shineshadow Snarl                           | €18.82  | 0.40 | In 28% of decks, 65% of expensive ones, against 13% for Shineshadow Snarl.                                                                                   |
| Cavern of Souls          | Fetid Heath                                 | €37.90  | 0.57 | In 34% of decks, 80% of expensive ones, against 16% for Fetid Heath. Strong synergy (+0.24).                                                                 |
| Reflecting Pool          | Temple of Silence                           | €4.73   | 0.17 | In 21% of expensive decks, against 18% for Temple of Silence. Makes W, B and R.                                                                              |
| Vampiric Tutor           | Olivia Voldaren                             | €40.57  | 0.41 | Tutor. In 29% of decks, 69% of expensive ones. Game Changer.                                                                                                 |
| Phyrexian Altar          | Vengeful Bloodwitch                         | €42.41  | 0.40 | In 20% of decks, 54% of expensive ones, against 35% for Vengeful Bloodwitch. Completes a combo: Infinite +1/+1 counters on most creatures you control.       |
| Cathars' Crusade         | Forerunner of the Legion                    | €4.96   | 0.11 | In 20% of decks, against 35% for Forerunner of the Legion. Completes a combo: Infinite +1/+1 counters on most creatures you control.                         |
| Demonic Tutor            | New Blood                                   | €43.20  | 0.31 | Tutor. In 29% of decks, 72% of expensive ones. Game Changer.                                                                                                 |
| Black Market Connections | Baron Bertram Graywater                     | €11.38  | 0.11 | In 25% of decks, 40% of expensive ones, against 25% for Baron Bertram Graywater. Fills a draw gap.                                                           |
| Deadly Rollick           | Damn                                        | €25.07  | 0.18 | Cheap interaction. In 15% of expensive decks. Fills a removal gap.                                                                                           |
| Urborg, Tomb of Yawgmoth | Secluded Courtyard                          | €35.16  | 0.22 | In 27% of decks, 70% of expensive ones, against 42% for Secluded Courtyard.                                                                                  |
| Mana Vault               | Legion's Landing // Adanto, the First Fort  | €61.85  | 0.29 | Fast mana. In 22% of expensive decks. Fills a ramp gap. Game Changer.                                                                                        |
| Necropotence             | Crossway Troublemakers                      | €26.80  | 0.14 | Card engine. In 11% of decks, 30% of expensive ones. Fills a draw gap. Game Changer.                                                                         |
| Scrubland                | Bleachbone Verge                            | €279.97 | 0.71 | In 12% of decks, 91% of expensive ones, against 12% for Bleachbone Verge. Makes W and B.                                                                     |
| Plateau                  | Scoured Barrens                             | €270.33 | 0.67 | In 87% of expensive decks, against 16% for Scoured Barrens. Makes W and R.                                                                                   |
| Badlands                 | Clifftop Retreat                            | €338.27 | 0.69 | In 12% of decks, 91% of expensive ones, against 28% for Clifftop Retreat. Makes B and R.                                                                     |
| Chrome Mox               | Talisman of Conviction                      | €88.92  | 0.19 | In 30% of expensive decks, against 17% for Talisman of Conviction. Fills a ramp gap. Game Changer.                                                           |

### Atraxa, Praetors' Voice

The 0 EUR deck is built from a stand-in collection of 72 cards worth about €59 (a seeded random half of the 143 cards on the commander's EDHREC page that cost under 3 EUR; the page lists 250), plus basic lands. Bracket 3.

#### 50 EUR: spent €49.99, 33 cards bought, bracket 3

Why it stops: The next card worth buying, Tranquil Garden, costs €0.14; €0.01 is left.

Foundation buys (26, €48.13): Arcane Signet €0.36, Sol Ring €0.79, Astral Cornucopia €0.19, Everflowing Chalice €0.18, Vraska's Fall €0.26, Infectious Bite €0.46, Ezuri, Stalker of Spheres €0.38, Narset, Parter of Veils €0.70, Experimental Augury €0.25, Inexorable Tide €1.26, Thrummingbird €0.13, Evolution Sage €2.14, Path to Exile €0.95, Counterspell €0.02, Ixhel, Scion of Atraxa €1.24, Vishgraz, the Doomhive €0.61, Fathom Mage €0.31, Command Tower €0.09, Exotic Orchard €0.17, Sandsteppe Citadel €0.15, Temple Garden €5.62, Overgrown Tomb €6.60, Rejuvenating Springs €4.05, Hallowed Fountain €6.79, Breeding Pool €7.21, Godless Shrine €7.22

Upgrades (7, €1.86):

| Buy                   | Replaces                | Price | Gain | Why                                                      |
| --------------------- | ----------------------- | ----- | ---- | -------------------------------------------------------- |
| Dromar's Cavern       | Forest                  | €0.18 | 0.30 | Not on the commander's EDHREC page. Makes W, U and B.    |
| Treva's Ruins         | Forest                  | €0.19 | 0.30 | Not on the commander's EDHREC page. Makes W, U and G.    |
| Unnatural Restoration | Eerie Ultimatum         | €0.99 | 0.26 | In 31% of decks, against 9% for Eerie Ultimatum.         |
| Voidwing Hybrid       | Tamiyo, Compleated Sage | €0.17 | 0.20 | In 25% of decks, against 7% for Tamiyo, Compleated Sage. |
| Cloudcrest Lake       | Forest                  | €0.09 | 0.15 | Not on the commander's EDHREC page. Makes W and U.       |
| Vineglimmer Snarl     | Forest                  | €0.13 | 0.15 | Not on the commander's EDHREC page. Makes U and G.       |
| Interplanar Beacon    | Forest                  | €0.11 | 0.11 | In 10% of decks.                                         |

#### 200 EUR: spent €199.59, 49 cards bought, bracket 3

Why it stops: The next card worth buying, Dreamtide Whale, costs €3.52; €0.41 is left.

Foundation buys (38, €141.65): Arcane Signet €0.36, Sol Ring €0.79, Astral Cornucopia €0.19, Everflowing Chalice €0.18, Vraska's Fall €0.26, Infectious Bite €0.46, Path to Exile €0.95, Ezuri, Stalker of Spheres €0.38, Narset, Parter of Veils €0.70, Experimental Augury €0.25, Unnatural Restoration €0.99, Farewell €4.03, Inexorable Tide €1.26, Evolution Sage €2.14, Thrummingbird €0.13, Ichor Rats €1.33, Vraska, Betrayal's Sting €4.56, Ixhel, Scion of Atraxa €1.24, Counterspell €0.02, Vishgraz, the Doomhive €0.61, Command Tower €0.09, Exotic Orchard €0.17, Sandsteppe Citadel €0.15, Temple Garden €5.62, Overgrown Tomb €6.60, Hallowed Fountain €6.79, Breeding Pool €7.21, Godless Shrine €7.22, Rejuvenating Springs €4.05, Watery Grave €7.77, City of Brass €9.28, Undergrowth Stadium €5.22, Bountiful Promenade €5.81, Gavony Township €3.50, Vault of Champions €6.76, Sea of Clouds €9.49, Morphic Pool €9.16, Mana Confluence €25.93

Upgrades (11, €57.94):

| Buy                    | Replaces                | Price  | Gain | Why                                                                                                                                |
| ---------------------- | ----------------------- | ------ | ---- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Reflecting Pool        | Nesting Grounds         | €4.73  | 0.61 | In 23% of decks, 40% of expensive ones, against 11% for Nesting Grounds. Makes W, U, B and G.                                      |
| Gemstone Mine          | The Seedcore            | €2.27  | 0.32 | In 7% of expensive decks, against 13% for The Seedcore. Makes W, U, B and G.                                                       |
| Innkeeper's Talent     | Tamiyo, Compleated Sage | €7.67  | 0.45 | In 20% of decks, 25% of expensive ones, against 7% for Tamiyo, Compleated Sage. Completes a combo: Target opponent loses the game. |
| Teferi, Master of Time | Eerie Ultimatum         | €7.69  | 0.42 | In 17% of decks, 28% of expensive ones, against 9% for Eerie Ultimatum. Completes a combo: Infinite turns.                         |
| Flawless Maneuver      | Necrogen Communion      | €7.55  | 0.39 | Cheap interaction. Fills a protection gap.                                                                                         |
| Bloated Contaminator   | Tainted Strike          | €2.54  | 0.24 | In 35% of decks, against 13% for Tainted Strike.                                                                                   |
| Mystical Tutor         | Loyal Tutor             | €10.89 | 0.40 | Tutor. In 7% of decks, 21% of expensive ones. Fills a tutor gap. Game Changer.                                                     |
| Windswept Heath        | Dreadship Reef          | €10.31 | 0.34 | In 36% of decks, 79% of expensive ones, against 7% for Dreadship Reef. Makes W and G.                                              |
| Blighted Agent         | Forgotten Ancient       | €1.33  | 0.18 | In 30% of decks, against 14% for Forgotten Ancient.                                                                                |
| Skrelv, Defector Mite  | Anguished Unmaking      | €2.79  | 0.18 | In 30% of decks, against 15% for Anguished Unmaking.                                                                               |
| Voidwing Hybrid        | Hardened Scales         | €0.17  | 0.14 | In 25% of decks, against 14% for Hardened Scales.                                                                                  |

#### 500 EUR: spent €482.22, 64 cards bought, bracket 4

Why it stops: The next card worth buying, Glistening Sphere, costs €10.95; €10.44 is left.

Foundation buys (38, €142.87): Sol Ring €0.79, Arcane Signet €0.36, Astral Cornucopia €0.19, Everflowing Chalice €0.18, Vraska, Betrayal's Sting €4.56, Vraska's Fall €0.26, Farewell €4.03, Path to Exile €0.95, Infectious Bite €0.46, Ezuri, Stalker of Spheres €0.38, Narset, Parter of Veils €0.70, Experimental Augury €0.25, Skrelv, Defector Mite €2.79, Thrummingbird €0.13, Evolution Sage €2.14, Inexorable Tide €1.26, Counterspell €0.02, Ichor Rats €1.33, Bloated Contaminator €2.54, Ixhel, Scion of Atraxa €1.24, Unnatural Restoration €0.99, Command Tower €0.09, Exotic Orchard €0.17, Sandsteppe Citadel €0.15, Temple Garden €5.62, Overgrown Tomb €6.60, Breeding Pool €7.21, Hallowed Fountain €6.79, Godless Shrine €7.22, Watery Grave €7.77, City of Brass €9.28, Rejuvenating Springs €4.05, Undergrowth Stadium €5.22, Bountiful Promenade €5.81, Vault of Champions €6.76, Sea of Clouds €9.49, Morphic Pool €9.16, Mana Confluence €25.93

Upgrades (26, €339.35):

| Buy                          | Replaces                | Price  | Gain | Why                                                                                                                                         |
| ---------------------------- | ----------------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Reflecting Pool              | Nesting Grounds         | €4.73  | 0.66 | In 23% of decks, 40% of expensive ones, against 11% for Nesting Grounds. Makes W, U, B and G.                                               |
| Carth the Lion               | Shalai, Voice of Plenty | €0.26  | 0.29 | In 14% of decks, 21% of expensive ones, against 18% for Shalai, Voice of Plenty. Completes a combo: Infinite card draw.                     |
| Windswept Heath              | The Seedcore            | €10.31 | 0.56 | In 36% of decks, 79% of expensive ones, against 13% for The Seedcore. Makes W and G.                                                        |
| Innkeeper's Talent           | Eerie Ultimatum         | €7.67  | 0.45 | In 20% of decks, 25% of expensive ones, against 9% for Eerie Ultimatum. Completes a combo: Target opponent loses the game.                  |
| Teferi, Master of Time       | Tainted Strike          | €7.69  | 0.40 | In 17% of decks, 28% of expensive ones, against 13% for Tainted Strike. Completes a combo: Infinite turns.                                  |
| Oath of Teferi               | Thirsting Roots         | €6.01  | 0.36 | In 19% of decks, 29% of expensive ones, against 19% for Thirsting Roots. Completes a combo: Infinite turns.                                 |
| Flawless Maneuver            | Forgotten Ancient       | €7.55  | 0.35 | Cheap interaction.                                                                                                                          |
| Birds of Paradise            | Expand the Sphere       | €6.99  | 0.32 | In 33% of decks, 60% of expensive ones, against 10% for Expand the Sphere.                                                                  |
| Flooded Strand               | Dreadship Reef          | €15.54 | 0.47 | In 35% of decks, 80% of expensive ones, against 7% for Dreadship Reef. Makes W and U.                                                       |
| Vorinclex, Monstrous Raider  | Tamiyo, Compleated Sage | €36.76 | 0.81 | In 42% of decks, 65% of expensive ones, against 7% for Tamiyo, Compleated Sage. Completes a combo: Target opponent loses the game.          |
| Mystic Remora                | Anguished Unmaking      | €9.71  | 0.34 | Card engine. In 11% of decks, 30% of expensive ones.                                                                                        |
| Gemstone Mine                | Prairie Stream          | €2.27  | 0.20 | In 7% of expensive decks, against 13% for Prairie Stream. Makes W, U, B and G.                                                              |
| Polluted Delta               | Reliquary Tower         | €19.07 | 0.46 | In 34% of decks, 80% of expensive ones, against 24% for Reliquary Tower. Makes U and B.                                                     |
| Mystical Tutor               | Necrogen Rotpriest      | €10.89 | 0.32 | Tutor. In 7% of decks, 21% of expensive ones. Game Changer.                                                                                 |
| Three Visits                 | Crystalline Crawler     | €4.79  | 0.21 | In 25% of decks, 41% of expensive ones, against 11% for Crystalline Crawler.                                                                |
| Teferi, Who Slows the Sunset | Ajani, Sleeper Agent    | €3.42  | 0.19 | In 9% of decks, 15% of expensive ones, against 22% for Ajani, Sleeper Agent. Completes a combo: Infinite activations of most planeswalkers. |
| The Chain Veil               | Swiftfoot Boots         | €13.74 | 0.31 | In 14% of decks, 23% of expensive ones, against 18% for Swiftfoot Boots. Completes a combo: Infinite card draw.                             |
| Plaza of Heroes              | Hinterland Harbor       | €3.89  | 0.18 | In 7% of expensive decks, against 15% for Hinterland Harbor. Makes W, U, B and G.                                                           |
| Ichormoon Gauntlet           | Grateful Apparition     | €21.62 | 0.40 | In 21% of decks, 33% of expensive ones, against 18% for Grateful Apparition. Completes a combo: Infinite turns.                             |
| Misty Rainforest             | Gavony Township         | €26.87 | 0.46 | In 35% of decks, 82% of expensive ones, against 9% for Gavony Township. Makes U and G.                                                      |
| Verdant Catacombs            | Woodland Cemetery       | €24.63 | 0.41 | In 34% of decks, 79% of expensive ones, against 13% for Woodland Cemetery. Makes B and G.                                                   |
| Marsh Flats                  | Yavimaya Coast          | €25.84 | 0.39 | In 32% of decks, 78% of expensive ones, against 13% for Yavimaya Coast. Makes W and B.                                                      |
| Worldly Tutor                | Phyrexian Swarmlord     | €17.92 | 0.28 | Tutor. In 19% of expensive decks. Game Changer.                                                                                             |
| Cyclonic Rift                | Vishgraz, the Doomhive  | €23.82 | 0.28 | Cheap interaction. In 25% of decks, 58% of expensive ones. Game Changer.                                                                    |
| Enlightened Tutor            | Tainted Observer        | €23.84 | 0.26 | Tutor. In 11% of decks, 34% of expensive ones. Game Changer.                                                                                |
| Dreamtide Whale              | Contentious Plan        | €3.52  | 0.10 | In 31% of decks, 33% of expensive ones, against 23% for Contentious Plan.                                                                   |

#### 1000 EUR: spent €876.96, 73 cards bought, bracket 4

Why it stops: The next card worth buying, Savannah, costs €265.46; €86.67 is left.

Foundation buys (37, €167.58): Sol Ring €0.79, Arcane Signet €0.36, Astral Cornucopia €0.19, Everflowing Chalice €0.18, Vraska, Betrayal's Sting €4.56, Farewell €4.03, Vraska's Fall €0.26, Path to Exile €0.95, Ezuri, Stalker of Spheres €0.38, Narset, Parter of Veils €0.70, Experimental Augury €0.25, Skrelv, Defector Mite €2.79, Mystical Tutor €10.89, Evolution Sage €2.14, Thrummingbird €0.13, Inexorable Tide €1.26, Counterspell €0.02, Bloated Contaminator €2.54, Ichor Rats €1.33, Mystic Remora €9.71, Dreamtide Whale €3.52, Contaminant Grafter €10.19, Command Tower €0.09, Exotic Orchard €0.17, Temple Garden €5.62, Overgrown Tomb €6.60, Breeding Pool €7.21, Hallowed Fountain €6.79, Godless Shrine €7.22, Watery Grave €7.77, City of Brass €9.28, Rejuvenating Springs €4.05, Undergrowth Stadium €5.22, Bountiful Promenade €5.81, Mana Confluence €25.93, Sea of Clouds €9.49, Morphic Pool €9.16

Upgrades (36, €709.38):

| Buy                          | Replaces                     | Price  | Gain | Why                                                                                                                                        |
| ---------------------------- | ---------------------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Reflecting Pool              | Nesting Grounds              | €4.73  | 0.69 | In 23% of decks, 40% of expensive ones, against 11% for Nesting Grounds. Makes W, U, B and G.                                              |
| Windswept Heath              | The Seedcore                 | €10.31 | 0.66 | In 36% of decks, 79% of expensive ones, against 13% for The Seedcore. Makes W and G.                                                       |
| Carth the Lion               | Shalai, Voice of Plenty      | €0.26  | 0.31 | In 14% of decks, 21% of expensive ones, against 18% for Shalai, Voice of Plenty. Completes a combo: Infinite card draw.                    |
| Innkeeper's Talent           | Forgotten Ancient            | €7.67  | 0.41 | In 20% of decks, 25% of expensive ones, against 14% for Forgotten Ancient. Completes a combo: Target opponent loses the game.              |
| Birds of Paradise            | Expand the Sphere            | €6.99  | 0.38 | In 33% of decks, 60% of expensive ones, against 10% for Expand the Sphere.                                                                 |
| Flooded Strand               | Dreadship Reef               | €15.54 | 0.57 | In 35% of decks, 80% of expensive ones, against 7% for Dreadship Reef. Makes W and U.                                                      |
| Polluted Delta               | Reliquary Tower              | €19.07 | 0.57 | In 34% of decks, 80% of expensive ones, against 24% for Reliquary Tower. Makes U and B.                                                    |
| Flawless Maneuver            | Necrogen Rotpriest           | €7.55  | 0.32 | Cheap interaction.                                                                                                                         |
| Teferi, Who Slows the Sunset | Grateful Apparition          | €3.42  | 0.24 | In 9% of decks, 15% of expensive ones, against 18% for Grateful Apparition. Completes a combo: Infinite activations of most planeswalkers. |
| Vorinclex, Monstrous Raider  | Eerie Ultimatum              | €36.76 | 0.84 | In 42% of decks, 65% of expensive ones, against 9% for Eerie Ultimatum. Completes a combo: Target opponent loses the game.                 |
| Gemstone Mine                | Prairie Stream               | €2.27  | 0.22 | In 7% of expensive decks, against 13% for Prairie Stream. Makes W, U, B and G.                                                             |
| Three Visits                 | Crystalline Crawler          | €4.79  | 0.25 | In 25% of decks, 41% of expensive ones, against 11% for Crystalline Crawler.                                                               |
| Misty Rainforest             | Gavony Township              | €26.87 | 0.56 | In 35% of decks, 82% of expensive ones, against 9% for Gavony Township. Makes U and G.                                                     |
| Verdant Catacombs            | Woodland Cemetery            | €24.63 | 0.51 | In 34% of decks, 79% of expensive ones, against 13% for Woodland Cemetery. Makes B and G.                                                  |
| The Chain Veil               | Swiftfoot Boots              | €13.74 | 0.34 | In 14% of decks, 23% of expensive ones, against 18% for Swiftfoot Boots. Completes a combo: Infinite card draw.                            |
| Plaza of Heroes              | Hinterland Harbor            | €3.89  | 0.20 | In 7% of expensive decks, against 15% for Hinterland Harbor. Makes W, U, B and G.                                                          |
| Marsh Flats                  | Yavimaya Coast               | €25.84 | 0.50 | In 32% of decks, 78% of expensive ones, against 13% for Yavimaya Coast. Makes W and B.                                                     |
| Worldly Tutor                | Norn's Choirmaster           | €17.92 | 0.29 | Tutor. In 19% of expensive decks. Game Changer.                                                                                            |
| Doubling Season              | Phyrexian Swarmlord          | €20.26 | 0.28 | In 32% of decks, 50% of expensive ones, against 19% for Phyrexian Swarmlord.                                                               |
| Bloom Tender                 | Kodama's Reach               | €13.50 | 0.21 | In 22% of decks, 48% of expensive ones, against 19% for Kodama's Reach.                                                                    |
| Cyclonic Rift                | Vishgraz, the Doomhive       | €23.82 | 0.28 | Cheap interaction. In 25% of decks, 58% of expensive ones. Game Changer.                                                                   |
| Sylvan Library               | Ajani, Sleeper Agent         | €22.78 | 0.26 | Card engine. In 9% of decks, 27% of expensive ones.                                                                                        |
| Enlightened Tutor            | Tainted Observer             | €23.84 | 0.26 | Tutor. In 11% of decks, 34% of expensive ones. Game Changer.                                                                               |
| Zagoth Triome                | Arcane Sanctum               | €17.89 | 0.21 | In 37% of decks, 51% of expensive ones, against 27% for Arcane Sanctum. Makes U, B and G.                                                  |
| Deadly Rollick               | Contentious Plan             | €25.07 | 0.25 | Cheap interaction. In 16% of expensive decks.                                                                                              |
| Necropotence                 | Blightbelly Rat              | €26.80 | 0.23 | Card engine. Game Changer.                                                                                                                 |
| Indatha Triome               | Opulent Palace               | €15.95 | 0.16 | In 38% of decks, 49% of expensive ones, against 30% for Opulent Palace. Makes W, B and G.                                                  |
| Spara's Headquarters         | Sandsteppe Citadel           | €12.50 | 0.12 | In 36% of decks, 47% of expensive ones, against 31% for Sandsteppe Citadel. Makes W, U and G.                                              |
| Teferi's Protection          | Skithiryx, the Blight Dragon | €33.70 | 0.22 | Protects your board. In 23% of decks, 50% of expensive ones. Game Changer.                                                                 |
| Glistening Sphere            | Replicating Ring             | €10.95 | 0.10 | In 26% of decks, against 17% for Replicating Ring.                                                                                         |
| Prismatic Vista              | Canopy Vista                 | €30.71 | 0.18 | In 9% of expensive decks, against 18% for Canopy Vista. Makes W, U, B and G.                                                               |
| Rhystic Study                | Ixhel, Scion of Atraxa       | €37.32 | 0.21 | Card engine. In 28% of decks, 65% of expensive ones. Game Changer.                                                                         |
| Smothering Tithe             | Drown in Ichor               | €38.75 | 0.21 | Card engine. In 22% of decks, 49% of expensive ones. Game Changer.                                                                         |
| Gemstone Caverns             | Vault of Champions           | €39.52 | 0.18 | In 14% of expensive decks, against 17% for Vault of Champions. Makes W, U, B and G.                                                        |
| Vampiric Tutor               | Contagion Engine             | €40.57 | 0.18 | Tutor. In 15% of decks, 48% of expensive ones. Game Changer.                                                                               |
| Demonic Tutor                | Infectious Bite              | €43.20 | 0.17 | Tutor. In 23% of decks, 61% of expensive ones. Game Changer.                                                                               |

#### 2000 EUR: spent €1725.29, 74 cards bought, bracket 4

Why it stops: The next card worth buying, Tundra, costs €403.53; €217.71 is left.

Foundation buys (36, €263.94): Sol Ring €0.79, Arcane Signet €0.36, Astral Cornucopia €0.19, Everflowing Chalice €0.18, Vraska, Betrayal's Sting €4.56, Farewell €4.03, Vraska's Fall €0.26, Path to Exile €0.95, Ezuri, Stalker of Spheres €0.38, Narset, Parter of Veils €0.70, Mystic Remora €9.71, Cyclonic Rift €23.82, Mystical Tutor €10.89, Evolution Sage €2.14, Thrummingbird €0.13, Inexorable Tide €1.26, Counterspell €0.02, Bloated Contaminator €2.54, Ichor Rats €1.33, Dreamtide Whale €3.52, Doubling Season €20.26, Vorinclex, Monstrous Raider €36.76, Smothering Tithe €38.75, Contaminant Grafter €10.19, Command Tower €0.09, Exotic Orchard €0.17, Temple Garden €5.62, Breeding Pool €7.21, Overgrown Tomb €6.60, Hallowed Fountain €6.79, City of Brass €9.28, Godless Shrine €7.22, Watery Grave €7.77, Mana Confluence €25.93, Rejuvenating Springs €4.05, Sea of Clouds €9.49

Upgrades (38, €1461.35):

| Buy                          | Replaces                     | Price   | Gain | Why                                                                                                                                           |
| ---------------------------- | ---------------------------- | ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Reflecting Pool              | Nesting Grounds              | €4.73   | 0.73 | In 23% of decks, 40% of expensive ones, against 11% for Nesting Grounds. Makes W, U, B and G.                                                 |
| Windswept Heath              | The Seedcore                 | €10.31  | 0.75 | In 36% of decks, 79% of expensive ones, against 13% for The Seedcore. Makes W and G.                                                          |
| Carth the Lion               | Norn's Choirmaster           | €0.26   | 0.31 | In 14% of decks, 21% of expensive ones, against 19% for Norn's Choirmaster. Completes a combo: Infinite card draw.                            |
| Flooded Strand               | Dreadship Reef               | €15.54  | 0.68 | In 35% of decks, 80% of expensive ones, against 7% for Dreadship Reef. Makes W and U.                                                         |
| Birds of Paradise            | Expand the Sphere            | €6.99   | 0.44 | In 33% of decks, 60% of expensive ones, against 10% for Expand the Sphere.                                                                    |
| Innkeeper's Talent           | Forgotten Ancient            | €7.67   | 0.42 | In 20% of decks, 25% of expensive ones, against 14% for Forgotten Ancient. Completes a combo: Target opponent loses the game.                 |
| Polluted Delta               | Reliquary Tower              | €19.07  | 0.67 | In 34% of decks, 80% of expensive ones, against 24% for Reliquary Tower. Makes U and B.                                                       |
| Oath of Teferi               | Skithiryx, the Blight Dragon | €6.01   | 0.33 | In 19% of decks, 29% of expensive ones, against 25% for Skithiryx, the Blight Dragon. Completes a combo: Infinite turns.                      |
| Three Visits                 | Crystalline Crawler          | €4.79   | 0.29 | In 25% of decks, 41% of expensive ones, against 11% for Crystalline Crawler.                                                                  |
| Gemstone Mine                | Prairie Stream               | €2.27   | 0.23 | In 7% of expensive decks, against 13% for Prairie Stream. Makes W, U, B and G.                                                                |
| Teferi, Master of Time       | Blightbelly Rat              | €7.69   | 0.33 | In 17% of decks, 28% of expensive ones, against 24% for Blightbelly Rat. Completes a combo: Infinite turns.                                   |
| Misty Rainforest             | Gavony Township              | €26.87  | 0.67 | In 35% of decks, 82% of expensive ones, against 9% for Gavony Township. Makes U and G.                                                        |
| Teferi, Who Slows the Sunset | Vishgraz, the Doomhive       | €3.42   | 0.24 | In 9% of decks, 15% of expensive ones, against 20% for Vishgraz, the Doomhive. Completes a combo: Infinite activations of most planeswalkers. |
| Verdant Catacombs            | Woodland Cemetery            | €24.63  | 0.62 | In 34% of decks, 79% of expensive ones, against 13% for Woodland Cemetery. Makes B and G.                                                     |
| Flawless Maneuver            | Swiftfoot Boots              | €7.55   | 0.31 | Cheap interaction. Fills a protection gap.                                                                                                    |
| Marsh Flats                  | Yavimaya Coast               | €25.84  | 0.60 | In 32% of decks, 78% of expensive ones, against 13% for Yavimaya Coast. Makes W and B.                                                        |
| The Chain Veil               | Necrogen Rotpriest           | €13.74  | 0.37 | In 14% of decks, 23% of expensive ones, against 16% for Necrogen Rotpriest. Completes a combo: Infinite card draw.                            |
| Plaza of Heroes              | Hinterland Harbor            | €3.89   | 0.21 | In 7% of expensive decks, against 15% for Hinterland Harbor. Makes W, U, B and G.                                                             |
| Bloom Tender                 | Kodama's Reach               | €13.50  | 0.27 | In 22% of decks, 48% of expensive ones, against 19% for Kodama's Reach.                                                                       |
| Worldly Tutor                | Tainted Observer             | €17.92  | 0.26 | Tutor. In 19% of expensive decks. Game Changer.                                                                                               |
| Zagoth Triome                | Arcane Sanctum               | €17.89  | 0.24 | In 37% of decks, 51% of expensive ones, against 27% for Arcane Sanctum. Makes U, B and G.                                                     |
| Rhystic Study                | Ajani, Sleeper Agent         | €37.32  | 0.37 | Card engine. In 28% of decks, 65% of expensive ones. Game Changer.                                                                            |
| Spara's Headquarters         | Sandsteppe Citadel           | €12.50  | 0.14 | In 36% of decks, 47% of expensive ones, against 31% for Sandsteppe Citadel. Makes W, U and G.                                                 |
| Enlightened Tutor            | Drown in Ichor               | €23.84  | 0.21 | Tutor. In 11% of decks, 34% of expensive ones. Game Changer.                                                                                  |
| Noble Hierarch               | Replicating Ring             | €8.56   | 0.11 | In 14% of decks, 35% of expensive ones, against 17% for Replicating Ring.                                                                     |
| Sylvan Library               | Ixhel, Scion of Atraxa       | €22.78  | 0.18 | Card engine. In 9% of decks, 27% of expensive ones.                                                                                           |
| Deadly Rollick               | Contagion Engine             | €25.07  | 0.18 | Cheap interaction. In 16% of expensive decks.                                                                                                 |
| Prismatic Vista              | Canopy Vista                 | €30.71  | 0.20 | In 9% of expensive decks, against 18% for Canopy Vista. Makes W, U, B and G.                                                                  |
| Raffine's Tower              | Opulent Palace               | €12.41  | 0.11 | In 32% of decks, 42% of expensive ones, against 30% for Opulent Palace. Makes W, U and B.                                                     |
| Demonic Tutor                | Skrelv, Defector Mite        | €43.20  | 0.23 | Tutor. In 23% of decks, 61% of expensive ones. Game Changer.                                                                                  |
| Teferi's Protection          | Infectious Bite              | €33.70  | 0.18 | Protects your board. In 23% of decks, 50% of expensive ones. Game Changer.                                                                    |
| Gemstone Caverns             | Vault of Champions           | €39.52  | 0.20 | In 14% of expensive decks, against 17% for Vault of Champions. Makes W, U, B and G.                                                           |
| Necropotence                 | Experimental Augury          | €26.80  | 0.12 | Card engine. Game Changer.                                                                                                                    |
| Vampiric Tutor               | Metastatic Evangel           | €40.57  | 0.17 | Tutor. In 15% of decks, 48% of expensive ones. Game Changer.                                                                                  |
| Ichormoon Gauntlet           | Contentious Plan             | €21.62  | 0.10 | In 21% of decks, 33% of expensive ones, against 23% for Contentious Plan.                                                                     |
| Savannah                     | Undergrowth Stadium          | €265.46 | 0.62 | In 14% of decks, 96% of expensive ones, against 22% for Undergrowth Stadium. Makes W and G.                                                   |
| Scrubland                    | Morphic Pool                 | €279.97 | 0.59 | In 14% of decks, 94% of expensive ones, against 18% for Morphic Pool. Makes W and B.                                                          |
| Bayou                        | Bountiful Promenade          | €296.74 | 0.61 | In 14% of decks, 96% of expensive ones, against 22% for Bountiful Promenade. Makes B and G.                                                   |

#### 5000 EUR: spent €3709.52, 74 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €1242.33 stays unspent.

Foundation buys (39, €272.79): Sol Ring €0.79, Arcane Signet €0.36, Astral Cornucopia €0.19, Everflowing Chalice €0.18, Vraska, Betrayal's Sting €4.56, Farewell €4.03, Vraska's Fall €0.26, Path to Exile €0.95, Ezuri, Stalker of Spheres €0.38, Narset, Parter of Veils €0.70, Mystic Remora €9.71, Cyclonic Rift €23.82, Skrelv, Defector Mite €2.79, Mystical Tutor €10.89, Evolution Sage €2.14, Thrummingbird €0.13, Inexorable Tide €1.26, Counterspell €0.02, Bloated Contaminator €2.54, Ichor Rats €1.33, Dreamtide Whale €3.52, Doubling Season €20.26, Vorinclex, Monstrous Raider €36.76, Smothering Tithe €38.75, Contaminant Grafter €10.19, Experimental Augury €0.25, Command Tower €0.09, Exotic Orchard €0.17, Temple Garden €5.62, Breeding Pool €7.21, Overgrown Tomb €6.60, Hallowed Fountain €6.79, City of Brass €9.28, Godless Shrine €7.22, Watery Grave €7.77, Mana Confluence €25.93, Rejuvenating Springs €4.05, Bountiful Promenade €5.81, Sea of Clouds €9.49

Upgrades (35, €3436.73):

| Buy                  | Replaces                     | Price   | Gain | Why                                                                                                                            |
| -------------------- | ---------------------------- | ------- | ---- | ------------------------------------------------------------------------------------------------------------------------------ |
| Reflecting Pool      | Canopy Vista                 | €4.73   | 0.52 | In 23% of decks, 40% of expensive ones, against 18% for Canopy Vista. Makes W, U, B and G.                                     |
| Carth the Lion       | Vishgraz, the Doomhive       | €0.26   | 0.30 | In 14% of decks, 21% of expensive ones, against 20% for Vishgraz, the Doomhive. Completes a combo: Infinite card draw.         |
| Windswept Heath      | Hinterland Harbor            | €10.31  | 0.59 | In 36% of decks, 79% of expensive ones, against 15% for Hinterland Harbor. Makes W and G.                                      |
| Birds of Paradise    | Expand the Sphere            | €6.99   | 0.44 | In 33% of decks, 60% of expensive ones, against 10% for Expand the Sphere.                                                     |
| Flooded Strand       | Yavimaya Coast               | €15.54  | 0.62 | In 35% of decks, 80% of expensive ones, against 13% for Yavimaya Coast. Makes W and U.                                         |
| Innkeeper's Talent   | Necrogen Rotpriest           | €7.67   | 0.39 | In 20% of decks, 25% of expensive ones, against 16% for Necrogen Rotpriest. Completes a combo: Target opponent loses the game. |
| Polluted Delta       | Prairie Stream               | €19.07  | 0.62 | In 34% of decks, 80% of expensive ones, against 13% for Prairie Stream. Makes U and B.                                         |
| Flawless Maneuver    | Swiftfoot Boots              | €7.55   | 0.31 | Cheap interaction. Fills a protection gap.                                                                                     |
| Three Visits         | Kodama's Reach               | €4.79   | 0.22 | In 25% of decks, 41% of expensive ones, against 19% for Kodama's Reach.                                                        |
| Misty Rainforest     | Vault of Champions           | €26.87  | 0.54 | In 35% of decks, 82% of expensive ones, against 17% for Vault of Champions. Makes U and G.                                     |
| Bloom Tender         | Crystalline Crawler          | €13.50  | 0.34 | In 22% of decks, 48% of expensive ones, against 11% for Crystalline Crawler.                                                   |
| The Chain Veil       | Norn's Choirmaster           | €13.74  | 0.34 | In 14% of decks, 23% of expensive ones, against 19% for Norn's Choirmaster. Completes a combo: Infinite card draw.             |
| Verdant Catacombs    | Undergrowth Stadium          | €24.63  | 0.46 | In 34% of decks, 79% of expensive ones, against 22% for Undergrowth Stadium. Makes B and G.                                    |
| Marsh Flats          | Morphic Pool                 | €25.84  | 0.43 | In 32% of decks, 78% of expensive ones, against 18% for Morphic Pool. Makes W and B.                                           |
| Rhystic Study        | Forgotten Ancient            | €37.32  | 0.47 | Card engine. In 28% of decks, 65% of expensive ones. Game Changer.                                                             |
| Zagoth Triome        | Arcane Sanctum               | €17.89  | 0.24 | In 37% of decks, 51% of expensive ones, against 27% for Arcane Sanctum. Makes U, B and G.                                      |
| Deadly Rollick       | Ajani, Sleeper Agent         | €25.07  | 0.26 | Cheap interaction. In 16% of expensive decks.                                                                                  |
| Indatha Triome       | Opulent Palace               | €15.95  | 0.18 | In 38% of decks, 49% of expensive ones, against 30% for Opulent Palace. Makes W, B and G.                                      |
| Spara's Headquarters | Sandsteppe Citadel           | €12.50  | 0.14 | In 36% of decks, 47% of expensive ones, against 31% for Sandsteppe Citadel. Makes W, U and G.                                  |
| Teferi's Protection  | Tainted Observer             | €33.70  | 0.26 | Protects your board. In 23% of decks, 50% of expensive ones. Game Changer.                                                     |
| Sylvan Library       | Infectious Bite              | €22.78  | 0.17 | Card engine. In 9% of decks, 27% of expensive ones.                                                                            |
| Glistening Sphere    | Replicating Ring             | €10.95  | 0.10 | In 26% of decks, against 17% for Replicating Ring.                                                                             |
| Necropotence         | Metastatic Evangel           | €26.80  | 0.17 | Card engine. Game Changer.                                                                                                     |
| Force of Negation    | Blightbelly Rat              | €49.94  | 0.23 | Cheap interaction. In 20% of expensive decks.                                                                                  |
| Mana Drain           | Drown in Ichor               | €44.70  | 0.21 | Cheap interaction. In 16% of decks, 49% of expensive ones.                                                                     |
| Fierce Guardianship  | Contentious Plan             | €56.17  | 0.25 | Cheap interaction. In 14% of decks, 46% of expensive ones. Game Changer.                                                       |
| Force of Will        | Skithiryx, the Blight Dragon | €49.13  | 0.21 | Cheap interaction. In 26% of expensive decks. Game Changer.                                                                    |
| Savannah             | Reliquary Tower              | €265.46 | 0.82 | In 14% of decks, 96% of expensive ones, against 24% for Reliquary Tower. Makes W and G.                                        |
| Bayou                | Dreadship Reef               | €296.74 | 0.83 | In 14% of decks, 96% of expensive ones, against 7% for Dreadship Reef. Makes B and G.                                          |
| Scrubland            | Woodland Cemetery            | €279.97 | 0.76 | In 14% of decks, 94% of expensive ones, against 13% for Woodland Cemetery. Makes W and B.                                      |
| Mana Vault           | Contagion Engine             | €61.85  | 0.18 | Fast mana. In 19% of expensive decks. Game Changer.                                                                            |
| Tropical Island      | The Seedcore                 | €406.91 | 0.92 | In 14% of decks, 97% of expensive ones, against 13% for The Seedcore. Makes U and G.                                           |
| Tundra               | Gavony Township              | €403.53 | 0.81 | In 14% of decks, 96% of expensive ones, against 9% for Gavony Township. Makes W and U.                                         |
| Underground Sea      | Nesting Grounds              | €786.30 | 0.95 | In 14% of decks, 97% of expensive ones, against 11% for Nesting Grounds. Makes U and B.                                        |
| Grim Monolith        | Ixhel, Scion of Atraxa       | €351.58 | 0.18 | Fast mana. Game Changer.                                                                                                       |

### Zethi, Arcane Blademaster

The 0 EUR deck is built from a stand-in collection of 93 cards worth about €64 (a seeded random half of the 167 cards on the commander's EDHREC page that cost under 3 EUR; the page lists 240), plus basic lands. Bracket 2.

#### 50 EUR: spent €49.99, 25 cards bought, bracket 3

Why it stops: The next card worth buying, Thalakos Lowlands, costs €0.15; €0.01 is left.

Foundation buys (21, €49.17): Teferi's Protection €33.70, Arcane Signet €0.36, You Come to a River €0.12, Frantic Search €0.45, Consider €0.49, Talrand, Sky Summoner €0.26, Show of Confidence €0.13, Niblis of Frost €0.28, Lyse Hext €0.33, Case of the Ransacked Lab €0.40, Stirring Hopesinger €0.13, Leonin Lightscribe €0.40, Disenchant €0.05, Faithful Mending €0.23, Path to Exile €0.95, Shadow Rift €1.41, Command Tower €0.09, Deserted Beach €1.56, Exotic Orchard €0.17, Seachrome Coast €0.87, Hallowed Fountain €6.79

Upgrades (4, €0.82):

| Buy                      | Replaces                 | Price | Gain | Why                                                                                |
| ------------------------ | ------------------------ | ----- | ---- | ---------------------------------------------------------------------------------- |
| Curate                   | Wizards of Thay          | €0.09 | 0.29 | In 34% of decks, against 12% for Wizards of Thay. Strong synergy (+0.33).          |
| Stenn, Paranoid Partisan | Swarm Intelligence       | €0.18 | 0.25 | In 33% of decks, against 13% for Swarm Intelligence. Strong synergy (+0.31).       |
| Dramatic Reversal        | Deekah, Fractal Theorist | €0.46 | 0.24 | In 34% of decks, against 14% for Deekah, Fractal Theorist. Strong synergy (+0.27). |
| Cloudcrest Lake          | Island                   | €0.09 | 0.15 | Not on the commander's EDHREC page. Makes W and U.                                 |

#### 200 EUR: spent €191.83, 44 cards bought, bracket 4

Why it stops: The next card worth buying, Cyclonic Rift, costs €23.82; €8.17 is left.

Foundation buys (27, €81.82): Teferi's Protection €33.70, Arcane Signet €0.36, Thought Vessel €1.37, Path to Exile €0.95, You Come to a River €0.12, Frantic Search €0.45, Consider €0.49, Talrand, Sky Summoner €0.26, Show of Confidence €0.13, Niblis of Frost €0.28, Case of the Ransacked Lab €0.40, Lyse Hext €0.33, Shadow Rift €1.41, Leonin Lightscribe €0.40, Stirring Hopesinger €0.13, Faithful Mending €0.23, Disenchant €0.05, Snap €3.08, Command Tower €0.09, Deserted Beach €1.56, Exotic Orchard €0.17, Seachrome Coast €0.87, Hallowed Fountain €6.79, Nimbus Maze €5.13, Sea of Clouds €9.49, Hengegate Pathway // Mistgate Pathway €5.48, Floodfarm Verge €8.10

Upgrades (17, €110.01):

| Buy                        | Replaces                       | Price  | Gain | Why                                                                                                                                           |
| -------------------------- | ------------------------------ | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Dramatic Reversal          | Astral Steel                   | €0.46  | 0.47 | In 34% of decks, 43% of expensive ones, against 21% for Astral Steel. Completes a combo: Infinite magecraft triggers. Strong synergy (+0.27). |
| Reliquary Tower            | Island                         | €1.53  | 0.50 | In 50% of decks.                                                                                                                              |
| Hullbreaker Horror         | Swarm Intelligence             | €5.34  | 0.53 | In 32% of decks, against 13% for Swarm Intelligence. Completes a combo: Infinite colorless mana. Strong synergy (+0.24).                      |
| Baral, Chief of Compliance | Deekah, Fractal Theorist       | €2.32  | 0.35 | In 41% of decks, against 14% for Deekah, Fractal Theorist. Strong synergy (+0.38).                                                            |
| Fabled Passage             | Island                         | €0.70  | 0.29 | In 12% of decks, 18% of expensive ones. Makes W and U.                                                                                        |
| Archmage of Runes          | Silundi Vision // Silundi Isle | €3.58  | 0.34 | In 40% of decks, against 14% for Silundi Vision // Silundi Isle. Strong synergy (+0.38).                                                      |
| Flooded Strand             | Island                         | €15.54 | 0.60 | In 35% of decks, 81% of expensive ones. Makes W and U.                                                                                        |
| Turbulent Shore            | Island                         | €2.48  | 0.28 | In 13% of decks. Makes W and U.                                                                                                               |
| Nexus of Fate              | Turnabout                      | €4.68  | 0.33 | In 17% of decks, 34% of expensive ones, against 17% for Turnabout. Completes a combo: Infinite turns.                                         |
| Command Beacon             | Federation Outpost             | €3.53  | 0.22 | In 18% of decks, 26% of expensive ones, against 2% for Federation Outpost.                                                                    |
| Mystical Tutor             | Geralf, the Fleshwright        | €10.89 | 0.34 | Tutor. In 41% of decks, 72% of expensive ones. Strong synergy (+0.28). Game Changer.                                                          |
| Isochron Scepter           | Mindsplice Apparatus           | €5.41  | 0.23 | In 13% of decks, 30% of expensive ones, against 19% for Mindsplice Apparatus. Completes a combo: Infinite turns.                              |
| Farewell                   | Single Combat                  | €4.03  | 0.18 | Game Changer. In 10% of decks, 16% of expensive ones. Fills a wipe gap.                                                                       |
| Sanctum of Eternity        | Ni'Var Science Academy         | €6.63  | 0.20 | In 18% of decks, against 3% for Ni'Var Science Academy.                                                                                       |
| Grand Arbiter Augustin IV  | Jace's Sanctum                 | €11.50 | 0.22 | Game Changer. In 24% of decks, 40% of expensive ones.                                                                                         |
| Flawless Maneuver          | Kykar, Zephyr Awakener         | €7.55  | 0.12 | Cheap interaction. In 31% of decks, 51% of expensive ones. Strong synergy (+0.24).                                                            |
| Enlightened Tutor          | Solve the Equation             | €23.84 | 0.20 | Tutor. In 16% of decks, 48% of expensive ones. Game Changer.                                                                                  |

#### 500 EUR: spent €470.52, 48 cards bought, bracket 4

Why it stops: The next card worth buying, Tundra, costs €403.53; €29.35 is left.

Foundation buys (28, €89.30): Teferi's Protection €33.70, Arcane Signet €0.36, Thought Vessel €1.37, Snap €3.08, Path to Exile €0.95, You Come to a River €0.12, Frantic Search €0.45, Consider €0.49, Shadow Rift €1.41, Talrand, Sky Summoner €0.26, Show of Confidence €0.13, Niblis of Frost €0.28, Case of the Ransacked Lab €0.40, Lyse Hext €0.33, Archmage of Runes €3.58, Leonin Lightscribe €0.40, Faithful Mending €0.23, Disenchant €0.05, Farewell €4.03, Command Tower €0.09, Deserted Beach €1.56, Hallowed Fountain €6.79, Exotic Orchard €0.17, Nimbus Maze €5.13, Sea of Clouds €9.49, Seachrome Coast €0.87, Hengegate Pathway // Mistgate Pathway €5.48, Floodfarm Verge €8.10

Upgrades (20, €381.22):

| Buy                        | Replaces                       | Price   | Gain | Why                                                                                                                                           |
| -------------------------- | ------------------------------ | ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Dramatic Reversal          | Astral Steel                   | €0.46   | 0.49 | In 34% of decks, 43% of expensive ones, against 21% for Astral Steel. Completes a combo: Infinite magecraft triggers. Strong synergy (+0.27). |
| Reliquary Tower            | Island                         | €1.53   | 0.50 | In 50% of decks.                                                                                                                              |
| Fabled Passage             | Island                         | €0.70   | 0.30 | In 12% of decks, 18% of expensive ones. Makes W and U.                                                                                        |
| Flooded Strand             | Island                         | €15.54  | 0.72 | In 35% of decks, 81% of expensive ones. Makes W and U.                                                                                        |
| Nexus of Fate              | Geralf, the Fleshwright        | €4.68   | 0.38 | In 17% of decks, 34% of expensive ones, against 17% for Geralf, the Fleshwright. Completes a combo: Infinite turns.                           |
| Baral, Chief of Compliance | Turnabout                      | €2.32   | 0.32 | In 41% of decks, against 17% for Turnabout. Strong synergy (+0.38).                                                                           |
| Hullbreaker Horror         | Single Combat                  | €5.34   | 0.38 | In 32% of decks, against 25% for Single Combat. Completes a combo: Infinite colorless mana. Strong synergy (+0.24).                           |
| Turbulent Shore            | Island                         | €2.48   | 0.28 | In 13% of decks. Makes W and U.                                                                                                               |
| Mystical Tutor             | Silundi Vision // Silundi Isle | €10.89  | 0.46 | Tutor. In 41% of decks, 72% of expensive ones. Strong synergy (+0.28). Game Changer.                                                          |
| Isochron Scepter           | Mindsplice Apparatus           | €5.41   | 0.28 | In 13% of decks, 30% of expensive ones, against 19% for Mindsplice Apparatus. Completes a combo: Infinite turns.                              |
| Command Beacon             | Ni'Var Science Academy         | €3.53   | 0.23 | In 18% of decks, 26% of expensive ones, against 3% for Ni'Var Science Academy.                                                                |
| Otawara, Soaring City      | Federation Outpost             | €25.00  | 0.37 | In 21% of decks, 59% of expensive ones, against 2% for Federation Outpost.                                                                    |
| Grand Arbiter Augustin IV  | Jace's Sanctum                 | €11.50  | 0.22 | Game Changer. In 24% of decks, 40% of expensive ones.                                                                                         |
| Flawless Maneuver          | Kykar, Zephyr Awakener         | €7.55   | 0.12 | Cheap interaction. In 31% of decks, 51% of expensive ones. Strong synergy (+0.24).                                                            |
| Cyclonic Rift              | Run Away Together              | €23.82  | 0.20 | Cheap interaction. In 35% of decks, 71% of expensive ones. Game Changer.                                                                      |
| Enlightened Tutor          | Solve the Equation             | €23.84  | 0.19 | Tutor. In 16% of decks, 48% of expensive ones. Game Changer.                                                                                  |
| Smothering Tithe           | Stirring Hopesinger            | €38.75  | 0.17 | Card engine. In 21% of decks, 57% of expensive ones. Game Changer.                                                                            |
| Ancient Tomb               | Path of Ancestry               | €104.05 | 0.30 | Fast mana. In 26% of expensive decks. Game Changer.                                                                                           |
| Mana Drain                 | Thunderclap Drake              | €44.70  | 0.13 | Cheap interaction. In 15% of decks, 56% of expensive ones.                                                                                    |
| Force of Will              | Pongify                        | €49.13  | 0.10 | Cheap interaction. In 39% of expensive decks. Game Changer.                                                                                   |

#### 1000 EUR: spent €982.99, 49 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €16.88 stays unspent.

Foundation buys (30, €106.14): Teferi's Protection €33.70, Arcane Signet €0.36, Thought Vessel €1.37, Snap €3.08, Path to Exile €0.95, You Come to a River €0.12, Frantic Search €0.45, Consider €0.49, Shadow Rift €1.41, Talrand, Sky Summoner €0.26, Show of Confidence €0.13, Case of the Ransacked Lab €0.40, Niblis of Frost €0.28, Lyse Hext €0.33, Archmage of Runes €3.58, Leonin Lightscribe €0.40, Farewell €4.03, Faithful Mending €0.23, Grand Arbiter Augustin IV €11.50, Disenchant €0.05, Hullbreaker Horror €5.34, Command Tower €0.09, Deserted Beach €1.56, Hallowed Fountain €6.79, Sea of Clouds €9.49, Nimbus Maze €5.13, Exotic Orchard €0.17, Seachrome Coast €0.87, Hengegate Pathway // Mistgate Pathway €5.48, Floodfarm Verge €8.10

Upgrades (19, €876.85):

| Buy                        | Replaces                | Price   | Gain | Why                                                                                                                                             |
| -------------------------- | ----------------------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Dramatic Reversal          | Jace's Sanctum          | €0.46   | 0.50 | In 34% of decks, 43% of expensive ones, against 22% for Jace's Sanctum. Completes a combo: Infinite magecraft triggers. Strong synergy (+0.27). |
| Reliquary Tower            | Island                  | €1.53   | 0.50 | In 50% of decks.                                                                                                                                |
| Flooded Strand             | Island                  | €15.54  | 0.82 | In 35% of decks, 81% of expensive ones. Makes W and U.                                                                                          |
| Fabled Passage             | Ni'Var Science Academy  | €0.70   | 0.28 | In 12% of decks, 18% of expensive ones, against 3% for Ni'Var Science Academy. Makes W and U.                                                   |
| Nexus of Fate              | Mindsplice Apparatus    | €4.68   | 0.38 | In 17% of decks, 34% of expensive ones, against 19% for Mindsplice Apparatus. Completes a combo: Infinite turns.                                |
| Mystical Tutor             | Turnabout               | €10.89  | 0.48 | Tutor. In 41% of decks, 72% of expensive ones. Strong synergy (+0.28). Game Changer.                                                            |
| Isochron Scepter           | Astral Steel            | €5.41   | 0.30 | In 13% of decks, 30% of expensive ones, against 21% for Astral Steel. Completes a combo: Infinite turns.                                        |
| Baral, Chief of Compliance | Solve the Equation      | €2.32   | 0.23 | In 41% of decks, 43% of expensive ones, against 24% for Solve the Equation. Strong synergy (+0.38).                                             |
| Otawara, Soaring City      | Island                  | €25.00  | 0.47 | In 21% of decks, 59% of expensive ones.                                                                                                         |
| Cyclonic Rift              | Single Combat           | €23.82  | 0.31 | Cheap interaction. In 35% of decks, 71% of expensive ones. Game Changer.                                                                        |
| Mana Vault                 | Geralf, the Fleshwright | €61.85  | 0.59 | Fast mana. In 17% of expensive decks. Completes a combo: Infinite colorless mana. Game Changer.                                                 |
| Akroma's Will              | Kykar, Zephyr Awakener  | €16.56  | 0.14 | In 36% of decks, 47% of expensive ones, against 30% for Kykar, Zephyr Awakener. Strong synergy (+0.3).                                          |
| Enlightened Tutor          | Stirring Hopesinger     | €23.84  | 0.17 | Tutor. In 16% of decks, 48% of expensive ones. Game Changer.                                                                                    |
| Prismatic Vista            | Path of Ancestry        | €30.71  | 0.18 | In 7% of decks, 32% of expensive ones, against 7% for Path of Ancestry. Makes W and U.                                                          |
| Ancient Tomb               | Federation Outpost      | €104.05 | 0.48 | Fast mana. In 26% of expensive decks. Game Changer.                                                                                             |
| Mox Amber                  | Bender's Waterskin      | €62.51  | 0.28 | In 19% of expensive decks, against 13% for Bender's Waterskin. Completes a combo: Infinite creature ETB.                                        |
| Smothering Tithe           | Thunderclap Drake       | €38.75  | 0.13 | Card engine. In 21% of decks, 57% of expensive ones. Game Changer.                                                                              |
| Mana Drain                 | Pongify                 | €44.70  | 0.10 | Cheap interaction. In 15% of decks, 56% of expensive ones.                                                                                      |
| Tundra                     | Island                  | €403.53 | 0.79 | In 14% of decks, 89% of expensive ones. Makes W and U.                                                                                          |

#### 2000 EUR: spent €1012.29, 50 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €987.58 stays unspent.

Foundation buys (31, €113.69): Teferi's Protection €33.70, Arcane Signet €0.36, Thought Vessel €1.37, Snap €3.08, Path to Exile €0.95, You Come to a River €0.12, Frantic Search €0.45, Consider €0.49, Shadow Rift €1.41, Talrand, Sky Summoner €0.26, Show of Confidence €0.13, Leonin Lightscribe €0.40, Case of the Ransacked Lab €0.40, Niblis of Frost €0.28, Lyse Hext €0.33, Archmage of Runes €3.58, Flawless Maneuver €7.55, Farewell €4.03, Grand Arbiter Augustin IV €11.50, Hullbreaker Horror €5.34, Faithful Mending €0.23, Disenchant €0.05, Command Tower €0.09, Deserted Beach €1.56, Hallowed Fountain €6.79, Sea of Clouds €9.49, Nimbus Maze €5.13, Exotic Orchard €0.17, Floodfarm Verge €8.10, Hengegate Pathway // Mistgate Pathway €5.48, Seachrome Coast €0.87

Upgrades (19, €898.60):

| Buy                        | Replaces                | Price   | Gain | Why                                                                                                                                             |
| -------------------------- | ----------------------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Dramatic Reversal          | Jace's Sanctum          | €0.46   | 0.52 | In 34% of decks, 43% of expensive ones, against 22% for Jace's Sanctum. Completes a combo: Infinite magecraft triggers. Strong synergy (+0.27). |
| Reliquary Tower            | Island                  | €1.53   | 0.50 | In 50% of decks.                                                                                                                                |
| Flooded Strand             | Island                  | €15.54  | 0.91 | In 35% of decks, 81% of expensive ones. Makes W and U.                                                                                          |
| Nexus of Fate              | Mindsplice Apparatus    | €4.68   | 0.42 | In 17% of decks, 34% of expensive ones, against 19% for Mindsplice Apparatus. Completes a combo: Infinite turns.                                |
| Mystical Tutor             | Turnabout               | €10.89  | 0.54 | Tutor. In 41% of decks, 72% of expensive ones. Strong synergy (+0.28). Game Changer.                                                            |
| Isochron Scepter           | Astral Steel            | €5.41   | 0.33 | In 13% of decks, 30% of expensive ones, against 21% for Astral Steel. Completes a combo: Infinite turns.                                        |
| Baral, Chief of Compliance | Solve the Equation      | €2.32   | 0.22 | In 41% of decks, 43% of expensive ones, against 24% for Solve the Equation. Strong synergy (+0.38).                                             |
| Otawara, Soaring City      | Island                  | €25.00  | 0.54 | In 21% of decks, 59% of expensive ones.                                                                                                         |
| Cyclonic Rift              | Single Combat           | €23.82  | 0.39 | Cheap interaction. In 35% of decks, 71% of expensive ones. Game Changer.                                                                        |
| Prismatic Vista            | Federation Outpost      | €30.71  | 0.42 | In 7% of decks, 32% of expensive ones, against 2% for Federation Outpost. Makes W and U.                                                        |
| Mana Vault                 | Geralf, the Fleshwright | €61.85  | 0.59 | Fast mana. In 17% of expensive decks. Completes a combo: Infinite colorless mana. Game Changer.                                                 |
| Akroma's Will              | Kykar, Zephyr Awakener  | €16.56  | 0.16 | In 36% of decks, 47% of expensive ones, against 30% for Kykar, Zephyr Awakener. Strong synergy (+0.3).                                          |
| Polluted Delta             | Path of Ancestry        | €19.07  | 0.14 | In 7% of decks, 38% of expensive ones, against 7% for Path of Ancestry.                                                                         |
| Aetherflux Reservoir       | Pongify                 | €15.75  | 0.12 | In 32% of decks, 45% of expensive ones, against 33% for Pongify. Strong synergy (+0.26).                                                        |
| Mox Amber                  | Bender's Waterskin      | €62.51  | 0.32 | In 19% of expensive decks, against 13% for Bender's Waterskin. Completes a combo: Infinite creature ETB.                                        |
| Ancient Tomb               | Ni'Var Science Academy  | €104.05 | 0.47 | Fast mana. In 26% of expensive decks. Game Changer.                                                                                             |
| Smothering Tithe           | Thunderclap Drake       | €38.75  | 0.15 | Card engine. In 21% of decks, 57% of expensive ones. Game Changer.                                                                              |
| Fierce Guardianship        | Stirring Hopesinger     | €56.17  | 0.20 | Cheap interaction. In 16% of decks, 58% of expensive ones. Game Changer.                                                                        |
| Tundra                     | Island                  | €403.53 | 0.94 | In 14% of decks, 89% of expensive ones. Makes W and U.                                                                                          |

#### 5000 EUR: spent €1012.29, 50 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €3987.58 stays unspent.

Foundation buys (31, €113.69): Teferi's Protection €33.70, Arcane Signet €0.36, Thought Vessel €1.37, Snap €3.08, Path to Exile €0.95, You Come to a River €0.12, Frantic Search €0.45, Consider €0.49, Shadow Rift €1.41, Talrand, Sky Summoner €0.26, Show of Confidence €0.13, Leonin Lightscribe €0.40, Case of the Ransacked Lab €0.40, Niblis of Frost €0.28, Lyse Hext €0.33, Archmage of Runes €3.58, Flawless Maneuver €7.55, Farewell €4.03, Grand Arbiter Augustin IV €11.50, Hullbreaker Horror €5.34, Faithful Mending €0.23, Disenchant €0.05, Command Tower €0.09, Deserted Beach €1.56, Hallowed Fountain €6.79, Sea of Clouds €9.49, Nimbus Maze €5.13, Exotic Orchard €0.17, Floodfarm Verge €8.10, Hengegate Pathway // Mistgate Pathway €5.48, Seachrome Coast €0.87

Upgrades (19, €898.60):

| Buy                        | Replaces                | Price   | Gain | Why                                                                                                                                             |
| -------------------------- | ----------------------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Dramatic Reversal          | Jace's Sanctum          | €0.46   | 0.52 | In 34% of decks, 43% of expensive ones, against 22% for Jace's Sanctum. Completes a combo: Infinite magecraft triggers. Strong synergy (+0.27). |
| Reliquary Tower            | Island                  | €1.53   | 0.50 | In 50% of decks.                                                                                                                                |
| Flooded Strand             | Island                  | €15.54  | 0.91 | In 35% of decks, 81% of expensive ones. Makes W and U.                                                                                          |
| Nexus of Fate              | Mindsplice Apparatus    | €4.68   | 0.42 | In 17% of decks, 34% of expensive ones, against 19% for Mindsplice Apparatus. Completes a combo: Infinite turns.                                |
| Mystical Tutor             | Turnabout               | €10.89  | 0.54 | Tutor. In 41% of decks, 72% of expensive ones. Strong synergy (+0.28). Game Changer.                                                            |
| Isochron Scepter           | Astral Steel            | €5.41   | 0.33 | In 13% of decks, 30% of expensive ones, against 21% for Astral Steel. Completes a combo: Infinite turns.                                        |
| Baral, Chief of Compliance | Solve the Equation      | €2.32   | 0.22 | In 41% of decks, 43% of expensive ones, against 24% for Solve the Equation. Strong synergy (+0.38).                                             |
| Otawara, Soaring City      | Island                  | €25.00  | 0.54 | In 21% of decks, 59% of expensive ones.                                                                                                         |
| Cyclonic Rift              | Single Combat           | €23.82  | 0.39 | Cheap interaction. In 35% of decks, 71% of expensive ones. Game Changer.                                                                        |
| Prismatic Vista            | Federation Outpost      | €30.71  | 0.42 | In 7% of decks, 32% of expensive ones, against 2% for Federation Outpost. Makes W and U.                                                        |
| Mana Vault                 | Geralf, the Fleshwright | €61.85  | 0.59 | Fast mana. In 17% of expensive decks. Completes a combo: Infinite colorless mana. Game Changer.                                                 |
| Akroma's Will              | Kykar, Zephyr Awakener  | €16.56  | 0.16 | In 36% of decks, 47% of expensive ones, against 30% for Kykar, Zephyr Awakener. Strong synergy (+0.3).                                          |
| Polluted Delta             | Path of Ancestry        | €19.07  | 0.14 | In 7% of decks, 38% of expensive ones, against 7% for Path of Ancestry.                                                                         |
| Aetherflux Reservoir       | Pongify                 | €15.75  | 0.12 | In 32% of decks, 45% of expensive ones, against 33% for Pongify. Strong synergy (+0.26).                                                        |
| Mox Amber                  | Bender's Waterskin      | €62.51  | 0.32 | In 19% of expensive decks, against 13% for Bender's Waterskin. Completes a combo: Infinite creature ETB.                                        |
| Ancient Tomb               | Ni'Var Science Academy  | €104.05 | 0.47 | Fast mana. In 26% of expensive decks. Game Changer.                                                                                             |
| Smothering Tithe           | Thunderclap Drake       | €38.75  | 0.15 | Card engine. In 21% of decks, 57% of expensive ones. Game Changer.                                                                              |
| Fierce Guardianship        | Stirring Hopesinger     | €56.17  | 0.20 | Cheap interaction. In 16% of decks, 58% of expensive ones. Game Changer.                                                                        |
| Tundra                     | Island                  | €403.53 | 0.94 | In 14% of decks, 89% of expensive ones. Makes W and U.                                                                                          |

### The Ur-Dragon

The 0 EUR deck is built from a stand-in collection of 59 cards worth about €53 (a seeded random half of the 125 cards on the commander's EDHREC page that cost under 3 EUR; the page lists 244), plus basic lands. Bracket 2.

#### 50 EUR: spent €49.80, 50 cards bought, bracket 2

Why it stops: The next card worth buying, Dromoka, the Eternal, costs €0.22; €0.20 is left.

Foundation buys (31, €45.81): Arcane Signet €0.36, Dragon's Hoard €0.35, Farseek €0.63, Chromatic Lantern €0.44, Dragon Tempest €1.95, Scourge of Valkas €1.92, Korlessa, Scale Singer €0.21, Temur Ascendancy €2.65, Commander's Sphere €0.10, Call the Spirit Dragons €1.32, Lightning Greaves €2.90, Lathliss, Dragon Queen €0.37, Atarka, World Render €0.56, Dragonlord's Servant €0.19, Sarkhan, Soul Aflame €0.99, Cultivate €0.33, Dragonstorm Globe €0.09, Fellwar Stone €0.76, Dragonlord Dromoka €2.46, Thrakkus the Butcher €0.26, Desolation of Smaug €0.42, Miirym, Sentinel Wyrm €5.02, Scalelord Reckoner €1.20, Hellkite Courser €4.40, Assassin's Trophy €1.39, Dracogenesis €4.24, Ojutai, Soul of Winter €0.30, Morophon, the Boundless €4.03, Command Tower €0.09, Exotic Orchard €0.17, Stomping Ground €5.71

Upgrades (19, €3.99):

| Buy                 | Replaces            | Price | Gain | Why                                                                          |
| ------------------- | ------------------- | ----- | ---- | ---------------------------------------------------------------------------- |
| Unclaimed Territory | Forest              | €0.27 | 0.32 | In 28% of decks.                                                             |
| Darigaaz's Caldera  | Forest              | €0.18 | 0.30 | Not on the commander's EDHREC page. Makes B, R and G.                        |
| Dromar's Cavern     | Forest              | €0.18 | 0.30 | Not on the commander's EDHREC page. Makes W, U and B.                        |
| Treva's Ruins       | Forest              | €0.19 | 0.30 | Not on the commander's EDHREC page. Makes W, U and G.                        |
| Rith's Grove        | Forest              | €0.21 | 0.30 | Not on the commander's EDHREC page. Makes W, R and G.                        |
| Crosis's Catacombs  | Island              | €0.25 | 0.30 | Not on the commander's EDHREC page. Makes U, B and R.                        |
| Savage Ventmaw      | Broodcaller Scourge | €0.40 | 0.25 | In 34% of decks, against 14% for Broodcaller Scourge. Strong synergy (+0.3). |
| Cloudcrest Lake     | Island              | €0.09 | 0.15 | Not on the commander's EDHREC page. Makes W and U.                           |
| Pinecrest Ridge     | Island              | €0.10 | 0.15 | Not on the commander's EDHREC page. Makes R and G.                           |
| Canopy Vista        | Mountain            | €0.11 | 0.15 | Not on the commander's EDHREC page. Makes W and G.                           |
| Vineglimmer Snarl   | Mountain            | €0.13 | 0.15 | Not on the commander's EDHREC page. Makes U and G.                           |
| Kodama's Reach      | Firdoch Core        | €0.80 | 0.16 | In 31% of decks, against 15% for Firdoch Core.                               |
| Tranquil Garden     | Mountain            | €0.14 | 0.15 | Not on the commander's EDHREC page. Makes W and G.                           |
| Prairie Stream      | Mountain            | €0.15 | 0.15 | Not on the commander's EDHREC page. Makes W and U.                           |
| Thalakos Lowlands   | Mountain            | €0.15 | 0.15 | Not on the commander's EDHREC page. Makes W and U.                           |
| Waterveil Cavern    | Mountain            | €0.15 | 0.15 | Not on the commander's EDHREC page. Makes U and B.                           |
| Foreboding Ruins    | Mountain            | €0.16 | 0.15 | Not on the commander's EDHREC page. Makes B and R.                           |
| Fortified Village   | Mountain            | €0.16 | 0.15 | Not on the commander's EDHREC page. Makes W and G.                           |
| Port Town           | Mountain            | €0.17 | 0.15 | Not on the commander's EDHREC page. Makes W and U.                           |

#### 200 EUR: spent €199.24, 55 cards bought, bracket 3

Why it stops: The next card worth buying, Kodama's Reach, costs €0.80; €0.34 is left.

Foundation buys (44, €147.27): Arcane Signet €0.36, Dragon's Hoard €0.35, Farseek €0.63, Chromatic Lantern €0.44, Savage Ventmaw €0.40, Dragon Tempest €1.95, Scourge of Valkas €1.92, Scalelord Reckoner €1.20, Temur Ascendancy €2.65, Korlessa, Scale Singer €0.21, Zurgo and Ojutai €0.70, Commander's Sphere €0.10, Call the Spirit Dragons €1.32, Scion of Draco €3.80, Lathliss, Dragon Queen €0.37, Atarka, World Render €0.56, Dragonlord's Servant €0.19, Sarkhan, Soul Aflame €0.99, Dragonlord Dromoka €2.46, Cultivate €0.33, Dragonstorm Globe €0.09, Fellwar Stone €0.76, Scaled Nurturer €0.25, Miirym, Sentinel Wyrm €5.02, Lightning Greaves €2.90, Hellkite Courser €4.40, Dracogenesis €4.24, Morophon, the Boundless €4.03, Thrakkus the Butcher €0.26, Roiling Dragonstorm €0.06, Command Tower €0.09, Exotic Orchard €0.17, Stomping Ground €5.71, City of Brass €9.28, Temple Garden €5.62, Overgrown Tomb €6.60, Steam Vents €7.36, Breeding Pool €7.21, Blood Crypt €7.41, Sacred Foundry €7.17, Hallowed Fountain €6.79, Watery Grave €7.77, Godless Shrine €7.22, Mana Confluence €25.93

Upgrades (11, €51.97):

| Buy                 | Replaces            | Price  | Gain | Why                                                                                              |
| ------------------- | ------------------- | ------ | ---- | ------------------------------------------------------------------------------------------------ |
| Reflecting Pool     | Forest              | €4.73  | 0.97 | In 31% of decks, 42% of expensive ones. Makes W, U, B, R and G.                                  |
| Forbidden Orchard   | Island              | €5.83  | 0.64 | In 20% of expensive decks. Makes W, U, B, R and G.                                               |
| Utvara Hellkite     | Dragon's Fire       | €5.49  | 0.59 | In 51% of decks, against 5% for Dragon's Fire. Strong synergy (+0.46).                           |
| Rhythm of the Wild  | Maskwood Nexus      | €3.57  | 0.45 | In 41% of decks, 54% of expensive ones, against 8% for Maskwood Nexus. Strong synergy (+0.31).   |
| Goldspan Dragon     | Frostcliff Siege    | €9.56  | 0.63 | In 54% of decks, 78% of expensive ones, against 9% for Frostcliff Siege. Strong synergy (+0.49). |
| Unclaimed Territory | Forest              | €0.27  | 0.32 | In 28% of decks.                                                                                 |
| Darigaaz's Caldera  | Mountain            | €0.18  | 0.30 | Not on the commander's EDHREC page. Makes B, R and G.                                            |
| Dromar's Cavern     | Mountain            | €0.18  | 0.30 | Not on the commander's EDHREC page. Makes W, U and B.                                            |
| Treva's Ruins       | Mountain            | €0.19  | 0.30 | Not on the commander's EDHREC page. Makes W, U and G.                                            |
| Tiamat              | Steel Hellkite      | €17.94 | 0.72 | In 68% of decks, 80% of expensive ones, against 13% for Steel Hellkite. Strong synergy (+0.62).  |
| Farewell            | Desolation of Smaug | €4.03  | 0.35 | Game Changer. In 6% of decks.                                                                    |

#### 500 EUR: spent €491.44, 66 cards bought, bracket 3

Why it stops: The next card worth buying, Flawless Maneuver, costs €7.55; €7.26 is left.

Foundation buys (49, €200.20): Arcane Signet €0.36, Dragon's Hoard €0.35, Farseek €0.63, Chromatic Lantern €0.44, Savage Ventmaw €0.40, Dragon Tempest €1.95, Scourge of Valkas €1.92, Scalelord Reckoner €1.20, Temur Ascendancy €2.65, Korlessa, Scale Singer €0.21, Zurgo and Ojutai €0.70, Mystic Remora €9.71, Call the Spirit Dragons €1.32, Scion of Draco €3.80, Lathliss, Dragon Queen €0.37, Atarka, World Render €0.56, Miirym, Sentinel Wyrm €5.02, Dragonlord's Servant €0.19, Sarkhan, Soul Aflame €0.99, Dracogenesis €4.24, Cultivate €0.33, Rhythm of the Wild €3.57, Dragonlord Dromoka €2.46, Kodama's Reach €0.80, Dragonstorm Globe €0.09, Fellwar Stone €0.76, Mox Jasper €7.92, Hellkite Courser €4.40, Three Visits €4.79, Morophon, the Boundless €4.03, Lightning Greaves €2.90, Utvara Hellkite €5.49, Heroic Intervention €7.73, Goldspan Dragon €9.56, Farewell €4.03, Command Tower €0.09, Exotic Orchard €0.17, Stomping Ground €5.71, City of Brass €9.28, Temple Garden €5.62, Steam Vents €7.36, Overgrown Tomb €6.60, Breeding Pool €7.21, Blood Crypt €7.41, Sacred Foundry €7.17, Hallowed Fountain €6.79, Watery Grave €7.77, Godless Shrine €7.22, Mana Confluence €25.93

Upgrades (17, €291.24):

| Buy                       | Replaces                        | Price  | Gain | Why                                                                                                                                        |
| ------------------------- | ------------------------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Reflecting Pool           | Forest                          | €4.73  | 1.01 | In 31% of decks, 42% of expensive ones. Makes W, U, B, R and G.                                                                            |
| Forbidden Orchard         | Forest                          | €5.83  | 0.70 | In 20% of expensive decks. Makes W, U, B, R and G.                                                                                         |
| Windswept Heath           | Forest                          | €10.31 | 0.73 | In 36% of decks, 75% of expensive ones. Makes W and G.                                                                                     |
| Terror of the Peaks       | Maskwood Nexus                  | €25.46 | 1.11 | In 60% of decks, 86% of expensive ones, against 8% for Maskwood Nexus. Completes a combo: Infinite creature LTB. Strong synergy (+0.54).   |
| Wooded Foothills          | Island                          | €16.92 | 0.79 | In 40% of decks, 79% of expensive ones. Makes R and G.                                                                                     |
| Bloodstained Mire         | Mountain                        | €17.87 | 0.76 | In 35% of decks, 76% of expensive ones. Makes B and R.                                                                                     |
| Flooded Strand            | Mountain                        | €15.54 | 0.68 | In 30% of decks, 71% of expensive ones. Makes W and U.                                                                                     |
| Tiamat                    | Karrthus, Tyrant of Jund        | €17.94 | 0.74 | In 68% of decks, 80% of expensive ones, against 15% for Karrthus, Tyrant of Jund. Strong synergy (+0.62).                                  |
| Klauth, Unrivaled Ancient | Firdoch Core                    | €13.49 | 0.45 | In 41% of decks, 62% of expensive ones, against 15% for Firdoch Core. Strong synergy (+0.37).                                              |
| Birds of Paradise         | Skyshroud Claim                 | €6.99  | 0.31 | In 38% of decks, 67% of expensive ones, against 19% for Skyshroud Claim.                                                                   |
| Old Gnawbone              | Fist of Suns                    | €45.25 | 0.99 | In 57% of decks, 89% of expensive ones, against 16% for Fist of Suns. Completes a combo: Infinite artifact ETB. Strong synergy (+0.5).     |
| Ancient Gold Dragon       | Crucible of Fire                | €27.40 | 0.66 | In 37% of decks, 58% of expensive ones, against 17% for Crucible of Fire. Completes a combo: Near-infinite damage. Strong synergy (+0.33). |
| Ureni of the Unwritten    | Scavenger Regent // Exude Toxin | €17.19 | 0.48 | In 48% of decks, 66% of expensive ones, against 18% for Scavenger Regent // Exude Toxin. Strong synergy (+0.43).                           |
| Urza's Incubator          | Scourge of the Throne           | €16.18 | 0.38 | In 47% of decks, 59% of expensive ones, against 19% for Scourge of the Throne. Strong synergy (+0.32).                                     |
| Twinflame Tyrant          | Smaug, Wicked Worm              | €18.43 | 0.34 | In 38% of decks, 58% of expensive ones, against 18% for Smaug, Wicked Worm. Strong synergy (+0.34).                                        |
| Arid Mesa                 | Secluded Courtyard              | €27.84 | 0.45 | In 34% of decks, 77% of expensive ones, against 28% for Secluded Courtyard. Makes W and R.                                                 |
| Ganax, Astral Hunter      | Counterspell                    | €3.87  | 0.10 | In 28% of decks, against 25% for Counterspell. Strong synergy (+0.25).                                                                     |

#### 1000 EUR: spent €947.99, 74 cards bought, bracket 4

Why it stops: The next card worth buying, Taiga, costs €258.52; €20.13 is left.

Foundation buys (45, €252.71): Arcane Signet €0.36, Dragon's Hoard €0.35, Farseek €0.63, Chromatic Lantern €0.44, Savage Ventmaw €0.40, Dragon Tempest €1.95, Scourge of Valkas €1.92, Farewell €4.03, Temur Ascendancy €2.65, Ureni of the Unwritten €17.19, Mystic Remora €9.71, Call the Spirit Dragons €1.32, Atarka, World Render €0.56, Dragonlord's Servant €0.19, Sarkhan, Soul Aflame €0.99, Goldspan Dragon €9.56, Miirym, Sentinel Wyrm €5.02, Lathliss, Dragon Queen €0.37, Rhythm of the Wild €3.57, Dragonlord Dromoka €2.46, Cultivate €0.33, Mox Jasper €7.92, Hellkite Courser €4.40, Dracogenesis €4.24, Three Visits €4.79, Fellwar Stone €0.76, Urza's Incubator €16.18, Morophon, the Boundless €4.03, Heroic Intervention €7.73, Birds of Paradise €6.99, Utvara Hellkite €5.49, Tiamat €17.94, Worldly Tutor €17.92, Command Tower €0.09, Exotic Orchard €0.17, City of Brass €9.28, Stomping Ground €5.71, Steam Vents €7.36, Overgrown Tomb €6.60, Temple Garden €5.62, Breeding Pool €7.21, Blood Crypt €7.41, Sacred Foundry €7.17, Mana Confluence €25.93, Watery Grave €7.77

Upgrades (29, €695.28):

| Buy                         | Replaces                        | Price   | Gain | Why                                                                                                                                            |
| --------------------------- | ------------------------------- | ------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Reflecting Pool             | Forest                          | €4.73   | 1.03 | In 31% of decks, 42% of expensive ones. Makes W, U, B, R and G.                                                                                |
| Forbidden Orchard           | Forest                          | €5.83   | 0.75 | In 20% of expensive decks. Makes W, U, B, R and G.                                                                                             |
| Windswept Heath             | Forest                          | €10.31  | 0.82 | In 36% of decks, 75% of expensive ones. Makes W and G.                                                                                         |
| Wooded Foothills            | Forest                          | €16.92  | 0.88 | In 40% of decks, 79% of expensive ones. Makes R and G.                                                                                         |
| Unclaimed Territory         | Island                          | €0.27   | 0.32 | In 28% of decks.                                                                                                                               |
| Bloodstained Mire           | Mountain                        | €17.87  | 0.85 | In 35% of decks, 76% of expensive ones. Makes B and R.                                                                                         |
| Terror of the Peaks         | Fist of Suns                    | €25.46  | 1.06 | In 60% of decks, 86% of expensive ones, against 16% for Fist of Suns. Completes a combo: Infinite creature LTB. Strong synergy (+0.54).        |
| Klauth, Unrivaled Ancient   | Firdoch Core                    | €13.49  | 0.49 | In 41% of decks, 62% of expensive ones, against 15% for Firdoch Core. Strong synergy (+0.37).                                                  |
| Ancient Gold Dragon         | Crucible of Fire                | €27.40  | 0.71 | In 37% of decks, 58% of expensive ones, against 17% for Crucible of Fire. Completes a combo: Near-infinite damage. Strong synergy (+0.33).     |
| Ganax, Astral Hunter        | Scion of the Ur-Dragon          | €3.87   | 0.26 | In 28% of decks, against 32% for Scion of the Ur-Dragon. Completes a combo: Infinite artifact ETB. Strong synergy (+0.25).                     |
| Flooded Strand              | Secluded Courtyard              | €15.54  | 0.47 | In 30% of decks, 71% of expensive ones, against 28% for Secluded Courtyard. Makes W and U.                                                     |
| Flawless Maneuver           | Scavenger Regent // Exude Toxin | €7.55   | 0.28 | Cheap interaction.                                                                                                                             |
| Selvala, Heart of the Wilds | Orb of Dragonkind               | €4.68   | 0.21 | In 24% of expensive decks, against 21% for Orb of Dragonkind. Completes a combo: Infinite colored mana. Fills a draw gap.                      |
| Ketria Triome               | Jungle Shrine                   | €12.60  | 0.31 | In 40% of decks, 44% of expensive ones, against 17% for Jungle Shrine. Makes U, R and G.                                                       |
| Bloom Tender                | Scaled Nurturer                 | €13.50  | 0.31 | In 30% of decks, 59% of expensive ones, against 18% for Scaled Nurturer.                                                                       |
| Twinflame Tyrant            | Counterspell                    | €18.43  | 0.38 | In 38% of decks, 58% of expensive ones, against 25% for Counterspell. Strong synergy (+0.34).                                                  |
| Old Gnawbone                | Path to Exile                   | €45.25  | 0.70 | In 57% of decks, 89% of expensive ones, against 27% for Path to Exile. Strong synergy (+0.5).                                                  |
| Polluted Delta              | Godless Shrine                  | €19.07  | 0.35 | In 29% of decks, 72% of expensive ones, against 28% for Godless Shrine. Makes U and B.                                                         |
| Verdant Catacombs           | Hallowed Fountain               | €24.63  | 0.38 | In 33% of decks, 76% of expensive ones, against 29% for Hallowed Fountain. Makes B and G.                                                      |
| Ancient Silver Dragon       | Up the Beanstalk                | €44.35  | 0.47 | In 43% of decks, 70% of expensive ones, against 17% for Up the Beanstalk. Strong synergy (+0.39). Fills a draw gap.                            |
| Aggravated Assault          | Lightning Greaves               | €15.54  | 0.20 | In 12% of decks, 23% of expensive ones, against 29% for Lightning Greaves. Completes a combo: Infinite artifact ETB.                           |
| Ancient Copper Dragon       | Scion of Draco                  | €106.06 | 0.80 | In 51% of decks, 85% of expensive ones, against 30% for Scion of Draco. Completes a combo: Near-infinite colored mana. Strong synergy (+0.45). |
| Sylvan Library              | Korlessa, Scale Singer          | €22.78  | 0.20 | Card engine. In 9% of decks, 21% of expensive ones. Fills a draw gap.                                                                          |
| Balefire Dragon             | Scalelord Reckoner              | €13.51  | 0.13 | In 36% of decks, 43% of expensive ones, against 30% for Scalelord Reckoner. Strong synergy (+0.33). Fills a removal gap.                       |
| Cyclonic Rift               | Silumgar, the Drifting Death    | €23.82  | 0.17 | Cheap interaction. In 29% of decks, 60% of expensive ones. Fills a removal gap. Game Changer.                                                  |
| Savai Triome                | Opulent Palace                  | €15.02  | 0.11 | In 24% of decks, 26% of expensive ones, against 17% for Opulent Palace. Makes W, B and R.                                                      |
| Necropotence                | Two-Headed Hellkite             | €26.80  | 0.13 | Card engine. Fills a draw gap. Game Changer.                                                                                                   |
| The Great Henge             | Skyshroud Claim                 | €51.08  | 0.13 | In 22% of decks, 40% of expensive ones, against 19% for Skyshroud Claim.                                                                       |
| Chrome Mox                  | Kodama's Reach                  | €88.92  | 0.15 | Game Changer. In 7% of decks, 29% of expensive ones.                                                                                           |

#### 2000 EUR: spent €1824.43, 78 cards bought, bracket 4

Why it stops: The next card worth buying, Scrubland, costs €279.97; €139.07 is left.

Foundation buys (46, €294.22): Arcane Signet €0.36, Dragon's Hoard €0.35, Farseek €0.63, Chromatic Lantern €0.44, Mox Jasper €7.92, Savage Ventmaw €0.40, Dragon Tempest €1.95, Scourge of Valkas €1.92, Terror of the Peaks €25.46, Farewell €4.03, Temur Ascendancy €2.65, Ureni of the Unwritten €17.19, Mystic Remora €9.71, Call the Spirit Dragons €1.32, Tiamat €17.94, Atarka, World Render €0.56, Dragonlord's Servant €0.19, Sarkhan, Soul Aflame €0.99, Miirym, Sentinel Wyrm €5.02, Rhythm of the Wild €3.57, Lathliss, Dragon Queen €0.37, Dragonlord Dromoka €2.46, Urza's Incubator €16.18, Cultivate €0.33, Hellkite Courser €4.40, Three Visits €4.79, Dracogenesis €4.24, Heroic Intervention €7.73, Birds of Paradise €6.99, Worldly Tutor €17.92, Cyclonic Rift €23.82, Morophon, the Boundless €4.03, Utvara Hellkite €5.49, Goldspan Dragon €9.56, Fellwar Stone €0.76, Command Tower €0.09, Exotic Orchard €0.17, City of Brass €9.28, Stomping Ground €5.71, Steam Vents €7.36, Mana Confluence €25.93, Overgrown Tomb €6.60, Blood Crypt €7.41, Breeding Pool €7.21, Temple Garden €5.62, Sacred Foundry €7.17

Upgrades (32, €1530.21):

| Buy                                   | Replaces                        | Price   | Gain | Why                                                                                                                                                                   |
| ------------------------------------- | ------------------------------- | ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reflecting Pool                       | Forest                          | €4.73   | 1.06 | In 31% of decks, 42% of expensive ones. Makes W, U, B, R and G.                                                                                                       |
| Forbidden Orchard                     | Forest                          | €5.83   | 0.79 | In 20% of expensive decks. Makes W, U, B, R and G.                                                                                                                    |
| Windswept Heath                       | Forest                          | €10.31  | 0.91 | In 36% of decks, 75% of expensive ones. Makes W and G.                                                                                                                |
| Wooded Foothills                      | Forest                          | €16.92  | 0.97 | In 40% of decks, 79% of expensive ones. Makes R and G.                                                                                                                |
| Bloodstained Mire                     | Island                          | €17.87  | 0.94 | In 35% of decks, 76% of expensive ones. Makes B and R.                                                                                                                |
| Flooded Strand                        | Mountain                        | €15.54  | 0.87 | In 30% of decks, 71% of expensive ones. Makes W and U.                                                                                                                |
| Klauth, Unrivaled Ancient             | Fist of Suns                    | €13.49  | 0.54 | In 41% of decks, 62% of expensive ones, against 16% for Fist of Suns. Strong synergy (+0.37).                                                                         |
| Ancient Gold Dragon                   | Crucible of Fire                | €27.40  | 0.76 | In 37% of decks, 58% of expensive ones, against 17% for Crucible of Fire. Completes a combo: Near-infinite damage. Strong synergy (+0.33).                            |
| Ganax, Astral Hunter                  | Silumgar, the Drifting Death    | €3.87   | 0.26 | In 28% of decks, against 32% for Silumgar, the Drifting Death. Completes a combo: Infinite artifact ETB. Strong synergy (+0.25).                                      |
| Selvala, Heart of the Wilds           | Orb of Dragonkind               | €4.68   | 0.27 | In 24% of expensive decks, against 21% for Orb of Dragonkind. Completes a combo: Infinite colored mana. Fills a draw gap.                                             |
| Bloom Tender                          | Firdoch Core                    | €13.50  | 0.41 | In 30% of decks, 59% of expensive ones, against 15% for Firdoch Core.                                                                                                 |
| Marang River Regent // Coil and Catch | Scavenger Regent // Exude Toxin | €1.32   | 0.19 | In 12% of expensive decks, against 18% for Scavenger Regent // Exude Toxin. Completes a combo: Return all nonland permanents opponents control to their owner's hand. |
| Polluted Delta                        | Godless Shrine                  | €19.07  | 0.45 | In 29% of decks, 72% of expensive ones, against 28% for Godless Shrine. Makes U and B.                                                                                |
| Twinflame Tyrant                      | Counterspell                    | €18.43  | 0.42 | In 38% of decks, 58% of expensive ones, against 25% for Counterspell. Strong synergy (+0.34).                                                                         |
| Ketria Triome                         | Jungle Shrine                   | €12.60  | 0.32 | In 40% of decks, 44% of expensive ones, against 17% for Jungle Shrine. Makes U, R and G.                                                                              |
| Old Gnawbone                          | Path to Exile                   | €45.25  | 0.78 | In 57% of decks, 89% of expensive ones, against 27% for Path to Exile. Strong synergy (+0.5).                                                                         |
| Verdant Catacombs                     | Hallowed Fountain               | €24.63  | 0.47 | In 33% of decks, 76% of expensive ones, against 29% for Hallowed Fountain. Makes B and G.                                                                             |
| Flawless Maneuver                     | Korlessa, Scale Singer          | €7.55   | 0.20 | Cheap interaction.                                                                                                                                                    |
| Ancient Silver Dragon                 | Up the Beanstalk                | €44.35  | 0.51 | In 43% of decks, 70% of expensive ones, against 17% for Up the Beanstalk. Strong synergy (+0.39). Fills a draw gap.                                                   |
| Ancient Copper Dragon                 | Scion of the Ur-Dragon          | €106.06 | 0.88 | In 51% of decks, 85% of expensive ones, against 32% for Scion of the Ur-Dragon. Completes a combo: Near-infinite colored mana. Strong synergy (+0.45).                |
| Aggravated Assault                    | Scalelord Reckoner              | €15.54  | 0.17 | In 12% of decks, 23% of expensive ones, against 30% for Scalelord Reckoner. Completes a combo: Infinite artifact ETB.                                                 |
| Balefire Dragon                       | Scion of Draco                  | €13.51  | 0.11 | In 36% of decks, 43% of expensive ones, against 30% for Scion of Draco. Strong synergy (+0.33).                                                                       |
| Savai Triome                          | Opulent Palace                  | €15.02  | 0.12 | In 24% of decks, 26% of expensive ones, against 17% for Opulent Palace. Makes W, B and R.                                                                             |
| Sylvan Library                        | Two-Headed Hellkite             | €22.78  | 0.13 | Card engine. In 9% of decks, 21% of expensive ones. Fills a draw gap.                                                                                                 |
| Taiga                                 | Secluded Courtyard              | €258.52 | 0.81 | In 98% of expensive decks, against 28% for Secluded Courtyard. Makes R and G.                                                                                         |
| Teferi's Protection                   | Swords to Plowshares            | €33.70  | 0.12 | Protects your board. In 28% of decks, 58% of expensive ones. Game Changer.                                                                                            |
| The Great Henge                       | Skyshroud Claim                 | €51.08  | 0.16 | In 22% of decks, 40% of expensive ones, against 19% for Skyshroud Claim.                                                                                              |
| Smothering Tithe                      | Herald's Horn                   | €38.75  | 0.13 | Card engine. In 32% of decks, 59% of expensive ones. Game Changer.                                                                                                    |
| Demonic Tutor                         | Rith, Liberated Primeval        | €43.20  | 0.13 | Tutor. In 25% of decks, 62% of expensive ones. Game Changer.                                                                                                          |
| Savannah                              | Watery Grave                    | €265.46 | 0.64 | In 96% of expensive decks, against 29% for Watery Grave. Makes W and G.                                                                                               |
| Plateau                               | Mystic Monastery                | €270.33 | 0.61 | In 96% of expensive decks, against 17% for Mystic Monastery. Makes W and R.                                                                                           |
| Chrome Mox                            | Kodama's Reach                  | €88.92  | 0.15 | Game Changer. In 7% of decks, 29% of expensive ones.                                                                                                                  |

#### 5000 EUR: spent €4857.74, 77 cards bought, bracket 4

Why it stops: The next card worth buying, Chrome Mox, costs €88.92; €56.66 is left.

Foundation buys (39, €245.12): Arcane Signet €0.36, Dragon's Hoard €0.35, Farseek €0.63, Chromatic Lantern €0.44, Mox Jasper €7.92, Savage Ventmaw €0.40, Dragon Tempest €1.95, Scourge of Valkas €1.92, Terror of the Peaks €25.46, Farewell €4.03, Temur Ascendancy €2.65, Ureni of the Unwritten €17.19, Mystic Remora €9.71, Call the Spirit Dragons €1.32, Tiamat €17.94, Atarka, World Render €0.56, Dragonlord's Servant €0.19, Sarkhan, Soul Aflame €0.99, Miirym, Sentinel Wyrm €5.02, Rhythm of the Wild €3.57, Lathliss, Dragon Queen €0.37, Dragonlord Dromoka €2.46, Urza's Incubator €16.18, Cultivate €0.33, Hellkite Courser €4.40, Three Visits €4.79, Dracogenesis €4.24, Birds of Paradise €6.99, Worldly Tutor €17.92, Cyclonic Rift €23.82, Morophon, the Boundless €4.03, Utvara Hellkite €5.49, Goldspan Dragon €9.56, Fellwar Stone €0.76, Command Tower €0.09, Exotic Orchard €0.17, City of Brass €9.28, Stomping Ground €5.71, Mana Confluence €25.93

Upgrades (38, €4612.62):

| Buy                                   | Replaces                        | Price   | Gain | Why                                                                                                                                                          |
| ------------------------------------- | ------------------------------- | ------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reflecting Pool                       | Forest                          | €4.73   | 1.06 | In 31% of decks, 42% of expensive ones. Makes W, U, B, R and G.                                                                                              |
| Klauth, Unrivaled Ancient             | Firdoch Core                    | €13.49  | 0.54 | In 41% of decks, 62% of expensive ones, against 15% for Firdoch Core. Strong synergy (+0.37).                                                                |
| Ancient Gold Dragon                   | Scavenger Regent // Exude Toxin | €27.40  | 0.75 | In 37% of decks, 58% of expensive ones, against 18% for Scavenger Regent // Exude Toxin. Completes a combo: Near-infinite damage. Strong synergy (+0.33).    |
| Ganax, Astral Hunter                  | Scion of the Ur-Dragon          | €3.87   | 0.26 | In 28% of decks, against 32% for Scion of the Ur-Dragon. Completes a combo: Infinite artifact ETB. Strong synergy (+0.25).                                   |
| Wooded Foothills                      | Opulent Palace                  | €16.92  | 0.49 | In 40% of decks, 79% of expensive ones, against 17% for Opulent Palace. Makes R and G.                                                                       |
| Selvala, Heart of the Wilds           | Orb of Dragonkind               | €4.68   | 0.27 | In 24% of expensive decks, against 21% for Orb of Dragonkind. Completes a combo: Infinite colored mana. Fills a draw gap.                                    |
| Windswept Heath                       | Blood Crypt                     | €10.31  | 0.33 | In 36% of decks, 75% of expensive ones, against 38% for Blood Crypt. Makes W and G.                                                                          |
| Old Gnawbone                          | Fist of Suns                    | €45.25  | 0.84 | In 57% of decks, 89% of expensive ones, against 16% for Fist of Suns. Strong synergy (+0.5).                                                                 |
| Forbidden Orchard                     | Temple Garden                   | €5.83   | 0.24 | In 20% of expensive decks, against 38% for Temple Garden. Makes W, U, B, R and G.                                                                            |
| Twinflame Tyrant                      | Path to Exile                   | €18.43  | 0.42 | In 38% of decks, 58% of expensive ones, against 27% for Path to Exile. Strong synergy (+0.34).                                                               |
| Bloom Tender                          | Skyshroud Claim                 | €13.50  | 0.33 | In 30% of decks, 59% of expensive ones, against 19% for Skyshroud Claim.                                                                                     |
| Bloodstained Mire                     | Steam Vents                     | €17.87  | 0.34 | In 35% of decks, 76% of expensive ones, against 41% for Steam Vents. Makes B and R.                                                                          |
| Scalding Tarn                         | Mystic Monastery                | €28.11  | 0.47 | In 33% of decks, 78% of expensive ones, against 17% for Mystic Monastery. Makes U and R.                                                                     |
| Flawless Maneuver                     | Up the Beanstalk                | €7.55   | 0.19 | Cheap interaction.                                                                                                                                           |
| Flooded Strand                        | Breeding Pool                   | €15.54  | 0.28 | In 30% of decks, 71% of expensive ones, against 41% for Breeding Pool. Makes W and U.                                                                        |
| Arid Mesa                             | Sacred Foundry                  | €27.84  | 0.40 | In 34% of decks, 77% of expensive ones, against 37% for Sacred Foundry. Makes W and R.                                                                       |
| Ancient Silver Dragon                 | Counterspell                    | €44.35  | 0.56 | In 43% of decks, 70% of expensive ones, against 25% for Counterspell. Strong synergy (+0.39).                                                                |
| Marang River Regent // Coil and Catch | Korlessa, Scale Singer          | €1.32   | 0.11 | In 12% of expensive decks, against 24% for Korlessa, Scale Singer. Completes a combo: Return all nonland permanents opponents control to their owner's hand. |
| Ketria Triome                         | Overgrown Tomb                  | €12.60  | 0.21 | In 40% of decks, 44% of expensive ones, against 40% for Overgrown Tomb. Makes U, R and G.                                                                    |
| Ancient Copper Dragon                 | Crucible of Fire                | €106.06 | 0.77 | In 51% of decks, 85% of expensive ones, against 17% for Crucible of Fire. Strong synergy (+0.45).                                                            |
| Balefire Dragon                       | Scalelord Reckoner              | €13.51  | 0.14 | In 36% of decks, 43% of expensive ones, against 30% for Scalelord Reckoner. Strong synergy (+0.33).                                                          |
| Aggravated Assault                    | Silumgar, the Drifting Death    | €15.54  | 0.16 | In 12% of decks, 23% of expensive ones, against 32% for Silumgar, the Drifting Death. Completes a combo: Near-infinite colored mana.                         |
| Teferi's Protection                   | Scion of Draco                  | €33.70  | 0.20 | Protects your board. In 28% of decks, 58% of expensive ones. Game Changer.                                                                                   |
| Taiga                                 | Forest                          | €258.52 | 1.11 | In 98% of expensive decks. Makes R and G.                                                                                                                    |
| Sylvan Library                        | Two-Headed Hellkite             | €22.78  | 0.13 | Card engine. In 9% of decks, 21% of expensive ones. Fills a draw gap.                                                                                        |
| Bayou                                 | Mountain                        | €296.74 | 1.10 | In 97% of expensive decks. Makes B and G.                                                                                                                    |
| Badlands                              | Forest                          | €338.27 | 1.11 | In 97% of expensive decks. Makes B and R.                                                                                                                    |
| Smothering Tithe                      | Swords to Plowshares            | €38.75  | 0.14 | Card engine. In 32% of decks, 59% of expensive ones. Game Changer.                                                                                           |
| Tropical Island                       | Island                          | €406.91 | 1.11 | In 97% of expensive decks. Makes U and G.                                                                                                                    |
| Roaming Throne                        | Rith, Liberated Primeval        | €39.93  | 0.12 | In 31% of decks, 57% of expensive ones, against 40% for Rith, Liberated Primeval. Strong synergy (+0.21).                                                    |
| Plateau                               | Godless Shrine                  | €270.33 | 0.66 | In 96% of expensive decks, against 28% for Godless Shrine. Makes W and R.                                                                                    |
| Savannah                              | Hallowed Fountain               | €265.46 | 0.65 | In 96% of expensive decks, against 29% for Hallowed Fountain. Makes W and G.                                                                                 |
| Scrubland                             | Jungle Shrine                   | €279.97 | 0.59 | In 93% of expensive decks, against 17% for Jungle Shrine. Makes W and B.                                                                                     |
| Demonic Tutor                         | Heroic Intervention             | €43.20  | 0.10 | Tutor. In 25% of decks, 62% of expensive ones. Game Changer.                                                                                                 |
| Volcanic Island                       | Forest                          | €622.45 | 1.11 | In 98% of expensive decks. Makes U and R.                                                                                                                    |
| The Great Henge                       | Kodama's Reach                  | €51.08  | 0.10 | In 22% of decks, 40% of expensive ones, against 31% for Kodama's Reach.                                                                                      |
| Tundra                                | Watery Grave                    | €403.53 | 0.63 | In 95% of expensive decks, against 29% for Watery Grave. Makes W and U.                                                                                      |
| Underground Sea                       | Secluded Courtyard              | €786.30 | 0.79 | In 96% of expensive decks, against 28% for Secluded Courtyard. Makes U and B.                                                                                |

### Krenko, Mob Boss

The 0 EUR deck is built from a stand-in collection of 69 cards worth about €54 (a seeded random half of the 150 cards on the commander's EDHREC page that cost under 3 EUR; the page lists 223), plus basic lands. Bracket 2.

#### 50 EUR: spent €48.62, 31 cards bought, bracket 3

Why it stops: The next card worth buying, Reliquary Tower, costs €1.53; €1.27 is left.

Foundation buys (18, €10.20): Arcane Signet €0.36, Howlsquad Heavy €1.65, Mind Stone €0.18, Siege-Gang Commander €0.21, Grenzo, Havoc Raiser €0.21, Swiftfoot Boots €0.96, Krenko's Command €0.13, Dragon Fodder €0.07, Skirk Prospector €0.16, Hordeling Outburst €0.16, Goblin Instigator €0.30, Empty the Warrens €0.13, Goblin War Strike €0.70, Impact Tremors €1.98, Battle Cry Goblin €0.12, Legion Warboss €0.49, Mogg War Marshal €0.17, Goblin Bombardment €2.22

Upgrades (13, €38.42):

| Buy                       | Replaces               | Price | Gain | Why                                                                                                                      |
| ------------------------- | ---------------------- | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------ |
| Goblin Chieftain          | Burn at the Stake      | €3.55 | 1.15 | In 78% of decks, against 10% for Burn at the Stake. Completes a combo: Infinite commander casts. Strong synergy (+0.65). |
| Castle Embereth           | Mountain               | €0.28 | 0.47 | In 40% of decks. Strong synergy (+0.24).                                                                                 |
| Conspicuous Snoop         | Dawn-Blessed Pennant   | €4.15 | 0.61 | In 62% of decks, against 13% for Dawn-Blessed Pennant. Strong synergy (+0.52). Fills a draw gap.                         |
| Skullclamp                | Foundry Street Denizen | €4.29 | 0.52 | In 62% of decks, against 19% for Foundry Street Denizen. Strong synergy (+0.45).                                         |
| Hobgoblin Bandit Lord     | Outnumber              | €4.96 | 0.54 | In 62% of decks, against 19% for Outnumber. Strong synergy (+0.53).                                                      |
| Goblin Recruiter          | Goblin Rabblemaster    | €3.95 | 0.49 | In 58% of decks, against 20% for Goblin Rabblemaster. Strong synergy (+0.49).                                            |
| Goblin Trashmaster        | Battle Squadron        | €5.97 | 0.52 | In 61% of decks, against 20% for Battle Squadron. Strong synergy (+0.52).                                                |
| Den of the Bugbear        | Mountain               | €1.77 | 0.35 | In 29% of decks. Strong synergy (+0.22).                                                                                 |
| Kiki-Jiki, Mirror Breaker | Goblin War Drums       | €7.20 | 0.51 | In 37% of decks, against 20% for Goblin War Drums. Completes a combo: Infinite creature ETB. Strong synergy (+0.28).     |
| Mass Hysteria             | Thrill of Possibility  | €1.28 | 0.24 | In 18% of decks, against 29% for Thrill of Possibility. Completes a combo: Infinite commander casts.                     |
| Chaos Warp                | Volley Veteran         | €0.41 | 0.18 | In 52% of decks, against 25% for Volley Veteran.                                                                         |
| Hammer of Purphoros       | Goblin Lookout         | €0.29 | 0.17 | In 10% of decks, against 20% for Goblin Lookout. Completes a combo: Infinite creature LTB.                               |
| Massive Raid              | Mob Justice            | €0.32 | 0.16 | In 35% of decks, against 22% for Mob Justice. Strong synergy (+0.3).                                                     |

#### 200 EUR: spent €196.84, 42 cards bought, bracket 3

Why it stops: The next card worth buying, Patriar's Seal, costs €4.70; €2.92 is left.

Foundation buys (21, €25.66): Arcane Signet €0.36, Howlsquad Heavy €1.65, Mind Stone €0.18, Patchwork Banner €1.92, Siege-Gang Commander €0.21, Goblin War Strike €0.70, Goblin Bombardment €2.22, Grenzo, Havoc Raiser €0.21, Conspicuous Snoop €4.15, Swiftfoot Boots €0.96, Krenko's Command €0.13, Impact Tremors €1.98, Skirk Prospector €0.16, Hordeling Outburst €0.16, Dragon Fodder €0.07, Goblin Instigator €0.30, Goblin Trashmaster €5.97, Goblin Chieftain €3.55, Legion Warboss €0.49, Battle Cry Goblin €0.12, Mogg War Marshal €0.17

Upgrades (21, €171.18):

| Buy                            | Replaces                      | Price  | Gain | Why                                                                                                                                                 |
| ------------------------------ | ----------------------------- | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skullclamp                     | Burn at the Stake             | €4.29  | 0.68 | In 62% of decks, 85% of expensive ones, against 10% for Burn at the Stake. Strong synergy (+0.45).                                                  |
| Castle Embereth                | Mountain                      | €0.28  | 0.47 | In 40% of decks. Strong synergy (+0.24).                                                                                                            |
| Goblin Recruiter               | Foundry Street Denizen        | €3.95  | 0.56 | In 58% of decks, 89% of expensive ones, against 19% for Foundry Street Denizen. Strong synergy (+0.49).                                             |
| Hobgoblin Bandit Lord          | Goblin War Drums              | €4.96  | 0.53 | In 62% of decks, against 20% for Goblin War Drums. Strong synergy (+0.53).                                                                          |
| Kiki-Jiki, Mirror Breaker      | Battle Squadron               | €7.20  | 0.59 | In 37% of decks, 72% of expensive ones, against 20% for Battle Squadron. Completes a combo: Infinite creature ETB. Strong synergy (+0.28).          |
| Den of the Bugbear             | Mountain                      | €1.77  | 0.36 | In 29% of decks. Strong synergy (+0.22).                                                                                                            |
| Torch Courier                  | Moria Marauder                | €0.11  | 0.30 | In 22% of decks, 30% of expensive ones, against 23% for Moria Marauder. Completes a combo: Infinite death triggers.                                 |
| Thornbite Staff                | Mob Justice                   | €7.01  | 0.44 | In 27% of decks, 63% of expensive ones, against 22% for Mob Justice. Completes a combo: Infinite creature tokens. Strong synergy (+0.23).           |
| Thousand-Year Elixir           | Goblin Lookout                | €15.35 | 0.54 | In 33% of decks, 66% of expensive ones, against 20% for Goblin Lookout. Completes a combo: Infinite creature LTB. Strong synergy (+0.28).           |
| Umbral Mantle                  | Goblin Surprise               | €5.52  | 0.33 | In 20% of decks, 52% of expensive ones, against 24% for Goblin Surprise. Completes a combo: Infinite creature tokens.                               |
| Staff of Domination            | Thrill of Possibility         | €11.10 | 0.43 | In 27% of decks, 58% of expensive ones, against 29% for Thrill of Possibility. Completes a combo: Infinite creature tokens. Strong synergy (+0.23). |
| Lightning Greaves              | Faithless Looting             | €2.90  | 0.25 | In 50% of decks, 74% of expensive ones, against 35% for Faithless Looting.                                                                          |
| Arena of Glory                 | Mountain                      | €9.27  | 0.36 | In 27% of decks, 61% of expensive ones.                                                                                                             |
| Ashnod's Altar                 | Volley Veteran                | €10.17 | 0.34 | In 23% of decks, 57% of expensive ones, against 25% for Volley Veteran. Completes a combo: Infinite colorless mana.                                 |
| Mass Hysteria                  | Empty the Warrens             | €1.28  | 0.18 | In 18% of decks, 38% of expensive ones, against 32% for Empty the Warrens. Completes a combo: Infinite commander casts.                             |
| Three Tree City                | Mountain                      | €19.36 | 0.44 | In 29% of decks, 64% of expensive ones. Strong synergy (+0.23).                                                                                     |
| Muxus, Goblin Grandee          | Goblin Motivator              | €11.21 | 0.31 | In 50% of decks, 59% of expensive ones, against 27% for Goblin Motivator. Strong synergy (+0.43).                                                   |
| Mana Echoes                    | Fellwar Stone                 | €27.22 | 0.54 | In 17% of decks, 54% of expensive ones, against 8% for Fellwar Stone. Completes a combo: Infinite colorless mana. Fills a ramp gap.                 |
| Chaos Warp                     | Abrade                        | €0.41  | 0.14 | In 52% of decks, 64% of expensive ones, against 40% for Abrade.                                                                                     |
| General Kreat, the Boltbringer | Boggart Shenanigans           | €7.31  | 0.22 | In 46% of decks, 64% of expensive ones, against 31% for Boggart Shenanigans. Strong synergy (+0.36).                                                |
| Goblin Sharpshooter            | Goro-Goro, Disciple of Ryusei | €20.51 | 0.33 | In 25% of decks, 62% of expensive ones, against 28% for Goro-Goro, Disciple of Ryusei. Completes a combo: Infinite damage. Strong synergy (+0.2).   |

#### 500 EUR: spent €497.17, 50 cards bought, bracket 3

Why it stops: The next card worth buying, Wooded Foothills, costs €16.92; €0.05 is left.

Foundation buys (25, €61.68): Howlsquad Heavy €1.65, Arcane Signet €0.36, Patriar's Seal €4.70, Patchwork Banner €1.92, Mind Stone €0.18, Siege-Gang Commander €0.21, Goblin Bombardment €2.22, Goblin War Strike €0.70, Conspicuous Snoop €4.15, Skullclamp €4.29, Grenzo, Havoc Raiser €0.21, Swiftfoot Boots €0.96, Impact Tremors €1.98, Krenko's Command €0.13, Goblin Chieftain €3.55, Skirk Prospector €0.16, Goblin Trashmaster €5.97, Dragon Fodder €0.07, Goblin Instigator €0.30, Hordeling Outburst €0.16, Goblin Recruiter €3.95, Muxus, Goblin Grandee €11.21, Hobgoblin Bandit Lord €4.96, Legion Warboss €0.49, Kiki-Jiki, Mirror Breaker €7.20

Upgrades (25, €435.49):

| Buy                            | Replaces                      | Price  | Gain | Why                                                                                                                                                 |
| ------------------------------ | ----------------------------- | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Castle Embereth                | Mountain                      | €0.28  | 0.47 | In 40% of decks. Strong synergy (+0.24).                                                                                                            |
| Den of the Bugbear             | Mountain                      | €1.77  | 0.37 | In 29% of decks, 32% of expensive ones. Strong synergy (+0.22).                                                                                     |
| Thornbite Staff                | Volley Veteran                | €7.01  | 0.51 | In 27% of decks, 63% of expensive ones, against 25% for Volley Veteran. Completes a combo: Infinite creature tokens. Strong synergy (+0.23).        |
| Umbral Mantle                  | Moria Marauder                | €5.52  | 0.43 | In 20% of decks, 52% of expensive ones, against 23% for Moria Marauder. Completes a combo: Infinite creature tokens.                                |
| Lightning Greaves              | Siege-Gang Lieutenant         | €2.90  | 0.35 | In 50% of decks, 74% of expensive ones, against 27% for Siege-Gang Lieutenant.                                                                      |
| Thousand-Year Elixir           | Battle Squadron               | €15.35 | 0.64 | In 33% of decks, 66% of expensive ones, against 20% for Battle Squadron. Completes a combo: Infinite creature LTB. Strong synergy (+0.28).          |
| Staff of Domination            | Thrill of Possibility         | €11.10 | 0.52 | In 27% of decks, 58% of expensive ones, against 29% for Thrill of Possibility. Completes a combo: Infinite creature tokens. Strong synergy (+0.23). |
| Arena of Glory                 | Mountain                      | €9.27  | 0.46 | In 27% of decks, 61% of expensive ones.                                                                                                             |
| Torch Courier                  | Abrade                        | €0.11  | 0.23 | In 22% of decks, 30% of expensive ones, against 40% for Abrade. Completes a combo: Infinite death triggers.                                         |
| Mass Hysteria                  | Goro-Goro, Disciple of Ryusei | €1.28  | 0.26 | In 18% of decks, 38% of expensive ones, against 28% for Goro-Goro, Disciple of Ryusei. Completes a combo: Infinite commander casts.                 |
| Ashnod's Altar                 | Goblin Surprise               | €10.17 | 0.46 | In 23% of decks, 57% of expensive ones, against 24% for Goblin Surprise. Completes a combo: Infinite colorless mana.                                |
| Three Tree City                | Mountain                      | €19.36 | 0.55 | In 29% of decks, 64% of expensive ones. Strong synergy (+0.23).                                                                                     |
| Mana Echoes                    | Fellwar Stone                 | €27.22 | 0.64 | In 17% of decks, 54% of expensive ones, against 8% for Fellwar Stone. Completes a combo: Infinite colorless mana. Fills a ramp gap.                 |
| General Kreat, the Boltbringer | Boggart Shenanigans           | €7.31  | 0.28 | In 46% of decks, 64% of expensive ones, against 31% for Boggart Shenanigans. Strong synergy (+0.36).                                                |
| Goblin Sharpshooter            | Goblin Motivator              | €20.51 | 0.46 | In 25% of decks, 62% of expensive ones, against 27% for Goblin Motivator. Completes a combo: Infinite damage. Strong synergy (+0.2).                |
| Chaos Warp                     | Mogg War Marshal              | €0.41  | 0.12 | In 52% of decks, 64% of expensive ones, against 36% for Mogg War Marshal.                                                                           |
| Goblin Lackey                  | Empty the Warrens             | €14.85 | 0.26 | In 42% of decks, 66% of expensive ones, against 32% for Empty the Warrens. Strong synergy (+0.35).                                                  |
| Cavern of Souls                | Temple of the False God       | €37.90 | 0.49 | In 22% of decks, 76% of expensive ones, against 6% for Temple of the False God.                                                                     |
| Ruby Medallion                 | Goblin Grenade                | €11.33 | 0.21 | In 50% of decks, 77% of expensive ones, against 33% for Goblin Grenade.                                                                             |
| Nykthos, Shrine to Nyx         | Hall of Echoes                | €38.92 | 0.38 | In 20% of decks, 67% of expensive ones, against 5% for Hall of Echoes.                                                                              |
| Purphoros, God of the Forge    | Sword of the Paruns           | €22.34 | 0.23 | In 42% of decks, 71% of expensive ones, against 10% for Sword of the Paruns. Strong synergy (+0.3).                                                 |
| Phyrexian Altar                | Beetleback Chief              | €42.41 | 0.28 | In 15% of decks, 61% of expensive ones, against 36% for Beetleback Chief. Completes a combo: Infinite colored mana.                                 |
| Hexing Squelcher               | Battle Cry Goblin             | €21.38 | 0.15 | In 42% of decks, 67% of expensive ones, against 37% for Battle Cry Goblin. Strong synergy (+0.21).                                                  |
| Bloodstained Mire              | Mountain                      | €17.87 | 0.13 | In 25% of expensive decks.                                                                                                                          |
| Chrome Mox                     | Fire Diamond                  | €88.92 | 0.34 | Game Changer. In 6% of decks, 51% of expensive ones. Fills a ramp gap.                                                                              |

#### 1000 EUR: spent €817.74, 53 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €179.48 stays unspent.

Foundation buys (25, €64.37): Howlsquad Heavy €1.65, Arcane Signet €0.36, Patriar's Seal €4.70, Patchwork Banner €1.92, Mind Stone €0.18, Goblin Bombardment €2.22, Siege-Gang Commander €0.21, Goblin War Strike €0.70, Hobgoblin Bandit Lord €4.96, Goblin Trashmaster €5.97, Conspicuous Snoop €4.15, Skullclamp €4.29, Muxus, Goblin Grandee €11.21, Swiftfoot Boots €0.96, Impact Tremors €1.98, Goblin Chieftain €3.55, Krenko's Command €0.13, Dragon Fodder €0.07, Goblin Recruiter €3.95, Skirk Prospector €0.16, Kiki-Jiki, Mirror Breaker €7.20, Goblin Instigator €0.30, Hordeling Outburst €0.16, Legion Warboss €0.49, Lightning Greaves €2.90

Upgrades (28, €753.37):

| Buy                            | Replaces                      | Price   | Gain | Why                                                                                                                                                                   |
| ------------------------------ | ----------------------------- | ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Castle Embereth                | Mountain                      | €0.28   | 0.47 | In 40% of decks. Strong synergy (+0.24).                                                                                                                              |
| Thornbite Staff                | Volley Veteran                | €7.01   | 0.59 | In 27% of decks, 63% of expensive ones, against 25% for Volley Veteran. Completes a combo: Infinite creature tokens. Strong synergy (+0.23).                          |
| Den of the Bugbear             | Mountain                      | €1.77   | 0.38 | In 29% of decks, 32% of expensive ones. Strong synergy (+0.22).                                                                                                       |
| Thousand-Year Elixir           | Battle Squadron               | €15.35  | 0.71 | In 33% of decks, 66% of expensive ones, against 20% for Battle Squadron. Completes a combo: Infinite creature LTB. Strong synergy (+0.28).                            |
| Staff of Domination            | Thrill of Possibility         | €11.10  | 0.59 | In 27% of decks, 58% of expensive ones, against 29% for Thrill of Possibility. Completes a combo: Infinite creature tokens. Strong synergy (+0.23). Fills a draw gap. |
| Arena of Glory                 | Mountain                      | €9.27   | 0.54 | In 27% of decks, 61% of expensive ones.                                                                                                                               |
| Umbral Mantle                  | Goro-Goro, Disciple of Ryusei | €5.52   | 0.41 | In 20% of decks, 52% of expensive ones, against 28% for Goro-Goro, Disciple of Ryusei. Completes a combo: Infinite creature tokens.                                   |
| Ashnod's Altar                 | Goblin Surprise               | €10.17  | 0.53 | In 23% of decks, 57% of expensive ones, against 24% for Goblin Surprise. Completes a combo: Infinite colorless mana.                                                  |
| Three Tree City                | Mountain                      | €19.36  | 0.62 | In 29% of decks, 64% of expensive ones. Strong synergy (+0.23).                                                                                                       |
| Mass Hysteria                  | Beetleback Chief              | €1.28   | 0.23 | In 18% of decks, 38% of expensive ones, against 36% for Beetleback Chief. Completes a combo: Infinite commander casts.                                                |
| Mana Echoes                    | Fellwar Stone                 | €27.22  | 0.72 | In 17% of decks, 54% of expensive ones, against 8% for Fellwar Stone. Completes a combo: Infinite colorless mana. Fills a ramp gap.                                   |
| Goblin Sharpshooter            | Siege-Gang Lieutenant         | €20.51  | 0.56 | In 25% of decks, 62% of expensive ones, against 27% for Siege-Gang Lieutenant. Completes a combo: Infinite damage. Strong synergy (+0.2).                             |
| General Kreat, the Boltbringer | Empty the Warrens             | €7.31   | 0.32 | In 46% of decks, 64% of expensive ones, against 32% for Empty the Warrens. Strong synergy (+0.36).                                                                    |
| Torch Courier                  | Battle Cry Goblin             | €0.11   | 0.17 | In 22% of decks, 30% of expensive ones, against 37% for Battle Cry Goblin. Completes a combo: Infinite death triggers.                                                |
| Goblin Lackey                  | Abrade                        | €14.85  | 0.32 | In 42% of decks, 66% of expensive ones, against 40% for Abrade. Strong synergy (+0.35).                                                                               |
| Cavern of Souls                | Temple of the False God       | €37.90  | 0.61 | In 22% of decks, 76% of expensive ones, against 6% for Temple of the False God.                                                                                       |
| Ruby Medallion                 | Goblin Grenade                | €11.33  | 0.27 | In 50% of decks, 77% of expensive ones, against 33% for Goblin Grenade.                                                                                               |
| Purphoros, God of the Forge    | Boggart Shenanigans           | €22.34  | 0.35 | In 42% of decks, 71% of expensive ones, against 31% for Boggart Shenanigans. Strong synergy (+0.3).                                                                   |
| Nykthos, Shrine to Nyx         | Hall of Echoes                | €38.92  | 0.48 | In 20% of decks, 67% of expensive ones, against 5% for Hall of Echoes.                                                                                                |
| Phyrexian Altar                | Goblin Motivator              | €42.41  | 0.49 | In 15% of decks, 61% of expensive ones, against 27% for Goblin Motivator. Completes a combo: Infinite colored mana.                                                   |
| Jeska's Will                   | Moria Marauder                | €33.65  | 0.34 | Game Changer. In 26% of decks, 79% of expensive ones. Fills a draw gap.                                                                                               |
| Hexing Squelcher               | Sword of the Paruns           | €21.38  | 0.24 | In 42% of decks, 67% of expensive ones, against 10% for Sword of the Paruns. Strong synergy (+0.21).                                                                  |
| Bloodstained Mire              | Mountain                      | €17.87  | 0.19 | In 25% of expensive decks.                                                                                                                                            |
| Wooded Foothills               | Mountain                      | €16.92  | 0.18 | In 23% of expensive decks.                                                                                                                                            |
| Chrome Mox                     | Fire Diamond                  | €88.92  | 0.34 | Game Changer. In 6% of decks, 51% of expensive ones. Fills a ramp gap.                                                                                                |
| Deflecting Swat                | Mogg War Marshal              | €64.10  | 0.20 | Cheap interaction. In 23% of decks, 80% of expensive ones.                                                                                                            |
| Ancient Tomb                   | War Room                      | €104.05 | 0.28 | Fast mana. In 11% of decks, 67% of expensive ones. Game Changer.                                                                                                      |
| The One Ring                   | Faithless Looting             | €102.47 | 0.14 | Card engine. In 9% of decks, 49% of expensive ones. Fills a draw gap. Game Changer.                                                                                   |

#### 2000 EUR: spent €1260.43, 59 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €725.98 stays unspent.

Foundation buys (27, €153.95): Howlsquad Heavy €1.65, Arcane Signet €0.36, Patriar's Seal €4.70, Mind Stone €0.18, Mana Vault €61.85, Goblin Bombardment €2.22, Siege-Gang Commander €0.21, Hobgoblin Bandit Lord €4.96, Goblin Trashmaster €5.97, Goblin War Strike €0.70, Conspicuous Snoop €4.15, Skullclamp €4.29, Muxus, Goblin Grandee €11.21, Swiftfoot Boots €0.96, Impact Tremors €1.98, Goblin Chieftain €3.55, Krenko's Command €0.13, Goblin Recruiter €3.95, Dragon Fodder €0.07, Skirk Prospector €0.16, Goblin Instigator €0.30, Kiki-Jiki, Mirror Breaker €7.20, Purphoros, God of the Forge €22.34, Hordeling Outburst €0.16, Legion Warboss €0.49, General Kreat, the Boltbringer €7.31, Lightning Greaves €2.90

Upgrades (32, €1106.48):

| Buy                            | Replaces                      | Price   | Gain | Why                                                                                                                                                                   |
| ------------------------------ | ----------------------------- | ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Castle Embereth                | Mountain                      | €0.28   | 0.47 | In 40% of decks. Strong synergy (+0.24).                                                                                                                              |
| Thornbite Staff                | Volley Veteran                | €7.01   | 0.68 | In 27% of decks, 63% of expensive ones, against 25% for Volley Veteran. Completes a combo: Infinite creature tokens. Strong synergy (+0.23).                          |
| Umbral Mantle                  | Coat of Arms                  | €5.52   | 0.52 | In 20% of decks, 52% of expensive ones, against 27% for Coat of Arms. Completes a combo: Infinite creature tokens.                                                    |
| Den of the Bugbear             | Mountain                      | €1.77   | 0.38 | In 29% of decks, 32% of expensive ones. Strong synergy (+0.22).                                                                                                       |
| Arena of Glory                 | Mountain                      | €9.27   | 0.62 | In 27% of decks, 61% of expensive ones.                                                                                                                               |
| Staff of Domination            | Thrill of Possibility         | €11.10  | 0.67 | In 27% of decks, 58% of expensive ones, against 29% for Thrill of Possibility. Completes a combo: Infinite creature tokens. Strong synergy (+0.23). Fills a draw gap. |
| Thousand-Year Elixir           | Battle Squadron               | €15.35  | 0.79 | In 33% of decks, 66% of expensive ones, against 20% for Battle Squadron. Completes a combo: Infinite creature LTB. Strong synergy (+0.28).                            |
| Ashnod's Altar                 | Goblin Motivator              | €10.17  | 0.57 | In 23% of decks, 57% of expensive ones, against 27% for Goblin Motivator. Completes a combo: Infinite colorless mana.                                                 |
| Mass Hysteria                  | Goblin Grenade                | €1.28   | 0.30 | In 18% of decks, 38% of expensive ones, against 33% for Goblin Grenade. Completes a combo: Infinite commander casts.                                                  |
| Three Tree City                | Mountain                      | €19.36  | 0.70 | In 29% of decks, 64% of expensive ones. Strong synergy (+0.23).                                                                                                       |
| Goblin Sharpshooter            | Siege-Gang Lieutenant         | €20.51  | 0.64 | In 25% of decks, 62% of expensive ones, against 27% for Siege-Gang Lieutenant. Completes a combo: Infinite damage. Strong synergy (+0.2).                             |
| Mana Echoes                    | Fire Diamond                  | €27.22  | 0.72 | In 17% of decks, 54% of expensive ones, against 17% for Fire Diamond. Completes a combo: Infinite colorless mana. Fills a ramp gap.                                   |
| Torch Courier                  | Battle Cry Goblin             | €0.11   | 0.19 | In 22% of decks, 30% of expensive ones, against 37% for Battle Cry Goblin. Completes a combo: Infinite death triggers.                                                |
| Ruby Medallion                 | Abrade                        | €11.33  | 0.36 | In 50% of decks, 77% of expensive ones, against 40% for Abrade.                                                                                                       |
| Cavern of Souls                | Temple of the False God       | €37.90  | 0.73 | In 22% of decks, 76% of expensive ones, against 6% for Temple of the False God.                                                                                       |
| Goblin Lackey                  | Goro-Goro, Disciple of Ryusei | €14.85  | 0.38 | In 42% of decks, 66% of expensive ones, against 28% for Goro-Goro, Disciple of Ryusei. Strong synergy (+0.35).                                                        |
| Phyrexian Altar                | Goblin Surprise               | €42.41  | 0.63 | In 15% of decks, 61% of expensive ones, against 24% for Goblin Surprise. Completes a combo: Infinite colored mana.                                                    |
| Nykthos, Shrine to Nyx         | Hall of Echoes                | €38.92  | 0.58 | In 20% of decks, 67% of expensive ones, against 5% for Hall of Echoes.                                                                                                |
| Hexing Squelcher               | Empty the Warrens             | €21.38  | 0.34 | In 42% of decks, 67% of expensive ones, against 32% for Empty the Warrens. Strong synergy (+0.21).                                                                    |
| Jeska's Will                   | Moria Marauder                | €33.65  | 0.46 | Game Changer. In 26% of decks, 79% of expensive ones. Fills a draw gap.                                                                                               |
| Bloodstained Mire              | Mountain                      | €17.87  | 0.25 | In 25% of expensive decks.                                                                                                                                            |
| Wooded Foothills               | Mountain                      | €16.92  | 0.23 | In 23% of expensive decks.                                                                                                                                            |
| Gamble                         | Beetleback Chief              | €16.61  | 0.22 | Game Changer. In 24% of decks, 66% of expensive ones.                                                                                                                 |
| Sokenzan, Crucible of Defiance | Mountain                      | €2.81   | 0.10 | In 11% of expensive decks.                                                                                                                                            |
| Gemstone Caverns               | Mountain                      | €39.52  | 0.32 | In 32% of expensive decks.                                                                                                                                            |
| Arid Mesa                      | Mountain                      | €27.84  | 0.23 | In 24% of expensive decks.                                                                                                                                            |
| Scalding Tarn                  | Mountain                      | €28.11  | 0.22 | In 22% of expensive decks.                                                                                                                                            |
| Deflecting Swat                | Boggart Shenanigans           | €64.10  | 0.38 | Cheap interaction. In 23% of decks, 80% of expensive ones.                                                                                                            |
| Ancient Tomb                   | War Room                      | €104.05 | 0.39 | Fast mana. In 11% of decks, 67% of expensive ones. Game Changer.                                                                                                      |
| Chrome Mox                     | Patchwork Banner              | €88.92  | 0.26 | Game Changer. In 6% of decks, 51% of expensive ones. Fills a ramp gap.                                                                                                |
| The One Ring                   | Faithless Looting             | €102.47 | 0.14 | Card engine. In 9% of decks, 49% of expensive ones. Fills a draw gap. Game Changer.                                                                                   |
| Wheel of Fortune               | Gempalm Incinerator           | €267.87 | 0.14 | In 8% of decks, 60% of expensive ones, against 36% for Gempalm Incinerator. Fills a draw gap.                                                                         |

#### 5000 EUR: spent €1260.43, 59 cards bought, bracket 4

Why it stops: Nothing else is clearly better than a card in the deck, at any price, so €3725.98 stays unspent.

Foundation buys (27, €153.95): Howlsquad Heavy €1.65, Arcane Signet €0.36, Patriar's Seal €4.70, Mind Stone €0.18, Mana Vault €61.85, Goblin Bombardment €2.22, Siege-Gang Commander €0.21, Hobgoblin Bandit Lord €4.96, Goblin Trashmaster €5.97, Goblin War Strike €0.70, Conspicuous Snoop €4.15, Skullclamp €4.29, Muxus, Goblin Grandee €11.21, Swiftfoot Boots €0.96, Impact Tremors €1.98, Goblin Chieftain €3.55, Krenko's Command €0.13, Goblin Recruiter €3.95, Dragon Fodder €0.07, Skirk Prospector €0.16, Goblin Instigator €0.30, Kiki-Jiki, Mirror Breaker €7.20, Purphoros, God of the Forge €22.34, Hordeling Outburst €0.16, Legion Warboss €0.49, General Kreat, the Boltbringer €7.31, Lightning Greaves €2.90

Upgrades (32, €1106.48):

| Buy                            | Replaces                      | Price   | Gain | Why                                                                                                                                                                   |
| ------------------------------ | ----------------------------- | ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Castle Embereth                | Mountain                      | €0.28   | 0.47 | In 40% of decks. Strong synergy (+0.24).                                                                                                                              |
| Thornbite Staff                | Volley Veteran                | €7.01   | 0.68 | In 27% of decks, 63% of expensive ones, against 25% for Volley Veteran. Completes a combo: Infinite creature tokens. Strong synergy (+0.23).                          |
| Umbral Mantle                  | Coat of Arms                  | €5.52   | 0.52 | In 20% of decks, 52% of expensive ones, against 27% for Coat of Arms. Completes a combo: Infinite creature tokens.                                                    |
| Den of the Bugbear             | Mountain                      | €1.77   | 0.38 | In 29% of decks, 32% of expensive ones. Strong synergy (+0.22).                                                                                                       |
| Arena of Glory                 | Mountain                      | €9.27   | 0.62 | In 27% of decks, 61% of expensive ones.                                                                                                                               |
| Staff of Domination            | Thrill of Possibility         | €11.10  | 0.67 | In 27% of decks, 58% of expensive ones, against 29% for Thrill of Possibility. Completes a combo: Infinite creature tokens. Strong synergy (+0.23). Fills a draw gap. |
| Thousand-Year Elixir           | Battle Squadron               | €15.35  | 0.79 | In 33% of decks, 66% of expensive ones, against 20% for Battle Squadron. Completes a combo: Infinite creature LTB. Strong synergy (+0.28).                            |
| Ashnod's Altar                 | Goblin Motivator              | €10.17  | 0.57 | In 23% of decks, 57% of expensive ones, against 27% for Goblin Motivator. Completes a combo: Infinite colorless mana.                                                 |
| Mass Hysteria                  | Goblin Grenade                | €1.28   | 0.30 | In 18% of decks, 38% of expensive ones, against 33% for Goblin Grenade. Completes a combo: Infinite commander casts.                                                  |
| Three Tree City                | Mountain                      | €19.36  | 0.70 | In 29% of decks, 64% of expensive ones. Strong synergy (+0.23).                                                                                                       |
| Goblin Sharpshooter            | Siege-Gang Lieutenant         | €20.51  | 0.64 | In 25% of decks, 62% of expensive ones, against 27% for Siege-Gang Lieutenant. Completes a combo: Infinite damage. Strong synergy (+0.2).                             |
| Mana Echoes                    | Fire Diamond                  | €27.22  | 0.72 | In 17% of decks, 54% of expensive ones, against 17% for Fire Diamond. Completes a combo: Infinite colorless mana. Fills a ramp gap.                                   |
| Torch Courier                  | Battle Cry Goblin             | €0.11   | 0.19 | In 22% of decks, 30% of expensive ones, against 37% for Battle Cry Goblin. Completes a combo: Infinite death triggers.                                                |
| Ruby Medallion                 | Abrade                        | €11.33  | 0.36 | In 50% of decks, 77% of expensive ones, against 40% for Abrade.                                                                                                       |
| Cavern of Souls                | Temple of the False God       | €37.90  | 0.73 | In 22% of decks, 76% of expensive ones, against 6% for Temple of the False God.                                                                                       |
| Goblin Lackey                  | Goro-Goro, Disciple of Ryusei | €14.85  | 0.38 | In 42% of decks, 66% of expensive ones, against 28% for Goro-Goro, Disciple of Ryusei. Strong synergy (+0.35).                                                        |
| Phyrexian Altar                | Goblin Surprise               | €42.41  | 0.63 | In 15% of decks, 61% of expensive ones, against 24% for Goblin Surprise. Completes a combo: Infinite colored mana.                                                    |
| Nykthos, Shrine to Nyx         | Hall of Echoes                | €38.92  | 0.58 | In 20% of decks, 67% of expensive ones, against 5% for Hall of Echoes.                                                                                                |
| Hexing Squelcher               | Empty the Warrens             | €21.38  | 0.34 | In 42% of decks, 67% of expensive ones, against 32% for Empty the Warrens. Strong synergy (+0.21).                                                                    |
| Jeska's Will                   | Moria Marauder                | €33.65  | 0.46 | Game Changer. In 26% of decks, 79% of expensive ones. Fills a draw gap.                                                                                               |
| Bloodstained Mire              | Mountain                      | €17.87  | 0.25 | In 25% of expensive decks.                                                                                                                                            |
| Wooded Foothills               | Mountain                      | €16.92  | 0.23 | In 23% of expensive decks.                                                                                                                                            |
| Gamble                         | Beetleback Chief              | €16.61  | 0.22 | Game Changer. In 24% of decks, 66% of expensive ones.                                                                                                                 |
| Sokenzan, Crucible of Defiance | Mountain                      | €2.81   | 0.10 | In 11% of expensive decks.                                                                                                                                            |
| Gemstone Caverns               | Mountain                      | €39.52  | 0.32 | In 32% of expensive decks.                                                                                                                                            |
| Arid Mesa                      | Mountain                      | €27.84  | 0.23 | In 24% of expensive decks.                                                                                                                                            |
| Scalding Tarn                  | Mountain                      | €28.11  | 0.22 | In 22% of expensive decks.                                                                                                                                            |
| Deflecting Swat                | Boggart Shenanigans           | €64.10  | 0.38 | Cheap interaction. In 23% of decks, 80% of expensive ones.                                                                                                            |
| Ancient Tomb                   | War Room                      | €104.05 | 0.39 | Fast mana. In 11% of decks, 67% of expensive ones. Game Changer.                                                                                                      |
| Chrome Mox                     | Patchwork Banner              | €88.92  | 0.26 | Game Changer. In 6% of decks, 51% of expensive ones. Fills a ramp gap.                                                                                                |
| The One Ring                   | Faithless Looting             | €102.47 | 0.14 | Card engine. In 9% of decks, 49% of expensive ones. Fills a draw gap. Game Changer.                                                                                   |
| Wheel of Fortune               | Gempalm Incinerator           | €267.87 | 0.14 | In 8% of decks, 60% of expensive ones, against 36% for Gempalm Incinerator. Fills a draw gap.                                                                         |

## T-173: deck builder and upgrader quality fixes (audit A-deck-quality)

Branch t/T-173. Real data: `data` branch of 2026-12-15. Before = main at 2a68839d; after = t/T-173. The audit's 66 builds
(11 commanders x 50/200/500 EUR x empty and stand-in collections, docs/audit/deck-quality.md) and the T-152 goldfish
(docs/t152/goldfish-budgets.mjs, 2000 games, key turn = commander cast or combo, lower is faster).

### What changed

1. **Money for lands.** Before spells are bought, the land step runs dry on lands under 1 EUR (RESERVE_LAND_EUR) and
   their price is kept back. Command Tower is in all 20 multicolour 50 EUR decks (was 14 of 20).
2. **Price ceiling in the first pass.** A buy costs at most 3 x (money left / open nonland slots) (PRICE_CEILING_FACTOR);
   dearer cards wait for the upgrade stage. A last fill (buys at 1 %+ inclusion, then without the ceiling) runs before
   basics take spell slots. Thrasios + Tymna 200 EUR: 47 lands -> 33; 50 EUR: 69 -> 54 (the page has few cheap cards;
   the shortfall now says "the budget ran out").
3. **Fetchlands are sources.** `landSources` (build/stats.ts) is the one rule for the stats, the builder and the
   upgrader (`landMakes` is now an alias): a fetchland counts the colours it fetches, so it no longer uses the
   colourless-land cap. A typed fetchland comes in only with 2 basics of each type it fetches (4 when it fetches one
   type), in the builder and the upgrader (`fetchWants`); one with nothing to fetch never comes in.
4. **Basics by Karsten.** Each basic goes to the colour with the lowest sources / need, need being Karsten's 99-card
   count for the commander or the 3rd most demanding spell (`colourNeeds`). Edgar 50 EUR: W 10 / R 7 sources -> 17 / 16;
   Omnath 50: W 7 / U 7 / R 8 -> 16 / 16 / 14; Ur-Dragon 50: W/U/B 6/6/6 -> 11/10/13.
5. **Role minimums kept.** No swap takes a role below its minimum unless the incoming card fills it. Yuriko 500 EUR
   keeps 2 of 2 wipes (was 0). A short role says its cause: "the budget ran out", "bracket N keeps the others out",
   "not enough in your collection", or "an upgrade swapped one out".
6. **Bracket option** (`BuildOptions.bracket`, `UpgradeOptions.bracket`, default 3; web `BuildParams.bracket` wired):
   Game Changers, fast mana Game Changers and extra-turn cards stay under BRACKET_LIMITS, no two-card combo below 4, no
   mass land denial below 5. 66 builds: B2 10 / B3 5 / B4 46 / B5 5 -> B2 21 / B3 45.
7. **Land count from the spells:** 31.42 + 3.13 x avg MV - 0.28 x cheap (MV <= 2) ramp and draw, 32..40, unless the
   caller sets one (`landsFor`). Targets now 33-40 (was 37 everywhere).
8. **One floor of basics** (`basicFloor`: 10 or a quarter of the lands): the first pass keeps it too. Builds under 10
   basics: 13 -> 0 (Edgar mid 200 had 4).

### Before and after (66 builds)

|                                                 | before                   | after                                 |
| ----------------------------------------------- | ------------------------ | ------------------------------------- |
| Builds over 40 lands                            | 8 (worst 69)             | 1 (Thrasios 50 EUR empty, 54: budget) |
| Multicolour 50 EUR builds without Command Tower | 6 of 20                  | 0 of 20                               |
| Mean of min(sources / Karsten need) per deck    | 0.85 (min 0.26)          | 0.91 (min 0.36)                       |
| Builds under 10 basics                          | 13                       | 0                                     |
| Brackets                                        | B2 10, B3 5, B4 46, B5 5 | B2 21, B3 45                          |

### Goldfish (T-152 script): mean key turn, before -> after

| Commander              | EUR  | key before | key after | bracket before | after | spent before | after   |
| ---------------------- | ---- | ---------- | --------- | -------------- | ----- | ------------ | ------- |
| Edgar Markov           | 0    | 7.31       | 6.98      | B2             | B2    | 0            | 0       |
| Edgar Markov           | 50   | 6.33       | 6.07      | B2             | B2    | 49.95        | 49.95   |
| Edgar Markov           | 200  | 6.39       | 6.13      | B4             | B3    | 199.63       | 199.11  |
| Edgar Markov           | 500  | 6.08       | 5.94      | B4             | B3    | 472.89       | 462.5   |
| Edgar Markov           | 1000 | 6.00       | 5.97      | B4             | B3    | 975.63       | 973.04  |
| Edgar Markov           | 2000 | 6.13       | 5.94      | B4             | B3    | 1422.96      | 1312.24 |
| Atraxa                 | 0    | 5.82       | 5.90      | B2             | B2    | 0            | 0       |
| Atraxa                 | 50   | 5.19       | 5.12      | B3             | B3    | 49.9         | 49.86   |
| Atraxa                 | 200  | 4.81       | 4.61      | B4             | B3    | 198.85       | 197.29  |
| Atraxa                 | 500  | 4.36       | 4.32      | B4             | B3    | 494.28       | 478.37  |
| Atraxa                 | 1000 | 4.41       | 4.29      | B5             | B3    | 878.7        | 737.18  |
| Atraxa                 | 2000 | 4.35       | 4.19      | B5             | B3    | 1813.02      | 1678.87 |
| Zethi                  | 0    | 3.29       | 3.25      | B2             | B2    | 0            | 0       |
| Zethi                  | 50   | 3.10       | 3.21      | B4             | B2    | 49.7         | 47.69   |
| Zethi                  | 200  | 3.19       | 3.27      | B4             | B3    | 194.78       | 194.04  |
| Zethi                  | 500  | 3.17       | 3.19      | B5             | B3    | 313.44       | 219.86  |
| Zethi                  | 1000 | 3.15       | 3.19      | B5             | B3    | 769.9        | 670.81  |
| Zethi                  | 2000 | 3.15       | 3.19      | B5             | B3    | 769.9        | 670.81  |
| The Ur-Dragon          | 0    | 8.46       | 8.40      | B2             | B2    | 0            | 0       |
| The Ur-Dragon          | 50   | 9.27       | 9.15      | B2             | B2    | 49.96        | 49.92   |
| The Ur-Dragon          | 200  | 9.22       | 8.89      | B3             | B2    | 199.36       | 198.95  |
| The Ur-Dragon          | 500  | 8.98       | 8.81      | B4             | B3    | 496.65       | 489.9   |
| The Ur-Dragon          | 1000 | 8.80       | 8.77      | B4             | B3    | 788.76       | 859.92  |
| The Ur-Dragon          | 2000 | 8.66       | 8.56      | B4             | B3    | 777.56       | 768.42  |
| Krenko                 | 0    | 3.91       | 3.91      | B2             | B2    | 0            | 0       |
| Krenko                 | 50   | 3.96       | 4.02      | B4             | B2    | 49.51        | 49.51   |
| Krenko                 | 200  | 3.95       | 3.91      | B4             | B2    | 197.37       | 195.7   |
| Krenko                 | 500  | 3.96       | 3.91      | B4             | B2    | 475.88       | 432.93  |
| Krenko                 | 1000 | 3.88       | 3.91      | B4             | B2    | 581.47       | 432.93  |
| Krenko                 | 2000 | 3.88       | 3.91      | B4             | B2    | 581.47       | 432.93  |
| Meren of Clan Nel Toth | 0    | 3.93       | 3.99      | B2             | B2    | 0            | 0       |
| Meren of Clan Nel Toth | 50   | 3.90       | 3.78      | B2             | B2    | 48.17        | 49.29   |
| Meren of Clan Nel Toth | 200  | 3.92       | 3.79      | B4             | B3    | 198.19       | 196.68  |
| Meren of Clan Nel Toth | 500  | 3.98       | 3.90      | B4             | B3    | 477.17       | 408.35  |
| Meren of Clan Nel Toth | 1000 | 3.99       | 3.95      | B5             | B3    | 893.94       | 702.73  |
| Meren of Clan Nel Toth | 2000 | 3.99       | 3.95      | B5             | B3    | 893.94       | 702.73  |

32 of 36 rows are as fast or faster; Zethi is 0.02-0.11 turns slower (Teferi's Protection, its two-card combo, is out
at bracket 3) and Krenko 50 / 1000 +0.03 to +0.06.

### Gates

- `test/gate/t152-real.test.ts`: on main one paired difference fails (Zethi 200 vs 50 EUR, +0.09 turns). On T-173 that
  one passes and Meren 500 vs 50 EUR fails (+0.11): Meren's 50 EUR deck got 0.12 turns faster (3.90 -> 3.78) and its 500
  EUR deck 0.08 faster (3.98 -> 3.90). The Zethi stop sentence assertion now accepts the bracket-3 stop ("The next card
  worth buying, Tundra, costs ..."), since Zethi buys no more Game Changers.
- `test/gate/p2-real.test.ts` fails the same way on main and on T-173 (The Locust God at 30 EUR, draw over).
- New `test/gate/t173-real.test.ts` (66 builds): legal, in budget, bracket <= 3, 32-40 land target, Command Tower in
  multicolour decks, the basic floor, 2+ basics per fetched type, no "swapped one out" shortfall, Yuriko 500 keeps 2 wipes.

### Not done (audit items 9-15)

Top-N cap / higher minGain for the upgrader (9), castability factor (10), Karsten floors in the upgrader's land swaps
(11: Atraxa 50 EUR still ends with 1 Forest after upgrades), curve factor (14) and Spellbook `bracketTag` (15).
Item 12 (shortfall cause) and 13 (1 % inclusion floor for role buys) are done.

### T-173 review round (bracket picker, bracket stops, fetch targets, multicolour fixing)

- Bracket picker on the deck builder (default 3) and the upgrader ("Auto": the deck's own bracket, at least 3).
  A swap that does not add to a cap is allowed (a Game Changer for a Game Changer in a deck past its bracket).
- Stop sentences name what the bracket keeps out, e.g. Zethi 500 EUR: "Not bought on purpose: Hullbreaker Horror,
  Smothering Tithe and 8 more would each take the deck past bracket 3 (Clash)." Same for Edgar and Yuriko at 500.
- Fetch targets: lands with basic land types count (CR 305.6); only the colours a swap changes are checked; a
  fetchland with nothing to fetch never comes in and blocks nothing.
- Fixing: the land reserve covers lands up to max(1 EUR, 3 EUR with 3+ colours, 4 x budget / 99) in multicolour
  decks; bought lands untapped first, tapped next, Evolving Wilds-style last. The upgrader's land swaps never make
  the colour furthest below its Karsten need worse (audit item 11). Role minimums use a looser ceiling (5x).
- Structured `Shortfall.cause`: budget, bracket, collection or upgrade.

| 66 builds                                     | main               | T-173 round 1 | T-173 review       |
| --------------------------------------------- | ------------------ | ------------- | ------------------ |
| Mean min(sources / need)                      | 0.85               | 0.91          | 0.93               |
| Lowest min(sources / need)                    | 0.26               | 0.36          | 0.46               |
| Thrasios + Tymna 200 EUR empty: basics, ratio | 47, 0.42           | 28, 0.36      | 23, 0.58           |
| Thrasios + Tymna 50 EUR empty: card draw      | 9 of 10 (69 lands) | 3 of 10       | 7 of 10 (53 lands) |
| Atraxa mid 500 EUR: ratio (basics)            | 0.79 (8)           | 0.61 (10)     | 0.71 (10)          |

Atraxa mid 500 stays below main because main ran 8 basics, under the shared floor of 10.
T-152 gate: Meren 1000 vs 50 EUR fails by 0.14 turns (round 1: 500 vs 50, 0.11). Its 50 EUR deck sped up the most;
every Meren budget is still faster than on main. P2 gate: The Locust God fails as on main.
