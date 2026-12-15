/**
 * Invariants the engine must keep after every step, checked by the fuzz harness.
 */

import type { GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { sbaView } from "../../src/engine/sba.ts";
import * as sba from "../../src/rules/sba/index.ts";
import * as turn from "../../src/rules/turn/index.ts";
import { PLAYER_ZONES } from "../../src/table/types.ts";

/** Non-token cards each player owns, anywhere. */
export function ownedCounts(state: GameState): number[] {
  const counts = state.names.map(() => 0);
  const all = [
    ...state.table.stack,
    ...state.table.players.flatMap((p) => PLAYER_ZONES.flatMap((z) => p.zones[z])),
  ];
  for (const c of all) if (!c.token) counts[c.owner] = (counts[c.owner] ?? 0) + 1;
  return counts;
}

export function problems(state: GameState, initial: readonly number[], opts: { json: boolean }): string[] {
  const out: string[] = [];
  // Card conservation per player (CR 400.7: cards change zones, they don't appear or vanish).
  const now = ownedCounts(state);
  now.forEach((n, i) => {
    if (state.setup === null && initial[i] !== n && !(state.left[i] && state.left[i]?.turn === 0))
      out.push(`seat ${i} owns ${n} cards, started with ${initial[i]}`);
  });
  // No card in two places.
  const seen = new Set<number>();
  for (const c of [
    ...state.table.stack,
    ...state.table.players.flatMap((p) => PLAYER_ZONES.flatMap((z) => p.zones[z])),
  ]) {
    if (seen.has(c.id)) out.push(`card id ${c.id} is in two places`);
    seen.add(c.id);
  }
  if (opts.json) {
    // The whole state, card data included: plain JSON values only, and equal after a round trip.
    const bad = jsonProblem(state, "state");
    if (bad) out.push(`state is not plain JSON: ${bad}`);
    else if (!sameJson(JSON.parse(JSON.stringify(state)), state))
      out.push("state does not survive a JSON round trip");
  }
  if (state.phase === "playing" && state.turn) {
    const t = state.turn;
    if (state.table.turn !== t.turn.number)
      out.push(`table turn ${state.table.turn} != turn ${t.turn.number}`);
    if (state.table.active !== Number(t.turn.active.slice(1))) out.push("table active != turn active");
    if (state.ruleMode !== "off" && state.decisions.length === 0 && state.undoRequest === null) {
      const who = turn.whoActs(t);
      if (!["priority", "declareAttackers", "declareBlockers"].includes(who.kind))
        out.push(`settled on ${who.kind}`);
      if ("player" in who && state.left[Number(who.player.slice(1))]) out.push("a player who left must act");
      // SBA fixpoint (CR 704.3): nothing applies when a player is about to act.
      const pending = sba.checkStateBasedActions(sbaView(state)).filter((a) => a.kind !== "set-protector");
      if (pending.length > 0)
        out.push(`SBA not at fixpoint: ${pending.map((a) => `${a.kind}:${a.rule}`).join(",")}`);
      // Every stack object has its detail, every spell its card on the table stack.
      for (const o of t.stack) {
        const d = state.stack[o.id];
        if (!d) out.push(`stack object ${o.id} has no detail`);
        else if (d.kind === "spell" && !state.table.stack.some((c) => c.id === d.card))
          out.push(`spell ${o.id} has no card on the stack`);
      }
    }
    for (const d of state.decisions) if (state.left[d.seat]) out.push("decision for a player who left");
  }
  // Hidden information: no seat's view shows another hand or an unseen library card.
  for (let seat = 0; seat < state.names.length; seat++) {
    const v = engine.viewForSeat(state, seat);
    const hidden = new Set<number>();
    for (const p of state.table.players) {
      if (p.seat !== seat) for (const c of p.zones.hand) hidden.add(c.id);
      for (const c of p.zones.library) {
        const looked = state.table.looks.some(
          (l) => l.viewer === seat && l.library === p.seat && l.ids.includes(c.id),
        );
        if (!looked) hidden.add(c.id);
      }
    }
    v.table.players.forEach((p) => {
      if (p.seat !== seat && p.hand.cards !== null) out.push(`seat ${seat} sees seat ${p.seat}'s hand`);
      for (const c of p.library.seen) if (hidden.has(c.id)) out.push(`seat ${seat} sees a library card`);
    });
    const json = JSON.stringify({
      stack: v.stack,
      decisions: v.decisions,
      legal: v.legal,
      log: v.log,
      combat: v.combat,
    });
    for (const m of json.matchAll(/"(?:card|id|source|keep)":(\d+)/g)) {
      if (hidden.has(Number(m[1]))) out.push(`seat ${seat}'s view names hidden card ${m[1]}`);
    }
  }
  return out;
}

/** The first value that JSON can't carry unchanged (undefined in a list, NaN, a class instance, a function). */
export function jsonProblem(x: unknown, path: string): string | null {
  if (x === null || typeof x === "string" || typeof x === "boolean") return null;
  if (typeof x === "number") return Number.isFinite(x) ? null : `${path} is ${x}`;
  if (Array.isArray(x)) {
    for (let i = 0; i < x.length; i++) {
      if (x[i] === undefined) return `${path}[${i}] is undefined`;
      const p = jsonProblem(x[i], `${path}[${i}]`);
      if (p) return p;
    }
    return null;
  }
  if (typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype) {
    for (const [k, v] of Object.entries(x)) {
      if (v === undefined) continue;
      const p = jsonProblem(v, `${path}.${k}`);
      if (p) return p;
    }
    return null;
  }
  return `${path} is a ${typeof x}`;
}

/** Deep equality of JSON data (a key holding undefined counts as absent). */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
    const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
    return (
      ka.length === kb.length &&
      ka.every((k) => sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
    );
  }
  return false;
}
