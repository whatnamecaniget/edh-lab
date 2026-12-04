# Phase 3 task cards (draft): Goldfish simulator (F7)

Draft for the orchestrator to copy into `ops/TASKS.md` under a new `## Phase 3` heading. Cards follow `ops/ORCHESTRATOR.md` §4.
Written 2026-12-04 with the writing-plans skill, against `docs/PLAN.md` (F7, P3 gate, Simulation layers §1) and
`packages/core/src` as of b393140.

**Goal:** a seeded, card-text-driven goldfish simulator in `packages/core/src/sim/`, run in Web Workers on `/lab/goldfish`, that
reports mulligans, mana consistency, curve-out, commander turn, combo turn and kill turn.

**Gate P3 (docs/PLAN.md):** maths within 1% of exact hypergeometric; ≥ 100k games/min in browser.
Operational meaning, used by T-056 and T-060: every checked probability is within **0.01 absolute** (1 percentage point) of
the exact value from `sim/exact.ts`. Throughput: **≥ 100,000 full games (10 turns, bench deck) per minute** in headless
Chromium on the CI runner with the worker pool.

**Architecture:** pure TS in `packages/core/src/sim/` (no DOM, no network). The deck is compiled once into a structured-cloneable
`CompiledDeck` (per-card `CardProfile`s + library as profile indices). A worker gets the compiled deck, plays games with its
own seeded RNG stream, folds each `GameRecord` into a mergeable `Accumulator`, and posts it back; the page merges them and
renders `toReport()`. Exact maths (`sim/exact.ts`) is independent of the engine and is the referee.

**Bounded card model (keep scope honest):** behaviour comes from (1) Oracle-text patterns in `sim/profile.ts`,
(2) hand models for the top ~300 cards in `sim/models.ts`, (3) Tagger roles only to _flag_ what is not modelled.
Modelled: land colours and enters-tapped, fetch lands, mana rocks/dorks/rituals/Treasure, land ramp spells, one-shot draw,
per-turn draw engines, extra land drops, simple tutors, creature power + haste for goldfish combat, Spellbook combos as
"win when assembled". Not modelled (listed in `OUT_OF_SCOPE`, shown in the UI): opponents' interaction, removal/wipes/counters
(cast as plain spells), cost reducers, untappers, storm/copy, sacrifice outlets, graveyard/exile/library zones, triggered
abilities other than the listed ones, planeswalker abilities, vehicles crewing, life totals other than the opponent's.

## Dependency waves (disjoint paths inside each wave)

| Wave | Cards                                     | Notes                     |
| ---- | ----------------------------------------- | ------------------------- |
| 1    | T-050 foundations, T-053 exact maths      | T-053 has no deps         |
| 2    | T-051 profiles, T-052 mana, T-054 results | all need only T-050 types |
| 3    | T-055 engine, T-057 hand models           | T-057 needs only T-051    |
| 4    | T-056 validation, T-058 worker runner     |                           |
| 5    | T-059 goldfish page                       |                           |
| 6    | T-060 Gate P3                             |                           |

`packages/core/src/sim/index.ts` is created by T-050; every later core card appends its own `export * from "./<file>.ts";`
line(s) there (one-line conflicts are resolved by the integrator). New exported names must not collide with existing core
exports (`rng` exists only in test fixtures; `DeckEntry`, `Shortfall`, `curveBucket`, `landColours`, `manaPips` already exist: reuse, do not redefine).

## Global constraints (every card)

- TypeScript strict, no `any`, Biome clean; explicit types at module boundaries; small pure functions.
- Card identity = `oid`. Rules tests are titled `CR <number>: …` and the number must match `rules.txt` on the `data` branch.
- Seeded and deterministic: same deck + options + seed → identical report, in Node and in the browser, regardless of worker count
  (seed of batch _i_ = `deriveSeed(seed, i)`; batch size fixed per run, independent of worker count).
- Hot loop is allocation-free: typed arrays, profile indices, no per-game object creation, no closures per card.
- Real card data for tests: `git fetch origin data --depth 1`; small extracted fixtures may be committed (< 100 KB), bulk data may not.
- Definition of done from CLAUDE.md: `pnpm check && pnpm test && pnpm build`; `ops/STATE.md` + `ops/TASKS.md` updated by the orchestrator.

## Review focus (failure modes no single card's main tests cover; each has a test on the owning card)

1. Partner commanders (two commanders, 98-card library): commander turn reported per commander, tax tracked per commander → T-055 test `CR 903.8: each partner has its own commander tax`.
2. Deck with fewer or more than 99 library cards (unfinished deck from the builder): compile warns and still runs, never throws → T-055 test `compileDeck runs a 93-card deck and reports a size warning`.
3. Library runs out within maxTurns (tiny test decks, heavy draw): the game ends as a loss for the simulated player, no crash → T-055 test `CR 704.5b: drawing from an empty library ends the game, recorded as decked`.
4. Card data without mana cost / with `{X}`, hybrid, Phyrexian, `{C}` or `{S}` symbols → T-050 test `parseManaCost` cases and T-052 payment tests.
5. Cancelling a run mid-way and starting another (UI): no stale worker results merged into the new run → T-058 test `cancel discards in-flight batches (run id check)`.

---

