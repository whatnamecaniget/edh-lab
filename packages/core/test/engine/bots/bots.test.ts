/**
 * Bot players (T-174): legal, hidden-information safe, deterministic, and sensible. Scenarios use real cards
 * from fixtures/decks.json; each rules-flavoured test names its Comprehensive Rules number.
 */
import { describe, expect, it } from "vitest";
import type { GameState, Intent } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import { act, create, customSeat, id, ids, keepAll, passUntil, rig } from "../helpers.ts";
import { playBots } from "./selfplay.ts";

const { botChoose, botRank, createRng, runBotTurn, sightFor, botThinkDelayHint } = engine.bots;

const OWN = [
  "Swords to Plowshares",
  "Grizzly Bears",
  "Savannah Lions",
  "Serra Angel",
  "Colossal Dreadmaw",
  "Night's Whisper",
  "Murder",
  "Rampant Growth",
  "Isamaru, Hound of Konda",
  "Plains",
  "Plains",
  "Plains",
  "Swamp",
  "Swamp",
  "Swamp",
];
const FOE = [
  "Grizzly Bears",
  "Serra Angel",
  "Colossal Dreadmaw",
  "Savannah Lions",
  "Counterspell",
  "Island",
  "Island",
];

/** Seat 0 plays Sigarda with the OWN cards; the others play Edgar Markov with FOE cards. */
function table(seed = 7): GameState {
  return create(
    [
      customSeat("Sigarda, Host of Herons", OWN, "Forest", "Bot"),
      customSeat("Edgar Markov", FOE, "Plains", "Ana"),
      customSeat("Edgar Markov", FOE, "Plains", "Ben"),
      customSeat("Edgar Markov", FOE, "Plains", "Cy"),
    ],
    { seed, skipDeckValidation: true },
  );
}

const mainPhase = (s: GameState) => s.turn?.turn.step === "main";

/** Seat 0's first main phase with an empty hand (cards go back to the library). */
function start(seed = 7): GameState {
  let s = passUntil(keepAll(table(seed)), mainPhase);
  for (const seat of [0, 1, 2, 3]) {
    const names = (s.table.players[seat]?.zones.hand ?? []).map((c) => c.face.name);
    s = rig(s, seat, "library", names);
  }
  return s;
}

function setLife(s: GameState, seat: number, life: number): GameState {
  return {
    ...s,
    table: { ...s.table, players: s.table.players.map((p) => (p.seat === seat ? { ...p, life } : p)) },
  };
}

const rank = (s: GameState, seat: number, level: engine.bots.BotLevel = "basic") =>
  botRank(s, seat, level, createRng(1));
const attackersOf = (i: Intent | undefined) => (i?.type === "declareAttackers" ? i.attackers : []);
const first = (s: GameState, seat: number, level: engine.bots.BotLevel = "basic"): Intent | undefined =>
  rank(s, seat, level).intents[0];

describe("only legal intents, only what the seat can see", () => {
  it("CR 400.2: the bot's input is the seat's own view; another hand's contents change nothing", () => {
    const s = start();
    const s2 = rig(s, 1, "hand", ["Serra Angel", "Colossal Dreadmaw"]);
    const s3 = rig(s, 1, "hand", ["Counterspell", "Island"]);
    expect(sightFor(s2, 0).view.table.players[1]?.hand.cards).toBeNull();
    expect(sightFor(s2, 0).view).toEqual(sightFor(s3, 0).view);
    expect(rank(s2, 0)).toEqual(rank(s3, 0));
  });

  it("CR 117.3: every level answers only when the game waits on that seat", () => {
    const s = start();
    for (const level of engine.bots.BOT_LEVELS) {
      expect(botChoose(s, 2, level, createRng(3))).toBeNull();
      expect(botChoose(s, 0, level, createRng(3))).not.toBeNull();
    }
  });

  it("is deterministic for a seed", async () => {
    const a = await playBots(11, ["basic", "random", "threat-aware", "random"], [0, 1, 2, 3], {
      turnCap: 12,
    });
    const b = await playBots(11, ["basic", "random", "threat-aware", "random"], [0, 1, 2, 3], {
      turnCap: 12,
    });
    expect({ ...a, decisionMs: [] }).toEqual({ ...b, decisionMs: [] });
  });
});

