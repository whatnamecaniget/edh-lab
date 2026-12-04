/**
 * Card profiles for the goldfish simulator (F7): `profileCard` turns one CompactCard into a `CardProfile`.
 *
 * Behaviour comes from, in order of precedence:
 *  1. a hand model (`HAND_MODELS`, models.ts), whose fields replace the text fields;
 *  2. Oracle-text patterns (the `PATTERNS` table below), read from the front face with reminder text removed;
 *  3. nothing: Tagger roles never invent behaviour. A role the profile does not capture is listed in
 *     `unmodelled` so the UI can say what the simulation ignores.
 *
 * Faces: only the front face is read (CR 712.8: a double-faced card is cast front face up). So a modal DFC
 * with a spell front and a land back is a spell, a DFC with a land front is that land, and transform back
 * faces are ignored. Split, adventure and flip cards are read as their first half, like `parseManaCost`.
 *
 * Goldfish assumptions (no opponents act): "any colour" and "a colour an opponent's land could produce" mean
 * any colour of the deck's identity; shock lands are paid for with life and enter untapped; a "choose a
 * colour" land picks the first identity colour (WUBRG order) it does not already make; "for each" mana counts
 * once; a free self-sacrifice land search (Sakura-Tribe Elder) is used when the card resolves.
 */
import type { CompactCard } from "../card.ts";
import { parseTypeLine, rulesLines } from "../card-helpers.ts";
import { parseManaCost } from "./cost.ts";
import { type CardModel, HAND_MODELS } from "./models.ts";
import { type CardKind, type CardProfile, type ColourMask, MANA, type TutorFilter } from "./types.ts";

/** What the simulator does not model; one plain sentence each, shown in the UI. */
export const OUT_OF_SCOPE: readonly string[] = [
  "Opponents never interact: no removal, counterspells, blockers or attacks.",
  "Removal, board wipes and counterspells are cast as plain spells with no effect.",
  "Cost reducers are ignored.",
  "Untap effects are ignored.",
  "Storm, copy and cast-trigger effects are ignored.",
  "Sacrifice outlets are ignored.",
  "Graveyard, exile and library effects other than draws and searches are ignored.",
  "Triggered abilities other than draws per turn, land entering effects and Treasure on entering are ignored.",
  "Planeswalker abilities are ignored.",
  "Vehicles are never crewed.",
  "Only the opponents' life totals are tracked.",
];

/** Tagger roles the text model handles; any other role on a card is listed as unmodelled. */
export const MODELLED_ROLES: readonly string[] = [
  "ramp",
  "mana-rock",
  "mana-dork",
  "draw",
  "card-advantage",
  "tutor",
];

/** Modelled roles grouped by what captures them; the group name is what `unmodelled` lists. */
const ROLE_FAMILY: Readonly<Record<string, "ramp" | "draw" | "tutor">> = {
  ramp: "ramp",
  "mana-rock": "ramp",
  "mana-dork": "ramp",
  draw: "draw",
  "card-advantage": "draw",
  tutor: "tutor",
};

const { W, U, B, R, G, C } = MANA;
const WUBRG: ColourMask = W | U | B | R | G;
const COLOURS_WUBRG: readonly ColourMask[] = [W, U, B, R, G];
const SYMBOL_MASK: Readonly<Record<string, ColourMask>> = { W, U, B, R, G, C };
const LAND_TYPE_MASK: Readonly<Record<string, ColourMask>> = {
  plains: W,
  island: U,
  swamp: B,
  mountain: R,
  forest: G,
};
const COUNT: Readonly<Record<string, number>> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
const PERMANENT_TYPES: ReadonlySet<string> = new Set(["Artifact", "Enchantment", "Planeswalker", "Battle"]);
const TUTOR_TYPE_RE: readonly (readonly [TutorFilter, RegExp])[] = (
  ["creature", "artifact", "enchantment", "instant", "sorcery", "land"] as const
).map((t) => [t, new RegExp(`\\b${t}\\b`)] as const);

type Tapped = "never" | "always" | "unless";

