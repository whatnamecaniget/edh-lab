/**
 * Calibration maths (T-075): does the goldfish simulator agree with Forge where both can be measured?
 *
 * Forge plays a calibration deck against three do-nothing decks (basic lands only), so its game is in effect a
 * goldfish. The Forge side arrives as one `CalibrationMetrics` per game (extracted from the verbose log by
 * forge-runner); the goldfish side is a `GoldfishReport` of the same deck. Per metric this module gives both
 * means with 95% intervals, the signed delta (Forge minus goldfish) and whether it is within tolerance.
 *
 * Censoring: goldfish stops at `report.maxTurns` (the horizon), so turn metrics compare the mean among games
 * where the event happened by the horizon, on both sides; the share of games without the commander by the horizon
 * is a separate row. Both commander rows leave out every Forge game that neither reached the horizon nor was won
 * (a timeout, a loss or a cut-off log), cast or not: keeping its early cast but not its missing one would make
 * Forge look fast.
 *
 * Misses: a row is a "miss" only when the delta's 95% interval lies wholly outside the tolerance band; a delta
 * past the tolerance whose interval still reaches the band is "inconclusive" (more Forge games needed).
 *
 * The verdict (T-084) is `poolCalibration`: per metric the mean of the decks' deltas with a 95% interval over
 * decks, judged by the same rule. A harness or goldfish-model bias moves every deck the same way, so ~40 games a
 * deck over ~30 decks resolve it while each deck's own rows stay informational. (`comparePooledMulligan`, the
 * mulligan rate pooled over games, is the older T-075 view of the same question.)
 *
 * Default tolerances and why (`DEFAULT_CALIBRATION_TOLERANCE`):
 * - Commander turn +-0.75 turns. Less than one turn, so a one-turn systematic shift (enough to move a deck's
 *   speed tier) is always caught; more than the known goldfish gaps of about half a turn (docs/gate-p3.md:
 *   skipped cards are not reconsidered, draw is unmodelled) and than Forge's sampling noise at ~40 games
 *   (sd about 1.5 turns gives a 95% half-width near 0.5).
 * - Lands in play at turn 5 +-0.6 lands. Lands at turn 5 have an sd near 1, so ~40 Forge games give a
 *   half-width near 0.3; Forge counts land drops only (`Land:` lines) while goldfish also counts lands put
 *   onto the battlefield by ramp, a known bias of 0.2-0.4 for a deck with a few land-ramp spells. 0.6 covers
 *   both and is still under one land drop.
 * - Mulligan rate +-10 percentage points (T-086; 5 before). The share of games with at least one mulligan, the
 *   free first one included on both sides (CR 103.5c: Forge logs it as "mulliganed down to 7 cards"). The keep
 *   rules differ by design: goldfish keeps any 2-5 lands, Forge 2.0.16's AI scores the hand (OpeningHand.keep),
 *   so Forge mulligans more (first real run: 26.5% vs 19.0%, +7.5 points pooled; the expected direction). The
 *   row guards the judged metrics, and a keep-rule gap moves them little: over the 30 archetypes a 2-4 lands
 *   rule (+5.7 points) moved the commander turn by +0.01 and lands at turn 5 by -0.05, a 3-5 lands rule
 *   (+28 points) by -0.07 and +0.20. So up to 10 points the other rows stay sound (docs/forge-notes.md).
 * - Lands at turns 3 and 7 and the end (kill) turn have no default tolerance: they are reported for
 *   reading, not judged (pass a tolerance to judge them).
 *
 * Forge's AI is not an optimal pilot, so Forge is expected to be slower (positive turn deltas); every row says
 * the direction, and a miss names the side to look at first (`fix`). A miss never fails CI.
 */
import { type Estimate, type GoldfishReport, wilson } from "../sim/report.ts";