describe("setup", () => {
  it("CR 103.5: mulligans a hand with fewer than two or more than five lands, keeps the rest", () => {
    let mulligans = 0;
    let keeps = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = table(seed);
      const actor = engine.pendingActors(s)[0] as number;
      const lands = (s.table.players[actor]?.zones.hand ?? []).filter((c) =>
        /Land/.test(s.cards[c.face.oracleId]?.type ?? ""),
      ).length;
      const choice = first(s, actor);
      if (lands < 2 || lands > 5) {
        expect(choice?.type).toBe("mulligan");
        mulligans++;
      } else {
        expect(choice?.type).toBe("keepHand");
        keeps++;
      }
    }
    expect(keeps).toBeGreaterThan(0);
    expect(mulligans + keeps).toBe(30);
  });
});

describe("main phase", () => {
  it("CR 305.1: plays the land that adds a colour it is missing", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Forest"]);
    s = rig(s, 0, "hand", ["Forest", "Plains", "Savannah Lions"]);
    expect(first(s, 0)).toEqual({ type: "playLand", card: id(s, 0, "hand", "Plains"), face: 0 });
  });

  it("CR 601.2: curves out with the highest mana value it can cast", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Plains"]);
    s = rig(s, 0, "hand", ["Savannah Lions", "Grizzly Bears", "Serra Angel"]);
    s = rig(s, 0, "command", []);
    const c = first(s, 0);
    expect(c).toMatchObject({ type: "castSpell", card: id(s, 0, "hand", "Grizzly Bears") });
  });

  it("CR 903.8: casts its commander from the command zone when it can afford it", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Plains", "Plains", "Plains"]);
    s = rig(s, 0, "hand", ["Grizzly Bears"]);
    expect(first(s, 0)).toMatchObject({ type: "castSpell", from: "command" });
  });

  it("CR 601.2c: removal targets the biggest opposing threat, and is held for small ones", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Plains"]);
    s = rig(s, 0, "hand", ["Swords to Plowshares"]);
    s = rig(s, 1, "battlefield", ["Savannah Lions"]);
    expect(first(s, 0)).toEqual({ type: "passPriority" });
    s = rig(s, 2, "battlefield", ["Serra Angel"]);
    s = rig(s, 3, "battlefield", ["Grizzly Bears"]);
    expect(first(s, 0)).toMatchObject({
      type: "castSpell",
      card: id(s, 0, "hand", "Swords to Plowshares"),
      targets: { t0: [{ card: id(s, 2, "battlefield", "Serra Angel") }] },
    });
  });
});

