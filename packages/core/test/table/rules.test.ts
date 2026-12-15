import { describe, expect, it } from "vitest";
import { parseManaCost } from "../../src/sim/cost.ts";
import {
  COMMANDER_DAMAGE_LIMIT,
  commanderIdentity,
  commanderTax,
  hasLost,
  mulliganBottomCount,
  withTax,
} from "../../src/table/state.ts";
import { cardOf, first, nth, ok, refused, table, zoneOf } from "./fixtures.ts";

describe("table setup", () => {
  it("CR 903.7: each player starts at 40 life with a hand of seven", () => {
    const s = table(4);
    for (const p of s.players) {
      expect(p.life).toBe(40);
      expect(p.zones.hand).toHaveLength(7);
      expect(p.zones.library).toHaveLength(92);
      expect(p.zones.battlefield).toHaveLength(0);
    }
    expect(s.turn).toBe(0);
  });

  it("CR 903.6: commanders start face up in the command zone", () => {
    const s = table(2, 3, true);
    for (const p of s.players) {
      expect(p.zones.command.map((c) => [c.commander, c.faceDown])).toEqual([
        [0, false],
        [1, false],
      ]);
    }
  });

  it("CR 903.4: a player's colour identity is their commanders' together (partners combine)", () => {
    expect(commanderIdentity(nth(table(1, 1, true).players, 0))).toBe("WU");
    expect(commanderIdentity(nth(table(1).players, 0))).toBe("G");
  });
});

describe("commander tax", () => {
  it("CR 903.8: casting from the command zone adds {2} per previous cast", () => {
    let s = table(2);
    const cmd = nth(nth(s.players, 0).zones.command, 0).id;
    s = ok(s, { type: "move", cards: [cmd], to: { zone: "stack" } }, 0);
    expect(nth(s.players, 0).commanderCasts).toEqual([1]);
    expect(commanderTax(nth(nth(s.players, 0).commanderCasts, 0))).toBe(2);
    // It dies and goes back to the command zone (CR 903.9a), then is cast again.
    const onStack = nth(s.stack, 0).id;
    s = ok(s, { type: "move", cards: [onStack], to: { zone: "battlefield" } }, 0);
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 0).zones.battlefield, 0).id], to: { zone: "command" } },
      0,
    );
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 0).zones.command, 0).id], to: { zone: "stack" } },
      0,
    );
    expect(nth(s.players, 0).commanderCasts).toEqual([2]);
    expect(commanderTax(2)).toBe(4);
  });

  it("CR 903.8: the tax is generic mana on top of the cost", () => {
    const cost = parseManaCost("{2}{G}{G}");
    expect(withTax(cost, 0)).toBe(cost);
    expect(withTax(cost, 2)).toMatchObject({ generic: 6, mv: 8, pips: cost.pips });
  });

  it("CR 903.8: putting a commander onto the battlefield without casting it adds no tax", () => {
    let s = table(2);
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 0).zones.command, 0).id], to: { zone: "battlefield" } },
      0,
    );
    expect(nth(s.players, 0).commanderCasts).toEqual([0]);
  });

  it("CR 903.8: the tax count can be corrected by hand and never goes below zero", () => {
    let s = table(2);
    s = ok(s, { type: "tax", commander: 0, delta: 2 }, 1);
    expect(nth(s.players, 1).commanderCasts).toEqual([2]);
    s = ok(s, { type: "tax", commander: 0, delta: -5 }, 1);
    expect(nth(s.players, 1).commanderCasts).toEqual([0]);
    expect(refused(s, { type: "tax", commander: 1, delta: 1 }, 1)).toBe("no-commander");
  });

  it("CR 903.3: the commander designation follows the card through zone changes", () => {
    let s = table(2);
    const first = nth(nth(s.players, 0).zones.command, 0).id;
    s = ok(s, { type: "move", cards: [first], to: { zone: "hand" } }, 0);
    const inHand = nth(nth(s.players, 0).zones.hand, -1);
    expect(inHand.id).not.toBe(first);
    expect(inHand.commander).toBe(0);
    s = ok(s, { type: "move", cards: [inHand.id], to: { zone: "graveyard" } }, 0);
    expect(nth(nth(s.players, 0).zones.graveyard, 0).commander).toBe(0);
  });
});

describe("commander damage", () => {
  it("CR 903.10a: 21 combat damage from one commander loses the game", () => {
    let s = table(3);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: COMMANDER_DAMAGE_LIMIT - 1 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(false);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: 1 }, 0);
    expect(nth(s.players, 0).commanderDamage[1]).toEqual([21]);
    expect(hasLost(nth(s.players, 0))).toBe(true);
  });

  it("CR 903.10a: damage from different commanders does not add up", () => {
    let s = table(3, 1, true);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: 20 }, 0);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 1, delta: 20 }, 0);
    s = ok(s, { type: "life", delta: 100 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(false);
    s = ok(s, { type: "commanderDamage", from: 2, commander: 0, delta: 20 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(false);
  });

  it("CR 903.10a: the same commander counts across zone changes", () => {
    let s = table(2);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: 15 }, 0);
    // Player 1's commander goes to the command zone and comes back with a new object id (CR 400.7).
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 1).zones.command, 0).id], to: { zone: "battlefield" } },
      1,
    );
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 1).zones.battlefield, 0).id], to: { zone: "command" } },
      1,
    );
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: 6 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(true);
  });

  it("CR 903.10a, 120.3a: commander damage also costs life; a correction gives it back", () => {
    let s = table(2);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: 7 }, 0);
    expect(nth(s.players, 0).life).toBe(33);
    s = ok(s, { type: "commanderDamage", from: 1, commander: 0, delta: -10 }, 0);
    expect(nth(s.players, 0).commanderDamage[1]).toEqual([0]);
    expect(nth(s.players, 0).life).toBe(40);
  });
});

