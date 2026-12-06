/**
 * T-057: the hand models (models.ts). Hermetic checks on the table itself, plus two env-gated checks against
 * the real card data (EDH_CARDS_JSON and EDH_ROLES_JSON: uncompressed cards.json and roles.json from the
 * `data` branch; `node scripts/sim/top-cards.mjs` reads them from origin/data). Skipped without them.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CardFace, CompactCard } from "../../src/card.ts";
import { type CardModel, HAND_MODELS } from "../../src/sim/models.ts";
import { profileCard } from "../../src/sim/profile.ts";
import { type CardProfile, MANA } from "../../src/sim/types.ts";
import raw from "./fixtures/real-cards.json" with { type: "json" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ENTRIES = Object.entries(HAND_MODELS);
const WUBRG = MANA.W | MANA.U | MANA.B | MANA.R | MANA.G;

/** Keys a model may set: the CardProfile fields minus identity, cost and source, plus `note`. */
const MODEL_KEYS: ReadonlySet<string> = new Set([
  "kind",
  "land",
  "mana",
  "rampLands",
  "draw",
  "extraLandDrops",
  "tutor",
  "power",
  "haste",
  "unmodelled",
  "note",
]);

type Land = NonNullable<CardProfile["land"]>;

/** Why a land violates the land contract (profile.ts header), or null. */
function landViolation(land: Land): string | null {
  const hasOther = land.otherLands !== undefined;
  const hasOpp = land.opponentsMin !== undefined;
  if ((land.tapped === "unless") !== (hasOther !== hasOpp)) {
    return land.tapped === "unless"
      ? "tapped: unless needs exactly one of otherLands / opponentsMin"
      : "otherLands / opponentsMin only with tapped: unless";
  }
  if (land.otherLands !== undefined) {
    const [min, max] = land.otherLands;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min || max > 99)
      return "otherLands must be integers with 0 <= min <= max <= 99";
  }
  if (land.opponentsMin !== undefined && !(Number.isInteger(land.opponentsMin) && land.opponentsMin >= 1))
    return "opponentsMin must be an integer >= 1";
  return null;
}

describe("land contract checker", () => {
  const base = { colours: MANA.G, amount: 1 };
  it("accepts every legal shape", () => {
    expect(landViolation({ ...base, tapped: "never" })).toBeNull();
    expect(landViolation({ ...base, tapped: "always" })).toBeNull();
    expect(landViolation({ ...base, tapped: "unless", otherLands: [1, 99] })).toBeNull();
    expect(landViolation({ ...base, tapped: "unless", otherLands: [0, 2] })).toBeNull();
    expect(landViolation({ ...base, tapped: "unless", opponentsMin: 2 })).toBeNull();
  });
  it("rejects unless without, or with both, conditions, and conditions without unless", () => {
    expect(landViolation({ ...base, tapped: "unless" })).not.toBeNull();
    expect(landViolation({ ...base, tapped: "unless", otherLands: [1, 99], opponentsMin: 2 })).not.toBeNull();
    expect(landViolation({ ...base, tapped: "never", otherLands: [1, 99] })).not.toBeNull();
    expect(landViolation({ ...base, tapped: "always", opponentsMin: 2 })).not.toBeNull();
  });
  it("rejects an invalid range", () => {
    expect(landViolation({ ...base, tapped: "unless", otherLands: [3, 2] })).not.toBeNull();
    expect(landViolation({ ...base, tapped: "unless", otherLands: [-1, 2] })).not.toBeNull();
    expect(landViolation({ ...base, tapped: "unless", otherLands: [1, 100] })).not.toBeNull();
    expect(landViolation({ ...base, tapped: "unless", opponentsMin: 0 })).not.toBeNull();
  });
});

