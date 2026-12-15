/** Targeting (CR 115): oracle text -> target specs, target legality, protection, ward and resolution checks. */

export type { ObjectInit } from "./adapt.ts";
export { targetObjectFromCard } from "./adapt.ts";
export type { CheckOptions, ResolutionCheck, WardTrigger } from "./legality.ts";
export {
  canChooseTargets,
  checkTargetsOnResolution,
  filterMismatch,
  isLegalTarget,
  isOpponent,
  legalModes,
  legalTargets,
  playerMatches,
  resolveWard,
  targetCount,
  wardTriggers,
} from "./legality.ts";
export type { ParseOptions } from "./parse.ts";
export {
  ANY_TARGET,
  allTargetSpecs,
  expandPerPlayer,
  needsManualTargets,
  normaliseNames,
  parseCardTargets,
  parseOracleTargets,
  targetsForModes,
  targetsWhenPaid,
} from "./parse.ts";
export type {
  Quality,
  QualitySelector,
  QualitySource,
  TargetingProfile,
  TargetRestriction,
  WardCost,
} from "./qualities.ts";
export {
  canAttachTo,
  canBlockAttacker,
  hasProtectionFrom,
  isDamagePrevented,
  parseQualities,
  restrictionForbids,
  sourceHasQuality,
  targetingProfile,
} from "./qualities.ts";
export type * from "./types.ts";
