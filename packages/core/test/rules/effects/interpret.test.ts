import { describe, expect, it } from "vitest";
import {
  type Answer,
  applyEffect,
  canActivate,
  type Effect,
  type EffectContext,
  type EffectResult,
  type EffectWorld,
  endTurnCleanup,
  newCtx,
  parseCard,
  parseEffect,
  powerOf,
  resolveAbility,
  resolveDecision,
  type WObject,
  type WPlayer,
} from "../../../src/rules/effects/index.ts";

/** Four-player pod: p1 (active) … p4, 40 life, each with a 10-card library L<p>-0 … L<p>-9 (top first). */
function pod(objects: WObject[] = []): EffectWorld {
  const players: WPlayer[] = [];
  const all: Record<string, WObject> = {};
  for (const p of ["p1", "p2", "p3", "p4"]) {
    const library: string[] = [];
    for (let i = 0; i < 10; i++) {
      const id = `L${p}-${i}`;
      library.push(id);
      all[id] = card(id, p, {
        zone: "library",
        types: i % 2 === 0 ? ["Land"] : ["Creature"],
        subtypes: i % 2 === 0 ? ["Forest"] : ["Elf"],
        supertypes: i % 2 === 0 ? ["Basic"] : [],
      });
    }
    players.push({
      id: p,
      life: 40,
      counters: {},
      library,
      hand: [],
      graveyard: [],
      exile: [],
      manaPool: "",
      commanderIdentity: "WUBG",
    });
  }
  const battlefield: string[] = [];
  for (const o of objects) {
    all[o.id] = o;
    if (o.zone === "battlefield") battlefield.push(o.id);
    const owner = players.find((x) => x.id === o.owner) as WPlayer & { hand: string[]; graveyard: string[] };
    if (o.zone === "hand") owner.hand.push(o.id);
    if (o.zone === "graveyard") owner.graveyard.push(o.id);
  }
  return {
    players,
    objects: all,
    battlefield,
    stack: objects.filter((o) => o.zone === "stack").map((o) => o.id),
    activePlayer: "p1",
    nextId: 1,
  };
}

function card(id: string, owner: string, over: Partial<WObject> = {}): WObject {
  return {
    id,
    name: id,
    owner,
    controller: owner,
    zone: "battlefield",
    types: ["Creature"],
    subtypes: [],
    supertypes: [],
    colours: "G",
    manaCost: "{1}{G}",
    mv: 2,
    power: 2,
    toughness: 2,
    keywords: [],
    tapped: false,
    damage: 0,
    counters: {},
    token: false,
    commander: false,
    ...over,
  };
}

const ctx = (over: Partial<EffectContext> = {}): EffectContext => ({
  controller: "p1",
  source: "src",
  ...over,
});
const eff = (text: string): Effect => parseEffect(text, newCtx({ kind: "Self" }));
const life = (r: EffectResult, p: string) => r.world.players.find((x) => x.id === p)?.life;
const playerOf = (r: EffectResult, p: string) => r.world.players.find((x) => x.id === p) as WPlayer;
/** The card's base id: zone changes give a new id "base#n" (CR 400.7). */
const base = (id: string) => id.split("#")[0] as string;
/** The current object for a card, wherever it went. */
const find = (w: EffectWorld, card: string): WObject | undefined =>
  Object.values(w.objects).find((o) => base(o.id) === card);
const src = card("src", "p1", {
  types: ["Instant"],
  zone: "stack",
  power: undefined,
  toughness: undefined,
  colours: "R",
});

