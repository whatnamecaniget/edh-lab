/**
 * Opening-hand abilities as data (CR 103.6): cards that let a player act before the game starts.
 * Detection reads oracle text; the engine decides what to do with each kind.
 */
import type { CompactCard } from "../../card.ts";
import { cardRulesLines } from "../../card-helpers.ts";
import type { GameSetup, PregameHook, PregameOption, SetupPlayer } from "./types.ts";

/** The pregame hook of a card, or null when it has no opening-hand text. */
export function detectPregameHook(card: CompactCard): PregameHook | null {
  const lines = cardRulesLines(card);
  const base = { oid: card.oid, name: card.name };
  for (const text of lines) {
    if (/\bAny time you could mulligan\b/i.test(text)) {
      return { ...base, kind: "mulligan_alternative", text };
    }
    if (!/\bopening hand\b/i.test(text)) continue;
    if (/\bbegin the game with [^.]{1,60}? on the battlefield\b/i.test(text)) {
      const hook: PregameHook = { ...base, kind: "begin_on_battlefield", text };
      if (/\bnot the starting player\b/i.test(text)) hook.notStartingPlayer = true;
      if (/\bexile a card from your hand\b/i.test(text)) hook.exileFromHand = 1;
      const counter = /with an? (\w+) counter on it/i.exec(text);
      if (counter?.[1]) hook.counters = { [counter[1].toLowerCase()]: 1 };
      return hook;
    }
    if (/\breveal [^.]{1,60}? from your opening hand\b/i.test(text)) {
      return { ...base, kind: "reveal_opening_hand", text };
    }
    return { ...base, kind: "manual", text };
  }
  return null;
}

/** Pregame options the player holds right now (CR 103.6): one per hand card with a usable hook. */
export function pregameOptions(state: GameSetup, seat: number): PregameOption[] {
  const player = state.players[seat];
  if (!player) return [];
  return optionsFor(state, player);
}

export function optionsFor(state: GameSetup, player: SetupPlayer): PregameOption[] {
  const out: PregameOption[] = [];
  for (const c of player.hand) {
    const hook = state.hooks[c.oid];
    if (!hook || hook.kind === "mulligan_alternative") continue;
    if (hook.notStartingPlayer && player.seat === state.startingSeat) continue;
    out.push({ ...hook, cardId: c.id });
  }
  return out;
}

/** Hand cards that offer an alternative to the mulligan (Serum Powder). The table resolves them by hand. */
export function mulliganAlternatives(state: GameSetup, seat: number): PregameOption[] {
  const player = state.players[seat];
  if (!player) return [];
  return player.hand.flatMap((c) => {
    const hook = state.hooks[c.oid];
    return hook?.kind === "mulligan_alternative" ? [{ ...hook, cardId: c.id }] : [];
  });
}
