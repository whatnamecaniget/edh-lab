/**
 * The Forge AI experiment (T-110): does any AI profile shipped with Forge, or `-mc on`, change a deck's win rate?
 * One deck plays as several arms of an optimiser experiment (T-094), the same list under different AI settings:
 * the baseline (no setting: what the nightly plays), one arm per profile in `res/ai/*.ai` (the "Default" arm checks
 * that passing `-a` at all changes nothing), and one arm per Monte Carlo mode. Every arm meets the same opponents
 * in the same seats with the same seeds (`planOptimise`), so the arms differ only in the setting.
 *
 * `buildAiExperiment` makes the request (sized with core `designExperiment`, seats = 4 x games per pod = 8) and
 * `aiReport` judges the published night file with core `judge` and writes the markdown report and the decision:
 * CONTINUE when some setting changes the win rate, STOP when none does. Pure; cli-ai.ts does the files.
 */
import {
  deckKey,
  designExperiment,
  type ExperimentDesign,
  type Gauntlet,
  type GauntletDeck,
  type Judgement,
  judge,
  MIN_JUDGE_GAMES,
} from "@edh-lab/core";
import {
  type AiSetting,
  aiLabel,
  armKey,
  DEFAULT_AI_PROFILE,
  isProfileName,
  type McMode,
  profileTable,
} from "./ai.ts";
import type { OptimiseNightFile } from "./merge.ts";
import { DEFAULT_GAMES_PER_POD, type ForgeRequest, parseRequest, type RequestDeck } from "./plan.ts";

export const AI_EXPERIMENT_SCHEMA = 1;
/**
 * Most games one dispatch plays: the nightly's cap (16 shards x 137 games, T-087), so the experiment never costs
 * more runner time than a night.
 */
export const MAX_AI_EXPERIMENT_GAMES = 2192;
/** Default games: 6 arms (baseline, 4 profiles, mc on) x 288 games = 1,728 (36 opponent triples x 8 seats). */
export const DEFAULT_AI_EXPERIMENT_GAMES = 1728;
/** Default deck under test (an archetype on `data`): mid power, a plain creature plan the AI plays easily. */
export const DEFAULT_AI_EXPERIMENT_DECK = "Edgar Markov";
/** Excess clock-stop share (arm minus baseline) above which a "worse" verdict is put down to the clock. */
export const CLOCK_SHARE_MARGIN = 0.05;

/** One arm of the experiment: the deck under one AI setting. */
export interface AiArm {
  id: string;
  /** `armKey`: core `deckKey` + AI tag. */
  key: string;
  name: string;
  role: "baseline" | "variant";
  ai?: AiSetting;
  /** "none", "Reckless", "mc on". */
  label: string;
}

/** `experiment.json`: what was asked, for the report. */
export interface AiExperimentFile {
  schema: number;
  deck: { id: string; name: string; key: string };
  profiles: string[];
  mc: McMode[];
  gamesPerPod: number;
  arms: AiArm[];
  design: ExperimentDesign;
  warnings: string[];
}

export interface AiExperimentInput {
  deck: GauntletDeck;
  /** Archetype decks; the deck under test is taken out of the opponents. */
  archetypes: Gauntlet;
  /** Profile names found in the Forge install (`res/ai/<name>.ai`). */
  profiles: readonly string[];
  /** Monte Carlo modes to try, default ["on"]. */
  mc?: readonly McMode[];
  /** Games budget for the whole experiment (all arms), at most MAX_AI_EXPERIMENT_GAMES. */
  games: number;
  gamesPerPod?: number;
  /** Smallest win-rate change worth planning for (designExperiment's minEffect), default 0.05. */
  minEffect?: number;
}

export interface AiExperiment {
  request: ForgeRequest;
  /** The opponents: `archetypes` without the deck under test. */
  archetypes: Gauntlet;
  experiment: AiExperimentFile;
}

const fold = (s: string): string => s.trim().toLowerCase();

