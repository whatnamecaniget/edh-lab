/**
 * Gate test for the goldfish simulator (T-056, phase 3 gate): on decks where the exact answer is known
 * (`exact.ts`), the engine's sampled probabilities must be within 1 percentage point of the exact value AND
 * within 4.5 standard errors (SE = √(p(1 − p)/n) with the exact p), so a small systematic bias the 1-point
 * gate would hide still fails. If a check fails, fix the engine; never widen the tolerance.
 *
 * Games per scenario: `GOLDFISH_VALIDATE_GAMES` (default 100,000). With `GOLDFISH_VALIDATE_TABLE` set to a
 * file path, every check row is written there as JSON (used by scripts/gate/goldfish-validate.mjs, which
 * runs this file with 1,000,000 games and prints the table for docs/gate-p3.md).
 */
import { writeFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { CommanderDeckInput } from "../../src/deck.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { createGameState, playGame } from "../../src/sim/engine.ts";
import {
  mulliganOutcome,
  pColoursCovered,
  pLandsPlayedAtLeast,
  pLandsSeenAtLeast,
  pOnCurveLandDrops,
} from "../../src/sim/exact.ts";
import { DEFAULT_MULLIGAN } from "../../src/sim/mulligan.ts";
import { type GoldfishReport, toReport } from "../../src/sim/report.ts";
import { createRng } from "../../src/sim/rng.ts";
import { resolveOptions, runGoldfish } from "../../src/sim/run.ts";
import {
  type CompiledDeck,
  createGameRecord,
  type GoldfishOptions,
  MANA,
  type MulliganRule,
  resetGameRecord,
} from "../../src/sim/types.ts";
import { basic, landsAndFillers, simCard } from "./fixtures.ts";

const GAMES = Math.max(1000, Number(process.env.GOLDFISH_VALIDATE_GAMES ?? 100_000) || 100_000);
const TABLE = process.env.GOLDFISH_VALIDATE_TABLE;
/** Per-test budget, scaled with the game count (the default run takes a few seconds per test). */
const TIMEOUT = 60_000 * Math.max(1, GAMES / 100_000);

/** The P3 gate: |sim − exact| ≤ 1 percentage point … */
const MAX_DELTA = 0.01;
/** … and ≤ 4.5 standard errors. */
const MAX_SE = 4.5;

/** Library size with one commander, the size every exact formula below assumes. */
const N = 99;

/** No mulligans: the opening seven are kept whatever they hold. */
const NO_MULLIGANS: MulliganRule = {
  minLands: 0,
  maxLands: 7,
  maxMulligans: 0,
  freeFirst: false,
  bottomLandsAbove: 3,
};

interface CheckRow {
  scenario: string;
  check: string;
  exact: number;
  sim: number;
  delta: number;
  se: number;
  /** |delta| in standard errors (0 when both are 0, Infinity when SE is 0 and delta is not). */
  z: number;
  games: number;
}

const rows: CheckRow[] = [];

function row(scenario: string, check: string, exact: number, sim: number, games: number): CheckRow {
  const delta = sim - exact;
  const se = Math.sqrt((exact * (1 - exact)) / games);
  const z = se > 0 ? Math.abs(delta) / se : delta === 0 ? 0 : Number.POSITIVE_INFINITY;
  const r = { scenario, check, exact, sim, delta, se, z, games };
  rows.push(r);
  return r;
}

/** Rows outside the gate, formatted for the failure message (empty = all pass). */
function failures(checked: readonly CheckRow[]): string[] {
  return checked
    .filter((r) => !(Math.abs(r.delta) <= MAX_DELTA && r.z <= MAX_SE))
    .map(
      (r) =>
        `${r.scenario} ${r.check}: exact ${r.exact.toFixed(6)} sim ${r.sim.toFixed(6)} ` +
        `delta ${r.delta.toFixed(6)} (${r.z.toFixed(2)} SE)`,
    );
}

function simulate(input: CommanderDeckInput, opts: Partial<GoldfishOptions>): GoldfishReport {
  const deck = compileDeck(input);
  return toReport(runGoldfish(deck, resolveOptions({ games: GAMES, ...opts })));
}

/**
 * Lands seen (kept hand + draws) by the end of turn `opts.maxTurns`, as a count per game: the accumulator
 * keeps only the flood flag, so this plays the games directly (same engine, one seeded stream).
 */
function landsSeenCounts(deck: CompiledDeck, opts: GoldfishOptions): number[] {
  const counts = new Array<number>(N + 1).fill(0);
  const rng = createRng(opts.seed);
  const state = createGameState(deck, opts);
  const rec = createGameRecord(opts.maxTurns, deck.commanders.length);
  for (let g = 0; g < opts.games; g++) {
    resetGameRecord(rec);
    playGame(deck, opts, rng, state, rec);
    counts[rec.landsSeen] = (counts[rec.landsSeen] ?? 0) + 1;
  }
  return counts;
}

const atLeastShare = (counts: readonly number[], k: number, games: number): number =>
  counts.slice(k).reduce((s, c) => s + c, 0) / games;

// ---------------------------------------------------------------------------------------------------------
// Scenario A: 37 Forests, 62 uncastable fillers (MV 20), commander {2}{G}{G}, default mulligan rule,
// first draw on (CR 103.8c), seed 1.

describe("scenario A: 37 Forests, 62 MV-20 fillers, commander {2}{G}{G}", () => {
  const K = 37;
  const rule = DEFAULT_MULLIGAN;
  let report: GoldfishReport | undefined;
  const run = (): GoldfishReport => {
    report ??= simulate(
      landsAndFillers({ lands: K, fillerMv: 20, colours: "G", commanderCost: "{2}{G}{G}" }),
      {
        seed: 1,
        maxTurns: 10,
        mulligan: rule,
        firstDraw: true,
      },
    );
    return report;
  };
  const outcome = mulliganOutcome(N, K, rule);

  it(
    "CR 103.5c: mulligan attempts 0..3 match the London mulligan chain with a free first mulligan",
    () => {
      const r = run();
      const checked = [0, 1, 2, 3].map((i) =>
        row(
          "A",
          `mulligans = ${i}`,
          outcome.keepAttempt[i] as number,
          r.mulligan.shares[i] as number,
          r.games,
        ),
      );
      expect(failures(checked)).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "CR 103.5: lands in the kept hand after bottoming match the exact distribution (0..7)",
    () => {
      const r = run();
      const checked = [0, 1, 2, 3, 4, 5, 6, 7].map((l) => {
        const exact = outcome.finalLands.reduce((s, byLands) => s + (byLands[l] ?? 0), 0);
        return row("A", `opening lands = ${l}`, exact, r.lands.openingShares[l] as number, r.games);
      });
      expect(failures(checked)).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "CR 305.2: a land drop on every turn 1..t matches the exact one-land-per-turn chain (t = 1..8)",
    () => {
      const r = run();
      const checked = [1, 2, 3, 4, 5, 6, 7, 8].map((t) =>
        row(
          "A",
          `on-curve land drops t = ${t}`,
          pOnCurveLandDrops(N, K, rule, t, true),
          (r.lands.onCurve[t - 1] as { p: number }).p,
          r.games,
        ),
      );
      expect(failures(checked)).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "CR 903.8: the commander {2}{G}{G} is cast by turn t exactly when 4 lands are played (t = 4..10)",
    () => {
      const r = run();
      const byTurn = r.commander.byTurn[0] ?? [];
      const checked = [4, 5, 6, 7, 8, 9, 10].map((t) =>
        row(
          "A",
          `commander cast by t = ${t}`,
          pLandsPlayedAtLeast(N, K, rule, t, 4, true),
          (byTurn[t - 1] as { p: number }).p,
          r.games,
        ),
      );
      expect(failures(checked)).toEqual([]);
    },
    TIMEOUT,
  );
});

// ---------------------------------------------------------------------------------------------------------
// Scenario B: 40 Forests, 59 fillers, no mulligans, first draw skipped (CR 103.8a).

describe("scenario B: 40 basics, no mulligans, no first draw", () => {
  const K = 40;
  const deck = compileDeck(landsAndFillers({ lands: K, fillerMv: 20, colours: "G" }));

  it(
    "CR 103.8a: P(at least k lands seen by turn t) with the first draw skipped matches the hypergeometric (k = 2..6, t = 1..6)",
    () => {
      const checked: CheckRow[] = [];
      for (let t = 1; t <= 6; t++) {
        // `rec.landsSeen` is recorded at turn min(8, maxTurns), so one run per turn; seeds differ per turn.
        const opts = resolveOptions({
          games: GAMES,
          seed: 10 + t,
          maxTurns: t,
          mulligan: NO_MULLIGANS,
          firstDraw: false,
        });
        const counts = landsSeenCounts(deck, opts);
        for (let k = 2; k <= 6; k++) {
          checked.push(
            row(
              "B",
              `lands seen >= ${k} by t = ${t}`,
              pLandsSeenAtLeast(N, K, NO_MULLIGANS, t, k, false),
              atLeastShare(counts, k, opts.games),
              opts.games,
            ),
          );
        }
      }
      expect(failures(checked)).toEqual([]);
    },
    TIMEOUT,
  );
});

// ---------------------------------------------------------------------------------------------------------
// Scenario C: 12 Forest, 12 Island, 6 untapped Forest Island duals, 69 fillers, no mulligans, first draw on.

/** A G/U deck: 12 Forests, 12 Islands, 6 untapped duals with both basic land types (CR 305.6), 69 fillers. */
function colourDeck(): CommanderDeckInput {
  const dual = simCard({
    oid: "dual-gu",
    name: "Tropical Island",
    ci: "GU",
    mv: 0,
    type: "Land — Forest Island",
  });
  const cards: CommanderDeckInput["cards"] = [
    { card: basic("G"), qty: 12 },
    { card: basic("U"), qty: 12 },
    { card: dual, qty: 6 },
  ];
  for (let i = 0; i < 69; i++) {
    cards.push({ card: simCard({ oid: `filler-${i + 1}`, name: `Filler ${i + 1}`, mv: 20 }), qty: 1 });
  }
  const commander = simCard({
    oid: "cmdr-gu",
    name: "Test Commander GU",
    type: "Legendary Creature — Human",
    ci: "GU",
    mc: "{20}",
    pow: "3",
  });
  return { commanders: [commander], cards };
}

describe("scenario C: 12 Forest, 12 Island, 6 G/U duals, no mulligans", () => {
  it(
    "CR 305.6: both colours on the battlefield at turn t match P(a G and a U source among the cards seen) (t = 2..6)",
    () => {
      const r = simulate(colourDeck(), { seed: 3, maxTurns: 6, mulligan: NO_MULLIGANS, firstDraw: true });
      const groups = [
        { mask: MANA.G, count: 12 },
        { mask: MANA.U, count: 12 },
        { mask: MANA.G | MANA.U, count: 6 },
      ];
      const checked = [2, 3, 4, 5, 6].map((t) =>
        row(
          "C",
          `all colours at t = ${t}`,
          // Cards seen by turn t: the seven kept plus one draw per turn (CR 103.8c).
          pColoursCovered(N, groups, 7 + t, MANA.G | MANA.U),
          (r.mana.allColours[t - 1] as { p: number }).p,
          r.games,
        ),
      );
      expect(failures(checked)).toEqual([]);
    },
    TIMEOUT,
  );
});

afterAll(() => {
  if (TABLE) writeFileSync(TABLE, JSON.stringify({ games: GAMES, maxDelta: MAX_DELTA, maxSe: MAX_SE, rows }));
});