/** What one Forge calibration game says about the calibration deck. Turns are the deck's own turns, 1-based. */
export interface CalibrationMetrics {
  /** Own turn on which the deck first cast its commander, or null when it never did. */
  commanderTurn: number | null;
  /** `landsByTurn[t - 1]`: lands the deck had played by the end of its own turn t, for each own turn taken. */
  landsByTurn: number[];
  /** Mulligans taken, the free first one included (as goldfish counts them). */
  mulligans: number;
  /** Own turn on which the game ended with the deck winning; null for a timeout, a draw, a loss or unknown. */
  endTurn: number | null;
}

/** Largest |Forge - goldfish| accepted per metric; a metric without a tolerance is reported, not judged. */
export interface CalibrationTolerance {
  /** Turns. */
  commanderTurn: number;
  /** Lands in play at turn 5. */
  lands5: number;
  /** Share of games with at least one mulligan (0.05 = 5 points). */
  mulliganRate: number;
  lands3?: number;
  lands7?: number;
  /** Turns. */
  endTurn?: number;
}

export const DEFAULT_CALIBRATION_TOLERANCE: Readonly<CalibrationTolerance> = {
  commanderTurn: 0.75,
  lands5: 0.6,
  mulliganRate: 0.1,
};

/** The text a report shows when there are no Forge games yet. */
export const PENDING_REAL_RUN = "pending real run";

/** A mean (or a share) with its 95% interval; lo/hi are null when n is too small for one. */
export interface CalibrationInterval {
  mean: number;
  lo: number | null;
  hi: number | null;
  n: number;
}

export type CalibrationMetricId =
  | "commanderTurn"
  | "commanderLate"
  | "lands3"
  | "lands5"
  | "lands7"
  | "mulliganRate"
  | "endTurn";

export type CalibrationRowStatus = "ok" | "miss" | "inconclusive" | "info" | "no data" | "pending";

/** Where to look first after a miss: the goldfish engine or the Forge harness (pilot, log extraction). */
export type CalibrationFix = "goldfish model" | "harness";

export interface CalibrationRow {
  metric: CalibrationMetricId;
  label: string;
  unit: "turns" | "lands" | "share";
  forge: CalibrationInterval | null;
  goldfish: CalibrationInterval | null;
  /** Forge mean minus goldfish mean; positive turns = Forge slower. */
  delta: number | null;
  /** 95% interval of the delta. */
  deltaCi: { lo: number; hi: number } | null;
  tolerance: number | null;
  /** |delta| <= tolerance; null when not judged or no data. */
  within: boolean | null;
  status: CalibrationRowStatus;
  fix: CalibrationFix | null;
  /** One plain sentence: the direction and what it means. */
  note: string;
}

export interface CalibrationReport {
  /**
   * pending: no Forge games; miss: a judged row is a confident miss; inconclusive: a judged row is past its
   * tolerance but within noise; incomplete: some judged metric has no data on one side.
   */
  status: "pending" | "ok" | "miss" | "inconclusive" | "incomplete";
  forgeGames: number;
  goldfishGames: number;
  /** Goldfish turns played (`report.maxTurns`): turn metrics are compared up to it. */
  horizon: number;
  /** Goldfish commander index the commander rows use. */
  commander: number;
  rows: CalibrationRow[];
}

export interface CalibrationOptions {
  /** Which goldfish commander (partners) the Forge commander turn is compared with; default 0. */
  commander?: number;
}

const Z = 1.96;

/** Two-sided 95% Student t critical values for df 1..30. */
const T975 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

/** Two-sided 95% t critical value; a table to df 30, then the Cornish-Fisher expansion (error < 0.001). */
export function t975(df: number): number {
  if (!(df >= 1)) return Number.POSITIVE_INFINITY;
  const d = Math.floor(df);
  const table = T975[d - 1];
  if (table !== undefined) return table;
  const z3 = Z ** 3;
  const z5 = Z ** 5;
  return Z + (z3 + Z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * Z) / (96 * df * df);
}

interface Spread {
  mean: number;
  sd: number | null;
  n: number;
}

