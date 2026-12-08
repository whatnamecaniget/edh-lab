/**
 * Stage 2 of the builder (T-149): with budget left after the foundation, the deck takes the upgrader's
 * swaps in power mode (upgrade/upgrade.ts with `power` and `lands`): judged by how much better they make
 * the deck, not by value per euro, so price only limits what fits; power cards off the EDHREC page and
 * combos with cards in the deck count, and the more a card costs, the clearer its gain must be. Owned cards
 * stay as the foundation picked them (no free swaps). Each upgrade says what it replaces, its price and why;
 * unspent money is fine when nothing is worth it, and `upgradeStop` says so.
 */
import type { CompactCard } from "../card.ts";
import type { ComboInput, EdhrecInput, OwnedCard, PriceInput, RolesInput } from "../rank/types.ts";
import { suggestUpgrades } from "../upgrade/upgrade.ts";
import { swapCards } from "./edit.ts";
import type { BuildRole, BuiltDeck, DeckUpgrade } from "./types.ts";

export interface UpgradeDeckOptions {
  /** EUR left to spend. */
  budgetEur: number;
  maxCardEur?: number;
  prices?: PriceInput | undefined;
  exclude?: readonly string[];
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
  combos?: readonly ComboInput[];
}

type CardPool = ReadonlyMap<string, CompactCard> | readonly CompactCard[];

const eurText = (x: number): string => `€${x.toFixed(2)}`;

/** `deck` with its upgrades applied; `upgrades` lists them ([] with no money left). */
export function upgradeDeck(
  deck: BuiltDeck,
  collection: readonly OwnedCard[],
  cards: CardPool,
  edhrec: EdhrecInput,
  roles: RolesInput,
  opts: UpgradeDeckOptions,
): BuiltDeck {
  const budget = Math.floor((Number.isFinite(opts.budgetEur) ? opts.budgetEur : 0) * 100 + 1e-6) / 100;
  if (budget < 0.01) return { ...deck, upgrades: [] };
  const r = suggestUpgrades(deck, collection, cards, edhrec, roles, opts.prices ?? new Map(), {
    budgetEur: budget,
    ...(opts.maxCardEur !== undefined && Number.isFinite(opts.maxCardEur)
      ? { maxCardEur: opts.maxCardEur }
      : {}),
    maxFreeSwaps: 0,
    lands: true,
    power: true,
    combos: opts.combos ?? [],
    exclude: opts.exclude ?? [],
    ...(opts.roleTags ? { roleTags: opts.roleTags } : {}),
  });
  let out = deck;
  const upgrades: DeckUpgrade[] = [];
  for (const s of r.buys) {
    const replaces = s.replaces;
    if (!replaces) continue;
    out = swapCards(out, replaces.oid, s.card, roles, {
      source: "buy",
      eur: s.eur,
      ...(opts.roleTags ? { roleTags: opts.roleTags } : {}),
    });
    const reasons = s.reasons.filter((x) => !x.startsWith("€") && x !== "You own it.");
    const picks = out.picks.map((p) =>
      p.card.oid === s.card.oid
        ? {
            ...p,
            why: "upgrade" as const,
            reason: [`Replaces ${replaces.name}.`, ...reasons, `Buy for ${eurText(s.eur)}.`].join(" "),
            ...(s.inclusion > 0 ? { inclusion: s.inclusion, synergy: s.synergy } : {}),
          }
        : p,
    );
    out = { ...out, picks };
    upgrades.push({ card: s.card, replaces, eur: s.eur, gain: s.gain, reasons });
  }
  return { ...out, upgrades, upgradeStop: r.stop.message };
}
