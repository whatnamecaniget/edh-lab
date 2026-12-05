/**
 * Compiles a Commander deck once for many goldfish games (T-055): one `CardProfile` per distinct card
 * (commanders first), the library as profile indices in deck order (each entry repeated by its quantity;
 * the engine shuffles), the Spellbook combos the deck can assemble, profile coverage and warnings. The
 * result is plain data (structured-cloneable) for Web Workers.
 *
 * Decisions:
 *  - Colour identity = the commanders' combined identity (CR 903.4, 702.124c); "any colour" mana is resolved
 *    against it by `profileCard`.
 *  - A deck whose library is not 100 − commanders cards still compiles and runs; a warning says so.
 *  - Each land profile gets `land.types` (basic land types) and `land.basic` from the front-face type line:
 *    the engine needs them for fetch lands and land searches (CR 701.23a).
 *  - A nonland card whose `mc` is empty always lists "no-mana-cost" in `unmodelled`, also under a hand
 *    model, so the engine never casts it (CR 118.6). A land-kind profile is never cast, whatever its `cost`
 *    (MDFC land models keep the front-face spell cost).
 *  - Combos: a piece is found by oracle id, else by name (full or front face). A combo is kept only when
 *    every piece is in the deck and every piece flagged `commander` is one of the commanders. Spellbook's
 *    `zone` lists where a piece may be (B battlefield, H hand, G graveyard, E exile, L library, C command
 *    zone); a piece that can be on the battlefield or in hand is reachable, one that can only be in G, E, L
 *    or C is not, and its combo is dropped and counted in a warning. Variants with the same piece set are
 *    merged: the first (most popular) id is kept with the strongest win of the variants.
 *  - Win: "table" when a result matches TABLE_WIN, else "one" when one matches ONE_WIN, else null (the combo
 *    is reported as assembled but does not end the game).
 */
import type { CompactCard } from "../card.ts";
import { parseTypeLine } from "../card-helpers.ts";
import { normaliseName } from "../collection/match.ts";
import { combinedColourIdentity } from "../commander.ts";
import type { CommanderDeckInput } from "../deck.ts";
import type { ComboInput, ComboPieceInput, RolesInput } from "../rank/types.ts";
import { colourMask } from "../search/values.ts";
import type { CardModel } from "./models.ts";
import { profileCard } from "./profile.ts";
import type { CardProfile, ColourMask, CompiledCombo, CompiledDeck, ProfileCoverage } from "./types.ts";

/** Optional feeds for `compileDeck`: Tagger roles, Spellbook combos, hand models (default `HAND_MODELS`). */
export interface SimData {
  roles?: RolesInput;
  combos?: readonly ComboInput[];
  models?: Readonly<Record<string, CardModel>>;
}

const TABLE_WIN = /win the game|each opponent loses|^(near-)?infinite (combat )?(damage|lifeloss)$/i;
const ONE_WIN = /target opponent|one opponent|target player/i;
const NO_MANA_COST = "no-mana-cost";
const LAND_TYPE: Readonly<Record<string, ColourMask>> = {
  Plains: 1,
  Island: 2,
  Swamp: 4,
  Mountain: 8,
  Forest: 16,
};

/** Spellbook's zone letters for a piece; the field is on the data but not on `ComboPieceInput`. */
function pieceZone(piece: ComboPieceInput): string | undefined {
  const zone = (piece as { zone?: unknown }).zone;
  return typeof zone === "string" && zone.length > 0 ? zone : undefined;
}

/** A piece the goldfish can use: no zone given, or it may be on the battlefield or in hand. */
function reachable(piece: ComboPieceInput): boolean {
  const zone = pieceZone(piece);
  return zone === undefined || /[BH]/i.test(zone);
}

export function comboWin(produces: readonly string[]): CompiledCombo["win"] {
  if (produces.some((r) => TABLE_WIN.test(r))) return "table";
  if (produces.some((r) => ONE_WIN.test(r))) return "one";
  return null;
}

const WIN_RANK = { table: 2, one: 1 } as const;
const winRank = (w: CompiledCombo["win"]): number => (w === null ? 0 : WIN_RANK[w]);

/** Tags per oid for the deck's cards only (roles.json maps tag → oids). */
function tagsFor(roles: RolesInput | undefined, oids: ReadonlySet<string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!roles) return out;
  for (const [tag, list] of Object.entries(roles)) {
    for (const oid of list) {
      if (!oids.has(oid)) continue;
      const tags = out.get(oid);
      if (tags) tags.push(tag);
      else out.set(oid, [tag]);
    }
  }
  return out;
}

