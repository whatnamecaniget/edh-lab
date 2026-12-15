import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "../../src/sim/rng.ts";
import { apply } from "../../src/table/apply.ts";
import type {
  CardView,
  TableAction,
  TableCard,
  TableState,
  TableView,
  TableZone,
} from "../../src/table/types.ts";
import { viewFor } from "../../src/table/view.ts";
import { nth, ok, table } from "./fixtures.ts";

const pick = <T>(rng: Rng, xs: readonly T[]): T | undefined => xs[rng.int(xs.length)];
const ZONES: TableZone[] = ["library", "hand", "battlefield", "graveyard", "exile", "command", "stack"];

/** A random action for `actor`, built only from what that player can see (as a client would). */
function randomAction(rng: Rng, state: TableState, actor: number): TableAction {
  const v = viewFor(state, actor);
  const me = nth(v.players, actor);
  const anyPublic = v.players.flatMap((p) => [...p.battlefield, ...p.graveyard, ...p.exile, ...p.command]);
  const mine = [...(me.hand.cards ?? []), ...me.library.seen, ...anyPublic, ...v.stack].map((c) => c.id);
  const bf = v.players.flatMap((p) => p.battlefield).map((c) => c.id);
  const other = rng.int(state.players.length);
  const ids = () => Array.from(new Set(Array.from({ length: 1 + rng.int(3) }, () => pick(rng, mine) ?? 1)));
  switch (rng.int(14)) {
    case 0:
      return { type: "draw", count: 1 + rng.int(3), player: rng.next() < 0.8 ? actor : other };
    case 1:
      return { type: "mulligan" };
    case 2:
      return { type: "shuffle", player: rng.next() < 0.8 ? actor : other };
    case 3:
      return { type: "look", count: nth([0, 1, 3, "all"] as const, rng.int(4)), player: other };
    case 4:
    case 5:
    case 6:
      return {
        type: "move",
        cards: rng.next() < 0.2 ? { library: other, count: 1 + rng.int(3) } : ids(),
        to: {
          zone: nth(ZONES, rng.int(ZONES.length)),
          player: rng.int(state.players.length),
          at: pick(rng, [0, 2, "last", undefined]),
        },
        faceDown: pick(rng, [true, false, undefined]),
      };
    case 7:
      return { type: "tap", cards: ids(), tapped: rng.next() < 0.5 };
    case 8:
      return { type: "face", cards: ids(), faceDown: rng.next() < 0.5 };
    case 9:
      return { type: "attach", card: pick(rng, bf) ?? 1, to: rng.next() < 0.2 ? null : (pick(rng, bf) ?? 1) };
    case 10:
      return rng.next() < 0.5
        ? { type: "counter", target: { card: pick(rng, mine) ?? 1 }, kind: "+1/+1", delta: rng.int(5) - 2 }
        : { type: "token", face: { oracleId: "token", name: "Soldier" } };
    case 11:
      return rng.next() < 0.5
        ? { type: "life", delta: rng.int(11) - 5 }
        : { type: "commanderDamage", from: other, commander: 0, delta: rng.int(5) };
    case 12:
      return { type: "passTurn" };
    default:
      return { type: "undo" };
  }
}

/** The library with the cards the viewer has not seen in reverse order; seen cards keep their places. */
function reverseUnseen(library: readonly TableCard[], seen: (c: TableCard) => boolean): TableCard[] {
  const unseen = library.filter((c) => !seen(c)).reverse();
  let i = 0;
  return library.map((c) => (seen(c) ? c : (unseen[i++] as TableCard)));
}

function cardsIn(v: TableView): CardView[] {
  return [
    ...v.stack,
    ...v.players.flatMap((p) => [
      ...p.library.seen,
      ...(p.hand.cards ?? []),
      ...p.battlefield,
      ...p.graveyard,
      ...p.exile,
      ...p.command,
    ]),
  ];
}

