/**
 * Oracle text → typed abilities (T-166), and a small pure interpreter for the effects it understands.
 * See docs/rules/effects.md.
 */

export { parseCost } from "./cost.ts";
export { type CoverageReport, foldPhrase, parserCoverage } from "./coverage.ts";
export { parseCondition, parseEffect, parseMana, predefinedToken } from "./effect.ts";
export { parseFilter } from "./filter.ts";
export {
  type ActivationState,
  amountValue,
  apnapOrder,
  applyEffect,
  canActivate,
  conditionHolds,
  endTurnCleanup,
  keywordsOf,
  matchesFilter,
  powerOf,
  resolveAbility,
  resolveDecision,
  toughnessOf,
} from "./interpret.ts";
export {
  manualTexts,
  type OracleCardInput,
  type OracleFaceInput,
  parseCard,
  parseFace,
  parseParagraph,
} from "./parse.ts";
export { ANY_NUMBER, newCtx, type ParseCtx } from "./refs.ts";
export { normaliseText } from "./text.ts";
export * from "./types.ts";
export * from "./world.ts";