function interval({ mean, sd, n }: Spread): CalibrationInterval {
  if (sd === null || n < 2) return { mean, lo: null, hi: null, n };
  const half = (t975(n - 1) * sd) / Math.sqrt(n);
  return { mean, lo: mean - half, hi: mean + half, n };
}

/** Mean and sample sd of plain values; null when there are none. */
function sample(values: readonly number[]): Spread | null {
  const n = values.length;
  if (n === 0) return null;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  if (n < 2) return { mean, sd: null, n };
  const ss = values.reduce((s, v) => s + (v - mean) ** 2, 0);
  return { mean, sd: Math.sqrt(ss / (n - 1)), n };
}

/**
 * Mean turn among games where the event happened by the horizon, from a goldfish cumulative curve
 * (`byTurn[i].p` = share of games with the event by turn i + 1).
 */
function cdfSpread(byTurn: readonly Estimate[], games: number): Spread | null {
  let prev = 0;
  let m1 = 0;
  let m2 = 0;
  for (const [i, e] of byTurn.entries()) {
    const pmf = Math.max(0, e.p - prev);
    prev = Math.max(prev, e.p);
    m1 += (i + 1) * pmf;
    m2 += (i + 1) ** 2 * pmf;
  }
  if (prev <= 0 || games <= 0) return null;
  const mean = m1 / prev;
  return { mean, sd: Math.sqrt(Math.max(0, m2 / prev - mean * mean)), n: Math.round(prev * games) };
}

/** Welch 95% interval of a difference of two means. */
function deltaOfMeans(f: Spread, g: Spread): { lo: number; hi: number } | null {
  if (f.sd === null || g.sd === null || f.n < 2 || g.n < 2) return null;
  const a = f.sd ** 2 / f.n;
  const b = g.sd ** 2 / g.n;
  const d = f.mean - g.mean;
  if (a + b === 0) return { lo: d, hi: d };
  const df = (a + b) ** 2 / (a ** 2 / (f.n - 1) + b ** 2 / (g.n - 1));
  const half = t975(df) * Math.sqrt(a + b);
  return { lo: d - half, hi: d + half };
}

const share = (count: number, n: number): CalibrationInterval => {
  const w = wilson(count, n);
  return { mean: w.p, lo: w.lo, hi: w.hi, n };
};

/** Newcombe's hybrid score interval for a difference of two proportions (from their Wilson intervals). */
function deltaOfShares(f: CalibrationInterval, g: CalibrationInterval): { lo: number; hi: number } | null {
  if (f.lo === null || f.hi === null || g.lo === null || g.hi === null) return null;
  const d = f.mean - g.mean;
  return {
    lo: d - Math.sqrt((f.mean - f.lo) ** 2 + (g.hi - g.mean) ** 2),
    hi: d + Math.sqrt((f.hi - f.mean) ** 2 + (g.mean - g.lo) ** 2),
  };
}

interface RowSpec {
  metric: CalibrationMetricId;
  label: string;
  unit: CalibrationRow["unit"];
  tolerance: number | undefined;
  /** Side to fix when Forge is above / below goldfish by more than the tolerance. */
  fixAbove: CalibrationFix;
  fixBelow: CalibrationFix;
  /** Words for Forge above / below goldfish. */
  above: string;
  below: string;
  /** Why the expected direction is expected (shown when the delta has that sign), if there is one. */
  expected?: { sign: 1 | -1; why: string };
  /** A sentence added to the note whenever there are values (a caveat about the row). */
  remark?: string;
}

const fmt = (x: number, unit: CalibrationRow["unit"]): string =>
  unit === "share" ? `${(Math.abs(x) * 100).toFixed(1)} points` : `${Math.abs(x).toFixed(2)} ${unit}`;