/** Everything the patterns collect while reading one card's lines. */
interface Acc {
  readonly identity: ColourMask;
  readonly kind: CardKind;
  /** Colours of mana abilities on the land / nonland card; amount is the most one activation makes. */
  colours: ColourMask;
  amount: number;
  /** Some mana ability makes "one mana of the chosen color". */
  chosen: boolean;
  /** Every mana source found is single-use (sacrifice, ritual, Treasure, does not untap). */
  once: boolean;
  /** A creature taps for the mana (CR 302.6). */
  tapsCreature: boolean;
  noUntap: boolean;
  tapped: Tapped;
  fetch: ColourMask | undefined;
  rampLands: CardProfile["rampLands"];
  onCast: number;
  perTurn: number;
  extraLandDrops: number;
  tutor: CardProfile["tutor"];
}

/** Which kinds of card a pattern reads. Permanent patterns need an "enters" or self-sacrifice prefix. */
type Where = "any" | "land" | "nonland" | "spell" | "permanent";

interface Pattern {
  where: Where;
  /** Lower-case text the line must contain: a cheap filter before the regular expression. */
  key: string;
  /** Patterns of one group are exclusive per line: the first that matches wins. */
  group?: string;
  re: RegExp;
  apply(m: RegExpExecArray, acc: Acc): void;
}

const ETB = String.raw`When (?:this \w+|~) enters(?: the battlefield)?, (?:you may )?`;
const NUM = "a|an|one|two|three|four|five";
/** Text before an effect that makes it a triggered or activated ability rather than the spell's effect. */
const TRIGGER_OR_COST = /\b(?:When|Whenever|At the beginning)\b|:/i;

/**
 * The text model. Every line of the front face (reminder text removed, the card's own name replaced by "~")
 * is tested against each entry, in order.
 */
