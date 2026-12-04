# Gate P2: F4, F5, F6, F8 verification

## Recheck after T-061 to T-064 (2026-12-04): gate passes

Independent recheck on local `main` c97f1d4 (T-062 ranker coverage and cost cap, T-063 role counts, T-061/T-064 partner pairs) against the `data` snapshot b24326b (nightly 2026-12-04T03:45Z). `EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/gate`: 4 of 4 pass, three runs in a row.

| Feature | Result  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F4      | PASS    | Collections A (seeded), B (mono-white tokens), C (budget) and D (Golgari), ranked as the commanders page does (partner pairs on): 0 of 40 top-10 entries need a colour with 0 owned nonland cards (was 9 of 10 in B, 4 of 10 in D). Korvold 57.5 above Prossh 56.5 in A (was 56.0 / 56.0). Ranking time, median of 3 warm runs: 150 to 320 ms per collection (up to 485 ms with parallel sessions on the machine), limit 500 ms. Review below.        |
| F5      | PASS    | 80 decks (40 commanders x budgets 0 and 30): 80 of 80 validate, 0 of 80 flag a role `over` (was 58). Counting spells + utility lands, as before T-063, still gives 58 (ramp 36, draw 21, removal 19), so the drop is the new count, not changed picks. Each role count equals its nonland picks. Minimums met in 79 of 80 (Ayula, owned only, 1 board wipe short, reported as a shortfall). Highest spend EUR 29.99 of 30. Slowest build 24 to 51 ms. |
| F6      | PARTIAL | Unchanged. The Cardmarket Wants format needs one live import by the owner (non-blocking, flagged).                                                                                                                                                                                                                                                                                                                                                    |
| F8      | PASS    | Unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                            |

**Gate P2: PASS.** F4, F5 and F8 pass. F6 is partial only for the live Cardmarket check, which the owner has to do once; it does not block.

### F4 review (independent Opus reviewer). Verdict: PASS

