/**
 * The deck sweep's ledger (T-196b): every sighting of the games grouped by card, kind and reason and ranked by
 * how often it shows per game: the work list for the automation tasks (fix the top entries, sweep again, watch the
 * numbers fall). Violations are listed with the smallest seed that shows each one.
 */
import type { LedgerKind, SweepGame, TriggerTally, Violation, ViolationKind } from "./sweep.ts";

export interface LedgerEntry {
  readonly card: string;
  readonly kind: LedgerKind;
  readonly reason: string;
  readonly count: number;
  /** Games it showed in, and how often per game over all games. */
  readonly games: number;
  readonly perGame: number;
  /** Windows a bot carried out by hand (it did something), and windows closed with nothing done. */
  readonly byBot: number;
  readonly undone: number;
  readonly example: { readonly key: string; readonly text: string; readonly seat: number };
}

export interface CardEntry {
  readonly card: string;
  readonly count: number;
  readonly perGame: number;
  readonly kinds: Readonly<Partial<Record<LedgerKind, number>>>;
}

export interface MinimalViolation {
  readonly kind: ViolationKind;
  readonly card: string;
  /** The smallest seed that shows it, and the move it shows at. */
  readonly seed: number;
  readonly move: number;
  readonly turn: number;
  readonly step: string;
  readonly detail: string;
  readonly count: number;
}

export interface Ledger {
  readonly games: number;
  readonly moves: number;
  readonly turns: number;
  readonly ends: Readonly<Record<string, number>>;
  readonly totals: Readonly<Record<LedgerKind, number>>;
  /** Windows bots carried out by hand / closed undone. */
  readonly byBot: number;
  readonly undone: number;
  readonly triggers: TriggerTally;
  readonly entries: readonly LedgerEntry[];
  readonly cards: readonly CardEntry[];
  readonly violations: readonly MinimalViolation[];
}

const KINDS: readonly LedgerKind[] = ["manual", "reminder", "refusal", "error"];

/** Groups and ranks the sightings of a set of games. */
export function buildLedger(games: readonly SweepGame[]): Ledger {
  const n = Math.max(1, games.length);
  const groups = new Map<
    string,
    {
      e: Omit<LedgerEntry, "count" | "games" | "perGame" | "byBot" | "undone">;
      count: number;
      seeds: Set<number>;
      byBot: number;
      undone: number;
    }
  >();
  const cards = new Map<string, { count: number; kinds: Partial<Record<LedgerKind, number>> }>();
  const totals: Record<LedgerKind, number> = { manual: 0, reminder: 0, refusal: 0, error: 0 };
  const triggers: TriggerTally = { automatic: 0, reminders: 0, checked: 0, falseReminders: 0 };
  const ends: Record<string, number> = {};
  let byBot = 0;
  let undone = 0;
  for (const g of games) {
    ends[g.end] = (ends[g.end] ?? 0) + 1;
    triggers.automatic += g.triggers.automatic;
    triggers.reminders += g.triggers.reminders;
    triggers.checked += g.triggers.checked;
    triggers.falseReminders += g.triggers.falseReminders;
    for (const s of g.sightings) {
      totals[s.kind]++;
      const k = `${s.card}|${s.kind}|${s.reason}`;
      let grp = groups.get(k);
      if (!grp) {
        grp = {
          e: {
            card: s.card,
            kind: s.kind,
            reason: s.reason,
            example: { key: s.key, text: s.text, seat: s.seat },
          },
          count: 0,
          seeds: new Set(),
          byBot: 0,
          undone: 0,
        };
        groups.set(k, grp);
      }
      grp.count++;
      grp.seeds.add(g.seed);
      if (s.byHand !== undefined && s.kind !== "refusal") {
        if (s.byHand > 0) {
          grp.byBot++;
          byBot++;
        } else {
          grp.undone++;
          undone++;
        }
      }
      const c = cards.get(s.card) ?? { count: 0, kinds: {} };
      c.count++;
      c.kinds[s.kind] = (c.kinds[s.kind] ?? 0) + 1;
      cards.set(s.card, c);
    }
  }
  const entries: LedgerEntry[] = [...groups.values()]
    .map((g) => ({
      ...g.e,
      count: g.count,
      games: g.seeds.size,
      perGame: g.count / n,
      byBot: g.byBot,
      undone: g.undone,
    }))
    .sort(
      (a, b) => b.count - a.count || b.games - a.games || (a.card < b.card ? -1 : a.card > b.card ? 1 : 0),
    );
  const cardList: CardEntry[] = [...cards]
    .map(([card, c]) => ({ card, count: c.count, perGame: c.count / n, kinds: c.kinds }))
    .sort((a, b) => b.count - a.count || (a.card < b.card ? -1 : 1));
  return {
    games: games.length,
    moves: games.reduce((a, g) => a + g.moves, 0),
    turns: games.reduce((a, g) => a + g.turns, 0),
    ends,
    totals,
    byBot,
    undone,
    triggers,
    entries,
    cards: cardList,
    violations: minimalViolations(games.flatMap((g) => g.violations)),
  };
}

