/**
 * Manual-resolution windows for a bot: when the engine hands a spell's effect to its controller (CR 608.2 by
 * hand), the bot carries out the simple effects it can read (draw, destroy/exile/bounce the chosen targets,
 * damage, life gain, +1/+1 counters, land searches, tutors, tokens, counter target spell) as table actions,
 * one per call, and then clicks done. Anything else: done straight away, with a note saying so.
 */
import type { TableAction } from "../../table/types.ts";
import type { Decision, Intent, TargetChoice } from "../types.ts";
import { readCard } from "./knowledge.ts";
import { type BotSight, permanents, player } from "./sight.ts";

type ManualDecision = Extract<Decision, { kind: "manual" }>;

/** One step of a plan, built when it is its turn (the view has changed by then). */
type Step = (s: BotSight) => TableAction;

const NUMBERS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};
const num = (w: string): number => NUMBERS[w] ?? (Number.parseInt(w, 10) || 0);

const NUM = "(a|an|one|two|three|four|five|six|seven|\\d+)";

function cardTargets(d: ManualDecision): number[] {
  return Object.values(d.targets ?? {})
    .flat()
    .filter((t): t is { card: number } => "card" in t)
    .map((t) => t.card);
}

function allTargets(d: ManualDecision): TargetChoice[] {
  return Object.values(d.targets ?? {}).flat();
}

/** Table actions this bot has taken by hand in the window that is open now (read from the public log). */
export function handActionsSoFar(s: BotSight): number {
  let n = 0;
  for (let i = s.view.log.length - 1; i >= 0; i--) {
    const e = s.view.log[i];
    if (!e) break;
    if (e.kind === "manual" && e.seat === s.seat && e.text.includes("(by hand)")) {
      n++;
      continue;
    }
    if (e.kind === "resolve" || e.kind === "manual" || e.kind === "turn" || e.kind === "activate") break;
  }
  return n;
}

function searchSteps(
  s: BotSight,
  filter: RegExp,
  toBattlefield: boolean,
  tapped: boolean,
  count: number,
  restToHand: boolean,
): Step[] {
  const me = s.seat;
  const pick = (v: BotSight): number[] => {
    const seen = player(v, me)?.library.seen ?? [];
    const ok = seen.filter((c) => {
      const data = c.face ? v.card(c.face.oracleId) : null;
      return data !== null && filter.test(data.type);
    });
    if (filter.source !== ".") return ok.slice(0, count).map((c) => c.id);
    // A tutor: the most expensive spell we could cast within two turns, else anything.
    const lands = permanents(v).filter((c) => c.controller === me && readOfCard(v, c)?.land).length;
    const best = [...ok]
      .filter((c) => !readOfCard(v, c)?.land)
      .sort((a, b) => (readOfCard(v, b)?.mv ?? 0) - (readOfCard(v, a)?.mv ?? 0))
      .find((c) => (readOfCard(v, c)?.mv ?? 99) <= lands + 2);
    return best ? [best.id] : ok.slice(0, 1).map((c) => c.id);
  };
  const steps: Step[] = [() => ({ type: "look", player: me, count: "all" })];
  steps.push((v) => {
    const ids = pick(v);
    return ids.length > 0
      ? {
          type: "move",
          cards: ids,
          to: toBattlefield ? { zone: "battlefield", player: me } : { zone: "hand" },
        }
      : { type: "shuffle", player: me };
  });
  if (toBattlefield && tapped)
    steps.push((v) => {
      const newest = permanents(v)
        .filter((c) => c.controller === me && !c.tapped && readOfCard(v, c)?.land)
        .sort((a, b) => b.id - a.id)
        .slice(0, count)
        .map((c) => c.id);
      return newest.length > 0
        ? { type: "tap", cards: newest, tapped: true }
        : { type: "shuffle", player: me };
    });
  if (restToHand)
    steps.push((v) => {
      const more = pick(v).slice(0, 1);
      return more.length > 0
        ? { type: "move", cards: more, to: { zone: "hand" } }
        : { type: "shuffle", player: me };
    });
  steps.push(() => ({ type: "shuffle", player: me }));
  return steps;
}