function makeRow(
  spec: RowSpec,
  forge: CalibrationInterval | null,
  goldfish: CalibrationInterval | null,
  deltaCi: { lo: number; hi: number } | null,
  pending: boolean,
): CalibrationRow {
  const tolerance = spec.tolerance ?? null;
  const base = { metric: spec.metric, label: spec.label, unit: spec.unit, forge, goldfish, tolerance };
  if (pending || forge === null || goldfish === null) {
    const status = pending ? "pending" : "no data";
    const note = pending
      ? `${PENDING_REAL_RUN}: no Forge calibration games yet.`
      : forge === null
        ? "No Forge game has this metric (e.g. the event never happened by the horizon)."
        : "Goldfish has no value for this metric (beyond its turns, or never happened).";
    return { ...base, delta: null, deltaCi: null, within: null, status, fix: null, note };
  }
  const delta = forge.mean - goldfish.mean;
  const within = tolerance === null ? null : Math.abs(delta) <= tolerance;
  const sign = delta > 0 ? 1 : delta < 0 ? -1 : 0;
  const words =
    sign === 0
      ? "Forge equals goldfish"
      : `Forge ${sign > 0 ? spec.above : spec.below} by ${fmt(delta, spec.unit)}`;
  const why =
    spec.expected && sign === spec.expected.sign ? ` (expected direction: ${spec.expected.why})` : "";
  const fix = within === false ? (sign > 0 ? spec.fixAbove : spec.fixBelow) : null;
  // A confident miss: the whole delta interval lies outside the tolerance band.
  const confident =
    within === false &&
    deltaCi !== null &&
    tolerance !== null &&
    (deltaCi.lo > tolerance || deltaCi.hi < -tolerance);
  const verdict =
    within === null
      ? ""
      : within
        ? "; within tolerance"
        : confident
          ? `; outside tolerance, check the ${fix} first`
          : `; past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games ` +
            `needed (if it holds, check the ${fix})`;
  const remark = spec.remark ? ` ${spec.remark}` : "";
  return {
    ...base,
    delta,
    deltaCi,
    within,
    status: within === null ? "info" : within ? "ok" : confident ? "miss" : "inconclusive",
    fix,
    note: `${words}${why}${verdict}.${remark}`,
  };
}

const MULLIGAN_SPEC: Omit<RowSpec, "tolerance" | "label"> = {
  metric: "mulliganRate",
  unit: "share",
  fixAbove: "goldfish model",
  fixBelow: "goldfish model",
  above: "higher",
  below: "lower",
  // T-086: Forge 2.0.16's AI keeps when its hand score (odds of the lands it needs by a turn, cheap castable
  // plays, key cards) clears a bar, and sends back 5-land hands with few spells; goldfish keeps any 2-5 lands.
  expected: {
    sign: 1,
    why: "Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule",
  },
};

/** Forge games that say something about the horizon: they reached it or were won before it. */
const observedToHorizon = (m: CalibrationMetrics, horizon: number): boolean =>
  m.endTurn !== null || m.landsByTurn.length >= horizon;

const SLOW = "the Forge AI is not an optimal pilot";

/** Every metric in report order. */
export const CALIBRATION_METRICS: readonly CalibrationMetricId[] = [
  "commanderTurn",
  "commanderLate",
  "lands3",
  "lands5",
  "lands7",
  "mulliganRate",
  "endTurn",
];

