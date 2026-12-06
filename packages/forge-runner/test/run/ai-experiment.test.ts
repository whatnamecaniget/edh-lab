import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { deckKey } from "@edh-lab/core";
import { afterAll, describe, expect, it } from "vitest";
import { armKey } from "../../src/run/ai.ts";
import {
  type AiExperimentFile,
  aiReport,
  aiVerdicts,
  buildAiExperiment,
  MAX_AI_EXPERIMENT_GAMES,
  resolveDeck,
} from "../../src/run/ai-experiment.ts";
import { main } from "../../src/run/cli-ai.ts";
import { experimentId, type OptimiseNightFile, optimiseFileName } from "../../src/run/merge.ts";
import { buildNightPlan } from "../../src/run/plan.ts";
import { cleanTmp, deck, gauntlet, tmp } from "./helpers.ts";

afterAll(cleanTmp);

const archetypes = gauntlet([
  { ...deck("edgar"), name: "Edgar Markov" },
  { ...deck("krenko"), name: "Krenko, Mob Boss" },
  ...Array.from({ length: 8 }, (_, i) => deck(`arch-${i + 1}`)),
]);
const PROFILES = ["Default", "Cautious", "Reckless", "Experimental"];
const edgar = archetypes.decks[0] as (typeof archetypes.decks)[number];

describe("resolveDeck", () => {
  it("finds an archetype by id, exact name or a unique part of a name", () => {
    expect(resolveDeck(archetypes, "edgar").id).toBe("edgar");
    expect(resolveDeck(archetypes, "edgar markov").id).toBe("edgar");
    expect(resolveDeck(archetypes, "Commander krenko").id).toBe("krenko");
    expect(resolveDeck(archetypes, "Mob").id).toBe("krenko");
    expect(() => resolveDeck(archetypes, "Atraxa")).toThrow(/no archetype deck matches/);
    expect(() => resolveDeck(archetypes, "arch-")).toThrow(/matches 8 decks/);
  });
});

describe("buildAiExperiment (T-110)", () => {
  const made = buildAiExperiment({ deck: edgar, archetypes, profiles: PROFILES, games: 1728 });
  const e = made.experiment;

  it("plays the deck as a baseline plus one arm per profile and per Monte Carlo mode, each with its own key", () => {
    expect(e.arms.map((a) => [a.id, a.label, a.role])).toEqual([
      ["ai-base", "none", "baseline"],
      ["ai-p-default", "Default", "variant"],
      ["ai-p-cautious", "Cautious", "variant"],
      ["ai-p-reckless", "Reckless", "variant"],
      ["ai-p-experimental", "Experimental", "variant"],
      ["ai-mc-on", "mc on", "variant"],
    ]);
    expect(e.arms[0]?.key).toBe(deckKey(edgar));
    expect(e.arms[3]?.key).toBe(armKey({ ...edgar, ai: { profile: "Reckless" } }));
    expect(new Set(e.arms.map((a) => a.key)).size).toBe(6);
    expect(e.deck).toEqual({ id: "edgar", name: "Edgar Markov", key: deckKey(edgar) });
  });

  it("sizes the games with designExperiment at 8 seats (4 seats x 2 games a pod) within the budget", () => {
    expect(e.design.seats).toBe(8);
    expect(e.design.gamesPerArm % 8).toBe(0);
    expect(e.design.gamesPerArm).toBe(288);
    expect(made.request.games).toBe(288 * 6);
    expect(e.design.minDetectableEffect).toBeGreaterThan(0.05);
    expect(e.warnings.join(" ")).toMatch(/enough to detect a gain of/);
  });

  it("is a valid optimise request against the other archetypes, which the planner plays with equal games per arm", () => {
    expect(made.request.purpose).toBe("optimise");
    expect(made.request.gauntlet.decks.map((d) => d.key)).toEqual(e.arms.map((a) => a.key));
    expect(made.archetypes.decks.map((d) => d.id)).not.toContain("edgar");
    expect(made.archetypes.decks).toHaveLength(9);
    const { plan } = buildNightPlan({
      night: "2026-12-06",
      archetypes: made.archetypes,
      request: made.request,
      games: made.request.games,
      gamesPerPod: 2,
      clockSec: 240,
      maxShards: 16,
      shardCapacity: 111,
    });
    expect(plan.optimise?.gamesPerArm).toBe(288);
    expect(plan.pods).toHaveLength((288 * 6) / 2);
    // Nothing else is planned: the experiment is the whole budget.
    expect(plan.pods.every((p) => p.id.includes("-r"))).toBe(true);
  });

  it("never plans more than the nightly's games, and refuses what cannot be a fair experiment", () => {
    const big = buildAiExperiment({ deck: edgar, archetypes, profiles: PROFILES, games: 50_000 });
    expect(big.request.games).toBeLessThanOrEqual(MAX_AI_EXPERIMENT_GAMES);
    expect(big.experiment.warnings.join(" ")).toMatch(/capped at 2192/);
    expect(() => buildAiExperiment({ deck: edgar, archetypes, profiles: [], mc: [], games: 1000 })).toThrow(
      /at least one profile or Monte Carlo mode/,
    );
    expect(() => buildAiExperiment({ deck: edgar, archetypes, profiles: ["-x"], games: 1000 })).toThrow(
      /not an AI profile name/,
    );
    expect(() => buildAiExperiment({ deck: edgar, archetypes, profiles: PROFILES, games: 40 })).toThrow(
      /budget is too small/,
    );
    const noDefault = buildAiExperiment({ deck: edgar, archetypes, profiles: ["Reckless"], games: 1000 });
    expect(noDefault.experiment.warnings.join(" ")).toMatch(/no Default\.ai among the profiles/);
    const few = gauntlet([edgar, deck("o1"), deck("o2")]);
    expect(() =>
      buildAiExperiment({ deck: edgar, archetypes: few, profiles: PROFILES, games: 1000 }),
    ).toThrow(/at least 3 opponent decks/);
  });
});

