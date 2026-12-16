import type { CompactCard } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { type AnimatedView, animatedInfo, animatedPT, animateIntent, EARTHBEND_FORM } from "./animated";
import {
  type CardView,
  type GameView,
  groupBattlefield,
  isSick,
  opponentRows,
  rowOf,
  trackSickness,
} from "./model";

const info = (oid: string, type: string, kw: string[] = []): CompactCard =>
  ({
    oid,
    name: oid,
    layout: "normal",
    mc: "",
    mv: 0,
    type,
    text: "",
    ci: "",
    colors: "",
    kw,
    leg: {},
    eur: null,
    img: "",
    set: "x",
  }) as CompactCard;

const forest = info("forest", "Basic Land — Forest");
const lookup = new Map([["forest", forest]]);

const card = (id: number, over: Partial<CardView> = {}): CardView => ({
  id,
  owner: 0,
  controller: 0,
  face: { oracleId: "forest", name: "Forest" },
  token: false,
  commander: null,
  tapped: false,
  faceDown: false,
  counters: {},
  attachedTo: null,
  ...over,
});

/** What the engine reports for an earthbended Forest (CR 701.66a). */
const earthbended: AnimatedView = {
  types: ["Land", "Creature"],
  power: 0,
  toughness: 0,
  keywords: ["haste"],
  returns: true,
  endOfTurn: false,
};

const view = (turn: { number: number; active: number }, battlefield: CardView[][]): GameView =>
  ({
    turn: { ...turn, phase: "main", step: "main", priority: 0, landsPlayed: 0, extra: false },
    table: {
      players: battlefield.map((b, seat) => ({ seat, battlefield: b, commanderDamage: [], commanders: [] })),
    },
  }) as unknown as GameView;

describe("animated permanents on the table (T-193)", () => {
  it("CR 613.1d: an earthbended Forest is shown as a land creature with haste and base 0/0", () => {
    const shown = animatedInfo(forest, earthbended);
    expect(shown?.type).toBe("Basic Land Creature — Forest");
    expect([shown?.pow, shown?.tou]).toEqual(["0", "0"]);
    expect(shown?.kw).toContain("Haste");
    expect(rowOf(shown)).toBe("creatures");
    expect(animatedInfo(forest, undefined)).toBe(forest);
  });

  it("CR 205.2a: the animated land moves to the creatures row; another Forest stays with the lands", () => {
    const rows = groupBattlefield([card(1), card(2)], lookup, { "2": earthbended });
    expect(rows.lands.map((p) => p.card.id)).toEqual([1]);
    expect(rows.creatures.map((p) => p.card.id)).toEqual([2]);
  });

  it("CR 205.2a: an opponent's animated land is in the front row, not with their lands", () => {
    const rows = opponentRows(groupBattlefield([card(1), card(2)], lookup, { "2": earthbended }), {
      loose: () => false,
      apart: () => false,
    });
    expect(rows.front.map((p) => p.items[0]?.card.id)).toEqual([2]);
    expect(rows.back.flatMap((p) => p.items.map((i) => i.card.id))).toEqual([1]);
  });

  it("CR 122.1b: its power and toughness chip is the base plus its counters, always shown", () => {
    expect(animatedPT(card(2, { counters: { "+1/+1": 4 } }), earthbended)).toBe("4/4");
    expect(animatedPT(card(2), { ...earthbended, power: 3, toughness: 3 })).toBe("3/3");
    expect(animatedPT(card(2), undefined)).toBe("");
  });

  it("CR 702.10a: with haste the summoning-sickness hint is gone; without it a land new this turn is sick", () => {
    let t = trackSickness(null, view({ number: 1, active: 1 }, [[], []]));
    t = trackSickness(t, view({ number: 2, active: 0 }, [[], []]));
    const land = card(5);
    expect(isSick(t, land, animatedInfo(forest, earthbended))).toBe(false);
    expect(isSick(t, land, animatedInfo(forest, { ...earthbended, keywords: [] }))).toBe(true);
    expect(isSick(t, land, forest)).toBe(false);
  });

  it("the manual window's form sends an animate intent, numbers kept in range", () => {
    expect(animateIntent(9, { ...EARTHBEND_FORM, counters: 2 })).toEqual({
      type: "animate",
      card: 9,
      power: 0,
      toughness: 0,
      haste: true,
      counters: 2,
      until: "leaves",
      returns: true,
    });
    expect(
      animateIntent(9, {
        power: 250,
        toughness: -3,
        haste: false,
        counters: 0,
        until: "turn",
        returns: false,
      }),
    ).toEqual({ type: "animate", card: 9, power: 99, toughness: 0, haste: false, until: "turn" });
    // Earthbend's return lasts until it leaves: never sent with "until end of turn" (the engine refuses it).
    expect(animateIntent(9, { ...EARTHBEND_FORM, until: "turn" })).not.toHaveProperty("returns");
  });
});