## Phase 3 — Goldfish simulator (F7). Gate: maths within 1% of exact hypergeometric; ≥ 100k games/min in browser

### T-050 Core sim: types, seeded RNG, mana cost parser, library and London mulligan

phase: P3 · priority: 1 · deps: none · model: opus/high · status: todo
paths: packages/core/src/sim/types.ts, packages/core/src/sim/rng.ts, packages/core/src/sim/cost.ts, packages/core/src/sim/mulligan.ts, packages/core/src/sim/index.ts, packages/core/src/index.ts (one export line), packages/core/test/sim/rng.test.ts, packages/core/test/sim/cost.test.ts, packages/core/test/sim/mulligan.test.ts, packages/core/test/sim/fixtures.ts
goal: The shared types every later sim card codes against, a fast seeded RNG with independent streams, a mana-cost parser, and game setup: commander(s) to the command zone, shuffle the rest into the library, draw seven, London mulligan with the multiplayer free first mulligan and a deterministic keep/bottom policy.
acceptance:

- `rng.test.ts`: `createRng(seed)` same seed → same sequence; `deriveSeed(s, i)` streams differ for i = 0..999 (no equal first values); `int(10)` over 1,000,000 draws passes chi-square (9 df, p > 0.001); `shuffle` of a 4-element array over 240,000 shuffles gives all 24 permutations within chi-square (23 df, p > 0.001); 10,000,000 `next()` calls < 200 ms in Node.
- `cost.test.ts` (titles cite CR): `CR 202.3e: {X} counts as 0 for mana value` (`{X}{R}` → mv 1, x 1); `CR 107.4e: {W/U} is one pip payable by W or U`; `CR 107.4e: {2/W} is a two-brid pip`; `CR 107.4f: {G/P} is a Phyrexian pip`; `CR 107.4c: {C} needs colourless mana`; `CR 202.3f: hybrid {2/W} counts 2 toward mana value`; empty cost → mv 0, no pips; `{S}` counted as generic (documented simplification).
- `mulligan.test.ts`: `CR 903.6: the commander starts in the command zone and the library has 99 cards` (98 with partners); `CR 903.7: each player draws a hand of seven`; `CR 103.5: a mulligan shuffles the hand into the library and draws seven again`; `CR 103.5: after keeping, the player bottoms one card per counted mulligan`; `CR 103.5c: in multiplayer the first mulligan is free (nothing bottomed)`; `CR 103.5: no further mulligan once the opening hand would be zero cards` (maxMulligans clamped to 7 counted); policy tests: keep iff lands in the drawn seven ∈ [minLands, maxLands]; the last allowed attempt is always kept; bottoming takes lands while lands > `bottomLandsAbove`, then the highest-MV nonland, then lands; bottomed cards are at the library bottom in that order.
- `pnpm --filter @edh-lab/core test` and `pnpm check` green.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim && pnpm check
  notes:
- produces (types.ts): `ColourMask = number` (W 1, U 2, B 4, R 8, G 16, colourless mana C 32); `ManaCost { mv; generic; x; colourless; pips: number[] /* ColourMask per coloured or hybrid symbol */; twoBrid: number[]; phyrexian: number[] }`; `CardKind = "land" | "creature" | "permanent" | "spell"`; `CardProfile` (fields below); `CompiledDeck { profiles: CardProfile[]; library: Uint16Array /* 99 or 98 profile indices, basics repeated */; commanders: number[]; identity: ColourMask; combos: CompiledCombo[]; coverage: ProfileCoverage; warnings: string[] }` (plain data, structured-cloneable); `CompiledCombo { id: string; pieces: number[] /* profile indices */; win: "table" | "one" | null }`; `ProfileCoverage { modelled: number; textOnly: number; unmodelled: { oid: string; name: string; roles: string[] }[] }`; `MulliganRule { minLands: number; maxLands: number; maxMulligans: number; freeFirst: boolean; bottomLandsAbove: number }` default `{2, 5, 3, true, 3}`; `GoldfishOptions { games; seed; maxTurns /* default 10, 1..20 */; mulligan: MulliganRule; firstDraw: boolean /* default true, CR 103.8c */; opponents: 1 | 3 /* default 1 */; commanderRemovedOnTurns: number[] /* default [] */ }`; `GameRecord` (preallocated, reused: `mulligans; handSize; openingLands; landsInPlay: Uint8Array; manaAvailable: Uint8Array; manaSpent: Uint8Array; colours: Uint8Array /* mask per turn */; firstMissedDrop; cardsSeen; landsSeen /* by turn min(8, maxTurns) */; commanderTurn: Uint8Array /* per commander, 0 = never */; comboTurn; comboIndex /* -1 */; killTurn; killCause: 0 | 1 | 2 | 3 /* none, damage, commander damage, combo */; decked: boolean`); `createGameRecord(maxTurns, commanders): GameRecord`.
- `CardProfile { oid; name; kind: CardKind; cost: ManaCost; land?: { colours: ColourMask; amount: number; tapped: "never" | "always" | "unless"; fetch?: ColourMask }; mana?: { amount: number; colours: ColourMask; sick: boolean; once: boolean }; rampLands?: { battlefield: number; tapped: boolean; hand: number; types: ColourMask /* 0 = any basic */ }; draw?: { onCast: number; perTurn: number }; extraLandDrops?: number; tutor?: { filter: "any" | "creature" | "artifact" | "enchantment" | "instant" | "sorcery" | "land"; to: "hand" | "battlefield" | "top" }; power: number; haste: boolean; source: "text" | "model" | "none"; unmodelled: string[] }`. T-051 fills it; this card only declares it.
- produces (rng.ts): `interface Rng { next(): number /* [0,1) */; int(n: number): number /* 0..n-1 */ }`, `createRng(seed: number): Rng` (sfc32 seeded through splitmix32), `deriveSeed(seed: number, stream: number): number`, `shuffle(a: Uint16Array, rng: Rng, from?: number, to?: number): void` (Fisher–Yates).
- produces (cost.ts): `parseManaCost(mc: string): ManaCost`. produces (mulligan.ts): `DEFAULT_MULLIGAN: MulliganRule`, `openingHand(deck: CompiledDeck, rule: MulliganRule, rng: Rng, lib: Uint16Array, hand: Uint16Array): { handSize: number; mulligans: number; libraryTop: number; libraryEnd: number }` (in place: `lib` reshuffled, hand filled, bottomed cards moved to `lib[libraryEnd..]`). Only `kind === "land"` and `cost.mv` are read.
- fixtures.ts: `simCard(spec)` built on `mk` from `test/rank/fixtures/world.ts`, `landsAndFillers({ lands, fillerMv, colours })` → `CommanderDeckInput` with a commander; T-055/T-056 reuse it.
- `packages/core/src/index.ts`: add `export * from "./sim/index.ts";`.

