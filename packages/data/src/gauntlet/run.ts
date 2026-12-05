import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import {
  buildDeck,
  buildGauntlet,
  type CompactCard,
  type EdhrecInput,
  estimateBracket,
  type Gauntlet,
  type GauntletSource,
  type RolesInput,
  validateCommanderDeck,
} from "@edh-lab/core";
import { type Archetype, type PickOptions, pickArchetypes } from "./pick.ts";

/** Cards of the commander's EDHREC list that make up the synthetic collection. */
export const LIST_CARDS = 99;

export interface GauntletMetaDeck {
  id: string;
  commander: string;
  identity: string;
  archetype: string;
  theme: string;
  bracket: number;
  power: number;
  deckCount: number;
  reason: string;
}

export interface GauntletMeta {
  schemaVersion: 1;
  builtAt: string;
  decks: GauntletMetaDeck[];
}

export interface GauntletOptions extends PickOptions {
  now?: Date;
  /** Fixed seed for the builder. Default 1. */
  seed?: number;
}

export interface GauntletResult {
  gauntlet: Gauntlet;
  meta: GauntletMeta;
}

/** Builds one legal 100-card list per picked commander from its own EDHREC list. Throws naming the commander when a deck is illegal. */
export function buildGauntletDecks(
  edhrec: EdhrecInput,
  cards: readonly CompactCard[],
  roles: RolesInput,
  opts: GauntletOptions = {},
): GauntletResult {
  const now = opts.now ?? new Date();
  const byOid = new Map(cards.map((c) => [c.oid, c]));
  const picks = pickArchetypes(edhrec, byOid, opts);
  const sources: GauntletSource[] = [];
  const meta: GauntletMetaDeck[] = [];

  for (const p of picks) {
    const commander = byOid.get(p.oid);
    const page = edhrec.commanders[p.oid];
    if (!commander || !page) throw new Error(`${p.name}: missing from the inputs`);
    const collection = page.cards
      .filter(([oid]) => byOid.has(oid) && oid !== p.oid)
      .slice(0, LIST_CARDS)
      .map(([oid]) => ({ oid, qty: 1 }));
    const built = buildDeck(commander, collection, byOid, edhrec, roles, {}, { seed: opts.seed ?? 1 });
    const entries = built.picks.map((x) => ({ card: x.card, qty: x.qty }));
    const check = validateCommanderDeck({ commanders: built.commanders, cards: entries });
    if (!check.ok) {
      const why = check.errors.map((e) => `${e.code}: ${e.message}`).join("; ");
      throw new Error(`Gauntlet deck for ${p.name} is not legal: ${why}`);
    }
    const est = estimateBracket({
      entries: [...built.commanders.map((card) => ({ card, qty: 1 })), ...entries],
    });
    sources.push({
      id: p.oid,
      name: p.name,
      commanders: built.commanders,
      cards: entries,
      unmatched: [],
      legal: true,
      bracket: est.bracket,
      power: est.power,
    });
    meta.push(metaOf(p, est.bracket, est.power));
  }
  return {
    gauntlet: buildGauntlet(sources, now),
    meta: { schemaVersion: 1, builtAt: now.toISOString(), decks: meta },
  };
}

const metaOf = (p: Archetype, bracket: number, power: number): GauntletMetaDeck => ({
  id: p.oid,
  commander: p.name,
  identity: p.identity,
  archetype: p.archetype,
  theme: p.theme,
  bracket,
  power,
  deckCount: p.deckCount,
  reason: p.reason,
});

export interface RunGauntletOptions extends GauntletOptions {
  out: string;
  cardsPath: string;
  edhrecPath: string;
  /** Optional: without roles the builder still fills the deck, just without role targets. */
  rolesPath?: string;
  log?: (msg: string) => void;
}

const readJson = async <T>(path: string): Promise<T> => {
  const buf = await readFile(path);
  const text = path.endsWith(".gz") ? gunzipSync(buf).toString("utf8") : buf.toString("utf8");
  return JSON.parse(text) as T;
};

/** Reads the data-branch files and writes archetypes.json and archetypes-meta.json. */
export async function runGauntlet(o: RunGauntletOptions): Promise<GauntletMeta> {
  const log = o.log ?? (() => {});
  const cards = await readJson<CompactCard[]>(o.cardsPath);
  const edhrec = await readJson<EdhrecInput>(o.edhrecPath);
  const roles = o.rolesPath ? await readJson<RolesInput>(o.rolesPath) : {};
  const { gauntlet, meta } = buildGauntletDecks(edhrec, cards, roles, o);
  await mkdir(o.out, { recursive: true });
  await writeFile(join(o.out, "archetypes.json"), JSON.stringify(gauntlet));
  await writeFile(join(o.out, "archetypes-meta.json"), JSON.stringify(meta, null, 1));
  log(`gauntlet: ${gauntlet.decks.length} decks`);
  return meta;
}
