import { describe, expect, it } from "vitest";
import {
  applySetupAction,
  createSetup,
  detectPregameHook,
  type GameSetup,
  mulliganAlternatives,
  pregameOptions,
  type SetupAction,
  setupActor,
} from "../../../src/rules/setup/index.ts";
import { card, leg } from "../../fixtures/cards.ts";
import { deckOf, def, pod } from "./helpers.ts";

const must = (state: GameSetup, action: SetupAction): GameSetup => {
  const r = applySetupAction(state, action);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

const leyline = card({
  name: "Leyline of Sanctity",
  mv: 4,
  mc: "{2}{W}{W}",
  type: "Enchantment",
  text: "If this card is in your opening hand, you may begin the game with it on the battlefield.\nYou have hexproof.",
  ci: "W",
  leg: leg(["commander"]),
});
const caverns = card({
  name: "Gemstone Caverns",
  mv: 0,
  type: "Legendary Land",
  text: "If this card is in your opening hand and you're not the starting player, you may begin the game with this card on the battlefield with a luck counter on it. If you do, exile a card from your hand.\n{T}: Add {C}. If this card has a luck counter on it, instead add one mana of any color.",
  ci: "",
  leg: leg(["commander"]),
});
const chancellor = card({
  name: "Chancellor of the Annex",
  mv: 7,
  mc: "{5}{W}{W}",
  type: "Creature — Phyrexian Angel",
  text: "Flying\nYou may reveal this card from your opening hand. If you do, when each opponent casts their first spell of the game, counter that spell unless its controller pays {1}.",
  ci: "W",
  leg: leg(["commander"]),
});

describe("pregame hooks (CR 103.6)", () => {
  it("CR 103.6: Leyline text is detected as begin-on-battlefield", () => {
    expect(detectPregameHook(leyline)?.kind).toBe("begin_on_battlefield");
  });

  it("CR 103.6: Gemstone Caverns needs a non-starting player, a luck counter and one exiled card", () => {
    expect(detectPregameHook(caverns)).toMatchObject({
      kind: "begin_on_battlefield",
      notStartingPlayer: true,
      exileFromHand: 1,
      counters: { luck: 1 },
    });
  });

  it("CR 103.6: a Chancellor is a reveal, and a card without opening-hand text has no hook", () => {
    expect(detectPregameHook(chancellor)?.kind).toBe("reveal_opening_hand");
    expect(
      detectPregameHook(card({ name: "Bear", mv: 2, type: "Creature", text: "", ci: "", leg: leg([]) })),
    ).toBeNull();
  });

  /** Seat 0 holds a Leyline and a Caverns in the opening hand (library is rebuilt around known ids). */
  function withHand(startingSeat: number): GameSetup {
    const seats = pod(["A", "B", "C", "D"]).map((s, i) =>
      i === 0 ? { ...s, deck: deckOf(s.deck.commanders, [leyline, caverns, chancellor], 1) } : s,
    );
    // Try seeds until seat 0 opens with all three, which keeps the test seed-based and honest.
    for (let seed = 0; seed < 20000; seed++) {
      const res = createSetup(seats, { seed, startingSeat, skipDeckValidation: true });
      if (!res.ok) throw new Error("setup");
      const names = def(res.state.players[0]).hand.map((c) => c.name);
      if (
        ["Leyline of Sanctity", "Gemstone Caverns", "Chancellor of the Annex"].every((n) => names.includes(n))
      ) {
        let s = res.state;
        for (const seat of s.turnOrder) s = must(s, { type: "keep", seat });
        return s;
      }
    }
    throw new Error("no seed found");
  }

  it("CR 103.6: players with an opening-hand ability get a pregame step after the mulligans", () => {
    const s = withHand(1);
    expect(s.phase).toBe("pregame");
    expect(s.pregameQueue).toEqual([0]);
    expect(
      pregameOptions(s, 0)
        .map((o) => o.name)
        .sort(),
    ).toEqual(["Chancellor of the Annex", "Gemstone Caverns", "Leyline of Sanctity"]);
  });

  it("CR 103.6: a Leyline begins the game on the battlefield; a pass leaves the hand alone", () => {
    const s = withHand(1);
    const ley = def(pregameOptions(s, 0).find((o) => o.name === "Leyline of Sanctity"));
    const t = must(s, { type: "pregame", seat: 0, play: [{ cardId: ley.cardId }] });
    expect(t.players[0]?.battlefield.map((c) => c.name)).toEqual(["Leyline of Sanctity"]);
    expect(t.players[0]?.hand.some((c) => c.id === ley.cardId)).toBe(false);
    expect(t.phase).toBe("ready");
    const p = must(s, { type: "pregame", seat: 0, play: [] });
    expect(p.players[0]?.battlefield).toHaveLength(0);
    expect(p.phase).toBe("ready");
  });

  it("CR 103.6: Gemstone Caverns exiles a card from hand and is unavailable to the starting player", () => {
    const s = withHand(1);
    const cav = def(pregameOptions(s, 0).find((o) => o.name === "Gemstone Caverns"));
    const victim = def(def(s.players[0]).hand.find((c) => c.id !== cav.cardId));
    expect(applySetupAction(s, { type: "pregame", seat: 0, play: [{ cardId: cav.cardId }] }).ok).toBe(false);
    const t = must(s, { type: "pregame", seat: 0, play: [{ cardId: cav.cardId, exile: [victim.id] }] });
    expect(t.players[0]?.battlefield.map((c) => c.name)).toEqual(["Gemstone Caverns"]);
    expect(t.players[0]?.exile.map((c) => c.id)).toEqual([victim.id]);
    const starter = withHand(0);
    expect(pregameOptions(starter, 0).map((o) => o.name)).not.toContain("Gemstone Caverns");
  });

  it("CR 103.6: revealing a Chancellor keeps it in hand and records the reveal", () => {
    const s = withHand(1);
    const ch = def(pregameOptions(s, 0).find((o) => o.name === "Chancellor of the Annex"));
    const t = must(s, { type: "pregame", seat: 0, play: [{ cardId: ch.cardId }] });
    expect(t.players[0]?.revealed).toEqual([ch.cardId]);
    expect(t.players[0]?.hand.some((c) => c.id === ch.cardId)).toBe(true);
  });

  it("CR 103.6: pregame actions go in turn order starting with the starting player", () => {
    const seats = pod(["A", "B", "C", "D"]).map((s, i) => ({
      ...s,
      deck: deckOf(s.deck.commanders, i === 0 || i === 2 ? [leyline] : [], i + 1),
    }));
    for (let seed = 0; seed < 5000; seed++) {
      const res = createSetup(seats, { seed, startingSeat: 3, skipDeckValidation: true });
      if (!res.ok) throw new Error("setup");
      let s = res.state;
      if (
        !(
          def(s.players[0]).hand.some((c) => c.name === leyline.name) &&
          def(s.players[2]).hand.some((c) => c.name === leyline.name)
        )
      )
        continue;
      for (const seat of s.turnOrder) s = must(s, { type: "keep", seat });
      expect(s.pregameQueue).toEqual([0, 2]);
      expect(setupActor(s)).toBe(0);
      expect(applySetupAction(s, { type: "pregame", seat: 2, play: [] }).ok).toBe(false);
      return;
    }
    throw new Error("no seed found");
  });

  it("detects a mulligan alternative (Serum Powder) as manual, not a pregame action", () => {
    const powder = card({
      name: "Serum Powder",
      mv: 3,
      mc: "{3}",
      type: "Artifact",
      text: "{T}: Add {C}.\nAny time you could mulligan and Serum Powder is in your hand, you may exile all the cards from your hand, then draw that many cards.",
      ci: "",
      leg: leg(["commander"]),
    });
    expect(detectPregameHook(powder)?.kind).toBe("mulligan_alternative");
    const seats = pod(["A", "B"]).map((s, i) =>
      i === 0 ? { ...s, deck: deckOf(s.deck.commanders, [powder], 1) } : s,
    );
    for (let seed = 0; seed < 5000; seed++) {
      const res = createSetup(seats, { seed, skipDeckValidation: true });
      if (!res.ok) throw new Error("setup");
      if (def(res.state.players[0]).hand.some((c) => c.name === "Serum Powder")) {
        expect(mulliganAlternatives(res.state, 0)).toHaveLength(1);
        expect(pregameOptions(res.state, 0)).toHaveLength(0);
        return;
      }
    }
    throw new Error("no seed found");
  });
});

describe("Gemstone Caverns after the starting player concedes", () => {
  it("CR 103.6: the new starting player cannot begin with Gemstone Caverns on the battlefield", () => {
    const seats = pod(["A", "B", "C", "D"]).map((s, i) =>
      i === 2 ? { ...s, deck: deckOf(s.deck.commanders, [caverns], 1) } : s,
    );
    for (let seed = 0; seed < 5000; seed++) {
      const res = createSetup(seats, { seed, startingSeat: 1, skipDeckValidation: true });
      if (!res.ok) throw new Error("setup");
      if (!def(res.state.players[2]).hand.some((c) => c.name === caverns.name)) continue;
      // Without the concession seat 2 is not the starting player and may use it.
      let keep = res.state;
      for (const seat of keep.turnOrder) keep = must(keep, { type: "keep", seat });
      expect(pregameOptions(keep, 2).map((o) => o.name)).toContain(caverns.name);
      // Seat 1 concedes first: seat 2 becomes the starting player and loses the option.
      let s = must(res.state, { type: "concede", seat: 1 });
      expect(s.startingSeat).toBe(2);
      for (const seat of s.turnOrder) s = must(s, { type: "keep", seat });
      expect(pregameOptions(s, 2).map((o) => o.name)).not.toContain(caverns.name);
      return;
    }
    throw new Error("no seed found");
  });
});

describe("conceding and leaving (CR 104.3a, 800.4)", () => {
  const start = (): GameSetup => {
    const r = createSetup(pod(), { seed: 12, startingSeat: 0 });
    if (!r.ok) throw new Error("setup");
    return r.state;
  };

  it("CR 104.3a: a player who concedes is out, and the mulligan queue skips them", () => {
    let s = start();
    s = must(s, { type: "concede", seat: 0 });
    expect(s.players[0]?.status).toBe("conceded");
    expect(setupActor(s)).toBe(1);
    expect(s.events.at(-1)).toEqual({ type: "concede", seat: 0 });
    expect(applySetupAction(s, { type: "keep", seat: 0 }).ok).toBe(false);
  });

  it("CR 800.4a: a player who leaves takes all their cards with them", () => {
    const s = must(start(), { type: "leave", seat: 2 });
    const p = def(s.players[2]);
    expect(p.status).toBe("left");
    expect([p.hand, p.library, p.command, p.battlefield]).toEqual([[], [], [], []]);
  });

  it("CR 103.5: a player who concedes mid-round does not stall the round for the others", () => {
    let s = start();
    s = must(s, { type: "keep", seat: 0 });
    s = must(s, { type: "mulligan", seat: 1 });
    s = must(s, { type: "concede", seat: 2 });
    s = must(s, { type: "keep", seat: 3 });
    expect(s.mulligan.round).toBe(2);
    expect(s.mulligan.queue).toEqual([1]);
    expect(s.players[1]?.hand).toHaveLength(7);
  });

  it("CR 104.2a: when only one player is left they win and setup ends", () => {
    let s = start();
    for (const seat of [0, 1, 2]) s = must(s, { type: "concede", seat });
    expect(s.phase).toBe("ended");
    expect(s.winner).toBe(3);
    expect(applySetupAction(s, { type: "keep", seat: 3 }).ok).toBe(false);
  });

  it("CR 104.3a: conceding twice is refused", () => {
    const s = must(start(), { type: "concede", seat: 1 });
    expect(applySetupAction(s, { type: "concede", seat: 1 }).ok).toBe(false);
  });
});