/** One line per kind and card: the smallest seed (then the earliest move) that shows it. */
export function minimalViolations(all: readonly Violation[]): MinimalViolation[] {
  const best = new Map<string, MinimalViolation>();
  for (const v of all) {
    const k = `${v.kind}|${v.card ?? ""}`;
    const had = best.get(k);
    const count = (had?.count ?? 0) + 1;
    if (!had || v.seed < had.seed || (v.seed === had.seed && v.move < had.move))
      best.set(k, {
        kind: v.kind,
        card: v.card ?? "",
        seed: v.seed,
        move: v.move,
        turn: v.turn,
        step: v.step,
        detail: v.detail,
        count,
      });
    else best.set(k, { ...had, count });
  }
  return [...best.values()].sort((a, b) => b.count - a.count || a.seed - b.seed);
}

const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\s+/g, " ");
const f2 = (x: number): string => x.toFixed(2);

export interface SummaryInfo {
  readonly title: string;
  readonly date: string;
  readonly decks: readonly string[];
  readonly seeds: string;
  readonly level: string;
  readonly turnCap: number;
  readonly seconds: number;
  /** How to replay one game (the command with --seed and --games 1). */
  readonly replay: string;
}

/** The short markdown summary: totals, violations with their seeds, top 50 by card and reason, top 50 cards. */
export function renderLedger(l: Ledger, info: SummaryInfo, top = 50): string {
  const per = (x: number): string => f2(x / Math.max(1, l.games));
  const out: string[] = [
    `${info.title}`,
    "",
    `${info.date}: ${l.games} games (seeds ${info.seeds}), bots "${info.level}" in every seat, turn cap ${info.turnCap}, ${Math.round(info.seconds)} s.`,
    `Decks: ${info.decks.join(", ")}.`,
    "",
    "| Per game | Count |",
    "| --- | ---: |",
    `| moves | ${per(l.moves)} |`,
    `| turns | ${per(l.turns)} |`,
    `| manual windows | ${per(l.totals.manual)} |`,
    `| reminder windows ("check whether this triggers") | ${per(l.totals.reminder)} |`,
    `| windows a bot carried out by hand / closed with nothing done | ${per(l.byBot)} / ${per(l.undone)} |`,
    `| refusals of a bot's intent | ${per(l.totals.refusal)} |`,
    `| runtime errors | ${per(l.totals.error)} |`,
    `| triggers: automatic / reminders | ${per(l.triggers.automatic)} / ${per(l.triggers.reminders)} |`,
    `| triggers with a firm oracle verdict | ${per(l.triggers.checked)} |`,
    `| reminders for a trigger whose condition is false | ${per(l.triggers.falseReminders)} |`,
    "",
    `Ends: ${Object.entries(l.ends)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")}.`,
    "",
    "## Invariant violations",
    "",
  ];
  if (l.violations.length === 0) out.push("None.", "");
  else {
    out.push(
      "| Kind | Card | Times | Smallest seed | Move | Turn, step | Detail |",
      "| --- | --- | ---: | ---: | ---: | --- | --- |",
    );
    for (const v of l.violations)
      out.push(
        `| ${v.kind} | ${cell(v.card)} | ${v.count} | ${v.seed} | ${v.move} | ${v.turn}, ${v.step} | ${cell(v.detail)} |`,
      );
    out.push("", `Replay one: ${info.replay}`, "");
  }
  out.push(
    `## Top ${top} by card and reason (per game)`,
    "",
    "| # | Card | Kind | Reason | Per game | Games | Bot did it / undone | Example |",
    "| ---: | --- | --- | --- | ---: | ---: | --- | --- |",
  );
  l.entries.slice(0, top).forEach((e, i) => {
    out.push(
      `| ${i + 1} | ${cell(e.card)} | ${e.kind} | ${cell(e.reason)} | ${f2(e.perGame)} | ${e.games} | ${e.byBot} / ${e.undone} | ${cell(e.example.key)}: ${cell(e.example.text.slice(0, 90))} |`,
    );
  });
  out.push(
    "",
    `## Top ${top} cards (all kinds, per game)`,
    "",
    "| # | Card | Per game | Manual | Reminder | Refusal |",
    "| ---: | --- | ---: | ---: | ---: | ---: |",
  );
  l.cards.slice(0, top).forEach((c, i) => {
    out.push(
      `| ${i + 1} | ${cell(c.card)} | ${f2(c.perGame)} | ${c.kinds.manual ?? 0} | ${c.kinds.reminder ?? 0} | ${c.kinds.refusal ?? 0} |`,
    );
  });
  out.push("");
  return out.join("\n");
}

export { KINDS };
