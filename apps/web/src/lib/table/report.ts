/**
 * T-196c: the "Should be automatic" list. A manual window or reminder the player thinks the engine should have
 * handled is noted here (card name, why the window opened, its text, turn, rules mode, game seed), kept in the
 * browser, and copied as markdown for FEEDBACK.md. Card names and rules text only: no game state, no personal data.
 */

export interface ReportEntry {
  card: string;
  /** Why the window opened: the engine's reason and its title. */
  reason: string;
  text: string;
  turn: number | null;
  ruleMode: string;
  /** null where the screen doesn't know the game's seed (guests). */
  seed: number | null;
}

const KEY = "edh-lab.table.automation-reports";
const MAX = 200;

/** One game's window for one card and reason is noted once. */
export const entryKey = (e: ReportEntry): string => [e.seed ?? "?", e.card, e.reason, e.text].join("\x01");

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

const isEntry = (x: unknown): x is ReportEntry => {
  if (typeof x !== "object" || x === null) return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.card === "string" &&
    typeof e.reason === "string" &&
    typeof e.text === "string" &&
    typeof e.ruleMode === "string" &&
    (e.turn === null || typeof e.turn === "number") &&
    (e.seed === null || typeof e.seed === "number")
  );
};

export class ReportList {
  private entries: ReportEntry[] = [];
  /** Windows already noted in this game. Without a known seed, only those noted since the screen opened count. */
  private readonly seen = new Set<string>();
  private readonly store: Storage | null;

  constructor(store: Storage | null = browserStorage()) {
    this.store = store;
    try {
      const raw = store?.getItem(KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) this.entries = parsed.filter(isEntry).slice(-MAX);
    } catch {
      this.entries = [];
    }
    for (const x of this.entries) if (x.seed !== null) this.seen.add(entryKey(x));
  }

  get count(): number {
    return this.entries.length;
  }

  all(): readonly ReportEntry[] {
    return this.entries;
  }

  has(e: ReportEntry): boolean {
    return this.seen.has(entryKey(e));
  }

  /** Adds the entry; false when this game already has it. */
  add(e: ReportEntry): boolean {
    if (this.has(e)) return false;
    this.seen.add(entryKey(e));
    this.entries = [...this.entries, e].slice(-MAX);
    try {
      this.store?.setItem(KEY, JSON.stringify(this.entries));
    } catch {
      /* storage full or blocked: the list still works until the page closes */
    }
    return true;
  }

  clear(): void {
    this.entries = [];
    this.seen.clear();
    try {
      this.store?.removeItem(KEY);
    } catch {
      /* nothing to do */
    }
  }
}

const one = (s: string): string => s.replace(/\s+/g, " ").trim();

/** The list as markdown, ready to paste into FEEDBACK.md. */
export function formatReport(entries: readonly ReportEntry[]): string {
  if (entries.length === 0) return "";
  const lines = ["## Should be automatic", ""];
  for (const e of entries) {
    const where = [
      e.turn !== null ? `turn ${e.turn}` : null,
      `rules ${e.ruleMode}`,
      e.seed !== null ? `seed ${e.seed}` : null,
    ].filter(Boolean);
    lines.push(`- **${one(e.card) || "(no card)"}**: ${one(e.reason)} (${where.join(", ")})`);
    if (e.text.trim()) lines.push(`  > ${one(e.text)}`);
  }
  return `${lines.join("\n")}\n`;
}
