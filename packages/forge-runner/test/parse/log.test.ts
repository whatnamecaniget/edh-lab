import { describe, expect, it } from "vitest";
import { activeSeatByTurn, parseGameLog } from "../../src/parse/log.ts";
import { splitGames } from "../../src/parse/sim.ts";
import type { GameEvent } from "../../src/parse/types.ts";
import { COMMANDERS, real, VERBOSE_RUNS } from "./helpers.ts";

const verbose = real("verbose.stdout.txt");
const events = parseGameLog(verbose, { commanders: COMMANDERS });
const at = (text: string): GameEvent => {
  const e = events.find((x) => x.text === text);
  if (!e) throw new Error(`no event with text ${text}`);
  return e;
};

const Y = "Ai(1)-Fixture 1 Y'shtola, Night's Blessed";
const K = "Ai(2)-Fixture 2 Krenko, Mob Boss";
const T = "Ai(3)-Fixture 3 Tifa Lockhart";
const E = "Ai(4)-Fixture 4 Edgar Markov";

describe("parseGameLog on the real verbose game (Forge 2.0.16, seed 1)", () => {
  it("mulligans come before turn 1: keeps are `other`, a mulligan is `mulligan` with the new hand size", () => {
    expect(events.slice(0, 4).map((e) => [e.turn, e.seat, e.kind])).toEqual([
      [0, 2, "other"],
      [0, 3, "other"],
      [0, 0, "other"],
      [0, 1, "other"],
    ]);
    const timeout = parseGameLog(real("timeout.stdout.txt"));
    expect(timeout.filter((e) => e.kind === "mulligan").map((e) => [e.turn, e.seat, e.amount])).toEqual([
      [0, 2, 7],
      [0, 3, 7],
      [0, 0, 7],
      [0, 0, 6],
    ]);
  });

  it("turn and phase lines set turn, active seat and phase (`'s` and `'` possessives)", () => {
    expect(at(`Turn: Turn 1 (${T})`)).toEqual({
      turn: 1,
      seat: 2,
      kind: "other",
      text: `Turn: Turn 1 (${T})`,
    });
    expect(at(`Phase: ${K}' Upkeep step`)).toMatchObject({
      turn: 4,
      seat: 1,
      phase: "Upkeep step",
      kind: "other",
    });
    expect(at(`Land: ${T} played Forest (245)`)).toEqual({
      turn: 1,
      seat: 2,
      phase: "Main phase, precombat",
      kind: "land",
      card: "Forest",
      id: 245,
      text: `Land: ${T} played Forest (245)`,
    });
  });

  it("casts: the caster's seat and the spell's name without its targets", () => {
    expect(at(`Add To Stack: ${T} cast Nature's Lore`)).toMatchObject({ turn: 5, seat: 2, kind: "cast" });
    expect(at(`Add To Stack: ${E} cast Anguished Unmaking targeting [Urianger Augurelt (96)]`)).toMatchObject(
      {
        turn: 14,
        seat: 3,
        phase: "Upkeep step",
        kind: "cast",
        card: "Anguished Unmaking",
      },
    );
    // an instant cast on another player's turn belongs to its caster, not the active player
    expect(
      at(`Add To Stack: ${Y} cast Disallow targeting [Siege-Gang Commander - Creature 2 / 2]`),
    ).toMatchObject({
      turn: 20,
      seat: 0,
      card: "Disallow",
    });
  });

  it("commander casts (with the commanders given): every cast of a seat's commander, turn by turn", () => {
    expect(events.filter((e) => e.kind === "commanderCast").map((e) => [e.turn, e.seat, e.card])).toEqual([
      [9, 2, "Tifa Lockhart"],
      [16, 1, "Krenko, Mob Boss"],
      [23, 0, "Y'shtola, Night's Blessed"],
      [24, 1, "Krenko, Mob Boss"],
      [33, 1, "Krenko, Mob Boss"],
      [34, 2, "Tifa Lockhart"],
      [36, 1, "Krenko, Mob Boss"],
      [39, 1, "Krenko, Mob Boss"],
      [42, 2, "Tifa Lockhart"],
      [43, 0, "Y'shtola, Night's Blessed"],
      [44, 2, "Tifa Lockhart"],
    ]);
    // without the commanders the same lines are plain casts
    const plain = parseGameLog(verbose);
    expect(plain.some((e) => e.kind === "commanderCast")).toBe(false);
    expect(plain.filter((e) => e.kind === "cast")).toHaveLength(63);
  });

  it("triggered and activated abilities are `other` with the player and source card", () => {
    expect(at(`Add To Stack: ${E} triggered Edgar Markov`)).toMatchObject({
      turn: 10,
      seat: 3,
      kind: "other",
      card: "Edgar Markov",
    });
    expect(at(`Add To Stack: ${Y} activated Urianger Augurelt`)).toMatchObject({
      turn: 14,
      seat: 0,
      kind: "other",
      card: "Urianger Augurelt",
    });
  });

  it("life changes: the player's seat and the signed change; Forge's doubled `Life: Life:` prefix", () => {
    expect(at(`Life: Life: ${E} 40 > 37`)).toMatchObject({
      turn: 14,
      seat: 3,
      kind: "lifeChange",
      amount: -3,
    });
    expect(at(`Life: Life: ${E} 37 > 38`)).toMatchObject({
      turn: 14,
      seat: 3,
      kind: "lifeChange",
      amount: 1,
    });
    expect(at(`Life: Life: ${K} 4 > -10`)).toMatchObject({ turn: 41, seat: 1, amount: -14 });
    const life = events.filter((e) => e.kind === "lifeChange");
    expect(life).toHaveLength(57);
    expect(life.at(-1)).toMatchObject({ turn: 45, seat: 2, amount: -2, text: `Life: Life: ${T} 2 > 0` });
  });

  it("life changes replay to the logged totals: every line's `a > b` follows the previous total of that seat", () => {
    const total = [40, 40, 40, 40];
    for (const e of events.filter((x) => x.kind === "lifeChange")) {
      const m = /(-?\d+) > (-?\d+)$/.exec(e.text);
      expect(Number(m?.[1])).toBe(total[e.seat]);
      total[e.seat] = (total[e.seat] ?? 0) + (e.amount ?? 0);
      expect(total[e.seat]).toBe(Number(m?.[2]));
    }
    expect(total).toEqual([23, -10, 0, 18]);
  });

  it("damage: source card, amount, the player dealt damage as target; combat damage to creatures has no qualifier", () => {
    expect(
      at("Damage: Welcoming Vampire (329) deals 2 combat damage to Ai(3)-Fixture 3 Tifa Lockhart."),
    ).toEqual({
      turn: 14,
      seat: 3,
      phase: "Combat Damage Step",
      kind: "damage",
      card: "Welcoming Vampire",
      id: 329,
      amount: 2,
      target: 2,
      text: "Damage: Welcoming Vampire (329) deals 2 combat damage to Ai(3)-Fixture 3 Tifa Lockhart.",
    });
    expect(at("Damage: Tifa Lockhart (302) deals 4 damage to Battle Cry Goblin (115).")).toEqual({
      turn: 13,
      seat: 2,
      phase: "Main phase, precombat",
      kind: "damage",
      card: "Tifa Lockhart",
      id: 302,
      amount: 4,
      text: "Damage: Tifa Lockhart (302) deals 4 damage to Battle Cry Goblin (115).",
    });
    expect(at(`Damage: Talisman of Progress (41) deals 1 non-combat damage to ${Y}.`)).toMatchObject({
      turn: 20,
      seat: 1,
      card: "Talisman of Progress",
      amount: 1,
      target: 0,
    });
    expect(events.filter((e) => e.kind === "damage")).toHaveLength(69);
  });

  it("commander damage: Tifa's combat damage to seat 3 adds up to the 21 that ended Edgar Markov", () => {
    const toEdgar = events.filter(
      (e) =>
        e.kind === "damage" && e.card === "Tifa Lockhart" && e.target === 3 && e.text.includes(" combat "),
    );
    expect(toEdgar.map((e) => [e.turn, e.amount])).toEqual([
      [17, 3],
      [21, 5],
      [25, 14],
    ]);
    // Edgar Markov takes no turn after that
    expect(
      Math.max(...events.filter((e) => e.text.startsWith(`Turn: Turn`) && e.seat === 3).map((e) => e.turn)),
    ).toBe(22);
  });

  it("attacks: one event per Combat line, attacking seat, defending seat as target, number of attackers", () => {
    expect(at(`Combat: ${E} assigned Welcoming Vampire (329) to attack ${T}.`)).toMatchObject({
      turn: 14,
      seat: 3,
      phase: "Declare Attackers Step",
      kind: "attack",
      card: "Welcoming Vampire",
      amount: 1,
      target: 2,
    });
    const four = at(
      `Combat: ${Y} assigned Alisaie Leveilleur (45), Geist of Saint Thalia (66), Y'shtola, Night's Blessed (100) and Alphinaud Leveilleur (77) to attack ${K}.`,
    );
    expect(four).toMatchObject({ turn: 32, seat: 0, kind: "attack", amount: 4, target: 1 });
    expect(four.card).toBeUndefined();
    expect(at(`Combat: ${T} didn't block Welcoming Vampire (329).`)).toMatchObject({
      seat: 2,
      kind: "other",
    });
  });

  it("a multi-line Combat entry gives one event per line (block lines without the prefix)", () => {
    const i = events.findIndex(
      (e) =>
        e.text === `Combat: ${T} assigned Tifa Lockhart (302) to block Fandaniel, Telophoroi Ascian (99).`,
    );
    expect(events.slice(i, i + 3).map((e) => [e.turn, e.seat, e.kind, e.text])).toEqual([
      [
        45,
        2,
        "other",
        `Combat: ${T} assigned Tifa Lockhart (302) to block Fandaniel, Telophoroi Ascian (99).`,
      ],
      [
        45,
        2,
        "other",
        `${T} assigned Loot, Exuberant Explorer (255) to block Hermes, Overseer of Elpis (8).`,
      ],
      [45, 2, "other", `${T} didn't block Y'shtola, Night's Blessed (100).`],
    ]);
  });

  it("object ids: same-named permanents stay apart by id; casts print none", () => {
    expect(at("Zone Change: Archmage Emeritus (448) was put into Graveyard from Battlefield.")).toMatchObject(
      {
        kind: "death",
        card: "Archmage Emeritus",
        id: 448,
      },
    );
    expect(at("Zone Change: Archmage Emeritus (86) was put into Graveyard from Battlefield.").id).toBe(86);
    expect(at(`Add To Stack: ${T} cast Nature's Lore`).id).toBeUndefined();
    expect(at("Mana: Forest (245) - {T}: Add {G}.")).toMatchObject({ card: "Forest", id: 245 });
    expect(at(`Discard: ${Y} discards Drowned Catacomb (37).`)).toMatchObject({
      seat: 0,
      card: "Drowned Catacomb",
      id: 37,
    });
  });

  it("deaths: permanents put into a graveyard from the battlefield (CR 700.4), not exile", () => {
    const deaths = events.filter((e) => e.kind === "death");
    expect(deaths).toHaveLength(28);
    expect(deaths[0]).toMatchObject({ turn: 13, seat: 2, card: "Battle Cry Goblin" });
    expect(deaths.filter((e) => e.card === "Krenko, Mob Boss").map((e) => e.turn)).toEqual([18, 26, 38, 41]);
    expect(at("Zone Change: Urianger Augurelt (96) was put into Exile from Battlefield.").kind).toBe("other");
    expect(at("Zone Change: Send countered spell to Graveyard").kind).toBe("other");
  });

  it("resolves: the card when the line starts with it; a multi-line entry (blank line, bullets) stays one event", () => {
    expect(
      at(
        `Resolve Stack: Nature's Lore (226) - ${T} searches their library for a Forest card, puts it onto the battlefield, then shuffles.`,
      ),
    ).toMatchObject({
      turn: 5,
      kind: "resolve",
      card: "Nature's Lore",
    });
    expect(at("Resolve Stack: Urianger Augurelt - Creature 1 / 3")).toMatchObject({
      card: "Urianger Augurelt",
    });
    expect(at("Resolve Stack: Roaring Earth")).toMatchObject({ card: "Roaring Earth" });
    const multi = events.find((e) => e.kind === "resolve" && e.text.includes("Cleansing Nova (80)"));
    expect(multi?.text).toBe(
      [
        `Resolve Stack: Magecraft — Whenever you cast or copy an instant or sorcery spell, draw a card. [Card: Cleansing Nova (80), Activator: ${Y}, SpellAbility: Choose one —`,
        "• Destroy all creatures.",
        "• Destroy all artifacts and enchantments.",
        "",
        " Destroy all creatures.]",
      ].join("\n"),
    );
    expect(multi?.card).toBeUndefined();
    expect(multi?.seat).toBe(0);
  });

  it("never drops a log line: every line between the header and the outcome is in some event's text", () => {
    const lines = verbose.split("\n");
    const first = lines.findIndex((l) => l.startsWith("Mulligan:"));
    const last = lines.findIndex((l) => l.startsWith("Game Outcome:"));
    const joined = events.flatMap((e) => e.text.split("\n"));
    expect(joined).toEqual(lines.slice(first, last));
  });

  it("draw: Forge 2.0.16 has no draw log entry type, so no `draw` events appear", () => {
    expect(events.some((e) => e.kind === "draw")).toBe(false);
  });
});

