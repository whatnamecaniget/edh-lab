/**
 * T-193 reflexive triggers ("When you do, …", CR 603.12). The engine puts one on the stack, with its targets chosen
 * then, only when it is one of the closed shapes of the whitelist (reflexiveVerdict in engine/effects/triggers.ts):
 * otherwise the parent opens its manual window, as before T-193. Real cards from the data branch, through submit()
 * with the effects runtime. The last block checks every reflexive in the fixture: whitelisted with a resolution test
 * here (or in owner-deck.test.ts), or kept in the manual window.
 */
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { modsOf } from "../../../src/engine/cards.ts";
import { reflexiveSlots, reflexiveVerdict } from "../../../src/engine/effects/triggers.ts";
import { parsedAbilities } from "../../../src/engine/effects/world.ts";
import type { Decision, GameState, TargetChoices } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import raw from "./fixtures/cards.json" with { type: "json" };
import {
  answer,
  attack,
  bf,
  board,
  card,
  cast,
  counters,
  decision,
  done,
  gy,
  hand,
  life,
  manuals,
  noManual,
  perm,
  resolveAll,
  submit,
  tableCard,
  toStep,
} from "./helpers.ts";

const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const W = (extra: object = {}) => ({ commander: "Akroma, Angel of Wrath", basic: "Plains", ...extra });
const hints = (s: GameState, seat: number) => engine.legalIntents(s, seat, engine.effectsRuntime);
const whenYouDo = (s: GameState): boolean => s.log.some((e) => /\(when you do\)/.test(e.text));
const reflexiveWindow = (s: GameState): boolean =>
  manuals(s).some((d) => d.kind === "manual" && /reflexive triggered ability/.test(d.text));

/** Every parsed ability of a card that has a reflexive ("When you do"), with its face. */
function reflexiveAbilities(
  c: CompactCard,
): { face: number; ability: ReturnType<typeof parsedAbilities>[number] }[] {
  const out: { face: number; ability: ReturnType<typeof parsedAbilities>[number] }[] = [];
  for (let f = 0; f < Math.max(1, c.faces?.length ?? 1); f++)
    for (const a of parsedAbilities(c, f))
      if (JSON.stringify(a).includes('"kind":"Reflexive"')) out.push({ face: f, ability: a });
  return out;
}

interface Policy {
  /** Objects to choose (sacrifice, discard, …). */
  readonly chosen?: (d: Decision) => number[];
  readonly targets?: (d: Decision) => TargetChoices;
  /** The answer to "you may" and "pay" prompts (default yes). */
  readonly yes?: boolean;
}

/** Resolves the stack, answering prompts by the policy, until a manual window opens or nothing is left. */
function drive(state: GameState, p: Policy = {}): GameState {
  let s = state;
  for (let i = 0; i < 30; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d || d.kind === "manual") return s;
    if (d.kind === "orderTriggers") s = answer(s, d, { order: d.triggers.map((t) => t.id) });
    else if (d.kind === "triggerTargets")
      s = answer(s, d, {
        targets: p.targets
          ? p.targets(d)
          : Object.fromEntries(d.specs.map((sp) => [sp.id, sp.candidates.slice(0, Math.max(1, sp.min))])),
      });
    else if (d.kind === "effect" && ["optional", "pay", "unless", "confirm"].includes(d.prompt.type))
      s = answer(s, d, { effect: { yes: p.yes ?? true } });
    else if (d.kind === "effect" && d.prompt.type === "choose")
      s = answer(s, d, { effect: { chosen: p.chosen?.(d) ?? [] } });
    else if (d.kind === "effect" && d.prompt.type === "search")
      s = answer(s, d, { effect: { chosen: (d.prompt.candidates ?? []).slice(0, 1) } });
    else return s;
  }
  return s;
}

/** Drives on and closes every manual window as done; the texts of the windows that opened. */
function throughWindows(state: GameState, p: Policy = {}): { s: GameState; windows: string[] } {
  let s = state;
  const windows: string[] = [];
  for (let i = 0; i < 10; i++) {
    s = drive(s, p);
    const m = manuals(s)[0];
    if (!m) break;
    windows.push(m.kind === "manual" ? m.text : "");
    s = done(s);
  }
  return { s, windows };
}

/** The target spec ids of a triggerTargets decision, each given these choices. */
const every = (d: Decision, ch: TargetChoices[string]): TargetChoices =>
  d.kind === "triggerTargets" ? Object.fromEntries(d.specs.map((sp) => [sp.id, ch])) : {};

