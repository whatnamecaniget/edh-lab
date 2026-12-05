/**
 * The lightweight board a replay reconstructs: permanents per seat (name and, once seen, Forge's object id) plus
 * graveyard / exile / commander-cast counters. Mutable; `snapshot` copies it into a frame.
 */

export interface Permanent {
  name: string;
  /** Forge object id, once a log line printed it (casts print none, so resolved spells start without one). */
  id?: number;
}

export interface Board {
  life: number[];
  battlefield: Permanent[][];
  graveyard: number[];
  exile: number[];
  commanderCasts: number[];
}

export function emptyBoard(seats: number, life: number): Board {
  const zeros = (): number[] => Array.from({ length: seats }, () => 0);
  return {
    life: Array.from({ length: seats }, () => life),
    battlefield: Array.from({ length: seats }, () => []),
    graveyard: zeros(),
    exile: zeros(),
    commanderCasts: zeros(),
  };
}

export interface Found {
  seat: number;
  index: number;
}

/** Where the permanent with this object id is, if known. */
export function findId(board: Board, id: number): Found | null {
  for (const [seat, perms] of board.battlefield.entries()) {
    const index = perms.findIndex((p) => p.id === id);
    if (index >= 0) return { seat, index };
  }
  return null;
}

/** An id-less permanent with this name, looking at `prefer` first, then the other seats in order. */
export function findUnbound(board: Board, name: string, prefer: number | null): Found | null {
  const seats = board.battlefield.map((_, s) => s);
  const order =
    prefer !== null && board.battlefield[prefer] ? [prefer, ...seats.filter((s) => s !== prefer)] : seats;
  for (const seat of order) {
    const index = board.battlefield[seat]?.findIndex((p) => p.id === undefined && p.name === name) ?? -1;
    if (index >= 0) return { seat, index };
  }
  return null;
}

export function place(board: Board, seat: number, name: string, id?: number): void {
  board.battlefield[seat]?.push(id === undefined ? { name } : { name, id });
}

/**
 * Makes sure the permanent `name (id)` is on `seat`'s battlefield: nothing to do when the id is already known
 * anywhere, else it gives the id to an id-less permanent of that name on that seat, else it adds the permanent.
 * Returns true when the board changed.
 */
export function see(board: Board, seat: number, name: string, id: number): boolean {
  if (findId(board, id)) return false;
  const perms = board.battlefield[seat];
  if (!perms) return false;
  const unbound = perms.find((p) => p.id === undefined && p.name === name);
  if (unbound) unbound.id = id;
  else perms.push({ name, id });
  return true;
}

/**
 * Records that `name (id)` is a permanent when exactly one id-less permanent of that name is on the battlefield
 * (a damage source or an ability's card, whose controller the log does not print). The names do not change.
 */
export function bindUnique(board: Board, name: string, id: number): void {
  if (findId(board, id)) return;
  const matches = board.battlefield.flatMap((perms) =>
    perms.filter((p) => p.id === undefined && p.name === name),
  );
  const [only] = matches;
  if (only && matches.length === 1) only.id = id;
}

/** Removes a permanent (by id, else an id-less one by name); returns its seat and whether the id matched. */
export function take(
  board: Board,
  name: string,
  id: number | undefined,
  prefer: number | null,
): { seat: number; exact: boolean } | null {
  const byId = id === undefined ? null : findId(board, id);
  const found = byId ?? findUnbound(board, name, prefer);
  if (!found) return null;
  board.battlefield[found.seat]?.splice(found.index, 1);
  return { seat: found.seat, exact: byId !== null };
}

export interface BoardSnapshot {
  life: number[];
  battlefield: string[][];
  graveyard: number[];
  exile: number[];
  commanderCasts: number[];
}

/** A deep copy of the board in frame shape (names only). */
export function snapshot(board: Board): BoardSnapshot {
  return {
    life: [...board.life],
    battlefield: board.battlefield.map((perms) => perms.map((p) => p.name)),
    graveyard: [...board.graveyard],
    exile: [...board.exile],
    commanderCasts: [...board.commanderCasts],
  };
}
