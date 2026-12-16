/**
 * A random bot for the engine fuzz harness: turns the legal-intent hints of a seat into concrete intents and
 * picks one uniformly (concede and undo requests are rare, so games get played out).
 */

import type {
  Decision,
  EffectPrompt,
  GameState,
  Intent,
  TargetChoice,
  TargetChoices,
  TargetSpecHint,
} from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { createRng, type Rng } from "../../src/sim/rng.ts";

export { createRng, type Rng };

function pickSome<T>(rng: Rng, items: readonly T[], min: number, max: number): T[] {
  const pool = [...items];
  const n = Math.min(pool.length, min + rng.int(Math.max(1, Math.min(max, pool.length) - min + 1)));
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(pool.splice(rng.int(pool.length), 1)[0] as T);
  return out;
}

function chooseTargets(rng: Rng, specs: readonly TargetSpecHint[]): TargetChoices | null {
  const out: Record<string, TargetChoice[]> = {};
  for (const s of specs) {
    const max = s.max ?? s.candidates.length;
    if (s.candidates.length < s.min) return null;
    const picks = pickSome(rng, s.candidates, s.min, Math.max(s.min, Math.min(max, s.min + 1)));
    if (picks.length > 0) out[s.id] = picks;
  }
  return out;
}

/** Random answers to an effect prompt (T-172); a "no" or an empty choice is always among them when allowed. */
function effectAnswers(rng: Rng, p: EffectPrompt): Record<string, unknown>[] {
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
      return [
        { chosen: pickSome(rng, cands, min, Math.max(min, max)) },
        { chosen: pickSome(rng, cands, min, min) },
      ];
    }
    case "mana": {
      const opts = p.options ?? [];
      const n = p.count ?? 1;
      return [
        { mana: Array.from({ length: n }, () => opts[rng.int(Math.max(1, opts.length))] ?? "").join("") },
      ];
    }
    case "modes": {
      const idx = (p.options ?? []).map((_, i) => i);
      return [{ modes: pickSome(rng, idx, p.min ?? 1, p.max ?? 1).sort((a, b) => a - b) }];
    }
    case "unless":
    case "pay":
    case "optional":
      return p.payable === false ? [{ yes: false }] : [{ yes: false }, { yes: true }];
    default:
      return [{ yes: false }, { yes: true }];
  }
}

function answers(rng: Rng, state: GameState, seat: number, d: Decision): Intent[] {
  const ans = (answer: Record<string, unknown>) =>
    ({ type: "answerDecision", decision: d.id, answer }) as unknown as Intent;
  switch (d.kind) {
    case "manual": {
      const out: Intent[] = [ans({ done: true })];
      // Now and then do something by hand first, like a player resolving a card.
      const p = state.table.players[seat];
      const own = p?.zones.battlefield.filter((c) => c.controller === seat) ?? [];
      if (own.length > 0 && rng.int(4) === 0)
        out.push({
          type: "manual",
          action: { type: "tap", cards: [own[rng.int(own.length)]?.id ?? 0], tapped: rng.int(2) === 0 },
        } as Intent);
      if ((p?.zones.hand.length ?? 0) > 0 && rng.int(6) === 0)
        out.push({ type: "manual", action: { type: "draw", player: seat, count: 1 } } as Intent);
      if (rng.int(8) === 0)
        out.push({
          type: "manual",
          action: { type: "life", player: seat, delta: -(1 + rng.int(3)) },
        } as Intent);
      const others = state.table.players
        .flatMap((q) => q.zones.battlefield)
        .filter((c) => !c.token && c.controller !== seat);
      if (others.length > 0 && d.reason !== "request" && rng.int(10) === 0)
        out.push({
          type: "manual",
          action: {
            type: "move",
            cards: [others[rng.int(others.length)]?.id ?? 0],
            to: { zone: "graveyard" },
          },
        } as Intent);
      return out;
    }
    case "legend":
      return d.options.map((o) => ans({ keep: o }));
    case "commanderZone":
      return [ans({ move: true }), ans({ move: false })];
    case "discard": {
      const hand = state.table.players[seat]?.zones.hand ?? [];
      return [ans({ cards: pickSome(rng, hand, d.count, d.count).map((c) => c.id) })];
    }
    case "orderTriggers": {
      const ids = d.triggers.map((t) => t.id);
      return [ans({ order: pickSome(rng, ids, ids.length, ids.length) })];
    }
    case "triggerTargets": {
      const t = chooseTargets(rng, d.specs);
      return t ? [ans({ targets: t })] : [];
    }
    case "effect":
      return effectAnswers(rng, d.prompt).map((effect) => ans({ effect }));
    case "combatDamage":
      return [
        ans({ auto: true }),
        {
          type: "assignCombatDamage",
          assignments: Object.fromEntries(d.attackers.map((a) => [String(a.card), a.suggested])),
        } as Intent,
      ];
  }
}

