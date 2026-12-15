/** Small builders for SBA test views. Defaults describe a plain, healthy 4-player Commander game. */
import type { SbaCard, SbaPermanent, SbaPlayer, SbaView } from "../../../src/rules/sba/index.ts";

export function player(id: string, extra: Partial<SbaPlayer> = {}): SbaPlayer {
  return { id, life: 40, poison: 0, commanderDamage: {}, ...extra };
}

let nextTs = 1;

export function permanent(id: string, extra: Partial<SbaPermanent> = {}): SbaPermanent {
  return {
    id,
    name: id,
    owner: "A",
    controller: extra.owner ?? "A",
    types: ["Artifact"],
    timestamp: nextTs++,
    ...extra,
  };
}

export function creature(id: string, toughness: number, extra: Partial<SbaPermanent> = {}): SbaPermanent {
  return permanent(id, { types: ["Creature"], toughness, damage: 0, ...extra });
}

export function card(id: string, zone: SbaCard["zone"], extra: Partial<SbaCard> = {}): SbaCard {
  return { id, owner: "A", zone, ...extra };
}

/** A 4-player pod A, B, C, D (A active) with the given permanents and cards. */
export function pod(
  permanents: readonly SbaPermanent[] = [],
  cards: readonly SbaCard[] = [],
  players: readonly SbaPlayer[] = ["A", "B", "C", "D"].map((p) => player(p)),
): SbaView {
  return { players, activePlayer: players[0]?.id ?? null, permanents, cards };
}

export function withPlayer(view: SbaView, id: string, extra: Partial<SbaPlayer>): SbaView {
  return { ...view, players: view.players.map((p) => (p.id === id ? { ...p, ...extra } : p)) };
}
