# T-193 review, round 4 (independent, narrow)

Reviewer: an agent that wrote neither T-193 nor reviews 1 to 3. Branch `t/T-193`: d1524bf8 (what review 3 judged) against
HEAD 830c2743, checked out detached at `D:/Temp/claude/s/297212223250/scratchpad/rv4` (d1524bf8 at
`D:/Temp/claude/s/297212223250/scratchpad/rv4old` for the comparisons, since removed). Card data: `origin/data:cards.v2.json.gz`
(data commit of 2026-12-16 02:12 UTC; a fresh fetch failed, no network, so the local ref was used; its `cards.json.gz` is
byte-identical to the one review 3 used). Scope: only the round 3 fix (diff d1524bf8..830c2743: `triggers.ts`, the
fixture, `reflexive.test.ts`, `engine-effects.md`, `engine-gaps.md`, the report).

## Verdict: APPROVE (1 should-fix, not blocking)

The three new "stay manual" reasons do exactly what the report says and nothing more. All 11 cards that changed from
split to manual change for one of the three reasons; no other verdict changed. The new tests fail on d1524bf8 and pass
on HEAD. All suites pass.

## (1) CombatRestriction out of the whitelist

- `CLOSED_KINDS` (`packages/core/src/engine/effects/triggers.ts:100`) no longer has `CombatRestriction`. The scan gives
  "it uses CombatRestriction" for Ty Lee, Labyrinth Adversary, Taeko, Shriek, Smoke Bomb and Passenger Ferry.
- Review 3's probes (`rv3/probes/p`, re-run on HEAD):
  - Ty Lee (01, "CR Ty Lee"), Labyrinth Adversary (01c), Smoke Bomb (16, "CR Smoke Bomb"): after paying, a
    `Do by hand: a reflexive triggered ability ("when you do")` manual window opens. No "(when you do)" trigger.
  - Taeko had no probe in review 3. I added one: attacks with Bears, pays {U/B}. The same manual window opens, no
    "(when you do)" trigger.
  - The engine still accepts the block (Renegade Tactics too). This is the documented gap: the players enforce it in
    the window.
- Shriek and Passenger Ferry are not split (verdict tests; the scan). They can't be played through yet: Shriek's
  trigger never fires (probes 11, 11b), and Passenger Ferry can't be crewed (probe 36: no abilities offered).
- New `engine-gaps.md` A row, checked:
  - **"Stored, never read":** `interpret.ts` stores the restriction and nothing in `engine/` reads it (review 3,
    unchanged).
  - **CR numbers:** 509.1a and 509.1b match the November 2026 CR text.
  - **"On main too":** Renegade Tactics is accepted as a blocker.
  - **Card list:** matches the scan.
  - **Priority list:** updated to "two found in T-193".
  - **New B row:** "triggers.ts maps no main phase step" is true. `STEP` in `triggers.ts:617` has only upkeep, draw,
    beginCombat and end. The parser makes `{"kind":"Step","step":"PrecombatMain"}` for Shriek.

## (2) Ant-Man, Icewrought Sentry and the "sibling unparsed trigger" rule

