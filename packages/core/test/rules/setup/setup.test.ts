import { describe, expect, it } from "vitest";
import {
  createSetup,
  type GameSetup,
  restartSetup,
  validateSetupDeck,
} from "../../../src/rules/setup/index.ts";
import * as F from "../../fixtures/cards.ts";
import { deckOf, def, filler, pod } from "./helpers.ts";

function make(seed = 7, names?: string[], startingSeat?: number): GameSetup {
  const res = createSetup(pod(names), startingSeat === undefined ? { seed } : { seed, startingSeat });
  if (!res.ok) throw new Error(JSON.stringify(res));
  return res.state;
}

describe("createSetup", () => {
  it("CR 103.5: each player draws a hand of seven", () => {
    const s = make();
    for (const p of s.players) expect(p.hand).toHaveLength(7);
  });

  it("CR 903.6: the commander starts in the command zone, not in the library", () => {
    const s = make();
    for (const p of s.players) {
      expect(p.command).toHaveLength(1);
      expect(p.library.length + p.hand.length).toBe(99);
      expect(p.library.some((c) => c.oid === p.command[0]?.oid)).toBe(false);
    }
  });

  it("CR 903.7: starting life is 40", () => {
    for (const p of make().players) expect(p.life).toBe(40);
  });

  it("CR 103.1: a chosen starting player goes first and turn order follows the seating", () => {
    const s = make(1, undefined, 2);
    expect(s.startingSeat).toBe(2);
    expect(s.turnOrder).toEqual([2, 3, 0, 1]);
    expect(s.events[0]).toEqual({ type: "starting_player", seat: 2, chosen: true });
  });

  it("CR 103.1: a random starting player is reproducible from the seed and varies across seeds", () => {
    expect(make(99).startingSeat).toBe(make(99).startingSeat);
    const seen = new Set(Array.from({ length: 40 }, (_, i) => make(i).startingSeat));
    expect(seen.size).toBe(4);
  });

  it("CR 103.3 (library shuffled): same seed gives identical libraries, a new seed a different order", () => {
    const a = make(5);
    expect(a.players[0]?.library).toEqual(make(5).players[0]?.library);
    expect(a.players[0]?.library.map((c) => c.id)).not.toEqual(make(6).players[0]?.library.map((c) => c.id));
  });

  it("CR 103.3: players' libraries are shuffled independently of each other", () => {
    const s = make(5);
    const order = (i: number) => s.players[i]?.library.map((c) => Number(c.id.split(".")[1]));
    expect(order(0)).not.toEqual(order(1));
  });

  it("CR 103.8a (two-player only): the starting player skips the first draw only in a two-player game", () => {
    expect(make(1, ["A", "B"]).startingPlayerSkipsFirstDraw).toBe(true);
    expect(make(1).startingPlayerSkipsFirstDraw).toBe(false);
  });

  it("CR 702.124h: partner commanders both go to the command zone with the partner role", () => {
    const res = createSetup(
      [{ id: "a", name: "A", deck: deckOf([F.thrasios, F.tymna]) }, ...pod(["B"]).slice(0, 1)],
      { seed: 3 },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const p = res.state.players[0];
    expect(p?.command.map((c) => c.role)).toEqual(["partner", "partner"]);
    expect(p?.pairing).toBe("partner");
    expect((p?.library.length ?? 0) + (p?.hand.length ?? 0)).toBe(98);
    expect(p?.colourIdentity).toBe("WUBG");
  });

  it("CR 702.124k: a Background is a separate command zone entry with the background role", () => {
    const res = createSetup(
      [{ id: "a", name: "A", deck: deckOf([F.wilson, F.raisedByGiants]) }, ...pod(["B"]).slice(0, 1)],
      { seed: 3 },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0]?.command.map((c) => c.role)).toEqual(["commander", "background"]);
  });

  it("CR 702.124m: a Doctor and their companion share the command zone", () => {
    const res = createSetup(
      [{ id: "a", name: "A", deck: deckOf([F.tenthDoctor, F.roseTyler]) }, ...pod(["B"]).slice(0, 1)],
      { seed: 3 },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0]?.command.map((c) => c.role)).toEqual(["commander", "doctors_companion"]);
    expect(res.state.players[0]?.pairing).toBe("doctor");
  });

  it("CR 702.139a: a companion stays outside the game, not in the library or command zone", () => {
    const deck = { ...deckOf([F.atraxa]), companion: F.keruga };
    const res = createSetup([{ id: "a", name: "A", deck }, ...pod(["B"]).slice(0, 1)], {
      seed: 3,
      skipDeckValidation: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const p = res.state.players[0];
    expect(p?.companion?.name).toBe(F.keruga.name);
    expect(p?.command).toHaveLength(1);
    expect((p?.library.length ?? 0) + (p?.hand.length ?? 0)).toBe(99);
  });

  it("CR 903.5a: a deck of the wrong size is refused before it joins", () => {
    const short = { commanders: [F.atraxa], cards: [{ card: filler(1), qty: 5 }] };
    const res = createSetup([{ id: "a", name: "A", deck: short }, ...pod(["B"])], { seed: 1 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.deckIssues[0]?.seat).toBe(0);
    expect(res.deckIssues[0]?.issues.some((i) => i.code === "DECK_SIZE")).toBe(true);
    expect(validateSetupDeck({ id: "a", name: "A", deck: short }).length).toBeGreaterThan(0);
  });

  it("CR 903.3: a deck without a legal commander is refused", () => {
    const bad = deckOf([F.birdsOfParadise]);
    const res = createSetup([{ id: "a", name: "A", deck: bad }, ...pod(["B"])], { seed: 1 });
    expect(res.ok).toBe(false);
  });

  it("rejects a one-player pod, duplicate ids and a starting seat outside the table", () => {
    expect(createSetup(pod(["A"]), { seed: 1 }).ok).toBe(false);
    const dup = pod(["A", "B"]).map((s) => ({ ...s, id: "x" }));
    expect(createSetup(dup, { seed: 1 }).ok).toBe(false);
    expect(createSetup(pod(["A", "B"]), { seed: 1, startingSeat: 5 }).ok).toBe(false);
  });

  it("the state survives a JSON round trip (relay and IndexedDB)", () => {
    const s = make();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe("restartSetup", () => {
  const ok = (r: ReturnType<typeof restartSetup>): GameSetup => {
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };

  it("restarts with the same pod and decks, a new seed and a fresh deal", () => {
    const s = make(11);
    const r = ok(restartSetup(s));
    expect(r.gameNumber).toBe(2);
    expect(r.seed).not.toBe(s.seed);
    expect(r.players.map((p) => p.name)).toEqual(s.players.map((p) => p.name));
    for (const p of r.players) {
      expect(p.hand).toHaveLength(7);
      expect(p.life).toBe(40);
      expect(p.mulligans).toBe(0);
    }
    expect(r.phase).toBe("mulligan");
    expect(ok(restartSetup(s))).toEqual(r);
  });

  it("brings back a player who conceded and lets the caller pick the starting seat", () => {
    const gone = JSON.parse(JSON.stringify(make(11))) as GameSetup;
    gone.players[1] = { ...def(gone.players[1]), status: "conceded" };
    const r = ok(restartSetup(gone, { seed: 5, startingSeat: 3 }));
    expect(r.players[1]?.status).toBe("active");
    expect(r.startingSeat).toBe(3);
    expect(r.seed).toBe(5);
  });

  it("refuses a starting seat outside the table, like createSetup", () => {
    const s = make(11);
    for (const startingSeat of [4, -1, 1.5, Number.NaN]) {
      expect(restartSetup(s, { startingSeat }).ok).toBe(false);
    }
  });
});
