/**
 * The 'basic' bot (and 'threat-aware', its political variant): plain Commander heuristics over the seat's own
 * view. It ranks the intents it would send, best first; the runner sends the next one if the engine refuses.
 */

import { createRng } from "../../sim/rng.ts";
import { entersTapped } from "../cards.ts";
import type {
  AttackTargetChoice,
  CastHint,
  Decision,
  Intent,
  StackItemView,
  TargetChoice,
  TargetChoices,
  TargetSpecHint,
} from "../types.ts";
import { type Body, bodyOf, faceColours, isHarmfulText, readCard, threatOf } from "./knowledge.ts";
import { manualChoice, worstInHand } from "./manual.ts";
import { effectAnswers } from "./random.ts";
import { type BotSight, bodies, findCard, hand, opponents, permanents, player, readOf } from "./sight.ts";

export interface Ranked {
  /** Best first; the last one is always a safe default (pass, done, no attack). */
  readonly intents: Intent[];
  /** Plain-English reason for the first one (for the log or a tooltip). */
  readonly note: string;
}

export interface PolicyOptions {
  /** threat-aware: attack and target the archenemy, spare the player who is weakest to the table. */
  readonly political: boolean;
}

const answer = (d: Decision, a: Record<string, unknown>): Intent =>
  ({ type: "answerDecision", decision: d.id, answer: a }) as unknown as Intent;

// ------------------------------------------------------------------------------------------- the table

function life(s: BotSight, seat: number): number {
  return player(s, seat)?.life ?? 0;
}

/** How dangerous a player looks from here: their board, plus a little for being healthy. */
export function playerThreat(s: BotSight, seat: number): number {
  const board = bodies(s, seat).reduce((t, b) => t + threatOf(b), 0);
  return board + life(s, seat) / 10;
}

/** The opponent the bot most wants to slow down. */
export function archenemy(s: BotSight): number | null {
  let best: number | null = null;
  let score = Number.NEGATIVE_INFINITY;
  for (const o of opponents(s)) {
    const t = playerThreat(s, o);
    if (t > score) {
      score = t;
      best = o;
    }
  }
  return best;
}

function myLands(s: BotSight): number {
  return bodies(s, s.seat).filter((b) => b.land).length;
}

/** Untapped permanents of ours that make mana (a cheap stand-in for "mana available"). */
function manaAvailable(s: BotSight): number {
  return permanents(s).filter(
    (c) => c.controller === s.seat && !c.tapped && (readOf(s, c)?.produces.length ?? 0) > 0,
  ).length;
}

// ---------------------------------------------------------------------------------------------- targets

function scoreTarget(s: BotSight, c: TargetChoice, harm: boolean, damage: number | null): number {
  if ("player" in c) {
    if (harm) return c.player === s.seat ? 0 : 3 + playerThreat(s, c.player) / 4;
    return c.player === s.seat ? 10 : 0;
  }
  if ("stack" in c) {
    const item = s.view.stack.find((x) => x.id === c.stack);
    return harm && item && item.controller !== s.seat ? 10 : 0;
  }
  const cv = findCard(s, c.card);
  if (!cv) return 0;
  const b = bodyOf(cv, s.card);
  const mine = cv.controller === s.seat;
  if (!harm) return mine ? 1 + threatOf(b) : 0;
  if (mine) return 0;
  if (damage !== null && b.creature && b.toughness > damage) return 0.5;
  return 1 + threatOf(b);
}

/**
 * Targets for each spec: harmful effects at the biggest opposing threat, helpful ones at our best permanent
 * (or ourselves). Null when a required target would have to be one of ours for a harmful effect.
 */