- **Probes 23 and 05 (review 3's):** Ant-Man and Icewrought Sentry open the reflexive manual window. No counter is put
  and no creature is tapped before the players act.
- **The rule:** a split is refused when the same face has a Triggered ability whose trigger is `Manual`.
- **Scan:** all 410 "when you do" cards (242 reflexive abilities, 0 parse errors), d1524bf8 against HEAD. Split cards:
  **51 → 40**, as the builder says.
- **Every changed verdict:**

| Card                         | d1524bf8                 | HEAD                                 | Oracle justification                                                                     |
| ---------------------------- | ------------------------ | ------------------------------------ | ---------------------------------------------------------------------------------------- |
| Ty Lee, Artful Acrobat       | split                    | manual: CombatRestriction            | "target creature can't block this turn"                                                  |
| Labyrinth Adversary          | split                    | manual: CombatRestriction            | "target creature can't block this turn"                                                  |
| Taeko, the Patient Avalanche | split                    | manual: CombatRestriction            | "target attacking creature can't be blocked this turn"                                   |
| Shriek, Treblemaker          | split                    | manual: CombatRestriction            | "target creature can't block this turn"                                                  |
| Smoke Bomb                   | split                    | manual: CombatRestriction            | "target creature you control can't be blocked this turn"                                 |
| Passenger Ferry              | split                    | manual: CombatRestriction            | "another target attacking creature can't be blocked this turn"                           |
| Awaken the Honored Dead      | split                    | manual: Saga chapter                 | chapter III                                                                              |
| Kardur's Vicious Return      | split                    | manual: Saga chapter                 | chapter I                                                                                |
| The Restoration of Eiganjo   | split                    | manual: Saga chapter                 | chapter II                                                                               |
| Ant-Man, Colony Commander    | split                    | manual: unparsed trigger on the card | "Whenever you put a +1/+1 counter on a creature" (parsed `Manual`), fed by the reflexive |
| Icewrought Sentry            | split                    | manual: unparsed trigger on the card | "Whenever you tap an untapped creature an opponent controls" (`Manual`), fed by it       |
| The Last Ronin               | manual: Mill not tracked | manual: Saga chapter (reason only)   | chapter II                                                                               |
| Kraven's Last Hunt           | manual: Mill not tracked | manual: Saga chapter (reason only)   | chapter I                                                                                |

- **No over-reach:**
  - 11 split → manual: 6 CombatRestriction, 3 Saga, 2 sibling unparsed trigger. No other card changed.
  - No card went from manual to split.
  - The sibling rule hit only Ant-Man and Icewrought Sentry. In both, the unparsed trigger watches exactly what the
    reflexive does.
- **The other triggers of the 40 split cards are all parsed:** Dies or ETB of self, Attacks of self. None of them is
  Manual, so the rule leaves no gap among the current splits.

## (3) Sagas

- The check (`triggers.ts:292-294`, a trigger of kind `Chapter`) keeps all 5 reflexive Saga chapters manual: Awaken,
  Kardur's, Restoration of Eiganjo, Kraven's Last Hunt, The Last Ronin. No split card in the HEAD scan is a Saga.
- Probe 12: Awaken III opens the whole-chapter manual window.
- `docs/rules/engine-effects.md` lists the 5 under "Manual: a Saga chapter (5)". Kraven's and Ronin were moved out of the
  "mill" list, which is consistent.
- The CR number cited is wrong: see should-fix 1.

## (4) The new fixture cards and tests

- The 9 fixture cards added are Ant-Man, Awaken the Honored Dead, Icewrought Sentry, Labyrinth Adversary, Passenger
  Ferry, Shriek, Smoke Bomb, Taeko and Ty Lee.
- I copied HEAD's `reflexive.test.ts` and fixture into d1524bf8 and ran them. **24 failed, 96 passed:**
  - All 6 behaviour tests fail: Ty Lee, Labyrinth Adversary and Taeko (it.each), Smoke Bomb, Ant-Man and Icewrought
    Sentry. Each fails on `expect(reflexiveWindow(s)).toBe(true)` (got false: the reflexive split and resolved). That is
    the intended reason, not a setup error.
  - All 9 new verdict rows fail.
  - All 9 generic "every fixture reflexive is whitelisted and tested, or stays manual" rows fail, because the old tree
    splits them with no resolution test.
- On HEAD all pass. Core went from 3129 to 3153 tests (+24).
- The tests are meaningful. Each behaviour test also checks that no "(when you do)" trigger appears and that nothing was
  done (Ant-Man: no counter; Sentry: the Giant is untapped). Shriek, Passenger Ferry and Awaken can't be played to the
  reflexive in the engine yet, so they get verdict tests only. That is reasonable.

## (5) Checks (one process at a time)

| Check                                           | Result                                                                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                    | pass (biome: 6 warnings and 8 infos that were already there; changed files clean; tsc and svelte-check: 0 errors) |
| `pnpm build`                                    | pass                                                                                                              |
| core `pnpm --filter @edh-lab/core test` (alone) | 125 files, 3153 passed, 104 skipped; perf 6 files, 11 passed; no timeouts                                         |
| corpus `vitest run test/engine/corpus`          | 15 files, 367 passed                                                                                              |
| web `pnpm --filter web test`                    | 49 files, 585 passed                                                                                              |
| `ENGINE_FUZZ=100`                               | 100/100                                                                                                           |
| `EFFECTS_FUZZ=30`                               | 30/30                                                                                                             |
| `EARTHBEND_FUZZ=10`                             | 11/11                                                                                                             |

## Should fix (not blocking)

1. **Saga CR number is stale.** In the Comprehensive Rules of November 6, 2026 (`origin/data:rules.txt.gz`), Sagas are
   section **715**. The "{rN}—[Effect]" chapter trigger is **715.2b**. 714.2b is a substitute-card rule (Nicol Bolas,
   the Ravager). The other code already cites 715.2 (`rules/effects/types.ts:653`, `rules/sba/types.ts:150`,
   `docs/rules/effects.md:40`).
   - **Wrong citations:** `packages/core/src/engine/effects/triggers.ts:292`, `docs/rules/engine-effects.md:69` and
     `docs/rules/engine-effects.md:157`.
   - **Fix:** change them to CR 715.2b.
   - **Copied from older code:** the number comes from `engine/flow.ts:162,181,505` (714.3b / 714.2b / 714.3a, should
     be 715.3c / 715.2b / 715.3a). That code is outside this fix, but it's worth a follow-up.
   - **Why it doesn't block:** no test title cites 714. The behaviour is right.

## Probes

- **Not committed.**
- **Review 3's probes:** `D:/Temp/claude/s/297212223250/scratchpad/rv3/probes/p/{a,b,c,d,e,f}.test.ts`, re-run on HEAD.
  Some of them threw for board-setup reasons, the same as in review 3. Their fixed versions in `c.test.ts` and
  `e.test.ts` ran.
- **My Taeko probe** (used the same way): the header of `d.test.ts` plus one `run`.
- **Scan outputs:** `D:/Temp/claude/s/297212223250/scratchpad/rv4data/scan-old.json` and `scan-new.json`.
- **Check logs:** `D:/Temp/claude/s/297212223250/scratchpad/rv4data/*.log`.
