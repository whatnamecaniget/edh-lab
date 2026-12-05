import { describe, expect, it } from "vitest";
import { compareToBaseline, mergeResults } from "../gauntlet/stats.ts";
import type { PodResult } from "../gauntlet/types.ts";
import { DEFAULT_WEIGHTS } from "./model.ts";
import {
  buildMatchupReport,
  type Claim,
  classifyHeadToHead,
  type MatchupReport,
  type MatchupReportInput,
  MIN_CLAIM_GAMES,
  reportProblems,
} from "./report.ts";
import { deck } from "./test-utils.ts";
import type { DeckFeatures } from "./types.ts";

const S = "Subject deck";
const ATRAXA = "Atraxa, Grand Unifier";

/** Deck names that are never part of any input below; no report text may mention them. */
const DECOYS = ["Kinnan, Bonder Prodigy", "Sol Ring", "Thassa's Oracle", "Yuriko, the Tiger's Shadow"];

/**
 * `n` pods of [S, opp, f1, f2] (fillers rotate so no filler pair dominates). `sWins` pods won by S,
 * `oppWins` by opp, `draws` with no winner, the rest by a filler. S wins on `sTurn`, others on `oTurn`.
 */
function series(
  prefix: string,
  opp: string,
  n: number,
  o: { sWins: number; oppWins?: number; draws?: number; sTurn?: number; oTurn?: number },
  fillers: readonly string[] = ["Filler 1", "Filler 2", "Filler 3", "Filler 4"],
): PodResult[] {
  const oppWins = o.oppWins ?? 0;
  const draws = o.draws ?? 0;
  return Array.from({ length: n }, (_, i): PodResult => {
    const f1 = fillers[i % fillers.length] as string;
    const f2 = fillers[(i + 1) % fillers.length] as string;
    const seats = [S, opp, f1, f2];
    let winner: number | null;
    if (i < o.sWins) winner = 0;
    else if (i < o.sWins + oppWins) winner = 1;
    else if (i < o.sWins + oppWins + draws) winner = null;
    else winner = 2 + (i % 2);
    const turns = winner === 0 ? (o.sTurn ?? 9) : (o.oTurn ?? 9);
    return { podId: `${prefix}-${i}`, seats, winner, turns, endReason: winner === null ? "timeout" : "win" };
  });
}

function report(pods: PodResult[], extra: Partial<MatchupReportInput> = {}): MatchupReport {
  return buildMatchupReport({ subject: S, stats: mergeResults(pods), pods, ...extra });
}

const allClaims = (r: MatchupReport): Claim[] => [...r.beats, ...r.losesTo, ...r.pros, ...r.cons];
const about = (claims: Claim[], d: string): Claim | undefined => claims.find((c) => c.opponent === d);

function inputDecks(input: MatchupReportInput): Set<string> {
  const out = new Set<string>([input.subject]);
  for (const s of input.stats) {
    out.add(s.deck);
    for (const k of Object.keys(s.vsDeck)) out.add(k);
  }
  for (const p of input.pods) for (const d of p.seats) out.add(d);
  for (const k of input.features?.keys() ?? []) out.add(k);
  return out;
}

/** The invariants every report must keep (the card's rules), checked independently of `reportProblems`. */
function expectHonest(r: MatchupReport, input: MatchupReportInput): void {
  const podIds = new Set(input.pods.map((p) => p.podId));
  const decks = inputDecks(input);
  for (const c of [...allClaims(r), ...r.threats]) {
    expect(c.evidence.length, c.text).toBeGreaterThanOrEqual(1);
    for (const e of c.evidence) {
      for (const id of e.podIds ?? []) expect(podIds.has(id), `${c.text}: pod ${id}`).toBe(true);
      if (e.deck !== undefined) expect(decks.has(e.deck), `${c.text}: deck ${e.deck}`).toBe(true);
    }
    for (const d of DECOYS) expect(c.text).not.toContain(d);
    expect(c.text).toMatch(/^[A-Z0-9]/);
  }
  for (const c of allClaims(r)) {
    if (c.strength === "model-only") expect(c.text).toMatch(/^Model estimates/);
    else expect(c.text).not.toMatch(/[Mm]odel estimates/);
  }
  expect(reportProblems(r, input)).toEqual([]);
}