/** Problems with one view (empty when it is sound); `stats.hidden` counts the hidden cards checked. */
function checkView(state: TableState, viewer: number, stats: { hidden: number }): string[] {
  const bad: string[] = [];
  const v = viewFor(state, viewer);
  const json = JSON.stringify(v);
  // Nothing from the host's private bookkeeping.
  const keys = Object.keys(v).sort().join();
  if (keys !== "active,firstPlayer,players,revealed,stack,turn,undo,you") bad.push(`keys ${keys}`);
  for (const key of ["seed", "shuffles", "nextId", "looks", "before"]) {
    if (json.includes(`"${key}"`)) bad.push(`private field ${key}`);
  }
  const looked = new Set(
    state.looks.filter((l) => l.viewer === viewer).flatMap((l) => l.ids.map((id) => `${l.library}:${id}`)),
  );
  const hidden = new Map<number, string>();
  for (const p of state.players) {
    for (const c of p.zones.library) if (!looked.has(`${p.seat}:${c.id}`)) hidden.set(c.id, c.face.oracleId);
    if (p.seat !== viewer) for (const c of p.zones.hand) hidden.set(c.id, c.face.oracleId);
  }
  stats.hidden += hidden.size;
  const shown = cardsIn(v);
  for (const c of shown) if (hidden.has(c.id)) bad.push(`hidden card ${c.id} shown`);
  // Every oracle id anywhere in the text; commanders' faces are public through the designation.
  const oracles = new Set(json.match(/oracle-\d+-\d+/g) ?? []);
  // Faces revealed under CR 708.9 are public, wherever the card went.
  const revealed = new Set(state.revealed.map((r) => r.face.oracleId));
  for (const oracle of hidden.values()) {
    if (oracles.has(oracle) && !revealed.has(oracle)) bad.push(`hidden face ${oracle} in text`);
  }
  // Library: only the size, plus the looked-at cards: a search sorted by name, a look at the top in library order.
  for (const p of v.players) {
    const real = nth(state.players, p.seat).zones;
    if (p.library.inOrder) {
      const want = real.library.filter((c) => looked.has(`${p.seat}:${c.id}`)).map((c) => c.id);
      if (p.library.seen.map((c) => c.id).join() !== want.join())
        bad.push(`library ${p.seat} look out of order`);
    } else {
      const names = p.library.seen.map((c) => `${c.face?.name}|${String(c.id).padStart(9, "0")}`);
      if (names.join() !== [...names].sort().join()) bad.push(`library ${p.seat} seen out of name order`);
    }
    if (p.library.count !== real.library.length || p.hand.count !== real.hand.length)
      bad.push("wrong counts");
    if (p.seat !== viewer && p.hand.cards !== null) bad.push(`hand ${p.seat} shown`);
  }
  // The same view, to the byte, whatever the library order and whatever the other hands hold.
  const scrambled: TableState = {
    ...state,
    players: state.players.map((p) => ({
      ...p,
      zones: {
        ...p.zones,
        library: reverseUnseen(p.zones.library, (c) => looked.has(`${p.seat}:${c.id}`)),
        hand:
          p.seat === viewer
            ? p.zones.hand
            : p.zones.hand.map((c) => ({ ...c, face: { oracleId: "swapped", name: "Swapped" } })),
      },
    })),
  };
  if (JSON.stringify(viewFor(scrambled, viewer)) !== json) bad.push("view depends on hidden cards");
  // A face-down card shows its face only to its controller, or in exile to the player who exiled it.
  const controlled = new Set(
    [...state.stack, ...state.players.flatMap((p) => p.zones.battlefield)].map((c) => c.id),
  );
  const exiledBy = new Map(
    state.players.flatMap((p) => p.zones.exile).map((c) => [c.id, c.exiledBy ?? c.owner] as const),
  );
  for (const c of shown) {
    const may = controlled.has(c.id) ? c.controller : (exiledBy.get(c.id) ?? c.owner);
    if (c.faceDown && c.face !== null && may !== viewer) bad.push(`face-down ${c.id} shown`);
  }
  return bad;
}