/** Concrete intents a seat could send now (each a legal one according to the hints). */
export function concreteIntents(
  rng: Rng,
  state: GameState,
  seat: number,
  runtime?: engine.AbilityRuntime,
): Intent[] {
  const L = engine.legalIntents(state, seat, runtime);
  const out: Intent[] = [];
  if (L.setup) {
    if (L.setup.mulligan && rng.int(3) === 0) out.push({ type: "mulligan" });
    if (L.setup.keep) {
      const hand = state.table.players[seat]?.zones.hand ?? [];
      out.push({
        type: "keepHand",
        bottom: pickSome(rng, hand, L.setup.bottom, L.setup.bottom).map((c) => c.id),
      });
    }
    if (L.setup.pregame.length > 0 || (L.mustAct && !L.setup.keep)) {
      out.push({ type: "pregameAction", play: [] });
      for (const p of L.setup.pregame)
        if (p.exile === 0) out.push({ type: "pregameAction", play: [{ card: p.card }] });
    }
    return out;
  }
  if (L.undo.answer || L.undo.cancel) {
    if (L.undo.answer) out.push({ type: "answerUndo", accept: true }, { type: "answerUndo", accept: false });
    if (L.undo.cancel) out.push({ type: "cancelUndo" });
    return out;
  }
  for (const d of L.decisions.slice(0, 1)) out.push(...answers(rng, state, seat, d));
  if (L.pass) out.push({ type: "passPriority" });
  for (const l of L.lands) out.push({ type: "playLand", card: l.card, face: l.face });
  for (const c of L.casts) {
    const alts = (c.alternatives ?? []).filter((a) => a.castable);
    if (!c.castable && alts.length === 0) continue;
    const modes = c.modes
      ? pickSome(rng, c.modes.legal, c.modes.min, c.modes.min).sort((a, b) => a - b)
      : undefined;
    const targets = c.modes
      ? chooseTargets(
          rng,
          (modes ?? []).flatMap((m) => c.modes?.targets[m] ?? []),
        )
      : chooseTargets(rng, c.targets);
    if (targets === null) continue;
    if (c.castable)
      out.push({
        type: "castSpell",
        card: c.card,
        from: c.from,
        face: c.face,
        ...(Object.keys(targets).length ? { targets } : {}),
        ...(modes ? { modes } : {}),
      });
    // T-182b: an alternative cost the engine pays (evoke, overload, Force of Will, free with a commander).
    for (const a of alts)
      out.push({
        type: "castSpell",
        card: c.card,
        from: c.from,
        face: c.face,
        alternativeCost: true,
        ...(a.exile ? { exile: pickSome(rng, a.exile.candidates, a.exile.count, a.exile.count) } : {}),
        ...(!a.untargeted && Object.keys(targets).length ? { targets } : {}),
        ...(modes ? { modes } : {}),
      });
  }
  for (const a of L.abilities) {
    if (!a.activatable) continue;
    const targets = chooseTargets(rng, a.targets);
    if (targets === null) continue;
    out.push({
      type: "activateAbility",
      card: a.card,
      ability: a.ability,
      ...(Object.keys(targets).length ? { targets } : {}),
    });
  }
  if (L.attack) {
    const chosen = pickSome(rng, L.attack.candidates, 0, L.attack.candidates.length);
    out.push({
      type: "declareAttackers",
      attackers: chosen.map((c) => ({
        card: c.card,
        target: c.targets[rng.int(c.targets.length)] ?? { player: 0 },
      })),
    });
    out.push({ type: "declareAttackers", attackers: [] });
    // Everything attacks, each at a random target: keeps games moving towards an end.
    out.push({
      type: "declareAttackers",
      attackers: L.attack.candidates.map((c) => ({
        card: c.card,
        target: c.targets[rng.int(c.targets.length)] ?? { player: 0 },
      })),
    });
  }
  if (L.block) {
    const chosen = pickSome(rng, L.block.candidates, 0, L.block.candidates.length);
    out.push({
      type: "declareBlockers",
      blockers: chosen.map((c) => ({
        card: c.card,
        attackers: [c.attackers[rng.int(c.attackers.length)] ?? 0],
      })),
    });
    out.push({ type: "declareBlockers", blockers: [] });
  }
  return out;
}