describe("classifyHeadToHead", () => {
  it("3 wins of 4 clears 25% on Wilson but not on the exact test (p = 0.051): no strong claim", () => {
    const c = compareToBaseline(3, 4, 0.25);
    expect(c.interval.lo).toBeGreaterThan(0.25);
    expect(c.pValue).toBeGreaterThan(0.05);
    expect(classifyHeadToHead(3, 4, 0.25).strength).not.toBe("strong");
  });

  it(`needs ${MIN_CLAIM_GAMES} games for a strong claim, however lopsided`, () => {
    expect(classifyHeadToHead(29, 29, 0.25)).toMatchObject({ strength: "weak", direction: "above" });
    expect(classifyHeadToHead(20, 30, 0.25)).toMatchObject({ strength: "strong", direction: "above" });
    expect(classifyHeadToHead(0, 30, 0.25)).toMatchObject({ strength: "strong", direction: "below" });
  });

  it("needs both a Wilson interval clear of the baseline and exact p < 0.05", () => {
    // 13 of 30 = 43%: Wilson 27-61% clears 25%, exact p ~ 0.03 -> strong.
    expect(classifyHeadToHead(13, 30, 0.25).strength).toBe("strong");
    // 11 of 30 = 37%: neither clears -> at most weak.
    expect(classifyHeadToHead(11, 30, 0.25).strength).not.toBe("strong");
  });

  it("omits a matchup that sits on the baseline", () => {
    expect(classifyHeadToHead(30, 120, 0.25).strength).toBeNull();
    expect(classifyHeadToHead(1, 4, 0.25).strength).toBeNull();
  });
});

describe("buildMatchupReport: Forge head-to-head", () => {
  it("states a strong 'beats' claim with games, interval and pod evidence", () => {
    const pods = series("a", ATRAXA, 120, { sWins: 60, oppWins: 10 });
    const input = { subject: S, stats: mergeResults(pods), pods };
    const r = buildMatchupReport(input);
    expect(r.games).toBe(120);
    expect(r.winRate.p).toBeCloseTo(0.5, 12);
    const c = about(r.beats, ATRAXA);
    expect(c?.strength).toBe("strong");
    expect(c?.text).toMatch(/^Wins 50% of 120 games \(\d+-\d+%\) against Atraxa, Grand Unifier\./);
    const stats = c?.evidence.find((e) => e.kind === "stats");
    expect(stats).toMatchObject({ deck: ATRAXA, games: 120, wins: 60 });
    expect(stats?.interval?.[0]).toBeGreaterThan(r.baseline);
    const podEv = c?.evidence.find((e) => e.kind === "pods");
    expect(podEv?.podIds).toHaveLength(120);
    expect(about(r.losesTo, ATRAXA)).toBeUndefined();
    expectHonest(r, input);
  });

  it("states a strong 'loses to' claim when the interval sits below the baseline", () => {
    const pods = [
      ...series("a", "Ur-Dragon", 60, { sWins: 2, oppWins: 40 }),
      ...series("b", "Edgar Markov", 60, { sWins: 15 }),
    ];
    const r = report(pods);
    const c = about(r.losesTo, "Ur-Dragon");
    expect(c?.strength).toBe("strong");
    expect(c?.text).toMatch(/^Wins 3% of 60 games \(\d+-\d+%\) against Ur-Dragon\./);
    expect(about(r.beats, "Ur-Dragon")).toBeUndefined();
    expectHonest(r, { subject: S, stats: mergeResults(pods), pods });
  });

  it("never makes a strong claim under 30 games; a lopsided small sample is 'weak' and worded as a sign", () => {
    const pods = [...series("a", "Small", 20, { sWins: 12 }), ...series("b", "Tiny", 4, { sWins: 3 })];
    const r = report(pods);
    const small = about(r.beats, "Small");
    expect(small?.strength).toBe("weak");
    expect(small?.text).toMatch(/^Early sign: wins 60% of 20 games/);
    expect(about(allClaims(r), "Tiny")).toBeUndefined();
    for (const c of allClaims(r)) {
      if (c.strength !== "strong") continue;
      const s = c.evidence.find((e) => e.kind === "stats");
      expect(s?.games ?? 0).toBeGreaterThanOrEqual(MIN_CLAIM_GAMES);
    }
  });

  it("uses the draw-adjusted baseline (1 - drawRate) / 4", () => {
    // Half of all games end with no winner: the fair share is 12.5%, so 20% wins is above it.
    const pods = series("a", ATRAXA, 200, { sWins: 40, oppWins: 30, draws: 100 });
    const r = report(pods);
    expect(r.drawRate).toBeCloseTo(0.5, 12);
    expect(r.baseline).toBeCloseTo(0.125, 12);
    expect(about(r.beats, ATRAXA)?.strength).toBe("strong");
    expect(about(r.beats, ATRAXA)?.text).toContain("Fair share is 13%");
  });

  it("falls back to merging the pods when the stats lack the subject", () => {
    const pods = series("a", ATRAXA, 40, { sWins: 25 });
    const r = buildMatchupReport({ subject: S, stats: [], pods });
    expect(r.games).toBe(40);
    expect(about(r.beats, ATRAXA)?.strength).toBe("strong");
  });

  it("an empty input gives an empty, honest report", () => {
    const r = buildMatchupReport({ subject: S, stats: [], pods: [] });
    expect(r).toMatchObject({
      games: 0,
      beats: [],
      losesTo: [],
      pros: [],
      cons: [],
      threats: [],
      model: null,
    });
    expect(r.winRate).toEqual({ p: 0, lo: 0, hi: 1 });
  });
});

