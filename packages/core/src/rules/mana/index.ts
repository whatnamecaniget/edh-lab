/** Mana, costs and payment (T-162): CR 106, 107.4, 118, 601.2f–h, 605, 903.8. See docs/rules/mana.md. */
export {
  basicLandTypeAbilities,
  manaSourceState,
  parseManaAbilityLine,
  parseManaSource,
  parseProduction,
  parseRestriction,
  productionMask,
  TOKEN_MANA_TEXT,
  tokenManaSource,
} from "./abilities.ts";
export {
  addCost,
  addRequirements,
  applyCostModifiers,
  type CardCosts,
  cardCosts,
  commanderTax,
  EMPTY_REQUIREMENT,
  manaCost,
  parseCostClause,
  parseManaRequirement,
  requirementSize,
  resolveX,
  withKicker,
  withX,
} from "./cost.ts";
export { autoPay, canPayCost, maxPayableX, restrictionAllows } from "./pay.ts";
export {
  addMana,
  EMPTY_MANA_POOL,
  emptyManaPool,
  formatPool,
  type PoolEmptying,
  poolCounts,
  poolTotal,
  removeFromPool,
} from "./pool.ts";
export {
  ANY_TYPE,
  COLOURS_MASK,
  coloursMask,
  formatRequirement,
  GENERIC_ONLY,
  MANA_TYPES,
  maskSymbol,
  maskTypes,
  typeMask,
} from "./symbols.ts";
export type * from "./types.ts";
