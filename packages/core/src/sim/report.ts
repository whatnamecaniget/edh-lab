/**
 * Results model for the goldfish simulator (F7): `GameRecord`s are folded into a mergeable `Accumulator`
 * (plain arrays of integer counts, structured-cloneable, no Maps) and turned into a `GoldfishReport` with
 * 95% Wilson intervals. All sums are integers, so merging is exactly associative and commutative.
 */
import type { CompiledDeck, GameRecord } from "./types.ts";

/** Flood: lands are at least 3/5 (60%) of the cards seen by turn min(8, maxTurns), as recorded in the GameRecord. */
const FLOOD_NUM = 3;
const FLOOD_DEN = 5;
/** Histogram length for mulligan and opening-land counts (index 0..7; larger values land in 7). */
const HIST = 8;
const Z = 1.96;
const TOP_COMBOS = 5;

export interface Estimate {
  p: number;
  lo: number;
  hi: number;
}

/** Counts folded from games. Per-turn arrays have length maxTurns, index = turn − 1. */
export interface Accumulator {
  games: number;
  maxTurns: number;
  /** Colour identity mask of the deck (colourless = 0). */
  identity: number;
  commanders: number;
  /** Combo ids in `CompiledDeck.combos` order. */
  comboIds: string[];
  /** Games with no mulligan (the opening seven kept as drawn). */
  keep7: number;
  /** Games by number of mulligans taken, index 0..7 (more are counted in 7). */
  mulliganCounts: number[];
  /** Games by lands in the kept hand, index 0..7. */
  openingLandCounts: number[];
  /** Games with a land drop on every turn 1..t. */
  onCurve: number[];
  landsInPlaySum: number[];
  manaAvailableSum: number[];
  manaSpentSum: number[];
  /** Games in which every identity colour was producible at the end of turn t. */
  allColours: number[];
  curveOut: number;
  flood: number;
  /** Per commander: games by first-cast turn (index = turn − 1). */
  commanderTurn: number[][];
  commanderNever: number[];
  /** Games by combo assembly turn, and by combo (index into `comboIds`). */
  comboTurn: number[];
  comboCounts: number[];
  killTurn: number[];
  /** Kill causes: damage, commander damage, combo. */
  killCauses: number[];
  decked: number;
}

export interface GoldfishReport {
  games: number;
  maxTurns: number;
  mulligan: { keep7: Estimate; mean: number; shares: number[] };
  lands: { onCurve: Estimate[]; meanInPlay: number[]; openingShares: number[] };
  mana: { meanAvailable: number[]; meanSpent: number[]; allColours: Estimate[] };
  curveOut: Estimate;
  flood: Estimate;
  commander: { byTurn: Estimate[][]; median: (number | null)[]; never: Estimate[] };
  combo: {
    byTurn: Estimate[];
    median: number | null;
    top: { id: string; share: number }[];
    considered: number;
  } | null;
  kill: {
    byTurn: Estimate[];
    median: number | null;
    causes: { damage: number; commander: number; combo: number };
  };
  decked: Estimate;
}

const zeros = (n: number): number[] => new Array<number>(n).fill(0);

export function createAccumulator(
  deck: Pick<CompiledDeck, "identity" | "commanders" | "combos">,
  maxTurns: number,
): Accumulator {
  const commanders = deck.commanders.length;
  return {
    games: 0,
    maxTurns,
    identity: deck.identity,
    commanders,
    comboIds: deck.combos.map((c) => c.id),
    keep7: 0,
    mulliganCounts: zeros(HIST),
    openingLandCounts: zeros(HIST),
    onCurve: zeros(maxTurns),
    landsInPlaySum: zeros(maxTurns),
    manaAvailableSum: zeros(maxTurns),
    manaSpentSum: zeros(maxTurns),
    allColours: zeros(maxTurns),
    curveOut: 0,
    flood: 0,
    commanderTurn: Array.from({ length: commanders }, () => zeros(maxTurns)),
    commanderNever: zeros(commanders),
    comboTurn: zeros(maxTurns),
    comboCounts: zeros(deck.combos.length),
    killTurn: zeros(maxTurns),
    killCauses: zeros(3),
    decked: 0,
  };
}