describe("buildMatchupReport: pros and cons from Forge", () => {
  it("a significantly high overall win rate is a pro; a low one a con", () => {
    const good = series("a", ATRAXA, 120, { sWins: 60 });
    const pro = report(good).pros.find((c) => c.text.includes("overall"));
    expect(pro?.strength).toBe("strong");
    expect(pro?.text).toMatch(/^Wins 50% of 120 games \(\d+-\d+%\) overall\./);
    expect(pro?.evidence.find((e) => e.kind === "pods")?.podIds).toHaveLength(120);

    const bad = series("b", ATRAXA, 120, { sWins: 5, oppWins: 50 });
    const con = report(bad).cons.find((c) => c.text.includes("overall"));
    expect(con?.strength).toBe("strong");
  });

  it("winning faster than the decks that beat it is a pro, with the turns and their pods", () => {
    const pods = series("a", ATRAXA, 120, { sWins: 40, oppWins: 40, sTurn: 6, oTurn: 10 });
    const r = report(pods);
    const pro = r.pros.find((c) => c.text.startsWith("Wins on turn"));
    expect(pro?.strength).toBe("strong");
    expect(pro?.text).toContain("turn 6.0");
    expect(pro?.text).toContain("turn 10.0");
    const ids = pro?.evidence.flatMap((e) => e.podIds ?? []) ?? [];
    expect(ids.length).toBe(120 - 0); // 40 own wins + 80 other wins (no draws)
    expectHonest(r, { subject: S, stats: mergeResults(pods), pods });
  });

  it("winning slower is a con", () => {
    const pods = series("a", ATRAXA, 120, { sWins: 40, oppWins: 40, sTurn: 12, oTurn: 8 });
    expect(report(pods).cons.some((c) => c.text.startsWith("Wins on turn"))).toBe(true);
  });
});

describe("buildMatchupReport: threats", () => {
  it("ranks opponents by pods they won with the subject, with the winning turn", () => {
    // Eight fillers spread the remaining wins thin (at most a handful each).
    const fillers = Array.from({ length: 8 }, (_, i) => `Filler ${i + 1}`);
    const pods = [
      ...series("a", "Big threat", 40, { sWins: 5, oppWins: 20, oTurn: 7 }, fillers),
      ...series("b", "Small threat", 40, { sWins: 5, oppWins: 6, oTurn: 11 }, fillers),
    ];
    const input = { subject: S, stats: mergeResults(pods), pods };
    const r = buildMatchupReport(input);
    expect(r.threats[0]?.deck).toBe("Big threat");
    const big = r.threats[0];
    expect(big?.won).toBe(20);
    expect(big?.pods).toBe(40);
    expect(big?.meanWinTurn).toBeCloseTo(7, 12);
    expect(big?.fastestWinTurn).toBe(7);
    expect(big?.text).toMatch(
      /^Big threat won 20 of 40 pods with Subject deck \(\d+-\d+%\)\. Average winning turn 7\.0/,
    );
    const podEv = big?.evidence.find((e) => e.kind === "pods");
    expect(podEv?.podIds).toHaveLength(20);
    for (const id of podEv?.podIds ?? []) {
      const p = pods.find((x) => x.podId === id);
      expect(p?.winner).not.toBeNull();
      expect(p?.seats[p.winner as number]).toBe("Big threat");
    }
    // Ranked strictly by pods won.
    for (let i = 1; i < r.threats.length; i++) {
      expect(r.threats[i - 1]?.won ?? 0).toBeGreaterThanOrEqual(r.threats[i]?.won ?? 0);
    }
    expect(r.threats.every((t) => t.deck !== S && t.won > 0)).toBe(true);
    expectHonest(r, input);
  });
});

