/**
 * The Forge AI experiment (T-110): does any AI profile shipped with Forge, or `-mc on`, change a deck's win rate?
 * One deck plays as several arms of an optimiser experiment (T-094), the same list under different AI settings:
 * the baseline (no setting: what the nightly plays), one arm per profile in `res/ai/*.ai` (the "Default" arm checks
 * that passing `-a` at all changes nothing), and one arm per Monte Carlo mode. Every arm meets the same opponents
 * in the same seats with the same seeds (`planOptimise`), so the arms differ only in the setting.
 *
 * `buildAiExperiment` makes the request (sized with core `designExperiment`, seats = 4 x games per pod = 8) and
 * `aiReport` judges the published night file with core `judge` (see `aiVerdicts` for what each arm is compared
 * with) and writes the markdown report and the decision: CONTINUE when some setting changes the win rate, STOP when
 * none does, PENDING while the data cannot say. Pure; cli-ai.ts does the files.
 */
import {
  type ArmCounts,
  deckKey,
  designExperiment,
  type ExperimentDesign,
  type Gauntlet,
  type GauntletDeck,
  judge,
  minDetectableEffect,
  type VariantJudgement,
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
  /**
   * Games the workflow's shards can play (max shards x shard capacity, as the `plan` CLI counts it). The budget is
   * capped at it, so the plan plays exactly the games per arm this design (and so the report) expects.
   */
  capacity?: number;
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
  const capacity = input.capacity ?? Number.POSITIVE_INFINITY;
  const budget = Math.min(input.games, MAX_AI_EXPERIMENT_GAMES, capacity);
  if (budget < input.games) {
    warnings.push(
      budget === capacity && capacity < MAX_AI_EXPERIMENT_GAMES
        ? `${input.games} games asked, capped at ${capacity} (what the shards can play)`
        : `${input.games} games asked, capped at ${MAX_AI_EXPERIMENT_GAMES} (the nightly's budget)`,
    );
  }
  const design = designExperiment({
    baseline: arms[0]?.key as string,
    variants: arms.slice(1).map((a) => a.key),
    gamesBudget: budget,
    seats: 4 * gamesPerPod,
    ...(input.minEffect !== undefined ? { minEffect: input.minEffect } : {}),
  });
  if (design.gamesPerArm === 0) throw new Error(design.warning ?? "the games budget is too small");
  // The verdict is one look at one dispatch (adding nights and judging again inflates false positives), so the
  // optimiser's advice to spread the sample over more nights is left out here.
  if (design.warning) {
    warnings.push(
      design.warning.replace(
        / Run it on \d+ (more )?nights; the counts add up\./,
        " One dispatch is judged on its own.",
      ),
    );
  }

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

/** How one arm played (no comparison). */
export interface AiArmRow {
  arm: AiArm;
  games: number;
  wins: number;
  /** Wins / games (Wilson 95%; clock stops are games nobody won). */
  winRate: { p: number; lo: number; hi: number };
  /** Games stopped by a clock. */
  timeouts: number;
  /** Wins / (games - clock stops): the win rate over the games that ended with a winner (or a draw). */
  decidedRate: number;
  /** Games whose result the parser could not read; null when the night file has no pace. */
  unread: number | null;
  turns: number | null;
  msPerGame: number | null;
  /** Forge ms per game turn (msPerGame / turns). */
  msPerTurn: number | null;
  /** msPerGame / the baseline's. */
  timeRatio: number | null;
}

/** One arm judged against a reference arm. */
export interface AiComparison {
  arm: AiArm;
  reference: AiArm;
  /** Part of the decision (false: shown for information only). */
  counted: boolean;
  /** Arm minus reference win rate, with judge's one-sided bounds at the family's alpha. */
  diff: { d: number; lo: number; hi: number };
  adjustedP: number;
  adjustedPWorse: number;
  complete: boolean;
  verdict: AiVerdict;
}

export type AiDecision = "CONTINUE" | "STOP" | "PENDING";

export interface AiVerdicts {
  rows: AiArmRow[];
  comparisons: AiComparison[];
  decision: AiDecision;
  /** Why, in one sentence. */
  reason: string;
  /** Holm families counted in the decision; each is judged at alpha / families. */
  families: number;
  /** The alpha each counted family is judged at (0.05 / families). */
  familyAlpha: number;
  /** Fewest games any arm played (complete opponent groups only). */
  gamesPlayed: number;
  /** Smallest win-rate change those games detect at the design's power (Bonferroni over every counted comparison). */
  minDetectableEffect: number;
}

/** Share of an arm's games with an unread result above which the report waits (PENDING). */
export const MAX_UNREAD_SHARE = 0.01;

const isMcArm = (a: AiArm): boolean => a.ai?.mc !== undefined && a.ai.profile === undefined;
const isDefaultArm = (a: AiArm): boolean => a.ai?.profile === DEFAULT_AI_PROFILE && a.ai.mc === undefined;

interface Family {
  reference: number;
  variants: number[];
  counted: boolean;
}

/**
 * Which arm each arm is compared with. Under `-a` the opponents of a profile arm run the Default profile, while the
 * baseline's opponents run whatever Forge gives a player without `-a`; so:
 * - the Default arm and the Monte Carlo arms are compared with the baseline (no `-a`: Default checks that `-a`
 *   itself changes nothing; an `-mc` arm plays with the same opponents' profiles as the baseline);
 * - the other profile arms are compared with the Default arm (same opponents' profiles), and, for information
 *   only, with the baseline;
 * - without a Default arm the profile arms are compared with the baseline (counted).
 */
export function aiFamilies(arms: readonly AiArm[]): Family[] {
  const def = arms.findIndex(isDefaultArm);
  const idx = arms.map((_, i) => i).slice(1);
  const profiles = idx.filter((i) => !isMcArm(arms[i] as AiArm) && i !== def);
  const mc = idx.filter((i) => isMcArm(arms[i] as AiArm));
  if (def < 0)
    return [{ reference: 0, variants: [...profiles, ...mc], counted: true }].filter(
      (f) => f.variants.length > 0,
    );
  return [
    { reference: 0, variants: [def, ...mc], counted: true },
    { reference: def, variants: profiles, counted: true },
    { reference: 0, variants: profiles, counted: false },
  ].filter((f) => f.variants.length > 0);
}

/**
 * Judges a published night file of the experiment with core `judge`: one look, at the planned sample
 * (`minGames` = the design's games per arm), Holm within each family of comparisons (`aiFamilies`) and alpha
 * split evenly over the counted families (Bonferroni), so the chance of a false "better" stays under 0.05 and of
 * any false verdict (better and worse are separate Holm families in judge) under about 0.10.
 *
 * A "worse" verdict is relabelled "worse (clock)", and not counted, only when the arm is not worse over the games
 * that ended with a winner (wins / (games - clock stops), judged the same way) and its Forge time per turn is
 * higher than the reference's: then it lost games to the clock, not to worse play. Otherwise it stays "worse".
 *
 * Decision: PENDING without data, with an arm short of the planned games, or with more than MAX_UNREAD_SHARE of an
 * arm's results unread; CONTINUE when a counted comparison is "better" or "worse"; else STOP.
 */
export function aiVerdicts(experiment: AiExperimentFile, night: OptimiseNightFile | null): AiVerdicts {
  const planned = experiment.design.gamesPerArm;
  const families = aiFamilies(experiment.arms);
  const counted = families.filter((f) => f.counted);
  const familyAlpha = experiment.design.alpha / Math.max(1, counted.length);
  const comparisonsCounted = counted.reduce((n, f) => n + f.variants.length, 0);
  const mde = (games: number): number =>
    minDetectableEffect(
      games,
      experiment.design.baseRate,
      experiment.design.alpha / Math.max(1, comparisonsCounted),
      experiment.design.power,
    );
  const empty = (reason: string): AiVerdicts => ({
    rows: [],
    comparisons: [],
    decision: "PENDING",
    reason,
    families: counted.length,
    familyAlpha,
    gamesPlayed: 0,
    minDetectableEffect: mde(0),
  });
  if (!night) return empty("pending run: no night file yet");
  const byKey = new Map(night.counts.map((c, i) => [c.key, i]));
  const at = experiment.arms.map((a) => byKey.get(a.key));
  if (at.some((i) => i === undefined)) {
    return empty("the night file does not hold every arm of this experiment (another experiment's file?)");
  }
  const idx = at as number[];
  const counts = idx.map((i) => night.counts[i] as ArmCounts);
  const timeouts = idx.map((i) => night.timeouts[i] ?? 0);
  const pace = idx.map((i) => night.pace?.[i] ?? null);
  const baseMs = pace[0]?.msPerGame ?? 0;
  const perTurn = (k: number): number | null => {
    const p = pace[k];
    return p && p.turns > 0 ? p.msPerGame / p.turns : null;
  };
  const rows = experiment.arms.map((arm, k): AiArmRow => {
    const c = counts[k] as ArmCounts;
    const p = pace[k];
    const decided = c.games - (timeouts[k] ?? 0);
    return {
      arm,
      games: c.games,
      wins: c.wins,
      winRate: judge({ baseline: c, variants: [] }).baseline.winRate,
      timeouts: timeouts[k] ?? 0,
      decidedRate: decided > 0 ? c.wins / decided : 0,
      unread: p ? p.unread : null,
      turns: p ? p.turns : null,
      msPerGame: p ? p.msPerGame : null,
      msPerTurn: perTurn(k),
      timeRatio: p && baseMs > 0 ? p.msPerGame / baseMs : null,
    };
  });
  const decidedCounts = (k: number): ArmCounts => ({
    key: (counts[k] as ArmCounts).key,
    wins: (counts[k] as ArmCounts).wins,
    games: (counts[k] as ArmCounts).games - (timeouts[k] ?? 0),
  });
  const comparisons: AiComparison[] = [];
  for (const f of families) {
    const alpha = f.counted ? familyAlpha : experiment.design.alpha;
    const ref = counts[f.reference] as ArmCounts;
    const j = judge({
      baseline: ref,
      variants: f.variants.map((k) => counts[k] as ArmCounts),
      alpha,
      minGames: planned,
    });
    const decided = judge({
      baseline: decidedCounts(f.reference),
      variants: f.variants.map(decidedCounts),
      alpha,
      minGames: 0,
    });
    f.variants.forEach((k, n) => {
      const v = j.variants[n] as VariantJudgement;
      const notWorseDecided = decided.variants[n]?.verdict !== "worse";
      const armTurn = perTurn(k);
      const refTurn = perTurn(f.reference);
      const slower = armTurn !== null && refTurn !== null && armTurn > refTurn;
      comparisons.push({
        arm: experiment.arms[k] as AiArm,
        reference: experiment.arms[f.reference] as AiArm,
        counted: f.counted,
        diff: { d: v.diff, lo: v.diffInterval.lo, hi: v.diffInterval.hi },
        adjustedP: v.adjustedP,
        adjustedPWorse: v.adjustedPWorse,
        complete: v.complete,
        verdict: v.verdict === "worse" && notWorseDecided && slower ? "worse (clock)" : v.verdict,
      });
    });
  }
  const gamesPlayed = Math.min(...counts.map((c) => c.games));
  const base = {
    rows,
    comparisons,
    families: counted.length,
    familyAlpha,
    gamesPlayed,
    minDetectableEffect: mde(gamesPlayed),
  };
  const unread = rows.filter((r) => r.unread !== null && r.unread > MAX_UNREAD_SHARE * r.games);
  if (unread.length > 0) {
    return {
      ...base,
      decision: "PENDING",
      reason: `the parser could not read the result of ${unread.map((r) => `${r.unread} of ${r.games} games of ${r.arm.label}`).join(", ")}: fix the parser before judging`,
    };
  }
  if (gamesPlayed < planned) {
    return {
      ...base,
      decision: "PENDING",
      reason: `an arm has ${gamesPlayed} of the ${planned} planned games (skipped or failed pods drop whole opponent groups): judge only the planned sample, so run it again`,
    };
  }
  const changed = comparisons.filter((c) => c.counted && (c.verdict === "better" || c.verdict === "worse"));
  if (changed.length > 0) {
    return {
      ...base,
      decision: "CONTINUE",
      reason: changed.map((c) => `${c.arm.label} is ${c.verdict} than ${c.reference.label}`).join("; "),
    };
  }
  const clock = comparisons.filter((c) => c.counted && c.verdict === "worse (clock)");
  return {
    ...base,
    decision: "STOP",
    reason: `no setting changes the win rate by ${points(base.minDetectableEffect)} points or more${clock.length > 0 ? ` (${clock.map((c) => c.arm.label).join(", ")} only lose games to the clock)` : ""}`,
  };
}

const points = (x: number): string => (Math.round(x * 1000) / 10).toFixed(1);
const pct = (x: number): string => `${points(x)}%`;
const pts = (x: number): string => `${x >= 0 ? "+" : ""}${points(x)}`;
const pval = (p: number): string => (p < 0.001 ? "<0.001" : p.toFixed(3));
const secs = (ms: number | null): string => (ms === null ? "" : (ms / 1000).toFixed(1));
const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

/** The per-arm table (markdown). */
export function armTable(v: AiVerdicts): string {
  const head =
    "| Arm | Setting | Games | Wins | Win rate (95% CI) | Win rate, decided games | Clock stops | Unread | Mean turns | Forge s/game | Forge s/turn | Time x base |\n" +
    "| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |";
  const rows = v.rows.map((r) =>
    [
      r.arm.role === "baseline" ? `**${r.arm.id}**` : r.arm.id,
      cell(r.arm.label),
      String(r.games),
      String(r.wins),
      `${pct(r.winRate.p)} (${pct(r.winRate.lo)}-${pct(r.winRate.hi)})`,
      pct(r.decidedRate),
      `${r.timeouts} (${pct(r.games > 0 ? r.timeouts / r.games : 0)})`,
      r.unread === null ? "" : String(r.unread),
      r.turns === null ? "" : r.turns.toFixed(1),
      secs(r.msPerGame),
      r.msPerTurn === null ? "" : (r.msPerTurn / 1000).toFixed(2),
      r.timeRatio === null ? "" : `${r.timeRatio.toFixed(2)}x`,
    ].join(" | "),
  );
  return [head, ...rows.map((r) => `| ${r} |`)].join("\n");
}

/** The verdict table (markdown): every comparison, counted ones first. */
export function verdictTable(v: AiVerdicts): string {
  const head =
    "| Arm | Compared with | Counted | Diff, points (CI) | Adj. p better | Adj. p worse | Verdict |\n" +
    "| --- | --- | --- | --- | ---: | ---: | --- |";
  const ordered = [...v.comparisons.filter((c) => c.counted), ...v.comparisons.filter((c) => !c.counted)];
  const rows = ordered.map((c) =>
    [
      cell(c.arm.label),
      cell(c.reference.label),
      c.counted ? "yes" : "no (information)",
      `${pts(c.diff.d)} (${pts(c.diff.lo)}..${pts(c.diff.hi)})`,
      pval(c.adjustedP),
      pval(c.adjustedPWorse),
      c.complete ? c.verdict : `${c.verdict} (short of the planned games)`,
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

/** The markdown report of one dispatch: setup, arm and verdict tables, speed of `-mc`, profiles, decision. */
export function aiReport(input: AiReportInput): string {
  const { experiment: e, night } = input;
  const v = aiVerdicts(e, night);
  const table = profileTable(input.profileFiles);
  const out: string[] = [];
  out.push(`# Forge AI experiment: ${e.deck.name}${night ? ` (${night.date})` : ""}`, "");
  out.push(
    `Forge ${input.forgeVersion ?? "(version unknown)"}; deck \`${e.deck.id}\` (key \`${e.deck.key}\`); ${e.arms.length} arms; ${e.gamesPerPod} games a pod.`,
    `Planned ${e.design.gamesPerArm} games per arm (${e.design.totalGames} in all; designExperiment with seats ${e.design.seats}).`,
  );
  if (night) {
    // A group is one rotation of a triple (already x4 in planOptimise), so the planned games per arm are groups x gamesPerPod.
    const planned = night.groups.planned * e.gamesPerPod;
    out.push(
      `Opponent groups played in full: ${night.groups.complete} of ${night.groups.planned}; ${v.gamesPlayed} games per arm judged.`,
    );
    if (planned !== e.design.gamesPerArm) {
      out.push(
        `- warning: the plan gave ${planned} games per arm, the experiment expected ${e.design.gamesPerArm}.`,
      );
    }
  }
  out.push(
    `These games detect a win-rate change of ${points(v.minDetectableEffect)} points at power ${e.design.power} (${v.families} counted famil${v.families === 1 ? "y" : "ies"} of comparisons, each at alpha ${v.familyAlpha.toFixed(3)}).`,
  );
  for (const w of e.warnings) out.push(`- warning: ${w}`);
  out.push("", "## Arms", "");
  if (v.rows.length > 0) out.push(armTable(v), "");
  else out.push(`Pending run: ${v.reason}.`, "");
  out.push("## Verdicts (core judge)", "");
  if (v.comparisons.length > 0 && v.rows.length > 0) out.push(verdictTable(v), "");
  else out.push("Pending run.", "");
  out.push(
    "Profile arms are compared with the Default arm (under -a every opponent runs Default, so only the deck's profile differs); the Default arm and the -mc arms with the baseline (no -a). Profile arms against the baseline are shown for information. Diff: arm minus reference, judge's one-sided bounds. Adj. p: Holm within a family; counted families split alpha 0.05 between them. A worse verdict is marked (clock) only when the arm is not worse over its decided games and its Forge time per turn is higher.",
    "",
  );
  const mcRows = v.rows.filter((r) => isMcArm(r.arm));
  out.push("## Speed of -mc", "");
  if (mcRows.length === 0) out.push("Pending run.", "");
  else {
    const b = v.rows[0];
    for (const r of mcRows) {
      out.push(
        `- ${r.arm.label}: ${secs(r.msPerGame)} s a game vs ${secs(b?.msPerGame ?? null)} s (${r.timeRatio === null ? "?" : `${r.timeRatio.toFixed(2)}x`}); clock stops ${r.timeouts} of ${r.games} vs ${b?.timeouts ?? 0} of ${b?.games ?? 0}.`,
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