const PATTERNS: readonly Pattern[] = [
  // Shock lands: "As this land enters, you may pay 2 life. If you don't, it enters tapped." Goldfish pays.
  {
    where: "land",
    key: "tapped",
    group: "tapped",
    re: /you may pay \d+ life\. If you don't, it enters (?:the battlefield )?tapped/i,
    apply: (_m, acc) => {
      acc.tapped = "never";
    },
  },
  // Check, slow and fast lands: "This land enters tapped unless you control …" (CR 614.1d).
  {
    where: "land",
    key: "tapped",
    group: "tapped",
    re: /enters (?:the battlefield )?tapped unless|^If [^,]+, (?:this land|~|it) enters (?:the battlefield )?tapped/i,
    apply: (_m, acc) => {
      acc.tapped = "unless";
    },
  },
  // Tapped lands: "This land enters tapped." (CR 614.1d).
  {
    where: "land",
    key: "tapped",
    group: "tapped",
    re: /\b(?:this land|~|it) enters (?:the battlefield )?tapped\b/i,
    apply: (_m, acc) => {
      acc.tapped = "always";
    },
  },
  // Mana abilities of lands and permanents: "{T}: Add {G}.", "{1}, {T}: Add {U}{B}.", "{T}, Sacrifice this
  // artifact: Add one mana of any color." (CR 605.1a). Costs other than {T}, generic mana, life and
  // sacrificing the card itself are not modelled.
  {
    where: "any",
    key: ": add ",
    re: /^([^:]+): Add ([^.]+)/,
    apply: (m, acc) => addManaAbility(acc, m[1] ?? "", m[2] ?? ""),
  },
  // Fetch lands: "{T}, Pay 1 life, Sacrifice this land: Search your library for an Island or Swamp card, put
  // it onto the battlefield, then shuffle." `fetch` 0 = any basic land card, else the basic land types it
  // finds (CR 701.23a). `tapped` is the fetched land's state.
  {
    where: "land",
    key: "search your library",
    re: /^\{T\}(?:, Pay \d+ life)?, Sacrifice (?:this land|~): Search your library for (?:a|an) (.+?) card, put it onto the battlefield( tapped)?/i,
    apply: (m, acc) => {
      acc.fetch = landTypeMask(m[1] ?? "");
      acc.tapped = m[2] ? "always" : "never";
    },
  },
  // Rituals: an instant or sorcery whose line is "Add {B}{B}{B}." is single-use mana.
  {
    where: "spell",
    key: "add ",
    re: /^Add ([^.]+)/,
    apply: (m, acc) => addMana(acc, m[1] ?? "", 0, true),
  },
  // Treasure: "Create a Treasure token." on a spell or as an "enters" trigger is one mana of any colour per
  // Treasure, once (CR 111.10a). Treasure from other triggers depends on opponents and is not modelled.
  {
    where: "nonland",
    key: "treasure",
    re: new RegExp(String.raw`(${ETB})?\bcreate (${NUM}) Treasure tokens?`, "i"),
    apply: (m, acc) => {
      if (acc.kind === "spell" ? TRIGGER_OR_COST.test(m.input.slice(0, m.index)) : !m[1]) return;
      acc.colours |= anyColour(acc.identity);
      acc.amount += count(m[2] ?? "");
    },
  },
  // Mana Vault, Grim Monolith: a rock that does not untap is used once (paying to untap is never better).
  {
    where: "nonland",
    key: "untap step",
    re: /doesn't untap during your untap step/i,
    apply: (_m, acc) => {
      acc.noUntap = true;
    },
  },
  // Land ramp: "Search your library for up to two basic land cards, reveal those cards, put one onto the
  // battlefield tapped and the other into your hand, then shuffle." On spells, as an "enters" trigger, or
  // behind a free self-sacrifice (Sakura-Tribe Elder). `types` 0 = any basic (CR 701.23a).
  {
    where: "nonland",
    key: "search your library",
    re: new RegExp(
      String.raw`^(${ETB}|Sacrifice (?:this \w+|~): )?search your library for (?:up to )?(${NUM}) (.+?) cards?, (?:reveal (?:it|them|those cards), )?put (.+?), then shuffle`,
      "i",
    ),
    apply: (m, acc) => {
      if (acc.kind !== "spell" && !m[1]) return;
      const desc = m[3] ?? "";
      if (!isLandDescription(desc)) return;
      acc.rampLands = rampPut(m[4] ?? "", count(m[2] ?? ""), landTypeMask(desc));
    },
  },
  // Tutors: "Search your library for a creature card, reveal it, then shuffle and put the card on top." A
  // description naming two types keeps the first (conservative). Land searches are ramp, above.
  {
    where: "nonland",
    key: "search your library",
    re: new RegExp(String.raw`^(${ETB})?search your library for (?:a|an) (.*?)\s?card\b([^.]*)`, "i"),
    apply: (m, acc) => {
      if (acc.kind !== "spell" && !m[1]) return;
      const desc = m[2] ?? "";
      if (isLandDescription(desc)) return;
      const filter = tutorFilter(desc);
      const to = tutorDestination(m[3] ?? "");
      if (filter && to) acc.tutor = { filter, to };
    },
  },
  // One-shot draw: "Draw three cards.", "You draw two cards and lose 2 life.", "Draw three cards, then put two
  // cards from your hand on top of your library" (counts the net cards: 1) (CR 121.1).
  {
    where: "nonland",
    key: "draw",
    re: new RegExp(
      String.raw`(?:^|\.\s|, then )(${ETB})?(?:you |target player )?draws? (${NUM}) cards?(?:, then (?:put (${NUM}) cards? from your hand on top of your library(?: in any order)?|discard (${NUM}) cards?))?(?: and [^.]*)?\.`,
      "i",
    ),
    apply: (m, acc) => {
      if (acc.kind !== "spell" && !m[1]) return;
      const net = count(m[2] ?? "") - count(m[3] ?? "") - count(m[4] ?? "");
      if (net > 0) acc.onCast += net;
    },
  },
  // Draw engines: "At the beginning of your upkeep, you draw a card and lose 1 life." The whole line must be
  // the draw, so optional draws with a drawback (Sylvan Library) are left to hand models.
  {
    where: "permanent",
    key: "draw",
    re: new RegExp(
      String.raw`^At the beginning of your (?:upkeep|draw step|end step), (?:you )?(?:may )?draw (${NUM}) (?:additional )?cards?(?: and (?:you )?lose \d+ life)?\.$`,
      "i",
    ),
    apply: (m, acc) => {
      acc.perTurn += count(m[1] ?? "");
    },
  },
  // Extra land drops: "You may play an additional land on each of your turns." (CR 305.2).
  {
    where: "permanent",
    key: "additional land",
    re: new RegExp(`You may play (${NUM}) additional lands? on each of your turns`, "i"),
    apply: (m, acc) => {
      acc.extraLandDrops += count(m[1] ?? "");
    },
  },
];

