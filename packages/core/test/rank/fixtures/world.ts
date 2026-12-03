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

/** [id, name, type, mv, ci, eur, commander legality?, oracle text (commanders only)?] */
type SampleCard = [string, string, string, number, string, number | null, string?, string?];
/** [id, popularity, identity, piece ids, id of the piece that must be the commander?] */
type SampleCombo = [string, number, string, string[], string?];

interface Sample {
  edhrec: EdhrecInput;
  cards: SampleCard[];
  combos: SampleCombo[];
  roles: RolesInput;
}

const data = sample as unknown as Sample;

/**
 * The real-data sample: 8 EDHREC commanders with their full card lists (~250 each), every Spellbook
 * combo whose pieces are all in the sample, and Tagger roles. Ids are oracle-id prefixes.
 */
export function loadSample(): {
  edhrec: EdhrecInput;
  cards: CompactCard[];
  combos: ComboInput[];
  roles: RolesInput;
  byName: Map<string, CompactCard>;
} {
  const cards = data.cards.map(([oid, name, type, mv, ci, eur, legality, text]) =>
    mk({ oid, name, type, mv, ci, eur, legality: (legality ?? "legal") as Legality, text: text ?? "" }),
  );
  const nameOf = new Map(cards.map((c) => [c.oid, c.name]));
  const combos = data.combos.map(
    ([id, popularity, identity, pieces, cmd]): ComboInput => ({
      id,
      popularity,
      identity,
      produces: [],
      cards: pieces.map((oid) =>
        oid === cmd
          ? { name: nameOf.get(oid) ?? oid, oracleId: oid, commander: true }
          : { name: nameOf.get(oid) ?? oid, oracleId: oid },
      ),
    }),
  );
  return {
    edhrec: data.edhrec,
    cards,
    combos,
    roles: data.roles,
    byName: new Map(cards.map((c) => [c.name, c])),
  };
}
