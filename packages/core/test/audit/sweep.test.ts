/**
 * T-196b: the deck sweep. Faulty runtimes show that each invariant catches its class of mistake; the effects
 * runtime is held to them on real cards; the ledger groups and ranks what the games showed.
 */
import { describe, expect, it } from "vitest";
import { tableForSeed } from "../../src/audit/decks.ts";
import { buildLedger, minimalViolations, renderLedger } from "../../src/audit/ledger.ts";
import type { SweepDeck, SweepGame } from "../../src/audit/sweep.ts";
import {
  checkTrigger,
  controlChanges,
  illegalState,
  manaLeft,
  playSweepGame,
  seatsFor,
  windowReason,
} from "../../src/audit/sweep.ts";
import type { CompactCard } from "../../src/card.ts";
import type { Decision, GameState, TriggerEvent, TriggerInstance } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import type { TableCard } from "../../src/table/types.ts";
import { card } from "./helpers.ts";

const TREMORS = "Impact Tremors";
const TREMORS_TEXT =
  "Whenever a creature you control enters, Impact Tremors deals 1 damage to each opponent.";

/** A deck that casts Impact Tremors and Grizzly Bears early (deck validation is skipped by the sweep). */
function tremorsDeck(name: string): SweepDeck {
  const cards: CompactCard[] = [];
  for (let i = 0; i < 99; i++)
    cards.push(
      card(i % 3 === 0 ? "Mountain" : i % 3 === 1 ? "Forest" : i % 2 === 0 ? TREMORS : "Grizzly Bears"),
    );
  return { name, commanders: [card("Isamaru, Hound of Konda")], cards };
}
const DECKS = [0, 1, 2, 3].map((i) => tremorsDeck(`Tremors ${i}`));

function battlefield(g: GameState): TableCard[] {
  return g.table.players.flatMap((p) => p.zones.battlefield);
}

/**
 * A runtime with the bug the owner met (T-195): a "you control" trigger fires for every player's creature. Every
 * Impact Tremors triggers whenever any creature enters, whoever controls it.
 */
const wrongPlayer: engine.AbilityRuntime = {
  ...engine.effectsRuntime,
  triggersFor: (g, e) => {
    const real = engine.effectsRuntime.triggersFor(g, e).filter((i) => i.name !== TREMORS);
    if (e.kind !== "enters") return real;
    const entering = battlefield(g).find((c) => c.id === e.card);
    if (!entering || !/Creature/.test(g.cards[entering.face.oracleId]?.type ?? "")) return real;
    const extra: TriggerInstance[] = battlefield(g)
      .filter((c) => c.face.name === TREMORS)
      .map((c) => ({
        controller: c.controller,
        source: c.id,
        name: TREMORS,
        text: TREMORS_TEXT,
        oracleId: c.face.oracleId,
      }));
    return [...real, ...extra];
  },
};

/** A game in its first main phase with Impact Tremors on seat 0's battlefield and Grizzly Bears on seats 0 and 1. */
function board(): GameState {
  const r = engine.createGame(seatsFor(DECKS), { seed: 5, startingSeat: 0, skipDeckValidation: true });
  if (!r.ok) throw new Error(r.errors.join("; "));
  let s = r.state;
  for (let i = 0; i < 40 && s.phase === "setup"; i++) {
    const actor = engine.pendingActors(s)[0] as number;
    s = must(engine.submit(s, { type: "keepHand", bottom: [] }, actor));
  }
  s = put(s, 0, TREMORS);
  s = put(s, 0, "Grizzly Bears");
  return put(s, 1, "Grizzly Bears");
}

function must(r: engine.SubmitResult): GameState {
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
}

/** Test-only: a card of the seat's library or hand straight onto the battlefield (a scenario, not a game action). */
function put(s: GameState, seat: number, name: string): GameState {
  const p = s.table.players[seat];
  if (!p) throw new Error("no seat");
  const from = p.zones.library.some((c) => c.face.name === name) ? "library" : "hand";
  const c = p.zones[from].find((x) => x.face.name === name) as TableCard;
  const zones = {
    ...p.zones,
    [from]: p.zones[from].filter((x) => x.id !== c.id),
    battlefield: [...p.zones.battlefield, c],
  };
  const players = s.table.players.map((x, i) => (i === seat ? { ...x, zones } : x));
  return {
    ...s,
    table: { ...s.table, players },
    permanents: {
      ...s.permanents,
      [String(c.id)]: { controller: seat, since: -1, face: 0, damage: 0, deathtouched: false },
    },
  };
}

function idOf(s: GameState, seat: number, name: string): number {
  const c = s.table.players[seat]?.zones.battlefield.find((x) => x.face.name === name);
  if (!c) throw new Error(`${name} not on seat ${seat}'s battlefield`);
  return c.id;
}

