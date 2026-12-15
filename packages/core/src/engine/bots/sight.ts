/**
 * What a bot may know: the seat's own view (`viewForSeat`, hidden-information safe) plus public card data by
 * oracle id for cards that view shows. A bot never reads the game state itself, so it can't cheat.
 */
import type { CompactCard } from "../../card.ts";
import type { CardView, PlayerView } from "../../table/types.ts";
import type { AbilityRuntime } from "../runtime.ts";
import { defaultRuntime } from "../runtime.ts";
import type { GameState, GameView, LegalIntents } from "../types.ts";
import { viewForSeat } from "../view.ts";
import { type Body, bodyOf, type CardLookup, type CardRead, readCard } from "./knowledge.ts";

export interface BotSight {
  readonly seat: number;
  readonly view: GameView;
  readonly legal: LegalIntents;
  /** Public oracle data for a card the view shows (null for tokens and unknown ids). */
  readonly card: CardLookup;
}

const NO_LEGAL = (seat: number): LegalIntents => ({
  seat,
  mustAct: false,
  setup: null,
  pass: false,
  lands: [],
  casts: [],
  abilities: [],
  attack: null,
  block: null,
  decisions: [],
  manual: false,
  requestManual: false,
  concede: false,
  undo: { request: false, answer: false },
});

export function sightFor(state: GameState, seat: number, runtime: AbilityRuntime = defaultRuntime): BotSight {
  const view = viewForSeat(state, seat, runtime);
  const cards = state.cards;
  return {
    seat,
    view,
    legal: view.legal ?? NO_LEGAL(seat),
    card: (oid: string): CompactCard | null =>
      Object.hasOwn(cards, oid) ? (cards[oid] as CompactCard) : null,
  };
}

export function player(s: BotSight, seat: number): PlayerView | undefined {
  return s.view.table.players[seat];
}

export function living(s: BotSight, seat: number): boolean {
  return s.view.left[seat] === null && !(player(s, seat)?.lost ?? true);
}

export function opponents(s: BotSight): number[] {
  return s.view.names.map((_, i) => i).filter((i) => i !== s.seat && living(s, i));
}

/** Every permanent on the table (each player's battlefield pile). */
export function permanents(s: BotSight): CardView[] {
  return s.view.table.players.flatMap((p) => p.battlefield);
}

export function bodies(s: BotSight, controller?: number): Body[] {
  return permanents(s)
    .filter((c) => controller === undefined || c.controller === controller)
    .map((c) => bodyOf(c, s.card));
}

/** A card the seat can see, wherever it is. */
export function findCard(s: BotSight, id: number): CardView | undefined {
  for (const p of s.view.table.players) {
    for (const pile of [p.battlefield, p.hand.cards ?? [], p.graveyard, p.exile, p.command, p.library.seen])
      for (const c of pile) if (c.id === id) return c;
  }
  return s.view.table.stack.find((c) => c.id === id);
}

export function readOf(s: BotSight, cv: CardView | undefined): CardRead | null {
  if (!cv?.face) return null;
  const data = s.card(cv.face.oracleId);
  return data ? readCard(data) : null;
}

export function hand(s: BotSight): CardView[] {
  return player(s, s.seat)?.hand.cards ?? [];
}
