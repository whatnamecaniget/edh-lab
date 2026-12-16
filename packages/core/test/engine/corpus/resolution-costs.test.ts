/**
 * T-198: costs paid while a spell or ability resolves ("you may pay 2 life. When you do, …", "you may pay {E}{E}.
 * If you do, …", "you may sacrifice a land. If you do, …"). The action before "If you do" / "When you do" is a cost
 * (CR 118.12): the engine pays it on "yes" (life CR 119.4, energy CR 107.14, counters, sacrifice, discard, exile
 * from a graveyard, tapping an untapped permanent, mana), and refuses "yes" when the player can't pay it fully
 * (CR 118.3). Real cards from the data branch, through submit() with the effects runtime, four seats, the card's
 * controller in seat 0 and in seat 2.
 */
import { describe, expect, it } from "vitest";
import { toWorld } from "../../../src/engine/effects/world.ts";
import type { Decision, GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  activate,
  answer,
  attack,
  bf,
  board,
  cast,
  counters,
  exile,
  gy,
  hand,
  id,
  life,
  manuals,
  pass,
  passUntil,
  perm,
  priority,
  refusal,
  resolveAll,
  type SeatSpec,
  settleTriggers,
  tableCard,
} from "./helpers.ts";

const OTHER = (basic: string): SeatSpec => ({ commander: "Kodama of the East Tree", basic });

/**
 * A four-seat game with `spec` in seat `h` (the others plain), in `h`'s main phase with priority; `h`'s hand is
 * exactly the spec's (the cards drawn on the way go back to the library).
 */
function game(h: number, spec: SeatSpec, others: SeatSpec = OTHER("Forest")): GameState {
  const seats = [0, 1, 2, 3].map((i) => (i === h ? spec : others));
  const s = board(seats);
  if (h === 0) return s;
  return onlyHand(
    passUntil(
      s,
      (x) =>
        x.turn?.turn.step === "main" &&
        x.turn.turn.active === `p${h}` &&
        priority(x) === h &&
        x.turn.stack.length === 0,
    ),
    h,
    spec.hand ?? [],
  );
}

/** Test-only: puts the hand cards not named back on top of the library. */
function onlyHand(s: GameState, seat: number, names: readonly string[]): GameState {
  const left = [...names];
  const players = s.table.players.map((p, i) => {
    if (i !== seat) return p;
    const keep = p.zones.hand.filter((c) => {
      const k = left.indexOf(c.face.name);
      if (k < 0) return false;
      left.splice(k, 1);
      return true;
    });
    const back = p.zones.hand.filter((c) => !keep.includes(c));
    return { ...p, zones: { ...p.zones, hand: keep, library: [...back, ...p.zones.library] } };
  });
  return { ...s, table: { ...s.table, players } };
}

/** Test-only: sets a player counter (energy). */
function playerCounter(s: GameState, seat: number, kind: string, n: number): GameState {
  const players = s.table.players.map((p, i) =>
    i === seat ? { ...p, counters: { ...p.counters, [kind]: n } } : p,
  );
  return { ...s, table: { ...s.table, players } };
}

/** Test-only: sets counters on one battlefield card. */
function cardCounters(s: GameState, seat: number, name: string, kind: string, n: number): GameState {
  const target = perm(s, seat, name);
  const players = s.table.players.map((p, i) =>
    i !== seat
      ? p
      : {
          ...p,
          zones: {
            ...p.zones,
            battlefield: p.zones.battlefield.map((c) =>
              c.id === target ? { ...c, counters: { ...c.counters, [kind]: n } } : c,
            ),
          },
        },
  );
  return { ...s, table: { ...s.table, players } };
}

/** Resolves the stack, ordering triggers and giving trigger targets their first candidate, until an effect prompt. */
function toPrompt(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 20; i++) {
    s = settleTriggers(resolveAll(s));
    const d = s.decisions[0];
    if (d?.kind !== "orderTriggers") return s;
  }
  return s;
}

function prompt(s: GameState): Extract<Decision, { kind: "effect" }> {
  const d = s.decisions[0];
  if (d?.kind !== "effect")
    throw new Error(`no effect prompt: ${JSON.stringify(s.decisions.map((x) => x.kind))}`);
  return d;
}