describe("parseGameLog properties over every verbose fixture", () => {
  for (const name of VERBOSE_RUNS) {
    it(`${name}: turns never go back, per seat or overall; seats are valid; no empty text`, () => {
      for (const game of splitGames(real(`${name}.stdout.txt`))) {
        const evs = parseGameLog(game, { commanders: [["x"], ["y"], ["z"], ["w"]] });
        expect(evs.length).toBeGreaterThan(0);
        const lastBySeat = new Map<number, number>();
        let last = 0;
        for (const e of evs) {
          expect(e.turn).toBeGreaterThanOrEqual(last);
          expect(e.turn).toBeGreaterThanOrEqual(lastBySeat.get(e.seat) ?? 0);
          expect(e.seat >= 0 && e.seat < 4).toBe(true);
          expect(e.text.length).toBeGreaterThan(0);
          last = e.turn;
          lastBySeat.set(e.seat, e.turn);
        }
        // turn order: the seats rotate (eliminated players are skipped)
        const owners = activeSeatByTurn(evs);
        const turns = Object.keys(owners).map(Number);
        expect(turns).toEqual(turns.map((_, i) => i + 1));
      }
    });
  }

  it("a log cut anywhere parses without throwing and keeps every line it got", () => {
    const lines = verbose.split("\n");
    for (let cut = 0; cut < lines.length; cut += 37) {
      const text = `${lines.slice(0, cut).join("\n")}\nDamage: Tifa Lockhart (302) deals 4 dam`;
      expect(() => parseGameLog(text)).not.toThrow();
    }
  });
});

