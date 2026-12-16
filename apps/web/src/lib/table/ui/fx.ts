/**
 * What changed between two views of the game, as the board's motion needs it (T-190): life totals, the turn,
 * cards that entered or left, damage, attackers, a player who is out, the end. Pure: the components decide how
 * (and whether) each change moves.
 */
import { cardsById, type GameView, type Located } from "./model";

export type FxEvent =
  | { kind: "life"; seat: number; delta: number }
  | { kind: "turn"; seat: number }
  | {
      kind: "enter";
      card: number;
      seat: number;
      zone: "battlefield" | "stack";
      /** The object it was a moment ago, when the viewer could see it (CR 400.7: a new zone, a new object). */
      from: { card: number; zone: Located["zone"] } | null;
    }
  | {
      kind: "leave";
      card: number;
      /** Whose battlefield it left, and whose card it is: it goes to its owner's zones (CR 400.3). */
      seat: number;
      owner: number;
      to: Located["zone"] | null;
    }
  | { kind: "damage"; card: number; amount: number }
  | { kind: "attack"; card: number }
  | { kind: "out"; seat: number }
  | { kind: "over"; winner: number | null };

/** The same card before and after a zone change: same owner, same oracle id, token or not. */
const sameCard = (l: Located): string | null =>
  l.card.face ? `${l.card.owner}:${l.card.token ? "t" : "c"}:${l.card.face.oracleId}` : null;

export function diffViews(prev: GameView | null, next: GameView): FxEvent[] {
  if (!prev) return [];
  const out: FxEvent[] = [];

  for (const p of next.table.players) {
    const before = prev.table.players[p.seat];
    if (before && before.life !== p.life)
      out.push({ kind: "life", seat: p.seat, delta: p.life - before.life });
  }

  if (next.turn && (prev.turn?.number !== next.turn.number || prev.turn.active !== next.turn.active))
    out.push({ kind: "turn", seat: next.turn.active });

  const was = cardsById(prev);
  const now = cardsById(next);
  /** Objects that are gone, by what card they were: each can be where one new object came from. */
  const gone = new Map<string, Located[]>();
  for (const [id, l] of was) {
    const key = sameCard(l);
    if (key !== null && !now.has(id)) gone.set(key, [...(gone.get(key) ?? []), l]);
  }
  /** Old object id → the zone its card is in now. */
  const went = new Map<number, Located["zone"]>();
  for (const [id, l] of now) {
    if (was.has(id)) continue;
    const key = sameCard(l);
    const source = key === null ? undefined : gone.get(key)?.shift();
    if (source) went.set(source.card.id, l.zone);
    if (l.zone === "battlefield" || l.zone === "stack")
      out.push({
        kind: "enter",
        card: id,
        seat: l.seat,
        zone: l.zone,
        from: source ? { card: source.card.id, zone: source.zone } : null,
      });
  }
  for (const [id, l] of was) {
    if (l.zone !== "battlefield" || now.has(id)) continue;
    // A token that left the battlefield goes to the graveyard and then ceases to exist (CR 111.8).
    out.push({
      kind: "leave",
      card: id,
      seat: l.seat,
      owner: l.card.owner,
      to: went.get(id) ?? (l.card.token ? "graveyard" : null),
    });
  }

  for (const [id, l] of now) {
    if (l.zone !== "battlefield") continue;
    const more = (l.card.counters.damage ?? 0) - (was.get(id)?.card.counters.damage ?? 0);
    if (was.has(id) && more > 0) out.push({ kind: "damage", card: id, amount: more });
  }

  const attacking = new Set(prev.combat?.attacks.map((a) => a.card) ?? []);
  for (const a of next.combat?.attacks ?? [])
    if (!attacking.has(a.card)) out.push({ kind: "attack", card: a.card });

  next.left.forEach((l, seat) => {
    if (l && !prev.left[seat]) out.push({ kind: "out", seat });
  });

  if (next.phase === "ended" && prev.phase !== "ended")
    out.push({ kind: "over", winner: next.result?.winner ?? null });
  return out;
}