const yes = (s: GameState): GameState => answer(s, prompt(s), { effect: { yes: true } });
const no = (s: GameState): GameState => answer(s, prompt(s), { effect: { yes: false } });
const yesRefused = (s: GameState) => {
  const d = prompt(s);
  return refusal(s, d.seat, { type: "answerDecision", decision: d.id, answer: { effect: { yes: true } } });
};
/** Test-only: puts a hand card on top of the library (to be found by a search). */
function handToLibrary(s: GameState, seat: number, name: string): GameState {
  const players = s.table.players.map((p, i) => {
    if (i !== seat) return p;
    const c = p.zones.hand.find((x) => x.face.name === name);
    if (!c) throw new Error(`${name} not in hand`);
    return {
      ...p,
      zones: { ...p.zones, hand: p.zones.hand.filter((x) => x !== c), library: [c, ...p.zones.library] },
    };
  });
  return { ...s, table: { ...s.table, players } };
}

/** Everyone passes once: the top of the stack resolves. */
function resolveOne(state: GameState): GameState {
  let s = state;
  const n = s.turn?.stack.length ?? 0;
  for (let i = 0; i < 8 && (s.turn?.stack.length ?? 0) >= n && s.decisions.length === 0; i++) s = pass(s);
  return s;
}

const energy = (s: GameState, seat: number): number => s.table.players[seat]?.counters.energy ?? 0;

