import type {
  NewStackObject,
  PlayerId,
  Speed,
  TurnContext,
  TurnEvent,
  TurnResult,
  TurnState,
} from "../../../src/rules/turn/index.ts";
import {
  castSpell,
  createTurnState,
  declareAttackers,
  finishCleanup,
  finishResolution,
  passPriority,
  startGame,
} from "../../../src/rules/turn/index.ts";

export const FOUR = ["A", "B", "C", "D"] as const;

/** A started game; the starting player is the first seat unless given. */
export function game(seats: readonly PlayerId[] = FOUR, startingPlayer?: PlayerId): TurnResult {
  return startGame(createTurnState({ seats, startingPlayer: startingPlayer ?? (seats[0] as PlayerId) }));
}

/** Everyone passes, in order, until something other than a plain pass happens (a step change or a resolution). */
export function passRound(state: TurnState, ctx?: TurnContext): TurnResult {
  let s = state;
  const events: TurnEvent[] = [];
  for (let i = 0; i < 16; i++) {
    const p = s.priority;
    if (p === null) break;
    const r = passPriority(s, p, ctx);
    s = r.state;
    events.push(...r.events);
    if (r.events.some((e) => e.type !== "priority")) {
      // The engine applies the resolving object here, then hands priority back (CR 117.3b).
      if (s.awaiting?.kind === "resolving") {
        const f = finishResolution(s);
        s = f.state;
        events.push(...f.events);
      }
      break;
    }
  }
  return { state: s, events };
}

/** Resolves a gate the dumb way: no attackers, nothing in cleanup. */
export function autoGate(state: TurnState, ctx?: TurnContext): TurnResult | null {
  const a = state.awaiting;
  if (a?.kind === "declareAttackers") return declareAttackers(state, a.player, { defenders: [] });
  if (a?.kind === "cleanup") return finishCleanup(state, {}, ctx);
  if (a?.kind === "resolving") return finishResolution(state);
  return null;
}

/** Passes rounds until the game reaches the given step of the given player's turn (bounded). */
export function passUntil(
  state: TurnState,
  step: TurnState["turn"]["step"],
  player?: PlayerId,
  ctx?: TurnContext,
): TurnResult {
  let s = state;
  const events: TurnEvent[] = [];
  for (let i = 0; i < 200; i++) {
    if (s.turn.step === step && (player === undefined || s.turn.active === player) && i > 0) break;
    const gate = autoGate(s, ctx);
    if (gate === null && s.priority === null) throw new Error(`stuck at ${s.turn.step}`);
    const r = gate ?? passRound(s, ctx);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

/** The given step of the given player's next turn (not later in the current one). */
export function nextTurnStep(
  state: TurnState,
  player: PlayerId,
  step: TurnState["turn"]["step"],
  ctx?: TurnContext,
): TurnResult {
  const a = passUntil(state, "upkeep", player, ctx);
  if (step === "upkeep") return a;
  const b = passUntil(a.state, step, player, ctx);
  return { state: b.state, events: [...a.events, ...b.events] };
}

export const steps = (events: readonly TurnEvent[]): string[] =>
  events.flatMap((e) => (e.type === "stepStart" ? [e.step] : []));

/** Test shorthand: cast an old-style stack input, splitting it into the player action and the engine facts. */
export function castAs(
  state: TurnState,
  player: PlayerId,
  timing: { readonly speed: Speed },
  input: NewStackObject,
  opts: { readonly owner?: PlayerId } = {},
): TurnResult {
  return castSpell(
    state,
    player,
    { source: input.source, targets: input.targets, ...(input.payload ? { payload: input.payload } : {}) },
    {
      speed: timing.speed,
      name: input.name,
      ...(input.splitSecond ? { splitSecond: true } : {}),
      ...(opts.owner ? { owner: opts.owner } : {}),
    },
  );
}
