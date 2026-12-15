/** Builds targeting views from the card model, for engines and tests. */
import type { CompactCard } from "../../card.ts";
import { cardFaces, parseTypeLine, rulesLines } from "../../card-helpers.ts";
import type { TargetObject, Zone } from "./types.ts";

export interface ObjectInit {
  readonly id: string;
  readonly zone: Zone;
  readonly owner: string;
  readonly controller?: string;
  /** Which face is up (0 = front). */
  readonly face?: number;
}

const toNumber = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined;
  const n = Number.parseInt(s, 10);
  return Number.isNaN(n) ? 0 : n;
};

/**
 * A TargetObject for a card in a zone, from its printed characteristics (CR 109.3): the face's types,
 * colours, mana value, power/toughness and its rules lines as abilities. Pass `extra` for game state
 * (tapped, attacking, counters, granted abilities, ...).
 */
export function targetObjectFromCard(
  card: CompactCard,
  init: ObjectInit,
  extra: Partial<Omit<TargetObject, "id" | "zone" | "owner">> = {},
): TargetObject {
  const faces = cardFaces(card);
  const face = faces[init.face ?? 0] ?? faces[0];
  const t = parseTypeLine(face?.type ?? card.type);
  const single = faces.length === 1;
  const obj: TargetObject = {
    id: init.id,
    zone: init.zone,
    owner: init.owner,
    controller: init.controller ?? init.owner,
    name: face?.name ?? card.name,
    types: t.types,
    subtypes: t.subtypes,
    supertypes: t.supertypes,
    colours: face?.colors ?? (single ? card.colors : card.colors),
    manaValue: card.mv,
    abilities: rulesLines(face?.text ?? card.text),
    ...(single || (init.face ?? 0) === 0
      ? {
          ...(toNumber(card.pow) !== undefined ? { power: toNumber(card.pow) as number } : {}),
          ...(toNumber(card.tou) !== undefined ? { toughness: toNumber(card.tou) as number } : {}),
        }
      : {}),
    ...extra,
  };
  return obj;
}
