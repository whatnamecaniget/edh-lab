/**
 * Mana pools, only as far as turn structure needs them: adding, spending, and emptying as each step and phase
 * ends (CR 500.5), with retention effects (Upwelling, Omnath, Kruphix) as data. Engine-side functions.
 */
import { TurnRuleError } from "./errors.ts";
import type { ManaAmounts, ManaSymbol, PlayerId, TurnEvent, TurnState } from "./types.ts";
import { checkId, checkMana, checkPlayer, MANA_KEYS, own } from "./validate.ts";

type MutableMana = { -readonly [K in ManaSymbol]: number };

export const MANA_SYMBOLS: readonly ManaSymbol[] = MANA_KEYS;
export const EMPTY_MANA: ManaAmounts = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };

export function manaPool(state: TurnState, player: PlayerId): ManaAmounts {
  return own(state.manaPools, checkId(player, "player")) ?? EMPTY_MANA;
}

export function manaTotal(mana: ManaAmounts): number {
  const m = checkMana(mana);
  return MANA_SYMBOLS.reduce((n, k) => n + (m[k] ?? 0), 0);
}

function combine(a: ManaAmounts, b: Partial<ManaAmounts>, sign: 1 | -1): ManaAmounts {
  const out: MutableMana = { ...EMPTY_MANA };
  for (const k of MANA_SYMBOLS) out[k] = a[k] + sign * (b[k] ?? 0);
  return out;
}

/** CR 106.4 [engine]: an effect adds mana to a player's pool. Amounts are whole and not negative. */
export function addMana(state: TurnState, player: PlayerId, mana: Partial<ManaAmounts>): TurnState {
  const p = checkPlayer(state, player);
  const add = checkMana(mana);
  return { ...state, manaPools: { ...state.manaPools, [p]: combine(manaPool(state, p), add, 1) } };
}

/** [engine] Spends exact mana from a pool; throws when the pool doesn't hold it. Cost choice is the mana module's. */
export function spendMana(state: TurnState, player: PlayerId, mana: Partial<ManaAmounts>): TurnState {
  const p = checkPlayer(state, player);
  const after = combine(manaPool(state, p), checkMana(mana), -1);
  if (MANA_SYMBOLS.some((k) => after[k] < 0))
    throw new TurnRuleError(`${p}'s mana pool doesn't hold that mana`, "106.4");
  return { ...state, manaPools: { ...state.manaPools, [p]: after } };
}

/** [engine] Sets which symbols a player's pool keeps as steps end ("" to clear, "WUBRGC" for Upwelling). */
export function setManaRetention(state: TurnState, player: PlayerId, symbols: string): TurnState {
  const p = checkPlayer(state, player);
  if (typeof symbols !== "string") throw new TurnRuleError("Malformed input: symbols must be a string", "");
  const kept = MANA_SYMBOLS.filter((k) => symbols.includes(k)).join("");
  const manaRetention = { ...state.manaRetention };
  if (kept === "") delete manaRetention[p];
  else manaRetention[p] = kept;
  return { ...state, manaRetention };
}

/** CR 500.5: as a step or phase ends, unspent mana empties (except what a retention effect keeps). */
export function emptyManaPools(state: TurnState, events: TurnEvent[]): TurnState {
  let pools = state.manaPools;
  for (const player of Object.keys(state.manaPools)) {
    const pool = own(state.manaPools, player) ?? EMPTY_MANA;
    const keep = own(state.manaRetention, player) ?? "";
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
