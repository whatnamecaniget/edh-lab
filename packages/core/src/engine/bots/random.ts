/**
 * The 'random' bot: every concrete intent the hints allow, picked uniformly (for fuzzing and as a baseline).
 * Never concedes, never asks for undo.
 */
import type { Rng } from "../../sim/rng.ts";
import type {
  Decision,
  EffectPrompt,
  Intent,
  TargetChoice,
  TargetChoices,
  TargetSpecHint,
} from "../types.ts";
import { type BotSight, hand } from "./sight.ts";

export function pickSome<T>(rng: Rng, items: readonly T[], min: number, max: number): T[] {
  const pool = [...items];
  const hi = Math.max(min, Math.min(max, pool.length));
  const n = Math.min(pool.length, min + rng.int(hi - min + 1));
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(pool.splice(rng.int(pool.length), 1)[0] as T);
  return out;
}

export function randomTargets(rng: Rng, specs: readonly TargetSpecHint[]): TargetChoices | null {
  const out: Record<string, TargetChoice[]> = {};
  for (const s of specs) {
    if (s.candidates.length < s.min) return null;
    const max = s.max ?? s.candidates.length;
    const picks = pickSome(rng, s.candidates, s.min, Math.max(s.min, Math.min(max, s.min + 1)));
    if (picks.length > 0) out[s.id] = picks;
  }
  return out;
}

const answer = (d: Decision, a: Record<string, unknown>): Intent =>
  ({ type: "answerDecision", decision: d.id, answer: a }) as unknown as Intent;

function decisionAnswers(rng: Rng, s: BotSight, d: Decision): Intent[] {
  switch (d.kind) {
    case "manual":
      return [answer(d, { done: true })];
    case "legend":
      return d.options.map((o) => answer(d, { keep: o }));
    case "commanderZone":
      return [answer(d, { move: true }), answer(d, { move: false })];
    case "discard":
      return [answer(d, { cards: pickSome(rng, hand(s), d.count, d.count).map((c) => c.id) })];
    case "orderTriggers": {
      const ids = d.triggers.map((t) => t.id);
      return [answer(d, { order: pickSome(rng, ids, ids.length, ids.length) })];
    }
    case "triggerTargets": {
      const t = randomTargets(rng, d.specs);
      return t ? [answer(d, { targets: t })] : [];
    }
    case "combatDamage":
      return [answer(d, { auto: true })];
    case "effect":
      return effectAnswers(rng, d.prompt).map((effect) => answer(d, { effect }));
  }
}

/** Answers to an effect prompt (T-172) the engine accepts; the first is the fullest choice, the last declines. */
export function effectAnswers(rng: Rng, p: EffectPrompt): Record<string, unknown>[] {
  const cands = p.candidates ?? [];
  switch (p.type) {
    case "scry":
    case "surveil": {
      const cards = p.cards ?? [];
      return [{ top: pickSome(rng, cards, 0, cards.length) }];
    }
    case "search":
    case "dig":
    case "choose": {
      const min = Math.min(p.min ?? 0, cands.length);
      const max = Math.min(p.max ?? cands.length, cands.length);
      return [{ chosen: pickSome(rng, cands, max, max) }, { chosen: pickSome(rng, cands, min, min) }];
    }
    case "mana": {
      const opts = p.options ?? [];
      return [
        {
          mana: Array.from(
            { length: p.count ?? 1 },
            () => opts[rng.int(Math.max(1, opts.length))] ?? "",
          ).join(""),
        },
      ];
    }
    case "modes": {
      const idx = (p.options ?? []).map((_, i) => i);
      return [{ modes: pickSome(rng, idx, p.min ?? 1, p.max ?? 1).sort((a, b) => a - b) }];
    }
    case "unless":
    case "pay":
    case "optional":
      // T-198, CR 118.3: a cost that can't be paid is declined
      return p.payable === false ? [{ yes: false }] : [{ yes: true }, { yes: false }];
    default:
      return [{ yes: true }, { yes: false }];
  }
}

/** A cost the engine pays and checks itself: mana, {T}/{Q}, or loyalty. */
export function chargeable(cost: string, kind: string): boolean {
  return kind === "loyalty" || /\{[^}]+\}/.test(cost);
}

/** Every concrete intent the seat could send now, by the hints. */
export function randomOptions(rng: Rng, s: BotSight): Intent[] {
  const L = s.legal;
  const out: Intent[] = [];
  if (L.setup) {
    if (L.setup.mulligan && rng.int(3) === 0) out.push({ type: "mulligan" });
    if (L.setup.keep)
      out.push({
        type: "keepHand",
        bottom: pickSome(rng, hand(s), L.setup.bottom, L.setup.bottom).map((c) => c.id),
      });
    if (L.setup.pregame.length > 0 || (L.mustAct && !L.setup.keep)) {
      out.push({ type: "pregameAction", play: [] });
      for (const p of L.setup.pregame)
        if (p.exile === 0) out.push({ type: "pregameAction", play: [{ card: p.card }] });
    }
    return out;
  }
  if (L.undo.answer) return [{ type: "answerUndo", accept: rng.int(2) === 0 }];
  const first = L.decisions[0];
  if (first) return decisionAnswers(rng, s, first);
  if (L.pass) out.push({ type: "passPriority" });
  for (const l of L.lands) out.push({ type: "playLand", card: l.card, face: l.face });
  for (const c of L.casts) {
    if (!c.castable) continue;
    const modes = c.modes
      ? pickSome(rng, c.modes.legal, c.modes.min, c.modes.min).sort((a, b) => a - b)
      : undefined;
    const targets = c.modes
      ? randomTargets(
          rng,
          (modes ?? []).flatMap((m) => c.modes?.targets[m] ?? []),
        )
      : randomTargets(rng, c.targets);
    if (targets === null) continue;
    out.push({
      type: "castSpell",
      card: c.card,
      from: c.from,
      face: c.face,
      ...(Object.keys(targets).length ? { targets } : {}),
      ...(modes ? { modes } : {}),
    });
  }
  for (const a of L.abilities) {
    // Costs the engine can't charge (sacrifice, discard: a manual window) would let a random bot loop forever.
    if (!a.activatable || a.kind === "mana" || !chargeable(a.cost, a.kind)) continue;
    const targets = randomTargets(rng, a.targets);
    if (targets === null) continue;
    out.push({
      type: "activateAbility",
      card: a.card,
      ability: a.ability,
      ...(Object.keys(targets).length ? { targets } : {}),
    });
  }
  if (L.attack) {
    const pick = (c: (typeof L.attack.candidates)[number]) => ({
      card: c.card,
      target: c.targets[rng.int(c.targets.length)] ?? { player: 0 },
    });
    out.push({
      type: "declareAttackers",
      attackers: pickSome(rng, L.attack.candidates, 0, L.attack.candidates.length).map(pick),
    });
    out.push({ type: "declareAttackers", attackers: [] });
    out.push({ type: "declareAttackers", attackers: L.attack.candidates.map(pick) });
  }
  if (L.block) {
    out.push({
      type: "declareBlockers",
      blockers: pickSome(rng, L.block.candidates, 0, L.block.candidates.length).map((c) => ({
        card: c.card,
        attackers: [c.attackers[rng.int(c.attackers.length)] ?? 0],
      })),
    });
    out.push({ type: "declareBlockers", blockers: [] });
  }
  return out;
}

/** Uniform among the options; the rest follow as fallbacks in random order. */
export function randomRank(rng: Rng, s: BotSight): Intent[] {
  const opts = randomOptions(rng, s);
  return pickSome(rng, opts, opts.length, opts.length);
}
