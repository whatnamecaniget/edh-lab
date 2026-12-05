/**
 * Pure helpers for the goldfish page (F7 UI): turning a saved deck or a pasted list into a
 * `CommanderDeckInput`, clamping the options form, and mapping a `GoldfishReport` to the view-model
 * (headline sentences and chart series). No DOM, no network.
 */
import {
  type CommanderDeckInput,
  type CompactCard,
  type CompiledDeck,
  DEFAULT_MULLIGAN,
  type DeckEntry,
  type Estimate,
  type GoldfishOptions,
  type GoldfishReport,
  type MulliganRule,
  resolveOptions,
  wilson,
} from "@edh-lab/core";
import type { SavedDeck } from "$lib/deckbuild/store";
import { checkDeckText } from "$lib/deckcheck/check";

/* ---------- deck sources ---------- */

export interface UnmatchedCard {
  name: string;
  qty: number;
}

export interface DeckSource {
  input?: CommanderDeckInput;
  /** Cards that could not be found in the card data: always listed, never dropped silently. */
  unmatched: UnmatchedCard[];
  /** A pasted list that names no commander: the user has to pick one of `candidates`. */
  needsCommander: boolean;
  candidates: CompactCard[];
  /** Set when no deck could be made at all. */
  error?: string;
}

/** A saved deck → deck input. Cards gone from the card data are listed as unmatched. */
export function fromSavedDeck(saved: SavedDeck, cards: ReadonlyMap<string, CompactCard>): DeckSource {
  const unmatched: UnmatchedCard[] = [];
  const lead = cards.get(saved.commander);
  const partner = saved.partner ? cards.get(saved.partner) : undefined;
  if (saved.partner && !partner) unmatched.push({ name: `Partner (card ${saved.partner})`, qty: 1 });
  const entries: DeckEntry[] = [];
  for (const p of saved.picks) {
    const card = cards.get(p.oid);
    if (card) entries.push({ card, qty: p.qty });
    else unmatched.push({ name: `Card ${p.oid}`, qty: p.qty });
  }
  if (!lead) {
    return {
      unmatched: [{ name: `Commander (card ${saved.commander})`, qty: 1 }, ...unmatched],
      needsCommander: false,
      candidates: [],
      error: "The commander of this deck is not in the card data any more.",
    };
  }
  return {
    input: { commanders: partner ? [lead, partner] : [lead], cards: entries },
    unmatched,
    needsCommander: false,
    candidates: [],
  };
}

/** A pasted list → deck input. `picks` are commander oids chosen when the list names none. */
export function fromPastedList(
  text: string,
  byName: Parameters<typeof checkDeckText>[1],
  picks: readonly string[] = [],
): DeckSource {
  if (text.trim() === "") {
    return { unmatched: [], needsCommander: false, candidates: [], error: "Paste a decklist first." };
  }
  const r = checkDeckText(text, byName, picks);
  const unmatched = r.unmatched.map((u) => ({ name: u.name, qty: u.qty }));
  if (!r.input) {
    return {
      unmatched,
      needsCommander: r.needsCommander && r.candidates.length > 0,
      candidates: r.candidates,
      error: r.candidates.length === 0 ? "No commander found in this list." : "Pick a commander to continue.",
    };
  }
  return { input: r.input, unmatched, needsCommander: false, candidates: r.candidates };
}

/** Names of the commanders in the order the report lists them. */
export const commanderNames = (deck: Pick<CompiledDeck, "profiles" | "commanders">): string[] =>
  deck.commanders.map((i) => deck.profiles[i]?.name ?? "Commander");

/* ---------- options form ---------- */

export const GAMES_MIN = 1_000;
export const GAMES_MAX = 1_000_000;
export const GAMES_DEFAULT = 100_000;
export const TURNS_MIN = 1;
export const TURNS_MAX = 20;
export const TURNS_DEFAULT = 10;

export type MulliganChoice = "standard" | "picky" | "keep";

export const MULLIGAN_CHOICES: { value: MulliganChoice; label: string; rule: MulliganRule }[] = [
  { value: "standard", label: "Keep 2 to 5 lands, up to 3 mulligans", rule: DEFAULT_MULLIGAN },
  {
    value: "picky",
    label: "Keep 3 or 4 lands, up to 3 mulligans",
    rule: { ...DEFAULT_MULLIGAN, minLands: 3, maxLands: 4 },
  },
  { value: "keep", label: "Always keep the opening seven", rule: { ...DEFAULT_MULLIGAN, maxMulligans: 0 } },
];