const clampIndex = (n: number): number => (n < 0 ? 0 : n >= HIST ? HIST - 1 : n);

function inc(a: number[], i: number, by = 1): void {
  a[i] = (a[i] ?? 0) + by;
}

/** Counts a turn (1-based) into a histogram; 0 and out-of-range turns are ignored. */
function bump(hist: number[], turn: number): boolean {
  if (turn < 1 || turn > hist.length) return false;
  inc(hist, turn - 1);
  return true;
}

/** Folds one game into the accumulator. */
export function addGame(acc: Accumulator, rec: GameRecord): void {
  const maxTurns = acc.maxTurns;
  acc.games++;
  if (rec.mulligans === 0) acc.keep7++;
  inc(acc.mulliganCounts, clampIndex(rec.mulligans));
  inc(acc.openingLandCounts, clampIndex(rec.openingLands));

  let spentEveryTurn = maxTurns >= 4;
  for (let t = 1; t <= maxTurns; t++) {
    const i = t - 1;
    if (rec.firstMissedDrop === 0 || rec.firstMissedDrop > t) inc(acc.onCurve, i);
    inc(acc.landsInPlaySum, i, rec.landsInPlay[i] ?? 0);
    inc(acc.manaAvailableSum, i, rec.manaAvailable[i] ?? 0);
    const spent = rec.manaSpent[i] ?? 0;
    inc(acc.manaSpentSum, i, spent);
    if (((rec.colours[i] ?? 0) & acc.identity) === acc.identity) inc(acc.allColours, i);
    if (t >= 2 && t <= 4 && spent < t) spentEveryTurn = false;
  }
  if (spentEveryTurn) acc.curveOut++;
  if (rec.cardsSeen > 0 && rec.landsSeen * FLOOD_DEN >= rec.cardsSeen * FLOOD_NUM) acc.flood++;

  for (let c = 0; c < acc.commanders; c++) {
    const hist = acc.commanderTurn[c];
    if (!hist || !bump(hist, rec.commanderTurn[c] ?? 0)) inc(acc.commanderNever, c);
  }

  bump(acc.comboTurn, rec.comboTurn);
  if (rec.comboIndex >= 0 && rec.comboIndex < acc.comboCounts.length) inc(acc.comboCounts, rec.comboIndex);
  bump(acc.killTurn, rec.killTurn);
  if (rec.killCause > 0) inc(acc.killCauses, rec.killCause - 1);
  if (rec.decked) acc.decked++;
}

function addInto(a: readonly number[], b: readonly number[]): number[] {
  return a.map((v, i) => v + (b[i] ?? 0));
}

/** Sums two accumulators of the same shape (pure; neither input is changed). */
export function mergeAccumulators(a: Accumulator, b: Accumulator): Accumulator {
  const sameShape =
    a.maxTurns === b.maxTurns &&
    a.commanders === b.commanders &&
    a.identity === b.identity &&
    a.comboIds.length === b.comboIds.length &&
    a.comboIds.every((id, i) => id === b.comboIds[i]);
  if (!sameShape) throw new Error("mergeAccumulators: accumulators come from different decks or options");
  return {
    games: a.games + b.games,
    maxTurns: a.maxTurns,
    identity: a.identity,
    commanders: a.commanders,
    comboIds: [...a.comboIds],
    keep7: a.keep7 + b.keep7,
    mulliganCounts: addInto(a.mulliganCounts, b.mulliganCounts),
    openingLandCounts: addInto(a.openingLandCounts, b.openingLandCounts),
    onCurve: addInto(a.onCurve, b.onCurve),
    landsInPlaySum: addInto(a.landsInPlaySum, b.landsInPlaySum),
    manaAvailableSum: addInto(a.manaAvailableSum, b.manaAvailableSum),
    manaSpentSum: addInto(a.manaSpentSum, b.manaSpentSum),
    allColours: addInto(a.allColours, b.allColours),
    curveOut: a.curveOut + b.curveOut,
    flood: a.flood + b.flood,
    commanderTurn: a.commanderTurn.map((h, c) => addInto(h, b.commanderTurn[c] ?? [])),
    commanderNever: addInto(a.commanderNever, b.commanderNever),
    comboTurn: addInto(a.comboTurn, b.comboTurn),
    comboCounts: addInto(a.comboCounts, b.comboCounts),
    killTurn: addInto(a.killTurn, b.killTurn),
    killCauses: addInto(a.killCauses, b.killCauses),
    decked: a.decked + b.decked,
  };
}