/** Card names with a parsed reflexive the whitelist splits, and where their resolution test is. */
const SPLIT_TESTED: Readonly<Record<string, string>> = {
  "Earth Rumble": "reflexive.test.ts",
  "Faebloom Trick": "reflexive.test.ts",
  "Grist, the Hunger Tide": "reflexive.test.ts",
  "Eden, Seat of the Sanctum": "reflexive.test.ts",
  "Earthbender Ascension": "owner-deck.test.ts, reflexive.test.ts",
  "Riveteers Overlook": "reflexive.test.ts",
  "Fireblade Artist": "reflexive.test.ts",
  "Cavalier of Night": "reflexive.test.ts",
  "Generous Plunderer": "reflexive.test.ts",
  "Slinza, the Spiked Stampede": "reflexive.test.ts",
  Lithobraking: "reflexive.test.ts",
  // T-197: its "you put a +1/+1 counter" trigger is read, so nothing unread watches the reflexive's counter
  "Ant-Man, Colony Commander": "reflexive.test.ts",
  // T-198: paying life is charged by the engine (CR 119.4), so "When you do" is known exactly
  "Ambulatory Edifice": "resolution-costs.test.ts",
};

describe("corpus: reflexive triggers the engine puts on the stack (CR 603.12, the whitelist)", () => {
  it("CR 603.12, 601.2c: Earth Rumble can be cast with no opposing creature: only its land is targeted on casting", () => {
    let s = board([
      G({ hand: ["Earth Rumble"], battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest"] }),
      W(),
    ]);
    const h = hints(s, 0).casts.find((x) => x.name === "Earth Rumble");
    expect(h?.castable).toBe(true);
    expect(h?.targets.map((t) => t.text)).toEqual(["target land you control"]);
    const land = perm(s, 0, "Forest", 4);
    const pay = (s.table.players[0]?.zones.battlefield ?? []).slice(0, 4).map((c) => c.id);
    s = submit(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      targets: { t0: [{ card: land }] },
      payment: { sources: pay },
    });
    s = resolveAll(s);
    noManual(s);
    expect(tableCard(s, land)?.counters["+1/+1"]).toBe(2);
    // The reflexive trigger had no legal target (no opposing creature) and was removed (CR 603.3d).
    expect(s.log.some((e) => e.cr === "603.3d")).toBe(true);
  });

  it("CR 603.12: Earth Rumble's fight targets are chosen once, when its reflexive trigger goes on the stack", () => {
    let s = board([
      G({
        hand: ["Earth Rumble"],
        battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest", "Hill Giant"],
      }),
      W({ battlefield: ["Grizzly Bears"] }),
    ]);
    const land = perm(s, 0, "Forest", 4);
    const pay = (s.table.players[0]?.zones.battlefield ?? [])
      .filter((c) => c.face.name === "Forest")
      .slice(0, 4)
      .map((c) => c.id);
    s = submit(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      targets: { t0: [{ card: land }] },
      payment: { sources: pay },
    });
    expect(s.log.at(-1)?.text).not.toMatch(/Grizzly Bears/);
    s = resolveAll(s);
    const d = decision(s, "triggerTargets");
    const specs = d.kind === "triggerTargets" ? d.specs : [];
    expect(specs.map((x) => x.text)).toEqual([
      "up to one target creature you control",
      "target creature an opponent controls",
    ]);
    const giant = perm(s, 0, "Hill Giant");
    const bears = perm(s, 1, "Grizzly Bears");
    s = answer(s, d, {
      targets: { [specs[0]?.id ?? "t1"]: [{ card: giant }], [specs[1]?.id ?? "t2"]: [{ card: bears }] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
  });

  it("CR 603.12: Faebloom Trick makes its Faeries, then its reflexive trigger asks for the creature to tap", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Island",
        hand: ["Faebloom Trick"],
        battlefield: ["Island", "Island", "Island"],
        autoPass: false,
      },
      W({ battlefield: ["Grizzly Bears"], autoPass: false }),
    ]);
    expect(hints(s, 0).casts.find((x) => x.name === "Faebloom Trick")?.targets).toEqual([]);
    s = cast(s, 0, "Faebloom Trick");
    s = resolveAll(s);
    const d = decision(s, "triggerTargets");
    const bears = perm(s, 1, "Grizzly Bears");
    s = answer(s, d, {
      targets: { [d.kind === "triggerTargets" ? (d.specs[0]?.id ?? "t0") : "t0"]: [{ card: bears }] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(tableCard(s, bears)?.tapped).toBe(true);
    expect(bf(s, 0).filter((n) => /Faerie/.test(n))).toHaveLength(2);
  });

  it("CR 603.12, 606.3: Grist's −2 asks for no target on activation; the reflexive trigger targets after the sacrifice", () => {
    let s = board([
      G({ battlefield: ["Grist, the Hunger Tide", "Llanowar Elves"], autoPass: false }),
      W({ battlefield: ["Grizzly Bears"] }),
    ]);
    const grist = perm(s, 0, "Grist, the Hunger Tide");
    const minus = hints(s, 0).abilities.find((a) => a.card === grist && a.cost.includes("2"));
    expect(minus?.targets).toEqual([]);
    s = submit(s, 0, { type: "activateAbility", card: grist, ability: minus?.ability ?? 0 });
    s = resolveAll(s);
    for (let i = 0; i < 6 && s.decisions.length > 0; i++) {
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "triggerTargets") {
        s = answer(s, d, { targets: { [d.specs[0]?.id ?? "t0"]: [{ card: perm(s, 1, "Grizzly Bears") }] } });
      } else if (d.kind === "effect" && d.prompt.type === "optional")
        s = answer(s, d, { effect: { yes: true } });
      else if (d.kind === "effect") s = answer(s, d, { effect: { chosen: [perm(s, 0, "Llanowar Elves")] } });
      else break;
      s = resolveAll(s);
    }
    noManual(s);
    expect(gy(s, 0)).toContain("Llanowar Elves");
    expect(gy(s, 1)).toContain("Grizzly Bears");
  });

  it("CR 603.12, 602.2: Eden, Seat of the Sanctum's ability asks for its graveyard target only after the sacrifice", () => {
    const s = board([
      G({
        battlefield: ["Eden, Seat of the Sanctum", "Forest", "Forest", "Forest", "Forest", "Forest"],
        graveyard: ["Hill Giant"],
        autoPass: false,
      }),
      W(),
    ]);
    const eden = perm(s, 0, "Eden, Seat of the Sanctum");
    const a = hints(s, 0).abilities.find((x) => x.card === eden && x.kind === "activated");
    expect(a?.targets).toEqual([]);
  });

  it('CR 603.12, 400.7: Eden, Seat of the Sanctum: the sacrificed Eden is not "another target" in the graveyard; Hill Giant returns', () => {
    let s = board([
      G({
        battlefield: ["Eden, Seat of the Sanctum", "Forest", "Forest", "Forest", "Forest", "Forest"],
        graveyard: ["Hill Giant"],
        autoPass: false,
      }),
      W(),
    ]);
    const eden = perm(s, 0, "Eden, Seat of the Sanctum");
    const a = hints(s, 0).abilities.find((x) => x.card === eden && x.kind === "activated");
    s = submit(s, 0, { type: "activateAbility", card: eden, ability: a?.ability ?? 0 });
    let offered: number[] = [];
    s = drive(s, {
      targets: (d) => {
        const sp = d.kind === "triggerTargets" ? d.specs[0] : undefined;
        offered = (sp?.candidates ?? []).flatMap((c) => ("card" in c ? [c.card] : []));
        const giant = offered.find((id) => tableCard(s, id)?.face.name === "Hill Giant");
        return { [sp?.id ?? "t0"]: giant === undefined ? [] : [{ card: giant }] };
      },
    });
    noManual(s);
    expect(gy(s, 0)).toContain("Eden, Seat of the Sanctum");
    expect(offered.map((id) => tableCard(s, id)?.face.name)).not.toContain("Eden, Seat of the Sanctum");
    expect(hand(s, 0)).toContain("Hill Giant");
  });

  it("CR 603.12: Riveteers Overlook is sacrificed as it enters; its reflexive trigger fetches a basic land tapped and gains 1 life", () => {
    let s = board([G({ hand: ["Riveteers Overlook"], autoPass: false }), W()]);
    s = submit(s, 0, { type: "playLand", card: s.table.players[0]?.zones.hand[0]?.id });
    s = drive(s);
    noManual(s);
    expect(whenYouDo(s)).toBe(true);
    expect(gy(s, 0)).toContain("Riveteers Overlook");
    expect(bf(s, 0)).toContain("Forest");
    expect(tableCard(s, perm(s, 0, "Forest"))?.tapped).toBe(true);
    expect(life(s, 0)).toBe(41);
  });

  it("CR 603.12, 608.2h: Fireblade Artist sacrificed to its own upkeep trigger still deals 2 damage (as it last existed)", () => {
    let s = board([G({ battlefield: ["Fireblade Artist"], autoPass: false }), W()]);
    const artist = perm(s, 0, "Fireblade Artist");
    s = toStep(s, "upkeep", 0);
    s = toStep(s, "upkeep", 0);
    s = drive(s, { chosen: () => [artist], targets: (d) => every(d, [{ player: 1 }]) });
    noManual(s);
    expect(gy(s, 0)).toContain("Fireblade Artist");
    expect(life(s, 1)).toBe(38);
  });

  it("CR 603.12: Cavalier of Night: another creature is sacrificed, then the creature to destroy is chosen", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Cavalier of Night"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Grizzly Bears"],
        autoPass: false,
      },
      W({ battlefield: ["Hill Giant"] }),
    ]);
    const bears = perm(s, 0, "Grizzly Bears");
    const giant = perm(s, 1, "Hill Giant");
    s = cast(s, 0, "Cavalier of Night");
    s = drive(s, { chosen: () => [bears], targets: (d) => every(d, [{ card: giant }]) });
    noManual(s);
    expect(whenYouDo(s)).toBe(true);
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(gy(s, 1)).toContain("Hill Giant");
  });

  it("CR 603.12: Generous Plunderer: you create a Treasure, then the target opponent creates a tapped Treasure", () => {
    let s = board([G({ battlefield: ["Generous Plunderer"], autoPass: false }), W()]);
    s = toStep(s, "upkeep", 0);
    s = toStep(s, "upkeep", 0);
    s = drive(s, { targets: (d) => every(d, [{ player: 1 }]) });
    noManual(s);
    expect(bf(s, 0)).toContain("Treasure");
    const theirs = (s.table.players[1]?.zones.battlefield ?? []).filter((c) => c.face.name === "Treasure");
    expect(theirs.map((c) => c.tapped)).toEqual([true]);
  });

  it("CR 603.12, 701.14a: Slinza, the Spiked Stampede: its {1}{R/G} is paid, then Slinza fights the creature chosen then", () => {
    let s = board([
      G({
        hand: ["Slinza, the Spiked Stampede"],
        battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest", "Mountain", "Mountain"],
        autoPass: false,
      }),
      W({ battlefield: ["Hill Giant"] }),
    ]);
    s = cast(s, 0, "Slinza, the Spiked Stampede");
    const giant = perm(s, 1, "Hill Giant");
    s = drive(s, { targets: (d) => every(d, [{ card: giant }]) });
    noManual(s);
    expect(whenYouDo(s)).toBe(true);
    expect(gy(s, 1)).toContain("Hill Giant");
    expect(tableCard(s, perm(s, 0, "Slinza, the Spiked Stampede"))).toBeDefined();
  });

  it("CR 603.12, 608.2h: Lithobraking: sacrificing the Lander makes the spell (gone to its graveyard) deal 2 damage to each creature", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Mountain",
        hand: ["Lithobraking"],
        battlefield: ["Mountain", "Mountain", "Mountain", "Hill Giant"],
        autoPass: false,
      },
      W({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Lithobraking");
    s = drive(s, {
      chosen: (d) =>
        d.kind === "effect"
          ? (d.prompt.candidates ?? []).filter((id) => tableCard(s, id)?.face.name === "Lander")
          : [],
    });
    noManual(s);
    expect(whenYouDo(s)).toBe(true);
    expect(gy(s, 1)).toContain("Grizzly Bears");
    expect(tableCard(s, perm(s, 0, "Hill Giant"))).toBeDefined();
  });

  it("CR 603.12: Earthbender Ascension destroyed in response puts no quest counter, so its reflexive trigger doesn't trigger", () => {
    let s = board([
      G({ hand: ["Forest"], battlefield: ["Earthbender Ascension", "Grizzly Bears"], autoPass: false }),
      W({ hand: ["Disenchant"], battlefield: ["Plains", "Plains"], autoPass: false }),
    ]);
    const asc = perm(s, 0, "Earthbender Ascension");
    s = {
      ...s,
      table: {
        ...s.table,
        players: s.table.players.map((p) =>
          p.seat !== 0
            ? p
            : {
                ...p,
                zones: {
                  ...p.zones,
                  battlefield: p.zones.battlefield.map((c) =>
                    c.id === asc ? { ...c, counters: { quest: 3 } } : c,
                  ),
                },
              },
        ),
      },
    };
    s = submit(s, 0, { type: "playLand", card: s.table.players[0]?.zones.hand[0]?.id });
    // The landfall trigger is on the stack: Ben destroys the Ascension in response.
    s = submit(s, 0, { type: "passPriority" });
    s = cast(s, 1, "Disenchant", { targets: { t0: [{ card: asc }] } });
    s = drive(s);
    noManual(s);
    expect(gy(s, 0)).toContain("Earthbender Ascension");
    expect(whenYouDo(s)).toBe(false);
    expect(counters(s, perm(s, 0, "Grizzly Bears"))["+1/+1"]).toBeUndefined();
  });
});

