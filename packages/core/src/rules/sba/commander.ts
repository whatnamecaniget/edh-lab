/**
 * Commander-specific rules outside the state-based check: commander tax (CR 903.8), the hand/library
 * replacement (CR 903.9b) and the commander combat-damage ledger (CR 903.10a, 702.124d).
 */
import type { CardZone, ObjectId, PlayerId, SbaPlayer } from "./types.ts";

/** Times each player has cast each commander from the command zone: ledger[player][commander]. */
export type CommanderTaxLedger = Readonly<Record<PlayerId, Readonly<Record<ObjectId, number>>>>;

/**
 * Extra generic mana to cast `commander` from the command zone (CR 903.8): {2} for each previous time the
 * player casting it has cast it from there. Partners are counted separately (CR 702.124d).
 */
export function commanderTax(ledger: CommanderTaxLedger, player: PlayerId, commander: ObjectId): number {
  return 2 * (ledger[player]?.[commander] ?? 0);
}

/** Records one cast of `commander` from the command zone by `player`. Returns a new ledger. */
export function recordCommanderCast(
  ledger: CommanderTaxLedger,
  player: PlayerId,
  commander: ObjectId,
): CommanderTaxLedger {
  const mine = ledger[player] ?? {};
  return { ...ledger, [player]: { ...mine, [commander]: (mine[commander] ?? 0) + 1 } };
}

/**
 * Where a card heading to `destination` may end up (CR 903.9b): a commander going to its owner's hand or
 * library may go to the command zone instead. Graveyard and exile are handled later as a state-based
 * choice (CR 903.9a, 704.6d), so they are not replaced here.
 */
export function commanderDestinationOptions(
  card: { readonly isCommander?: boolean },
  destination: CardZone,
): readonly CardZone[] {
  if (card.isCommander === true && (destination === "hand" || destination === "library")) {
    return [destination, "command"];
  }
  return [destination];
}

/** Applies the owner's CR 903.9b choice. */
export function resolveCommanderDestination(
  card: { readonly isCommander?: boolean },
  destination: CardZone,
  toCommandZone: boolean,
): CardZone {
  return toCommandZone && commanderDestinationOptions(card, destination).includes("command")
    ? "command"
    : destination;
}

/**
 * Adds combat damage dealt to `player` by `commander` (CR 903.10a). Only combat damage counts; each
 * commander, including each of two partners, has its own tally (CR 702.124d).
 */
export function recordCommanderCombatDamage(
  player: SbaPlayer,
  commander: ObjectId,
  amount: number,
): SbaPlayer {
  const damage = player.commanderDamage ?? {};
  if (amount <= 0) return { ...player, commanderDamage: damage };
  return { ...player, commanderDamage: { ...damage, [commander]: (damage[commander] ?? 0) + amount } };
}