/** 95% Wilson score interval for `successes` out of `n`. With n = 0 the interval is [0, 1]. */
export function wilson(successes: number, n: number): Estimate {
  if (n <= 0) return { p: 0, lo: 0, hi: 1 };
  const p = successes / n;
  const z2 = Z * Z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { p, lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

/** Running totals of a histogram: result[i] = count of games with turn ≤ i + 1. */
function cumulative(hist: readonly number[]): number[] {
  let sum = 0;
  return hist.map((v) => {
    sum += v;
    return sum;
  });
}

/** First turn whose cumulative estimate reaches 50%, or null when under 50% by maxTurns. */
function median(byTurn: readonly Estimate[]): number | null {
  const i = byTurn.findIndex((e) => e.p >= 0.5);
  return i < 0 ? null : i + 1;
}

const shares = (counts: readonly number[], n: number): number[] => counts.map((c) => (n > 0 ? c / n : 0));
const means = (sums: readonly number[], n: number): number[] => sums.map((s) => (n > 0 ? s / n : 0));

/** Turns an accumulator into the structured report shown in the UI. */
export function toReport(acc: Accumulator): GoldfishReport {
  const n = acc.games;
  const est = (counts: readonly number[]): Estimate[] => counts.map((c) => wilson(c, n));
  const cdf = (hist: readonly number[]): Estimate[] => est(cumulative(hist));

  const mulliganTotal = acc.mulliganCounts.reduce((s, c, i) => s + c * i, 0);
  const commanderByTurn = acc.commanderTurn.map(cdf);
  const comboByTurn = cdf(acc.comboTurn);
  const killByTurn = cdf(acc.killTurn);
  const top = acc.comboIds
    .map((id, i) => ({ id, count: acc.comboCounts[i] ?? 0 }))
    .filter((c) => c.count > 0)
    .sort((x, y) => y.count - x.count || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
    .slice(0, TOP_COMBOS)
    .map((c) => ({ id: c.id, share: n > 0 ? c.count / n : 0 }));

  return {
    games: n,
    maxTurns: acc.maxTurns,
    mulligan: {
      keep7: wilson(acc.keep7, n),
      mean: n > 0 ? mulliganTotal / n : 0,
      shares: shares(acc.mulliganCounts, n),
    },
    lands: {
      onCurve: est(acc.onCurve),
      meanInPlay: means(acc.landsInPlaySum, n),
      openingShares: shares(acc.openingLandCounts, n),
    },
    mana: {
      meanAvailable: means(acc.manaAvailableSum, n),
      meanSpent: means(acc.manaSpentSum, n),
      allColours: est(acc.allColours),
    },
    curveOut: wilson(acc.curveOut, n),
    flood: wilson(acc.flood, n),
    commander: {
      byTurn: commanderByTurn,
      median: commanderByTurn.map(median),
      never: acc.commanderNever.map((c) => wilson(c, n)),
    },
    combo:
      acc.comboIds.length === 0
        ? null
        : { byTurn: comboByTurn, median: median(comboByTurn), top, considered: acc.comboIds.length },
    kill: {
      byTurn: killByTurn,
      median: median(killByTurn),
      causes: {
        damage: acc.killCauses[0] ?? 0,
        commander: acc.killCauses[1] ?? 0,
        combo: acc.killCauses[2] ?? 0,
      },
    },
    decked: wilson(acc.decked, n),
  };
}
