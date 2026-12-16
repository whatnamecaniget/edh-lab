import { describe, expect, it } from "vitest";
import { diffViews, type FxEvent } from "./fx";
import type { CardView, GameView } from "./model";

const card = (id: number, oid: string, over: Partial<CardView> = {}): CardView => ({
  id,
  owner: 0,
  controller: 0,
  face: { oracleId: oid, name: oid },
  token: false,
  commander: null,
  tapped: false,
  faceDown: false,
  counters: {},
  attachedTo: null,
  ...over,
});

type Seat = {
  life?: number;
  hand?: CardView[] | null;
  battlefield?: CardView[];
  graveyard?: CardView[];
  exile?: CardView[];
  command?: CardView[];
};

const view = (seats: Seat[], over: Record<string, unknown> = {}, stack: CardView[] = []): GameView =>
  ({
    you: 0,
    phase: "playing",
    turn: { number: 1, active: 0, priority: 0, step: "main" },
    left: seats.map(() => null),
    result: null,
    combat: null,
    stack: [],
    table: {
      stack,
      players: seats.map((s, seat) => ({
        seat,
        life: s.life ?? 40,
        hand: { count: s.hand?.length ?? 7, cards: s.hand ?? null },
        library: { count: 80, seen: [], inOrder: true },
        battlefield: s.battlefield ?? [],
        graveyard: s.graveyard ?? [],
        exile: s.exile ?? [],
        command: s.command ?? [],
      })),
    },
    ...over,
  }) as unknown as GameView;

const kinds = (events: FxEvent[], kind: FxEvent["kind"]) => events.filter((e) => e.kind === kind);