/** The row spec (label, unit, tolerance, directions) of a metric, for per-deck and pooled rows alike. */
function rowSpec(metric: CalibrationMetricId, horizon: number, tol: CalibrationTolerance): RowSpec {
  switch (metric) {
    case "commanderTurn":
      return {
        metric,
        label: `Commander cast turn (cast by turn ${horizon})`,
        unit: "turns",
        tolerance: tol.commanderTurn,
        fixAbove: "harness",
        fixBelow: "goldfish model",
        above: "slower",
        below: "faster",
        expected: { sign: 1, why: SLOW },
      };
    case "commanderLate":
      return {
        metric,
        label: `Commander not cast by turn ${horizon}`,
        unit: "share",
        tolerance: undefined,
        fixAbove: "harness",
        fixBelow: "goldfish model",
        above: "higher",
        below: "lower",
        expected: { sign: 1, why: SLOW },
      };
    case "lands3":
    case "lands5":
    case "lands7":
      return {
        metric,
        label: `Lands in play, turn ${metric.slice(-1)}`,
        unit: "lands",
        tolerance: tol[metric],
        // Forge counts land drops only (ramped lands are not in its log): fewer lands points at the harness.
        fixAbove: "goldfish model",
        fixBelow: "harness",
        above: "more",
        below: "fewer",
        expected: { sign: -1, why: "Forge counts land drops only, goldfish also ramped lands" },
        remark:
          "The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).",
      };
    case "mulliganRate":
      return { ...MULLIGAN_SPEC, label: "Games with a mulligan", tolerance: tol.mulliganRate };
    case "endTurn":
      return {
        metric,
        label: `Win turn (won by turn ${horizon})`,
        unit: "turns",
        tolerance: tol.endTurn,
        fixAbove: "harness",
        fixBelow: "goldfish model",
        above: "slower",
        below: "faster",
        expected: { sign: 1, why: SLOW },
      };
  }
}

/**
 * Forge calibration games vs a goldfish report of the same deck. With no Forge games every row is
 * "pending real run" (goldfish values still shown). Rows: commander turn (mean among games cast by the
 * horizon), commander not cast by the horizon (share), lands in play at turns 3, 5 and 7 (games that reached
 * that own turn), mulligan rate (at least one mulligan), end turn (wins by the horizon vs goldfish kill turn).
 */
export function compareMetrics(
  forge: readonly CalibrationMetrics[],
  goldfish: GoldfishReport,
  tol: CalibrationTolerance = DEFAULT_CALIBRATION_TOLERANCE,
  opts: CalibrationOptions = {},
): CalibrationReport {
  const horizon = goldfish.maxTurns;
  const commander = opts.commander ?? 0;
  const pending = forge.length === 0;
  const g = goldfish.games;
  const rows: CalibrationRow[] = [];

  // Commander rows use only games that reached the horizon or were won before it: a timeout, loss or cut-off
  // log says when an early cast happened but not whether a missing one would have, so it is left out whole.
  const observed = forge.filter((m) => observedToHorizon(m, horizon));
  // Commander turn, among games where it was cast by the horizon.
  const castTurns = observed.flatMap((m) =>
    m.commanderTurn !== null && m.commanderTurn <= horizon ? [m.commanderTurn] : [],
  );
  const fCmd = sample(castTurns);
  const gCmd = cdfSpread(goldfish.commander.byTurn[commander] ?? [], g);
  rows.push(
    makeRow(
      rowSpec("commanderTurn", horizon, tol),
      fCmd && interval(fCmd),
      gCmd && interval(gCmd),
      fCmd && gCmd ? deltaOfMeans(fCmd, gCmd) : null,
      pending,
    ),
  );

  // Share of games without the commander by the horizon (same games).
  const late = observed.length - castTurns.length;
  const fLate = observed.length > 0 ? share(late, observed.length) : null;
  const never = goldfish.commander.never[commander];
  const gLate = never && g > 0 ? share(Math.round(never.p * g), g) : null;
  rows.push(
    makeRow(
      rowSpec("commanderLate", horizon, tol),
      fLate,
      gLate,
      fLate && gLate ? deltaOfShares(fLate, gLate) : null,
      pending,
    ),
  );

  // Lands in play by turn.
  for (const [turn, metric] of [
    [3, "lands3"],
    [5, "lands5"],
    [7, "lands7"],
  ] as const) {
    const values = forge.flatMap((m) => {
      const v = m.landsByTurn[turn - 1];
      return v === undefined ? [] : [v];
    });
    const fLands = sample(values);
    const gMean = turn <= horizon && g > 0 ? goldfish.lands.meanInPlay[turn - 1] : undefined;
    // The goldfish report keeps means only: its interval borrows Forge's spread (same distribution if they agree).
    const gLands: Spread | null = gMean === undefined ? null : { mean: gMean, sd: fLands?.sd ?? null, n: g };
    rows.push(
      makeRow(
        rowSpec(metric, horizon, tol),
        fLands && interval(fLands),
        gLands && interval(gLands),
        fLands && gLands ? deltaOfMeans(fLands, gLands) : null,
        pending,
      ),
    );
  }

  // Mulligan rate.
  const fMull = forge.length > 0 ? share(forge.filter((m) => m.mulligans > 0).length, forge.length) : null;
  const gMull = g > 0 ? share(g - Math.round(goldfish.mulligan.keep7.p * g), g) : null;
  rows.push(
    makeRow(
      rowSpec("mulliganRate", horizon, tol),
      fMull,
      gMull,
      fMull && gMull ? deltaOfShares(fMull, gMull) : null,
      pending,
    ),
  );

  // End turn: Forge wins by the horizon (timeouts excluded) vs the goldfish kill turn.
  const ends = forge.flatMap((m) => (m.endTurn !== null && m.endTurn <= horizon ? [m.endTurn] : []));
  const fEnd = sample(ends);
  const gEnd = cdfSpread(goldfish.kill.byTurn, g);
  rows.push(
    makeRow(
      rowSpec("endTurn", horizon, tol),
      fEnd && interval(fEnd),
      gEnd && interval(gEnd),
      fEnd && gEnd ? deltaOfMeans(fEnd, gEnd) : null,
      pending,
    ),
  );

  const status = verdict(rows, pending);
  return { status, forgeGames: forge.length, goldfishGames: g, horizon, commander, rows };
}

