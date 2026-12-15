/**
 * The effect runtime's own plain-JSON state (T-172), kept in `GameState.runtimeData`: continuations of effects
 * waiting for a decision (per stack object), durations the table can't hold (pumps, combat restrictions,
 * goad, regeneration shields) per table id, the monarch, and "only once each turn" triggers.
 */
import type * as fx from "../../rules/effects/index.ts";
import type { GameState } from "../types.ts";

/** A pump with the turn it was made in ("until end of turn" ends with that turn, CR 514.2). */
export interface TimedPump extends fx.WPump {
  readonly turn: number;
}

export interface ObjectState {
  readonly pumps?: readonly TimedPump[];
  readonly restrictions?: readonly {
    readonly restriction: "CantBeBlocked" | "CantBlock";
    readonly duration: fx.Duration;
    readonly turn: number;
  }[];
  readonly goadedBy?: readonly string[];
  readonly regenerationShields?: number;
  readonly shieldTurn?: number;
  /** Control gained "until end of turn" (Act of Treason): the seat it goes back to in cleanup (CR 514.2). */
  readonly controlRevertsTo?: number;
  /** A Class's level once it gained one (CR 717.2a, 717.2b; T-182a); 1 when absent (CR 717.2d). */
  readonly classLevel?: number;
}

/** What prompts need to know about the whole ability: "put one of them" (exact picks), a public reveal. */
export interface Flags {
  readonly exactDig: boolean;
  /** A search for any card, with no stated quality ("a card"): CR 701.23d makes the searcher find that many. */
  readonly anyCardSearch?: boolean;
  readonly reveal: boolean;
}

/** An effect that stopped at a decision; resumed with the answer (resolveDecision). */
export interface PendingEffect {
  readonly pending: fx.Pending;
  readonly ctx: fx.EffectContext;
  /** The ability or spell text, shown with the prompt. */
  readonly text: string;
  readonly name: string;
  readonly flags?: Flags;
  /** Libraries opened for the deciding seat to look at (closed after the answer). */
  readonly looks: readonly { readonly viewer: number; readonly library: number }[];
  /** The decision was a Manual clause: a manual window is open for it. */
  readonly manual?: boolean;
  /** The open manual window is for engine actions (copy, extra turn …); `pending` is asked after it. */
  readonly present?: boolean;
}

export interface RuntimeData {
  readonly pending: Readonly<Record<string, PendingEffect>>;
  readonly objects: Readonly<Record<string, ObjectState>>;
  readonly monarch?: string;
  /** The turn a "prevent all combat damage that would be dealt this turn" resolved in (Fog, CR 615.1; T-180). */
  readonly combatPrevented?: number;
  /** "source:ability" → the turn an "only once each turn" trigger last resolved (CR 603.2h). */
  readonly once: Readonly<Record<string, number>>;
}

export const EMPTY_DATA: RuntimeData = { pending: {}, objects: {}, once: {} };

export function readData(g: GameState): RuntimeData {
  const d = g.runtimeData as Partial<RuntimeData> | undefined;
  if (!d || typeof d !== "object") return EMPTY_DATA;
  return {
    pending: d.pending ?? {},
    objects: d.objects ?? {},
    once: d.once ?? {},
    ...(d.monarch !== undefined ? { monarch: d.monarch } : {}),
    ...(d.combatPrevented !== undefined ? { combatPrevented: d.combatPrevented } : {}),
  };
}

export function writeData(g: GameState, d: RuntimeData): GameState {
  return { ...g, runtimeData: d };
}

export const turnNumber = (g: GameState): number => g.turn?.turn.number ?? 0;
