import { hasLost } from "./state.ts";
import type {
  CardView,
  PlayerView,
  TableCard,
  TablePlayer,
  TableState,
  TableView,
  TableZone,
} from "./types.ts";

/**
 * What `viewer` may see (CR 400.2): no library order, no other player's hand, no face of a face-down card the
 * viewer does not control (CR 708.6; face-down exile shows to its owner), no seed and no undo history. A
 * library shows its size, plus the cards the viewer is looking at, sorted by name. Any number that is not a
 * seat views as a spectator. The result shares nothing mutable with `state`.
 */
export function viewFor(state: TableState, viewer: number): TableView {
  const card = (c: TableCard, zone: TableZone): CardView => {
    const side = zone === "battlefield" || zone === "stack" ? c.controller : c.owner;
    const shown = !c.faceDown || side === viewer;
    return {
      id: c.id,
      owner: c.owner,
      controller: c.controller,
      face: shown ? { ...c.face } : null,
      token: c.token,
      commander: shown ? c.commander : null,
      tapped: c.tapped,
      faceDown: c.faceDown,
      counters: { ...c.counters },
      attachedTo: c.attachedTo,
    };
  };
  const pile = (cards: readonly TableCard[], zone: TableZone): CardView[] => cards.map((c) => card(c, zone));
  const seen = (p: TablePlayer): CardView[] => {
    const ids = new Set(
      state.looks.filter((l) => l.viewer === viewer && l.library === p.seat).flatMap((l) => l.ids),
    );
    return p.zones.library
      .filter((c) => ids.has(c.id))
      .map((c) => card(c, "library"))
      .sort((a, b) => byName(a, b) || a.id - b.id);
  };
  const player = (p: TablePlayer): PlayerView => ({
    seat: p.seat,
    name: p.name,
    life: p.life,
    commanders: p.commanders.map((f) => ({ ...f })),
    commanderCasts: p.commanderCasts.slice(),
    commanderDamage: p.commanderDamage.map((row) => row.slice()),
    counters: { ...p.counters },
    mulligans: p.mulligans,
    lost: hasLost(p),
    library: { count: p.zones.library.length, seen: seen(p) },
    hand: { count: p.zones.hand.length, cards: p.seat === viewer ? pile(p.zones.hand, "hand") : null },
    battlefield: pile(p.zones.battlefield, "battlefield"),
    graveyard: pile(p.zones.graveyard, "graveyard"),
    exile: pile(p.zones.exile, "exile"),
    command: pile(p.zones.command, "command"),
  });
  const last = state.undo[state.undo.length - 1];
  return {
    you: viewer,
    turn: state.turn,
    active: state.active,
    firstPlayer: state.firstPlayer,
    players: state.players.map(player),
    stack: pile(state.stack, "stack"),
    undo: last ? { actor: last.actor, type: last.type } : null,
  };
}

const byName = (a: CardView, b: CardView): number => {
  const x = a.face?.name ?? "";
  const y = b.face?.name ?? "";
  return x < y ? -1 : x > y ? 1 : 0;
};