describe("corpus: reflexive triggers that stay in the parent's manual window (CR 603.12)", () => {
  it("CR 603.12: Minsc & Boo's −2 (the sacrificed creature's power) opens a manual window, never 0 damage", () => {
    let s = board([G({ battlefield: ["Minsc & Boo, Timeless Heroes", "Hill Giant"], autoPass: false }), W()]);
    const m = perm(s, 0, "Minsc & Boo, Timeless Heroes");
    const minus = hints(s, 0).abilities.find((a) => a.card === m && /−2|-2/.test(a.cost));
    const t0 = minus?.targets[0]?.id;
    s = submit(s, 0, {
      type: "activateAbility",
      card: m,
      ability: minus?.ability ?? 0,
      ...(t0 ? { targets: { [t0]: [{ player: 1 }] } } : {}),
    });
    s = resolveAll(s);
    for (let i = 0; i < 4 && s.decisions[0]?.kind === "effect"; i++) {
      const d = s.decisions[0];
      if (d?.kind !== "effect") break;
      s = answer(
        s,
        d,
        d.prompt.type === "choose"
          ? { effect: { chosen: [perm(s, 0, "Hill Giant")] } }
          : { effect: { yes: true } },
      );
      s = resolveAll(s);
    }
    expect(manuals(s).length).toBeGreaterThan(0);
    expect(s.log.some((e) => /\(when you do\)/.test(e.text))).toBe(false);
    expect(life(s, 1)).toBe(40);
  });

  it("CR 603.12: Tip the Scales (the sacrificed creature's toughness) opens a manual window", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Tip the Scales"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Hill Giant"],
        autoPass: false,
      },
      W({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Tip the Scales");
    s = resolveAll(s);
    for (let i = 0; i < 4 && s.decisions[0]?.kind === "effect"; i++) {
      const d = s.decisions[0];
      if (d?.kind !== "effect") break;
      s = answer(
        s,
        d,
        d.prompt.type === "choose"
          ? { effect: { chosen: [perm(s, 0, "Hill Giant")] } }
          : { effect: { yes: true } },
      );
      s = resolveAll(s);
    }
    expect(manuals(s).length).toBeGreaterThan(0);
    expect(bf(s, 1)).toContain("Grizzly Bears");
    s = done(s);
  });

  it('CR 603.12: Back for More ("it fights": the returned creature) opens a manual window with its targets', () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Back for More"],
        graveyard: ["Grizzly Bears"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Forest", "Forest", "Forest"],
        autoPass: false,
      },
      W({ battlefield: ["Llanowar Elves"] }),
    ]);
    const h = hints(s, 0).casts.find((x) => x.name === "Back for More");
    // Not split: both targets are still announced on casting, for the manual window.
    expect(h?.targets.length).toBe(2);
    const elves = perm(s, 1, "Llanowar Elves");
    const bears = s.table.players[0]?.zones.graveyard.find((c) => c.face.name === "Grizzly Bears")?.id;
    s = cast(s, 0, "Back for More", {
      targets: {
        [h?.targets[0]?.id ?? "t0"]: [{ card: bears as number }],
        [h?.targets[1]?.id ?? "t1"]: [{ card: elves }],
      },
    });
    s = resolveAll(s);
    expect(manuals(s).length).toBeGreaterThan(0);
    expect(s.log.some((e) => /\(when you do\)/.test(e.text))).toBe(false);
  });

  it("CR 603.12, 608.2h: Ziatora, the Incinerator: sacrificing Grizzly Bears opens the manual window, never 6 damage", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Mountain",
        battlefield: ["Ziatora, the Incinerator", "Grizzly Bears"],
        autoPass: false,
      },
      W(),
    ]);
    const bears = perm(s, 0, "Grizzly Bears");
    s = toStep(s, "end", 0);
    s = drive(s, { chosen: () => [bears], targets: (d) => every(d, [{ player: 1 }]) });
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
    expect(life(s, 1)).toBe(40);
    expect(bf(s, 0)).not.toContain("Treasure");
  });

  it("CR 603.12, 608.2h: Heart-Piercer Manticore: sacrificing Hill Giant opens the manual window, never 4 damage", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Mountain",
        hand: ["Heart-Piercer Manticore"],
        battlefield: ["Mountain", "Mountain", "Mountain", "Mountain", "Hill Giant"],
        autoPass: false,
      },
      W(),
    ]);
    const giant = perm(s, 0, "Hill Giant");
    s = cast(s, 0, "Heart-Piercer Manticore");
    s = drive(s, { chosen: () => [giant], targets: (d) => every(d, [{ player: 1 }]) });
    expect(gy(s, 0)).toContain("Hill Giant");
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
    expect(life(s, 1)).toBe(40);
  });

  it("CR 603.12: Bolg of the North (the sacrificed creature's power, amass) resolves by hand", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Bolg of the North"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Mountain", "Mountain", "Hill Giant"],
        autoPass: false,
      },
      W({ battlefield: ["Grizzly Bears"] }),
    ]);
    const giant = perm(s, 0, "Hill Giant");
    const bears = perm(s, 1, "Grizzly Bears");
    s = cast(s, 0, "Bolg of the North");
    const r = throughWindows(s, { chosen: () => [giant], targets: (d) => every(d, [{ card: bears }]) });
    expect(r.windows.some((t) => /reflexive triggered ability/.test(t))).toBe(true);
    expect(whenYouDo(r.s)).toBe(false);
    expect(bf(r.s, 1)).toContain("Grizzly Bears");
  });

  it('CR 603.12: Behemoth of Vault 0 ("destroy that permanent") resolves by hand; nothing is destroyed for it', () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Behemoth of Vault 0"],
        autoPass: false,
      },
      W({ battlefield: ["Sol Ring"] }),
    ]);
    const behemoth = perm(s, 0, "Behemoth of Vault 0");
    const ring = perm(s, 1, "Sol Ring");
    s = cast(s, 0, "Murder", { targets: { t0: [{ card: behemoth }] } });
    const r = throughWindows(s, { targets: (d) => every(d, [{ card: ring }]) });
    expect(gy(r.s, 0)).toContain("Behemoth of Vault 0");
    expect(r.windows.some((t) => /reflexive triggered ability/.test(t))).toBe(true);
    expect(whenYouDo(r.s)).toBe(false);
    expect(bf(r.s, 1)).toContain("Sol Ring");
  });

  it("CR 603.12: Inti, Seneschal of the Sun: after the discard the counter and the trample are done by hand, together", () => {
    let s = board([
      G({
        battlefield: ["Inti, Seneschal of the Sun", "Grizzly Bears"],
        hand: ["Hill Giant"],
        autoPass: false,
      }),
      W(),
    ]);
    const bears = perm(s, 0, "Grizzly Bears");
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = drive(s, {
      chosen: (d) => (d.kind === "effect" ? (d.prompt.candidates ?? []).slice(0, 1) : []),
      targets: (d) => every(d, [{ card: bears }]),
    });
    expect(gy(s, 0)).toContain("Hill Giant");
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
    // Nothing of the reflexive is applied before the players do it: no counter, no trample.
    expect(counters(s, bears)["+1/+1"]).toBeUndefined();
    expect(modsOf(s, bears).keywords).not.toContain("trample");
  });

  it('CR 603.12: Inti, Seneschal of the Sun: no discard, no counter and no trample ("It gains trample" is part of the reflexive)', () => {
    let s = board([
      G({
        battlefield: ["Inti, Seneschal of the Sun", "Grizzly Bears"],
        hand: ["Hill Giant"],
        autoPass: false,
      }),
      W(),
    ]);
    const bears = perm(s, 0, "Grizzly Bears");
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = drive(s, { yes: false, targets: (d) => every(d, [{ card: bears }]) });
    noManual(s);
    expect(hand(s, 0)).toContain("Hill Giant");
    expect(counters(s, bears)["+1/+1"]).toBeUndefined();
    expect(modsOf(s, bears).keywords).not.toContain("trample");
  });

  it('CR 603.12: Spined Tyrranax: "That creature gains trample" stays with its reflexive; paid, it is done by hand', () => {
    let s = board([
      G({ battlefield: ["Spined Tyrranax", "Grizzly Bears", "Forest", "Forest", "Forest"], autoPass: false }),
      W(),
    ]);
    const bears = perm(s, 0, "Grizzly Bears");
    s = toStep(s, "beginCombat", 0);
    s = drive(s, { targets: (d) => every(d, [{ card: bears }]) });
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
    expect(modsOf(s, bears).keywords).not.toContain("trample");
  });

  it("CR 603.12, 608.2h: Evereth, Viceroy of Plunder dies and its cost is paid: the damage is done by hand, never 0", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Evereth, Viceroy of Plunder", "Swamp", "Swamp", "Swamp", "Swamp", "Swamp"],
        autoPass: false,
      },
      W(),
    ]);
    const ev = perm(s, 0, "Evereth, Viceroy of Plunder");
    s = cast(s, 0, "Murder", { targets: { t0: [{ card: ev }] } });
    s = drive(s);
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
  });

  it('CR 603.12: Cyclops Superconductor (paid with energy, "its power") is done by hand', () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Cyclops Superconductor", "Swamp", "Swamp", "Swamp"],
        autoPass: false,
      },
      W(),
    ]);
    // T-198: three energy counters to pay {E}{E}{E} with (CR 107.14; test-only)
    s = {
      ...s,
      table: {
        ...s.table,
        players: s.table.players.map((p, i) =>
          i === 0 ? { ...p, counters: { ...p.counters, energy: 3 } } : p,
        ),
      },
    };
    const cy = perm(s, 0, "Cyclops Superconductor");
    s = cast(s, 0, "Murder", { targets: { t0: [{ card: cy }] } });
    s = drive(s, { targets: (d) => every(d, [{ player: 1 }]) });
    expect(manuals(s).length).toBeGreaterThan(0);
    expect(whenYouDo(s)).toBe(false);
    expect(life(s, 1)).toBe(40);
    expect(s.table.players[0]?.counters.energy ?? 0).toBe(0);
  });

  it("CR 603.12: Hypothesizzle: its discard is done by hand, so its reflexive trigger is done by hand too", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Island",
        hand: ["Hypothesizzle", "Grizzly Bears"],
        battlefield: ["Island", "Island", "Island", "Mountain", "Mountain"],
        autoPass: false,
      },
      W({ battlefield: ["Hill Giant"] }),
    ]);
    const giant = perm(s, 1, "Hill Giant");
    const h = hints(s, 0).casts.find((x) => x.name === "Hypothesizzle");
    // Not split: its target is still announced on casting, for the manual window.
    expect(h?.targets.length).toBe(1);
    s = cast(s, 0, "Hypothesizzle", { targets: { [h?.targets[0]?.id ?? "t0"]: [{ card: giant }] } });
    const r = throughWindows(s);
    expect(r.windows.some((t) => /reflexive triggered ability/.test(t))).toBe(true);
    expect(whenYouDo(r.s)).toBe(false);
    expect(bf(r.s, 1)).toContain("Hill Giant");
  });

  it.each([
    ["Ty Lee, Artful Acrobat", "Mountain", ["Ty Lee, Artful Acrobat", "Mountain"]],
    ["Labyrinth Adversary", "Mountain", ["Labyrinth Adversary", "Mountain", "Mountain"]],
    ["Taeko, the Patient Avalanche", "Island", ["Taeko, the Patient Avalanche", "Island"]],
  ] as const)(
    'CR 603.12, 509.1b: %s: combat doesn\'t enforce "can\'t block" or "can\'t be blocked" yet, so the paid reflexive opens the manual window',
    (name, basic, battlefield) => {
      let s = board([
        { commander: "Kodama of the East Tree", basic, battlefield: [...battlefield], autoPass: false },
        W({ battlefield: ["Hill Giant"] }),
      ]);
      s = attack(s, 0, [[name, 1]]);
      s = drive(s);
      expect(reflexiveWindow(s)).toBe(true);
      expect(whenYouDo(s)).toBe(false);
    },
  );

  it('CR 603.12, 509.1b: Smoke Bomb is sacrificed, then "can\'t be blocked" is done by hand in the manual window', () => {
    let s = board([G({ battlefield: ["Smoke Bomb", "Grizzly Bears"], autoPass: false }), W()]);
    s = toStep(s, "upkeep", 0);
    s = toStep(s, "upkeep", 0);
    s = drive(s);
    expect(gy(s, 0)).toContain("Smoke Bomb");
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
  });

  it("CR 603.12, 122.6 (T-197): Ant-Man, Colony Commander: its counter trigger is read now, so the reflexive goes on the stack and the counter it puts makes an Insect", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        battlefield: ["Ant-Man, Colony Commander", "Forest"],
        autoPass: false,
      },
      W(),
    ]);
    const ant = perm(s, 0, "Ant-Man, Colony Commander");
    s = attack(s, 0, [["Ant-Man, Colony Commander", 1]]);
    s = drive(s, { targets: (d) => every(d, [{ card: ant }]) });
    expect(reflexiveWindow(s)).toBe(false);
    expect(counters(s, ant)["+1/+1"]).toBe(1);
    expect(bf(s, 0)).toContain("Insect");
  });

  it("CR 603.12: Icewrought Sentry: its own unparsed tap trigger watches the reflexive's tap, so it is done by hand", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Island",
        battlefield: ["Icewrought Sentry", "Island", "Island"],
        autoPass: false,
      },
      W({ battlefield: ["Hill Giant"] }),
    ]);
    const giant = perm(s, 1, "Hill Giant");
    s = attack(s, 0, [["Icewrought Sentry", 1]]);
    s = drive(s, { targets: (d) => every(d, [{ card: giant }]) });
    expect(reflexiveWindow(s)).toBe(true);
    expect(whenYouDo(s)).toBe(false);
    expect(tableCard(s, giant)?.tapped).toBe(false);
  });

  it.each([
    ["Cyclops Superconductor", /PowerOf/],
    ["The Fire Nation Drill", /"do" step \(Tap\)/],
    ["Undead Butler", /"do" step \(Exile\)/],
    ["U.S.S. Farragut, Bold Explorer", /left to the players \(Delayed\)/],
    ["Inti, Seneschal of the Sun", /more than one sentence/],
    ["Spined Tyrranax", /more than one sentence/],
    ["Ziatora, the Incinerator", /PowerOf/],
    ["Heart-Piercer Manticore", /PowerOf/],
    ["Evereth, Viceroy of Plunder", /PowerOf/],
    ["Bolg of the North", /not parsed/],
    ["Behemoth of Vault 0", /not parsed/],
    ["Hypothesizzle", /not parsed/],
    ["Teachings of the Kirin // Kirin-Touched Orochi", /more than one reflexive/],
    ["Ty Lee, Artful Acrobat", /CombatRestriction/],
    ["Labyrinth Adversary", /CombatRestriction/],
    ["Taeko, the Patient Avalanche", /CombatRestriction/],
    ["Shriek, Treblemaker", /CombatRestriction/],
    ["Smoke Bomb", /CombatRestriction/],
    ["Passenger Ferry", /CombatRestriction/],
    ["Icewrought Sentry", /trigger the parser can't read/],
    ["Awaken the Honored Dead", /Saga chapter/],
  ])("CR 603.12: %s stays in the manual window (%s)", (name, reason) => {
    const found = reflexiveAbilities(card(name));
    expect(found.length).toBeGreaterThan(0);
    const v = found.map(({ face, ability }) => reflexiveVerdict(card(name), face, ability));
    expect(v.every((x) => !x.split)).toBe(true);
    expect(v.map((x) => x.reason).join("; ")).toMatch(reason);
  });
});