/** A night file for experiment `e`: wins and timeouts per arm (games each), pace from ms. */
function night(
  e: AiExperimentFile,
  games: number,
  wins: number[],
  timeouts: number[],
  ms: number[],
): OptimiseNightFile {
  const keys = e.arms.map((a) => a.key);
  return {
    schema: 1,
    date: "2026-12-06",
    experiment: experimentId(keys[0] as string, keys.slice(1)),
    baseline: keys[0] as string,
    arms: e.arms.map((a) => ({
      key: a.key,
      id: a.id,
      name: a.name,
      role: a.role,
      ...(a.ai ? { ai: a.ai } : {}),
    })),
    gamesPerPod: 2,
    groups: { planned: games / 8, complete: games / 8 },
    counts: keys.map((key, i) => ({ key, games, wins: wins[i] ?? 0, nights: 1 })),
    timeouts,
    pace: ms.map((m) => ({ turns: 30, msPerGame: m })),
    inTotals: true,
  };
}

describe("aiVerdicts and aiReport (T-110)", () => {
  const e = buildAiExperiment({
    deck: edgar,
    archetypes,
    profiles: ["Default", "Reckless"],
    games: 1200,
  }).experiment;
  // Arms: base, Default, Reckless, mc on; 296 games each... use what the design gave.
  const n = e.design.gamesPerArm;

  it("PENDING without data", () => {
    expect(aiVerdicts(e, null).decision).toBe("PENDING");
    const text = aiReport({ experiment: e, night: null, profileFiles: {} });
    expect(text).toMatch(/Pending run/);
    expect(text).toMatch(/\*\*PENDING\*\*/);
  });

  it("CONTINUE when a setting clearly changes the win rate (judge: better at Holm-adjusted p < 0.05)", () => {
    const q = Math.round(n * 0.25);
    const v = aiVerdicts(
      e,
      night(e, n, [q, q, Math.round(n * 0.45), q], [5, 5, 5, 5], [30_000, 30_000, 29_000, 95_000]),
    );
    expect(v.rows.map((r) => r.verdict)).toEqual([null, "inconclusive", "better", "inconclusive"]);
    expect(v.decision).toBe("CONTINUE");
    expect(v.reason).toMatch(/Reckless is better/);
    expect(v.rows[3]?.timeRatio).toBeCloseTo(95 / 30, 5);
  });

  it("STOP when every setting is inconclusive; a worse result that comes from clock stops does not count", () => {
    const q = Math.round(n * 0.25);
    const same = aiVerdicts(
      e,
      night(e, n, [q, q + 2, q - 3, q], [4, 4, 4, 4], [30_000, 30_000, 30_000, 60_000]),
    );
    expect(same.decision).toBe("STOP");
    // mc on: many clock stops (games nobody won), so it wins less: "worse (clock)", still STOP.
    const slow = aiVerdicts(
      e,
      night(
        e,
        n,
        [q, q, q, Math.round(n * 0.1)],
        [4, 4, 4, Math.round(n * 0.5)],
        [30_000, 30_000, 30_000, 200_000],
      ),
    );
    expect(slow.rows[3]?.verdict).toBe("worse (clock)");
    expect(slow.decision).toBe("STOP");
    expect(slow.reason).toMatch(/mc on only lose games to the clock/);
    // A worse result without extra clock stops is a real change.
    const worse = aiVerdicts(
      e,
      night(e, n, [q, q, Math.round(n * 0.08), q], [4, 4, 4, 4], [30_000, 30_000, 30_000, 60_000]),
    );
    expect(worse.rows[2]?.verdict).toBe("worse");
    expect(worse.decision).toBe("CONTINUE");
  });

  it("the report has the verdict table, the cost of -mc, the profiles' differing properties and the decision", () => {
    const q = Math.round(n * 0.25);
    const text = aiReport({
      experiment: e,
      night: night(e, n, [q, q, q, q], [4, 4, 4, 9], [30_000, 30_000, 30_000, 90_000]),
      profileFiles: { Default: "PlayAggro=false\nChance=1\n", Reckless: "PlayAggro=true\nChance=1\n" },
      forgeVersion: "2.0.16",
      probe: "-a  AI profile per player",
    });
    expect(text).toMatch(
      /\| Arm \| Setting \| Games \| Wins \| Win rate \(95% CI\) \| Diff, points \(CI\) \| Adj\. p better/,
    );
    expect(text).toMatch(/\| ai-mc-on \| mc on \| \d+ \|/);
    expect(text).toMatch(/mc on: 90\.0 s a game vs 30\.0 s \(3\.00x\)/);
    expect(text).toMatch(/\| PlayAggro \| false \| true \|/);
    expect(text).not.toMatch(/\| Chance \|/);
    expect(text).toMatch(/\*\*STOP\*\*/);
    expect(text).toMatch(/Forge 2\.0\.16/);
  });
});