/** A pooled row: the per-deck rows of one metric averaged over decks. */
export interface PooledCalibrationRow extends CalibrationRow {
  /** Decks with a value on both sides (the pool); `forge.n` / `goldfish.n` are their games summed. */
  decks: number;
}

export interface PooledCalibrationReport {
  /** As `CalibrationReport.status`, from the pooled rows: this is the calibration verdict. */
  status: CalibrationReport["status"];
  /** Decks with at least one Forge game. */
  decks: number;
  forgeGames: number;
  horizon: number;
  rows: PooledCalibrationRow[];
}

/**
 * Mean of the values and its 95% t interval over them (one value per deck); no interval below 2 values. A share's
 * interval is kept inside 0..1.
 */
function overDecks(values: readonly number[], n: number, unit?: CalibrationRow["unit"]): CalibrationInterval {
  const i = interval(sample(values) as Spread);
  const clamp = (x: number | null): number | null =>
    x === null || unit !== "share" ? x : Math.min(1, Math.max(0, x));
  return { mean: i.mean, lo: clamp(i.lo), hi: clamp(i.hi), n };
}

/**
 * The calibration verdict (T-084): per metric, the mean over decks of each deck's delta (Forge mean minus
 * goldfish mean) with a 95% t interval over decks (df = decks - 1), judged against the tolerance with the same
 * rule as a deck row (a miss only when the whole interval lies outside the band). Pooling over decks is what
 * makes ~40 games a deck enough: a deck's own row is noisy (and stays informational), but a harness or model
 * bias moves every deck the same way. Equal weight per deck; a deck without a value for a metric (no Forge
 * game reached that turn, or no goldfish side) is left out of that metric. The interval covers both the
 * per-deck sampling noise and real differences between decks, so it is conservative.
 * Expects reports of one run (same horizon); the horizon is read from the first.
 */
