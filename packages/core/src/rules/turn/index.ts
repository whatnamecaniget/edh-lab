/**
 * Turn structure, priority and the stack for the shared pod table (CR 500–514, 117, 405, 608, 603.3b, 101.4,
 * 800.4). Pure, deterministic, JSON-serialisable. See docs/rules/turn.md.
 *
 * Every function throws only TurnRuleError, whatever it is given (except EngineCallbackError when an engine
 * callback itself throws). Functions come in two groups:
 * - PLAYER actions act for one player and check that this player may act now. The engine calls them for a
 *   relayed message only after authenticating its sender (the `player` argument is the sender). Their
 *   arguments are split: Player…Action is what the player sent; Engine…Facts is what the engine supplies from
 *   its own card data and must never come from the message.
 * - ENGINE functions are the engine's own steps (resolving, turn-based actions, effects as data). They must
 *   never be called with values taken from a relayed message.
 */
import * as C from "./cards.ts";
import { guard, guardState } from "./guard.ts";
import * as M from "./mana.ts";
import * as O from "./order.ts";
import * as P from "./priority.ts";
import * as S from "./steps.ts";
import * as Q from "./timing.ts";

export type { FaceSpeed } from "./cards.ts";
export { EngineCallbackError, TurnRuleError } from "./errors.ts";
export { EMPTY_MANA, MANA_SYMBOLS } from "./mana.ts";
export type {
  Actor,
  CleanupReport,
  EngineCardFacts,
  EngineCombatFacts,
  PlayerAttackAction,
  PlayerCastAction,
  StackTriggersOptions,
} from "./priority.ts";
export type { CreateTurnStateOptions, StepInfo } from "./steps.ts";
export { NORMAL_PHASES, PHASE_STEPS } from "./steps.ts";
export type {
  EngineAbilityFacts,
  EngineLandFacts,
  EngineSpellFacts,
  PlayerStackAction,
  SpellTiming,
} from "./timing.ts";
export type * from "./types.ts";

// ---- PLAYER actions (actor-checked) ----------------------------------------------------------------------
export const passPriority = guardState(P.passPriority);
export const castCard = guardState(P.castCard);
/** The timing must come from the engine (castSpeedsOf + flash effects), never from the message: prefer castCard. */
export const castSpell = guardState(P.castSpell);
export const activateAbility = guardState(P.activateAbility);
export const playLand = guardState(P.playLand);
export const declareAttackers = guardState(P.declareAttackers);
export const declareBlockers = guardState(P.declareBlockers);
export const submitTriggerOrder = guardState(P.submitTriggerOrder);

// ---- ENGINE functions -------------------------------------------------------------------------------------
export const createTurnState = guard(S.createTurnState);
export const startGame = guardState(S.startGame);
export const advanceStep = guardState(S.advanceStep);
export const resolveTop = guardState(P.resolveTop);
export const finishResolution = guardState(P.finishResolution);
export const putOnStack = guardState(P.putOnStack);
/** Raw push for the priority holder with no timing checks: never a player path. */
export const pushToStack = guardState(P.pushToStack);
export const counterObject = guardState(P.counterObject);
export const queueTriggers = guardState(P.queueTriggers);
export const stackPendingTriggers = guardState(P.stackPendingTriggers);
export const finishCleanup = guardState(P.finishCleanup);
export const eliminatePlayer = guardState(P.eliminatePlayer);
export const addExtraTurn = guardState(S.addExtraTurn);
export const addExtraPhases = guardState(S.addExtraPhases);
export const addSkip = guardState(S.addSkip);
export const removeSkip = guardState(S.removeSkip);
export const grantExtraLandDrop = guardState(S.grantExtraLandDrop);
export const setMaxHandSize = guardState(S.setMaxHandSize);
export const markAttacking = guardState(S.markAttacking);
export const setCombatFirstStrike = guardState(S.setCombatFirstStrike);
export const addMana = guardState(M.addMana);
export const spendMana = guardState(M.spendMana);
export const setManaRetention = guardState(M.setManaRetention);

// ---- Queries (read-only) ----------------------------------------------------------------------------------
export const canCastNow = guardState(Q.canCastNow);
export const canPlayLand = guardState(Q.canPlayLand);
export const canActivate = guardState(Q.canActivate);
export const whoActs = guardState(P.whoActs);
export const triggerOrderNeeded = guardState(P.triggerOrderNeeded);
export const topOfStack = guardState(P.topOfStack);
export const defendingPlayers = guardState(P.defendingPlayers);
export const currentStep = guardState(S.currentStep);
export const currentPhase = guardState(S.currentPhase);
export const isMainPhase = guardState(S.isMainPhase);
export const isPrecombatMain = guardState(S.isPrecombatMain);
export const apnapOrder = guardState(O.apnapOrder);
export const livingPlayers = guardState(O.livingPlayers);
export const isInGame = guardState(O.isInGame);
export const nextPlayerAfter = guardState(O.nextPlayerAfter);
export const manaPool = guardState(M.manaPool);
export const manaTotal = guard(M.manaTotal);
export const castSpeedsOf = guard(C.castSpeedsOf);
export const faceHasFlash = guard(C.faceHasFlash);