describe("combat", () => {
  const toAttack = (s: GameState) => passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");

  it("CR 508.1: attacks a player who has no blockers, not one whose blocker would kill it for free", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Colossal Dreadmaw"]);
    s = rig(s, 2, "battlefield", ["Serra Angel"]);
    s = rig(s, 3, "battlefield", ["Savannah Lions"]);
    s = toAttack(s);
    expect(engine.legalIntents(s, 0).attack).not.toBeNull();
    // Each opponent has a blocker; only Cy's 1/1 can't kill the Bears, and it dies blocking.
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    expect(first(s, 0)).toEqual({
      type: "declareAttackers",
      attackers: [{ card: bears, target: { player: 3 } }],
    });
  });

  it("CR 508.1, 903.3: never sends the commander into a blocker that kills it", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Sigarda, Host of Herons"]);
    for (const seat of [1, 2, 3]) s = rig(s, seat, "battlefield", ["Serra Angel", "Colossal Dreadmaw"]);
    s = toAttack(s);
    // Sigarda (4/5 flier) can only be blocked by Serra Angel (4/4): it survives, so it attacks.
    expect(first(s, 0)).toMatchObject({ type: "declareAttackers" });
    expect(attackersOf(first(s, 0))).toHaveLength(1);
    let t = start();
    t = rig(t, 0, "battlefield", ["Sigarda, Host of Herons"]);
    for (const seat of [1, 2, 3]) t = rig(t, seat, "battlefield", ["Serra Angel"]);
    t = toAttack(t);
    // A +1/+1 counter on each Serra Angel: now every opponent has a 5/5 flier that would kill Sigarda.
    t = {
      ...t,
      table: {
        ...t.table,
        players: t.table.players.map((p) => ({
          ...p,
          zones: {
            ...p.zones,
            battlefield: p.zones.battlefield.map((x) =>
              x.face.name === "Serra Angel" ? { ...x, counters: { "+1/+1": 1 } } : x,
            ),
          },
        })),
      },
    };
    // Every opponent has a 5/5 flier that would kill Sigarda: the commander stays home.
    expect(first(t, 0)).toEqual({ type: "declareAttackers", attackers: [] });
  });

  it("CR 508.1b: threat-aware attacks the archenemy; basic presses the player who is low", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 2, "battlefield", ["Serra Angel", "Colossal Dreadmaw"]);
    s = setLife(s, 1, 9);
    s = toAttack(s);
    // Ben's big creatures are tapped: nobody can block, Ben is the archenemy, Ana is low and weakest.
    s = {
      ...s,
      table: {
        ...s.table,
        players: s.table.players.map((p) =>
          p.seat !== 2
            ? p
            : {
                ...p,
                zones: { ...p.zones, battlefield: p.zones.battlefield.map((x) => ({ ...x, tapped: true })) },
              },
        ),
      },
    };
    const target = (level: engine.bots.BotLevel) => attackersOf(first(s, 0, level))[0]?.target;
    expect(target("basic")).toEqual({ player: 1 });
    expect(target("threat-aware")).toEqual({ player: 2 });
  });

  /** Seat 1 attacks seat 0 with `attackers`; returns the state where seat 0 declares blockers. */
  function attacked(attackers: string[], blockers: string[], life = 40): GameState {
    let s = start();
    s = rig(s, 1, "battlefield", attackers);
    s = passUntil(
      s,
      (x) => x.turn?.turn.active === "p1" && x.turn.awaiting?.kind === "declareAttackers",
      400,
    );
    s = rig(s, 0, "battlefield", blockers);
    s = setLife(s, 0, life);
    const ids1 = (s.table.players[1]?.zones.battlefield ?? []).filter((c) => attackers.includes(c.face.name));
    s = act(s, 1, {
      type: "declareAttackers",
      attackers: ids1.map((c) => ({ card: c.id, target: { player: 0 } })),
    });
    expect(engine.legalIntents(s, 0).block).not.toBeNull();
    return s;
  }

  it("CR 509.1, 510.2: blocks when its blocker survives and kills the attacker", () => {
    const s = attacked(["Grizzly Bears"], ["Serra Angel"]);
    expect(first(s, 0)).toEqual({
      type: "declareBlockers",
      blockers: [
        {
          card: id(s, 0, "battlefield", "Serra Angel"),
          attackers: [id(s, 1, "battlefield", "Grizzly Bears")],
        },
      ],
    });
  });

  it("CR 509.1, 704.5a: chump-blocks only when the damage would be lethal", () => {
    const safe = attacked(["Colossal Dreadmaw"], ["Savannah Lions"], 40);
    expect(first(safe, 0)).toEqual({ type: "declareBlockers", blockers: [] });
    const lethal = attacked(["Colossal Dreadmaw"], ["Savannah Lions"], 5);
    expect(first(lethal, 0)).toEqual({
      type: "declareBlockers",
      blockers: [
        {
          card: id(lethal, 0, "battlefield", "Savannah Lions"),
          attackers: [id(lethal, 1, "battlefield", "Colossal Dreadmaw")],
        },
      ],
    });
  });
});

