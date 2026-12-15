/**
 * Hostile input: garbage intents and actors never make submit throw, the state stays plain JSON, and refusals
 * never tell a hidden card from a card that doesn't exist (the T-141 trap, CR 400.2).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { createRng } from "../../src/sim/rng.ts";
import { keepAll, seat } from "./helpers.ts";

const TYPES = [
  "keepHand",
  "mulligan",
  "pregameAction",
  "playLand",
  "castSpell",
  "activateAbility",
  "passPriority",
  "declareAttackers",
  "declareBlockers",
  "assignCombatDamage",
  "answerDecision",
  "manual",
  "requestManual",
  "concede",
  "requestUndo",
  "answerUndo",
  "setAutoPass",
  "undo",
  "__proto__",
  "allowed",
];
const KEYS = [
  "type",
  "card",
  "cards",
  "face",
  "from",
  "targets",
  "modes",
  "x",
  "payment",
  "ability",
  "attackers",
  "blockers",
  "decision",
  "answer",
  "action",
  "on",
  "accept",
  "confirm",
  "allowed",
  "bottom",
  "play",
  "__proto__",
  "constructor",
  "t0",
  "player",
  "stack",
  "sources",
  "to",
  "zone",
];

function garbage(rng: ReturnType<typeof createRng>, ids: number[], depth = 0): unknown {
  const pick = <T>(xs: readonly T[]): T => xs[rng.int(xs.length)] as T;
  switch (rng.int(depth > 2 ? 7 : 10)) {
    case 0:
      return pick([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60, -0, 7, 1e9]);
    case 1:
      return pick(["", "p0", "s1", "d1", "t0", "x".repeat(5000), "__proto__", "hand", "command"]);
    case 2:
      return pick([null, undefined, true, false]);
    case 3:
    case 4:
      return pick(ids);
    case 5:
      return [];
    case 6:
      return {};
    case 7:
      return Array.from({ length: 1 + rng.int(4) }, () => garbage(rng, ids, depth + 1));
    default: {
      const o: Record<string, unknown> = { type: pick(TYPES) };
      for (let i = rng.int(4); i > 0; i--) o[pick(KEYS)] = garbage(rng, ids, depth + 1);
      return o;
    }
  }
}

function allIds(s: GameState): number[] {
  return [...s.table.stack, ...s.table.players.flatMap((p) => Object.values(p.zones).flat())].map(
    (c) => c.id,
  );
}

describe("hostile intents", () => {
  it("2000 garbage intents: never throws, state stays JSON, every refusal has a known code", () => {
    const created = engine.createGame([seat(0), seat(1), seat(2), seat(3)], { seed: 99 });
    if (!created.ok) throw new Error(created.errors.join("; "));
    let s: GameState = keepAll(created.state);
    const rng = createRng(4242);
    const actors: unknown[] = [0, 1, 2, 3, -1, 4, 1.5, Number.NaN, "0", null, undefined];
    let accepted = 0;
    for (let i = 0; i < 2000; i++) {
      const intent = garbage(rng, allIds(s));
      const actor = actors[rng.int(actors.length)] as number;
      let r: engine.SubmitResult;
      try {
        r = engine.submit(s, intent, actor);
      } catch (e) {
        throw new Error(`submit threw on ${JSON.stringify(intent)}: ${String(e)}`);
      }
      if (r.ok) {
        accepted++;
        s = r.state;
      } else {
        expect(engine.ENGINE_ERRORS).toContain(r.error.code);
        expect(r.error.code).not.toBe("internal");
      }
      if (i % 100 === 0) expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    }
    expect(accepted).toBeLessThan(2000);
  });

  it("CR 400.2: a hidden card and a missing id get the same refusal for every intent that names a card", () => {
    const created = engine.createGame([seat(0), seat(1), seat(2), seat(3)], { seed: 5 });
    if (!created.ok) throw new Error();
    const s = keepAll(created.state);
    const hiddenHand = s.table.players[2]?.zones.hand[0]?.id as number;
    const hiddenLib = s.table.players[2]?.zones.library[3]?.id as number;
    const missing = 987_654;
    const templates = (id: number): unknown[] => [
      { type: "castSpell", card: id },
      { type: "castSpell", card: id, from: "command" },
      { type: "playLand", card: id },
      { type: "activateAbility", card: id, ability: 0 },
      { type: "declareAttackers", attackers: [{ card: id, target: { player: 1 } }] },
      { type: "declareBlockers", blockers: [{ card: id, attackers: [id] }] },
      { type: "castSpell", card: s.table.players[0]?.zones.hand[0]?.id, targets: { t0: [{ card: id }] } },
      { type: "manual", action: { type: "move", cards: [id], to: { zone: "graveyard" } } },
      { type: "keepHand", bottom: [id] },
      { type: "answerDecision", decision: "d1", answer: { cards: [id] } },
    ];
    for (const actor of [0, 1]) {
      const missingErrors = templates(missing).map((t) => engine.submit(s, t, actor));
      for (const hidden of [hiddenHand, hiddenLib]) {
        const hiddenErrors = templates(hidden).map((t) => engine.submit(s, t, actor));
        expect(hiddenErrors).toEqual(missingErrors);
      }
    }
  });
});
