/**
 * State-based actions and zone-change rules (CR 704, 800.4a, 903.8-903.10). Pure, deterministic,
 * JSON-serialisable. See docs/rules/sba.md.
 */
export {
  applySbaActions,
  autoDecide,
  concede,
  isValidDecision,
  type LeaveResult,
  leaveGame,
  markChecked,
  type RunOptions,
  type RunResult,
  runStateBasedActions,
  type SbaApplyResult,
} from "./apply.ts";
export { COMMANDER_DAMAGE_TO_LOSE, checkStateBasedActions, POISON_TO_LOSE } from "./check.ts";
export {
  type CommanderTaxLedger,
  commanderDestinationOptions,
  commanderTax,
  recordCommanderCast,
  recordCommanderCombatDamage,
  resolveCommanderDestination,
} from "./commander.ts";
export { parseEnchant, type SbaCardTraits, sbaTraitsFromCard } from "./from-card.ts";
export { canEnchantPermanent, canEnchantPlayer, matchesFilter, protectedFrom } from "./matching.ts";
export type * from "./types.ts";