describe("damage (CR 120.3)", () => {
  it("CR 120.3a: damage to a player without infect is life loss", () => {
    const r = applyEffect(
      pod([src]),
      eff("~ deals 3 damage to any target."),
      ctx({ targets: { 0: ["p2"] } }),
    );
    expect(life(r, "p2")).toBe(37);
    expect(r.events).toContainEqual({ kind: "Damage", source: "src", to: "p2", amount: 3, combat: false });
  });

  it("CR 120.3e: damage to a creature is marked, not toughness loss", () => {
    const r = applyEffect(
      pod([src, card("bear", "p2")]),
      eff("~ deals 1 damage to target creature."),
      ctx({ targets: { 0: ["bear"] } }),
    );
    expect(find(r.world, "bear")?.damage).toBe(1);
  });

  it("CR 120.3c: damage to a planeswalker removes loyalty counters", () => {
    const pw = card("pw", "p3", {
      types: ["Planeswalker"],
      counters: { loyalty: 5 },
      power: undefined,
      toughness: undefined,
    });
    const r = applyEffect(
      pod([src, pw]),
      eff("~ deals 3 damage to any target."),
      ctx({ targets: { 0: ["pw"] } }),
    );
    expect(find(r.world, "pw")?.counters.loyalty).toBe(2);
  });

  it("CR 120.3b / 120.3d: infect gives poison to players and -1/-1 counters to creatures", () => {
    const s = card("src", "p1", { keywords: ["infect"] });
    const r = applyEffect(
      pod([s, card("bear", "p2")]),
      eff("~ deals 2 damage to each opponent and each creature."),
      ctx(),
    );
    for (const p of ["p2", "p3", "p4"]) expect(playerOf(r, p).counters.poison).toBe(2);
    expect(life(r, "p2")).toBe(40);
    expect(find(r.world, "bear")?.counters["-1/-1"]).toBe(2);
  });

  it("CR 702.15b: lifelink damage gains its controller life", () => {
    const s = card("src", "p1", { keywords: ["lifelink"] });
    const r = applyEffect(pod([s]), eff("~ deals 2 damage to each opponent."), ctx());
    expect(life(r, "p1")).toBe(46);
  });

  it("CR 702.2b: deathtouch damage marks the creature for the state-based check", () => {
    const s = card("src", "p1", { keywords: ["deathtouch"] });
    const r = applyEffect(
      pod([s, card("big", "p2", { toughness: 8 })]),
      eff("~ deals 1 damage to target creature."),
      ctx({ targets: { 0: ["big"] } }),
    );
    expect(find(r.world, "big")?.deathtouched).toBe(true);
  });

  it("CR 601.2d: divided damage uses the announced division", () => {
    const r = applyEffect(
      pod([src, card("a", "p2"), card("b", "p3")]),
      eff("~ deals 4 damage divided as you choose among any number of targets."),
      ctx({ targets: { 0: ["a", "b", "p4"] }, division: { a: 1, b: 2, p4: 1 } }),
    );
    expect(find(r.world, "a")?.damage).toBe(1);
    expect(find(r.world, "b")?.damage).toBe(2);
    expect(life(r, "p4")).toBe(39);
  });
});

describe("targets on resolution (CR 608.2b)", () => {
  it("CR 608.2b: a target that left the battlefield is not affected", () => {
    const w = pod([src, card("bear", "p2", { zone: "graveyard" })]);
    const r = applyEffect(w, eff("Destroy target creature."), ctx({ targets: { 0: ["bear"] } }));
    expect(find(r.world, "bear")?.zone).toBe("graveyard");
    expect(r.log.join(" ")).toContain("CR 608.2b");
  });

  it("CR 608.2b: a target that no longer matches the filter is not affected", () => {
    const r = applyEffect(
      pod([src, card("mine", "p1")]),
      eff("Destroy target creature an opponent controls."),
      ctx({ targets: { 0: ["mine"] } }),
    );
    expect(find(r.world, "mine")?.zone).toBe("battlefield");
  });

  it("CR 115.1: 'target opponent' can't be the controller", () => {
    const r = applyEffect(pod([src]), eff("Target opponent loses 3 life."), ctx({ targets: { 0: ["p1"] } }));
    expect(life(r, "p1")).toBe(40);
  });
});

