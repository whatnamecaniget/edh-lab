/** Turn-structure constants shared by the state machine and the state validator. */
import type { PhaseKind, SkipTarget, StepKind } from "./types.ts";

/** CR 500.1, 501–514: the steps of each phase, in order. */
export const PHASE_STEPS: Readonly<Record<PhaseKind, readonly StepKind[]>> = {
  beginning: ["untap", "upkeep", "draw"],
  main: ["main"],
  combat: [
    "beginCombat",
    "declareAttackers",
    "declareBlockers",
    "firstStrikeDamage",
    "combatDamage",
    "endCombat",
  ],
  ending: ["end", "cleanup"],
};

/** CR 500.1: the normal phases of a turn. */
export const NORMAL_PHASES: readonly PhaseKind[] = ["beginning", "main", "combat", "main", "ending"];

export const PHASES: readonly PhaseKind[] = ["beginning", "main", "combat", "ending"];
export const STEPS: readonly StepKind[] = Object.values(PHASE_STEPS).flat();
export const SKIP_TARGETS: readonly SkipTarget[] = [...PHASES, ...STEPS, "turn"];