### T-051 Core sim: card profiles (bounded effect model from Oracle text + roles)

phase: P3 · priority: 1 · deps: T-050 · model: opus/high · status: todo
paths: packages/core/src/sim/profile.ts, packages/core/src/sim/models.ts (seed only), packages/core/src/sim/index.ts (export line), packages/core/test/sim/profile.test.ts, packages/core/test/sim/fixtures/real-cards.json
goal: `profileCard` turns one `CompactCard` into a `CardProfile` from its Oracle text with an explicit, documented pattern list; Tagger roles never invent behaviour, they only mark roles the text model did not capture (`unmodelled`). Hand models (`HAND_MODELS`, filled by T-057) take precedence over text.
acceptance:

- Fixture `real-cards.json`: ~60 real cards extracted from `cards.json.gz` on `origin/data` (name, oid, mc, mv, type, text, pow, kw, ci, layout, faces); every assertion below uses them.
- Lands: `CR 305.6: a basic land taps for its colour` (Forest → G, never tapped); `CR 305.6: a land with basic land types taps for those colours` (Breeding Pool → G|U); `CR 614.1c: "This land enters tapped." is always tapped` (Golgari Guildgate); `"enters tapped unless" is tapped: "unless"` (Drowned Catacomb); Command Tower, Exotic Orchard and Fellwar Stone make any colour of the deck identity (goldfish assumption, commented); Ancient Tomb amount 2 colourless; Evolving Wilds → fetch any basic, tapped; Polluted Delta → fetch U|B, untapped; Thriving Grove → G plus one chosen identity colour, always tapped; MDFC with a land back face (`modal_dfc`) is a spell, not a land (documented).
- Mana: `CR 106.1b: Sol Ring adds two colourless` (amount 2, C, not sick); Arcane Signet any identity colour; Talisman of Dominance amount 1 U|B|C; `CR 302.6: Llanowar Elves is a summoning-sick mana source`; Birds of Paradise sick, any colour; Dark Ritual `once` BBB; `CR 111.10a: a spell that creates a Treasure is one mana of any colour, once`.
- Ramp spells: Cultivate → battlefield 1 tapped + hand 1, basic; Rampant Growth → battlefield 1 tapped; Three Visits → battlefield 1 untapped, Forest; Farseek → battlefield 1 tapped, W|U|B|R types.
- Draw: Harmonize onCast 3; Divination onCast 2; Phyrexian Arena perTurn 1; Rhystic Study → no draw from text, `unmodelled` contains "draw" (opponent-dependent; T-057 decides its model).
- Combat: power from `pow` (`*` → 0), `CR 702.10b: haste from keywords`; Swords to Plowshares → kind spell, `unmodelled: ["removal"]`.
- `profileCard` with a `HAND_MODELS` entry returns `source: "model"` and the model's fields override text fields.
- Coverage test: over the fixture, every card tagged `ramp`, `mana-rock` or `mana-dork` either has `land`, `mana` or `rampLands`, or lists `"ramp"` in `unmodelled`; never silently both missing.
- 30,000 profiles (fixture cards repeated) in < 300 ms.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/profile.test.ts && pnpm check
  notes:
- consumes: `CardProfile`, `ManaCost`, `ColourMask` from types.ts; `parseManaCost` (T-050); `cardRulesLines`, `stripReminderText`, `isLand`, `basicLandTypeColours` (card-helpers.ts); `landColours` (build/stats.ts) may be reused for colour logic.
- produces: `profileCard(card: CompactCard, identity: ColourMask, tags: readonly string[], models?: Readonly<Record<string, CardModel>>): CardProfile` (default models = `HAND_MODELS`); `type CardModel = Partial<Omit<CardProfile, "oid" | "name" | "cost" | "source">> & { note: string }` and `HAND_MODELS: Readonly<Record<string /* oid */, CardModel>>` in models.ts, seeded with 3 entries (Rhystic Study perTurn 1 "assumes one opponent declines to pay per turn", Smothering Tithe, Exploration extraLandDrops 1); `OUT_OF_SCOPE: readonly string[]` (the "Not modelled" list from the top of this file, one plain sentence each, for the UI); `MODELLED_ROLES` (tags whose behaviour the text model handles: ramp, mana-rock, mana-dork, draw, card-advantage, tutor) and the rest are flagged as unmodelled when present.
- Patterns live in one table with a comment per entry; reminder text stripped first; back faces of transform cards ignored (documented); DFC lands use the front face.

### T-052 Core sim: mana sources and payment solver

phase: P3 · priority: 1 · deps: T-050 · model: opus/high · status: todo
paths: packages/core/src/sim/mana.ts, packages/core/src/sim/index.ts (export line), packages/core/test/sim/mana.test.ts
goal: Decide fast whether a set of untapped sources can pay a `ManaCost` (coloured pips, hybrid, two-brid, Phyrexian, `{C}`, generic, X) and pay it choosing sources that keep the most flexibility; report the most mana available and which identity colours can be produced.
acceptance:

- `CR 202.1a: coloured symbols must be paid with mana of that colour` ({G}{G} not payable by G + U sources); `CR 107.4e: a hybrid pip is paid by either colour`; `CR 107.4e: {2/W} paid with two generic when no white source`; `CR 107.4f: a Phyrexian pip is paid with its colour or 2 life when no source` (life returned in the result); `CR 107.4c: {C} needs a colourless-producing source`; `CR 107.4b: generic paid by any mana`; `CR 107.3a: X spells pay the largest X the remaining mana allows when asked`.
- Flexible-choice tests: with sources {G}, {G or U}, cost {G} pays with the mono-G source; a 2-mana rock is used for generic before splitting dual lands; sources producing 2 (Sol Ring, Ancient Tomb) cannot split across colours they do not make.
- `canPay` agrees with a brute-force reference (enumerate every assignment) on 5,000 random (sources ≤ 8, cost ≤ 6 symbols) cases.
- 1,000,000 `canPay` calls on 8 sources in < 500 ms in Node.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/mana.test.ts && pnpm check
  notes:
- consumes: `ManaCost`, `ColourMask` (types.ts).
- produces: `ManaPool` (struct-of-arrays over untapped sources: `colours: Uint8Array; amount: Uint8Array; count: number`), `createManaPool(capacity: number): ManaPool`, `canPay(pool: ManaPool, cost: ManaCost, x?: number): boolean`, `pay(pool: ManaPool, cost: ManaCost, x: number, used: Uint8Array): { ok: boolean; life: number }` (marks sources used), `maxX(pool, cost): number`, `totalMana(pool): number`, `producibleColours(pool): ColourMask`.
- Algorithm: most-constrained pip first (fewest matching sources), then generic from least flexible sources; brute force only in the test. No allocation per call.

### T-053 Core sim: exact maths reference (hypergeometric, colours, London mulligan, land drops)

phase: P3 · priority: 1 · deps: none · model: opus/high · status: todo
paths: packages/core/src/sim/exact.ts, packages/core/test/sim/exact.test.ts
goal: The referee for the gate: exact probabilities (no sampling) for opening hands, mulligan outcomes under the T-050 policy, lands seen and land drops by turn, and colour coverage, for a 99-card library.
acceptance:

- Pinned values (N = 99 library, K = 37 lands, 6 decimals): hypergeometric pmf for 7 cards = 0.033035, 0.152788, 0.289493, 0.291156, 0.167785, 0.055369, 0.009682, 0.000692 (k = 0..7); P(2 ≤ lands ≤ 5 in 7) = 0.803803; P(≥ 3 lands in 10 cards) = 0.800380; P(≥ 4 lands in 11) = 0.648804; P(≥ 1 of 18 sources in 9) = 0.849288; colour coverage with 12 G-only, 12 U-only, 6 G/U duals, 69 others: P(≥ 1 G source and ≥ 1 U source in 10) = 0.780686.
- Mulligan chain (rule `{2, 5, 3, true, 3}`, K = 37): P(keep on attempt i) = q(1 − q)^i for i = 0..3 → 0.803803, 0.157704, 0.030941, 0.006070, last attempt absorbs the remainder; the distributions sum to 1 within 1e-12; `CR 103.5c: the free first mulligan bottoms nothing` (final hand size 7 after attempt 1).
- `pOnCurveLandDrops` (land drop every turn 1..t) equals a brute-force enumeration over all library orders for a 12-card toy deck (4 lands, hand 3, t ≤ 4), and is monotone non-increasing in t; `CR 103.8a` and `CR 103.8c` titled tests show `firstDraw: false` vs `true` differ exactly by one card seen on turn 1.
- Every function returns probabilities in [0, 1] and is exact to 1e-12 against BigInt-rational evaluation for the pinned cases.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/exact.test.ts && pnpm check
  notes:
- No deps on purpose: declare `ExactMulliganRule` locally with the same field names as T-050's `MulliganRule` so either is assignable. Export from `sim/index.ts` is added by whichever of T-050/T-053 merges second (orchestrator: tell the second builder).
- produces: `hypergeometricPmf(N, K, n, k): number`, `atLeast(N, K, n, k): number`; `pColoursCovered(N: number, groups: readonly { mask: number; count: number }[], n: number, required: number): number` (multivariate; groups ≤ 6); `mulliganOutcome(N, K, rule, handSize = 7): { keepAttempt: number[]; counted: number[]; finalLands: number[][] /* [finalHandSize][lands] */ }`; `pLandsSeenAtLeast(N, K, rule, turn, k, firstDraw): number` (cards seen = kept hand + draws; bottomed cards unreachable, so the draw pool is the 99 minus the 7 last drawn with K − L₇ lands); `pOnCurveLandDrops(N, K, rule, turn, firstDraw): number` (Markov DP over lands in hand); `pLandsPlayedAtLeast(N, K, rule, turn, k, firstDraw): number` (one drop per turn, CR 305.2).
- Use log-space or multiplicative doubles; BigInt only in tests.

### T-054 Core sim: results model (accumulator, merge, report)

phase: P3 · priority: 2 · deps: T-050 · model: sonnet/medium · status: todo
paths: packages/core/src/sim/report.ts, packages/core/src/sim/index.ts (export line), packages/core/test/sim/report.test.ts
goal: Fold `GameRecord`s into a mergeable, structured-cloneable `Accumulator` and turn it into a `GoldfishReport`: mulligans, mana consistency, curve-out, commander turn distribution, combo turn, kill turn, each probability with a 95% Wilson interval.
acceptance:

- `mergeAccumulators` is associative and commutative: folding 10,000 synthetic records in one accumulator equals folding them in 7 random chunks and merging (deep equal).
- Wilson interval (z = 1.96) matches reference values: p̂ = 0.5, n = 100 → [0.4038, 0.5962]; p̂ = 0, n = 40 → [0, 0.0876] (4 decimals).
- Definitions pinned by tests on hand-made records: on-curve lands at turn t = land drop every turn 1..t; curve-out = spent ≥ t mana on each of turns 2, 3, 4 (false when maxTurns < 4); flood = lands ≥ 60% of cards seen by turn min(8, maxTurns); all-colours[t] = every identity colour producible at end of turn t (colourless identity → always true); commander/combo/kill `byTurn` are cumulative (CDF) and `median` is null when under 50% by maxTurns.
- `structuredClone(acc)` round-trips; JSON size of an accumulator for maxTurns 20, 2 commanders < 20 KB.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/report.test.ts && pnpm check
  notes:
- consumes: `GameRecord`, `CompiledDeck` (combo ids, identity, commanders count) from types.ts.
- produces: `Accumulator` (plain arrays of counts, per turn; no Maps), `createAccumulator(deck: Pick<CompiledDeck, "identity" | "commanders" | "combos">, maxTurns: number): Accumulator`, `addGame(acc, rec: GameRecord): void`, `mergeAccumulators(a, b): Accumulator` (pure), `toReport(acc): GoldfishReport`, `Estimate { p: number; lo: number; hi: number }`, `GoldfishReport { games; maxTurns; mulligan: { keep7: Estimate; mean: number; shares: number[] }; lands: { onCurve: Estimate[]; meanInPlay: number[]; openingShares: number[] }; mana: { meanAvailable: number[]; meanSpent: number[]; allColours: Estimate[] }; curveOut: Estimate; flood: Estimate; commander: { byTurn: Estimate[][]; median: (number | null)[]; never: Estimate[] }; combo: { byTurn: Estimate[]; median: number | null; top: { id: string; share: number }[]; considered: number } | null; kill: { byTurn: Estimate[]; median: number | null; causes: { damage: number; commander: number; combo: number } }; decked: Estimate }`.

### T-055 Core sim: game engine and `runGoldfish`

phase: P3 · priority: 1 · deps: T-050, T-051, T-052, T-054 · model: opus/high · status: todo
paths: packages/core/src/sim/compile.ts, packages/core/src/sim/engine.ts, packages/core/src/sim/run.ts, packages/core/src/sim/bench.ts, packages/core/src/sim/index.ts (export lines), packages/core/test/sim/engine.test.ts, packages/core/test/sim/compile.test.ts, packages/core/test/sim/perf.test.ts
goal: Compile a Commander deck (with roles and Spellbook combos) once, then play seeded goldfish games turn by turn with a documented greedy policy, filling a `GameRecord` per game; `runGoldfish` runs a batch in-thread and returns an accumulator.
acceptance:

