import { deckKey } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { simArgs } from "../../src/forge.ts";
import { armKey } from "../../src/run/ai.ts";
import { mergeNight, type ShardOutput } from "../../src/run/merge.ts";
import { buildNightPlan, type ForgeRequest, parseRequest, type RequestDeck } from "../../src/run/plan.ts";
import type { GameRecord } from "../../src/run/types.ts";
import { deck, gauntlet } from "./helpers.ts";

const NIGHT = "2026-12-06";
const base = deck("base", [{ name: "Sol Ring" }]);
const withAi = (id: string, ai: RequestDeck["ai"]): RequestDeck => ({ ...base, id, ...(ai ? { ai } : {}) });
const req = (decks: RequestDeck[], over: Partial<ForgeRequest> = {}): ForgeRequest => ({
  schema: 1,
  games: 96,
  opponents: "archetypes",
  purpose: "optimise",
  gauntlet: gauntlet(decks),
  ...over,
});
const raw = (r: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(r));
const arms = [
  withAi("ai-base", undefined),
  withAi("ai-p-reckless", { profile: "Reckless" }),
  withAi("ai-mc-on", { mc: "on" }),
];

describe("request decks with ai (T-110)", () => {
  it("parse, keep their setting and get the arm key (deckKey + AI tag)", () => {
    const r = parseRequest(raw(req(arms)));
    expect(r.gauntlet.decks.map((d) => d.ai)).toEqual([undefined, { profile: "Reckless" }, { mc: "on" }]);
    expect(r.gauntlet.decks.map((d) => d.key)).toEqual(arms.map((d) => armKey(d)));
    expect(r.gauntlet.decks[0]?.key).toBe(deckKey(base));
    expect(r.gauntlet.decks[1]?.key).toBe(`${deckKey(base)}+ai:profile=Reckless`);
  });

  it("round-trip: a parsed request written as JSON parses to the same request", () => {
    const once = parseRequest(raw(req(arms)));
    expect(parseRequest(raw(once))).toEqual(once);
    // A plain request with ai round-trips too, and gets no key unless it sent one.
    const plain = parseRequest(raw(req([withAi("mine", { profile: "Cautious" })], { purpose: undefined })));
    expect(plain.gauntlet.decks[0]).toEqual(withAi("mine", { profile: "Cautious" }));
    expect(parseRequest(raw(plain))).toEqual(plain);
  });

  it("one list under different AI settings is different arms; the same list and setting twice is refused", () => {
    expect(() => parseRequest(raw(req(arms)))).not.toThrow();
    expect(() => parseRequest(raw(req([arms[0] as RequestDeck, withAi("copy", undefined)])))).toThrow(
      /decks 1 and 2 have the same list and AI setting/,
    );
    expect(() =>
      parseRequest(
        raw(req([arms[0] as RequestDeck, withAi("r1", { mc: "on" }), withAi("r2", { mc: "on" })])),
      ),
    ).toThrow(/decks 2 and 3 have the same list and AI setting/);
  });

  it("a key without the AI tag (the plain deckKey) on a deck with ai is refused", () => {
    const bad = { ...withAi("ai-p-reckless", { profile: "Reckless" }), key: deckKey(base) };
    expect(() => parseRequest(raw(req([arms[0] as RequestDeck, bad])))).toThrow(
      /deck 2 \(ai-p-reckless\).*does not match its list and AI setting/,
    );
  });

  it("refuses a bad ai, naming the deck", () => {
    expect(() =>
      parseRequest(raw(req([arms[0] as RequestDeck, { ...base, id: "x", ai: { mc: "yes" } } as never]))),
    ).toThrow(/request: deck 2 has no valid ai \(mc must be/);
    expect(() =>
      parseRequest(raw(req([arms[0] as RequestDeck, { ...base, id: "x", ai: {} } as never]))),
    ).toThrow(/request: deck 2 has no valid ai \(needs profile or mc\)/);
  });

  it("refuses request decks that can share a pod with different Monte Carlo modes", () => {
    const two = [withAi("p1", { mc: "on" }), { ...deck("p2"), ai: { mc: "max" as const } }];
    expect(() => parseRequest(raw(req(two, { purpose: undefined, opponents: "both" })))).toThrow(
      /different Monte Carlo modes \(on, max\)/,
    );
    // Against archetypes only they never meet.
    expect(() => parseRequest(raw(req(two, { purpose: undefined, opponents: "archetypes" })))).not.toThrow();
  });

  it("without ai nothing changes: no ai field, plain deckKey, and Forge gets no -a or -mc", () => {
    const plainArms = [base, deck("v", [{ name: "Mind Stone" }])];
    const r = parseRequest(raw(req(plainArms)));
    expect(r.gauntlet.decks.map((d) => d.key)).toEqual(plainArms.map((d) => deckKey(d)));
    expect(r.gauntlet.decks.some((d) => "ai" in d)).toBe(false);
    const args = simArgs({ jar: "f.jar", deckDir: "/d", decks: ["a", "b", "c", "d"] });
    expect(args).not.toContain("-a");
    expect(args).not.toContain("-mc");
  });
});

describe("planning and merging an AI experiment (T-110)", () => {
  const archetypes = gauntlet(Array.from({ length: 6 }, (_, i) => deck(`arch-${i + 1}`)));
  const out = buildNightPlan({
    night: NIGHT,
    archetypes,
    request: parseRequest(raw(req(arms))),
    games: 96,
    gamesPerPod: 2,
    clockSec: 240,
    maxShards: 4,
    shardCapacity: 100,
  });
  const o = out.plan.optimise;

  it("records each arm's setting and arm key in the plan, and keeps the setting on the decks for the shards", () => {
    expect(o?.arms).toEqual([
      { id: "ai-base", key: deckKey(base), role: "baseline" },
      {
        id: "ai-p-reckless",
        key: armKey(arms[1] as RequestDeck),
        role: "variant",
        ai: { profile: "Reckless" },
      },
      { id: "ai-mc-on", key: armKey(arms[2] as RequestDeck), role: "variant", ai: { mc: "on" } },
    ]);
    // 96 games / (2 x 4 x 3 arms) = 4 triples: 32 games per arm (a multiple of 8).
    expect(o?.gamesPerArm).toBe(32);
    const decks = out.decks.decks as RequestDeck[];
    expect(decks.find((d) => d.id === "ai-p-reckless")?.ai).toEqual({ profile: "Reckless" });
    expect(decks.find((d) => d.id === "ai-base")?.ai).toBeUndefined();
  });

  it("merges per arm: setting, wins, timeouts and pace (mean turns, ms per game)", () => {
    const byId = new Map(out.plan.pods.map((p) => [p.id, p]));
    const results: GameRecord[] = [];
    for (const group of o?.groups ?? []) {
      group.forEach((podId, arm) => {
        const p = byId.get(podId);
        if (!p) throw new Error("pod");
        const me = p.seats.indexOf(arms[arm]?.id as string);
        for (let n = 1; n <= 2; n++) {
          // Reckless wins every game; mc on is 3x slower and its second games hit the clock.
          const timeout = arm === 2 && n === 2;
          results.push({
            podId: `${podId}-g${n}`,
            seats: p.seats,
            winner: timeout ? null : arm === 1 ? me : (me + 1) % 4,
            turns: timeout ? 30 : 20,
            endReason: timeout ? "timeout" : "life",
            ms: arm === 2 ? 90_000 : 30_000,
          });
        }
      });
    }
    const shard: ShardOutput = {
      shard: {
        pods: 0,
        played: 0,
        skipped: [],
        games: results.length,
        timeouts: 0,
        retries: 0,
        failures: [],
        unknownCards: {},
        logs: [],
        replays: [],
        ms: 1,
      },
      results,
    };
    const m = mergeNight({ plan: out.plan, decks: out.decks, shards: [shard] });
    expect(m.optimise?.arms.map((a) => a.ai)).toEqual([undefined, { profile: "Reckless" }, { mc: "on" }]);
    expect(m.optimise?.counts.map((c) => [c.games, c.wins])).toEqual([
      [32, 0],
      [32, 32],
      [32, 0],
    ]);
    expect(m.optimise?.timeouts).toEqual([0, 0, 16]);
    // A game whose result the parser could not read is counted per arm (the AI report waits on it).
    const unreadGame = { ...(results[0] as GameRecord), winner: null, endReason: "unknown" };
    const m2 = mergeNight({
      plan: out.plan,
      decks: out.decks,
      shards: [{ ...shard, results: [unreadGame, ...results.slice(1)] }],
    });
    expect(m2.optimise?.pace?.map((p) => p.unread)).toEqual([1, 0, 0]);
    expect(m.optimise?.pace).toEqual([
      { turns: 20, msPerGame: 30_000, unread: 0 },
      { turns: 20, msPerGame: 30_000, unread: 0 },
      { turns: 25, msPerGame: 90_000, unread: 0 },
    ]);
  });
});

describe("simArgs -a and -mc (T-110)", () => {
  const b = { jar: "f.jar", deckDir: "/d", decks: ["1.dck", "2.dck", "3.dck", "4.dck"], seed: 3 };

  it("passes one profile per deck in seat order, and the Monte Carlo mode", () => {
    const args = simArgs({
      ...b,
      aiProfiles: ["Default", "Reckless", "Default", "Default"],
      mc: "on",
      quiet: true,
    });
    expect(args.slice(args.indexOf("-s"))).toEqual([
      "-s",
      "3",
      "-a",
      "Default",
      "Reckless",
      "Default",
      "Default",
      "-mc",
      "on",
      "-q",
    ]);
  });

  it("refuses a profile list of the wrong length or a name Forge would read as a flag", () => {
    expect(() => simArgs({ ...b, aiProfiles: ["Default"] })).toThrow(/one AI profile per deck: 1 for 4/);
    expect(() => simArgs({ ...b, aiProfiles: ["Default", "-q", "Default", "Default"] })).toThrow(
      /not an AI profile/,
    );
  });
});
