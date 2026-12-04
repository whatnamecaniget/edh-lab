/** Pure helpers for the upgrader page: budget input handling and the remembered settings. */

export const MAX_BUDGET = 200;
export const DEFAULT_BUDGET = 25;
export const PREFS_KEY = "edh-upgrade-prefs";

export interface UpgradePrefs {
  deckId: string | null;
  budgetEur: number;
  /** Most EUR for one card; null for no limit. */
  capEur: number | null;
}

export const DEFAULT_PREFS: UpgradePrefs = { deckId: null, budgetEur: DEFAULT_BUDGET, capEur: null };

const asNumber = (v: unknown): number =>
  typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;

/** A budget from a slider or a typed value: a whole-cent amount from 0 to MAX_BUDGET; junk becomes `fallback`. */
export function normaliseBudget(v: unknown, fallback = DEFAULT_BUDGET): number {
  const n = asNumber(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(MAX_BUDGET, Math.max(0, n)) * 100) / 100;
}

/** A per-card cap: null (no limit) for an empty, zero, negative or junk value. */
export function normaliseCap(v: unknown): number | null {
  const n = asNumber(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(Math.min(MAX_BUDGET, n) * 100) / 100;
}

export function parsePrefs(raw: string | null): UpgradePrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const o = JSON.parse(raw) as Partial<UpgradePrefs> | null;
    if (typeof o !== "object" || o === null) return { ...DEFAULT_PREFS };
    return {
      deckId: typeof o.deckId === "string" ? o.deckId : null,
      budgetEur: normaliseBudget(o.budgetEur),
      capEur: normaliseCap(o.capEur),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export const serialisePrefs = (p: UpgradePrefs): string => JSON.stringify(p);

/** File-safe slug of a deck name. */
export const slug = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "deck";
