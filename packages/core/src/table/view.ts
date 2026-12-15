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
 * viewer does not control (CR 708.5; face-down exile shows to the player who exiled it), no seed and no undo history. A
 * library shows its size, plus the cards the viewer is looking at: after a look at the top N in library order
 * (the viewer saw it), after a search sorted by name. Any number that is not a seat views as a spectator. The
 * result shares nothing mutable with `state`.
 *
 * This is the only thing the host sends a guest: each seat's own view, or a `viewDiff` between two of them.
 * Never raw state or another player's actions.
 */
export function viewFor(state: TableState, viewer: number): TableView {
  const card = (c: TableCard, zone: TableZone): CardView => {
    // CR 708.5: a face-down card shows to its controller; in exile, to the player who exiled it.
    const side =
      zone === "battlefield" || zone === "stack"
        ? c.controller
        : zone === "exile"
          ? (c.exiledBy ?? c.owner)
          : c.owner;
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
  const library = (p: TablePlayer): PlayerView["library"] => {
    const looks = state.looks.filter((l) => l.viewer === viewer && l.library === p.seat);
    const ids = new Set(looks.flatMap((l) => l.ids));
    const inOrder = looks.length > 0 && looks.every((l) => l.inOrder);
    const seen = p.zones.library.filter((c) => ids.has(c.id)).map((c) => card(c, "library"));
    if (!inOrder) seen.sort((a, b) => byName(a, b) || a.id - b.id);
    return { count: p.zones.library.length, seen, inOrder };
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
    library: library(p),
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
    revealed: state.revealed.map((r) => ({ owner: r.owner, face: { ...r.face } })),
    undo: last ? { actor: last.actor, type: last.type } : null,
  };
}

const byName = (a: CardView, b: CardView): number => {
  const x = a.face?.name ?? "";
  const y = b.face?.name ?? "";
  return x < y ? -1 : x > y ? 1 : 0;
};
