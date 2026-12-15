/**
 * Combat rules (CR 506-511): attack and block legality, combat damage with first strike, double strike,
 * trample, deathtouch, lifelink, infect, wither, protection and commander damage. Pure and JSON-only.
 */
export { attackRestrictions, legalAttackTargets, validateAttackers } from "./attack.ts";
export { blockableAttackers, canBlock, validateBlockers } from "./block.ts";
export { defendingPlayerOf } from "./common.ts";
export {
  type CombatDamageChoices,
  type CombatDamageRun,
  type CombatDamageStepOutcome,
  combatDamageSteps,
  damageDealers,
  defaultDamageAssignment,
  resolveCombatDamage,
  resolveCombatDamageStep,
  validateDamageAssignment,
} from "./damage.ts";
export {
  type CombatProfile,
  combatCreatureFromCard,
  combatProfileFromCard,
  combatProfileFromText,
} from "./profile.ts";
export * from "./types.ts";
