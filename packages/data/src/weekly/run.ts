import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { CompactCard } from "@edh-lab/core";
import { buildNameIndex, fetchEdhrec, type NamedCard } from "../edhrec/edhrec.ts";
import type { Requester } from "../http.ts";
import { fetchRoles } from "../scryfall/roles.ts";
import { fetchCombos } from "../spellbook/combos.ts";
import { fetchOverrides } from "./overrides.ts";
import { fetchRules } from "./rules.ts";

export const WEEKLY_TARGETS = ["combos", "roles", "overrides", "rules", "edhrec"] as const;
export type WeeklyTarget = (typeof WEEKLY_TARGETS)[number];

/** Validates a comma-separated `--only` list. `cards` is the nightly bulk step. */
export function parseOnly(s: string | undefined): { cards: boolean; weekly: WeeklyTarget[] } {
  if (!s) return { cards: true, weekly: [] };
  const parts = s
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const weekly: WeeklyTarget[] = [];
  let cards = false;
  for (const p of parts) {
    if (p === "cards") cards = true;
    else if ((WEEKLY_TARGETS as readonly string[]).includes(p)) weekly.push(p as WeeklyTarget);
    else throw new Error(`unknown --only target "${p}" (use: cards, ${WEEKLY_TARGETS.join(", ")})`);
  }
  return { cards, weekly };
}

export interface WeeklyOptions {
  out: string;
  targets: readonly WeeklyTarget[];
  tags?: readonly string[];
  /** Requesters per host, injectable for tests. */
  http?: { spellbook?: Requester; scryfall?: Requester; wizards?: Requester; edhrec?: Requester };
  /** Path to cards.json.gz (nightly output); the `edhrec` step needs it to map names to oracle ids. */
  cardsPath?: string;
  /** Extra EDHREC commanders (oracle ids, names or slugs) on top of the popular ones. */
  edhrecExtra?: readonly string[];
  /** How many popular commanders the `edhrec` step fetches (default 500). */
  edhrecTop?: number;
  /** Test hooks for the EDHREC wall-clock deadline. */
  clockMs?: () => number;
  edhrecDeadlineMs?: number;
  now?: () => Date;
  log?: (msg: string) => void;
}

export interface WeeklyMeta {
  schemaVersion: 1;
  builtAt: string;
  counts: Partial<
    Record<
      | "combos"
      | "roles"
      | "gameChangers"
      | "staleOverrides"
      | "edhrecCommanders"
      | "edhrecSkipped"
      | "edhrecExpensive",
      number
    >
  >;
  rulesUrl?: string;
}

/** Runs the selected weekly steps and writes combos.json.gz, roles.json, overrides.json, rules.txt.gz, meta-weekly.json. */
export async function runWeekly(o: WeeklyOptions): Promise<WeeklyMeta> {
  const log = o.log ?? (() => {});
  await mkdir(o.out, { recursive: true });
  const meta: WeeklyMeta = {
    schemaVersion: 1,
    builtAt: (o.now?.() ?? new Date()).toISOString(),
    counts: {},
  };
  const has = (t: WeeklyTarget) => o.targets.includes(t);

  if (has("combos")) {
    const combos = await fetchCombos({
      http: o.http?.spellbook,
      onPage: (p, n) => log(`spellbook page ${p}: ${n} combos`),
    });
    await writeFile(join(o.out, "combos.json.gz"), gzipSync(JSON.stringify(combos), { level: 9 }));
    meta.counts.combos = combos.length;
  }
  if (has("roles")) {
    const roles = await fetchRoles({
      tags: o.tags,
      http: o.http?.scryfall,
      onTag: (t, n) => log(`otag:${t}: ${n}${n === 0 ? " (empty, check the tag name)" : ""}`),
    });
    await writeFile(join(o.out, "roles.json"), JSON.stringify(roles));
    meta.counts.roles = Object.keys(roles).length;
  }
  if (has("overrides")) {
    const ov = await fetchOverrides({ http: o.http?.scryfall, log });
    await writeFile(join(o.out, "overrides.json"), JSON.stringify(ov, null, 1));
    meta.counts.gameChangers = ov.gameChangers.length;
    meta.counts.staleOverrides = ov.staleOverrides.length;
  }
  if (has("rules")) {
    const rules = await fetchRules({ http: o.http?.wizards });
    await writeFile(join(o.out, "rules.txt.gz"), gzipSync(rules.text, { level: 9 }));
    meta.rulesUrl = rules.url;
  }
  // EDHREC runs last and is optional; meta is written first so the other outputs are on disk before it starts.
  await writeFile(join(o.out, "meta-weekly.json"), JSON.stringify(meta, null, 1));
  if (has("edhrec")) await runEdhrecStep(o, meta, log);
  await writeFile(join(o.out, "meta-weekly.json"), JSON.stringify(meta, null, 1));
  return meta;
}

/**
 * Optional step: any failure (missing cards file, EDHREC outage) is logged and skips only the EDHREC files.
 * edhrec-expensive.json.gz is written only when at least one expensive view was fetched.
 */
async function runEdhrecStep(o: WeeklyOptions, meta: WeeklyMeta, log: (m: string) => void): Promise<void> {
  try {
    if (!o.cardsPath) throw new Error("no cards.json.gz path (--cards) to map names to oracle ids");
    if (!o.http?.edhrec) throw new Error("no EDHREC requester");
    const cards = JSON.parse(gunzipSync(await readFile(o.cardsPath)).toString("utf8")) as (NamedCard &
      CompactCard)[];
    const r = await fetchEdhrec({
      http: o.http.edhrec,
      index: buildNameIndex(cards),
      pairCards: cards,
      expensive: true,
      extra: o.edhrecExtra,
      top: o.edhrecTop,
      now: o.now,
      clockMs: o.clockMs,
      deadlineMs: o.edhrecDeadlineMs,
      log,
    });
    if (r.stats.written === 0) throw new Error(`no commanders written (${JSON.stringify(r.stats)})`);
    await writeFile(join(o.out, "edhrec.json.gz"), r.gz);
    if (r.expensive) {
      await writeFile(join(o.out, "edhrec-expensive.json.gz"), r.expensive.gz);
      meta.counts.edhrecExpensive = r.stats.expensiveWritten;
    }
    meta.counts.edhrecCommanders = r.stats.written;
    meta.counts.edhrecSkipped = r.stats.skippedUnmapped + r.stats.failed;
    log(`edhrec: ${JSON.stringify(r.stats)}`);
  } catch (e) {
    log(`EDHREC SKIPPED: ${(e as Error).message}`);
  }
}