/** An archetype deck by id, name or commander name (exact, else the one containing `query`). Throws otherwise. */
export function resolveDeck(archetypes: Gauntlet, query: string): GauntletDeck {
  const q = fold(query);
  if (q === "") throw new Error("deck: give an archetype id or name");
  const byId = archetypes.decks.find((d) => d.id === query.trim());
  if (byId) return byId;
  const names = (d: GauntletDeck): string[] => [d.name, ...d.commanders.map((c) => c.name)].map(fold);
  const exact = archetypes.decks.filter((d) => names(d).includes(q));
  const found =
    exact.length > 0 ? exact : archetypes.decks.filter((d) => names(d).some((n) => n.includes(q)));
  if (found.length === 1) return found[0] as GauntletDeck;
  if (found.length === 0) throw new Error(`deck: no archetype deck matches "${query}"`);
  throw new Error(
    `deck: "${query}" matches ${found.length} decks (${found.map((d) => d.name).join(", ")}): be more exact`,
  );
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** The request, the opponents and experiment.json for one deck. Throws when the experiment cannot be fair. */
export function buildAiExperiment(input: AiExperimentInput): AiExperiment {
  const gamesPerPod = input.gamesPerPod ?? DEFAULT_GAMES_PER_POD;
  const warnings: string[] = [];
  const profiles = [...new Set(input.profiles)];
  for (const p of profiles)
    if (!isProfileName(p)) throw new Error(`not an AI profile name: ${JSON.stringify(p)}`);
  if (profiles.length === 0) warnings.push("no AI profiles given: only the Monte Carlo arms are played");
  else if (!profiles.includes(DEFAULT_AI_PROFILE)) {
    warnings.push(
      `no ${DEFAULT_AI_PROFILE}.ai among the profiles: the opponents of a profile arm get -a ${DEFAULT_AI_PROFILE}, which this Forge may not know (check the probe)`,
    );
  }
  const mc: McMode[] = [...new Set<McMode>(input.mc ?? ["on"])];
  const { id, key, ai, ...plain } = input.deck as RequestDeck;
  const listKey = deckKey(plain);
  const settings: (AiSetting | undefined)[] = [
    undefined,
    ...profiles.map((profile): AiSetting => ({ profile })),
    ...mc.map((mode): AiSetting => ({ mc: mode })),
  ];
  if (settings.length < 2) throw new Error("the experiment needs at least one profile or Monte Carlo mode");
  const arms: AiArm[] = settings.map((s, i) => {
    const label = aiLabel(s);
    const armId = s === undefined ? "ai-base" : s.profile ? `ai-p-${slug(s.profile)}` : `ai-mc-${s.mc}`;
    return {
      id: armId,
      key: armKey({ ...plain, ...(s ? { ai: s } : {}) }),
      name: `${plain.name} (AI: ${label})`,
      role: i === 0 ? "baseline" : "variant",
      ...(s ? { ai: s } : {}),
      label,
    };
  });
  if (new Set(arms.map((a) => a.id)).size !== arms.length) {
    throw new Error("two AI profiles give the same arm id (names that differ only in case or punctuation)");
  }

  const opponents = input.archetypes.decks.filter((d) => d.id !== id && deckKey(d) !== listKey);
  if (opponents.length < 3) {
    throw new Error(
      `the experiment needs at least 3 opponent decks besides the deck under test (got ${opponents.length})`,
    );
  }
  const budget = Math.min(input.games, MAX_AI_EXPERIMENT_GAMES);
  if (budget < input.games) {
    warnings.push(`${input.games} games asked, capped at ${MAX_AI_EXPERIMENT_GAMES} (the nightly's budget)`);
  }
  const design = designExperiment({
    baseline: arms[0]?.key as string,
    variants: arms.slice(1).map((a) => a.key),
    gamesBudget: budget,
    seats: 4 * gamesPerPod,
    ...(input.minEffect !== undefined ? { minEffect: input.minEffect } : {}),
  });
  if (design.gamesPerArm === 0) throw new Error(design.warning ?? "the games budget is too small");
  if (design.warning) warnings.push(design.warning);

  const decks: RequestDeck[] = arms.map((a) => ({
    ...plain,
    id: a.id,
    name: a.name,
    ...(a.ai ? { ai: a.ai } : {}),
    key: a.key,
  }));
  const request = parseRequest(
    JSON.parse(
      JSON.stringify({
        schema: 1,
        games: design.totalGames,
        opponents: "archetypes",
        purpose: "optimise",
        gauntlet: { ...input.archetypes, decks },
      }),
    ),
  );
  return {
    request,
    archetypes: { ...input.archetypes, decks: opponents },
    experiment: {
      schema: AI_EXPERIMENT_SCHEMA,
      deck: { id, name: plain.name, key: listKey },
      profiles,
      mc,
      gamesPerPod,
      arms,
      design,
      warnings,
    },
  };
}

export type AiVerdict = "better" | "worse" | "worse (clock)" | "inconclusive";

/** One row of the verdict table. */
export interface AiVerdictRow {
  arm: AiArm;
  games: number;
  wins: number;
  /** Wins / games, with its Wilson 95% interval. */
  winRate: { p: number; lo: number; hi: number };
  /** Win rate minus the baseline's, with judge's interval; null for the baseline. */
  diff: { d: number; lo: number; hi: number } | null;
  /** Holm-adjusted one-sided p for better / worse; null for the baseline. */
  adjustedP: number | null;
  adjustedPWorse: number | null;
  verdict: AiVerdict | null;
  timeouts: number;
  /** Mean turns and Forge ms per game (null when the night file has no pace). */
  turns: number | null;
  msPerGame: number | null;
  /** msPerGame / the baseline's. */
  timeRatio: number | null;
}

export type AiDecision = "CONTINUE" | "STOP" | "PENDING";

export interface AiVerdicts {
  judgement: Judgement | null;
  rows: AiVerdictRow[];
  decision: AiDecision;
  /** Why, in one sentence. */
  reason: string;
}

/**
 * Judges a published night file of the experiment (core `judge`, one look, Holm over every variant arm). A "worse"
 * verdict on an arm whose clock-stop share exceeds the baseline's by more than CLOCK_SHARE_MARGIN is "worse
 * (clock)": a stopped game is a game nobody wins, so a slow setting loses games to Forge's clock, not to
 * worse play; it does not count as a changed result. Decision: CONTINUE when an arm is "better" or "worse", STOP
 * when every complete arm is inconclusive, PENDING without data (night null or fewer than MIN_JUDGE_GAMES games).
 */
export function aiVerdicts(experiment: AiExperimentFile, night: OptimiseNightFile | null): AiVerdicts {
  const empty = (reason: string): AiVerdicts => ({ judgement: null, rows: [], decision: "PENDING", reason });
  if (!night) return empty("pending run: no night file yet");
  const byKey = new Map(night.counts.map((c, i) => [c.key, i]));
  const at = experiment.arms.map((a) => byKey.get(a.key));
  if (at.some((i) => i === undefined)) {
    return empty("the night file does not hold every arm of this experiment (another experiment's file?)");
  }
  const idx = at as number[];
  const counts = idx.map((i) => night.counts[i] as (typeof night.counts)[number]);
  const [baseCounts, ...variantCounts] = counts;
  if (!baseCounts) return empty("no baseline arm");
  const j = judge({ baseline: baseCounts, variants: variantCounts });
  const timeouts = idx.map((i) => night.timeouts[i] ?? 0);
  const pace = idx.map((i) => night.pace?.[i] ?? null);
  const share = (k: number): number =>
    (counts[k]?.games ?? 0) > 0 ? (timeouts[k] ?? 0) / (counts[k]?.games ?? 1) : 0;
  const baseMs = pace[0]?.msPerGame ?? 0;
  const rows = experiment.arms.map((arm, k): AiVerdictRow => {
    const c = counts[k] as (typeof counts)[number];
    const v = k === 0 ? null : (j.variants[k - 1] ?? null);
    const clockBound = share(k) - share(0) > CLOCK_SHARE_MARGIN;
    const verdict: AiVerdict | null = v
      ? v.verdict === "worse" && clockBound
        ? "worse (clock)"
        : v.verdict
      : null;
    const p = pace[k];
    return {
      arm,
      games: c.games,
      wins: c.wins,
      winRate: k === 0 ? j.baseline.winRate : (v?.winRate ?? { p: 0, lo: 0, hi: 1 }),
      diff: v ? { d: v.diff, lo: v.diffInterval.lo, hi: v.diffInterval.hi } : null,
      adjustedP: v ? v.adjustedP : null,
      adjustedPWorse: v ? v.adjustedPWorse : null,
      verdict,
      timeouts: timeouts[k] ?? 0,
      turns: p ? p.turns : null,
      msPerGame: p ? p.msPerGame : null,
      timeRatio: p && baseMs > 0 ? p.msPerGame / baseMs : null,
    };
  });
  if (counts.some((c) => c.games < MIN_JUDGE_GAMES)) {
    return {
      judgement: j,
      rows,
      decision: "PENDING",
      reason: `fewer than ${MIN_JUDGE_GAMES} games in an arm`,
    };
  }
  const changed = rows.filter((r) => r.verdict === "better" || r.verdict === "worse");
  if (changed.length > 0) {
    return {
      judgement: j,
      rows,
      decision: "CONTINUE",
      reason: `${changed.map((r) => `${r.arm.label} is ${r.verdict}`).join("; ")} than the baseline at Holm-adjusted p < ${j.alpha}`,
    };
  }
  const clock = rows.filter((r) => r.verdict === "worse (clock)");
  return {
    judgement: j,
    rows,
    decision: "STOP",
    reason: `no setting changes the win rate at Holm-adjusted p < ${j.alpha}${clock.length > 0 ? ` (${clock.map((r) => r.arm.label).join(", ")} only lose games to the clock)` : ""}`,
  };
}

const pct = (x: number): string => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
const pts = (x: number): string => `${x >= 0 ? "+" : ""}${(Math.round(x * 1000) / 10).toFixed(1)}`;
const pval = (p: number | null): string => (p === null ? "" : p < 0.001 ? "<0.001" : p.toFixed(3));
const secs = (ms: number | null): string => (ms === null ? "" : (ms / 1000).toFixed(1));
const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

/** The verdict table (markdown) of `aiVerdicts`. */
export function verdictTable(v: AiVerdicts): string {
  const head =
    "| Arm | Setting | Games | Wins | Win rate (95% CI) | Diff, points (CI) | Adj. p better | Adj. p worse | Verdict | Mean turns | Forge s/game | Time x base | Clock stops |\n" +
    "| --- | --- | ---: | ---: | --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |";
  const rows = v.rows.map((r) =>
    [
      r.arm.role === "baseline" ? `**${r.arm.id}**` : r.arm.id,
      cell(r.arm.label),
      String(r.games),
      String(r.wins),
      `${pct(r.winRate.p)} (${pct(r.winRate.lo)}-${pct(r.winRate.hi)})`,
      r.diff ? `${pts(r.diff.d)} (${pts(r.diff.lo)}..${pts(r.diff.hi)})` : "baseline",
      pval(r.adjustedP),
      pval(r.adjustedPWorse),
      r.verdict ?? "",
      r.turns === null ? "" : r.turns.toFixed(1),
      secs(r.msPerGame),
      r.timeRatio === null ? "" : `${r.timeRatio.toFixed(2)}x`,
      `${r.timeouts} (${pct(r.games > 0 ? r.timeouts / r.games : 0)})`,
    ].join(" | "),
  );
  return [head, ...rows.map((r) => `| ${r} |`)].join("\n");
}

export interface AiReportInput {
  experiment: AiExperimentFile;
  night: OptimiseNightFile | null;
  /** Profile name → the text of its `res/ai/<name>.ai` (from the Forge install the shards used). */
  profileFiles: Readonly<Record<string, string>>;
  forgeVersion?: string;
  /** Lines of `sim --help` (or other probe output) worth quoting; optional. */
  probe?: string;
}

/** The markdown report of one dispatch: setup, verdict table, speed of `-mc`, profile contents, decision. */
export function aiReport(input: AiReportInput): string {
  const { experiment: e, night } = input;
  const v = aiVerdicts(e, night);
  const table = profileTable(input.profileFiles);
  const out: string[] = [];
  out.push(`# Forge AI experiment: ${e.deck.name}${night ? ` (${night.date})` : ""}`, "");
  out.push(
    `Forge ${input.forgeVersion ?? "(version unknown)"}; deck \`${e.deck.id}\` (key \`${e.deck.key}\`); ${e.arms.length} arms; ${e.gamesPerPod} games a pod.`,
    `Planned ${e.design.gamesPerArm} games per arm (${e.design.totalGames} in all; designExperiment with seats ${e.design.seats}): detects a change of ${pts(e.design.minDetectableEffect).slice(1)} points at power ${e.design.power} (Holm, alpha ${e.design.alpha}).`,
  );
  if (night) {
    out.push(`Opponent groups played in full: ${night.groups.complete} of ${night.groups.planned}.`);
  }
  for (const w of e.warnings) out.push(`- warning: ${w}`);
  out.push("", "## Verdicts (core judge)", "");
  if (v.rows.length > 0) out.push(verdictTable(v), "");
  else out.push(`Pending run: ${v.reason}.`, "");
  out.push(
    "Win rate: wins / games (clock stops count as games nobody won). Diff: arm minus baseline, judge's one-sided 95% bounds. Adj. p: Holm over every non-baseline arm. A worse verdict with clock stops more than 5 points above the baseline's is marked (clock).",
    "",
  );
  const mcRows = v.rows.filter((r) => r.arm.ai?.mc && !r.arm.ai.profile);
  out.push("## Speed of -mc", "");
  if (mcRows.length === 0) out.push("Pending run.", "");
  else {
    for (const r of mcRows) {
      out.push(
        `- ${r.arm.label}: ${secs(r.msPerGame)} s a game vs ${secs(v.rows[0]?.msPerGame ?? null)} s (${r.timeRatio === null ? "?" : `${r.timeRatio.toFixed(2)}x`}); clock stops ${r.timeouts} of ${r.games} vs ${v.rows[0]?.timeouts ?? 0} of ${v.rows[0]?.games ?? 0}.`,
      );
    }
    out.push("");
  }
  out.push("## Profiles found (res/ai/*.ai)", "");
  if (table.profiles.length === 0) out.push("None read.", "");
  else {
    for (const p of table.profiles) {
      out.push(`- ${p}: ${Object.keys(table.values[p] ?? {}).length} properties`);
    }
    out.push(
      "",
      `Properties set by any profile: ${table.keys.length}; differing between profiles: ${table.differing.length}.`,
      "",
    );
    if (table.differing.length > 0) {
      out.push(
        `| Property | ${table.profiles.join(" | ")} |`,
        `| --- |${" --- |".repeat(table.profiles.length)}`,
      );
      for (const k of table.differing) {
        out.push(
          `| ${cell(k)} | ${table.profiles.map((p) => cell(table.values[p]?.[k] ?? "(unset)")).join(" | ")} |`,
        );
      }
      out.push("");
    }
  }
  if (input.probe) out.push("## Forge probe", "", "```", input.probe.trim(), "```", "");
  out.push("## Decision", "", `**${v.decision}**: ${v.reason}.`, "");
  return out.join("\n");
}