describe("cards, life and zones", () => {
  it("CR 121.1: drawing moves the top card to hand; CR 704.5b: drawing from an empty library is flagged", () => {
    const r = applyEffect(pod([src]), eff("Draw two cards."), ctx());
    expect(playerOf(r, "p1").hand.map(base)).toEqual(["Lp1-0", "Lp1-1"]);
    const empty = {
      ...pod([src]),
      players: pod([src]).players.map((p) => (p.id === "p1" ? { ...p, library: ["Lp1-0"] } : p)),
    };
    const r2 = applyEffect(empty, eff("Draw two cards."), ctx());
    expect(playerOf(r2, "p1").hand.map(base)).toEqual(["Lp1-0"]);
    expect(playerOf(r2, "p1").drewFromEmpty).toBe(true);
  });

  it("CR 119.3: each opponent loses life, you gain the life lost this way (multiplayer drain)", () => {
    const r = applyEffect(
      pod([src]),
      eff("Each opponent loses 2 life. You gain life equal to the life lost this way."),
      ctx(),
    );
    expect([life(r, "p2"), life(r, "p3"), life(r, "p4"), life(r, "p1")]).toEqual([38, 38, 38, 46]);
  });

  it("CR 800.4a: a player who left the game is not an opponent any more", () => {
    const w = pod([src]);
    const gone = { ...w, players: w.players.map((p) => (p.id === "p3" ? { ...p, lost: true } : p)) };
    const r = applyEffect(
      gone,
      eff("Each opponent loses 2 life. You gain life equal to the life lost this way."),
      ctx(),
    );
    expect(life(r, "p3")).toBe(40);
    expect(life(r, "p1")).toBe(44);
  });

  it("CR 702.12b: indestructible permanents are not destroyed", () => {
    const r = applyEffect(
      pod([src, card("a", "p2", { keywords: ["indestructible"] }), card("b", "p3")]),
      eff("Destroy all creatures."),
      ctx(),
    );
    expect(find(r.world, "a")?.zone).toBe("battlefield");
    expect(find(r.world, "b")?.zone).toBe("graveyard");
  });

  it("CR 701.19a: a regeneration shield replaces destruction, unless it can't be regenerated", () => {
    const w = pod([src, card("a", "p2", { regenerationShields: 1, damage: 1 })]);
    const r = applyEffect(w, eff("Destroy target creature."), ctx({ targets: { 0: ["a"] } }));
    expect(find(r.world, "a")).toMatchObject({ zone: "battlefield", tapped: true, damage: 0 });
    const r2 = applyEffect(w, eff("Destroy all creatures. They can't be regenerated."), ctx());
    expect(find(r2.world, "a")?.zone).toBe("graveyard");
  });

  it("CR 400.7: a permanent that changes zones loses counters and damage", () => {
    const w = pod([src, card("a", "p2", { counters: { "+1/+1": 3 }, damage: 1 })]);
    const r = applyEffect(w, eff("Exile target creature."), ctx({ targets: { 0: ["a"] } }));
    expect(find(r.world, "a")).toMatchObject({ zone: "exile", counters: {}, damage: 0 });
    expect(playerOf(r, "p2").exile.map(base)).toEqual(["a"]);
  });

  it("CR 608.2h: Swords to Plowshares gains life equal to the exiled creature's last known power", () => {
    const w = pod([src, card("a", "p2", { counters: { "+1/+1": 3 } })]);
    const r = applyEffect(
      w,
      eff("Exile target creature. Its controller gains life equal to its power."),
      ctx({ targets: { 0: ["a"] } }),
    );
    expect(life(r, "p2")).toBe(45);
  });

  it("CR 101.4: each opponent chooses in APNAP order, then all chosen creatures are sacrificed at once (CR 701.21a)", () => {
    const w = pod([
      src,
      card("a2", "p2"),
      card("b2", "p2"),
      card("a3", "p3"),
      card("a4", "p4"),
      card("b4", "p4"),
    ]);
    // p3 is active, but p1 (the controller) is the one casting: opponents are p3 (one creature), p4, p2
    const r = applyEffect({ ...w, activePlayer: "p3" }, eff("Each opponent sacrifices a creature."), ctx());
    expect(find(r.world, "a3")?.zone).toBe("battlefield");
    expect(r.pending?.decision).toMatchObject({
      kind: "ChooseObjects",
      player: "p4",
      purpose: "Sacrifice",
      candidates: ["a4", "b4"],
    });
    const r2 = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { chosen: ["b4"] },
      ctx(),
    );
    // nothing is sacrificed until the last player has chosen
    expect(find(r2.world, "b4")?.zone).toBe("battlefield");
    expect(r2.pending?.decision).toMatchObject({ player: "p2", candidates: ["a2", "b2"] });
    const r3 = resolveDecision(
      r2.world,
      r2.pending as NonNullable<typeof r2.pending>,
      { chosen: ["a2"] },
      ctx(),
    );
    expect(["a3", "b4", "a2"].map((c) => find(r3.world, c)?.zone)).toEqual([
      "graveyard",
      "graveyard",
      "graveyard",
    ]);
    expect(["a4", "b2"].map((c) => find(r3.world, c)?.zone)).toEqual(["battlefield", "battlefield"]);
    expect(r3.pending).toBeNull();
  });

  it("CR 903.9b: a commander bounced to hand may go to the command zone instead", () => {
    const cmd = card("cmd", "p2", { commander: true });
    const r = applyEffect(
      pod([src, cmd]),
      eff("Return target creature to its owner's hand."),
      ctx({ targets: { 0: ["cmd"] } }),
    );
    expect(r.pending?.decision).toEqual({
      kind: "CommanderZone",
      player: "p2",
      id: "cmd",
      to: "hand",
      position: "top",
    });
    const yes = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { yes: true }, ctx());
    expect(find(yes.world, "cmd")?.zone).toBe("command");
    const no = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { yes: false }, ctx());
    expect(playerOf(no, "p2").hand.map(base)).toContain("cmd");
  });

  it("CR 704.5d: a destroyed token goes to the graveyard (state-based actions then remove it)", () => {
    const t = card("tok", "p2", { token: true });
    const r = applyEffect(pod([src, t]), eff("Destroy target creature."), ctx({ targets: { 0: ["tok"] } }));
    expect(r.events).toContainEqual({
      kind: "ZoneChange",
      id: "tok",
      newId: expect.stringMatching(/^tok#\d+$/),
      from: "battlefield",
      to: "graveyard",
      cause: "destroy",
    });
  });
});

