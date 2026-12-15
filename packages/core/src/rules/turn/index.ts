/**
 * Turn structure, priority and the stack for the shared pod table (CR 500–514, 117, 405, 608, 603.3b, 101.4,
 * 800.4). Pure, deterministic, JSON-serialisable. See docs/rules/turn.md.
 */
export type { FaceSpeed } from "./cards.ts";
export { castSpeedsOf, faceHasFlash } from "./cards.ts";
export { TurnRuleError } from "./errors.ts";
export {
  addMana,
  EMPTY_MANA,
  MANA_SYMBOLS,
  manaPool,
  manaTotal,
  setManaRetention,
  spendMana,
} from "./mana.ts";
export { apnapOrder, isInGame, livingPlayers, nextPlayerAfter } from "./order.ts";
export type { Actor, AttackDeclaration, BlockDeclaration, CleanupReport } from "./priority.ts";
export {
  activateAbility,
  castSpell,
  counterObject,
  declareAttackers,
  declareBlockers,
  defendingPlayers,
  eliminatePlayer,
  finishCleanup,
  passPriority,
  playLand,
  pushToStack,
  queueTriggers,
  resolveTop,
  stackPendingTriggers,
  topOfStack,
  triggerOrderNeeded,
  whoActs,
} from "./priority.ts";
export type { CreateTurnStateOptions, StepInfo } from "./steps.ts";
export {
  addExtraPhases,
  addExtraTurn,
  addSkip,
  advanceStep,
  createTurnState,
  currentPhase,
  currentStep,
  grantExtraLandDrop,
  isMainPhase,
  isPrecombatMain,
  markAttacking,
  NORMAL_PHASES,
  PHASE_STEPS,
  removeSkip,
  setCombatFirstStrike,
  setMaxHandSize,
  startGame,
} from "./steps.ts";
export type { AbilityTiming, LandOptions, SpellTiming } from "./timing.ts";
export { canActivate, canCastNow, canPlayLand } from "./timing.ts";
export type * from "./types.ts";