describe("decisions", () => {
  it("CR 704.5j: the legend rule keeps the better copy", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Isamaru, Hound of Konda"]);
    const [a] = ids(s, 0, "battlefield", "Isamaru, Hound of Konda");
    const decision = {
      id: "d900",
      seat: 0,
      kind: "legend" as const,
      title: "Legend rule",
      name: "Isamaru",
      options: [a as number, 999],
    };
    s = { ...s, decisions: [decision] };
    expect(first(s, 0)).toEqual({ type: "answerDecision", decision: "d900", answer: { keep: a } });
  });

  it("CR 514.1: discards the card it needs least (a land when flooded)", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Forest", "Plains", "Plains", "Plains"]);
    s = rig(s, 0, "hand", ["Forest", "Grizzly Bears"]);
    s = {
      ...s,
      decisions: [{ id: "d901", seat: 0, kind: "discard", title: "Discard", count: 1, cr: "514.1" }],
    };
    expect(first(s, 0)).toEqual({
      type: "answerDecision",
      decision: "d901",
      answer: { cards: [id(s, 0, "hand", "Forest")] },
    });
  });

  it("CR 903.9a: moves its commander back to the command zone", () => {
    let s = start();
    s = {
      ...s,
      decisions: [
        { id: "d902", seat: 0, kind: "commanderZone", title: "Commander", card: 1, from: "graveyard" },
      ],
    };
    expect(first(s, 0)).toEqual({ type: "answerDecision", decision: "d902", answer: { move: true } });
  });
});

