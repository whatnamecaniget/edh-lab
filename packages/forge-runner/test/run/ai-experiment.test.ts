import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { deckKey } from "@edh-lab/core";
import { afterAll, describe, expect, it } from "vitest";
import { armKey } from "../../src/run/ai.ts";
import {
  type AiExperimentFile,
  aiFamilies,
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
    expect(e.warnings.join(" ")).toMatch(/One dispatch is judged on its own\./);
    expect(e.warnings.join(" ")).not.toMatch(/nights/);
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
    // Capped at what the shards hold (16 x 111 = 1,776): 1,776 / 6 arms -> 296 per arm, so the plan agrees.
    const fit = buildAiExperiment({
      deck: edgar,
      archetypes,
      profiles: PROFILES,
      games: 2192,
      capacity: 1776,
    });
    expect(fit.experiment.design.gamesPerArm).toBe(296);
    expect(fit.experiment.warnings.join(" ")).toMatch(/capped at 1776 \(what the shards can play\)/);
    const { plan: fitted } = buildNightPlan({
      night: "2026-12-06",
      archetypes: fit.archetypes,
      request: fit.request,
      games: fit.request.games,
      gamesPerPod: 2,
      clockSec: 240,
      maxShards: 16,
      shardCapacity: 111,
    });
    expect(fitted.optimise?.gamesPerArm).toBe(fit.experiment.design.gamesPerArm);
    expect(fitted.warnings).toEqual([]);
    const few = gauntlet([edgar, deck("o1"), deck("o2")]);
    expect(() =>
      buildAiExperiment({ deck: edgar, archetypes: few, profiles: PROFILES, games: 1000 }),
    ).toThrow(/at least 3 opponent decks/);
  });
});

/** A night file for experiment `e`: games per arm, wins, timeouts and ms per arm; turns 30 and no unread by default. */
function night(
  e: AiExperimentFile,
  games: number,
  wins: number[],
  timeouts: number[],
  ms: number[],
  over: { turns?: number[]; unread?: number[]; played?: number[] } = {},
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
    // One group is one rotation of an opponent triple, played once by every arm: groups x gamesPerPod = games per arm.
    groups: { planned: games / 2, complete: games / 2 },
    counts: keys.map((key, i) => ({ key, games: over.played?.[i] ?? games, wins: wins[i] ?? 0, nights: 1 })),
    timeouts,
    pace: ms.map((m, i) => ({ turns: over.turns?.[i] ?? 30, msPerGame: m, unread: over.unread?.[i] ?? 0 })),
    inTotals: true,
  };
}

/** Verdict of `arm` against `reference` (labels). */
const verdictOf = (v: ReturnType<typeof aiVerdicts>, arm: string, reference: string) =>
  v.comparisons.find((c) => c.arm.label === arm && c.reference.label === reference);

