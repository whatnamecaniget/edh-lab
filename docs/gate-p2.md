# Gate P2: F4, F5, F6, F8 verification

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

1. F4: no stored Opus review of a top-10; the review above is by the verifier. Recommended: an Opus pass over the table in this file (or over the owner's real collection once imported). Possible ranker tuning: owned commanders could get a small boost so an unowned commander in the same colours (Prossh over Korvold) does not outrank an owned one.
2. F5: "within targets" holds only as designed. Role caps are lifted when the alternative is a basic land: 58 of 80 real-data decks have a role over its max (ramp 36, draw 21, removal 19), flagged `over` in the role report. Minimums are met in 79 of 80 decks. If "within targets" must be strict, change the cap rule or the wording.
3. F6: the Cardmarket Wants format (`<qty> <name>`, full `Front // Back` names) has never been checked by a live import. The UI keeps the caveat. Verify once with a double-faced card in a new Wants list. The baseline win test runs on the 8-commander sample fixture, not the full data.
4. F8: no gauntlet consumer exists (F9, phase 4). The JSON contains illegal decks too, with `legal: false`; the runner must skip or flag them. Archidekt fetch from the browser relies on CORS (unverified live; the page falls back to paste).
5. CI: `ci-status` is at 21e185c, not at main HEAD 73a4fa1. Lighthouse/axe numbers above are from the earlier sha.
6. Partner pairs have no EDHREC page (T-061, todo), so ranker and builder cannot score them from EDHREC; the builder merges both commanders' pages instead.
7. Visual review per-screen scores are not stored in the repo; only per-task aggregates.
8. Added: `packages/core/test/gate/p2-real.test.ts` (skipped without `EDH_DATA_DIR`, so `pnpm test` stays hermetic). Cards, combos and EDHREC are gunzipped from `origin/data` into the directory; `roles.json` is copied as is.