describe("cli-ai prepare and report (T-110)", () => {
  it("writes the request, opponents and experiment, then a pending report and a judged one", async () => {
    const dir = tmp();
    const profilesDir = join(dir, "ai");
    mkdirSync(profilesDir);
    writeFileSync(join(profilesDir, "Default.ai"), "PlayAggro=false\n");
    writeFileSync(join(profilesDir, "Reckless.ai"), "PlayAggro=true\n");
    writeFileSync(join(profilesDir, "notes.txt"), "not a profile");
    writeFileSync(join(dir, "archetypes.json"), JSON.stringify(archetypes));
    const outLines: string[] = [];
    const errLines: string[] = [];
    const io = { cwd: dir, out: (s: string) => outLines.push(s), err: (s: string) => errLines.push(s) };
    const code = await main(
      [
        "prepare",
        "--archetypes",
        "archetypes.json",
        "--profiles-dir",
        "ai",
        "--out",
        "exp",
        "--games",
        "1024",
      ],
      io,
    );
    expect(errLines.filter((l) => !l.startsWith("warning:"))).toEqual([]);
    expect(code).toBe(0);
    const summary = JSON.parse(outLines[0] as string);
    expect(summary).toMatchObject({ deck: "Edgar Markov", arms: ["none", "Default", "Reckless", "mc on"] });
    const e = JSON.parse(readFileSync(join(dir, "exp", "experiment.json"), "utf8")) as AiExperimentFile;
    const request = JSON.parse(readFileSync(join(dir, "exp", "request.json"), "utf8"));
    expect(request.gauntlet.decks).toHaveLength(4);
    expect(JSON.parse(readFileSync(join(dir, "exp", "archetypes.json"), "utf8")).decks).toHaveLength(9);

    const report = [
      "report",
      "--experiment",
      "exp/experiment.json",
      "--night-dir",
      "pub",
      "--date",
      "2026-12-06",
    ];
    expect(await main([...report, "--profiles-dir", "ai", "--out", "pub/report.md"], io)).toBe(0);
    expect(readFileSync(join(dir, "pub", "report.md"), "utf8")).toMatch(/Pending run/);
    expect(JSON.parse(outLines.at(-1) as string).decision).toBe("PENDING");

    const n = e.design.gamesPerArm;
    const file = night(e, n, [n / 4, n / 4, n / 4, n / 4], [0, 0, 0, 0], [1, 1, 1, 1]);
    const keys = e.arms.map((a) => a.key);
    mkdirSync(join(dir, "pub"), { recursive: true });
    writeFileSync(
      join(dir, "pub", optimiseFileName("2026-12-06", experimentId(keys[0] as string, keys.slice(1)))),
      gzipSync(JSON.stringify(file)),
    );
    expect(await main([...report, "--profiles-dir", "ai", "--out", "pub/report.md"], io)).toBe(0);
    expect(JSON.parse(outLines.at(-1) as string).decision).toBe("STOP");
    expect(readFileSync(join(dir, "pub", "report.md"), "utf8")).toMatch(/\| PlayAggro \| false \| true \|/);
    expect(await main(["prepare", "--mc", "sometimes"], io)).toBe(2);
    expect(await main(["nope"], io)).toBe(2);
  });
});