describe("corpus: every reflexive trigger in the fixture is whitelisted and tested, or stays manual (CR 603.12)", () => {
  const cards = (raw as unknown as { cards: CompactCard[] }).cards;
  const rows = cards.flatMap((c) =>
    reflexiveAbilities(c).map(({ face, ability }) => ({
      c,
      face,
      ability,
      v: reflexiveVerdict(c, face, ability),
    })),
  );

  it("CR 603.12: the fixture has split and manual reflexives", () => {
    expect(rows.filter((r) => r.v.split).length).toBeGreaterThanOrEqual(Object.keys(SPLIT_TESTED).length);
    expect(rows.filter((r) => !r.v.split).length).toBeGreaterThan(20);
  });

  it.each(rows.map((r) => [r.c.name, r] as const))(
    "CR 603.12: %s: split only with a resolution test; otherwise its targets go with the parent, for its manual window",
    (name, r) => {
      if (r.v.split) {
        expect(
          SPLIT_TESTED[name],
          `${name} is split: add a resolution test and list it in SPLIT_TESTED`,
        ).toBeDefined();
        return;
      }
      expect(r.v.reason).not.toBe("");
      // Not split: nothing of it is left out of the parent's targets, and the runtime keeps it in the manual window.
      expect([...reflexiveSlots(r.c, r.face, [r.ability])]).toEqual([]);
    },
  );

  it.each(Object.keys(SPLIT_TESTED))("CR 603.12: %s is on the whitelist", (name) => {
    const v = reflexiveAbilities(card(name)).map(({ face, ability }) =>
      reflexiveVerdict(card(name), face, ability),
    );
    expect(v.some((x) => x.split)).toBe(true);
  });
});
