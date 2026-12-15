import {
  BUILD_ROLES,
  type BuildPick,
  type BuildRole,
  type BuiltDeck,
  type CompactCard,
  cleanRoles,
  DEFAULT_ROLE_TAGS,
  type EdhrecInput,
  edhrecPagesFor,
  isPowerCard,
  isSubsetIdentity,
  type PickSource,
  type RolesInput,
} from "@edh-lab/core";

export interface SwapSuggestion {
  out: BuildPick;
  card: CompactCard;
  source: PickSource;
  /** EUR for a buy; null for an owned card. */
  eur: number | null;
  reason: string;
}

export interface SwapContext {
  /** Every card, by oracle id. */
  cards: ReadonlyMap<string, CompactCard>;
  /** Copies owned, by oracle id. */
  owned: ReadonlyMap<string, number>;
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** EUR still free to spend on buys. */
  budgetLeftEur: number;
  limit?: number;
}

const MARGIN = 0.08;

const score = (inclusion: number | undefined, synergy: number | undefined): number =>
  (inclusion ?? 0) / 100 + 0.5 * Math.max(0, synergy ?? 0);

/**
 * A card's roles as the builder reads them (cleanRoles): Tagger's ramp tag on Mana Drain, rituals, altars or
 * one-shot Treasure does not make them ramp (T-152), so they never stand in for a ramp card at its minimum.
 */
function rolesOf(card: CompactCard, roles: RolesInput): BuildRole[] {
  const tagged = BUILD_ROLES.filter((r) => DEFAULT_ROLE_TAGS[r].some((t) => roles[t]?.includes(card.oid)));
  return cleanRoles(tagged, false, card);
}

/**
 * Better cards from the commander's EDHREC list than the weakest cards in the deck: owned first, buys only
 * inside the budget left. A swap never takes a role below its minimum unless the new card has that role.
 */
export function suggestSwaps(deck: BuiltDeck, ctx: SwapContext): SwapSuggestion[] {
  const pages = edhrecPagesFor(deck.commanders, ctx.edhrec);
  if (pages.length === 0) return [];
  const cmdrNames = deck.commanders.map((c) => c.name).join(" + ");
  const inDeck = new Set([...deck.picks.map((p) => p.card.oid), ...deck.commanders.map((c) => c.oid)]);
  const report = new Map(deck.roles.map((r) => [r.role, r]));

  const candidates: {
    card: CompactCard;
    s: number;
    inclusion: number;
    synergy: number;
    owned: boolean;
  }[] = [];
  // Best inclusion and synergy per card over the pages (a pair page alone, else both single pages).
  const listed = new Map<string, [number, number]>();
  for (const page of pages) {
    for (const [oid, inclusion, synergy] of page.cards) {
      const prev = listed.get(oid);
      listed.set(oid, [
        Math.max(prev?.[0] ?? 0, inclusion),
        Math.max(prev?.[1] ?? Number.NEGATIVE_INFINITY, synergy),
      ]);
    }
  }
  for (const [oid, [inclusion, synergy]] of listed) {
    if (inDeck.has(oid)) continue;
    const card = ctx.cards.get(oid);
    if (card?.leg.commander !== "legal" || !isSubsetIdentity(card.ci, deck.colourIdentity)) continue;
    if (/\bLand\b/.test(card.type)) continue;
    const owned = (ctx.owned.get(oid) ?? 0) > 0;
    if (!owned && (card.eur === null || card.eur > ctx.budgetLeftEur)) continue;
    candidates.push({ card, s: score(inclusion, synergy), inclusion, synergy, owned });
  }
  candidates.sort((a, b) => b.s - a.s || a.card.name.localeCompare(b.card.name));

  // Upgrades, combo pieces and power cards are in the deck for strength the EDHREC page does not show.
  const weak = deck.picks
    .filter(
      (p) =>
        !p.land &&
        p.qty === 1 &&
        p.why !== "upgrade" &&
        p.why !== "combo" &&
        !isPowerCard(p.card, p.inclusion),
    )
    .map((p) => ({ p, s: score(p.inclusion, p.synergy) }))
    .sort((a, b) => a.s - b.s || a.p.card.name.localeCompare(b.p.card.name));

  const used = new Set<string>();
  let budget = ctx.budgetLeftEur;
  const out: SwapSuggestion[] = [];
  for (const c of candidates) {
    if (out.length >= (ctx.limit ?? 8)) break;
    if (!c.owned && (c.card.eur ?? Number.POSITIVE_INFINITY) > budget) continue;
    const cRoles = rolesOf(c.card, ctx.roles);
    const target = weak.find(({ p, s }) => {
      if (used.has(p.card.oid) || s + MARGIN > c.s) return false;
      return p.roles.every((r) => {
        const rep = report.get(r);
        return !rep || rep.status === "no-data" || rep.count - 1 >= rep.min || cRoles.includes(r);
      });
    });
    if (!target) continue;
    used.add(target.p.card.oid);
    if (!c.owned) budget -= c.card.eur ?? 0;
    out.push({
      out: target.p,
      card: c.card,
      source: c.owned ? "owned" : "buy",
      eur: c.owned ? null : c.card.eur,
      reason: `In ${Math.round(c.inclusion)}% of ${cmdrNames} decks${
        c.synergy > 0.1 ? ", strong synergy" : ""
      }. ${target.p.card.name} is in ${Math.round(target.p.inclusion ?? 0)}%.`,
    });
  }
  return out;
}
