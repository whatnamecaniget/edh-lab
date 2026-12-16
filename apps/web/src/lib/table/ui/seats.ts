/**
 * Seat identity for the four-player table (T-190): which colour a seat has, how a person is told from a bot,
 * the portrait on its medallion, and who the game is waiting on. Pure: no DOM, no network.
 */
import type { SeatInfo } from "../session/protocol";
import type { GameView } from "./model";

/** One of four seat colours (`--seat-0` to `--seat-3`), by seat number: the same for every viewer. */
export const seatTone = (seat: number): number => (seat >= 0 ? seat % 4 : 0);

export type SeatKind = "human" | "bot";

export const seatKind = (info: SeatInfo | undefined): SeatKind => (info?.bot ? "bot" : "human");

const BOT_LEVEL: Record<string, string> = { random: "easy", basic: "medium", "threat-aware": "hard" };
const PRESENCE: Record<string, string> = {
  connected: "Connected",
  away: "Away",
  disconnected: "Reconnecting",
};

/** The words under a seat's name: "Bot, hard" or how a person is connected, then what the seat is doing. */
export function seatTag(
  info: SeatInfo | undefined,
  doing: { priority?: boolean; deciding?: boolean } = {},
): string {
  const level = info?.bot ? BOT_LEVEL[info.bot] : undefined;
  const who = info?.bot
    ? level
      ? `Bot, ${level}`
      : "Bot"
    : (PRESENCE[info?.presence ?? "connected"] ?? "Connected");
  return [who, doing.priority ? "has priority" : "", doing.deciding ? "deciding" : ""]
    .filter(Boolean)
    .join(", ");
}

/**
 * Scryfall's own art crop of a card (the CDN serves every version of an image under the same path): from the
 * printing when the deck named one, otherwise from the card data's image. Empty when there is no picture.
 */
export function portraitSrc(
  face: { printingId?: string | undefined } | undefined,
  img: string | undefined,
): string {
  const p = face?.printingId;
  if (p && /^[0-9a-f-]{36}$/.test(p))
    return `https://cards.scryfall.io/art_crop/front/${p[0]}/${p[1]}/${p}.jpg`;
  return img?.includes("/normal/") ? img.replace("/normal/", "/art_crop/") : "";
}

/** The letter a medallion shows without a picture. */
export const initial = (name: string): string => name.trim().slice(0, 1).toUpperCase() || "?";

/**
 * The seats the game cannot go on without: whoever has an open decision (CR 608.2); otherwise the player with
 * priority (CR 117.3); during opening hands the player who must keep or mulligan (CR 103.5).
 */
export function waitingSeats(view: GameView | null): Set<number> {
  const out = new Set<number>();
  if (!view || view.phase === "ended") return out;
  for (const d of view.decisions) out.add(d.seat);
  if (out.size === 0 && view.turn?.priority !== null && view.turn?.priority !== undefined)
    out.add(view.turn.priority);
  if (out.size === 0 && view.setup?.waitingOn != null) out.add(view.setup.waitingOn);
  return out;
}
