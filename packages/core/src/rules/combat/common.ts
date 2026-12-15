/** Small shared helpers of the combat module. */
import type {
  AttackTarget,
  CombatBattle,
  CombatCreature,
  CombatKeyword,
  CombatObjectId,
  CombatPlaneswalker,
  CombatPlayer,
  CombatPlayerId,
  ProtectionQuality,
} from "./types.ts";

export function hasKeyword(c: CombatCreature, k: CombatKeyword): boolean {
  return c.keywords.includes(k);
}

/** True if the creature has the type or subtype (case-insensitive). */
export function hasType(c: { readonly types: readonly string[] }, type: string): boolean {
  const t = type.toLowerCase();
  return c.types.some((x) => x.toLowerCase() === t);
}

/** What protection looks at on a source: its colours, types and controller (CR 702.16a). */
export interface ProtectionSource {
  readonly colours: string;
  readonly types: readonly string[];
  readonly controller: CombatPlayerId;
}

/** True if any of the protection qualities matches the source (CR 702.16a). */
export function protectedFrom(
  qualities: readonly ProtectionQuality[] | undefined,
  src: ProtectionSource,
): boolean {
  if (!qualities) return false;
  return qualities.some((q) => {
    switch (q.kind) {
      case "colour":
        return src.colours.includes(q.colour);
      case "everything":
        return true;
      case "multicolored":
        return src.colours.length >= 2;
      case "monocolored":
        return src.colours.length === 1;
      case "type":
        return hasType(src, q.type);
      case "player":
        return src.controller === q.player;
    }
    return false;
  });
}

export interface Lookup {
  readonly creatures: ReadonlyMap<CombatObjectId, CombatCreature>;
  readonly players: ReadonlyMap<CombatPlayerId, CombatPlayer>;
  readonly planeswalkers: ReadonlyMap<CombatObjectId, CombatPlaneswalker>;
  readonly battles: ReadonlyMap<CombatObjectId, CombatBattle>;
}

export function buildLookup(input: {
  readonly creatures: readonly CombatCreature[];
  readonly players: readonly CombatPlayer[];
  readonly planeswalkers?: readonly CombatPlaneswalker[];
  readonly battles?: readonly CombatBattle[];
}): Lookup {
  return {
    creatures: new Map(input.creatures.map((c) => [c.id, c])),
    players: new Map(input.players.map((p) => [p.id, p])),
    planeswalkers: new Map((input.planeswalkers ?? []).map((p) => [p.id, p])),
    battles: new Map((input.battles ?? []).map((b) => [b.id, b])),
  };
}

/**
 * The defending player for an attack target (CR 506.2, 802.2): the attacked player, the planeswalker's
 * controller or the battle's protector. Null if the target is gone.
 */
export function defendingPlayerOf(look: Lookup, target: AttackTarget): CombatPlayerId | null {
  switch (target.kind) {
    case "player":
      return look.players.has(target.player) ? target.player : null;
    case "planeswalker":
      return look.planeswalkers.get(target.id)?.controller ?? null;
    case "battle":
      return look.battles.get(target.id)?.protector ?? null;
  }
  return null;
}

export function playerName(look: Lookup, id: CombatPlayerId): string {
  return look.players.get(id)?.name ?? id;
}