export function poolCalibration(
  reports: readonly CalibrationReport[],
  tol: CalibrationTolerance = DEFAULT_CALIBRATION_TOLERANCE,
): PooledCalibrationReport {
  const horizon = reports[0]?.horizon ?? 0;
  const played = reports.filter((r) => r.forgeGames > 0);
  const pending = played.length === 0;
  const rows = CALIBRATION_METRICS.map((metric): PooledCalibrationRow => {
    const spec = rowSpec(metric, horizon, tol);
    const deckRows = played.flatMap((r) => {
      const row = r.rows.find((x) => x.metric === metric);
      return row?.forge && row.goldfish && row.delta !== null
        ? [{ forge: row.forge, goldfish: row.goldfish, delta: row.delta }]
        : [];
    });
    const decks = deckRows.length;
    if (decks === 0) return { ...makeRow(spec, null, null, null, pending), decks };
    const forge = overDecks(
      deckRows.map((d) => d.forge.mean),
      deckRows.reduce((s, d) => s + d.forge.n, 0),
      spec.unit,
    );
    const goldfish = overDecks(
      deckRows.map((d) => d.goldfish.mean),
      deckRows.reduce((s, d) => s + d.goldfish.n, 0),
      spec.unit,
    );
    const delta = overDecks(
      deckRows.map((d) => d.delta),
      decks,
    );
    const deltaCi = delta.lo === null || delta.hi === null ? null : { lo: delta.lo, hi: delta.hi };
    return { ...makeRow(spec, forge, goldfish, deltaCi, pending), decks };
  });
  return {
    status: verdict(rows, pending),
    decks: played.length,
    forgeGames: played.reduce((s, r) => s + r.forgeGames, 0),
    horizon,
    rows,
  };
}

/** Report status from its rows: a confident miss, then inconclusive, then ok when every judged row is ok. */
function verdict(rows: readonly CalibrationRow[], pending: boolean): CalibrationReport["status"] {
  const judged = rows.filter((r) => r.tolerance !== null);
  if (pending) return "pending";
  if (judged.some((r) => r.status === "miss")) return "miss";
  if (judged.some((r) => r.status === "inconclusive")) return "inconclusive";
  return judged.every((r) => r.status === "ok") ? "ok" : "incomplete";
}

export interface PooledMulliganInput {
  forge: readonly CalibrationMetrics[];
  goldfish: GoldfishReport;
}

/**
 * The mulligan rate over every calibration deck at once. The mulligan rule is policy-wide (one rule for every
 * deck), so pooling gives the ~250 Forge games a +-5 point tolerance needs. Forge: the pooled share with its
 * Wilson interval. Goldfish: what goldfish predicts for the same mix of games, each deck's rate weighted by its
 * Forge games (equal weights while there are none), with a normal interval from each deck's goldfish games.
 */
export function comparePooledMulligan(
  decks: readonly PooledMulliganInput[],
  tol: CalibrationTolerance = DEFAULT_CALIBRATION_TOLERANCE,
): CalibrationRow {
  const used = decks.filter((d) => d.goldfish.games > 0);
  const forgeGames = used.reduce((s, d) => s + d.forge.length, 0);
  const pending = forgeGames === 0;
  const weight = (d: PooledMulliganInput): number =>
    pending ? 1 / used.length : d.forge.length / forgeGames;
  const rate = (d: PooledMulliganInput): number => 1 - d.goldfish.mulligan.keep7.p;
  let p = 0;
  let variance = 0;
  for (const d of used) {
    const w = weight(d);
    p += w * rate(d);
    variance += (w * w * rate(d) * (1 - rate(d))) / d.goldfish.games;
  }
  const half = Z * Math.sqrt(variance);
  const goldfish: CalibrationInterval | null =
    used.length === 0
      ? null
      : {
          mean: p,
          lo: Math.max(0, p - half),
          hi: Math.min(1, p + half),
          n: used.reduce((s, d) => s + d.goldfish.games, 0),
        };
  const mulled = used.reduce((s, d) => s + d.forge.filter((m) => m.mulligans > 0).length, 0);
  const forge = pending ? null : share(mulled, forgeGames);
  return makeRow(
    { ...MULLIGAN_SPEC, label: "Games with a mulligan, all decks pooled", tolerance: tol.mulliganRate },
    forge,
    goldfish,
    forge && goldfish ? deltaOfShares(forge, goldfish) : null,
    pending,
  );
}