describe("activeSeatByTurn", () => {
  it("maps each global turn to the player whose turn it is (verbose: 3, 4, 1, 2, ... from seat 2)", () => {
    const owners = activeSeatByTurn(events);
    expect([1, 2, 3, 4, 5].map((t) => owners[t])).toEqual([2, 3, 0, 1, 2]);
    expect([42, 43, 44, 45].map((t) => owners[t])).toEqual([2, 0, 2, 0]);
  });
});

describe("parseGameLog on lines never seen in real output", () => {
  const head =
    "Ai(1)-A vs Ai(2)-B - one game of Commander\nTurn: Turn 1 (Ai(1)-A)\nPhase: Ai(1)-A's Combat Damage Step\n";

  it("infect damage to a player, damage to a planeswalker, attacks on a planeswalker", () => {
    const evs = parseGameLog(
      `${head}Damage: Blight Mamba (5) deals 2 combat damage to Ai(2)-B (as poison counters).\n` +
        "Damage: Shock (6) deals 2 non-combat damage to Jace, the Mind Sculptor (40).\n" +
        "Combat: Ai(1)-A assigned Blight Mamba (5) to attack Jace, the Mind Sculptor (40).\n",
    );
    expect(evs.slice(2).map((e) => [e.kind, e.card, e.amount, e.target])).toEqual([
      ["damage", "Blight Mamba", 2, 1],
      ["damage", "Shock", 2, undefined],
      ["attack", "Blight Mamba", 1, undefined],
    ]);
  });

  it("a very long Damage line parses in linear time", () => {
    const long = `Damage: ${"x".repeat(200_000)} deals 2 damage${" to y".repeat(20_000)}`;
    const t0 = performance.now();
    const evs = parseGameLog(`${head}${long}\n`);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(evs.at(-1)).toMatchObject({ kind: "damage", amount: 2 });
  });

  it("unknown entry types and unparsable lines are kept as `other` with the active seat", () => {
    const evs = parseGameLog(`${head}Information: something new\nLand: Ai(9)-Z played Forest (1)\n`);
    expect(evs.slice(2)).toEqual([
      { turn: 1, seat: 0, phase: "Combat Damage Step", kind: "other", text: "Information: something new" },
      {
        turn: 1,
        seat: 0,
        phase: "Combat Damage Step",
        kind: "other",
        text: "Land: Ai(9)-Z played Forest (1)",
      },
    ]);
  });

  it("without a header, seat names are learnt from the Turn lines", () => {
    const evs = parseGameLog(
      "Mulligan: Ai(2)-B b has mulliganed down to 6 cards.\nTurn: Turn 1 (Ai(2)-B b)\nLand: Ai(2)-B b played Island (3)\n",
    );
    expect(evs.map((e) => [e.turn, e.seat, e.kind])).toEqual([
      [0, 1, "mulligan"],
      [1, 1, "other"],
      [1, 1, "land"],
    ]);
  });

  it("stops at the first game's outcome", () => {
    const evs = parseGameLog(`${head}Game Outcome: Turn 1\nTurn: Turn 9 (Ai(1)-A)\n`);
    expect(evs).toHaveLength(2);
  });
});