describe("tokens, counters, pumps", () => {
  it("CR 701.7a: create tokens under the controller", () => {
    const r = applyEffect(pod([src]), eff("Create two 1/1 white Soldier creature tokens."), ctx());
    const toks = Object.values(r.world.objects).filter((o) => o.token);
    expect(toks).toHaveLength(2);
    expect(toks[0]).toMatchObject({
      name: "Soldier",
      controller: "p1",
      power: 1,
      toughness: 1,
      colours: "W",
      zone: "battlefield",
    });
  });

  it("CR 122.1a: +1/+1 counters change power; CR 611.2a: pumps end at cleanup (CR 514.2)", () => {
    const w = pod([src, card("a", "p1")]);
    const r = applyEffect(
      w,
      eff("Put a +1/+1 counter on target creature. It gets +2/+0 until end of turn."),
      ctx({ targets: { 0: ["a"] } }),
    );
    const a = find(r.world, "a") as WObject;
    expect(powerOf(a)).toBe(5);
    const after = endTurnCleanup(r.world);
    expect(powerOf(after.objects.a as WObject)).toBe(3);
  });

  it("CR 122.1: players can get counters (poison)", () => {
    const r = applyEffect(pod([src]), eff("Each opponent gets a poison counter."), ctx());
    expect(playerOf(r, "p4").counters.poison).toBe(1);
  });

  it("CR 701.34a: proliferate adds one of each counter kind to chosen permanents and players", () => {
    const w = pod([src, card("a", "p1", { counters: { "+1/+1": 1 } })]);
    const w2 = {
      ...w,
      players: w.players.map((p) => (p.id === "p2" ? { ...p, counters: { poison: 3 } } : p)),
    };
    const r = applyEffect(w2, eff("Proliferate."), ctx());
    expect(r.pending?.decision).toMatchObject({
      kind: "ChooseObjects",
      purpose: "Proliferate",
      candidates: ["a", "p2"],
    });
    const r2 = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { chosen: ["a", "p2"] },
      ctx(),
    );
    expect(find(r2.world, "a")?.counters["+1/+1"]).toBe(2);
    expect(playerOf(r2, "p2").counters.poison).toBe(4);
  });

  it("CR 701.14a: fighting creatures deal damage equal to their power to each other", () => {
    const w = pod([
      src,
      card("mine", "p1", { power: 4, toughness: 4 }),
      card("theirs", "p2", { power: 3, toughness: 3 }),
    ]);
    const r = applyEffect(
      w,
      eff("Target creature you control fights target creature you don't control."),
      ctx({ targets: { 0: ["mine"], 1: ["theirs"] } }),
    );
    expect(find(r.world, "mine")?.damage).toBe(3);
    expect(find(r.world, "theirs")?.damage).toBe(4);
  });

  it("CR 514.2: control gained until end of turn reverts at cleanup", () => {
    const w = pod([src, card("a", "p2")]);
    const r = applyEffect(
      w,
      eff(
        "Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn.",
      ),
      ctx({ targets: { 0: ["a"] } }),
    );
    expect(find(r.world, "a")?.controller).toBe("p1");
    expect(endTurnCleanup(r.world).objects.a?.controller).toBe("p2");
  });
});