describe("buildMatchupReport: model where Forge is thin", () => {
  const fast = deck(S, { speed: 2, commanderSpeed: 1 }, 0.95);
  const slow = deck("Slow deck", { speed: -2, commanderSpeed: -1 }, 0.1);
  const faster = deck("Faster deck", { speed: 3, commanderSpeed: 2 }, 1);
  const features = new Map<string, DeckFeatures>([
    [S, fast],
    ["Slow deck", slow],
    ["Faster deck", faster],
  ]);

  it("marks model claims 'model-only', words them as estimates and links features", () => {
    const input = { subject: S, stats: [], pods: [], features };
    const r = buildMatchupReport(input);
    const beat = about(r.beats, "Slow deck");
    expect(beat?.strength).toBe("model-only");
    expect(beat?.text).toMatch(/^Model estimates \d+% wins against Slow deck/);
    expect(beat?.text).toContain("Not measured in Forge");
    expect(beat?.evidence.every((e) => e.kind === "feature")).toBe(true);
    expect(beat?.evidence.some((e) => e.deck === S && e.feature === "speed")).toBe(true);
    expect(about(r.losesTo, "Faster deck")?.strength).toBe("model-only");
    expect(r.model).toMatchObject({ source: "default", level: "low" });
    expectHonest(r, input);
  });

  it("model pros and cons explain the subject's terms, worded as estimates", () => {
    const r = buildMatchupReport({ subject: S, stats: [], pods: [], features, weights: DEFAULT_WEIGHTS });
    const pro = r.pros.find((c) => c.evidence.some((e) => e.feature === "speed"));
    expect(pro?.strength).toBe("model-only");
    expect(pro?.text).toMatch(/^Model estimates a plus: /);
  });

  it("Forge data wins over the model: no model claim once there are 30 games against a deck", () => {
    const pods = series("a", "Slow deck", 60, { sWins: 15 }); // exactly fair share: no Forge claim
    const r = buildMatchupReport({ subject: S, stats: mergeResults(pods), pods, features });
    expect(about(allClaims(r), "Slow deck")).toBeUndefined();
  });

  it("thin Forge data is shown next to the model estimate", () => {
    const pods = series("a", "Slow deck", 5, { sWins: 2 });
    const input = { subject: S, stats: mergeResults(pods), pods, features };
    const r = buildMatchupReport(input);
    const c = about(r.beats, "Slow deck");
    expect(c?.strength).toBe("model-only");
    expect(c?.text).toContain("Forge so far: 2 wins in 5 games");
    expect(c?.evidence.some((e) => e.kind === "stats" && e.games === 5)).toBe(true);
    expectHonest(r, input);
  });

  it("a role-only deck (no goldfish report) is flagged in the claim text", () => {
    const roleOnly: DeckFeatures = {
      ...slow,
      roleOnly: true,
      missing: ["speed", "commanderSpeed", "consistency"],
    };
    const weak = deck("Weak deck", { bracket: -2, removal: -1 });
    const f = new Map<string, DeckFeatures>([
      [S, { ...roleOnly, deck: S, values: { ...roleOnly.values, speed: 0, commanderSpeed: 0, bracket: 1 } }],
      ["Weak deck", weak],
    ]);
    const r = buildMatchupReport({ subject: S, stats: [], pods: [], features: f });
    const c = about(r.beats, "Weak deck");
    expect(c?.strength).toBe("model-only");
    expect(c?.text).toContain(`No goldfish report for ${S}`);
  });

  it("no model claims without subject features", () => {
    const r = buildMatchupReport({
      subject: S,
      stats: [],
      pods: [],
      features: new Map([["Slow deck", slow]]),
    });
    expect(allClaims(r)).toEqual([]);
    expect(r.model).toBeNull();
  });
});

describe("reportProblems", () => {
  const pods = series("a", ATRAXA, 120, { sWins: 60 });
  const input = { subject: S, stats: mergeResults(pods), pods };

  it("finds a pod id that is not in the input", () => {
    const r = buildMatchupReport(input);
    const first = r.beats[0] as Claim;
    const bad: MatchupReport = {
      ...r,
      beats: [{ ...first, evidence: [{ kind: "pods", podIds: ["nope"] }] }],
    };
    expect(reportProblems(bad, input).join("\n")).toContain("nope");
  });

  it("finds a claim without evidence and a deck absent from the input", () => {
    const r = buildMatchupReport(input);
    const bad: MatchupReport = {
      ...r,
      pros: [
        { text: "Wins a lot.", evidence: [], strength: "weak" },
        {
          text: "Beats Kinnan.",
          evidence: [{ kind: "stats", deck: "Kinnan, Bonder Prodigy" }],
          strength: "weak",
        },
      ],
    };
    const problems = reportProblems(bad, input).join("\n");
    expect(problems).toContain("no evidence");
    expect(problems).toContain("Kinnan, Bonder Prodigy");
  });

  it("finds a model-only claim worded as measured", () => {
    const r = buildMatchupReport(input);
    const bad: MatchupReport = {
      ...r,
      pros: [
        {
          text: "Wins 50% against X.",
          evidence: [{ kind: "feature", feature: "speed" }],
          strength: "model-only",
        },
      ],
    };
    expect(reportProblems(bad, input).join("\n")).toContain("model estimates");
  });
});