/** Adds what the engine needs beyond `profileCard`: land types, the basic flag, the no-mana-cost flag. */
function finishProfile(profile: CardProfile, card: CompactCard): CardProfile {
  if (profile.land) {
    const t = parseTypeLine(card.faces?.[0]?.type ?? card.type);
    let types = 0;
    for (const s of t.subtypes) types |= LAND_TYPE[s] ?? 0;
    // A copy: a hand model's `land` object is shared with HAND_MODELS.
    const land = { ...profile.land };
    if (types !== 0) land.types = types;
    if (t.supertypes.includes("Basic")) land.basic = true;
    profile.land = land;
  }
  if (profile.kind !== "land" && card.mc.trim() === "" && !profile.unmodelled.includes(NO_MANA_COST)) {
    profile.unmodelled = [...profile.unmodelled, NO_MANA_COST].sort();
  }
  return profile;
}

function coverageOf(profiles: readonly CardProfile[]): ProfileCoverage {
  const coverage: ProfileCoverage = { modelled: 0, textOnly: 0, unmodelled: [] };
  for (const p of profiles) {
    if (p.source === "model") coverage.modelled++;
    else if (p.source === "text") coverage.textOnly++;
    if (p.unmodelled.length > 0)
      coverage.unmodelled.push({ oid: p.oid, name: p.name, roles: [...p.unmodelled] });
  }
  return coverage;
}

interface ComboResult {
  combos: CompiledCombo[];
  /** Combos whose pieces are all in the deck but one can only be in the graveyard, exile, library or command zone. */
  unreachable: number;
}

function compileCombos(
  combos: readonly ComboInput[],
  profiles: readonly CardProfile[],
  byOid: ReadonlyMap<string, number>,
  commanders: readonly number[],
): ComboResult {
  const byName = new Map<string, number>();
  profiles.forEach((p, i) => {
    byName.set(normaliseName(p.name), i);
    const front = p.name.split(" // ")[0];
    if (front && front !== p.name && !byName.has(normaliseName(front))) byName.set(normaliseName(front), i);
  });
  const resolve = (piece: ComboPieceInput): number | undefined =>
    (piece.oracleId !== undefined ? byOid.get(piece.oracleId) : undefined) ??
    byName.get(normaliseName(piece.name));

  const out: CompiledCombo[] = [];
  const bySet = new Map<string, CompiledCombo>();
  let unreachable = 0;
  for (const combo of combos) {
    const pieces: number[] = [];
    let inDeck = combo.cards.length > 0;
    let usable = true;
    for (const piece of combo.cards) {
      const i = resolve(piece);
      if (i === undefined || (piece.commander === true && !commanders.includes(i))) {
        inDeck = false;
        break;
      }
      if (!reachable(piece)) usable = false;
      if (!pieces.includes(i)) pieces.push(i);
    }
    if (!inDeck) continue;
    if (!usable) {
      unreachable++;
      continue;
    }
    const win = comboWin(combo.produces);
    const key = [...pieces].sort((a, b) => a - b).join(",");
    const prev = bySet.get(key);
    if (prev) {
      if (winRank(win) > winRank(prev.win)) prev.win = win;
      continue;
    }
    const compiled: CompiledCombo = { id: combo.id, pieces, win };
    bySet.set(key, compiled);
    out.push(compiled);
  }
  return { combos: out, unreachable };
}

/** Compiles a deck for the goldfish engine. Never throws on an unfinished deck: it warns instead. */
export function compileDeck(input: CommanderDeckInput, data: SimData = {}): CompiledDeck {
  const identity = colourMask(combinedColourIdentity(input.commanders));
  const oids = new Set<string>([
    ...input.commanders.map((c) => c.oid),
    ...input.cards.map((e) => e.card.oid),
  ]);
  const tags = tagsFor(data.roles, oids);
  const profiles: CardProfile[] = [];
  const byOid = new Map<string, number>();
  const add = (card: CompactCard): number => {
    const known = byOid.get(card.oid);
    if (known !== undefined) return known;
    const profile = data.models
      ? profileCard(card, identity, tags.get(card.oid) ?? [], data.models)
      : profileCard(card, identity, tags.get(card.oid) ?? []);
    byOid.set(card.oid, profiles.length);
    profiles.push(finishProfile(profile, card));
    return profiles.length - 1;
  };

  const commanders = input.commanders.map(add);
  const library: number[] = [];
  for (const { card, qty } of input.cards) {
    const i = add(card);
    const copies = Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : 0;
    for (let q = 0; q < copies; q++) library.push(i);
  }

  const warnings: string[] = [];
  const total = commanders.length + library.length;
  if (total !== 100) warnings.push(`The deck has ${total} cards, not 100: the simulation runs it as it is.`);
  if (commanders.length === 0) warnings.push("The deck has no commander.");
  const { combos, unreachable } = compileCombos(data.combos ?? [], profiles, byOid, commanders);
  if (unreachable > 0) {
    warnings.push(
      `${unreachable} combo${unreachable === 1 ? "" : "s"} need a card in the graveyard, exile, library or command zone; not simulated.`,
    );
  }

  return {
    profiles,
    library: Uint16Array.from(library),
    commanders,
    identity,
    combos,
    coverage: coverageOf(profiles),
    warnings,
  };
}
