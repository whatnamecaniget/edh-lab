import type {
  AttackDeclaration,
  AttackTarget,
  BlockDeclaration,
  CombatCreature,
  CombatPlayer,
} from "../../../src/rules/combat/index.ts";

/** A vanilla 2/2 by default; override what the test needs. */
export function creature(id: string, controller: string, o: Partial<CombatCreature> = {}): CombatCreature {
  return {
    id,
    name: o.name ?? id,
    controller,
    power: 2,
    toughness: 2,
    colours: "G",
    types: ["Creature"],
    keywords: [],
    ...o,
  };
}

export function player(id: string, o: Partial<CombatPlayer> = {}): CombatPlayer {
  return { id, name: id, life: 40, ...o };
}

/** Four Commander players: A (active), B, C, D. */
export const POD = ["A", "B", "C", "D"].map((p) => player(p));

export const atPlayer = (p: string): AttackTarget => ({ kind: "player", player: p });

export function attack(
  attackerId: string,
  target: AttackTarget | string,
  damageOrder?: string[],
): AttackDeclaration {
  const t = typeof target === "string" ? atPlayer(target) : target;
  return damageOrder ? { attackerId, target: t, damageOrder } : { attackerId, target: t };
}

export function block(blockerId: string, ...attackerIds: string[]): BlockDeclaration {
  return { blockerId, attackerIds };
}
