/** Pure helpers for the upgrader page: budget input handling and the remembered settings. */

export const MAX_BUDGET = 5000;
export const DEFAULT_BUDGET = 25;
export const PREFS_KEY = "edh-upgrade-prefs";

/** Budgets the slider can land on: 1 euro steps up to 30, then coarser up to MAX_BUDGET. */
export const BUDGET_STOPS: readonly number[] = (() => {
  const out: number[] = [];
  const run = (from: number, to: number, step: number): void => {
    for (let b = from; b <= to; b += step) out.push(b);
  };
  run(0, 30, 1);
  run(35, 100, 5);
  run(110, 300, 10);
  run(325, 1000, 25);
  run(1050, 2000, 50);
  run(2100, MAX_BUDGET, 100);
  return out;
})();

/** The budget at a slider position (clamped to the stops). */
export const budgetAt = (index: number): number =>
  BUDGET_STOPS[Math.min(BUDGET_STOPS.length - 1, Math.max(0, Math.round(index)))] ?? 0;

/** The slider position for a budget: the highest stop at or below it. */
export function stopIndex(budget: number): number {
  let i = 0;
  while (i + 1 < BUDGET_STOPS.length && (BUDGET_STOPS[i + 1] ?? Number.POSITIVE_INFINITY) <= budget) i += 1;
  return i;
}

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
