export {
  applySetupAction,
  replaySetup,
  setupActiveSeats,
  setupActor,
  setupBottomCount,
  setupMaxMulligans,
} from "./actions.ts";
export type {
  SetupCreateOptions,
  SetupCreateResult,
  SetupRestartOptions,
  SetupRestartResult,
  SetupSeatIssues,
} from "./create.ts";
export {
  createSetup,
  restartSetup,
  SETUP_HAND_SIZE,
  SETUP_MAX_PLAYERS,
  SETUP_MIN_PLAYERS,
  SETUP_STARTING_LIFE,
  setupShuffle,
  validateSetupDeck,
} from "./create.ts";
export { detectPregameHook, mulliganAlternatives, pregameOptions } from "./pregame.ts";
export type * from "./types.ts";