/** The cards a bot would give up first: lands when it has plenty, else its most expensive spells. */
export function worstInHand(s: BotSight, n: number): number[] {
  const lands = permanents(s).filter((c) => c.controller === s.seat && readOfCard(s, c)?.land).length;
  return (player(s, s.seat)?.hand.cards ?? [])
    .map((c) => {
      const r = readOfCard(s, c);
      return {
        id: c.id,
        score: r?.land ? (lands >= 6 ? -10 : 50) : 20 - (r?.mv ?? 0) * 2 + (r?.removal ? 6 : 0),
      };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, n)
    .map((x) => x.id);
}

function readOfCard(s: BotSight, c: { face: { oracleId: string } | null }) {
  const data = c.face ? s.card(c.face.oracleId) : null;
  return data ? readCard(data) : null;
}

const TYPE_WORD: Readonly<Record<string, RegExp>> = {
  "basic land": /Basic.*Land/,
  land: /Land/,
  creature: /Creature/,
  forest: /Forest/,
  plains: /Plains/,
  island: /Island/,
  swamp: /Swamp/,
  mountain: /Mountain/,
  card: /./,
};

/** The plan for a resolving spell or ability, in text order; empty when the bot can't read the effect. */
export function manualPlan(s: BotSight, d: ManualDecision): Step[] {
  if (d.reason !== "resolve") return [];
  // T-195: a "check whether this triggers" reminder may not have triggered at all (an opponent's Suki on another
  // player's fetch land): the bot can't tell, so it never carries out the card text.
  if (isReminder(d.text)) return [];
  // Reminder text and additional costs (paid when it was cast, CR 601.2f) aren't part of the effect.
  const text = d.text
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/as an additional cost to cast this spell,[^.]*\./g, "");
  const me = s.seat;
  const found: { at: number; steps: Step[] }[] = [];
  const add = (re: RegExp, make: (m: RegExpExecArray) => Step[] | null) => {
    const m = re.exec(text);
    if (!m) return;
    const steps = make(m);
    if (steps && steps.length > 0) found.push({ at: m.index, steps });
  };
  const targets = cardTargets(d);
  const stackTargets = allTargets(d).filter((t): t is { stack: string } => "stack" in t);
  add(/\bcounter target (?:[a-z-]+ )?spell/, () =>
    stackTargets.length
      ? [
          (v) => ({
            type: "move",
            cards: stackTargets
              .map((t) => v.view.stack.find((x) => x.id === t.stack)?.card?.id)
              .filter((x): x is number => x !== undefined),
            to: { zone: "graveyard" },
          }),
        ]
      : null,
  );
  add(/\bdestroy (?:up to one )?target/, () =>
    targets.length ? [() => ({ type: "move", cards: targets, to: { zone: "graveyard" } })] : null,
  );
  add(/\bexile (?:up to one )?target/, () =>
    targets.length ? [() => ({ type: "move", cards: targets, to: { zone: "exile" } })] : null,
  );
  add(/\breturn (?:up to one )?target [^.]*to its owner's hand/, () =>
    targets.length ? [() => ({ type: "move", cards: targets, to: { zone: "hand" } })] : null,
  );
  add(/\bdeals? (\d+) damage to (?:target|any target|up to one target)/, (m) => {
    const n = Number(m[1]);
    return allTargets(d).map(
      (t): Step =>
        "card" in t
          ? () => ({ type: "counter", target: { card: t.card }, kind: "damage", delta: n })
          : "player" in t
            ? () => ({ type: "life", player: t.player, delta: -n })
            : () => ({ type: "shuffle", player: me }),
    );
  });
  add(new RegExp(`(?:^|[.:]\\s*|\\byou )draws? ${NUM} cards?`), (m) => [
    () => ({ type: "draw", player: me, count: num(m[1] ?? "1") }),
  ]);
  add(new RegExp(`(?:^|[.,:]\\s*|\\byou |\\bthen )discards? ${NUM} cards?`), (m) => [
    (v) => ({ type: "move", cards: worstInHand(v, num(m[1] ?? "1")), to: { zone: "graveyard" } }),
  ]);
  add(new RegExp(`\\bput ${NUM} cards? from your hand on top of your library`), (m) => [
    (v) => ({
      type: "move",
      cards: worstInHand(v, num(m[1] ?? "1")),
      to: { zone: "library", player: me, at: 0 },
    }),
  ]);
  add(/\byou gain (\d+) life/, (m) => [() => ({ type: "life", player: me, delta: Number(m[1]) })]);
  add(/\b(?:you|and) lose (\d+) life/, (m) => [() => ({ type: "life", player: me, delta: -Number(m[1]) })]);
  add(new RegExp(`\\bput ${NUM} \\+1/\\+1 counters? on (?:up to one )?target`), (m) =>
    targets.length
      ? targets.map(
          (id): Step =>
            () => ({ type: "counter", target: { card: id }, kind: "+1/+1", delta: num(m[1] ?? "1") }),
        )
      : null,
  );
  add(
    /search your library for (a|an|up to one|up to two|two) (basic land|land|forest|plains|island|swamp|mountain|creature|card)s?\b[^.]*?(onto the battlefield|into your hand)( tapped)?/,
    (m) => {
      const split = /put one onto the battlefield tapped and the other into your hand/.test(text);
      const count = split ? 1 : /two/.test(m[1] ?? "") ? 2 : 1;
      const re = TYPE_WORD[m[2] ?? "card"] ?? /./;
      return searchSteps(s, re, m[3] === "onto the battlefield", m[4] !== undefined || split, count, split);
    },
  );
  add(
    new RegExp(`\\bcreate ${NUM} (tapped )?(\\d+)/(\\d+) ([a-z ]+?) (?:artifact )?creature tokens?`),
    (m) => {
      const name = (m[5] ?? "Token")
        .split(" ")
        .filter((w) => !/^(white|blue|black|red|green|colorless)$/.test(w));
      const label = `${m[3]}/${m[4]} ${name.map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ")}`.trim();
      return [
        () => ({
          type: "token",
          player: me,
          face: { oracleId: `token:${label}`, name: label },
          count: Math.min(10, num(m[1] ?? "1")),
          tapped: m[2] !== undefined,
        }),
      ];
    },
  );
  add(new RegExp(`\\bcreate ${NUM} treasure tokens?`), (m) => [
    () => ({
      type: "token",
      player: me,
      face: { oracleId: "token:Treasure", name: "Treasure" },
      count: num(m[1] ?? "1"),
    }),
  ]);
  return found.sort((a, b) => a.at - b.at).flatMap((f) => f.steps);
}