describe("HAND_MODELS table", () => {
  it("holds the seed models and the T-057 models", () => {
    expect(ENTRIES.length).toBeGreaterThanOrEqual(40);
  });

  it("every key is a UUID-shaped oracle id", () => {
    for (const [oid] of ENTRIES) expect(oid).toMatch(UUID);
  });

  it("every entry has a non-empty one-line note", () => {
    for (const [oid, m] of ENTRIES) {
      expect(typeof m.note, oid).toBe("string");
      expect(m.note.trim().length, oid).toBeGreaterThan(0);
      expect(m.note, oid).not.toMatch(/\n/);
    }
  });

  it("no model sets a field outside CardModel", () => {
    for (const [oid, m] of ENTRIES)
      for (const key of Object.keys(m)) expect(MODEL_KEYS.has(key), `${oid}: ${key}`).toBe(true);
  });

  it("every model with a land field obeys the land contract and is structuredClone-safe", () => {
    for (const [oid, m] of ENTRIES) {
      if (m.land === undefined) continue;
      expect(landViolation(m.land), oid).toBeNull();
      expect(structuredClone(m.land), oid).toEqual(m.land);
    }
  });

  it("every model is structuredClone-safe and JSON-safe", () => {
    for (const [oid, m] of ENTRIES) {
      expect(structuredClone(m), oid).toEqual(m);
      expect(JSON.parse(JSON.stringify(m)), oid).toEqual(m);
    }
  });

  it("mana and draw fields are sane", () => {
    for (const [oid, m] of ENTRIES) {
      if (m.mana) {
        expect(m.mana.amount, oid).toBeGreaterThan(0);
        expect(m.mana.colours & ~WUBRG, oid).toBe(0);
        expect(m.mana.colours, oid).not.toBe(0);
      }
      if (m.draw) expect(m.draw.onCast + m.draw.perTurn, oid).toBeGreaterThan(0);
      if (m.land) expect(m.land.colours & ~WUBRG, oid).toBe(0);
    }
  });

  it("a modal double-faced card with a land back is a land model that is a land of one colour", () => {
    const mdfc = ENTRIES.filter(([, m]) => m.kind === "land");
    expect(mdfc.length).toBe(4);
    for (const [oid, m] of mdfc) {
      expect(m.land?.amount, oid).toBe(1);
      expect(m.power, oid).toBe(0);
      expect(m.haste, oid).toBe(false);
    }
  });

  it('a "not modelled" entry sets no behaviour field', () => {
    let n = 0;
    for (const [oid, m] of ENTRIES) {
      if (!m.note.startsWith("not modelled:")) continue;
      n++;
      expect(
        Object.keys(m).filter((k) => k !== "unmodelled"),
        oid,
      ).toEqual(["note"]);
      expect(m.note.length, oid).toBeGreaterThan("not modelled: ".length + 8);
    }
    expect(n).toBeGreaterThan(0);
  });
});

/** One fixture record: real Scryfall fields plus the card's roles (see profile.test.ts). */
interface FixtureCard {
  name: string;
  oid: string;
  layout: string;
  mc: string;
  mv: number;
  type: string;
  text: string;
  ci: string;
  kw: string[];
  pow?: string;
  faces?: CardFace[];
  tags: string[];
}

function toCard(f: FixtureCard): CompactCard {
  const c: CompactCard = {
    oid: f.oid,
    name: f.name,
    layout: f.layout,
    mc: f.mc,
    mv: f.mv,
    type: f.type,
    text: f.text,
    ci: f.ci,
    colors: f.ci,
    kw: f.kw,
    leg: { commander: "legal" },
    eur: null,
    img: "",
    set: "",
  };
  if (f.pow !== undefined) c.pow = f.pow;
  if (f.faces) c.faces = f.faces;
  return c;
}

describe("models on the real-card fixture", () => {
  const fixture = raw as FixtureCard[];
  const overridden = fixture.filter((f) => HAND_MODELS[f.oid] !== undefined);

  it("fixture cards with a model profile as source model, and model fields win", () => {
    expect(overridden.length).toBeGreaterThanOrEqual(10);
    for (const f of overridden) {
      const model = HAND_MODELS[f.oid] as CardModel;
      const p = profileCard(toCard(f), WUBRG, f.tags);
      expect(p.source, f.name).toBe("model");
      expect(p.oid, f.name).toBe(f.oid);
      expect(p, f.name).not.toHaveProperty("note");
      if (model.mana) expect(p.mana, f.name).toEqual(model.mana);
      if (model.draw) expect(p.draw, f.name).toEqual(model.draw);
      if (model.land) expect(p.land, f.name).toEqual(model.land);
      if (model.rampLands) expect(p.rampLands, f.name).toEqual(model.rampLands);
      if (p.land) expect(landViolation(p.land), f.name).toBeNull();
    }
  });

  it("a not-modelled entry keeps the text profile's behaviour and flags the roles it misses", () => {
    const f = fixture.find((c) => c.name === "Village Rites");
    expect(f).toBeDefined();
    const card = toCard(f as FixtureCard);
    const text = profileCard(card, WUBRG, (f as FixtureCard).tags, {});
    const modelled = profileCard(card, WUBRG, (f as FixtureCard).tags);
    expect(text.source).toBe("none");
    expect(modelled.source).toBe("model");
    expect(modelled.draw).toBeUndefined();
    expect(modelled.unmodelled).toContain("draw");
  });

  it("T-057 spot checks: the cards the goldfish gets wrong from text alone", () => {
    const by = (name: string) => {
      const f = fixture.find((c) => c.name === name) as FixtureCard;
      return profileCard(toCard(f), WUBRG, f.tags);
    };
    expect(by("Esper Sentinel").draw).toEqual({ onCast: 0, perTurn: 1 });
    expect(by("Mystic Remora").draw).toEqual({ onCast: 0, perTurn: 1 });
    expect(by("Sylvan Library").draw).toEqual({ onCast: 0, perTurn: 1 });
    expect(by("Dockside Extortionist").mana).toEqual({
      amount: 3,
      colours: WUBRG,
      sick: false,
      once: true,
      treasure: true,
    });
    expect(by("Harrow").rampLands).toEqual({ battlefield: 1, tapped: false, hand: 0, types: 0 });
    expect(by("Temple of the False God").land?.amount).toBe(0);
  });
});