describe("deck sweep: the trigger oracle in whole games", () => {
  it("CR 603.2 + 109.5: a 'creature you control' trigger for another player's creature is silent, for its own it fires", () => {
    const g = board();
    const tremors = idOf(g, 0, TREMORS);
    const inst: TriggerInstance = {
      controller: 0,
      source: tremors,
      name: TREMORS,
      text: TREMORS_TEXT,
      oracleId: card(TREMORS).oid,
    };
    const theirs: TriggerEvent = {
      kind: "enters",
      card: idOf(g, 1, "Grizzly Bears"),
      controller: 1,
      land: false,
    };
    const mine: TriggerEvent = {
      kind: "enters",
      card: idOf(g, 0, "Grizzly Bears"),
      controller: 0,
      land: false,
    };
    expect(checkTrigger(g, theirs, inst).verdict).toBe("silent");
    expect(checkTrigger(g, mine, inst).verdict).toBe("fires");
    // A reminder is told apart (a window, not a trigger that fired).
    const reminder = {
      ...inst,
      text: `Check whether this triggers (Grizzly Bears entered): ${TREMORS_TEXT}`,
    };
    expect(checkTrigger(g, theirs, reminder)).toMatchObject({ reminder: true, verdict: "silent" });
    // No card data for the source: no verdict, never a guess.
    expect(checkTrigger(g, theirs, { ...inst, oracleId: "none" }).verdict).toBe("none");
  });

  it("CR 603.2: a runtime that fires Impact Tremors for every player's creature fails the sweep, with the seed", () => {
    const games = [1, 2, 3].map((seed) => playSweepGame(DECKS, seed, { runtime: wrongPlayer, turnCap: 16 }));
    const bad = games.flatMap((g) => g.violations).filter((v) => v.kind === "trigger-condition-false");
    expect(bad.length).toBeGreaterThan(0);
    expect(bad[0]).toMatchObject({ card: TREMORS });
    expect(bad[0]?.detail).toMatch(/creature you control enters/);
    const first = minimalViolations(bad)[0];
    expect(first?.seed).toBe(Math.min(...bad.map((v) => v.seed)));
    // The same seed plays the same game: the violation shows again at the same move.
    const again = playSweepGame(DECKS, first?.seed as number, { runtime: wrongPlayer, turnCap: 16 });
    expect(again.violations.find((v) => v.kind === "trigger-condition-false")?.move).toBe(first?.move);
  }, 120_000);

  it("CR 603.2: the effects runtime keeps every invariant on the same decks", () => {
    const games = [1, 2, 3].map((seed) => playSweepGame(DECKS, seed, { turnCap: 40 }));
    expect(games.flatMap((g) => g.violations)).toEqual([]);
    // Impact Tremors did trigger for its own controller's creatures, and the oracle agreed each time.
    expect(games.reduce((n, g) => n + g.triggers.automatic, 0)).toBeGreaterThan(0);
    expect(games.reduce((n, g) => n + g.triggers.checked, 0)).toBeGreaterThan(0);
  }, 120_000);
});

describe("deck sweep: replay", () => {
  it("CR 903.2: with 6 decks game seed 2 of a 2-game run replays alone move for move", () => {
    const six = [0, 1, 2, 3, 4, 5].map((i) => tremorsDeck(`Tremors ${i}`));
    const run = [1, 2].map((seed) => playSweepGame(tableForSeed(six, seed), seed, { turnCap: 12 }));
    const alone = playSweepGame(tableForSeed(six, 2), 2, { turnCap: 12 });
    expect(alone.decks).toEqual(run[1]?.decks);
    expect(alone.moves).toBe(run[1]?.moves);
    expect(alone.sightings).toEqual(run[1]?.sightings);
    expect(alone.decks).not.toEqual(run[0]?.decks);
  }, 120_000);
});