- **A (749 cards).** Krenko 62.8, Korvold 57.5 (owned), Prossh 56.5, Atraxa 54.6, then Ovika, The Locust God, Slimefoot and Squee, The Great Goblin, Zada, Kykar (all unowned, EUR 13 to 135). Same list as before; only Korvold and Prossh swap, now by a full point because the cost score caps each card at EUR 20 (Korvold still shows EUR 370 to buy, Bayou included). Every colour of every entry has 84 or more owned cards. Sensible.
- **B (280 cards, 220 white).** Myrel, Karn Legacy Reforged, Elesh Norn, Delney, Anti-Venom, Zhulodok, Cloud, Giada, Ultima, Light-Paws. All 7 mono-white commanders in the cache are in it; the other 3 are colourless. Scores are low (27 to 8), which is honest for a thin pile of token cards. Acceptable. Nit: a colourless commander has coverage 1 by definition, so Karn (#2) ranks on the 60 colourless staples alone and ignores the 220 white cards. Fine for now; revisit if owners report it.
- **C (300 budget cards, all colours).** Shiko and Narset, Niv-Mizzet Parun (Curiosity combo complete), Kalamax, Zinnia, Terra, Saheeli, Dr. Madison Li, Caesar, Rootha, Jace. Buy EUR 20 to 146, every colour 26 to 42 owned cards. Sensible.
- **D (356 cards: 179 B, 91 G, 20 BG, 60 colourless, 8 B/G commanders).** Re-created from the description above, so the owned commanders differ from the earlier throwaway run. Top 10: eight mono-black commanders, Karn, owned Syr Konrad at #10. Teysa, Korvold, Muldrotha and Juri are gone. The owned BG commanders (Mycotyrant #13, Meren #16, Grist #17) sit just below, within 3 points; the collection is two-thirds black, so mono-black leading is right. No owned-commander bonus, as decided above; the "Commander owned" filter covers "what can I play now".
- Follow-up already carded: T-065 shows coverage on the commanders page ("You own no red cards").

Test changes (`packages/core/test/gate/p2-real.test.ts`): the coverage check ranks with `includePairs: true` (the commanders page default), times the median of 3 warm runs, and has a 60 s test timeout (16 full rankings went past the 5 s default). F5 rows add `overWithLands`, the pre-T-063 count, for comparison.

## First run (2026-12-04)

Run on 2026-12-04 against `origin/main` 73a4fa1 and the `data` branch snapshot built 2026-12-04 (490 EDHREC commander pages). `pnpm check` clean; `pnpm test`: core 652 passed (79 skipped = real-data suites that need `EDH_DATA_DIR` / `EDH_CARDS_JSON`), data 83 passed, web 106 passed.

| Feature | Done-when check (docs/PLAN.md)                                         | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Result  |
| ------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| F4      | Top-10 for a test collection passes an Opus review against EDHREC data | No stored Opus review artifact existed. Existing unit tests: `packages/core/test/rank/rank.test.ts` (about 45 tests: staples, synergy, combos, cost, viability, ordering) and `packages/core/test/rank/sample.test.ts` (8 real commanders; Edgar/Krenko/Lathril on top). T-049 notes "opus reviewed ranker/upgrader" (ops/TASKS.md:273) but with no recorded top-10 verdict. **Review done here** on the full data (new `packages/core/test/gate/p2-real.test.ts`, "F4: top-10 ..." passes): 749-card seeded collection (60% of the 200 most-included cards, commander + 55% of the top 100 of Atraxa, Korvold, Krenko, plus 500 random cards), 490 commanders ranked in 245 ms. See "F4 review" below. Judgement: sensible; it is a self-review by the verifier, not a separate Opus pass.                                                                                                                                 | PARTIAL |
| F5      | Every auto-built deck validates; role counts within targets            | `packages/core/test/build/scenarios.test.ts`: 27 generated scenarios (8 real-data sample commanders x 3 collections plus partners, Background pair, colourless, five-colour, thin, budget, empty), each with 5 tests (CR 903.5 validates, CR 903.4 identity/budget, role report, role minimums, explained picks): 167 tests pass. **Added real-data property check** ("F5: every auto-built deck validates ..."): 40 commanders (top-10 ranked for the collection plus 30 spread across EDHREC popularity, 1-5 colours) x 2 budgets (0 and 30 EUR) = 80 decks: 80/80 pass `validateCommanderDeck` with 0 errors, spend never over budget, role report consistent (every count below min is flagged `short` with a shortfall, every count above max is flagged `over`). Slowest build 45 ms. Role counts: 79 of 80 decks meet every role minimum; the one miss (Ayula, owned only) is 1 board wipe, reported as a shortfall. | PASS    |
| F6      | Cardmarket Wants export format; picks beat random on value score       | `packages/core/test/upgrade/upgrade.test.ts` (24 tests with `src/pod`, all pass): "Cardmarket Wants: one '<qty> <name>' line per card, full double-faced name" (export.ts:19), "CSV: header, RFC 4180 quoting and CRLF, two decimals". "picks beat a random baseline on value over >= 20 scenarios" (line 199): held-out value measure (inclusion gain per EUR, not the ranker's own score), 20 random draws per scenario, picks win in every scenario that buys something (`expect(wins).toBe(used)`, `used >= 20`). Also budget/price guards (NaN, negative, none). Format is from help pages only, never a live Cardmarket import (export.ts:1-10).                                                                                                                                                                                                                                                                      | PARTIAL |
| F8      | Pod decks validate and join the gauntlet (JSON export)                 | `apps/web/src/lib/pod/pod.test.ts`: "CR 903.5a: a 100-card list validates and gets a bracket", short list is illegal but still estimated, no-commander waits for a pick; `packages/core/src/pod/pod.test.ts` "gauntlet export lists commanders and cards by oracle id" (round-trips through JSON). Export is `buildGauntlet` (core/src/pod/gauntlet.ts, schema 1, decks keyed by oracle id with `legal`, `bracket`, `power`); e2e `pod.spec.ts:163` "export writes the gauntlet JSON" (CI only, e2e green on ci-status). No gauntlet runner exists yet (F9, phase 4): "joins the gauntlet" is verified only up to the export format.                                                                                                                                                                                                                                                                                        | PASS    |

## F4 review (real data)

Collection: 749 distinct cards, all of it plausible for one player: staples, three finished archetypes (Atraxa, Korvold, Krenko), noise. EDHREC popularity rank is `n` (1 = most played).

| Rank | Commander                 | Colours | Score | EDHREC rank | Owned staples | Complete combos | Buy EUR | Owns commander |
| ---- | ------------------------- | ------- | ----- | ----------- | ------------- | --------------- | ------- | -------------- |
| 1    | Krenko, Mob Boss          | R       | 62.4  | 5           | 82 of 220     | 4               | 136     | yes            |
| 2    | Prossh, Skyraider of Kher | BRG     | 56.0  | 425         | 92 of 247     | 4               | 181     | no             |
| 3    | Korvold, Fae-Cursed King  | BRG     | 56.0  | 63          | 93 of 247     | 5               | 370     | yes            |
| 4    | Atraxa, Praetors' Voice   | WUBG    | 54.3  | 4           | 105 of 246    | 0               | 229     | yes            |
| 5    | Ovika, Enigma Goliath     | UR      | 53.1  | 204         | 62 of 248     | 2               | 27      | no             |
| 6    | The Locust God            | UR      | 51.6  | 440         | 63 of 248     | 1               | 46      | no             |
| 7    | Slimefoot and Squee       | BRG     | 50.7  | 315         | 80 of 247     | 4               | 135     | no             |
| 8    | The Great Goblin          | BR      | 49.4  | 357         | 73 of 248     | 2               | 20      | no             |
| 9    | Zada, Hedron Grinder      | R       | 48.6  | 119         | 54 of 235     | 1               | 13      | no             |
| 10   | Kykar, Wind's Fury        | WUR     | 48.0  | 148         | 70 of 247     | 0               | 54      | no             |

Collection-blind EDHREC top-10 for comparison: Y'shtola, Edgar Markov, The Ur-Dragon, Atraxa, Krenko, Vivi Ornitier, Teval, Sauron, Kaalia, Fire Lord Azula. Only Atraxa and Krenko overlap, so the ranker reacts to the collection.

Judgement:

- Good: all three built archetypes are in the top 4; the rest are commanders in the same colours as the owned cards (red goblin/aggro, BRG, UR) that reuse the staples and red/black cards the collection already has. Costs are in the right order (cheap commanders with few missing pieces sit at ranks 5 to 9).
- Questionable: Prossh (not owned, EDHREC rank 425) sits above owned Korvold (BRG, same pool) and Atraxa has 0 complete combos but still lands at 4 on staples. Ranks 5 to 10 are all commanders the player does not own: expected for a staples-driven score, but a player who wants "what can I play now" should use the `ownedCommandersOnly` option (exists in core; confirm it is a toggle in the commanders page).
- Not a real Opus review: the task text asks for one, and none is recorded. Treat F4 as PARTIAL until an Opus pass reads this table (and ideally the owner's real collection).

## CI numbers

`origin/ci-status` `latest.json`: sha `21e185ca` (T-046 merge), finished 2026-12-04T09:44Z, ok = true. It is **not** `origin/main` HEAD (`73a4fa1`, two commits later: T-049 merge and ops). The T-049 changes are not covered yet.

| Metric     | Value                                                                | Needed     | Result |
| ---------- | -------------------------------------------------------------------- | ---------- | ------ |
| Lighthouse | perf 100, a11y 100 (5 runs: 100 each), LCP 827 ms, TBT 18, CLS 0.032 | perf >= 90 | PASS   |
| Lighthouse | a11y 100                                                             | >= 95      | PASS   |
| axe        | 0 serious, 0 critical                                                | 0          | PASS   |
| Steps      | check, test, build, e2e, screens, lighthouse all success             |            | PASS   |

Screens captured include commanders, decks, pod, lab at 390/768/1440 in both themes. Re-confirm after the next CI run reaches 73a4fa1 or later.

## Visual review (from ops/TASKS.md)

Only the aggregate per task is recorded in the repo; per-screen scores are not (they were in the reviewer's reports).

| Task  | Screen                                                | Visual avg                       | Lowest | Result |
| ----- | ----------------------------------------------------- | -------------------------------- | ------ | ------ |
| T-042 | Commanders (F4 UI)                                    | about 8.3                        | 8      | PASS   |
| T-044 | Deck builder (F5 UI)                                  | about 8.1                        | 7.5    | PASS   |
| T-046 | Upgrader (F6 UI)                                      | about 8.1 (the 768 px sets: 7.9) | 7      | PASS   |
| T-047 | Pod (F8)                                              | about 8.6                        | 7      | PASS   |
| T-049 | Polish (commanders page, deck list tiles/list toggle) | 8.1                              | 7      | PASS   |

Every task meets avg >= 8 and no score under 7 (a 7 is the floor, not under it). The 768 px set of the upgrader averaged 7.9, below 8 on its own, and was recorded as a nit (label wrap).

## Gaps

Items 1, 2 and 6 are resolved (T-062, T-063, T-061/T-064; see the recheck at the top).

1. F4: no stored Opus review of a top-10; the review above is by the verifier. Recommended: an Opus pass over the table in this file (or over the owner's real collection once imported). Possible ranker tuning: owned commanders could get a small boost so an unowned commander in the same colours (Prossh over Korvold) does not outrank an owned one.
2. F5: "within targets" holds only as designed. Role caps are lifted when the alternative is a basic land: 58 of 80 real-data decks have a role over its max (ramp 36, draw 21, removal 19), flagged `over` in the role report. Minimums are met in 79 of 80 decks. If "within targets" must be strict, change the cap rule or the wording.
3. F6: the Cardmarket Wants format (`<qty> <name>`, full `Front // Back` names) has never been checked by a live import. The UI keeps the caveat. Verify once with a double-faced card in a new Wants list. The baseline win test runs on the 8-commander sample fixture, not the full data.
4. F8: no gauntlet consumer exists (F9, phase 4). The JSON contains illegal decks too, with `legal: false`; the runner must skip or flag them. Archidekt fetch from the browser relies on CORS (unverified live; the page falls back to paste).
5. CI: `ci-status` is at 21e185c, not at main HEAD 73a4fa1. Lighthouse/axe numbers above are from the earlier sha.
6. Partner pairs have no EDHREC page (T-061, todo), so ranker and builder cannot score them from EDHREC; the builder merges both commanders' pages instead.
7. Visual review per-screen scores are not stored in the repo; only per-task aggregates.
8. Added: `packages/core/test/gate/p2-real.test.ts` (skipped without `EDH_DATA_DIR`, so `pnpm test` stays hermetic). Cards, combos and EDHREC are gunzipped from `origin/data` into the directory; `roles.json` is copied as is.

## Opus review

Independent review on 2026-12-04 of d3bc560 (not written by the verifier). Data: `origin/data` snapshot (35,129 cards, 490 EDHREC pages, Spellbook combos, `roles.json`). `EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/gate` passes (3 tests) and reproduces the F4 table above exactly. Extra evidence came from throwaway scripts (`node --experimental-strip-types`, importing `packages/core/src`), not committed.

### F4: ranker top-10. Verdict: FAIL (small fix, card below)

**Collection A (the verifier's seeded 749 cards).** The top-10 is sensible. Krenko is first (EDHREC #5, 54 % of the inclusion mass owned, 4 complete combos that use the commander). The three built archetypes are in the top 4. Ranks 5 to 10 are unowned commanders in the colours the collection is deep in (BRG aristocrats, UR, red goblins), and their costs are low (EUR 13 to 54). The UI has a "Commander owned" filter (`Board.svelte`), which handles "what can I play tonight".

**Prossh (unowned, #2) above Korvold (owned, #3).** The gap is 0.03 points, so this is a tie. The ranker follows the F4 definition here. It counts the commander as a missing piece and prices it, but Prossh costs EUR 0.34, so owning Korvold is worth almost nothing in the score. Korvold scores higher on staples (52 % against 51 %), synergy (50 % against 48 %) and combos (0.86 against 0.80). It loses only on cost: EUR 370 against EUR 181. Most of Korvold's EUR 370 comes from one card. `scoreCost` adds up the plain prices of the 30 most-included missing cards. For Korvold the 29th of those is Bayou: EUR 162.69, 21 % inclusion, a reserved-list dual that 79 % of Korvold decks skip and that no budget builder would buy. Without Bayou, Korvold costs about EUR 207 and ranks clearly above Prossh. With every card price capped at EUR 20, Korvold gets 57.5 and Prossh 56.5. So the inversion is not an ownership defect. It is a **cost-robustness defect**: one expensive card that most decks leave out can decide a ranking. An owned-commander bonus would only hide it.

**Collection B (mono-white tokens, 280 cards, built from card text, not from any EDHREC page).** It holds 220 cheap white token/anthem cards and 60 colourless staples. The top-10 is not acceptable. 9 of the 10 need a colour the player owns **zero** cards of: Éowyn (WUR) #1, Arabella (WR) #2, Caesar (WBR), Zinnia (WUR), Brimaz (WB), Jace (WUBR) and others. Only Myrel (W) at #3 is playable. The cause is in `rank.ts`. Viability counts owned cards _inside_ the identity (subset masks), so W-only cards make a WUR deck "viable 1.00". Cost prices only the 30 most-included missing cards, which for a three-colour list are cheap, and not the ~40 off-colour cards the deck needs. Nothing in the score measures colour coverage. A data limit makes it worse: the cache holds only 7 mono-white commanders (Adeline is just outside the top 500, Darien is not in it).

**Collection D (Golgari graveyard, 350 B/G/colourless cards built from text, 8 owned commanders).** This top-10 is mostly right: Meren #1, then owned Sephiroth, Syr Konrad, Ayara and Braids. But Teysa (WB, 0 white cards) is #4, Korvold (0 red) #6, Muldrotha (0 blue) #7 and Juri (0 red) #10. Each sits above owned, fully playable mono-black commanders. Same defect.

**Collection C (budget 300: cards under EUR 0.50 from the 1,500 most played, all colours).** Sensible. Niv-Mizzet, Parun is #1 with the Curiosity combo complete. Buy costs are EUR 20 to 146 and every colour is covered (31 to 48 cards each).

So the ranker reacts to the collection rather than to popularity. It is not just reproducing the seeded case. But it fails "what the collection supports" when the collection is colour-narrow, and one test collection (B) gets a top-10 that would mislead the user.

A prototype of the fix, applied as a post-process with no ranker change: coverage c = the minimum over the identity colours of min(1, owned nonland cards of that colour / 12), score × (0.4 + 0.6 c), and card prices capped at EUR 20. Results:

- A: unchanged, except Korvold now ranks above Prossh.
- B: the top 4 are all mono-white (Myrel, Elesh Norn, Giada, Delney), then colourless.
- C: unchanged.
- D: all B/G/colourless, with 6 owned commanders in the top 10.

**Proposed card T-062 Core: ranker colour coverage and robust cost (F4)**: phase P2 · priority 1 · model opus/high · paths `packages/core/src/rank/**`, `packages/core/test/rank/**`.

- Goal: add a colour-coverage term. Per identity colour, count the owned nonland cards that contain it (from the existing `countPlayables` buckets, by single colour). Coverage = the minimum over the colours of min(1, n / `minColourCards`, default 12). Apply it as a multiplier on the score, or fold it into the gate and viability, and report it in the breakdown so the UI can say "you own no red cards".
- Goal: make the cost robust. Cap each missing card's price at `maxCardEur` (default 20), or weight it by inclusion, so one low-inclusion luxury card cannot decide a ranking. Keep the commander's own price uncapped.
- Acceptance: unit tests with synthetic fixtures:
  1. A W-only collection ranks a mono-W commander above a WUR commander whose list it covers equally well.
  2. One EUR 150 card at 20 % inclusion does not flip two otherwise tied commanders.
  3. A five-colour commander still needs coverage in all five colours.
  4. Ties are deterministic.
- Acceptance: on real data, re-run `test/gate` and extend `p2-real.test.ts` with a text-built mono-colour collection. No top-10 commander may need a colour with 0 owned nonland cards. Korvold must rank above Prossh in collection A. Ranking time stays under 500 ms. `pnpm check && pnpm test`.

### F5: role counts within targets. Verdict: PASS with follow-up (card below)

The verifier's explanation is wrong. I rebuilt the same 80 decks (40 commanders, budgets 0 and 30, seed 7). The cap-lifting pass (`pickFill(..., liftCaps = true)`) **never fired**: 0 picks carry "Over the … cap", and no deck has a nonland shortfall.

- All 58 decks with a role "over" go over because of **nonbasic lands**. Step 3 (`pickLands`) ignores role caps by design, and `take()` adds a land's Tagger roles to `roleCounts`.
- Examples: Phyrexian Tower (ramp), Otawara, Soaring City (removal), Ziatora's Proving Ground (draw).
- The nonland cards alone are never over a maximum, in 0 of 80 decks. The typical pattern is 16 ramp spells + 1 land against a max of 16, or 14 removal spells + 1 channel land against 14. The excess is at most 3 (Zada, owned only: ramp 19 of 16).
- Minimums: 79 of 80 met. The miss (Ayula, owned only, one board wipe) is reported as a shortfall, as T-043 requires.

Against T-043 ("honouring role targets … role counts within targets"), the spell choices meet the targets. The report flags `over` only because it counts utility lands that replace a basic and cost no spell slot. A player would not call Otawara "too much removal". So the behaviour is right and the report is misleading: the role report says `over` for 58 of 80 (73 %) real-data decks. Do not loosen the gate wording. Fix the count.

**Proposed card T-063 Core+web: role counts treat utility lands separately (F5)**: phase P2 · priority 2 · model sonnet/medium · paths `packages/core/src/build/**`, `packages/core/test/build/**`, `apps/web/src/lib/deckbuild/**`.

- Goal: count only nonland cards in `roleCounts` for the min/max status. Report lands that also fill a role separately (`RoleReport.lands`), shown as "16 + 1 land" in the role table.
- Goal: the cap-lift pass stays as it is. Its "over" status stays and needs a unit test, because real data never exercised it.
- Acceptance: on real data (`test/gate` F5), 0 of 80 decks show `over` from lands alone. Any `over` must come with an "Over the … cap" pick reason. A scenario test forces the cap-lift (a tiny collection that is all ramp) and checks the status and the reason. Existing build scenarios stay green. The role table e2e and screenshots are updated. `pnpm check && pnpm test && pnpm build`.

### Summary

| Feature | Verdict                       | Why                                                                                                                                                                                                                             |
| ------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F4      | FAIL (T-062; PASS on recheck) | The seeded top-10 is sensible (Prossh/Korvold is a 0.03-point tie caused by one EUR 163 card in the cost sum). A mono-white collection gets 9 of 10 commanders needing colours it owns no cards of; a Golgari one gets 4 of 10. |
| F5      | PASS with follow-up (T-063)   | Every deck validates. Nonland role picks are always within [min, max]; "over" comes only from utility lands, and the cap-lift pass never ran. Fix the report, not the gate wording.                                             |
