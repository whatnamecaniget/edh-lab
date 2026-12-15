/**
 * T-180 corpus: combat (CR 506-511, 702 keywords). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  answer,
  attack,
  bf,
  block,
  board,
  cast,
  castIntent,
  counters,
  decision,
  gy,
  life,
  manuals,
  perm,
  refusal,
  resolveAll,
  submit,
  tableCard,
  toAwaiting,
  toPriority,
  toStep,
} from "./helpers.ts";

const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const W = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Plains", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });

/** To the end of combat (the end step), accepting any damage division the engine suggests. */
function finishCombat(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 10; i++) {
    s = toStep(s, "end");
    const d = s.decisions.find((x) => x.kind === "combatDamage");
    if (!d) break;
    s = answer(s, d, { auto: true });
  }
  return s;
}

describe("corpus: combat", () => {
  it("CR 702.7b, 510.4: a first striker kills its blocker's attacker before regular damage (White Knight blocks Bears)", () => {
    let s = board([G({ battlefield: ["Grizzly Bears"] }), W({ battlefield: ["White Knight"] })]);
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = block(s, 1, [["White Knight", 0, "Grizzly Bears"]]);
    s = finishCombat(s);
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(bf(s, 1)).toContain("White Knight");
  });

  it("CR 702.4b, 510.4: a double striker unblocked deals damage twice (Boros Swiftblade)", () => {
    let s = board([W({ battlefield: ["Boros Swiftblade"] }), R()]);
    s = attack(s, 0, [["Boros Swiftblade", 1]]);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(38);
  });

  it("CR 702.4b, 506.4: a double striker whose blocker died in the first-strike step deals no regular damage to the player", () => {
    let s = board([W({ battlefield: ["Boros Swiftblade"] }), W({ battlefield: ["Ornithopter"] })]);
    s = attack(s, 0, [["Boros Swiftblade", 1]]);
    s = block(s, 1, [["Ornithopter", 0, "Boros Swiftblade"]]);
    s = finishCombat(s);
    expect(gy(s, 1)).toContain("Ornithopter");
    expect(life(s, 1)).toBe(40);
    expect(bf(s, 0)).toContain("Boros Swiftblade");
  });

  it("CR 702.2c, 702.19b: deathtouch and trample: 1 damage is lethal to the blocker, the rest tramples over", () => {
    let s = board([
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Swamp",
        battlefield: ["Typhoid Rats", "Rancor"],
        attach: [["Rancor", "Typhoid Rats"]],
      },
      G({ battlefield: ["Colossal Dreadmaw"] }),
    ]);
    const rats = perm(s, 0, "Typhoid Rats");
    expect(s.mods?.pt[String(rats)]).toEqual({ power: 2, toughness: 0 });
    s = attack(s, 0, [["Typhoid Rats", 1]]);
    s = block(s, 1, [["Colossal Dreadmaw", 0, "Typhoid Rats"]]);
    s = toStep(s, "end");
    const d = decision(s, "combatDamage");
    const sug = d.kind === "combatDamage" ? d.attackers[0]?.suggested : [];
    expect(sug).toEqual([
      { target: { card: perm(s, 1, "Colossal Dreadmaw") }, amount: 1 },
      { target: { player: 1 }, amount: 2 },
    ]);
    s = answer(s, d, { auto: true });
    expect(gy(s, 1)).toContain("Colossal Dreadmaw");
    expect(life(s, 1)).toBe(38);
  });

  it("CR 702.111b: a creature with menace can't be blocked by just one creature (Boggart Brute)", () => {
    let s = board([
      R({ battlefield: ["Boggart Brute"] }),
      G({ battlefield: ["Grizzly Bears", "Llanowar Elves"] }),
    ]);
    s = attack(s, 0, [["Boggart Brute", 1]]);
    s = toAwaiting(s, "declareBlockers");
    const brute = perm(s, 0, "Boggart Brute");
    const e = refusal(s, 1, {
      type: "declareBlockers",
      blockers: [{ card: perm(s, 1, "Grizzly Bears"), attackers: [brute] }],
    });
    expect(e.code).toBe("block");
    s = submit(s, 1, {
      type: "declareBlockers",
      blockers: [
        { card: perm(s, 1, "Grizzly Bears"), attackers: [brute] },
        { card: perm(s, 1, "Llanowar Elves"), attackers: [brute] },
      ],
    });
    s = finishCombat(s);
    expect(life(s, 1)).toBe(40);
    expect(gy(s, 0)).toContain("Boggart Brute");
  });

  it("CR 702.9b, 702.17b: a flyer can be blocked only by flying or reach (Wind Drake vs Bears and Giant Spider)", () => {
    let s = board([
      { commander: "Thrasios, Triton Hero", basic: "Island", battlefield: ["Wind Drake"] },
      G({ battlefield: ["Grizzly Bears", "Giant Spider"] }),
    ]);
    s = attack(s, 0, [["Wind Drake", 1]]);
    s = toAwaiting(s, "declareBlockers");
    const drake = perm(s, 0, "Wind Drake");
    expect(
      refusal(s, 1, {
        type: "declareBlockers",
        blockers: [{ card: perm(s, 1, "Grizzly Bears"), attackers: [drake] }],
      }).code,
    ).toBe("block");
    s = submit(s, 1, {
      type: "declareBlockers",
      blockers: [{ card: perm(s, 1, "Giant Spider"), attackers: [drake] }],
    });
    s = finishCombat(s);
    expect(gy(s, 0)).toContain("Wind Drake");
  });

  it("CR 702.15b, 510.2: lifelink gains life for all damage dealt, divided among two blockers (Baneslayer Angel)", () => {
    let s = board([
      W({ battlefield: ["Baneslayer Angel"] }),
      G({ battlefield: ["Giant Spider", "Giant Spider"] }),
    ]);
    s = attack(s, 0, [["Baneslayer Angel", 1]]);
    s = toAwaiting(s, "declareBlockers");
    const angel = perm(s, 0, "Baneslayer Angel");
    s = submit(s, 1, {
      type: "declareBlockers",
      blockers: [
        { card: perm(s, 1, "Giant Spider", 0), attackers: [angel] },
        { card: perm(s, 1, "Giant Spider", 1), attackers: [angel] },
      ],
    });
    s = finishCombat(s);
    expect(life(s, 0)).toBe(45);
    expect(gy(s, 1).filter((n) => n === "Giant Spider")).toHaveLength(1);
    expect(bf(s, 0)).toContain("Baneslayer Angel");
  });

  it("CR 702.20b: vigilance: attacking doesn't tap Serra Angel", () => {
    let s = board([W({ battlefield: ["Serra Angel"] }), R()]);
    s = attack(s, 0, [["Serra Angel", 1]]);
    expect(tableCard(s, perm(s, 0, "Serra Angel"))?.tapped).toBe(false);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(36);
  });

  it("CR 302.6, 702.10b: haste lets a creature cast this turn attack (Raging Goblin); Bears can't", () => {
    let s = board([
      R({ hand: ["Raging Goblin", "Grizzly Bears"], battlefield: ["Mountain", "Forest", "Forest"] }),
      G(),
    ]);
    s = cast(s, 0, "Raging Goblin");
    s = resolveAll(s);
    s = cast(s, 0, "Grizzly Bears");
    s = resolveAll(s);
    s = toAwaiting(s, "declareAttackers");
    const bears = perm(s, 0, "Grizzly Bears");
    expect(
      refusal(s, 0, { type: "declareAttackers", attackers: [{ card: bears, target: { player: 1 } }] }).code,
    ).toBe("attack");
    s = submit(s, 0, {
      type: "declareAttackers",
      attackers: [{ card: perm(s, 0, "Raging Goblin"), target: { player: 1 } }],
    });
    s = finishCombat(s);
    expect(life(s, 1)).toBe(39);
  });

  it("CR 506.3, 120.3c: damage to an attacked planeswalker removes loyalty; at 0 it dies (Jace Beleren)", () => {
    let s = board([
      G({ battlefield: ["Grizzly Bears", "Savannah Lions"] }),
      { commander: "Thrasios, Triton Hero", basic: "Island", battlefield: ["Jace Beleren"] },
    ]);
    const jace = perm(s, 1, "Jace Beleren");
    s = attack(s, 0, [
      ["Grizzly Bears", { planeswalker: jace }],
      ["Savannah Lions", { planeswalker: jace }],
    ]);
    s = finishCombat(s);
    expect(gy(s, 1)).toContain("Jace Beleren");
    expect(life(s, 1)).toBe(40);
  });

  it("CR 506.3, 120.3c: a planeswalker left with loyalty keeps the rest (Bears into Liliana of the Veil)", () => {
    let s = board([
      G({ battlefield: ["Grizzly Bears"] }),
      { commander: "Meren of Clan Nel Toth", basic: "Swamp", battlefield: ["Liliana of the Veil"] },
    ]);
    const lili = perm(s, 1, "Liliana of the Veil");
    s = attack(s, 0, [["Grizzly Bears", { planeswalker: lili }]]);
    s = finishCombat(s);
    expect(counters(s, lili).loyalty).toBe(1);
  });

  it("CR 509.1h, 506.4: a blocked creature stays blocked when its blocker is removed (Bolt the blocker)", () => {
    let s = board([
      G({ battlefield: ["Grizzly Bears"] }),
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain", "Savannah Lions"], autoPass: false }),
    ]);
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = block(s, 1, [["Savannah Lions", 0, "Grizzly Bears"]]);
    s = toPriority(s, 1);
    s = cast(s, 1, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Savannah Lions") }] } });
    s = resolveAll(s);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(40);
    expect(bf(s, 0)).toContain("Grizzly Bears");
  });

  it("CR 702.19d: a trampler whose only blocker is gone assigns all its damage to the player", () => {
    let s = board([
      G({ battlefield: ["Colossal Dreadmaw"] }),
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain", "Savannah Lions"], autoPass: false }),
    ]);
    s = attack(s, 0, [["Colossal Dreadmaw", 1]]);
    s = block(s, 1, [["Savannah Lions", 0, "Colossal Dreadmaw"]]);
    s = toPriority(s, 1);
    s = cast(s, 1, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Savannah Lions") }] } });
    s = resolveAll(s);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(34);
  });

  it("CR 506.4: a creature removed from combat deals no combat damage (Bolt the attacker)", () => {
    let s = board([
      G({ battlefield: ["Grizzly Bears", "Savannah Lions"] }),
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
    ]);
    s = attack(s, 0, [
      ["Grizzly Bears", 1],
      ["Savannah Lions", 1],
    ]);
    s = toPriority(s, 1);
    s = cast(s, 1, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] } });
    s = resolveAll(s);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(38);
  });

  it("CR 500.8, 505.1: an additional combat phase (Relentless Assault) is left to the players with a manual window", () => {
    let s = board([
      R({ hand: ["Relentless Assault"], battlefield: ["Mountain", "Mountain", "Mountain", "Mountain"] }),
      G(),
    ]);
    s = cast(s, 0, "Relentless Assault");
    s = resolveAll(s);
    expect(manuals(s).length).toBeGreaterThan(0);
  });

  it("CR 802.1, 506.2: one attack can go at several opponents; each defends only against its own attackers", () => {
    let s = board([
      G({ battlefield: ["Grizzly Bears", "Colossal Dreadmaw"] }),
      R({ battlefield: ["Savannah Lions"] }),
      W({ battlefield: ["Serra Angel"] }),
    ]);
    s = attack(s, 0, [
      ["Grizzly Bears", 1],
      ["Colossal Dreadmaw", 2],
    ]);
    s = toAwaiting(s, "declareBlockers");
    const dreadmaw = perm(s, 0, "Colossal Dreadmaw");
    // Ben may not block the Dreadmaw attacking Cat.
    expect(
      refusal(s, 1, {
        type: "declareBlockers",
        blockers: [{ card: perm(s, 1, "Savannah Lions"), attackers: [dreadmaw] }],
      }).code,
    ).toBe("block");
    s = finishCombat(s);
    expect(life(s, 1)).toBe(38);
    expect(life(s, 2)).toBe(34);
  });

  it("CR 509.1a: a tapped creature can't block", () => {
    let s = board([G({ battlefield: ["Grizzly Bears"] }), R({ battlefield: ["Savannah Lions"] })]);
    const lions = perm(s, 1, "Savannah Lions");
    s = {
      ...s,
      table: {
        ...s.table,
        players: s.table.players.map((p) =>
          p.seat === 1
            ? {
                ...p,
                zones: {
                  ...p.zones,
                  battlefield: p.zones.battlefield.map((c) => (c.id === lions ? { ...c, tapped: true } : c)),
                },
              }
            : p,
        ),
      },
    };
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(38);
  });

  it("CR 702.2b: a deathtouch blocker destroys a bigger attacker (Ambush Viper blocks Dreadmaw)", () => {
    let s = board([G({ battlefield: ["Colossal Dreadmaw"] }), G({ battlefield: ["Ambush Viper"] })]);
    s = attack(s, 0, [["Colossal Dreadmaw", 1]]);
    s = block(s, 1, [["Ambush Viper", 0, "Colossal Dreadmaw"]]);
    s = finishCombat(s);
    expect(gy(s, 0)).toContain("Colossal Dreadmaw");
    expect(life(s, 1)).toBe(35);
  });

  it("CR 615.1: Holy Day prevents all combat damage this turn", () => {
    let s = board([
      G({ battlefield: ["Colossal Dreadmaw"] }),
      W({ hand: ["Holy Day"], battlefield: ["Plains"], autoPass: false }),
    ]);
    s = attack(s, 0, [["Colossal Dreadmaw", 1]]);
    s = toPriority(s, 1);
    s = cast(s, 1, "Holy Day");
    s = resolveAll(s);
    for (let i = 0; i < 3 && manuals(s).length; i++) s = answer(s, decision(s, "manual"), { done: true });
    s = finishCombat(s);
    expect(life(s, 1)).toBe(40);
  });

  it("CR 702.19b, 510.1c: a trampler blocked by two creatures must assign lethal to both before the player", () => {
    let s = board([
      G({ battlefield: ["Colossal Dreadmaw"] }),
      R({ battlefield: ["Savannah Lions", "Grizzly Bears"] }),
    ]);
    s = attack(s, 0, [["Colossal Dreadmaw", 1]]);
    s = toAwaiting(s, "declareBlockers");
    const maw = perm(s, 0, "Colossal Dreadmaw");
    s = submit(s, 1, {
      type: "declareBlockers",
      blockers: [
        { card: perm(s, 1, "Savannah Lions"), attackers: [maw] },
        { card: perm(s, 1, "Grizzly Bears"), attackers: [maw] },
      ],
    });
    s = toStep(s, "end");
    const bad = refusal(s, 0, {
      type: "assignCombatDamage",
      assignments: {
        [maw]: [
          { target: { card: perm(s, 1, "Savannah Lions") }, amount: 1 },
          { target: { player: 1 }, amount: 5 },
        ],
      },
    });
    expect(bad.code).toBe("damage");
    s = answer(s, decision(s, "combatDamage"), { auto: true });
    expect(life(s, 1)).toBe(37);
    expect(gy(s, 1).sort()).toEqual(["Grizzly Bears", "Savannah Lions"]);
  });

  it('CR 509.1i, 603.2: Pride Guardian\'s "whenever this creature blocks" triggers (its controller gains 3)', () => {
    let s = board([G({ battlefield: ["Grizzly Bears"] }), W({ battlefield: ["Pride Guardian"] })]);
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = block(s, 1, [["Pride Guardian", 0, "Grizzly Bears"]]);
    s = finishCombat(s);
    expect(life(s, 1)).toBe(43);
  });

  it("CR 509.3c, 603.2: Razorclaw Bear becomes blocked once by two blockers: one +2/+2 trigger", () => {
    let s = board([
      G({ battlefield: ["Razorclaw Bear"] }),
      W({ battlefield: ["Savannah Lions", "Ornithopter"] }),
    ]);
    s = attack(s, 0, [["Razorclaw Bear", 1]]);
    s = toAwaiting(s, "declareBlockers");
    const bear = perm(s, 0, "Razorclaw Bear");
    s = submit(s, 1, {
      type: "declareBlockers",
      blockers: [
        { card: perm(s, 1, "Savannah Lions"), attackers: [bear] },
        { card: perm(s, 1, "Ornithopter"), attackers: [bear] },
      ],
    });
    expect(s.log.filter((e) => e.text === "Razorclaw Bear triggers.")).toHaveLength(1);
    s = resolveAll(s);
    expect(s.mods?.pt[String(bear)]).toEqual({ power: 2, toughness: 2 });
    const d = decision(s, "combatDamage");
    expect(d.kind === "combatDamage" && d.attackers[0]?.power).toBe(5);
    s = answer(s, d, { auto: true });
    expect(bf(s, 0)).toContain("Razorclaw Bear");
    expect(gy(s, 1).sort()).toEqual(["Ornithopter", "Savannah Lions"]);
  });

  it("CR 120.3, 603.2: an 'is dealt damage' trigger (Boros Reckoner) is flagged only when that permanent is dealt damage", () => {
    let s = board([
      G({ battlefield: ["Grizzly Bears", "Savannah Lions"] }),
      R({ battlefield: ["Boros Reckoner"] }),
      W(),
    ]);
    const reckonerWindows = (x: GameState) =>
      x.decisions.filter((d) => d.kind === "manual" && /Boros Reckoner/.test(d.text)).length +
      Object.values(x.stack).filter((o) => o.name === "Boros Reckoner").length;
    // Bears attack Cat, Lions attack Ben, nobody blocks: Boros Reckoner isn't dealt damage.
    s = attack(s, 0, [
      ["Grizzly Bears", 2],
      ["Savannah Lions", 1],
    ]);
    s = finishCombat(s);
    expect(life(s, 2)).toBe(38);
    expect(reckonerWindows(s)).toBe(0);
    expect(s.log.some((e) => e.text === "Boros Reckoner triggers.")).toBe(false);
  });

  it("CR 120.3, 603.2: Boros Reckoner blocking and dealt damage gets its reminder", () => {
    let s = board([G({ battlefield: ["Colossal Dreadmaw"] }), R({ battlefield: ["Boros Reckoner"] })]);
    s = attack(s, 0, [["Colossal Dreadmaw", 1]]);
    s = block(s, 1, [["Boros Reckoner", 0, "Colossal Dreadmaw"]]);
    s = finishCombat(s);
    expect(s.log.some((e) => e.text === "Boros Reckoner triggers.")).toBe(true);
  });
});
void castIntent;