describe("deck sweep: invariants", () => {
  it("CR 500.4: mana left in a pool when a step ends is found; mana an effect keeps is not", () => {
    const g = board();
    const t = g.turn as NonNullable<GameState["turn"]>;
    const before = g;
    const next = { ...g, turn: { ...t, turn: { ...t.turn, step: "combat" as never } } } as GameState;
    const withMana = (keep?: "always" | "endOfTurn"): GameState => ({
      ...next,
      pools: next.pools.map((p, i) =>
        i === 2 ? { units: [{ type: "R" as never, ...(keep ? { keep } : {}) }] } : p,
      ),
    });
    expect(manaLeft(before, withMana())).toEqual([expect.stringMatching(/^seat 2 still has R/)]);
    expect(manaLeft(before, withMana("always"))).toEqual([]);
    expect(manaLeft(before, withMana("endOfTurn"))).toEqual([]);
    // Within a step, floating mana is fine.
    expect(manaLeft(before, { ...withMana(), turn: t })).toEqual([]);
  });

  it("CR 108.4 + 800.4a: a permanent changing controller is found unless control was the move's effect", () => {
    const g = board();
    const bears = idOf(g, 1, "Grizzly Bears");
    const players = g.table.players.map((p) => ({
      ...p,
      zones: {
        ...p.zones,
        battlefield: p.zones.battlefield.map((c) => (c.id === bears ? { ...c, controller: 0 } : c)),
      },
    }));
    const after: GameState = { ...g, table: { ...g.table, players } };
    expect(controlChanges(g, after, [], new Set())).toEqual([
      { id: bears, name: "Grizzly Bears", from: 1, to: 0 },
    ]);
    const said = [{ seq: 1, turn: 1, kind: "resolve", text: "Ann gains control of Grizzly Bears." }];
    expect(controlChanges(g, after, said, new Set())).toEqual([]);
    // A borrowed permanent going home to its owner is no violation.
    const home = { ...g, table: { ...g.table, players: g.table.players } };
    expect(controlChanges(after, home, [], new Set([bears]))).toEqual([]);
  });

  it("CR 704.3: a state in which a state-based action applies while a player is to act is found", () => {
    const g = board();
    expect(illegalState(g).sba).toEqual([]);
    const players = g.table.players.map((p, i) => (i === 3 ? { ...p, life: 0 } : p));
    expect(illegalState({ ...g, table: { ...g.table, players } }).sba.join()).toMatch(/704\.5a/);
  });

  it("CR 616.1 + 608.2: windows are filed by why they opened", () => {
    const w = (
      text: string,
      reason: "resolve" | "enter" = "resolve",
    ): Extract<Decision, { kind: "manual" }> => ({
      id: "d1",
      seat: 0,
      title: "",
      kind: "manual",
      reason,
      text,
    });
    expect(
      windowReason(
        w(
          'Horizon Explorer: "Lands you control enter untapped."; Metallic Mimic: "Each other …" may change this. Resolve by hand: Sacrifice a land.',
        ),
      ),
    ).toBe("a static may change it: Horizon Explorer, Metallic Mimic");
    expect(
      windowReason(
        w(
          'Katara, the Fearless: "If a triggered ability …" — this may trigger an additional time; check it: When …',
        ),
      ),
    ).toBe("a static changes this trigger: Katara, the Fearless");
    expect(windowReason(w("Do by hand: exile 2 cards — Exile two target cards."))).toBe(
      "resolve: part not automated (exile N cards)",
    );
    expect(windowReason(w("You may have ~ enter as a copy of any creature.", "enter"))).toBe(
      "enter: not automated",
    );
    expect(
      windowReason(w("Check whether this triggers (x): y"), "unreadable trigger (matched by its words)"),
    ).toBe("unreadable trigger (matched by its words)");
  });
});

describe("deck sweep: the ledger", () => {
  const game = (
    seed: number,
    sightings: SweepGame["sightings"],
    violations: SweepGame["violations"] = [],
  ): SweepGame => ({
    seed,
    decks: ["a", "b"],
    turns: 10,
    moves: 100,
    end: "turn cap",
    winner: null,
    sightings,
    violations,
    triggers: { automatic: 4, reminders: 2, checked: 5, falseReminders: 1 },
  });
  const s = (card: string, kind: "manual" | "reminder" | "refusal", reason: string, byHand?: number) => ({
    card,
    kind,
    reason,
    text: "t",
    seat: 0,
    key: "k",
    ...(byHand !== undefined ? { byHand } : {}),
  });

  it("CR 608.2: sightings are grouped by card, kind and reason and ranked by how often they show per game", () => {
    const l = buildLedger([
      game(3, [
        s("Suki", "reminder", "condition false", 1),
        s("Suki", "reminder", "condition false", 0),
        s("Ponder", "manual", "resolve", 2),
      ]),
      game(4, [s("Suki", "reminder", "condition false", 0), s("Ponder", "refusal", "castSpell: cost")]),
    ]);
    expect(l.entries[0]).toMatchObject({
      card: "Suki",
      count: 3,
      games: 2,
      perGame: 1.5,
      byBot: 1,
      undone: 2,
    });
    expect(l.cards[0]).toMatchObject({ card: "Suki", count: 3, kinds: { reminder: 3 } });
    expect(l.totals).toEqual({ manual: 1, reminder: 3, refusal: 1, error: 0 });
    expect(l.byBot).toBe(2);
    expect(l.triggers.falseReminders).toBe(2);
    const md = renderLedger(l, {
      title: "# t",
      date: "d",
      decks: ["a"],
      seeds: "3..4",
      level: "basic",
      turnCap: 40,
      seconds: 1,
      replay: "r",
    });
    expect(md).toMatch(/\| 1 \| Suki \| reminder \| condition false \| 1\.50 \| 2 \| 1 \/ 2 \|/);
    expect(md).toMatch(/## Invariant violations\n\nNone\./);
  });

  it("CR 603.2: each violation is listed once per kind and card with the smallest seed that shows it", () => {
    const v = (seed: number, move: number) => ({
      kind: "trigger-condition-false" as const,
      seed,
      move,
      turn: 3,
      step: "main",
      card: "Suki",
      detail: "d",
    });
    const l = buildLedger([game(9, [], [v(9, 50)]), game(4, [], [v(4, 80), v(4, 20)])]);
    expect(l.violations).toEqual([expect.objectContaining({ seed: 4, move: 20, count: 3 })]);
  });
});