/** What the form holds: values as typed, possibly empty or out of range. */
export interface OptionsForm {
  games: number | string;
  maxTurns: number | string;
  seed: number | string;
  mulligan: string;
  firstDraw: boolean;
  opponents: number | string;
}

export const DEFAULT_FORM: OptionsForm = {
  games: GAMES_DEFAULT,
  maxTurns: TURNS_DEFAULT,
  seed: 1,
  mulligan: "standard",
  firstDraw: true,
  opponents: "1",
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  // A cleared number input binds to null, so anything but a number or a numeric string falls back.
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export interface ClampedForm {
  games: number;
  maxTurns: number;
  seed: number;
  mulligan: MulliganChoice;
  firstDraw: boolean;
  opponents: 1 | 3;
}

/** The form with every value forced into range. */
export function clampForm(f: OptionsForm): ClampedForm {
  const choice = MULLIGAN_CHOICES.find((m) => m.value === f.mulligan);
  return {
    games: clampInt(f.games, GAMES_MIN, GAMES_MAX, GAMES_DEFAULT),
    maxTurns: clampInt(f.maxTurns, TURNS_MIN, TURNS_MAX, TURNS_DEFAULT),
    seed: clampInt(f.seed, 0, 0xffffffff, 1),
    mulligan: choice ? choice.value : "standard",
    firstDraw: f.firstDraw,
    opponents: Number(f.opponents) === 3 ? 3 : 1,
  };
}

/** Form → simulator options. */
export function toOptions(form: OptionsForm): GoldfishOptions {
  const f = clampForm(form);
  const rule = MULLIGAN_CHOICES.find((m) => m.value === f.mulligan)?.rule;
  return resolveOptions({
    games: f.games,
    maxTurns: f.maxTurns,
    seed: f.seed,
    firstDraw: f.firstDraw,
    opponents: f.opponents,
    ...(rule ? { mulligan: rule } : {}),
  });
}

/* ---------- report → view-model ---------- */

/** "62%", "<1%" and ">99%" so a rounded figure never claims certainty. */
export function pct(p: number): string {
  const r = Math.round(p * 100);
  if (r <= 0 && p > 0) return "<1%";
  if (r >= 100 && p < 1) return ">99%";
  return `${r}%`;
}

const one = (n: number): string => (n * 100).toFixed(1);

/** The 95% interval as plain text: "95% interval 61.7 to 62.9%". */
export function intervalText(e: Estimate): string {
  return `95% interval ${one(e.lo)} to ${one(e.hi)}%`;
}

/** One sentence with the probability set apart, so the page can attach the interval to it. */
export interface Headline {
  id: string;
  /** The full sentence, for tests and screen readers. */
  text: string;
  before: string;
  est: Estimate;
  after: string;
}

function headline(id: string, before: string, est: Estimate, after: string): Headline {
  return { id, text: `${before}${pct(est.p)}${after}`, before, est, after };
}

const at = <T>(a: readonly T[], i: number): T | undefined => a[Math.max(0, Math.min(a.length - 1, i))];

/** Plain-language results. `names` are the commanders in report order. */
export function headlines(report: GoldfishReport, names: readonly string[]): Headline[] {
  if (report.games === 0) return [];
  const out: Headline[] = [];
  const n = report.maxTurns;

  out.push(headline("keep7", "Opening seven kept as drawn in ", report.mulligan.keep7, " of games"));

  const dropsTurn = Math.min(4, n);
  const drops = at(report.lands.onCurve, dropsTurn - 1);
  if (drops) {
    out.push(
      headline("lands", `Land drop made every turn through turn ${dropsTurn} in `, drops, " of games"),
    );
  }

  report.commander.byTurn.forEach((cdf, i) => {
    const turn = report.commander.median[i] ?? n;
    const est = at(cdf, turn - 1);
    if (!est) return;
    const who = names.length > 1 ? (names[i] ?? `Commander ${i + 1}`) : "Commander";
    out.push(headline(`commander-${i}`, `${who} out by turn ${turn} in `, est, " of games"));
  });

  const colourTurn = Math.min(5, n);
  const colours = at(report.mana.allColours, colourTurn - 1);
  if (colours) {
    out.push(headline("colours", `All colours of the deck by turn ${colourTurn} in `, colours, " of games"));
  }

  out.push(headline("curve", "Used all mana on turns 2 to 4 in ", report.curveOut, " of games"));

  if (report.combo) {
    const turn = report.combo.median ?? n;
    const est = at(report.combo.byTurn, turn - 1);
    if (est) out.push(headline("combo", `A combo assembled by turn ${turn} in `, est, " of games"));
  }

  const killTurn = report.kill.median ?? n;
  const kill = at(report.kill.byTurn, killTurn - 1);
  if (kill) out.push(headline("kill", `Opponents out by turn ${killTurn} in `, kill, " of games"));

  out.push(
    headline("flood", "Flooded (60% or more lands in the first cards seen) in ", report.flood, " of games"),
  );
  if (report.decked.p > 0) {
    out.push(headline("decked", "Decked before the last turn in ", report.decked, " of games"));
  }
  return out;
}

/* ---------- chart series ---------- */

export interface Point {
  /** x label: a turn number or a category. */
  x: string;
  y: number;
  lo: number;
  hi: number;
}

export interface Series {
  name: string;
  points: Point[];
  /** Probabilities carry an interval; means do not. */
  interval: boolean;
}

export interface ChartData {
  id: string;
  title: string;
  sub: string;
  kind: "line" | "bars";
  xTitle: string;
  /** "pct" series are 0..1 probabilities; "mana" and "lands" are plain averages. */
  unit: "pct" | "mana" | "lands";
  series: Series[];
}

const turnLabels = (n: number): string[] => Array.from({ length: n }, (_, i) => String(i + 1));

const prob = (labels: readonly string[], es: readonly Estimate[]): Point[] =>
  labels.map((x, i) => {
    const e = es[i] ?? { p: 0, lo: 0, hi: 1 };
    return { x, y: e.p, lo: e.lo, hi: e.hi };
  });

const means = (labels: readonly string[], vs: readonly number[]): Point[] =>
  labels.map((x, i) => ({ x, y: vs[i] ?? 0, lo: vs[i] ?? 0, hi: vs[i] ?? 0 }));

/** Shares of games, each with its Wilson interval (the report keeps shares, not counts). */
const shareEstimates = (shares: readonly number[], games: number): Estimate[] =>
  shares.map((s) => wilson(Math.round(s * games), games));

/** Drops trailing categories that never happened, but keeps at least `min`. */
function trim<T>(items: readonly T[], zero: (t: T) => boolean, min: number): T[] {
  let end = items.length;
  while (end > min && zero(items[end - 1] as T)) end--;
  return items.slice(0, end);
}

export function chartData(report: GoldfishReport, names: readonly string[]): ChartData[] {
  if (report.games === 0) return [];
  const turns = turnLabels(report.maxTurns);
  const charts: ChartData[] = [];

  const mull = trim(shareEstimates(report.mulligan.shares, report.games), (e) => e.p === 0, 2);
  const mullLabels = mull.map((_, i) => String(i));
  charts.push({
    id: "mulligans",
    title: "Mulligans",
    sub: "Share of games by mulligans taken. The first one is free in multiplayer.",
    kind: "bars",
    xTitle: "Mulligans",
    unit: "pct",
    series: [{ name: "Games", points: prob(mullLabels, mull), interval: true }],
  });

  const open = trim(shareEstimates(report.lands.openingShares, report.games), (e) => e.p === 0, 2);
  charts.push({
    id: "opening-lands",
    title: "Lands in the opening hand",
    sub: "After mulligans and bottoming.",
    kind: "bars",
    xTitle: "Lands in hand",
    unit: "pct",
    series: [
      {
        name: "Games",
        points: prob(
          open.map((_, i) => String(i)),
          open,
        ),
        interval: true,
      },
    ],
  });

  charts.push({
    id: "lands",
    title: "Lands in play",
    sub: "Average lands on the battlefield at the end of each turn.",
    kind: "line",
    xTitle: "Turn",
    unit: "lands",
    series: [{ name: "Lands in play", points: means(turns, report.lands.meanInPlay), interval: false }],
  });

  charts.push({
    id: "on-curve",
    title: "Land drop every turn",
    sub: "Share of games with a land played on every turn so far.",
    kind: "line",
    xTitle: "Turn",
    unit: "pct",
    series: [{ name: "On curve", points: prob(turns, report.lands.onCurve), interval: true }],
  });

  charts.push({
    id: "mana",
    title: "Mana by turn",
    sub: "Average mana you could make and average mana you spent.",
    kind: "line",
    xTitle: "Turn",
    unit: "mana",
    series: [
      { name: "Available", points: means(turns, report.mana.meanAvailable), interval: false },
      { name: "Spent", points: means(turns, report.mana.meanSpent), interval: false },
    ],
  });

  charts.push({
    id: "colours",
    title: "All colours available",
    sub: "Share of games that can make every colour of the deck by each turn.",
    kind: "line",
    xTitle: "Turn",
    unit: "pct",
    series: [{ name: "All colours", points: prob(turns, report.mana.allColours), interval: true }],
  });

  charts.push({
    id: "commander",
    title: "Commander cast by turn",
    sub: "Share of games where the commander has been cast by each turn.",
    kind: "line",
    xTitle: "Turn",
    unit: "pct",
    series: report.commander.byTurn.map((cdf, i) => ({
      name: names.length > 1 ? (names[i] ?? `Commander ${i + 1}`) : "Commander",
      points: prob(turns, cdf),
      interval: true,
    })),
  });

  if (report.combo) {
    charts.push({
      id: "combo",
      title: "Combo assembled by turn",
      sub:
        report.combo.considered === 1
          ? "Share of games where the combo is in play by each turn."
          : `Share of games where any of ${report.combo.considered} combos is in play by each turn.`,
      kind: "line",
      xTitle: "Turn",
      unit: "pct",
      series: [{ name: "A combo", points: prob(turns, report.combo.byTurn), interval: true }],
    });
  }

  charts.push({
    id: "kill",
    title: "Opponents out by turn",
    sub: "Share of games that end with every opponent beaten by each turn.",
    kind: "line",
    xTitle: "Turn",
    unit: "pct",
    series: [{ name: "Kill", points: prob(turns, report.kill.byTurn), interval: true }],
  });

  return charts;
}

export interface CauseRow {
  label: string;
  games: number;
  share: Estimate;
}

/** Why games ended in a kill: combat damage, commander damage or a combo. */
export function killCauses(report: GoldfishReport): CauseRow[] {
  const c = report.kill.causes;
  const rows: CauseRow[] = [
    { label: "Combat damage", games: c.damage, share: wilson(c.damage, report.games) },
    { label: "Commander damage", games: c.commander, share: wilson(c.commander, report.games) },
    { label: "Combo", games: c.combo, share: wilson(c.combo, report.games) },
  ];
  return rows.filter((r) => r.games > 0);
}

export interface NamedCombo {
  id: string;
  pieces: string;
  share: Estimate;
}

/** The most common combos with their pieces, named from the compiled deck. */
export function topCombos(report: GoldfishReport, deck: CompiledDeck): NamedCombo[] {
  if (!report.combo) return [];
  return report.combo.top.map((t) => {
    const combo = deck.combos.find((c) => c.id === t.id);
    const pieces = (combo?.pieces ?? []).map((i) => deck.profiles[i]?.name ?? "?").join(" + ");
    return {
      id: t.id,
      pieces: pieces || `Combo ${t.id}`,
      share: wilson(Math.round(t.share * report.games), report.games),
    };
  });
}

/** Text of one chart point for the hover and keyboard readout. */
export function readoutText(chart: ChartData, index: number): string {
  const first = chart.series[0]?.points[index];
  if (!first) return "";
  const lead = chart.kind === "bars" ? first.x : `Turn ${first.x}`;
  const parts = chart.series.map((s) => {
    const p = s.points[index];
    if (!p) return "";
    const label = chart.series.length > 1 ? `${s.name} ` : "";
    if (s.interval) return `${label}${pct(p.y)} (${intervalText({ p: p.y, lo: p.lo, hi: p.hi })})`;
    return `${label}${p.y.toFixed(2)}${chart.unit === "lands" ? " lands" : " mana"}`;
  });
  return `${lead}: ${parts.filter(Boolean).join(", ")}`;
}