const CARDS_JSON = process.env.EDH_CARDS_JSON;
const ROLES_JSON = process.env.EDH_ROLES_JSON;

/** Roles whose cards must be captured (or explicitly "not modelled") when they rank in the top 300. */
const REQUIRED_ROLES = ["ramp", "mana-rock", "mana-dork", "draw", "card-advantage"];

function nonEmpty(p: CardProfile): boolean {
  return (
    (p.land !== undefined && (p.land.amount > 0 || p.land.fetch !== undefined)) ||
    (p.mana !== undefined && p.mana.amount > 0) ||
    p.rampLands !== undefined ||
    (p.draw !== undefined && p.draw.onCast + p.draw.perTurn > 0) ||
    (p.extraLandDrops ?? 0) > 0
  );
}

// The describe bodies read the data, so they are only registered when it is set (skipIf would still run them).
if (CARDS_JSON)
  describe("models against the data branch (EDH_CARDS_JSON)", () => {
    const cards: CompactCard[] = JSON.parse(readFileSync(CARDS_JSON as string, "utf8"));
    const byOid = new Map(cards.map((c) => [c.oid, c]));

    it("every model key is a card in the data, and its trailing // comment is the card's name", () => {
      const source = readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), "../../src/sim/models.ts"),
        "utf8",
      );
      const commentOf = new Map<string, string>();
      for (const m of source.matchAll(/^\s*\/\/ (.+)\n\s*"([0-9a-f-]{36})": /gm))
        commentOf.set(m[2] as string, m[1] as string);
      for (const [oid] of ENTRIES) {
        const card = byOid.get(oid);
        expect(card, `no card for ${oid}`).toBeDefined();
        expect(commentOf.get(oid), `comment for ${card?.name}`).toBe(card?.name);
      }
    });

    if (ROLES_JSON)
      describe("top 300 by rank (EDH_ROLES_JSON)", () => {
        const roles: Record<string, string[]> = JSON.parse(readFileSync(ROLES_JSON as string, "utf8"));
        const tags = new Map<string, string[]>();
        for (const [role, oids] of Object.entries(roles))
          for (const oid of oids) tags.set(oid, [...(tags.get(oid) ?? []), role]);
        const top = cards
          .filter((c) => typeof c.rank === "number")
          .sort((a, b) => (a.rank as number) - (b.rank as number))
          .slice(0, 300);

        it("every ramp, mana or draw card is captured by text or model, or is explicitly not modelled", () => {
          const missing: string[] = [];
          for (const c of top) {
            const t = tags.get(c.oid) ?? [];
            if (!t.some((r) => REQUIRED_ROLES.includes(r))) continue;
            const p = profileCard(c, WUBRG, t);
            const note = HAND_MODELS[c.oid]?.note ?? "";
            if (note.startsWith("not modelled:")) continue;
            if (p.source !== "none" && nonEmpty(p)) continue;
            missing.push(`${c.rank} ${c.name} (${p.source})`);
          }
          expect(missing).toEqual([]);
        });

        it("every land among the top 300 obeys the land contract", () => {
          for (const c of top) {
            const p = profileCard(c, WUBRG, tags.get(c.oid) ?? []);
            if (p.land) expect(landViolation(p.land), c.name).toBeNull();
          }
        });
      });
  });