- compile: `compileDeck runs a 93-card deck and reports a size warning`; combos kept only when every piece's oid is in the deck (commander pieces must be a commander); combos with a piece in zone G, E, L or C are dropped and counted in a warning; `win` = "table" for results matching `/win the game|each opponent loses|^(near-)?infinite (combat )?(damage|lifeloss)$/i`, "one" for `target opponent|one opponent|target player`, else null; `coverage` lists cards with non-empty `unmodelled`.
- Turn structure (titles cite CR): `CR 502.3: permanents untap at the start of each turn`; `CR 103.8c: no player skips the first draw in multiplayer` and `CR 103.8a: with firstDraw false the first draw step is skipped`; `CR 504.1: one card drawn in the draw step`; `CR 305.2: one land per turn` (and `extraLandDrops` raises it); `CR 614.1c: a tapped land gives no mana the turn it enters`; `CR 302.6: a mana creature cannot tap for mana the turn it enters`; `CR 702.10c: unless it has haste`; `CR 903.8: the commander costs {2} more for each previous cast from the command zone` (via `commanderRemovedOnTurns`); `CR 903.9a: a removed commander returns to the command zone`; `CR 903.8: each partner has its own commander tax`; `CR 514.1: discard down to seven in cleanup`; `CR 704.5b: drawing from an empty library ends the game, recorded as decked`; `CR 103.4c: the opponent starts at 40 life`; `CR 704.5a: the kill turn is the turn the opponent reaches 0 life`; `CR 903.10a: 21 combat damage from one commander is a kill`; `CR 508.1a: creatures attack only if they have haste or were controlled since the turn began`.
- Policy tests: plays a land that adds a missing identity colour first; plays a tapped land on a turn its mana is not needed; casts the commander as soon as castable; casts ramp before other spells of equal cost; then spends the most mana possible (highest MV first); rituals only when they enable a spell this turn; fetch lands search the library (thinning it) and keep the fetched land's tapped state; `rampLands` takes basics of the right types from the library; tutors take a missing combo piece first; a combo counts as assembled at end of turn when every piece is on the battlefield or in hand with enough unspent mana to cast the rest.
- Determinism: same seed → identical accumulator; `runGoldfish` of 4 × 2,500 games with `deriveSeed` batches equals 1 × 10,000 games with the same batch layout.
- `perf.test.ts`: `syntheticBenchDeck()` 10 turns ≥ 1,000 games/s single thread in Node (log the actual rate; warm-up first).
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim && pnpm check
  notes:
- consumes: `profileCard`, `HAND_MODELS` (T-051); `ManaPool`, `canPay`, `pay`, `maxX` (T-052); `openingHand`, `createRng`, `deriveSeed`, `shuffle`, types (T-050); `createAccumulator`, `addGame` (T-054); `CommanderDeckInput` (deck.ts), `RolesInput`, `ComboInput` (rank/types.ts). The Spellbook `zone` field is on the data but not on `ComboPieceInput`: read it as `(piece as { zone?: string }).zone` behind a typed helper.
- produces: `SimData { roles?: RolesInput; combos?: readonly ComboInput[]; models?: Readonly<Record<string, CardModel>> }`; `compileDeck(input: CommanderDeckInput, data?: SimData): CompiledDeck`; `playGame(deck: CompiledDeck, opts: GoldfishOptions, rng: Rng, state: GameState, out: GameRecord): void`; `createGameState(deck, opts): GameState` (preallocated buffers); `resolveOptions(partial: Partial<GoldfishOptions>): GoldfishOptions` (clamps maxTurns 1..20, games ≥ 1); `BATCH_SIZE = 2000`; `runBatch(deck: CompiledDeck, opts: GoldfishOptions, batchIndex: number, games: number): Accumulator` (seed = `deriveSeed(opts.seed, batchIndex)`); `runGoldfish(deck: CompiledDeck, opts: GoldfishOptions): Accumulator`; `syntheticBenchDeck(): CommanderDeckInput` (bench.ts: hand-made 100 cards in Scryfall shape: 36 lands incl. basics, duals, 3 tapped, 2 fetches; 10 rocks/dorks; 6 ramp spells; 8 draw; 30 creatures with power; one 2-card win combo with a `ComboInput`, exported as `syntheticBenchCombos()`).
- Opponents: `opponents: 3` needs 120 total damage for a damage kill; commander damage counts toward one opponent; "one"-kill combos end the game only when `opponents` is 1.

### T-056 Core sim: statistical validation against exact maths (gate test)

phase: P3 · priority: 1 · deps: T-053, T-055 · model: opus/high · status: todo
paths: packages/core/test/sim/validation.test.ts, scripts/gate/goldfish-validate.mjs
goal: Prove the engine's sampling matches exact maths within the gate tolerance on decks where the exact answer is known, and keep that proof in the test suite.
acceptance:

- Scenario A (37 Forests, 62 uncastable fillers of MV 20, commander `{2}{G}{G}`, default mulligan rule, firstDraw true), 100,000 games, seed 1: mulligan-attempt shares (0..3), opening-land shares (0..7), on-curve land drops t = 1..8, commander cast by turn t = 4..10 vs `pLandsPlayedAtLeast(…, k = 4)`; every |sim − exact| ≤ 0.01 and ≤ 4.5 standard errors.
- Scenario B (40 basics, no mulligans: `maxMulligans 0, freeFirst false`, firstDraw false, CR 103.8a): P(≥ k lands seen by turn t) for k = 2..6, t = 1..6 vs `pLandsSeenAtLeast`; same tolerances.
- Scenario C (12 Forest, 12 Island, 6 untapped G/U duals, 69 fillers, no mulligans): all-colours at turns 2..6 vs `pColoursCovered` on cards seen (the land policy plays a missing colour first, so lands played cover what was seen from turn 2); same tolerances.
- Titles cite CR where a rule is what is being checked (`CR 103.5c: …`, `CR 305.2: …`, `CR 103.8a: …`).
- Whole file < 60 s on a laptop; `GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs` runs the same scenarios with 1M games and prints a table (check, exact, sim, delta, SE) for docs/gate-p3.md.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/validation.test.ts && node scripts/gate/goldfish-validate.mjs
  notes:
- consumes: `exact.ts` (T-053), `compileDeck`, `runGoldfish`, `resolveOptions`, `toReport` (T-055/T-054), `landsAndFillers` (T-050 fixtures).
- If a check fails, the fix goes into the engine (new card if outside this card's paths); never widen the tolerance. The 4.5 SE guard catches small systematic bias the 1-point gate would hide.
- The script runs the TS sources with `node --experimental-strip-types` (Node 22) or `pnpm exec vite-node`; pick whichever the repo already uses in scripts/gate.

### T-057 Core sim: hand models for the top ~300 cards

phase: P3 · priority: 2 · deps: T-051 · model: sonnet/medium · status: todo
paths: packages/core/src/sim/models.ts, packages/core/test/sim/models.test.ts, scripts/sim/top-cards.mjs
goal: Fill `HAND_MODELS` for the most played nonland cards whose Oracle-text profile is wrong or empty (Rhystic Study, Smothering Tithe, Mana Vault, Dockside Extortionist, Esper Sentinel, Exploration, Azusa, Oracle of Mul Daya, Sylvan Library, Mystic Remora, Ancient Tomb-style lands, MDFC lands …), each with a one-line goldfish assumption.
acceptance:

- `node scripts/sim/top-cards.mjs` (reads `origin/data` cards.json.gz + roles.json) lists the top 300 cards by EDHREC `rank` with their text profile and `unmodelled` roles; its output summary is pasted in the PR/report.
- After this card: of the top 300 by rank, every card tagged ramp/mana-rock/mana-dork/draw/card-advantage has `source` "text" or "model" with a non-empty mana/land/rampLands/draw/extraLandDrops field, or an explicit `{ note: "not modelled: <why>" }` entry. Asserted by an env-gated test (`EDH_CARDS_JSON` + `EDH_ROLES_JSON`, skipped without them, as in scripts/gate/run-reference.mjs).
- Hermetic tests: every key is a UUID-shaped oid; every entry has a non-empty `note`; no model sets fields outside `CardModel`; a model-overridden card in `real-cards.json` (T-051 fixture) profiles with `source: "model"`.
- Env-gated test: every model key resolves to a card in the data branch and the name in the trailing comment matches.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/models.test.ts && node scripts/sim/top-cards.mjs && pnpm check
  notes:
- consumes: `CardModel`, `HAND_MODELS` seed, `profileCard` (T-051). Keys are oracle ids with `// Card Name` comments.
- Goldfish assumptions must be stated plainly (e.g. "Rhystic Study: one card per turn, assumes one opponent declines to pay"). Keep models inside `CardModel`'s fields; anything needing a new field is listed as not modelled, not hacked in.
- Review: opus/high (card fidelity), per ORCHESTRATOR §5 "rules fidelity".

### T-058 Web: goldfish worker pool, batching and throughput benchmark

phase: P3 · priority: 1 · deps: T-055 · model: sonnet/medium · status: todo
paths: apps/web/src/lib/goldfish/protocol.ts, apps/web/src/lib/goldfish/sim.worker.ts, apps/web/src/lib/goldfish/runner.ts, apps/web/src/lib/goldfish/runner.test.ts, apps/web/src/routes/lab/bench/+page.svelte, apps/web/e2e/goldfish-bench.spec.ts
goal: Run goldfish batches in a pool of module Web Workers (size `max(1, min(8, hardwareConcurrency − 1))`), stream progress, merge accumulators, support cancel, fall back to in-thread batches without Worker; a hidden `/lab/bench` route measures games/min on `syntheticBenchDeck()`.
acceptance:

- `runner.test.ts` (vitest, fake worker that calls `runBatch` in-thread): the merged result for 20,000 games is identical with pool size 1, 3 and 8 (same seed); progress events are monotone and end at `games`; `cancel discards in-flight batches (run id check)`; a worker error rejects the run with a message naming the batch and terminates the pool.
- `goldfish-bench.spec.ts` (Playwright, built app): `/lab/bench` runs 100,000 games of the bench deck at 10 turns and shows games/min; the test logs the number and asserts ≥ 100,000 games/min (CI runner; locally log only if `CI` is unset and the machine has < 4 cores).
- Initial JS of the site unchanged: the worker and core sim code load only on `/lab/*` goldfish routes (check `pnpm build` output sizes in the report).
  commands: pnpm --filter web test && pnpm --filter web build && PW_CHANNEL=chrome pnpm --filter web e2e -- goldfish-bench && pnpm check
  notes:
- consumes: `compileDeck`, `resolveOptions`, `runBatch`, `BATCH_SIZE`, `mergeAccumulators`, `createAccumulator`, `syntheticBenchDeck`, `syntheticBenchCombos` (T-055/T-054).
- produces: `protocol.ts` message types (`{ type: "run"; runId; deck: CompiledDeck; opts: GoldfishOptions; batchIndex; games }` → `{ type: "done"; runId; batchIndex; acc: Accumulator; ms }` | `{ type: "error"; runId; batchIndex; message }`); `createGoldfishRunner(opts?: { poolSize?: number; workerFactory?: () => Worker }): GoldfishRunner`; `GoldfishRunner.run(deck: CompiledDeck, opts: GoldfishOptions, onProgress: (p: { games: number; total: number; gamesPerMin: number; partial: Accumulator }) => void): Promise<Accumulator>`; `.cancel(): void`; `.dispose(): void`.
- Worker created as in `lib/data/worker-parser.ts`: `new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" })`. Workers are reused across runs; the compiled deck is posted once per run per worker (cache by runId), not per batch.
- `/lab/bench` is not in the nav and not in the CI screenshot routes.

### T-059 Web: goldfish page (F7 UI)

phase: P3 · priority: 2 · deps: T-058, T-057, T-044 · model: sonnet/medium + visual review · status: todo
paths: apps/web/src/routes/lab/goldfish/**, apps/web/src/routes/lab/+page.svelte, apps/web/src/lib/goldfish/GoldfishLab.svelte, apps/web/src/lib/goldfish/Charts.svelte, apps/web/src/lib/goldfish/deck-source.ts, apps/web/src/lib/goldfish/goldfish.test.ts, apps/web/src/lib/deckbuild/DeckView.svelte (one "Goldfish this deck" link), apps/web/e2e/goldfish.spec.ts, scripts/ci/lib.mjs (add route `{ name: "goldfish", path: "/lab/goldfish/" }`)
goal: `/lab/goldfish`: pick a saved deck (Dexie `DeckStore`) or paste a list (deckcheck parser), set games (1k–1M, default 100k), max turns, mulligan rule, first-draw and opponents, seed; run with live progress and games/min; show results with Observable Plot charts and plain-language headlines; list what the simulator does not model and which cards in this deck are not modelled.
acceptance:

- Unit (`goldfish.test.ts`): `deck-source.ts` maps a `SavedDeck` and a pasted list to `CommanderDeckInput` (unmatched names listed, never dropped silently); options form clamps values; a report → view-model mapping produces the headline sentences (e.g. "Commander out by turn 4 in 62% of games").
- Results show: mulligan shares and keep-7 rate; lands in play by turn and on-curve land drops; mean mana available/spent by turn; all-colours by turn; curve-out; commander-turn CDF (one line per partner); combo-turn CDF with the top combos named (only when the deck has combos); kill-turn CDF with causes; decked rate; every probability with its 95% interval on hover/focus; `OUT_OF_SCOPE` list and the deck's unmodelled cards in a collapsible panel.
- e2e (fixtures): paste a fixture list → run 5,000 games → charts and headlines render; reload with `?deck=<savedId>` restores the saved deck; cancel stops the run; empty state when no deck and no card data (DataGate).
- Screenshots 390/768/1440 × dark/light of the empty and results states; visual review avg ≥ 8, none < 7; axe no serious/critical; Lighthouse perf ≥ 90, a11y ≥ 95; initial JS < 250 KB gz (Plot and the runner lazy-loaded).
  commands: pnpm --filter web test && PW_CHANNEL=chrome pnpm --filter web e2e -- goldfish && pnpm check && pnpm build
  notes:
- consumes: `createGoldfishRunner` (T-058), `compileDeck`, `resolveOptions`, `toReport`, `OUT_OF_SCOPE`, `GoldfishReport` (core); `cardData` store, `DataGate`, `DeckStore` (lib/deckbuild/store.ts), `checkDeckText` (lib/deckcheck/check.ts); combos + roles via `loadFeeds` (lib/commanders/feeds.ts), and on a `FeedError` run without them and say so ("Combos not loaded: combo turn not shown").
- Charts follow the existing `lib/deckbuild/Charts.svelte` style; use the design-system components (Panel, Stat, Chip, Banner, Button, Field). Copy: short, plain, sentence case.
- `/lab` becomes a hub: a card linking to Goldfish (Forge and matchups "coming later" without dead links).
- `lib/deckbuild/DeckView.svelte` is shared with T-046/T-049: only add the link; if either is in flight, dispatch this card after it merges.

### T-060 Gate P3 verification (F7)

phase: P3 · priority: 1 · deps: T-056, T-058, T-059 · model: sonnet/medium · status: todo
paths: docs/gate-p3.md, scripts/gate/goldfish-bench.mjs
goal: Verify the F7 done-when checks with evidence, in the format of docs/gate-p1.md.
acceptance:

- docs/gate-p3.md has a table (Feature · check · evidence · result) with: (1) maths within 1%: output of `GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs` (every row, max |delta|, max delta in SE) plus the `validation.test.ts` run; (2) ≥ 100k games/min in browser: the `goldfish-bench.spec.ts` number from the latest CI run (job log link) and one local run, with pool size and CPU; (3) one real deck: `scripts/gate/goldfish-bench.mjs` compiles a deck auto-built by `buildDeck` for a top-10 commander on `origin/data` and reports single-thread games/s, profile coverage (modelled / text-only / unmodelled counts) and the report headlines.
- Gaps section: anything not modelled that visibly skews results for that deck, each with a follow-up task id suggestion.
- All rows PASS, or the gate is marked failed with the blocking task listed.
  commands: pnpm check && pnpm test && pnpm build && node scripts/gate/goldfish-validate.mjs && node scripts/gate/goldfish-bench.mjs
  notes: Gate passed → orchestrator writes Phase 4 cards (ORCHESTRATOR §2). Real card data: `git fetch origin data --depth 1`.