describe("aiVerdicts and aiReport (T-110)", () => {
  const e = buildAiExperiment({
    deck: edgar,
    archetypes,
    profiles: ["Default", "Reckless"],
    games: 1200,
  }).experiment;
  // Arms: none (baseline), Default, Reckless, mc on; 296 games each.
  const n = e.design.gamesPerArm;
  const q = Math.round(n * 0.25);
  const MS = [30_000, 30_000, 30_000, 30_000];

  it("PENDING without data", () => {
    expect(n).toBe(296);
    expect(aiVerdicts(e, null).decision).toBe("PENDING");
    const text = aiReport({ experiment: e, night: null, profileFiles: {} });
    expect(text).toMatch(/Pending run/);
    expect(text).toMatch(/\*\*PENDING\*\*/);
  });

  it("compares Default and -mc with the baseline, other profiles with Default (and with the baseline for information)", () => {
    expect(
      aiFamilies(e.arms).map((f) => [
        e.arms[f.reference]?.label,
        f.variants.map((k) => e.arms[k]?.label),
        f.counted,
      ]),
    ).toEqual([
      ["none", ["Default", "mc on"], true],
      ["Default", ["Reckless"], true],
      ["none", ["Reckless"], false],
    ]);
    const noDefault = buildAiExperiment({
      deck: edgar,
      archetypes,
      profiles: ["Reckless"],
      games: 1200,
    }).experiment;
    expect(
      aiFamilies(noDefault.arms).map((f) => [
        f.reference,
        f.variants.map((k) => noDefault.arms[k]?.label),
        f.counted,
      ]),
    ).toEqual([[0, ["Reckless", "mc on"], true]]);
  });

  it("judges at the planned sample, alpha split over the counted families; the detectable effect is reported", () => {
    const v = aiVerdicts(e, night(e, n, [q, q, q, q], [4, 4, 4, 4], MS));
    expect(v.families).toBe(2);
    expect(v.familyAlpha).toBeCloseTo(0.025, 10);
    expect(v.comparisons.every((c) => c.complete)).toBe(true);
    expect(v.gamesPlayed).toBe(n);
    expect(v.minDetectableEffect).toBeGreaterThan(0.08);
    expect(v.decision).toBe("STOP");
    expect(v.reason).toMatch(/no setting changes the win rate by \d+\.\d points or more/);
  });

  it("CONTINUE when a profile clearly beats the Default arm", () => {
    const v = aiVerdicts(e, night(e, n, [q, q, Math.round(n * 0.45), q], [5, 5, 5, 5], MS));
    expect(verdictOf(v, "Reckless", "Default")?.verdict).toBe("better");
    expect(verdictOf(v, "Default", "none")?.verdict).toBe("inconclusive");
    expect(v.decision).toBe("CONTINUE");
    expect(v.reason).toMatch(/Reckless is better than Default/);
  });

  it("a profile arm is judged against Default: no change there is no change, even if both differ from the baseline", () => {
    // -a itself matters (Default 40% vs none 25%), Reckless is the same as Default.
    const v = aiVerdicts(e, night(e, n, [q, Math.round(n * 0.4), Math.round(n * 0.4), q], [4, 4, 4, 4], MS));
    expect(verdictOf(v, "Reckless", "Default")?.verdict).toBe("inconclusive");
    expect(verdictOf(v, "Reckless", "none")).toMatchObject({ verdict: "better", counted: false });
    expect(verdictOf(v, "Default", "none")?.verdict).toBe("better");
    expect(v.decision).toBe("CONTINUE");
    expect(v.reason).toBe("Default is better than none");
  });

  describe("clock stops", () => {
    const stops = Math.round(n * 0.5);
    // Baseline decided win rate: q / (n - 4) ≈ 25%.
    const sameDecided = Math.round((q / (n - 4)) * (n - stops));

    it("worse only from clock stops (decided games not worse, slower per turn): worse (clock), not counted", () => {
      const v = aiVerdicts(
        e,
        night(e, n, [q, q, q, sameDecided], [4, 4, 4, stops], [30_000, 30_000, 30_000, 200_000]),
      );
      expect(verdictOf(v, "mc on", "none")?.verdict).toBe("worse (clock)");
      expect(v.decision).toBe("STOP");
      expect(v.reason).toMatch(/mc on only lose games to the clock/);
    });

    it("stays worse (and counts) when the decided games are worse too", () => {
      const v = aiVerdicts(
        e,
        night(e, n, [q, q, q, 10], [4, 4, 4, stops], [30_000, 30_000, 30_000, 200_000]),
      );
      expect(verdictOf(v, "mc on", "none")?.verdict).toBe("worse");
      expect(v.decision).toBe("CONTINUE");
    });

    it("stays worse (and counts) when the arm is not slower per turn", () => {
      // Same Forge time per turn as the baseline (more turns, not slower turns).
      const v = aiVerdicts(
        e,
        night(e, n, [q, q, q, sameDecided], [4, 4, 4, stops], [30_000, 30_000, 30_000, 60_000], {
          turns: [30, 30, 30, 60],
        }),
      );
      expect(verdictOf(v, "mc on", "none")?.verdict).toBe("worse");
      expect(v.decision).toBe("CONTINUE");
    });
  });

  it("PENDING while results are unread (more than 1% of an arm's games) or an arm is short of the planned games", () => {
    const unread = aiVerdicts(e, night(e, n, [q, q, 0, q], [4, 4, 4, 4], MS, { unread: [0, 0, n, 0] }));
    expect(unread.decision).toBe("PENDING");
    expect(unread.reason).toMatch(/could not read the result of 296 of 296 games of Reckless/);
    const fewUnread = aiVerdicts(e, night(e, n, [q, q, q, q], [4, 4, 4, 4], MS, { unread: [0, 2, 0, 0] }));
    expect(fewUnread.decision).toBe("STOP");
    const short = aiVerdicts(e, night(e, n, [q, q, q, q], [4, 4, 4, 4], MS, { played: [n, n, n - 8, n] }));
    expect(short.decision).toBe("PENDING");
    expect(short.reason).toMatch(/288 of the 296 planned games/);
    expect(verdictOf(short, "Reckless", "Default")?.complete).toBe(false);
  });

  it("the report has the arm and verdict tables, the cost of -mc, the profiles' differing properties and the decision", () => {
    const text = aiReport({
      experiment: e,
      night: night(e, n, [q, q, q, q], [4, 4, 4, 9], [30_000, 30_000, 30_000, 90_000]),
      profileFiles: { Default: "PlayAggro=false\nChance=1\n", Reckless: "PlayAggro=true\nChance=1\n" },
      forgeVersion: "2.0.16",
      probe: "-a  AI profile per player",
    });
    expect(text).toMatch(
      /\| Arm \| Setting \| Games \| Wins \| Win rate \(95% CI\) \| Win rate, decided games/,
    );
    expect(text).toMatch(/\| Arm \| Compared with \| Counted \| Diff, points \(CI\) \| Adj\. p better/);
    expect(text).toMatch(/\| Reckless \| Default \| yes \|/);
    expect(text).toMatch(/\| Reckless \| none \| no \(information\) \|/);
    expect(text).toMatch(/\| ai-mc-on \| mc on \| 296 \|/);
    expect(text).toMatch(/mc on: 90\.0 s a game vs 30\.0 s \(3\.00x\)/);
    expect(text).toMatch(/detect a win-rate change of \d+\.\d points/);
    expect(text).toMatch(/\| PlayAggro \| false \| true \|/);
    expect(text).not.toMatch(/\| Chance \|/);
    expect(text).toMatch(/\*\*STOP\*\*/);
    expect(text).toMatch(/Forge 2\.0\.16/);
  });

  it("the plan's games per arm are groups x gamesPerPod: a night that matches the experiment has no warning", () => {
    const nf = night(e, n, [q, q, q, q], [4, 4, 4, 4], MS);
    expect(nf.groups).toEqual({ planned: n / 2, complete: n / 2 });
    const text = aiReport({ experiment: e, night: nf, profileFiles: {} });
    expect(text).not.toMatch(/the plan gave/);
    const off = aiReport({
      experiment: e,
      night: { ...nf, groups: { planned: n / 2 + 1, complete: n / 2 + 1 } },
      profileFiles: {},
    });
    expect(off).toMatch(/warning: the plan gave 298 games per arm, the experiment expected 296\./);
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
    // The plan CLI's capacity options cap the games: 2 shards x floor(2 x 100 / 1.8) = 222 -> 4 arms x 48.
    expect(
      await main(
        [
          "prepare",
          "--archetypes",
          "archetypes.json",
          "--profiles-dir",
          "ai",
          "--out",
          "exp2",
          "--games",
          "2000",
          "--max-shards",
          "2",
          "--min-per-game",
          "1.8",
        ],
        io,
      ),
    ).toBe(0);
    expect(JSON.parse(outLines.at(-1) as string)).toMatchObject({ gamesPerArm: 48, games: 192 });
    expect(await main(["prepare", "--mc", "sometimes"], io)).toBe(2);
    expect(await main(["nope"], io)).toBe(2);
  });
});
