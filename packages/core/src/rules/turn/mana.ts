/**
 * Mana pools, only as far as turn structure needs them: adding, spending, and emptying as each step and phase
 * ends (CR 500.5), with retention effects (Upwelling, Omnath, Kruphix) as data.
 */
import { TurnRuleError } from "./errors.ts";
import type { ManaAmounts, ManaSymbol, PlayerId, TurnEvent, TurnState } from "./types.ts";

type MutableMana = { -readonly [K in ManaSymbol]: number };

export const MANA_SYMBOLS: readonly ManaSymbol[] = ["W", "U", "B", "R", "G", "C"];
export const EMPTY_MANA: ManaAmounts = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };

export function manaPool(state: TurnState, player: PlayerId): ManaAmounts {
  return state.manaPools[player] ?? EMPTY_MANA;
}

export function manaTotal(m: ManaAmounts): number {
  return MANA_SYMBOLS.reduce((n, k) => n + m[k], 0);
}

function combine(a: ManaAmounts, b: Partial<ManaAmounts>, sign: 1 | -1): ManaAmounts {
  const out: MutableMana = { ...a };
  for (const k of MANA_SYMBOLS) out[k] = a[k] + sign * (b[k] ?? 0);
  return out;
}

/** CR 106.4: an effect adds mana to a player's pool. */
export function addMana(state: TurnState, player: PlayerId, mana: Partial<ManaAmounts>): TurnState {
  for (const k of MANA_SYMBOLS) {
    const v = mana[k] ?? 0;
    if (!Number.isInteger(v) || v < 0)
      throw new TurnRuleError(`Mana amounts must be whole and not negative`, "106.4");
  }
  return { ...state, manaPools: { ...state.manaPools, [player]: combine(manaPool(state, player), mana, 1) } };
}

/** Spends exact mana from a pool; throws when the pool doesn't hold it. Cost choice is the mana module's job. */
export function spendMana(state: TurnState, player: PlayerId, mana: Partial<ManaAmounts>): TurnState {
  const after = combine(manaPool(state, player), mana, -1);
  if (MANA_SYMBOLS.some((k) => after[k] < 0))
    throw new TurnRuleError(`${player}'s mana pool doesn't hold that mana`, "106.4");
  return { ...state, manaPools: { ...state.manaPools, [player]: after } };
}

/** Sets which symbols a player's pool keeps as steps end ("" to clear, "WUBRGC" for Upwelling). */
export function setManaRetention(state: TurnState, player: PlayerId, symbols: string): TurnState {
  const kept = MANA_SYMBOLS.filter((k) => symbols.includes(k)).join("");
  const manaRetention = { ...state.manaRetention };
  if (kept === "") delete manaRetention[player];
  else manaRetention[player] = kept;
  return { ...state, manaRetention };
}

/** CR 500.5: as a step or phase ends, unspent mana empties (except what a retention effect keeps). */
export function emptyManaPools(state: TurnState, events: TurnEvent[]): TurnState {
  let pools = state.manaPools;
  for (const player of Object.keys(state.manaPools)) {
    const pool = manaPool(state, player);
    const keep = state.manaRetention[player] ?? "";
    const lost: MutableMana = { ...EMPTY_MANA };
    const left: MutableMana = { ...EMPTY_MANA };
    for (const k of MANA_SYMBOLS) {
      if (keep.includes(k)) left[k] = pool[k];
      else lost[k] = pool[k];
    }
    if (manaTotal(lost) === 0) continue;
    events.push({ type: "manaEmptied", player, lost });
    pools = { ...pools, [player]: left };
  }
  return pools === state.manaPools ? state : { ...state, manaPools: pools };
}