describe("what changed between two views, for the board's motion", () => {
  it("the first view animates nothing (a reload shows the table as it is)", () => {
    expect(diffViews(null, view([{ life: 12 }]))).toEqual([]);
  });

  it("CR 119.3: a life change, with its size and direction", () => {
    const events = diffViews(view([{ life: 40 }, { life: 40 }]), view([{ life: 33 }, { life: 42 }]));
    expect(kinds(events, "life")).toEqual([
      { kind: "life", seat: 0, delta: -7 },
      { kind: "life", seat: 1, delta: 2 },
    ]);
  });

  it("CR 500.1: a new turn names its active player; the same turn does not", () => {
    const a = view([{}, {}]);
    const b = view([{}, {}], { turn: { number: 2, active: 1, priority: 1, step: "untap" } });
    expect(kinds(diffViews(a, b), "turn")).toEqual([{ kind: "turn", seat: 1 }]);
    expect(kinds(diffViews(a, view([{}, {}])), "turn")).toEqual([]);
  });

  it("CR 400.7: a card played from your hand is a new object; it enters from where the old one was", () => {
    const before = view([{ hand: [card(5, "forest"), card(6, "bear")] }]);
    const after = view([{ hand: [card(6, "bear")], battlefield: [card(9, "forest")] }]);
    expect(kinds(diffViews(before, after), "enter")).toEqual([
      { kind: "enter", card: 9, seat: 0, zone: "battlefield", from: { card: 5, zone: "hand" } },
    ]);
  });

  it("CR 400.2: an opponent's card from a hidden zone enters from nowhere the viewer can see", () => {
    const before = view([{}, {}]);
    const after = view([{}, { battlefield: [card(9, "forest", { owner: 1, controller: 1 })] }]);
    expect(kinds(diffViews(before, after), "enter")).toEqual([
      { kind: "enter", card: 9, seat: 1, zone: "battlefield", from: null },
    ]);
  });

  it("CR 601.2a: a spell goes to the stack from the hand, and CR 608.3 from the stack to the battlefield", () => {
    const hand = view([{ hand: [card(5, "bear")] }]);
    const spell = card(7, "bear");
    const onStack = view([{ hand: [] }], {}, [spell]);
    expect(kinds(diffViews(hand, onStack), "enter")).toEqual([
      { kind: "enter", card: 7, seat: 0, zone: "stack", from: { card: 5, zone: "hand" } },
    ]);
    const resolved = view([{ hand: [], battlefield: [card(8, "bear")] }]);
    expect(kinds(diffViews(onStack, resolved), "enter")).toEqual([
      { kind: "enter", card: 8, seat: 0, zone: "battlefield", from: { card: 7, zone: "stack" } },
    ]);
  });

  it("CR 701.8: a destroyed permanent leaves toward its owner's graveyard", () => {
    const before = view([{ battlefield: [card(3, "bear")] }]);
    const after = view([{ graveyard: [card(11, "bear")] }]);
    expect(kinds(diffViews(before, after), "leave")).toEqual([
      { kind: "leave", card: 3, seat: 0, owner: 0, to: "graveyard" },
    ]);
  });

  it("CR 406.1: an exiled permanent leaves toward exile, and CR 111.8 a token that left just goes", () => {
    const before = view([{ battlefield: [card(3, "bear"), card(4, "saproling", { token: true })] }]);
    const after = view([{ exile: [card(12, "bear")] }]);
    expect(kinds(diffViews(before, after), "leave")).toEqual([
      { kind: "leave", card: 3, seat: 0, owner: 0, to: "exile" },
      { kind: "leave", card: 4, seat: 0, owner: 0, to: "graveyard" },
    ]);
  });

  it("CR 400.3: a permanent someone took from its owner leaves toward the owner's graveyard", () => {
    const before = view([{ battlefield: [card(3, "bear", { owner: 1 })] }, {}]);
    const after = view([{}, { graveyard: [card(11, "bear", { owner: 1, controller: 1 })] }]);
    expect(kinds(diffViews(before, after), "leave")).toEqual([
      { kind: "leave", card: 3, seat: 0, owner: 1, to: "graveyard" },
    ]);
  });

  it("CR 120.3e: damage marked on a creature, only when it grows", () => {
    const before = view([{ battlefield: [card(3, "bear", { counters: { damage: 1 } }), card(4, "elk")] }]);
    const after = view([
      { battlefield: [card(3, "bear", { counters: { damage: 3 } }), card(4, "elk", { counters: {} })] },
    ]);
    expect(kinds(diffViews(before, after), "damage")).toEqual([{ kind: "damage", card: 3, amount: 2 }]);
    expect(kinds(diffViews(after, before), "damage")).toEqual([]);
  });

  it("CR 508.1: creatures newly declared as attackers", () => {
    const before = view([{ battlefield: [card(3, "bear"), card(4, "elk")] }]);
    const combat = (cards: number[]) => ({
      attacks: cards.map((c) => ({ card: c, target: { player: 1 } })),
      blocks: [],
    });
    const one = view([{ battlefield: [card(3, "bear"), card(4, "elk")] }], { combat: combat([3]) });
    const two = view([{ battlefield: [card(3, "bear"), card(4, "elk")] }], { combat: combat([3, 4]) });
    expect(kinds(diffViews(before, one), "attack")).toEqual([{ kind: "attack", card: 3 }]);
    expect(kinds(diffViews(one, two), "attack")).toEqual([{ kind: "attack", card: 4 }]);
  });

  it("CR 104.3: a player who left the game, once", () => {
    const before = view([{}, {}]);
    const after = view([{}, {}], { left: [null, { reason: "life", turn: 4, cr: "104.3b" }] });
    expect(kinds(diffViews(before, after), "out")).toEqual([{ kind: "out", seat: 1 }]);
    expect(kinds(diffViews(after, after), "out")).toEqual([]);
  });

  it("CR 104.2: the end of the game, once", () => {
    const before = view([{}, {}]);
    const after = view([{}, {}], { phase: "ended", result: { winner: 0, reason: "last player" } });
    expect(kinds(diffViews(before, after), "over")).toEqual([{ kind: "over", winner: 0 }]);
    expect(kinds(diffViews(after, after), "over")).toEqual([]);
  });
});
