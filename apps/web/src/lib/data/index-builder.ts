import { type CardIndex, type CompactCard, type CompactPrint, normaliseName } from "@edh-lab/core";

/** Hands the main thread back to the browser between slices, so no single task runs long. */
export type Yielder = () => Promise<void>;

/** Yield to the event loop (MessageChannel avoids the 4 ms clamp of nested setTimeout). */
export const yieldToMain: Yielder = () =>
  new Promise((resolve) => {
    if (typeof MessageChannel === "undefined") {
      setTimeout(resolve, 0);
      return;
    }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(null);
  });

const noYield: Yielder = () => Promise.resolve();

export type PrintMaps = Pick<CardIndex, "byPrintId" | "bySetCn" | "printsByOid">;

/** Name keys for a slice of cards: the full name of each, plus front-face aliases of multi-face cards. */
export interface NameKeys {
  keys: string[];
  /** [front-face key, position in this slice] */
  aliases: [string, number][];
}

/** The expensive part of the name index (normaliseName); the data worker runs it off the main thread. */
export function nameKeys(cards: readonly CompactCard[]): NameKeys {
  const keys: string[] = [];
  const aliases: [string, number][] = [];
  cards.forEach((c, i) => {
    keys.push(normaliseName(c.name));
    if (c.name.includes("//")) aliases.push([normaliseName(c.name.split("//")[0] as string), i]);
  });
  return { keys, aliases };
}

/**
 * Builds the same name map as core's buildIndex from slices of cards that arrive in order:
 * full names first (later duplicates win), then front-face aliases where no name claims the key.
 */
export class NameIndexBuilder {
  private readonly byName = new Map<string, CompactCard>();
  private readonly pending: [string, CompactCard][] = [];

  add(cards: readonly CompactCard[], keys: NameKeys = nameKeys(cards)): void {
    for (let i = 0; i < cards.length; i++) this.byName.set(keys.keys[i] as string, cards[i] as CompactCard);
    for (const [key, i] of keys.aliases) this.pending.push([key, cards[i] as CompactCard]);
  }

  finish(): Map<string, CompactCard> {
    for (const [key, c] of this.pending) if (!this.byName.has(key)) this.byName.set(key, c);
    this.pending.length = 0;
    return this.byName;
  }
}

const normCn = (cn: string): string => cn.trim().toLowerCase();

/** The printing maps of core's buildIndex (same keys, same English preference on set + number clashes). */
export function printMaps(prints: readonly CompactPrint[]): PrintMaps {
  const byPrintId = new Map<string, CompactPrint>();
  const bySetCn = new Map<string, CompactPrint>();
  const printsByOid = new Map<string, CompactPrint[]>();
  for (const p of prints) {
    byPrintId.set(p.id.toLowerCase(), p);
    const k = `${p.set.toLowerCase()}|${normCn(p.cn)}`;
    const prev = bySetCn.get(k);
    // prefer English printing when set+cn collides across languages
    if (!prev || (prev.lang !== "en" && p.lang === "en")) bySetCn.set(k, p);
    const list = printsByOid.get(p.oid);
    if (list) list.push(p);
    else printsByOid.set(p.oid, [p]);
  }
  return { byPrintId, bySetCn, printsByOid };
}

/**
 * A full CardIndex whose printing maps are built on first use. Only matching an import reads them,
 * and building them for 100k+ printings costs ~0.75 s of main thread on a throttled phone CPU, so pages
 * that just show prices (the collection) never pay for it.
 */
export function withPrints(byName: Map<string, CompactCard>, prints: readonly CompactPrint[]): CardIndex {
  let maps: PrintMaps | null = null;
  const get = (): PrintMaps => {
    maps ??= printMaps(prints);
    return maps;
  };
  return {
    byName,
    get byPrintId() {
      return get().byPrintId;
    },
    get bySetCn() {
      return get().bySetCn;
    },
    get printsByOid() {
      return get().printsByOid;
    },
  };
}

const SLICE = 2000;

async function inSlices<T>(items: readonly T[], each: (slice: readonly T[]) => void, pause: Yielder) {
  for (let i = 0; i < items.length; i += SLICE) {
    if (i > 0) await pause();
    each(items.slice(i, i + SLICE));
  }
}

/** core's buildIndex(cards, []).byName, built in slices with a pause between them. */
export async function buildNameIndex(
  cards: readonly CompactCard[],
  pause: Yielder = noYield,
): Promise<Map<string, CompactCard>> {
  const b = new NameIndexBuilder();
  await inSlices(cards, (s) => b.add(s), pause);
  return b.finish();
}

/** An index with names only; the printing maps stay empty until the printings are loaded. */
export function namesOnly(byName: Map<string, CompactCard>): CardIndex {
  return { byName, byPrintId: new Map(), bySetCn: new Map(), printsByOid: new Map() };
}
