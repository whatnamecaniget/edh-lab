import type { CollectionStore, OwnedCard, OwnedInput } from "../collection/store";

/** A tiny starter collection, by card name. Names that are missing from the card data are skipped. */
export const DEMO_LIST = [
  "1 Atraxa, Praetors' Voice",
  "1 Sol Ring",
  "1 Arcane Signet",
  "1 Command Tower",
  "1 Llanowar Elves",
  "1 Cultivate",
  "1 Counterspell",
  "1 Swords to Plowshares",
  "1 Lightning Bolt",
  "1 Rhystic Study",
  "1 Birds of Paradise",
  "1 Eternal Witness",
  "1 Beast Within",
  "1 Doubling Season",
  "1 Cyclonic Rift",
  "1 Path to Exile",
  "1 Farseek",
  "1 Kodama's Reach",
  "1 Heroic Intervention",
  "1 Reliquary Tower",
  "10 Forest",
  "6 Island",
  "6 Plains",
  "4 Swamp",
].join("\n");

export const DEMO_MARKER_KEY = "edh-lab-demo";
export const DISMISS_KEY = "edh-lab-onboarding-dismissed";
export const COMMANDERS_KEY = "edh-lab-commanders-visited";

/** What the demo wrote, so clearing can take out exactly that and nothing else. */
export interface DemoMarker {
  rows: { key: string; qty: number }[];
}

export const markerOf = (inputs: readonly OwnedCard[]): DemoMarker => ({
  rows: inputs.map((r) => ({ key: r.key, qty: r.qty })),
});

export function parseMarker(raw: string | null): DemoMarker | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { rows?: unknown };
    if (!Array.isArray(v.rows)) return null;
    const rows = v.rows.filter(
      (r): r is { key: string; qty: number } =>
        typeof r === "object" && r !== null && typeof r.key === "string" && typeof r.qty === "number",
    );
    return { rows };
  } catch {
    return null;
  }
}

/**
 * Keys to delete when clearing the demo: only lines still holding exactly the demo quantity.
 * A line the owner has since changed or added to is real data and stays.
 */
export function keysToClear(current: readonly OwnedCard[], marker: DemoMarker): string[] {
  const have = new Map(current.map((r) => [r.key, r.qty]));
  return marker.rows.filter((r) => have.get(r.key) === r.qty).map((r) => r.key);
}

/** Load the demo only into an empty collection. Returns the marker to persist, or null if nothing was written. */
export async function loadDemo(
  store: CollectionStore,
  inputs: readonly OwnedInput[],
): Promise<DemoMarker | null> {
  if ((await store.totals()).lines > 0 || inputs.length === 0) return null;
  await store.merge(inputs);
  return markerOf(await store.all());
}

export async function clearDemo(store: CollectionStore, marker: DemoMarker): Promise<number> {
  const keys = keysToClear(await store.all(), marker);
  for (const k of keys) await store.remove(k);
  return keys.length;
}