describe("viewFor", () => {
  it("never shows another player's hand or any library order (property, 40 seeded games)", () => {
    const stats = { hidden: 0 };
    const problems: string[] = [];
    let applied = 0;
    let looks = 0;
    let faceDown = 0;
    for (let game = 0; game < 40; game++) {
      const rng = createRng(1000 + game);
      const players = 2 + (game % 3);
      let s = table(players, game);
      for (let step = 0; step < 120; step++) {
        const actor = rng.next() < 0.6 ? s.active : rng.int(players);
        // Sometimes on someone else's behalf, as the host would after the owner agreed.
        const r = apply(s, randomAction(rng, s, actor), actor, { allowed: rng.next() < 0.15 });
        if (r.ok) {
          s = r.state;
          applied++;
        }
        looks += s.looks.length > 0 ? 1 : 0;
        faceDown += s.players.some((p) => p.zones.battlefield.some((c) => c.faceDown)) ? 1 : 0;
        for (let viewer = -1; viewer < players; viewer++) {
          for (const p of checkView(s, viewer, stats))
            problems.push(`game ${game} step ${step} viewer ${viewer}: ${p}`);
        }
      }
    }
    // The random games really exercised the interesting cases.
    expect(applied).toBeGreaterThan(2000);
    expect(looks).toBeGreaterThan(200);
    expect(faceDown).toBeGreaterThan(200);
    expect(stats.hidden).toBeGreaterThan(100_000);
    expect(problems.slice(0, 10)).toEqual([]);
    // Thousands of views per game: give it room when the suite runs in parallel.
  }, 30_000);

  it("CR 400.2: the owner sees their own hand; others see its size; nobody sees the library", () => {
    const s = table(3);
    const own = nth(viewFor(s, 0).players, 0);
    expect((own.hand.cards ?? []).map((c) => c.id)).toEqual(nth(s.players, 0).zones.hand.map((c) => c.id));
    expect(own.library).toEqual({ count: 92, seen: [], inOrder: false });
    expect(nth(viewFor(s, 1).players, 0).hand).toEqual({ count: 7, cards: null });
    expect(viewFor(s, -1).players.every((p) => p.hand.cards === null)).toBe(true);
  });

  it("a look at the top shows those cards in library order, and only to the player looking", () => {
    let s = table(2, 5);
    s = ok(s, { type: "look", count: 5 }, 0);
    const top5 = nth(s.players, 0).zones.library.slice(0, 5);
    const lib = nth(viewFor(s, 0).players, 0).library;
    expect(lib.inOrder).toBe(true);
    expect(lib.seen.map((c) => c.id)).toEqual(top5.map((c) => c.id));
    expect(nth(viewFor(s, 1).players, 0).library.seen).toEqual([]);
    // Putting the top card on the bottom keeps it seen there, and does not reveal the sixth card.
    s = ok(s, { type: "move", cards: [nth(top5, 0).id], to: { zone: "library", at: "last" } }, 0);
    const seen = nth(viewFor(s, 0).players, 0).library.seen;
    expect(seen.map((c) => c.face?.name)).toEqual([...top5.slice(1), nth(top5, 0)].map((c) => c.face.name));
    // Ids are fresh after the card went back in; the look follows them.
    s = ok(s, { type: "move", cards: [nth(seen, 0).id], to: { zone: "hand" } }, 0);
    expect(nth(viewFor(s, 0).players, 0).library.seen).toHaveLength(4);
  });

  it("a search (look at all) shows the library sorted by name, never in library order", () => {
    const s = ok(table(2, 5), { type: "look", count: "all" }, 0);
    const lib = nth(viewFor(s, 0).players, 0).library;
    expect(lib.inOrder).toBe(false);
    const names = lib.seen.map((c) => c.face?.name ?? "");
    expect(names).toEqual([...names].sort());
    expect(names).toHaveLength(nth(s.players, 0).zones.library.length);
  });

  it("CR 708.5: a face-down permanent shows its face to its controller only", () => {
    let s = table(2);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield" }, faceDown: true }, 0);
    expect(nth(nth(viewFor(s, 0).players, 0).battlefield, 0).face).toEqual(c.face);
    expect(nth(viewFor(s, 1).players, 0).battlefield[0]).toMatchObject({ face: null, faceDown: true });
    expect(JSON.stringify(viewFor(s, 1))).not.toContain(c.face.oracleId);
  });

  it("views share nothing mutable with the state", () => {
    const s = ok(table(2), { type: "counter", target: { player: 0 }, kind: "poison", delta: 1 }, 0);
    const v = viewFor(s, 0);
    nth(v.players, 0).counters.poison = 99;
    const shownFace = nth(nth(v.players, 0).hand.cards, 0).face;
    if (shownFace) shownFace.name = "changed";
    expect(nth(s.players, 0).counters.poison).toBe(1);
    expect(nth(nth(s.players, 0).zones.hand, 0).face.name).not.toBe("changed");
  });
});
