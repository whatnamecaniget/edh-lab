/**
 * Stage 2 of the builder (T-149): with budget left after the foundation, the deck takes the upgrader's
 * swaps in power mode (upgrade/upgrade.ts with `power` and `lands`): judged by how much better they make
 * the deck, not by value per euro, so price only limits what fits (the same gain is needed at any price,
 * T-154); power cards off the EDHREC page, combos with cards in the deck and, with the expensive view, what
 * the most expensive decks of the commander play count. Owned cards
 * stay as the foundation picked them (no free swaps). Each upgrade says what it replaces, its price and why;
 * unspent money is fine when nothing is worth it, and `upgradeStop` says so.
 */
import type { CompactCard } from "../card.ts";
import type {
  ComboInput,
  EdhrecExpensiveInput,
  EdhrecInput,
  OwnedCard,
  PriceInput,
  RolesInput,
} from "../rank/types.ts";
import { restateStop, suggestUpgrades } from "../upgrade/upgrade.ts";
import { type AddOptions, swapMany } from "./edit.ts";
import type { BuildRole, BuiltDeck, DeckUpgrade } from "./types.ts";

export interface UpgradeDeckOptions {
  /** EUR left to spend. */
  budgetEur: number;
  maxCardEur?: number;
  prices?: PriceInput | undefined;
  exclude?: readonly string[];
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
  combos?: readonly ComboInput[];
  /** EDHREC's expensive view and how much it counts (0..1), as in UpgradeOptions (T-154). */
  expensive?: EdhrecExpensiveInput;
  expensiveWeight?: number;
  /** Commander bracket (UpgradeOptions.bracket). */
  bracket?: 1 | 2 | 3 | 4 | 5;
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
    ...(opts.expensive ? { expensive: opts.expensive, expensiveWeight: opts.expensiveWeight ?? 1 } : {}),
    ...(opts.bracket ? { bracket: opts.bracket } : {}),
  });
  const upgrades: DeckUpgrade[] = [];
  const swaps: { outOid: string; card: CompactCard; opts: AddOptions }[] = [];
  for (const s of r.buys) {
    const replaces = s.replaces;
    if (!replaces) continue;
    const reasons = s.reasons.filter((x) => !x.startsWith("€") && x !== "You own it.");
    swaps.push({
      outOid: replaces.oid,
      card: s.card,
      opts: { source: "buy", eur: s.eur, ...(opts.roleTags ? { roleTags: opts.roleTags } : {}) },
    });
    upgrades.push({ card: s.card, replaces, eur: s.eur, gain: s.gain, reasons });
  }
  // One revalidation for all of them.
  const out = swapMany(deck, swaps, roles, (p, i) => {
    const u = upgrades[i] as DeckUpgrade;
    const s = r.buys.find((b) => b.card.oid === u.card.oid);
    return {
      ...p,
      why: "upgrade",
      reason: [`Replaces ${u.replaces.name}.`, ...u.reasons, `Buy for ${eurText(u.eur)}.`].join(" "),
      ...(s && s.inclusion > 0 ? { inclusion: s.inclusion, synergy: s.synergy } : {}),
    };
  });
  // One amount, from the deck as built: an upgrade that replaced a card the foundation bought freed its price.
  const left = budget - (out.buys.totalEur - deck.buys.totalEur);
  return { ...out, upgrades, upgradeStop: restateStop(r.stop, left).message };
}
