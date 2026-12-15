/**
 * The T-141 table (`@edh-lab/core` table: manual play, no rules engine) as a `GameKind` for the session.
 * The rules engine will get its own adapter; the session code stays the same.
 */
import {
  apply,
  createTable,
  hasLost,
  type TableAction,
  type TableError,
  type TableFace,
  type TableState,
  viewFor,
} from "@edh-lab/core";
import type { GameHost, GameKind, GameResult } from "./game";
import { isRecord, type JsonValue } from "./wire";

/** A deck as the table takes it: commanders apart from the rest. */
export interface TableDeck {
  commanders: TableFace[];
  deck: TableFace[];
}

export const TABLE_KIND = "table/1";

/** Refusals the same intent would pass with `allowed`: the player can ask the table for consent. */
const CONSENT: readonly TableError[] = ["not-yours", "not-your-undo", "undo-reveals", "not-your-turn"];

const ZONE_WORDS: Record<string, string> = {
  library: "a library",
  hand: "a hand",
  battlefield: "the battlefield",
  graveyard: "a graveyard",
  exile: "exile",
  command: "the command zone",
  stack: "the stack",
};

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const count = (raw: unknown, fallback = 1): number =>
  typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : fallback;
const ids = (raw: unknown): number => (Array.isArray(raw) ? raw.length : 1);

/**
 * Plain words for the log. Only what everyone at a real table would see: how many cards and where to,
 * never a card id or a name from a hidden zone.
 */
export function describeTableAction(state: TableState, intent: unknown): string {
  if (!isRecord(intent)) return "did something";
  const who = (raw: unknown): string =>
    typeof raw === "number" && state.players[raw] ? state.players[raw].name : "their";
  const whose = (raw: unknown): string => (raw === undefined ? "their" : `${who(raw)}'s`);
  switch (intent.type) {
    case "draw":
      return `drew ${plural(count(intent.count), "card")}`;
    case "mulligan":
      return "took a mulligan";
    case "shuffle":
      return `shuffled ${whose(intent.player)} library`;
    case "look":
      return intent.count === 0
        ? "stopped looking at a library"
        : intent.count === "all"
          ? `searched ${whose(intent.player)} library`
          : `looked at the top ${plural(count(intent.count), "card")} of ${whose(intent.player)} library`;
    case "move": {
      const to = isRecord(intent.to) && typeof intent.to.zone === "string" ? intent.to.zone : "";
      const n = isRecord(intent.cards) ? count(intent.cards.count) : ids(intent.cards);
      return `moved ${plural(n, "card")} to ${ZONE_WORDS[to] ?? "another zone"}${intent.faceDown ? " face down" : ""}`;
    }
    case "tap":
      return `${intent.tapped ? "tapped" : "untapped"} ${plural(ids(intent.cards), "permanent")}`;
    case "face":
      return `turned ${plural(ids(intent.cards), "card")} face ${intent.faceDown ? "down" : "up"}`;
    case "attach":
      return intent.to === null ? "unattached a card" : "attached a card";
    case "counter": {
      const delta = typeof intent.delta === "number" ? intent.delta : 0;
      const kind = typeof intent.kind === "string" ? intent.kind.slice(0, 30) : "";
      return `${delta >= 0 ? "added" : "removed"} ${plural(Math.abs(delta), `${kind} counter`)}`;
    }
    case "token":
      return `created ${plural(count(intent.count), "token")}`;
    case "life": {
      const delta = typeof intent.delta === "number" ? intent.delta : 0;
      return `changed ${whose(intent.player)} life by ${delta > 0 ? "+" : ""}${delta}`;
    }
    case "commanderDamage":
      return `changed commander damage on ${who(intent.player)}`;
    case "tax":
      return "corrected commander tax";
    case "passTurn":
      return "passed the turn";
    case "undo":
      return "undid the last action";
    default:
      return "did something";
  }
}

function tableHost(initial: TableState): GameHost & { readonly state: TableState } {
  let state = initial;
  return {
    kind: TABLE_KIND,
    seats: initial.players.length,
    get state() {
      return state;
    },
    apply(intent, actor, { allowed }): GameResult {
      if (!isRecord(intent)) return { ok: false, error: "bad-action", consent: false };
      // `apply` checks every field and never reads `allowed` from the action itself.
      const r = apply(state, intent as unknown as TableAction, actor, { allowed: allowed === true });
      if (!r.ok) return { ok: false, error: r.error, consent: !allowed && CONSENT.includes(r.error) };
      state = r.state;
      return { ok: true };
    },
    viewFor: (seat) => viewFor(state, seat) as unknown as JsonValue,
    // Manual play asks nobody anything: players do it by hand.
    prompt: () => null,
    answer: () => ({ ok: false, error: "no-prompt", consent: false }),
    outcome() {
      // CR 104.3, 903.10a: derived (`hasLost`), so a corrected life total brings a player back.
      const eliminated = state.players.filter(hasLost).map((p) => p.seat);
      const alive = state.players.filter((p) => !hasLost(p)).map((p) => p.seat);
      const over = state.players.length > 1 && alive.length <= 1;
      return { eliminated, over, winners: over ? alive : [] };
    },
    checkpoint: () => state,
    rollback(checkpoint) {
      state = checkpoint as TableState;
    },
    serialise: () => state as unknown as JsonValue,
    undoIntent: () => (state.undo.length > 0 ? { type: "undo" } : null),
    isUndo: (intent) => isRecord(intent) && intent.type === "undo",
    describe: (intent) => describeTableAction(state, intent),
  };
}

/** A save that has the shape of a table state (it is the host's own; this catches a damaged record). */
function isTableState(raw: JsonValue): boolean {
  if (!isRecord(raw)) return false;
  const { v, seed, players, stack, undo, looks, revealed } = raw as Record<string, unknown>;
  return (
    v === 1 &&
    typeof seed === "number" &&
    Array.isArray(players) &&
    players.length > 0 &&
    players.every((p) => isRecord(p) && isRecord(p.zones)) &&
    [stack, undo, looks, revealed].every(Array.isArray)
  );
}

export const tableGame: GameKind<TableDeck> = {
  kind: TABLE_KIND,
  version: 1,
  create(players, seed) {
    return tableHost(
      createTable({
        seed,
        players: players.map((p) => ({ name: p.name, deck: p.deck.deck, commanders: p.deck.commanders })),
      }),
    );
  },
  restore(saved) {
    return isTableState(saved) ? tableHost(saved as unknown as TableState) : null;
  },
};