function count(word: string): number {
  return COUNT[word.toLowerCase()] ?? 0;
}

/** "any color" means any colour of the deck identity (any colour at all in a colourless deck). */
function anyColour(identity: ColourMask): ColourMask {
  return identity === 0 ? WUBRG : identity;
}

function landTypeMask(desc: string): ColourMask {
  let m = 0;
  for (const w of desc.toLowerCase().split(/[^a-z]+/)) m |= LAND_TYPE_MASK[w] ?? 0;
  return m;
}

function isLandDescription(desc: string): boolean {
  return /\bland\b/i.test(desc) || (landTypeMask(desc) !== 0 && !/creature/i.test(desc));
}

/** "one onto the battlefield tapped and the other into your hand", "them onto the battlefield", … */
function rampPut(put: string, n: number, types: ColourMask): NonNullable<CardProfile["rampLands"]> {
  const tapped = /onto the battlefield tapped/i.test(put);
  if (/^one onto the battlefield.*and the other into your hand/i.test(put))
    return { battlefield: 1, tapped, hand: n - 1, types };
  if (/onto the battlefield/i.test(put)) return { battlefield: n, tapped, hand: 0, types };
  return { battlefield: 0, tapped: false, hand: n, types };
}

function tutorFilter(desc: string): TutorFilter | undefined {
  const d = desc.trim().toLowerCase();
  if (d === "") return "any";
  let best: TutorFilter | undefined;
  let at = Number.POSITIVE_INFINITY;
  for (const [t, re] of TUTOR_TYPE_RE) {
    const i = d.search(re);
    if (i >= 0 && i < at) {
      best = t;
      at = i;
    }
  }
  return best;
}

function tutorDestination(rest: string): NonNullable<CardProfile["tutor"]>["to"] | undefined {
  if (/into your hand/i.test(rest)) return "hand";
  if (/onto the battlefield/i.test(rest)) return "battlefield";
  if (/on top/i.test(rest)) return "top";
  return undefined;
}

/**
 * Adds a mana ability with cost `cost` ("{T}", "{1}, {T}", "{T}, Sacrifice this artifact") and effect
 * `phrase` (the text after "Add "). Generic mana in the cost is subtracted from the amount (Signets).
 */
function addManaAbility(acc: Acc, cost: string, phrase: string): void {
  let generic = 0;
  let tap = false;
  let sacrifice = false;
  for (const part of cost.split(/,\s*/)) {
    const n = /^\{(\d+)\}$/.exec(part);
    if (part === "{T}") tap = true;
    else if (n) generic += Number(n[1]);
    else if (/^Pay \d+ life$/i.test(part)) continue;
    else if (/^Sacrifice (?:this \w+|~)$/i.test(part)) sacrifice = true;
    else return;
  }
  if (!tap && !sacrifice) return;
  if (addMana(acc, phrase, generic, sacrifice) && tap && acc.kind === "creature") acc.tapsCreature = true;
}

/** "one mana of any color", "three mana of any one color", "two mana in any combination of colors" + rest. */
const ANY_COLOUR_MANA = new RegExp(
  `^(${NUM}) mana (?:of any (?:one )?colou?r|in any combination of colou?rs)(.*)$`,
  "i",
);