export interface ManualChoice {
  readonly intents: Intent[];
  readonly note: string;
}

/** A runtime "check whether this triggers" / "check this trigger" reminder, not a trigger known to have triggered. */
export function isReminder(text: string): boolean {
  return (
    /^Check whether this triggers\b/.test(text) ||
    /— check this trigger: /.test(text) ||
    /— this may trigger an additional time; check it: /.test(text)
  );
}

/** The next intent in an open manual window: the next table action of the plan, or done. */
export function manualChoice(s: BotSight, d: ManualDecision): ManualChoice {
  const done = { type: "answerDecision", decision: d.id, answer: { done: true } } as Intent;
  const plan = manualPlan(s, d);
  const k = handActionsSoFar(s);
  const name = d.card?.name ?? "the effect";
  const step = plan[k];
  if (step) {
    const action = step(s);
    return {
      intents: [{ type: "manual", action }, done],
      note: `Resolving ${name} by hand (${k + 1}/${plan.length}).`,
    };
  }
  if (isReminder(d.text))
    return { intents: [done], note: `${name} may not have triggered; the bot can't tell, so it left it.` };
  return {
    intents: [done],
    note:
      plan.length > 0
        ? `Resolved ${name} by hand.`
        : `The bot can't carry out ${name} by hand (${d.reason}); it clicked done and left it.`,
  };
}
