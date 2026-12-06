/**
 * One guide run: for each deck of the request (or the one asked for), build the prompt, write and check the
 * guide, and write `guide/<deckKey>.json` under `outDir`. All or nothing: when any deck fails, nothing is
 * written, so `data` never gets a guide that did not pass the checker.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CompactCard, Guide } from "@edh-lab/core";
import type { ForgeRequest } from "@edh-lab/forge-runner/run";
import { resolveDeck } from "./deck.ts";
import { generateGuide, MAX_ATTEMPTS } from "./generate.ts";
import { DEFAULT_GOLDFISH_GAMES, goldfishSummary } from "./goldfish.ts";
import type { Logger } from "./log.ts";
import { type ForgeResultsLike, matchupSummary } from "./matchup.ts";
import { loadPolicyFacts } from "./policy.ts";
import { buildPrompt } from "./prompt.ts";
import type { GuideWriter } from "./writer.ts";

export const GUIDE_FILE_SCHEMA = 1;

/** `guide/<deckKey>.json` on `data` (read by the deck page, T-098, and the P5 gate, T-099). */
export interface GuideFile {
  schema: typeof GUIDE_FILE_SCHEMA;
  deckKey: string;
  deckId: string;
  deckName: string;
  /** ISO time the guide was accepted. */
  generatedAt: string;
  model: string;
  /** Writer calls it took (1 = accepted first time). */
  attempts: number;
  /** The checker's verdict (always ok in a written file) and every card the guide names. */
  check: { ok: true; cards: string[] };
  sources: { goldfishGames: number | null; matchupDate: string | null };
  guide: Guide;
}

export interface RunInput {
  request: ForgeRequest;
  cards: readonly CompactCard[];
  /** Latest Forge results file, or null when `data` has none. */
  results: ForgeResultsLike | null;
  writer: GuideWriter;
  outDir: string;
  log: Logger;
  model: string;
  /** Only this request deck (default: every deck). */
  deckId?: string;
  goldfishGames?: number;
  /** Checkout of `data`: `policy/<deckKey>.json` there gives the deck's tuned policy facts (T-116). */
  policyDir?: string;
  maxAttempts?: number;
  now?: Date;
}

export interface RunResult {
  ok: boolean;
  written: string[];
  failures: { deck: string; problems: string[] }[];
}

export async function runGuides(i: RunInput): Promise<RunResult> {
  const decks = i.deckId
    ? i.request.gauntlet.decks.filter((d) => d.id === i.deckId)
    : i.request.gauntlet.decks;
  if (decks.length === 0) throw new Error(`the request has no deck "${i.deckId}"`);
  const byOid = new Map(i.cards.map((c) => [c.oid, c]));
  // Resolve every deck before calling the model, so a bad request costs nothing.
  const resolved = decks.map((d) => resolveDeck(d, byOid));
  const oracleNames = i.cards.map((c) => c.name);
  const max = i.maxAttempts ?? MAX_ATTEMPTS;

  const files: GuideFile[] = [];
  const failures: RunResult["failures"] = [];
  for (const deck of resolved) {
    const goldfish = goldfishSummary(deck.input, i.goldfishGames ?? DEFAULT_GOLDFISH_GAMES);
    const matchup = i.results ? matchupSummary(i.results, deck.id) : null;
    i.log.info(
      `${deck.name} (${deck.key}): ${deck.facts.cardCount} cards; goldfish ${goldfish ? `${goldfish.games} games` : "unavailable"}; ` +
        `forge results ${matchup ? matchup.date : "none for this deck"}`,
    );
    if (deck.unmatched.length > 0) {
      i.log.warn(
        `${deck.name}: left out ${deck.unmatched.length} unmatched line(s) of the owner's list: ` +
          deck.unmatched.map((u) => `${u.qty} ${u.name}`).join(", "),
      );
    }
    const policy = i.policyDir ? loadPolicyFacts(i.policyDir, deck.key, i.log) : null;
    if (policy) i.log.info(`${deck.name}: tuned policy facts from policy/${deck.key}.json`);
    const prompt = buildPrompt({
      deckName: deck.name,
      facts: deck.facts,
      input: deck.input,
      goldfish,
      matchup,
      policy,
      unmatched: deck.unmatched,
    });
    const r = await generateGuide({
      writer: i.writer,
      prompt,
      deck: deck.input,
      oracleNames,
      policy,
      log: i.log,
      maxAttempts: max,
      label: deck.name,
    });
    if (!r.ok) {
      failures.push({ deck: deck.name, problems: r.problems });
      i.log.error(
        `${deck.name}: no valid guide after ${r.attempts} attempts; last problems: ${r.problems.join(" | ")}`,
      );
      continue;
    }
    files.push({
      schema: GUIDE_FILE_SCHEMA,
      deckKey: deck.key,
      deckId: deck.id,
      deckName: deck.name,
      generatedAt: (i.now ?? new Date()).toISOString(),
      model: i.model,
      attempts: r.attempts,
      check: { ok: true, cards: r.check.cards },
      sources: { goldfishGames: goldfish?.games ?? null, matchupDate: matchup?.date ?? null },
      guide: r.guide,
    });
  }

  if (failures.length > 0) {
    i.log.error(`nothing written: ${failures.length} of ${resolved.length} deck(s) failed`);
    return { ok: false, written: [], failures };
  }
  const dir = join(i.outDir, "guide");
  mkdirSync(dir, { recursive: true });
  const written = files.map((f) => {
    const path = join(dir, `${f.deckKey}.json`);
    writeFileSync(path, `${JSON.stringify(f, null, 1)}\n`);
    i.log.info(`wrote guide/${f.deckKey}.json (${f.deckName})`);
    return path;
  });
  return { ok: true, written, failures };
}