/** Parses an "Add …" effect into `acc`; returns whether it made any mana. */
function addMana(acc: Acc, phrase: string, generic: number, once: boolean): boolean {
  let colours = 0;
  let amount = 0;
  for (const alt of phrase.split(/,? or |, /)) {
    const symbols = /^((?:\{[WUBRGC]\})+)/.exec(alt);
    if (symbols) {
      const list = (symbols[1] ?? "").slice(1, -1).split("}{");
      for (const s of list) colours |= SYMBOL_MASK[s] ?? 0;
      amount = Math.max(amount, list.length);
      continue;
    }
    const any = ANY_COLOUR_MANA.exec(alt);
    if (any) {
      const rest = any[2] ?? "";
      colours |= /commander's colou?r identity/i.test(rest) ? acc.identity : anyColour(acc.identity);
      amount = Math.max(amount, count(any[1] ?? ""));
      continue;
    }
    if (/^one mana of the chosen colou?r/i.test(alt)) {
      acc.chosen = true;
      amount = Math.max(amount, 1);
    }
  }
  amount -= generic;
  if (amount <= 0) return false;
  acc.colours |= colours;
  acc.amount = Math.max(acc.amount, amount);
  acc.once &&= once;
  return true;
}

function kindOf(types: readonly string[]): CardKind {
  if (types.includes("Land")) return "land";
  if (types.includes("Creature")) return "creature";
  if (types.some((t) => PERMANENT_TYPES.has(t))) return "permanent";
  return "spell";
}

function applies(where: Where, kind: CardKind): boolean {
  if (where === "any") return true;
  if (where === "land") return kind === "land";
  if (where === "spell") return kind === "spell";
  if (where === "permanent") return kind === "creature" || kind === "permanent";
  return kind !== "land";
}

const PATTERNS_BY_KIND: Readonly<Record<CardKind, readonly Pattern[]>> = {
  land: PATTERNS.filter((p) => applies(p.where, "land")),
  creature: PATTERNS.filter((p) => applies(p.where, "creature")),
  permanent: PATTERNS.filter((p) => applies(p.where, "permanent")),
  spell: PATTERNS.filter((p) => applies(p.where, "spell")),
};

/** First identity colour (WUBRG order) the card does not already make; 0 if none. */
function chosenColour(identity: ColourMask, made: ColourMask): ColourMask {
  for (const c of COLOURS_WUBRG) if (identity & c && !(made & c)) return c;
  return 0;
}

function readText(card: CompactCard, identity: ColourMask): { kind: CardKind; acc: Acc } {
  const face = card.faces?.[0]; // the front face; single-faced cards use the top-level fields
  const front = face?.name ?? card.name;
  const typeLine = parseTypeLine(face?.type ?? card.type);
  const kind = kindOf(typeLine.types);
  const acc: Acc = {
    identity,
    kind,
    colours: 0,
    amount: 0,
    chosen: false,
    once: true,
    tapsCreature: false,
    noUntap: false,
    tapped: "never",
    fetch: undefined,
    rampLands: undefined,
    onCast: 0,
    perTurn: 0,
    extraLandDrops: 0,
    tutor: undefined,
  };
  // CR 305.6: a land with a basic land type taps for that colour.
  if (kind === "land") {
    for (const sub of typeLine.subtypes) acc.colours |= LAND_TYPE_MASK[sub.toLowerCase()] ?? 0;
    if (acc.colours !== 0) acc.amount = 1;
  }
  const text = face?.text ?? card.text;
  const landSearchCost = /sacrifice a land/i.test(text);
  for (const raw of rulesLines(text)) {
    const line = front.length > 0 && raw.includes(front) ? raw.split(front).join("~") : raw;
    const lower = line.toLowerCase();
    const done: string[] = [];
    for (const p of PATTERNS_BY_KIND[kind]) {
      if (!lower.includes(p.key)) continue;
      if (p.group !== undefined && done.includes(p.group)) continue;
      const m = p.re.exec(line);
      if (!m) continue;
      if (p.group !== undefined) done.push(p.group);
      p.apply(m, acc);
    }
  }
  if (landSearchCost) acc.rampLands = undefined; // Harrow-style: the land sacrificed as a cost is not modelled
  if (acc.chosen) acc.colours |= chosenColour(identity, acc.colours);
  return { kind, acc };
}

