/**
 * Builders for small hand-made ranker worlds, plus a loader for the real-data sample
 * (`edhrec-sample.json`, extracted from the `data` branch) that fills the CompactCard fields the
 * sample leaves out.
 */
import type { CompactCard, Legality } from "../../../src/card.ts";
import type { ComboInput, EdhrecInput, RolesInput } from "../../../src/rank/types.ts";
import sample from "./edhrec-sample.json" with { type: "json" };

export interface CardSpec {
  oid?: string;
  name: string;
  type?: string;
  ci?: string;
  mv?: number;
  text?: string;
  eur?: number | null;
  legality?: Legality;
  pow?: string;
}

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function mk(spec: CardSpec): CompactCard {
  const card: CompactCard = {
    oid: spec.oid ?? slug(spec.name),
    name: spec.name,
    layout: "normal",
    mc: "",
    mv: spec.mv ?? 2,
    type: spec.type ?? "Artifact",
    text: spec.text ?? "",
    ci: spec.ci ?? "",
    colors: spec.ci ?? "",
    kw: [],
    leg: { commander: spec.legality ?? "legal" },
    eur: spec.eur === undefined ? 1 : spec.eur,
    img: "",
    set: "tst",
  };
  if (spec.pow !== undefined) card.pow = spec.pow;
  return card;
}

/** A legendary creature (CR 903.3: can be a commander). */
export function commander(name: string, ci: string, extra: Partial<CardSpec> = {}): CompactCard {
  return mk({ name, ci, type: "Legendary Creature — Human", pow: "2", ...extra });
}

interface SampleCard {
  oid: string;
  name: string;
  type: string;
  mv: number;
  ci: string;
  eur: number | null;
  text?: string;
  pow?: string;
  leg?: string;
}

interface Sample {
  edhrec: EdhrecInput;
  cards: SampleCard[];
  combos: ComboInput[];
  roles: RolesInput;
}

const data = sample as unknown as Sample;

/** The real-data sample: 15 EDHREC commanders (top 40 cards each), their cards, combos and roles. */
export function loadSample(): {
  edhrec: EdhrecInput;
  cards: CompactCard[];
  combos: ComboInput[];
  roles: RolesInput;
  byName: Map<string, CompactCard>;
} {
  const cards = data.cards.map((c) => {
    const spec: CardSpec = {
      oid: c.oid,
      name: c.name,
      type: c.type,
      ci: c.ci,
      mv: c.mv,
      text: c.text ?? "",
      eur: c.eur,
      legality: (c.leg ?? "legal") as Legality,
    };
    if (c.pow !== undefined) spec.pow = c.pow;
    return mk(spec);
  });
  return {
    edhrec: data.edhrec,
    cards,
    combos: data.combos,
    roles: data.roles,
    byName: new Map(cards.map((c) => [c.name, c])),
  };
}