describe("losing and mulligans", () => {
  it("CR 704.5a: a player at 0 life has lost", () => {
    const s = ok(table(2), { type: "life", delta: -40 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(true);
  });

  it("CR 704.5b: drawing from an empty library loses", () => {
    let s = ok(table(2), { type: "draw", count: 92 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(false);
    s = ok(s, { type: "draw" }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(true);
    expect(nth(s.players, 0).zones.hand).toHaveLength(99);
  });

  it("CR 704.5c: ten poison counters lose", () => {
    let s = ok(table(2), { type: "counter", target: { player: 0 }, kind: "poison", delta: 9 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(false);
    s = ok(s, { type: "counter", target: { player: 0 }, kind: "poison", delta: 1 }, 0);
    expect(hasLost(nth(s.players, 0))).toBe(true);
  });

  it("CR 103.5: a mulligan shuffles the hand back and draws seven again", () => {
    const s0 = table(2);
    const s = ok(s0, { type: "mulligan" }, 0);
    const p = nth(s.players, 0);
    expect(p.zones.hand).toHaveLength(7);
    expect(p.zones.library).toHaveLength(92);
    expect(p.mulligans).toBe(1);
    const names = (cards: readonly { face: { name: string } }[]) => cards.map((c) => c.face.name).sort();
    expect([...names(p.zones.hand), ...names(p.zones.library)].sort()).toEqual(
      [...names(nth(s0.players, 0).zones.hand), ...names(nth(s0.players, 0).zones.library)].sort(),
    );
  });

  it("CR 103.5c: the first mulligan in multiplayer is free", () => {
    expect([0, 1, 2, 3, 8].map(mulliganBottomCount)).toEqual([0, 0, 1, 2, 7]);
  });

  it("CR 103.5: mulligans only before the first turn, and none once the kept hand would be empty", () => {
    let s = table(2);
    for (let i = 0; i < 8; i++) s = ok(s, { type: "mulligan" }, 0);
    expect(refused(s, { type: "mulligan" }, 0)).toBe("mulligan-limit");
    s = ok(s, { type: "passTurn" }, 0);
    expect(refused(s, { type: "mulligan" }, 1)).toBe("mulligan-started");
  });

  it("CR 103.5: bottoming after a mulligan is a move to the bottom of the library", () => {
    let s = ok(ok(table(2), { type: "mulligan" }, 0), { type: "mulligan" }, 0);
    const card = nth(nth(s.players, 0).zones.hand, 3);
    s = ok(s, { type: "move", cards: [card.id], to: { zone: "library", at: "last" } }, 0);
    expect(nth(nth(s.players, 0).zones.library, -1).face).toEqual(card.face);
    expect(nth(s.players, 0).zones.hand).toHaveLength(6);
  });
});

describe("objects", () => {
  it("CR 400.7: a card that changes zones is a new object without counters, tap or attachments", () => {
    let s = table(2);
    const [a, b] = first(nth(s.players, 0).zones.hand, 2);
    s = ok(s, { type: "move", cards: [a.id, b.id], to: { zone: "battlefield" } }, 0);
    const [creature, aura] = first(nth(s.players, 0).zones.battlefield, 2);
    s = ok(s, { type: "tap", cards: [creature.id], tapped: true }, 0);
    s = ok(s, { type: "counter", target: { card: creature.id }, kind: "+1/+1", delta: 2 }, 0);
    s = ok(s, { type: "attach", card: aura.id, to: creature.id }, 0);
    expect(cardOf(s, creature.id)).toMatchObject({ tapped: true, counters: { "+1/+1": 2 } });
    s = ok(s, { type: "move", cards: [creature.id], to: { zone: "exile" } }, 0);
    expect(zoneOf(s, creature.id)).toBeNull();
    expect(nth(s.players, 0).zones.exile[0]).toMatchObject({
      tapped: false,
      counters: {},
      face: creature.face,
    });
    expect(cardOf(s, aura.id).attachedTo).toBeNull();
  });

  it("CR 111.7, 704.5d: a token that leaves the battlefield ceases to exist", () => {
    let s = ok(table(2), { type: "token", face: { oracleId: "t", name: "Treasure" }, count: 2 }, 0);
    const [t1, t2] = first(nth(s.players, 0).zones.battlefield, 2);
    expect(t1).toMatchObject({ token: true, owner: 0, controller: 0 });
    s = ok(s, { type: "move", cards: [t1.id], to: { zone: "graveyard" } }, 0);
    expect(nth(s.players, 0).zones.graveyard).toHaveLength(0);
    // A change of control is not a zone change: the token stays.
    s = ok(s, { type: "move", cards: [t2.id], to: { zone: "battlefield", player: 1 } }, 0);
    expect(nth(s.players, 1).zones.battlefield[0]).toMatchObject({ id: t2.id, owner: 0, controller: 1 });
  });

  it("CR 400.3: a card goes to its owner's graveyard, whoever controlled it", () => {
    let s = table(2);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield", player: 1 } }, 0);
    expect(nth(nth(s.players, 1).zones.battlefield, 0).controller).toBe(1);
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 1).zones.battlefield, 0).id], to: { zone: "graveyard" } },
      1,
    );
    expect(nth(nth(s.players, 0).zones.graveyard, 0).face).toEqual(c.face);
  });
});
