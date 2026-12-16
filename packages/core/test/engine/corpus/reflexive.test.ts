/**
 * T-193 review: reflexive triggers ("When you do, …", CR 603.12). The engine puts one on the stack, with its targets
 * chosen then, only when it refers to nothing the parent resolution bound; otherwise the parent opens a manual
 * window, as before. Real cards from the data branch, through submit() with the effects runtime.
 */
import { describe, expect, it } from "vitest";
import { splitsReflexive } from "../../../src/engine/effects/triggers.ts";
import { parsedAbilities } from "../../../src/engine/effects/world.ts";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  bf,
  board,
  card,
  cast,
  decision,
  done,
  gy,
  life,
  manuals,
  noManual,
  perm,
  resolveAll,
  submit,
  tableCard,
} from "./helpers.ts";

const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const W = (extra: object = {}) => ({ commander: "Akroma, Angel of Wrath", basic: "Plains", ...extra });
const hints = (s: GameState, seat: number) => engine.legalIntents(s, seat, engine.effectsRuntime);

/** Reflexive effects in a card's parsed abilities (every face). */
function reflexives(name: string): unknown[] {
  const c = card(name);
  const out: unknown[] = [];
  const walk = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    const o = v as Record<string, unknown>;
    if (o.kind === "Reflexive") out.push(o.effect);
    for (const x of Object.values(o)) walk(x);
  };
  for (let f = 0; f < Math.max(1, c.faces?.length ?? 1); f++) walk(parsedAbilities(c, f));
  return out;
}

describe("corpus: reflexive triggers (CR 603.12)", () => {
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
});

describe("corpus: reflexive triggers that depend on the parent resolution stay manual (CR 603.12)", () => {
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

  it.each([
    "Minsc & Boo, Timeless Heroes",
    "Tip the Scales",
    "Back for More",
    "Leyline Tyrant",
    "Wildborn Preserver",
    "Rose Room Treasurer",
    "Surtland Flinger",
    "Territorial Aetherkite",
    "Stensia Uprising",
    "Escape Protocol",
    "Quantum Entanglement",
    "Megatron, Tyrant // Megatron, Destructive Force",
    "Tiger-Tribe Hunter",
    "Caldera Breaker",
    "Vhal, Scholar of Elements",
    "Yotia Declares War",
    "Jugan Defends the Temple // Remnant of the Rising Star",
    "Rankle, Pitiless Trickster",
    "Winter, Tormented Loner",
  ])("CR 603.12: %s: a reflexive trigger that refers to the parent resolution is never split off", (name) => {
    const found = reflexives(name);
    expect(found.length).toBeGreaterThan(0);
    for (const e of found) {
      const bound =
        /"kind":"(?:Manual|Previous|PreviousResult|Sacrificed|X|Kicked|ItMatches|Choose|ObjectIds)"/.test(
          JSON.stringify(e),
        );
      if (bound) expect(splitsReflexive(e)).toBe(false);
    }
  });
});