describe("manual-resolution windows", () => {
  /** Seat 0 casts `spell` with `targets`, then the bots play on until seat 0's window is answered. */
  function castAndResolve(s0: GameState, spell: string, targets?: Record<string, unknown>) {
    let s = act(s0, 0, {
      type: "castSpell",
      card: id(s0, 0, "hand", spell),
      ...(targets ? { targets } : {}),
    });
    const rng = createRng(5);
    const notes: string[] = [];
    for (let i = 0; i < 10 && (s.turn?.stack.length ?? 0) + (s.decisions.length ? 1 : 0) > 0; i++) {
      const who = engine.pendingActors(s)[0] as number;
      const r = runBotTurn(s, who, undefined, "basic", rng, 50);
      notes.push(...r.notes);
      s = r.state;
    }
    return { s, notes };
  }

  it("CR 608.2, 121.1: draws the cards and loses the life the text says", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Swamp", "Swamp"]);
    s = rig(s, 0, "hand", ["Night's Whisper"]);
    const r = castAndResolve(s, "Night's Whisper");
    expect(r.s.log.some((e) => e.seat === 0 && /\(by hand\): draws 2/.test(e.text))).toBe(true);
    expect(r.s.table.players[0]?.life).toBe(38);
    expect(r.notes.some((n) => /Resolved Night's Whisper by hand/.test(n))).toBe(true);
  });

  it("CR 608.2, 701.8: destroys the chosen target", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Swamp", "Swamp", "Swamp"]);
    s = rig(s, 0, "hand", ["Murder"]);
    s = rig(s, 2, "battlefield", ["Serra Angel"]);
    const angel = id(s, 2, "battlefield", "Serra Angel");
    const r = castAndResolve(s, "Murder", { t0: [{ card: angel }] });
    expect(ids(r.s, 2, "battlefield", "Serra Angel")).toEqual([]);
    expect(ids(r.s, 2, "graveyard", "Serra Angel")).toHaveLength(1);
  });

  it("CR 608.2, 701.23: searches for a basic land and puts it onto the battlefield tapped", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Forest"]);
    s = rig(s, 0, "hand", ["Rampant Growth"]);
    const r = castAndResolve(s, "Rampant Growth");
    const lands =
      r.s.table.players[0]?.zones.battlefield.filter((c) => /Forest|Plains|Swamp/.test(c.face.name)) ?? [];
    expect(lands).toHaveLength(3);
    expect(lands.filter((c) => c.tapped).length).toBe(3);
    expect(r.s.decisions).toEqual([]);
  });

  it("CR 608.2: an effect it can't read is closed with done and a note", () => {
    let s = start();
    s = {
      ...s,
      decisions: [
        {
          id: "d903",
          seat: 0,
          kind: "manual",
          reason: "resolve",
          title: "Resolve",
          text: "Each player shuffles their graveyard into their library.",
        },
      ],
    };
    const r = rank(s, 0);
    expect(r.intents[0]).toEqual({ type: "answerDecision", decision: "d903", answer: { done: true } });
    expect(r.note).toMatch(/can't carry out/);
  });

  it("CR 603.2: a 'check whether this triggers' reminder is closed with done, the card text is never carried out (T-195)", () => {
    let s = start();
    s = {
      ...s,
      decisions: [
        {
          id: "d904",
          seat: 0,
          kind: "manual",
          reason: "resolve",
          title: "Resolve Suki, Courageous Rescuer",
          text: "Check whether this triggers (Arid Mesa of Ana left the battlefield): Whenever another permanent you control leaves the battlefield during your turn, create a 1/1 white Ally creature token. This ability triggers only once each turn.",
        },
      ],
    };
    const r = rank(s, 0);
    expect(r.intents).toEqual([{ type: "answerDecision", decision: "d904", answer: { done: true } }]);
    expect(r.note).toMatch(/may not have triggered/);
  });

  it("CR 603.2d: the extra copy of a doubled trigger is left; the trigger itself resolved automatically (T-195 review)", () => {
    let s = start();
    s = {
      ...s,
      decisions: [
        {
          id: "d905",
          seat: 0,
          kind: "manual",
          reason: "resolve",
          title: "Resolve South Pole Voyager",
          text: 'Katara, the Fearless: "If a triggered ability of an Ally you control triggers, that ability triggers an additional time." — this may trigger an additional time; check it: Whenever ~ or another Ally you control enters, you gain 1 life.',
        },
      ],
    };
    const r = rank(s, 0);
    expect(r.intents).toEqual([{ type: "answerDecision", decision: "d905", answer: { done: true } }]);
  });

  it("CR 701.6a: counters an opposing big spell and moves it to the graveyard", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Plains", "Plains", "Plains"]);
    s = rig(s, 0, "hand", ["Serra Angel"]);
    s = rig(s, 1, "battlefield", ["Island", "Island"]);
    s = rig(s, 1, "hand", ["Counterspell"]);
    s = act(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Serra Angel") });
    // Seat 0 has nothing else to do, so it auto-passes (CR 117.3d); seat 1 holds a counterspell.
    if (engine.pendingActors(s).includes(0)) s = act(s, 0, { type: "passPriority" });
    expect(engine.pendingActors(s)).toEqual([1]);
    const c = first(s, 1);
    expect(c).toMatchObject({ type: "castSpell", card: id(s, 1, "hand", "Counterspell") });
    const rng = createRng(2);
    for (let i = 0; i < 12 && s.table.stack.length + s.decisions.length > 0; i++)
      s = runBotTurn(s, engine.pendingActors(s)[0] as number, undefined, "basic", rng, 50).state;
    expect(ids(s, 0, "graveyard", "Serra Angel")).toHaveLength(1);
    expect(ids(s, 0, "battlefield", "Serra Angel")).toEqual([]);
  });
});

describe("runBotTurn", () => {
  it("CR 500.1: drives a seat until someone else must act, within the step cap", () => {
    let s = start();
    s = rig(s, 0, "battlefield", ["Forest", "Plains"]);
    s = rig(s, 0, "hand", ["Grizzly Bears", "Plains"]);
    const r = runBotTurn(s, 0, undefined, "basic", createRng(1), 100);
    expect(r.stop).toBe("done");
    expect(engine.pendingActors(r.state)).not.toContain(0);
    expect(r.sent.map((i) => i.type)).toContain("playLand");
    expect(r.sent.map((i) => i.type)).toContain("castSpell");
    expect(r.notes.length).toBe(r.sent.length);
    const capped = runBotTurn(s, 0, undefined, "basic", createRng(1), 1);
    expect(capped.sent).toHaveLength(1);
    expect(capped.stop).toBe("cap");
  });

  it("gives the UI a think delay per kind of move", () => {
    expect(botThinkDelayHint({ type: "passPriority" }, "basic")).toBeLessThan(
      botThinkDelayHint({ type: "castSpell", card: 1 }, "basic"),
    );
    expect(botThinkDelayHint(null, "basic")).toBe(0);
  });
});

