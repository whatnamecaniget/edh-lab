import {
  type BracketEstimate,
  type CardIndex,
  type DeckEntry,
  estimateBracket,
  type GauntletSource,
} from "@edh-lab/core";
import { checkDeckText, type DeckCheck } from "$lib/deckcheck/check";
import type { PodRecord } from "./store";

export type PodStatus = "legal" | "illegal" | "needs-commander";

export interface PodDeckView {
  rec: PodRecord;
  check: DeckCheck;
  status: PodStatus;
  /** Undefined until a commander is known. */
  estimate?: BracketEstimate;
}

/** Everything the deck holds, commanders first, as one list. */
export const allEntries = (check: DeckCheck): DeckEntry[] => [
  ...check.commanders.map((card) => ({ card, qty: 1 })),
  ...check.main,
];

export function evaluate(rec: PodRecord, index: CardIndex): PodDeckView {
  const check = checkDeckText(rec.text, index.byName, rec.picks);
  if (check.needsCommander || !check.validation) return { rec, check, status: "needs-commander" };
  return {
    rec,
    check,
    status: check.validation.ok ? "legal" : "illegal",
    estimate: estimateBracket({ entries: allEntries(check) }),
  };
}

/** Decks with a known commander, in the shape the gauntlet export takes. */
export function toGauntletSources(views: readonly PodDeckView[]): GauntletSource[] {
  return views.flatMap((v) =>
    v.estimate
      ? [
          {
            id: v.rec.id,
            name: v.rec.name,
            commanders: v.check.commanders,
            cards: v.check.main,
            ...(v.check.companion ? { companion: v.check.companion } : {}),
            unmatched: v.check.unmatched,
            legal: v.status === "legal",
            bracket: v.estimate.bracket,
            power: v.estimate.power,
          },
        ]
      : [],
  );
}
