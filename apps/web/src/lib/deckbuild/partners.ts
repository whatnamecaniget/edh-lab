import { type CompactCard, partnerAbilities, validateCommanderPair } from "@edh-lab/core";

/** Whether the card has any partner-style ability (Partner, Partner with, Friends forever, Choose a Background, Doctor's companion). */
export const canHavePartner = (card: CompactCard): boolean => partnerAbilities(card).length > 0;

/** CR 702.124: whether `a` and `b` may be designated together (the rule is mutual, so both orders are tried). */
export const pairsWith = (a: CompactCard, b: CompactCard): boolean =>
  a.oid !== b.oid && (validateCommanderPair(a, b).ok || validateCommanderPair(b, a).ok);

/**
 * Cards that can be the lead's partner, owned first, then by EDHREC popularity (lower rank = more played),
 * then name. Empty for a lead with no partner ability.
 */
export function partnerCandidates(
  lead: CompactCard,
  cards: readonly CompactCard[],
  owned: ReadonlyMap<string, number>,
): CompactCard[] {
  if (!canHavePartner(lead)) return [];
  return cards
    .filter((c) => c.leg.commander === "legal" && pairsWith(lead, c))
    .sort(
      (a, b) =>
        Number(owned.has(b.oid)) - Number(owned.has(a.oid)) ||
        (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY) ||
        a.name.localeCompare(b.name),
    );
}