describe("self-play", () => {
  it("CR 104.2a: basic and random bots finish real games with every engine invariant intact, fast", async () => {
    const all: number[] = [];
    for (const seed of [1, 2]) {
      const g = await playBots(seed, ["basic", "random", "random", "threat-aware"], [0, 1, 2, 3], {
        turnCap: 60,
        checkEvery: 3,
        time: true,
      });
      expect(g.end).not.toBe("step cap");
      all.push(...g.decisionMs);
    }
    all.sort((a, b) => a - b);
    // Typical decision under 5 ms (median; the whole view is rebuilt for each one).
    expect(all[all.length >> 1]).toBeLessThan(5);
  }, 120_000);

  it.skipIf(!process.env.ENGINE_BOTS)(
    "CR 104.2a: 100 seeded games, basic vs random vs random vs random: basic wins clearly and games end",
    async () => {
      const games = Number(process.env.ENGINE_BOTS) > 1 ? Number(process.env.ENGINE_BOTS) : 100;
      let basicWins = 0;
      let decided = 0;
      let capped = 0;
      let turns = 0;
      const ms: number[] = [];
      const seatWins = [0, 0, 0, 0];
      for (let g = 0; g < games; g++) {
        const basicSeat = g % 4;
        const levels = [0, 1, 2, 3].map((i) =>
          i === basicSeat ? "basic" : "random",
        ) as engine.bots.BotLevel[];
        const decks = [0, 1, 2, 3].map((i) => (i + Math.floor(g / 4)) % 4);
        const r = await playBots(1000 + g, levels, decks, { turnCap: 200, time: g % 10 === 0 });
        expect(r.end).not.toBe("step cap");
        ms.push(...r.decisionMs);
        turns += r.turns;
        if (r.end === "turn cap") capped++;
        if (r.winner !== null) {
          decided++;
          seatWins[r.winner] = (seatWins[r.winner] ?? 0) + 1;
          if (r.winner === basicSeat) basicWins++;
        }
      }
      ms.sort((a, b) => a - b);
      const share = basicWins / Math.max(1, decided);
      console.log(
        JSON.stringify({
          games,
          decided,
          capped,
          basicWins,
          basicShare: Number(share.toFixed(3)),
          seatWins,
          avgTurns: Number((turns / games).toFixed(1)),
          avgRounds: Number((turns / games / 4).toFixed(1)),
          decisionMedianMs: Number((ms[ms.length >> 1] ?? 0).toFixed(2)),
          decisionP95Ms: Number((ms[Math.floor(ms.length * 0.95)] ?? 0).toFixed(2)),
        }),
      );
      expect(share).toBeGreaterThan(0.4);
      expect(capped).toBeLessThan(games / 10);
    },
    1_800_000,
  );

  it.skipIf(!process.env.ENGINE_BOTS)(
    "CR 104.2a: threat-aware vs basic, two seats each (report only)",
    async () => {
      const games = 40;
      const wins = { basic: 0, "threat-aware": 0, random: 0 };
      let turns = 0;
      for (let g = 0; g < games; g++) {
        const levels = [0, 1, 2, 3].map((i) =>
          (i + g) % 2 === 0 ? "threat-aware" : "basic",
        ) as engine.bots.BotLevel[];
        const decks = [0, 1, 2, 3].map((i) => (i + Math.floor(g / 2)) % 4);
        const r = await playBots(5000 + g, levels, decks, { turnCap: 200 });
        expect(r.end).not.toBe("step cap");
        turns += r.turns;
        if (r.winner !== null) wins[levels[r.winner] ?? "random"]++;
      }
      console.log(JSON.stringify({ games, wins, avgTurns: Number((turns / games).toFixed(1)) }));
    },
    1_800_000,
  );
});