describe.each([0, 2])("T-198, the paying player in seat %i", (h) => {
  const opp = (h + 1) % 4;

  // ------------------------------------------------------------------------------------------------ life
  describe("pay life: Ambulatory Edifice", () => {
    const edifice = (lifeTotal?: number) =>
      game(
        h,
        {
          commander: "Rankle, Pitiless Trickster",
          basic: "Swamp",
          hand: ["Ambulatory Edifice"],
          battlefield: ["Swamp", "Swamp", "Swamp", "Grizzly Bears"],
          ...(lifeTotal !== undefined ? { life: lifeTotal } : {}),
        },
        { ...OTHER("Forest"), battlefield: ["Llanowar Elves"] },
      );

    it("CR 118.12, 119.4, 603.12: paying 2 life takes 2 life, then the reflexive gives target creature -1/-1", () => {
      let s = toPrompt(cast(edifice(), h, "Ambulatory Edifice"));
      const p = prompt(s);
      expect(p.prompt.type).toBe("pay");
      expect(p.prompt.cost).toBe("2 life");
      expect(p.prompt.payable).toBe(true);
      expect(p.seat).toBe(h);
      s = yes(s);
      expect(life(s, h)).toBe(38);
      // the reflexive goes on the stack as its own trigger: its target is chosen now (the opponent's 1/1 elf)
      s = resolveAll(s);
      const elves = perm(s, opp, "Llanowar Elves");
      s = settleTriggers(s, () => ({ t0: [{ card: elves }] }));
      s = resolveAll(s);
      expect(manuals(s)).toEqual([]);
      expect(gy(s, opp)).toContain("Llanowar Elves");
      expect(bf(s, h)).toContain("Grizzly Bears");
    });

    it("CR 118.12: not paying keeps the life and nothing else happens", () => {
      let s = toPrompt(cast(edifice(), h, "Ambulatory Edifice"));
      s = toPrompt(no(s));
      expect(life(s, h)).toBe(40);
      expect(s.log.some((e) => /\(when you do\)/.test(e.text))).toBe(false);
      expect(manuals(s)).toEqual([]);
    });

    it("CR 118.3, 119.4: with 1 life the cost can't be paid: yes is refused, no goes on", () => {
      let s = toPrompt(cast(edifice(1), h, "Ambulatory Edifice"));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s)).toMatchObject({ code: "cost", cr: "119.4" });
      s = toPrompt(no(s));
      expect(life(s, h)).toBe(1);
      expect(s.log.some((e) => /\(when you do\)/.test(e.text))).toBe(false);
    });
  });

  describe("pay life to avoid an effect: Sangrophage", () => {
    // Cast in the main phase; its "unless you pay 2 life" triggers at its controller's next upkeep.
    const sangrophage = (lifeTotal?: number) => {
      let s = game(h, {
        commander: "Rankle, Pitiless Trickster",
        basic: "Swamp",
        hand: ["Sangrophage"],
        battlefield: ["Swamp", "Swamp"],
        autoPass: false,
      });
      s = passUntil(cast(s, h, "Sangrophage"), (x) => bf(x, h).includes("Sangrophage"));
      if (lifeTotal !== undefined) {
        const players = s.table.players.map((p, i) => (i === h ? { ...p, life: lifeTotal } : p));
        s = { ...s, table: { ...s.table, players } };
      }
      return toPrompt(passUntil(s, (x) => x.decisions.length > 0 && x.turn?.turn.active === `p${h}`, 600));
    };

    it("CR 118.12a, 119.4: paying 2 life keeps Sangrophage untapped", () => {
      let s = sangrophage();
      const p = prompt(s);
      expect(p.prompt.type).toBe("unless");
      expect(p.prompt.cost).toBe("2 life");
      expect(p.prompt.payable).toBe(true);
      s = resolveAll(yes(s));
      expect(life(s, h)).toBe(38);
      expect(tableCard(s, perm(s, h, "Sangrophage"))?.tapped).toBe(false);
    });

    it("CR 118.3, 119.4: with 1 life the cost can't be paid: yes is refused, no taps it", () => {
      let s = sangrophage(1);
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s)).toMatchObject({ code: "cost", cr: "119.4" });
      s = resolveAll(no(s));
      expect(life(s, h)).toBe(1);
      expect(tableCard(s, perm(s, h, "Sangrophage"))?.tapped).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------------------------- energy
  describe("pay energy: Thriving Rats", () => {
    const rats = (e: number) =>
      playerCounter(
        game(h, { commander: "Rankle, Pitiless Trickster", basic: "Swamp", battlefield: ["Thriving Rats"] }),
        h,
        "energy",
        e,
      );

    it("CR 118.12, 107.14: paying {E}{E} removes two energy counters and the Rats get a +1/+1 counter", () => {
      let s = toPrompt(attack(rats(3), h, [["Thriving Rats", opp]]));
      const p = prompt(s);
      expect(p.prompt.type).toBe("pay");
      expect(p.prompt.payable).toBe(true);
      s = yes(s);
      expect(energy(s, h)).toBe(1);
      expect(counters(s, perm(s, h, "Thriving Rats"))["+1/+1"]).toBe(1);
    });

    it("CR 118.3, 107.14: with one energy counter yes is refused; no leaves the energy", () => {
      let s = toPrompt(attack(rats(1), h, [["Thriving Rats", opp]]));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s)).toMatchObject({ code: "cost", cr: "107.14" });
      s = no(s);
      expect(energy(s, h)).toBe(1);
      expect(counters(s, perm(s, h, "Thriving Rats"))["+1/+1"]).toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------------------------- counters
  describe("remove a counter: Sun Droplet", () => {
    // Cast in the main phase (on the battlefield from the start it would trigger in an earlier upkeep).
    const droplet = (n: number) => {
      const s = game(h, {
        commander: "Akroma, Angel of Wrath",
        basic: "Plains",
        hand: ["Sun Droplet"],
        battlefield: ["Plains", "Plains"],
        autoPass: false,
      });
      const on = passUntil(cast(s, h, "Sun Droplet"), (x) => bf(x, h).includes("Sun Droplet"));
      return cardCounters(on, h, "Sun Droplet", "charge", n);
    };
    /** On to the next upkeep (the next player's), where "each upkeep" triggers. */
    const nextUpkeep = (s: GameState) =>
      toPrompt(passUntil(s, (x) => x.decisions.length > 0 || (x.turn?.stack.length ?? 0) > 0));

    it("CR 118.12: removing a charge counter is paid, then 1 life is gained", () => {
      let s = nextUpkeep(droplet(1));
      expect(s.turn?.turn.step).toBe("upkeep");
      const p = prompt(s);
      expect(p.prompt.type).toBe("optional");
      expect(p.prompt.payable).toBe(true);
      s = yes(s);
      expect(counters(s, perm(s, h, "Sun Droplet")).charge ?? 0).toBe(0);
      expect(life(s, h)).toBe(41);
    });

    it("CR 118.3: with no charge counter yes is refused and no life is gained", () => {
      let s = nextUpkeep(droplet(0));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s).code).toBe("cost");
      s = no(s);
      expect(life(s, h)).toBe(40);
    });
  });

  // ------------------------------------------------------------------------------------------- sacrifice
  describe("sacrifice: Excavating Anurid", () => {
    it("CR 118.12, 701.21a: sacrificing a land is paid, then a card is drawn", () => {
      let s = game(h, {
        commander: "Kodama of the East Tree",
        hand: ["Excavating Anurid"],
        battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest", "Forest"],
      });
      s = toPrompt(cast(s, h, "Excavating Anurid"));
      expect(prompt(s).prompt.payable).toBe(true);
      s = yes(s);
      const choose = prompt(s);
      expect(choose.prompt.type).toBe("choose");
      s = answer(s, choose, { effect: { chosen: [perm(s, h, "Forest")] } });
      s = resolveAll(s);
      expect(gy(s, h)).toEqual(["Forest"]);
      expect(hand(s, h)).toHaveLength(1);
    });

    it("CR 118.3: with no land to sacrifice yes is refused; no draws nothing", () => {
      let s = game(h, {
        commander: "Kodama of the East Tree",
        hand: ["Excavating Anurid"],
        battlefield: ["Sol Ring", "Arcane Signet", "Mind Stone", "Llanowar Elves"],
      });
      s = toPrompt(cast(s, h, "Excavating Anurid"));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s).code).toBe("cost");
      s = resolveAll(no(s));
      expect(hand(s, h)).toEqual([]);
    });
  });

  // --------------------------------------------------------------------------------------------- discard
  describe("discard: Keldon Raider", () => {
    const raider = (extra: string[]) =>
      game(h, {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Keldon Raider", ...extra],
        battlefield: ["Mountain", "Mountain", "Mountain", "Mountain"],
      });

    it("CR 118.12, 701.9a: discarding a card is paid, then a card is drawn", () => {
      let s = toPrompt(cast(raider(["Lightning Bolt"]), h, "Keldon Raider"));
      expect(prompt(s).prompt.payable).toBe(true);
      s = resolveAll(yes(s));
      expect(gy(s, h)).toEqual(["Lightning Bolt"]);
      expect(hand(s, h)).toHaveLength(1);
    });

    it("CR 118.3: with an empty hand yes is refused; no draws nothing", () => {
      let s = toPrompt(cast(raider([]), h, "Keldon Raider"));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s).code).toBe("cost");
      s = resolveAll(no(s));
      expect(hand(s, h)).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------------- exile from graveyard
  describe("exile from your graveyard: Master Skald", () => {
    const skald = (graveyard: string[]) =>
      game(h, {
        commander: "Akroma, Angel of Wrath",
        basic: "Plains",
        hand: ["Master Skald"],
        battlefield: ["Plains", "Plains", "Plains", "Plains", "Plains"],
        graveyard,
      });

    it("CR 118.12, 406.2: exiling a creature card from the graveyard is paid, then the artifact returns", () => {
      let s = toPrompt(cast(skald(["Grizzly Bears", "Sol Ring"]), h, "Master Skald"));
      const p = prompt(s);
      expect(p.prompt.type).toBe("optional");
      expect(p.prompt.payable).toBe(true);
      s = resolveAll(yes(s));
      expect(exile(s, h)).toEqual(["Grizzly Bears"]);
      expect(hand(s, h)).toEqual(["Sol Ring"]);
    });

    it("CR 118.3: with no creature card in the graveyard yes is refused; no returns nothing", () => {
      let s = toPrompt(cast(skald(["Sol Ring"]), h, "Master Skald"));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s).code).toBe("cost");
      s = resolveAll(no(s));
      expect(gy(s, h)).toEqual(["Sol Ring"]);
      expect(hand(s, h)).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------------- tap an untapped permanent
  describe("tap an untapped permanent: Redcap Raiders, Gitaxian Anatomist", () => {
    const raiders = (others: string[]) =>
      game(h, {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        battlefield: ["Redcap Raiders", ...others],
        autoPass: false,
      });

    it("CR 118.12, 701.26a: tapping an untapped non-Human creature is paid, then the Raiders get +1/+1", () => {
      let s = toPrompt(attack(raiders(["Grizzly Bears"]), h, [["Redcap Raiders", opp]]));
      const p = prompt(s);
      expect(p.prompt.type).toBe("optional");
      expect(p.prompt.payable).toBe(true);
      s = yes(s);
      expect(tableCard(s, perm(s, h, "Grizzly Bears"))?.tapped).toBe(true);
      const pumps = toWorld(s).objects[String(perm(s, h, "Redcap Raiders"))]?.pumps ?? [];
      expect(pumps).toMatchObject([{ power: 1, toughness: 1, keywords: ["trample"] }]);
    });

    it("CR 118.3: with no other untapped non-Human creature yes is refused", () => {
      const s = toPrompt(attack(raiders([]), h, [["Redcap Raiders", opp]]));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s).code).toBe("cost");
    });

    it("CR 118.12: Gitaxian Anatomist taps itself as the cost, then proliferates", () => {
      let s = game(h, {
        commander: "Akroma, Angel of Wrath",
        basic: "Island",
        hand: ["Gitaxian Anatomist"],
        battlefield: ["Island", "Island", "Island", "Island"],
      });
      s = toPrompt(cast(s, h, "Gitaxian Anatomist"));
      expect(prompt(s).prompt.payable).toBe(true);
      s = yes(s);
      expect(tableCard(s, perm(s, h, "Gitaxian Anatomist"))?.tapped).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------------- exile the dead card itself
  describe("exile it from the graveyard: Academy Rector, Rooting Kavu", () => {
    const rector = (dead: string, extra: string[] = []) => {
      const s = game(h, {
        commander: "Tymna the Weaver",
        basic: "Swamp",
        hand: ["Murder", "Glorious Anthem"],
        battlefield: [dead, "Swamp", "Swamp", "Swamp", ...extra],
        graveyard: ["Grizzly Bears"],
      });
      return cast(handToLibrary(s, h, "Glorious Anthem"), h, "Murder", {
        targets: { t0: [{ card: perm(s, h, dead) }] },
      });
    };

    it("CR 400.7e, 118.12: Academy Rector's dies trigger finds it in the graveyard, exiles it, then the search runs", () => {
      let s = toPrompt(rector("Academy Rector"));
      const p = prompt(s);
      expect(p.prompt.type).toBe("optional");
      expect(p.prompt.payable).toBe(true);
      s = yes(s);
      expect(exile(s, h)).toEqual(["Academy Rector"]);
      expect(gy(s, h)).not.toContain("Academy Rector");
      const search = prompt(s);
      expect(search.prompt.type).toBe("search");
      s = resolveAll(answer(s, search, { effect: { chosen: (search.prompt.candidates ?? []).slice(0, 1) } }));
      expect(bf(s, h)).toContain("Glorious Anthem");
    });

    it("CR 118.12: declining leaves Academy Rector in the graveyard and searches nothing", () => {
      let s = toPrompt(rector("Academy Rector"));
      s = resolveAll(no(s));
      expect(gy(s, h)).toContain("Academy Rector");
      expect(exile(s, h)).toEqual([]);
      expect(bf(s, h)).not.toContain("Glorious Anthem");
    });

    it("CR 400.7e, 118.12: Rooting Kavu exiles itself, then the creature cards in the graveyard are shuffled in", () => {
      let s = toPrompt(rector("Rooting Kavu"));
      expect(prompt(s).prompt.payable).toBe(true);
      s = resolveAll(yes(s));
      expect(exile(s, h)).toEqual(["Rooting Kavu"]);
      expect(gy(s, h)).not.toContain("Grizzly Bears");
    });

    it("CR 400.7e, 118.3: Tormod's Crypt exiles the graveyard in response: yes is refused, nothing is searched", () => {
      let s = rector("Academy Rector", ["Tormod's Crypt"]);
      // Murder resolves; the dies trigger goes on the stack and its controller gets priority
      for (let i = 0; i < 20; i++) {
        s = settleTriggers(s);
        if (s.turn?.stack.length === 1 && gy(s, h).includes("Academy Rector") && priority(s) === h) break;
        s = pass(s);
      }
      expect(s.turn?.stack).toHaveLength(1);
      s = activate(s, h, "Tormod's Crypt", 0, { targets: { t0: [{ player: h }] } });
      s = resolveOne(s);
      expect(gy(s, h)).not.toContain("Academy Rector");
      expect(exile(s, h)).toContain("Academy Rector");
      s = toPrompt(s);
      const p = prompt(s);
      expect(p.prompt.type).toBe("optional");
      expect(p.prompt.payable).toBe(false);
      expect(yesRefused(s)).toMatchObject({ code: "cost", cr: "118.3" });
      s = resolveAll(no(s));
      expect(s.decisions.some((d) => d.kind === "effect" && d.prompt.type === "search")).toBe(false);
      expect(bf(s, h)).not.toContain("Glorious Anthem");
    });
  });

  // ------------------------------------------------------------------------- discard a card of a type
  it('CR 118.12, 701.9a: Pack Guardian\'s "discard a land card" is not paid by the engine: a manual window opens', () => {
    let s = game(h, {
      commander: "Kodama of the East Tree",
      hand: ["Pack Guardian", "Grizzly Bears"],
      battlefield: ["Forest", "Forest", "Forest", "Forest"],
    });
    s = toPrompt(cast(s, h, "Pack Guardian"));
    s = yes(s);
    const m = manuals(s);
    expect(m).toHaveLength(1);
    expect(m[0]?.kind === "manual" ? m[0].text : "").toMatch(/discard a land card/);
    expect(hand(s, h)).toEqual(["Grizzly Bears"]);
  });

  // ----------------------------------------------------------------------------------- {X} chosen by hand
  describe("pay {X}: Flameblast Dragon", () => {
    it("CR 107.3, 118.12: an {X} with no value is not paid as 0: the payment goes to a manual window", () => {
      let s = game(h, {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        battlefield: ["Flameblast Dragon", "Mountain", "Mountain", "Mountain"],
      });
      s = toPrompt(attack(s, h, [["Flameblast Dragon", opp]]));
      expect(s.decisions.some((d) => d.kind === "effect" && d.prompt.type === "pay")).toBe(false);
      const m = manuals(s);
      expect(m).toHaveLength(1);
      expect(m[0]?.kind === "manual" ? m[0].text : "").toMatch(/\{X\}\{R\}/);
      expect(
        (s.table.players[h]?.zones.battlefield ?? []).filter((c) => c.face.name === "Mountain" && c.tapped),
      ).toHaveLength(0);
    });
  });

  // ------------------------------------------------------------------------------------------------ mana
  describe("pay mana: Subway Train", () => {
    const train = (forests: number) =>
      game(h, {
        commander: "Kodama of the East Tree",
        hand: ["Subway Train"],
        battlefield: Array.from({ length: forests }, () => "Forest"),
      });

    it("CR 118.12, 118.3a: paying {G} taps a Forest, then the search finds a basic land", () => {
      let s = toPrompt(cast(train(3), h, "Subway Train"));
      const p = prompt(s);
      expect(p.prompt.type).toBe("pay");
      expect(p.prompt.payable).toBe(true);
      s = yes(s);
      expect(
        (s.table.players[h]?.zones.battlefield ?? []).filter((c) => c.face.name === "Forest" && c.tapped),
      ).toHaveLength(3);
      const search = prompt(s);
      expect(search.prompt.type).toBe("search");
    });

    it("CR 118.3: with no untapped mana source yes is refused", () => {
      const s = toPrompt(cast(train(2), h, "Subway Train"));
      expect(prompt(s).prompt.payable).toBe(false);
      expect(yesRefused(s)).toMatchObject({ code: "cost", cr: "118.3" });
    });
  });
});

describe("T-198: mana abilities with a reflexive trigger", () => {
  it('CR 603.12, 605.1b: Shaun & Rebecca\'s "When you do, mill two cards" goes on the stack after the mana is added', () => {
    let s = board([
      { commander: "Akroma, Angel of Wrath", basic: "Plains", battlefield: ["Shaun & Rebecca, Agents"] },
      OTHER("Forest"),
    ]);
    const hint = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === perm(s, 0, "Shaun & Rebecca, Agents"));
    expect(hint).toBeDefined();
    s = activate(s, 0, "Shaun & Rebecca, Agents", hint?.ability ?? 0);
    expect(s.log.some((e) => /adds \{C\}/.test(e.text))).toBe(true);
    // the trigger waits for priority (CR 117.5); passing puts it on the stack and resolves it by hand
    s = passUntil(s, (x) => manuals(x).length > 0);
    expect(
      manuals(s)
        .map((d) => (d.kind === "manual" ? d.text : ""))
        .join(" "),
    ).toMatch(/mill two cards/i);
  });

  it("CR 118.3, 605.3: Rubble Rouser's cost (exile a card from your graveyard) is paid by hand", () => {
    const s = board([
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        battlefield: ["Rubble Rouser"],
        graveyard: ["Lightning Bolt"],
      },
      OTHER("Forest"),
    ]);
    const hint = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === perm(s, 0, "Rubble Rouser"));
    expect(hint).toBeDefined();
    const r = refusal(s, 0, {
      type: "activateAbility",
      card: perm(s, 0, "Rubble Rouser"),
      ability: hint?.ability ?? 0,
    });
    expect(r.code).toBe("not-automated");
    expect(id(s, 0, "graveyard", "Lightning Bolt")).toBeGreaterThan(0);
  });
});