export function chooseTargets(
  s: BotSight,
  specs: readonly TargetSpecHint[],
  harmful: boolean,
  damage: number | null = null,
): { targets: TargetChoices; best: number } | null {
  const out: Record<string, TargetChoice[]> = {};
  let best = 0;
  for (const spec of specs) {
    const t = spec.text.toLowerCase();
    const harm = harmful && !/\byou control\b/.test(t);
    const scored = spec.candidates
      .map((c) => ({ c, score: scoreTarget(s, c, harm, damage) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    const max = spec.max ?? spec.candidates.length;
    const take = scored.slice(0, Math.max(0, Math.min(max, scored.length)));
    if (take.length < spec.min) {
      if (harm) return null;
      for (const c of spec.candidates) {
        if (take.length >= spec.min) break;
        if (!take.some((x) => x.c === c)) take.push({ c, score: 0 });
      }
      if (take.length < spec.min) return null;
    }
    for (const x of take) best = Math.max(best, x.score);
    if (take.length > 0) out[spec.id] = take.map((x) => x.c);
  }
  return { targets: out, best };
}

/** Target score a removal spell needs before the bot spends it. */
const REMOVAL_BAR = 7;

const damageOf = (text: string): number | null => {
  const m = /deals? (\d+) damage/i.exec(text);
  return m ? Number(m[1]) : null;
};

// ------------------------------------------------------------------------------------------------ setup

function bottomCards(s: BotSight, n: number): number[] {
  const pool = hand(s).map((c) => ({ id: c.id, r: readOf(s, c) }));
  const out: number[] = [];
  for (let i = 0; i < n && pool.length > 0; i++) {
    const lands = pool.filter((x) => x.r?.land).length;
    const keepLands = Math.round((pool.length - 1) * 0.42);
    let at = -1;
    if (lands > keepLands) at = pool.findLastIndex((x) => x.r?.land);
    else
      pool.forEach((x, j) => {
        const best = pool[at];
        if (!x.r?.land && (at < 0 || (x.r?.mv ?? 0) >= (best?.r?.mv ?? 0))) at = j;
      });
    const [x] = pool.splice(Math.max(0, at), 1);
    if (x) out.push(x.id);
  }
  return out;
}

function setupChoice(s: BotSight): Ranked {
  const L = s.legal.setup;
  if (!L) return { intents: [], note: "" };
  if (L.keep) {
    const lands = hand(s).filter((c) => readOf(s, c)?.land).length;
    const mulligans = s.view.setup?.mulligans[s.seat] ?? 0;
    const keep: Intent = { type: "keepHand", bottom: bottomCards(s, L.bottom) };
    // CR 103.5: a hand with too few or too many lands goes back (two to five lands keeps; after two mulligans, keep).
    if (L.mulligan && mulligans < 2 && (lands < 2 || lands > 5))
      return { intents: [{ type: "mulligan" }, keep], note: `Mulligan: ${lands} lands in seven.` };
    return { intents: [keep], note: `Keeps ${lands} lands.` };
  }
  const free = L.pregame.filter((p) => p.exile === 0).map((p) => ({ card: p.card }));
  return {
    intents: [
      { type: "pregameAction", play: free },
      { type: "pregameAction", play: [] },
    ],
    note: free.length ? "Uses opening-hand actions." : "No opening-hand action.",
  };
}

// -------------------------------------------------------------------------------------------- decisions

function decisionChoice(s: BotSight, d: Decision): Ranked {
  switch (d.kind) {
    case "manual":
      return manualChoice(s, d);
    case "legend": {
      // CR 704.5j: keep the better one (counters, untapped).
      const score = (id: number) => {
        const cv = findCard(s, id);
        if (!cv) return -1;
        const counters = Object.values(cv.counters).reduce((t, n) => t + n, 0);
        return threatOf(bodyOf(cv, s.card)) + counters + (cv.tapped ? 0 : 0.5);
      };
      const ranked = [...d.options].sort((a, b) => score(b) - score(a));
      return { intents: ranked.map((k) => answer(d, { keep: k })), note: "Keeps the better legend." };
    }
    case "commanderZone":
      return { intents: [answer(d, { move: true })], note: "Commander back to the command zone." };
    case "discard":
      return { intents: [answer(d, { cards: worstInHand(s, d.count) })], note: `Discards ${d.count}.` };
    case "orderTriggers":
      return {
        intents: [answer(d, { order: d.triggers.map((t) => t.id) })],
        note: "Keeps the trigger order.",
      };
    case "triggerTargets": {
      const item = s.view.stack.find((x) => x.id === d.stack);
      const harmful = isHarmfulText(item?.text ?? "");
      const pick =
        chooseTargets(s, d.specs, harmful, damageOf(item?.text ?? "")) ?? chooseTargets(s, d.specs, false);
      const fallback: Record<string, TargetChoice[]> = {};
      for (const sp of d.specs) if (sp.min > 0) fallback[sp.id] = sp.candidates.slice(0, sp.min);
      return {
        intents: [answer(d, { targets: pick?.targets ?? fallback }), answer(d, { targets: fallback })],
        note: "Chooses trigger targets.",
      };
    }
    case "combatDamage":
      return { intents: [answer(d, { auto: true })], note: "Assigns combat damage in order." };
    case "effect": {
      // T-172: take the fullest choice (search for the most, keep the scry, accept "may" and payable costs).
      const options = effectAnswers(createRng(d.id.length + Number(d.id.slice(1) || 0)), d.prompt);
      return { intents: options.map((effect) => answer(d, { effect })), note: "Answers the effect." };
    }
  }
}

// ------------------------------------------------------------------------------------------ main phase

function neededColours(s: BotSight): Set<string> {
  const have = new Set(
    permanents(s)
      .filter((c) => c.controller === s.seat)
      .flatMap((c) => [...(readOf(s, c)?.produces ?? "")]),
  );
  const want = new Set<string>();
  const cards = [...hand(s), ...(player(s, s.seat)?.command ?? [])];
  for (const c of cards) for (const p of readOf(s, c)?.pips ?? "") if (!have.has(p)) want.add(p);
  return want;
}

function landChoice(s: BotSight): Intent[] {
  const need = neededColours(s);
  const scored = s.legal.lands.map((l) => {
    const cv = findCard(s, l.card);
    const data = cv?.face ? s.card(cv.face.oracleId) : null;
    if (!data) return { l, score: 0 };
    const colours = faceColours(data, l.face);
    let score = colours.length;
    for (const c of colours) if (need.has(c)) score += 3;
    if (entersTapped(data, l.face) === "always") score -= 2;
    // A modal double-faced card is worth more as its spell: play it as a land only if nothing else.
    if (l.face > 0 || !readCard(data).land) score -= 6;
    return { l, score };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .map(({ l }) => ({ type: "playLand", card: l.card, face: l.face }) as Intent);
}

interface Scored {
  readonly intent: Intent;
  readonly score: number;
  readonly why: string;
}

function castChoice(s: BotSight, h: CastHint, early: boolean): Scored | null {
  if (!h.castable) return null;
  const cv = findCard(s, h.card);
  const r = readOf(s, cv);
  if (!r || r.land) return null;
  const data = cv?.face ? s.card(cv.face.oracleId) : null;
  const text = data?.text ?? "";
  if (r.counterspell && !r.removal) return null;
  const harmful = r.harmful || r.removal;
  let x: number | undefined;
  if (h.hasX) {
    // CR 107.3: each {X} in the cost is paid X times (Hangarback Walker's {X}{X})
    const mc = (data as { mc?: string } | null)?.mc ?? h.cost;
    const xs = Math.max(1, (mc.split(" // ")[h.face]?.match(/\{X\}/g) ?? mc.match(/\{X\}/g) ?? []).length);
    x = Math.floor((manaAvailable(s) - r.mv) / xs);
    if (x < 1) return null;
  }
  let targets: TargetChoices = {};
  let modes: number[] | undefined;
  let best = 0;
  if (h.modes) {
    const options = h.modes.legal
      .map((m) => {
        const t = chooseTargets(s, h.modes?.targets[m] ?? [], isHarmfulText(h.modes?.texts[m] ?? ""));
        return t ? { m, t } : null;
      })
      .filter((o): o is NonNullable<typeof o> => o !== null)
      .sort((a, b) => b.t.best - a.t.best)
      .slice(0, Math.max(1, h.modes.min));
    if (options.length < h.modes.min || options.length === 0) return null;
    modes = options.map((o) => o.m).sort((a, b) => a - b);
    for (const o of options) {
      targets = { ...targets, ...o.t.targets };
      best = Math.max(best, o.t.best);
    }
  } else if (x !== undefined && h.targets.some((t) => t.variable !== undefined)) {
    // T-183b, CR 601.2c: "X target creatures" needs exactly X targets: X is at most the targets it can choose
    let found: { targets: TargetChoices; best: number } | null = null;
    for (let n = Math.min(x, ...h.targets.map((t) => t.candidates.length)); n >= 1 && !found; n--) {
      const specs = h.targets.map((t) =>
        t.variable === "X" ? { ...t, min: n, max: n } : t.variable === "upToX" ? { ...t, max: n } : t,
      );
      found = chooseTargets(s, specs, harmful, damageOf(text));
      if (found) x = n;
    }
    if (!found) return null;
    targets = found.targets;
    best = found.best;
  } else {
    const t = chooseTargets(s, h.targets, harmful, damageOf(text));
    if (!t) return null;
    targets = t.targets;
    best = t.best;
  }
  const hitsCard = Object.values(targets)
    .flat()
    .some((t) => "card" in t);
  // Removal waits for a real threat (a 3-power creature, a commander, a planeswalker), not a 2/2.
  if (harmful && hitsCard && best < REMOVAL_BAR) return null;
  if (r.sweeper) {
    const creatureThreat = (seat: number) =>
      bodies(s, seat)
        .filter((b) => b.creature)
        .reduce((u, b) => u + threatOf(b), 0);
    const theirs = opponents(s).reduce((t, o) => t + creatureThreat(o), 0);
    if (theirs < creatureThreat(s.seat) * 1.5 + 8) return null;
  }
  let score = r.mv * 10 + (r.creature ? 2 : 0);
  let why = `casts the biggest spell it can (mana value ${r.mv})`;
  if (r.ramp && early) {
    score += 30;
    why = "ramps early";
  }
  if (h.from === "command") {
    score += 15;
    why = "casts its commander";
  }
  if (harmful && best >= REMOVAL_BAR) {
    score += best * 2;
    why = "removes the biggest threat";
  }
  const intent: Intent = {
    type: "castSpell",
    card: h.card,
    from: h.from,
    face: h.face,
    ...(Object.keys(targets).length ? { targets } : {}),
    ...(modes ? { modes } : {}),
    ...(x !== undefined ? { x } : {}),
  };
  return { intent, score, why };
}

function abilityChoices(s: BotSight): Scored[] {
  const out: Scored[] = [];
  for (const a of s.legal.abilities) {
    if (!a.activatable || a.hasX) continue;
    const cv = findCard(s, a.card);
    if (a.kind === "loyalty") {
      const n = Number.parseInt(
        a.cost.replace(/[^0-9+-]/g, (ch) => (ch === "\u{2212}" ? "-" : "")),
        10,
      );
      if (!Number.isFinite(n)) continue;
      const loyalty = cv?.counters.loyalty ?? 0;
      if (n < 0 && loyalty + n < 1) continue;
      const harm = isHarmfulText(a.text);
      const t = chooseTargets(s, a.targets, harm, damageOf(a.text));
      if (!t) continue;
      const score = n > 0 ? 20 + n : n === 0 ? 10 : harm && t.best >= 4 ? 15 : 0;
      if (score <= 0) continue;
      const targets = Object.keys(t.targets).length ? { targets: t.targets } : {};
      out.push({
        intent: { type: "activateAbility", card: a.card, ability: a.ability, ...targets },
        score,
        why: "uses its planeswalker",
      });
    } else if (a.kind === "activated" && /^equip\b/i.test(a.text) && cv?.attachedTo === null) {
      const t = chooseTargets(s, a.targets, false);
      if (!t || Object.keys(t.targets).length === 0) continue;
      out.push({
        intent: { type: "activateAbility", card: a.card, ability: a.ability, targets: t.targets },
        score: 5,
        why: "equips its best creature",
      });
    }
  }
  return out;
}

function mainPhase(s: BotSight): Ranked {
  const early = myLands(s) < 6;
  const lands = landChoice(s);
  const casts = s.legal.casts
    .map((h) => castChoice(s, h, early))
    .filter((x): x is Scored => x !== null)
    .concat(abilityChoices(s))
    .sort((a, b) => b.score - a.score);
  const pass: Intent = { type: "passPriority" };
  const first = casts[0];
  if (lands.length > 0)
    return { intents: [...lands, ...casts.map((c) => c.intent), pass], note: "Plays a land." };
  if (first) return { intents: [...casts.map((c) => c.intent), pass], note: `It ${first.why}.` };
  return { intents: [pass], note: "Nothing worth doing: passes." };
}

// ------------------------------------------------------------------------------------- instant speed

function topOfStack(s: BotSight): StackItemView | undefined {
  return s.view.stack.filter((x) => !x.resolving).at(-1);
}

function threatening(s: BotSight, item: StackItemView): boolean {
  if (item.controller === s.seat) return false;
  const r = readOf(s, item.card ?? undefined);
  const hitsMe = Object.values(item.targets)
    .flat()
    .some((t) =>
      "player" in t ? t.player === s.seat : "card" in t ? findCard(s, t.card)?.controller === s.seat : false,
    );
  return (
    (r?.sweeper ?? false) ||
    (item.kind === "spell" && (r?.mv ?? 0) >= 4) ||
    (hitsMe && isHarmfulText(item.text))
  );
}

function instantSpeed(s: BotSight): Ranked {
  const pass: Intent = { type: "passPriority" };
  const top = topOfStack(s);
  if (top && threatening(s, top)) {
    for (const h of s.legal.casts) {
      if (!h.castable) continue;
      const r = readOf(s, findCard(s, h.card));
      if (!r?.counterspell) continue;
      const spec = h.targets.find((sp) => sp.candidates.some((c) => "stack" in c && c.stack === top.id));
      if (!spec) continue;
      const counter: Intent = {
        type: "castSpell",
        card: h.card,
        from: h.from,
        face: h.face,
        targets: { [spec.id]: [{ stack: top.id }] },
      };
      return { intents: [counter, pass], note: `Counters ${top.name}.` };
    }
  }
  const t = s.view.turn;
  if (!top && t && t.active !== s.seat && t.step === "end") {
    const picks = s.legal.casts
      .map((h) => {
        const r = readOf(s, findCard(s, h.card));
        if (!r || !h.castable || r.land || r.counterspell) return null;
        if (r.removal && !r.sweeper) return castChoice(s, h, false);
        return r.creature ? castChoice(s, h, false) : null;
      })
      .filter((x): x is Scored => x !== null)
      .sort((a, b) => b.score - a.score);
    const first = picks[0];
    if (first)
      return { intents: [...picks.map((p) => p.intent), pass], note: `At end of turn it ${first.why}.` };
  }
  return { intents: [pass], note: "Passes." };
}

// --------------------------------------------------------------------------------------------- combat

const canBlock = (blocker: Body, attacker: Body): boolean =>
  !(attacker.keywords.has("flying") && !blocker.keywords.has("flying") && !blocker.keywords.has("reach"));

const kills = (a: Body, b: Body): boolean =>
  a.power > 0 && (a.power >= b.toughness || a.keywords.has("deathtouch"));

const strikes = (a: Body): number => (a.keywords.has("double strike") ? 2 : 1) * Math.max(0, a.power);

interface AttackOption {
  readonly seat: number;
  readonly attackers: number[];
  readonly score: number;
  readonly why: string;
}

function attackOn(
  s: BotSight,
  o: number,
  ours: Body[],
  opts: PolicyOptions,
  enemy: number | null,
  weakest: number | undefined,
  foes: number,
): AttackOption | null {
  const blockers = bodies(s, o).filter((b) => b.creature && !b.tapped);
  // Lethal: even if each blocker stops our biggest attacker, the rest is enough (CR 704.5a).
  const sorted = [...ours].sort((a, b) => strikes(b) - strikes(a));
  const through = sorted.slice(blockers.length).reduce((t, b) => t + strikes(b), 0);
  const lethal = through >= life(s, o) && ours.length > 0;
  const low = life(s, o) <= 10;
  const chosen = ours.filter((a) => {
    const able = blockers.filter((b) => canBlock(b, a) && !(a.keywords.has("menace") && blockers.length < 2));
    if (able.length === 0) return true;
    const killers = able.filter((b) => kills(b, a));
    if (a.commander) return killers.length === 0 || lethal; // never suicide the commander
    if (lethal || killers.length === 0) return true;
    // A trade at worst: every blocker that kills it dies too, and none is worth less.
    const trade = killers.every((b) => kills(a, b) && threatOf(b) >= threatOf(a) - 1);
    return trade || (low && killers.length < ours.length);
  });
  if (chosen.length === 0) return null;
  const dmg = chosen.reduce((t, b) => t + strikes(b), 0);
  let score = dmg + (lethal ? 1000 : 0) + (blockers.length === 0 ? 3 : 0) + (low ? (11 - life(s, o)) / 2 : 0);
  let why = lethal ? "goes for the kill" : low ? "presses a player who is low" : "attacks where it is safe";
  if (opts.political) {
    if (o === enemy) {
      score += 5;
      if (!lethal) why = "attacks the archenemy";
    }
    if (o === weakest && foes > 1 && !lethal) score -= 8;
  }
  return { seat: o, attackers: chosen.map((b) => b.id), score, why };
}

function attackPlan(s: BotSight, opts: PolicyOptions): Ranked {
  const cands = s.legal.attack?.candidates ?? [];
  const none: Intent = { type: "declareAttackers", attackers: [] };
  if (cands.length === 0) return { intents: [none], note: "No attackers." };
  const mine = new Map(bodies(s, s.seat).map((b) => [b.id, b]));
  const foes = opponents(s);
  const enemy = archenemy(s);
  const weakest = [...foes].sort((a, b) => playerThreat(s, a) - playerThreat(s, b))[0];
  let best: AttackOption | null = null;
  for (const o of foes) {
    const ours = cands
      .filter((c) => c.targets.some((t) => "player" in t && t.player === o))
      .map((c) => mine.get(c.card))
      .filter((b): b is Body => b !== undefined && b.power > 0);
    const option = attackOn(s, o, ours, opts, enemy, weakest, foes.length);
    if (option && (!best || option.score > best.score)) best = option;
  }
  if (!best) return { intents: [none], note: "No profitable attack." };
  // Keep a blocker home when someone could swing back for lethal.
  let attackers = best.attackers;
  const myLife = life(s, s.seat);
  const swing = (o: number) =>
    bodies(s, o)
      .filter((b) => b.creature)
      .reduce((t, b) => t + strikes(b), 0);
  const danger = Math.max(0, ...foes.map(swing));
  if (best.score < 1000 && danger >= myLife && attackers.length > 1) {
    const guard = attackers
      .map((id) => mine.get(id))
      .filter((b): b is Body => b !== undefined && !b.keywords.has("vigilance"))
      .sort((a, b) => b.toughness - a.toughness)[0];
    if (guard) attackers = attackers.filter((id) => id !== guard.id);
  }
  const target: AttackTargetChoice = { player: best.seat };
  return {
    intents: [{ type: "declareAttackers", attackers: attackers.map((card) => ({ card, target })) }, none],
    note: `It ${best.why}.`,
  };
}

function blockPlan(s: BotSight): Ranked {
  const none: Intent = { type: "declareBlockers", blockers: [] };
  const cands = s.legal.block?.candidates ?? [];
  if (cands.length === 0) return { intents: [none], note: "No blockers." };
  const attacks = (s.view.combat?.attacks ?? []).filter(
    (a) => "player" in a.target && a.target.player === s.seat,
  );
  const attackers = attacks
    .map((a) => findCard(s, a.card))
    .filter((c) => c !== undefined)
    .map((c) => bodyOf(c, s.card))
    .sort((a, b) => strikes(b) - strikes(a));
  const myBodies = new Map(bodies(s, s.seat).map((b) => [b.id, b]));
  const used = new Set<number>();
  const blocks = new Map<number, number>();
  const options = (attacker: number) =>
    cands
      .filter((c) => c.attackers.includes(attacker) && !used.has(c.card))
      .map((c) => myBodies.get(c.card))
      .filter((b): b is Body => b !== undefined);
  const block = (b: Body, a: Body) => {
    used.add(b.id);
    blocks.set(b.id, a.id);
  };
  const open = (a: Body) => ![...blocks.values()].includes(a.id) && !a.keywords.has("menace");
  // 1. Blocks we survive (best: we also kill it); 2. even-or-better trades (CR 509.1, 510.2).
  for (const a of attackers) {
    if (!open(a)) continue;
    const safe = options(a.id).filter((b) => !kills(a, b) && !b.commander);
    const pick = safe.find((b) => kills(b, a)) ?? safe.sort((x, y) => threatOf(x) - threatOf(y))[0];
    if (pick) block(pick, a);
  }
  for (const a of attackers) {
    if (!open(a)) continue;
    const trade = options(a.id)
      .filter((b) => kills(b, a) && !b.commander && threatOf(b) <= threatOf(a))
      .sort((x, y) => threatOf(x) - threatOf(y))[0];
    if (trade) block(trade, a);
  }
  // 3. Chump only to stay alive (life, or 21 commander damage: CR 704.5a, 704.6c).
  const incoming = () => attackers.filter((a) => open(a)).reduce((t, a) => t + strikes(a), 0);
  const cmdrLethal = (a: Body) => {
    if (!a.commander) return false;
    const cv = findCard(s, a.id);
    const already = cv ? (player(s, s.seat)?.commanderDamage[cv.owner]?.[cv.commander ?? 0] ?? 0) : 0;
    return already + strikes(a) >= 21;
  };
  for (const a of attackers) {
    if (!open(a)) continue;
    if (incoming() < life(s, s.seat) && !cmdrLethal(a)) continue;
    const chump = options(a.id).sort(
      (x, y) => Number(x.commander) - Number(y.commander) || threatOf(x) - threatOf(y),
    )[0];
    if (chump) block(chump, a);
  }
  const blockers = [...blocks].map(([card, a]) => ({ card, attackers: [a] }));
  return {
    intents: blockers.length > 0 ? [{ type: "declareBlockers", blockers }, none] : [none],
    note: blockers.length > 0 ? `Blocks with ${blockers.length}.` : "No good blocks.",
  };
}

// ---------------------------------------------------------------------------------------------- entry

/** The ranked intents of the basic policy for the seat's current situation. */
export function basicRank(s: BotSight, opts: PolicyOptions): Ranked {
  const L = s.legal;
  if (L.setup) return setupChoice(s);
  if (L.undo.answer) return { intents: [{ type: "answerUndo", accept: true }], note: "Agrees to undo." };
  const d = L.decisions[0];
  if (d) return decisionChoice(s, d);
  if (L.attack) return attackPlan(s, opts);
  if (L.block) return blockPlan(s);
  if (!L.pass) return { intents: [], note: "Nothing to do." };
  const t = s.view.turn;
  const mySorcerySpeed = t?.active === s.seat && t.step === "main" && s.view.stack.length === 0;
  return mySorcerySpeed ? mainPhase(s) : instantSpeed(s);
}
