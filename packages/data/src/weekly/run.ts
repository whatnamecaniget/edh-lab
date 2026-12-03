import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Requester } from "../http.ts";
import { fetchRoles } from "../scryfall/roles.ts";
import { fetchCombos } from "../spellbook/combos.ts";
import { fetchOverrides } from "./overrides.ts";
import { fetchRules } from "./rules.ts";

export const WEEKLY_TARGETS = ["combos", "roles", "overrides", "rules"] as const;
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
  http?: { spellbook?: Requester; scryfall?: Requester; wizards?: Requester };
  now?: () => Date;
  log?: (msg: string) => void;
}

export interface WeeklyMeta {
  schemaVersion: 1;
  builtAt: string;
  counts: Partial<Record<"combos" | "roles" | "gameChangers" | "staleOverrides", number>>;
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
  await writeFile(join(o.out, "meta-weekly.json"), JSON.stringify(meta, null, 1));
  return meta;
}