function power(card: CompactCard, kind: CardKind): number {
  if (kind !== "creature" || card.pow === undefined) return 0;
  const n = Number.parseInt(card.pow, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** CR 702.10b: haste from keywords; for multi-face cards only when the front face has it. */
function haste(card: CompactCard, kind: CardKind): boolean {
  if (kind !== "creature" || !card.kw.includes("Haste")) return false;
  const face = card.faces?.[0];
  return face === undefined || /\bhaste\b/i.test(face.text);
}

/** The text profile's behaviour fields. */
function textFields(card: CompactCard, identity: ColourMask): Omit<CardProfile, "unmodelled" | "source"> {
  const { kind, acc } = readText(card, identity);
  const profile: Omit<CardProfile, "unmodelled" | "source"> = {
    oid: card.oid,
    name: card.name,
    kind,
    cost: parseManaCost(card.mc),
    power: power(card, kind),
    haste: haste(card, kind),
  };
  if (kind === "land") {
    const amount = acc.colours === 0 ? 0 : acc.amount;
    profile.land = { colours: acc.colours, amount, tapped: acc.tapped };
    if (acc.fetch !== undefined) profile.land.fetch = acc.fetch;
  } else if (acc.colours !== 0 && acc.amount > 0) {
    profile.mana = {
      amount: acc.amount,
      colours: acc.colours,
      sick: acc.tapsCreature && !profile.haste,
      once: acc.once || acc.noUntap,
    };
  }
  if (acc.rampLands) profile.rampLands = acc.rampLands;
  if (acc.onCast > 0 || acc.perTurn > 0) profile.draw = { onCast: acc.onCast, perTurn: acc.perTurn };
  if (acc.extraLandDrops > 0) profile.extraLandDrops = acc.extraLandDrops;
  if (acc.tutor) profile.tutor = acc.tutor;
  return profile;
}

function hasBehaviour(p: Omit<CardProfile, "unmodelled" | "source">): boolean {
  return (
    p.land !== undefined ||
    p.mana !== undefined ||
    p.rampLands !== undefined ||
    p.draw !== undefined ||
    (p.extraLandDrops ?? 0) > 0 ||
    p.tutor !== undefined
  );
}

function captures(family: "ramp" | "draw" | "tutor", p: Omit<CardProfile, "unmodelled" | "source">): boolean {
  if (family === "ramp")
    return (
      p.land !== undefined || p.mana !== undefined || p.rampLands !== undefined || (p.extraLandDrops ?? 0) > 0
    );
  if (family === "draw") return p.draw !== undefined && p.draw.onCast + p.draw.perTurn > 0;
  return p.tutor !== undefined || p.rampLands !== undefined || p.land?.fetch !== undefined;
}

/** Roles the profile does not capture: uncaptured modelled roles by family, every other role by name. */
function unmodelledRoles(p: Omit<CardProfile, "unmodelled" | "source">, tags: readonly string[]): string[] {
  const out = new Set<string>();
  for (const tag of tags) {
    const family = ROLE_FAMILY[tag];
    if (family === undefined) out.add(tag);
    else if (!captures(family, p)) out.add(family);
  }
  return [...out].sort();
}

/**
 * The simulator's view of one card. `identity` is the deck's colour identity, `tags` the card's Tagger roles
 * (roles.json), `models` the hand models (default `HAND_MODELS`), which take precedence over the text.
 */
export function profileCard(
  card: CompactCard,
  identity: ColourMask,
  tags: readonly string[],
  models: Readonly<Record<string, CardModel>> = HAND_MODELS,
): CardProfile {
  const text = textFields(card, identity);
  const model = models[card.oid];
  if (model === undefined) {
    return { ...text, source: hasBehaviour(text) ? "text" : "none", unmodelled: unmodelledRoles(text, tags) };
  }
  const { note: _note, unmodelled, ...fields } = model;
  const merged = { ...text, ...fields };
  return {
    ...merged,
    source: "model",
    unmodelled: unmodelled ? [...unmodelled] : unmodelledRoles(merged, tags),
  };
}