describe("decisions", () => {
  it("CR 701.22a: scry N asks to split the top N between top and bottom", () => {
    const r = applyEffect(pod([src]), eff("Scry 2. Draw a card."), ctx());
    expect(r.pending?.decision).toEqual({ kind: "Scry", player: "p1", cards: ["Lp1-0", "Lp1-1"] });
    const r2 = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { top: ["Lp1-1"] },
      ctx(),
    );
    // Lp1-1 kept on top and drawn; Lp1-0 on the bottom
    expect(playerOf(r2, "p1").hand.map(base)).toEqual(["Lp1-1"]);
    expect(base(playerOf(r2, "p1").library.at(-1) ?? "")).toBe("Lp1-0");
  });

  it("CR 701.25a: surveil puts the rest into the graveyard", () => {
    const r = applyEffect(pod([src]), eff("Surveil 2."), ctx());
    const r2 = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { top: [] }, ctx());
    expect(playerOf(r2, "p1").graveyard.map(base)).toEqual(["Lp1-0", "Lp1-1"]);
  });

  it("CR 701.23b: a search may fail to find; found basic lands go onto the battlefield tapped", () => {
    const r = applyEffect(
      pod([src]),
      eff("Search your library for a basic land card, put it onto the battlefield tapped, then shuffle."),
      ctx({ seed: 3 }),
    );
    const d = r.pending?.decision;
    expect(d).toMatchObject({
      kind: "Search",
      candidates: ["Lp1-0", "Lp1-2", "Lp1-4", "Lp1-6", "Lp1-8"],
      max: 1,
    });
    const r2 = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { chosen: ["Lp1-4"] },
      ctx({ seed: 3 }),
    );
    expect(find(r2.world, "Lp1-4")).toMatchObject({ zone: "battlefield", tapped: true });
    expect(playerOf(r2, "p1").library).toHaveLength(9);
    const none = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { chosen: [] },
      ctx({ seed: 3 }),
    );
    expect(none.world.battlefield).not.toContain("Lp1-4");
  });

  it("CR 701.23a: Cultivate puts one land onto the battlefield tapped and the other into hand", () => {
    const e = eff(
      "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
    );
    const r = applyEffect(pod([src]), e, ctx());
    const r2 = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { chosen: ["Lp1-2", "Lp1-6"] },
      ctx(),
    );
    expect(find(r2.world, "Lp1-2")).toMatchObject({ zone: "battlefield", tapped: true });
    expect(playerOf(r2, "p1").hand.map(base)).toEqual(["Lp1-6"]);
  });

  it("CR 118.12: 'you may … if you do' runs the follow-up only when accepted", () => {
    const w = pod([src, card("a", "p1")]);
    const e = eff("You may sacrifice a creature. If you do, draw two cards.");
    const r = applyEffect(w, e, ctx());
    expect(r.pending?.decision.kind).toBe("Optional");
    const yes = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { yes: true }, ctx());
    expect(find(yes.world, "a")?.zone).toBe("graveyard");
    expect(playerOf(yes, "p1").hand.map(base)).toHaveLength(2);
    const no = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { yes: false }, ctx());
    expect(playerOf(no, "p1").hand.map(base)).toHaveLength(0);
  });

  it("CR 118.12: 'unless … pays' lets the payer stop the effect (Rhystic Study, Mana Leak)", () => {
    const spellObj = card("sp", "p2", { zone: "stack", types: ["Sorcery"] });
    const e = eff("Counter target spell unless its controller pays {3}.");
    const r = applyEffect(pod([src, spellObj]), e, ctx({ targets: { 0: ["sp"] } }));
    expect(r.pending?.decision).toMatchObject({ kind: "UnlessPays", player: "p2", cost: "{3}" });
    const paid = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { yes: true },
      ctx({ targets: { 0: ["sp"] } }),
    );
    expect(find(paid.world, "sp")?.zone).toBe("stack");
    const not = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { yes: false },
      ctx({ targets: { 0: ["sp"] } }),
    );
    expect(find(not.world, "sp")?.zone).toBe("graveyard");
  });

  it("CR 700.2a: modes chosen on casting run in printed order; otherwise the controller is asked", () => {
    const e = eff("Choose two —\n• You gain 3 life.\n• Draw a card.\n• Each opponent loses 1 life.");
    const r = applyEffect(pod([src]), e, ctx({ modes: [2, 0] }));
    expect(life(r, "p1")).toBe(43);
    expect(life(r, "p2")).toBe(39);
    expect(playerOf(r, "p1").hand.map(base)).toHaveLength(0);
    const ask = applyEffect(pod([src]), e, ctx());
    expect(ask.pending?.decision).toMatchObject({ kind: "Modal", min: 2, max: 2 });
  });

  it("CR 903.4f: 'commander's color identity' mana needs a choice; no commander means no mana", () => {
    const e = eff("Add one mana of any color in your commander's color identity.");
    const r = applyEffect(pod([src]), e, ctx());
    expect(r.pending?.decision).toMatchObject({
      kind: "ChooseMana",
      options: ["{W}", "{U}", "{B}", "{G}"],
      count: 1,
    });
    const r2 = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { mana: "{U}" }, ctx());
    expect(playerOf(r2, "p1").manaPool).toBe("{U}");
    const w = pod([src]);
    const none = { ...w, players: w.players.map((p) => ({ ...p, commanderIdentity: "" })) };
    expect(playerOf(applyEffect(none, e, ctx()), "p1").manaPool).toBe("");
  });

  it("CR 608.2c: a Manual step pauses for a person, then the rest continues", () => {
    const e: Effect = {
      kind: "Sequence",
      steps: [
        { kind: "Manual", text: "Do the weird thing" },
        { kind: "Draw", player: { kind: "You" }, amount: 1 },
      ],
    };
    const r = applyEffect(pod([src]), e, ctx());
    expect(r.pending?.decision).toEqual({ kind: "Manual", player: "p1", text: "Do the weird thing" });
    const r2 = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, {} as Answer, ctx());
    expect(playerOf(r2, "p1").hand.map(base)).toHaveLength(1);
  });

  it("CR 608.2c: effects outside the world model are handed to the engine as actions", () => {
    const r = applyEffect(pod([src]), eff("Take an extra turn after this one."), ctx());
    expect(r.actions).toEqual([{ kind: "ExtraTurn", player: { kind: "You" } }]);
  });

  it("CR 701.20a: Coiling Oracle reveals the top card; a land goes onto the battlefield, otherwise into hand", () => {
    const e = eff(
      "Reveal the top card of your library. If it's a land card, put it onto the battlefield. Otherwise, put that card into your hand.",
    );
    expect(e).toMatchObject({
      kind: "Sequence",
      steps: [{ kind: "Reveal" }, { kind: "Conditional", condition: { kind: "ItMatches" } }],
    });
    const r = applyEffect(pod([src]), e, ctx());
    expect(find(r.world, "Lp1-0")?.zone).toBe("battlefield");
    const w = pod([src]);
    const creatureOnTop = {
      ...w,
      players: w.players.map((p) => (p.id === "p1" ? { ...p, library: p.library.slice(1) } : p)),
    };
    const r2 = applyEffect(creatureOnTop, e, ctx());
    expect(playerOf(r2, "p1").hand.map(base)).toEqual(["Lp1-1"]);
  });

  it("CR 104.3e / 104.2b: 'you lose the game' is handed to the engine", () => {
    expect(applyEffect(pod([src]), eff("You lose the game."), ctx()).actions).toEqual([
      { kind: "GameResult", player: { kind: "You" }, result: "lose" },
    ]);
  });

  it("CR 400.7: a flickered creature is a new object; its old id is no longer a legal target", () => {
    const w = pod([src, card("bear", "p2")]);
    const r = applyEffect(
      w,
      eff("Exile target creature. Return it to the battlefield under its owner's control."),
      ctx({ targets: { 0: ["bear"] } }),
    );
    const back = find(r.world, "bear");
    expect(back).toMatchObject({ zone: "battlefield", controller: "p2" });
    expect(back?.id).not.toBe("bear");
    const again = applyEffect(r.world, eff("Destroy target creature."), ctx({ targets: { 0: ["bear"] } }));
    expect(find(again.world, "bear")?.zone).toBe("battlefield");
    expect(
      r.events.filter((x) => x.kind === "ZoneChange").map((x) => (x.kind === "ZoneChange" ? x.to : "")),
    ).toEqual(["exile", "battlefield"]);
  });

  it("CR 702.16e / 702.16b: protection prevents damage and makes the target illegal; CR 702.11b hexproof too", () => {
    const red = card("src", "p1", {
      types: ["Instant"],
      zone: "stack",
      colours: "R",
      power: undefined,
      toughness: undefined,
    });
    const w = pod([
      red,
      card("pro", "p2", { keywords: ["protection from red"] }),
      card("hex", "p2", { keywords: ["hexproof"] }),
    ]);
    const sweep = applyEffect(w, eff("~ deals 2 damage to each creature."), ctx());
    expect(find(sweep.world, "pro")?.damage).toBe(0);
    expect(find(sweep.world, "hex")?.damage).toBe(2);
    const bolt = applyEffect(w, eff("~ deals 3 damage to any target."), ctx({ targets: { 0: ["hex"] } }));
    expect(find(bolt.world, "hex")?.damage).toBe(0);
    expect(bolt.log.join(" ")).toContain("CR 608.2b");
  });

  it("CR 615.1: a prevention shield set by the engine prevents the damage", () => {
    const w = pod([src]);
    const shielded = {
      ...w,
      players: w.players.map((p) => (p.id === "p2" ? { ...p, preventDamage: true } : p)),
    };
    const r = applyEffect(shielded, eff("~ deals 3 damage to each opponent."), ctx());
    expect([life(r, "p2"), life(r, "p3")]).toEqual([40, 37]);
  });

  it("CR 608.2c: 'Its controller may search their library' searches the exiled creature's controller's library", () => {
    const w = pod([src, card("bear", "p2")]);
    const e = eff(
      "Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
    );
    const r = applyEffect(w, e, ctx({ targets: { 0: ["bear"] } }));
    expect(r.pending?.decision).toMatchObject({ kind: "Optional", player: "p2" });
    const r2 = resolveDecision(r.world, r.pending as NonNullable<typeof r.pending>, { yes: true }, ctx());
    expect(r2.pending?.decision).toMatchObject({ kind: "Search", player: "p2", library: "p2" });
  });

  it("CR 107.3: Esper Sentinel asks for {X} equal to its power", () => {
    const e = parseEffect(
      "Draw a card unless that player pays {X}, where X is ~'s power.",
      newCtx({ kind: "Self" }, { kind: "TriggerPlayer" }),
    );
    const w = pod([card("es", "p1", { power: 3 })]);
    const r = applyEffect(w, e, ctx({ source: "es", triggerPlayer: "p2" }));
    expect(r.pending?.decision).toMatchObject({ kind: "UnlessPays", player: "p2", cost: "{3}" });
  });

  it("CR 118.12: an 'unless' with no payer left asks a person instead of resolving", () => {
    const e: Effect = {
      kind: "UnlessPays",
      payer: { kind: "TriggerPlayer" },
      cost: { mana: "{3}", tap: false, untap: false, parts: [], text: "{3}" },
      effect: { kind: "Draw", player: { kind: "You" }, amount: 1 },
    };
    const r = applyEffect(pod([src]), e, ctx());
    expect(r.pending?.decision.kind).toBe("Manual");
    expect(playerOf(r, "p1").hand).toHaveLength(0);
  });

  it("CR 603.2: 'that much' reads the trigger event's amount (Sanguine Bond)", () => {
    const e = parseEffect("Target opponent loses that much life.", newCtx());
    const r = applyEffect(pod([src]), e, ctx({ targets: { 0: ["p2"] }, eventAmount: 4 }));
    expect(life(r, "p2")).toBe(36);
  });

  it("CR 700.2a: illegal chosen modes are not used; the controller is asked again", () => {
    const e = eff("Choose one —\n• You gain 3 life.\n• Draw a card.");
    const r = applyEffect(pod([src]), e, ctx({ modes: [0, 1] }));
    expect(life(r, "p1")).toBe(40);
    expect(r.pending?.decision).toMatchObject({ kind: "Modal", min: 1, max: 1 });
  });

  it("CR 603.4: an intervening 'if' is checked again on resolution", () => {
    const parsed = parseCard({
      name: "T",
      type: "Artifact",
      text: "At the beginning of your upkeep, if you control three or more artifacts, draw a card.",
    });
    const ability = parsed.faces[0]?.abilities[0];
    if (ability === undefined) throw new Error("no ability");
    const none = resolveAbility(pod([src]), ability, ctx());
    expect(playerOf(none, "p1").hand).toHaveLength(0);
    expect(none.log.join(" ")).toContain("CR 603.4");
    const arts = [1, 2, 3].map((i) => card("art" + i, "p1", { types: ["Artifact"] }));
    expect(playerOf(resolveAbility(pod([src, ...arts]), ability, ctx()), "p1").hand).toHaveLength(1);
  });

  it("CR 602.5b / 602.5d: activation limits are checked by canActivate", () => {
    const parsed = parseCard({
      name: "T",
      type: "Artifact",
      text: "{1}: Draw a card. Activate only as a sorcery and only once each turn.",
    });
    const ability = parsed.faces[0]?.abilities[0];
    if (ability === undefined) throw new Error("no ability");
    expect(
      canActivate(pod([src]), ability, ctx(), { sorceryTiming: true, activationsThisTurn: 0 }).allowed,
    ).toBe(true);
    expect(
      canActivate(pod([src]), ability, ctx(), { sorceryTiming: false, activationsThisTurn: 0 }).allowed,
    ).toBe(false);
    expect(
      canActivate(pod([src]), ability, ctx(), { sorceryTiming: true, activationsThisTurn: 1 }).allowed,
    ).toBe(false);
  });

  it("CR 603.10a: a dies trigger reads the source's last known counters (Aerith Gainsborough)", () => {
    const e = parseEffect(
      "Put X +1/+1 counters on each legendary creature you control, where X is the number of +1/+1 counters on ~.",
      newCtx({ kind: "Self" }),
    );
    const legend = card("legend", "p1", { supertypes: ["Legendary"] });
    const lki = card("aerith", "p1", { counters: { "+1/+1": 4 } });
    const r = applyEffect(pod([src, legend]), e, ctx({ source: "aerith", sourceLki: lki }));
    expect(find(r.world, "legend")?.counters["+1/+1"]).toBe(4);
  });

  it("CR 608.2c: applyEffect does not mutate its input world", () => {
    const w = pod([src]);
    const before = JSON.stringify(w);
    applyEffect(w, eff("Draw two cards. Each opponent loses 1 life."), ctx());
    expect(JSON.stringify(w)).toBe(before);
  });
});

describe("regression: PutIntoLibrary (T-172 review)", () => {
  it("CR 400.7: Sensei's Divining Top draws, then goes on top of its owner's library (no endless loop)", () => {
    const top = parseCard({
      name: "Sensei's Divining Top",
      type: "Artifact",
      text: "{1}: Look at the top three cards of your library, then put them back in any order.\n{T}: Draw a card, then put this artifact on top of its owner's library.",
    });
    const ability = top.faces[0]?.abilities[1];
    if (!ability) throw new Error("no ability");
    const world = pod([card("top", "p1", { types: ["Artifact"], power: undefined, toughness: undefined })]);
    const r = resolveAbility(world, ability, ctx({ source: "top" }));
    const p1 = playerOf(r, "p1");
    expect(p1.hand.map(base)).toEqual(["Lp1-0"]);
    expect(base(p1.library[0] as string)).toBe("top");
    expect(p1.library).toHaveLength(10);
    expect(r.events.filter((e) => e.kind === "ZoneChange")).toHaveLength(2);
  });
});
