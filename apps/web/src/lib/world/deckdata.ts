import type { ProtoCard, ProtoData } from "./cards";

/**
 * What is in a deck, for the open deck's table and its panel (cards, breakdown, guide, stats). Everything here is
 * SAMPLE data made from the sample card pool: the lists are picked by rule of thumb, the roles are guessed from the
 * type line and the rules text, and the Lab results are invented. The real lists come from the owner's decks, the
 * real roles from Scryfall's tags (packages/data), the real results from the simulations. No drawing code in here.
 */

export type CategoryId =
  | "commander"
  | "creatures"
  | "ramp"
  | "draw"
  | "removal"
  | "wipes"
  | "tutors"
  | "utility"
  | "lands";

export interface Category {
  id: CategoryId;
  /** As the interface names it (sentence case), and a shorter name for where there is no room for it. */
  name: string;
  short: string;
  /** Its mark, an Elder Futhark rune chosen for its meaning: the rune's place in fx.ts, and its name. */
  rune: number;
  runeName: string;
  /** Its tint, taken from the hall's elements: as a CSS colour and as red, green, blue from 0 to 1. */
  css: string;
  rgb: [number, number, number];
}

const tint = (css: string): [number, number, number] => [
  Number.parseInt(css.slice(1, 3), 16) / 255,
  Number.parseInt(css.slice(3, 5), 16) / 255,
  Number.parseInt(css.slice(5, 7), 16) / 255,
];
const category = (
  id: CategoryId,
  name: string,
  rune: number,
  runeName: string,
  css: string,
  short = name,
): Category => ({
  id,
  name,
  short,
  rune,
  runeName,
  css,
  rgb: tint(css),
});

/** The categories, in the order they are listed and laid out. */
export const CATEGORIES: readonly Category[] = [
  category("commander", "Commander", 16, "Tiwaz, the leader", "#f6d7a0"),
  category("creatures", "Creatures", 19, "Mannaz, the people", "#63c07a"),
  category("ramp", "Ramp", 0, "Fehu, wealth", "#e8b56a"),
  category("draw", "Card advantage", 3, "Ansuz, knowledge", "#5f96ea", "Draw"),
  category("removal", "Removal", 2, "Thurisaz, the thorn", "#e2583e"),
  category("wipes", "Board wipes", 8, "Hagalaz, the hailstorm", "#efe3c2", "Wipes"),
  category("tutors", "Tutors and combo", 5, "Kenaz, the torch", "#9d70d8", "Tutors"),
  category("utility", "Utility", 6, "Gebo, the gift", "#93a0b8"),
  category("lands", "Lands", 23, "Othala, the homeland", "#b98f5c"),
];
export const categoryOf = (id: CategoryId): Category =>
  CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

export interface DeckCard {
  card: ProtoCard;
  /** Its place in the sample pool (ProtoData.cards), or -1 for a card that is not in it (a basic land). */
  pool: number;
  /** How many copies: 1, except for basic lands. */
  qty: number;
  category: CategoryId;
  /** Mana value, from the mana cost (X counts as 0; a split or double-faced card counts its front). */
  mv: number;
  /** Colour identity, as in the pool: letters of WUBRG, empty for colourless. */
  colours: string;
  /** The card type it is sorted under in a breakdown by type. */
  type: CardType;
  land: boolean;
  basic: boolean;
  /** EUR for one copy. A SAMPLE price: the pool's own where it has one, else made up from how much the card is played. */
  price: number;
}

export const CARD_TYPES = [
  "Creature",
  "Planeswalker",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Battle",
  "Land",
] as const;
export type CardType = (typeof CARD_TYPES)[number];

export interface DeckCategory {
  id: CategoryId;
  name: string;
  /** Cards counted with their copies. */
  count: number;
  cards: DeckCard[];
}

/** One column of the mana curve: the spells of one mana value (lands are not on the curve). */
export interface CurveColumn {
  /** 0 to 7; 7 stands for seven or more. */
  mv: number;
  label: string;
  count: number;
  /** In the order of CATEGORIES, then by how much each card is played. */
  cards: DeckCard[];
  byCategory: Partial<Record<CategoryId, number>>;
}

/** What the Lab found when the deck was played against itself and in pods. SAMPLE numbers. */
export interface DeckSim {
  games: number;
  medianKillTurn: number;
  /** Share of goldfish games won by turn 8, 0 to 1. */
  killByTurn8: number;
  /** Share of four-player pod games won, 0 to 1 (0.25 is par). */
  podWinRate: number;
  /** Share of games that began with a mulligan, 0 to 1. */
  mulliganRate: number;
  /** Share of pod games won when this deck went first, 0 to 1. */
  firstPlayerWinRate: number;
  /** The kill turn's distribution: the share of games that ended on each turn, from `firstTurn` on. */
  firstTurn: number;
  killTurns: number[];
  /** When it was run, as an ISO date. */
  ran: string;
}

export interface Deck {
  id: string;
  /** The deck's name: what its box's plate and its panel say. */
  title: string;
  commander: DeckCard;
  /** The other 99, basic lands as one entry for each kind (see `qty`). */
  cards: DeckCard[];
  /** Every category that has cards, the commander's first. */
  categories: DeckCategory[];
  curve: CurveColumn[];
  counts: { cards: number; lands: number; basics: number; spells: number; creatures: number };
  /** Cards of each type, commander included. */
  types: Record<CardType, number>;
  /** Coloured mana symbols in the costs of the deck, by colour. */
  pips: Record<"W" | "U" | "B" | "R" | "G", number>;
  /** Average mana value of the spells (lands left out). */
  averageMv: number;
  /** EUR for the whole deck. A SAMPLE value (see DeckCard.price). */
  value: number;
  /** The Lab's results, or null for a deck that has not been simulated. */
  simulated: DeckSim | null;
}

/** How many cards of a role a deck wants: at least `min`, and for lands no more than `max`. */
export interface RoleTarget {
  id: CategoryId;
  min: number;
  max?: number;
}
/**
 * SAMPLE targets, the usual rules of thumb for a hundred-card deck. The real ones come from the deck builder (role
 * targets by commander and budget, PLAN.md F5).
 */
export const ROLE_TARGETS: readonly RoleTarget[] = [
  { id: "ramp", min: 10 },
  { id: "draw", min: 10 },
  { id: "removal", min: 8 },
  { id: "wipes", min: 3 },
  { id: "tutors", min: 4 },
  { id: "lands", min: 36, max: 37 },
];

export type RoleState = "ok" | "near" | "short";
export interface RoleHealth {
  id: CategoryId;
  name: string;
  css: string;
  count: number;
  /** The target in words ("10+", "36 to 37"), how the count stands to it, and that in words ("On target", "2 short"). */
  target: string;
  state: RoleState;
  status: string;
  /** For the meter, each from 0 to 1 of its length: the count, and where the target begins and ends. */
  fill: number;
  from: number;
  to: number;
}

/** How a count stands to its target: on it, one or two cards away, or further. */
export function roleHealth(id: CategoryId, count: number, target: RoleTarget): RoleHealth {
  const cat = categoryOf(id);
  const max = target.max ?? Number.POSITIVE_INFINITY;
  const short = Math.max(0, target.min - count);
  const over = Math.max(0, count - max);
  const off = short + over;
  const top = Math.max(1, count, target.max ?? target.min) * 1.25;
  return {
    id,
    name: cat.name,
    css: cat.css,
    count,
    target: target.max ? `${target.min} to ${target.max}` : `${target.min}+`,
    state: off === 0 ? "ok" : off <= 2 ? "near" : "short",
    status: off === 0 ? "On target" : short ? `${short} short` : `${over} over`,
    fill: count / top,
    from: target.min / top,
    to: target.max ? target.max / top : 1,
  };
}

const TYPE_LOOK: Record<CardType, [string, string]> = {
  Creature: ["Creature cards", "#63c07a"],
  Planeswalker: ["Planeswalkers", "#f6d7a0"],
  Instant: ["Instants", "#5f96ea"],
  Sorcery: ["Sorceries", "#e2583e"],
  Artifact: ["Artifacts", "#93a0b8"],
  Enchantment: ["Enchantments", "#9d70d8"],
  Battle: ["Battles", "#efe3c2"],
  Land: ["Lands", "#b98f5c"],
};
export const COLOUR_NAMES: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};

/** The deck at a glance, as the panel's Breakdown tab draws it. Made once for a deck, not each frame. */
export interface DeckBreakdown {
  /** The curve's columns; each column's parts are its categories, in the order of CATEGORIES. */
  curve: {
    mv: number;
    label: string;
    count: number;
    parts: { id: CategoryId; name: string; css: string; n: number }[];
  }[];
  /** The tallest column (at least 1), and the categories the curve has, for its legend. */
  curveMax: number;
  legend: { id: CategoryId; name: string; css: string }[];
  lands: { count: number; basics: number; nonbasic: number };
  /** The card types the deck has, commander included. */
  types: { type: CardType; name: string; css: string; count: number }[];
  /**
   * Each colour of the deck's identity: the mana symbols of that colour in its costs, the lands that make it, and both
   * as shares (0 to 1) of all the deck's coloured symbols and of all its colour sources. Empty for a colourless deck.
   */
  colours: {
    k: string;
    name: string;
    pips: number;
    sources: number;
    pipShare: number;
    sourceShare: number;
  }[];
  roles: RoleHealth[];
  averageMv: number;
  value: number;
  cards: number;
}

/** The colours a land makes, of those the deck may use. SAMPLE reading of the rules text. */
function landColours(c: ProtoCard, identity: string): string {
  const x = c.x;
  if (/mana of any (one )?(color|type)|mana in any combination|commander's color identity/i.test(x))
    return identity;
  let made = "";
  for (const m of x.matchAll(/add ([^.]*)/gi))
    for (const k of identity) if (m[1].includes(`{${k}}`) && !made.includes(k)) made += k;
  return made;
}

export function breakdown(d: Deck): DeckBreakdown {
  const curve = d.curve.map((c) => ({
    mv: c.mv,
    label: c.label,
    count: c.count,
    parts: CATEGORIES.filter((cat) => c.byCategory[cat.id]).map((cat) => ({
      id: cat.id,
      name: cat.name,
      css: cat.css,
      n: c.byCategory[cat.id] ?? 0,
    })),
  }));
  const identity = d.commander.colours;
  const sources: Record<string, number> = {};
  for (const c of d.cards)
    if (c.land) for (const k of landColours(c.card, identity)) sources[k] = (sources[k] ?? 0) + c.qty;
  const pipSum = [...identity].reduce((n, k) => n + d.pips[k as keyof Deck["pips"]], 0);
  const sourceSum = [...identity].reduce((n, k) => n + (sources[k] ?? 0), 0);
  const countOf = (id: CategoryId) => d.categories.find((c) => c.id === id)?.count ?? 0;
  return {
    curve,
    curveMax: Math.max(1, ...curve.map((c) => c.count)),
    legend: CATEGORIES.filter((cat) => curve.some((c) => c.parts.some((p) => p.id === cat.id))).map(
      (cat) => ({
        id: cat.id,
        name: cat.name,
        css: cat.css,
      }),
    ),
    lands: { count: d.counts.lands, basics: d.counts.basics, nonbasic: d.counts.lands - d.counts.basics },
    types: CARD_TYPES.filter((t) => d.types[t] > 0).map((t) => ({
      type: t,
      name: TYPE_LOOK[t][0],
      css: TYPE_LOOK[t][1],
      count: d.types[t],
    })),
    colours: [...identity].map((k) => {
      const pips = d.pips[k as keyof Deck["pips"]];
      const made = sources[k] ?? 0;
      return {
        k: k.toLowerCase(),
        name: COLOUR_NAMES[k] ?? k,
        pips,
        sources: made,
        pipShare: pipSum ? pips / pipSum : 0,
        sourceShare: sourceSum ? made / sourceSum : 0,
      };
    }),
    roles: ROLE_TARGETS.map((t) => roleHealth(t.id, countOf(t.id), t)),
    averageMv: d.averageMv,
    value: d.value,
    cards: d.counts.cards,
  };
}

/** What the panel calls a deck, and what its box's plate says: a player's own deck name replaces this one string. */
export function deckTitle(card: ProtoCard): string {
  return `${card.n.split(",")[0]} deck`;
}

export function manaValue(mc: string): number {
  let n = 0;
  for (const m of mc.split(" // ")[0].matchAll(/\{([^}]+)\}/g)) {
    const s = m[1];
    if (/^\d+$/.test(s)) n += Number(s);
    else if (s !== "X" && s !== "Y") n += 1;
  }
  return n;
}

const front = (t: string) => t.split(" // ")[0];
const isLand = (c: ProtoCard) => /\bLand\b/.test(front(c.t)) && !/Creature/.test(front(c.t));
const typeOf = (c: ProtoCard): CardType => {
  const t = front(c.t);
  if (isLand(c)) return "Land";
  return CARD_TYPES.find((k) => t.includes(k)) ?? "Artifact";
};

/**
 * SAMPLE heuristics: a card's role guessed from its type line and rules text. Good enough to fill the table with
 * believable groups; wrong for many cards. The real roles come from Scryfall's tags (otags) in packages/data.
 */
export function guessCategory(c: ProtoCard): CategoryId {
  if (isLand(c)) return "lands";
  // a double-faced card is read by its front face: a spell that is a land on its back is not mana
  // (reminder text left out: "Treasure" explains itself in brackets, and says "Add one mana")
  const x = c.x
    .split("\n//\n")[0]
    .replace(/\([^)]*\)/g, "")
    .toLowerCase();
  const creature = /Creature/.test(front(c.t));
  // what it draws for you: "an opponent draws a card" (Smothering Tithe) is not a card for you
  const own = x.replace(/\b(an opponent|each opponent|target opponent|that player)\b[^.,]*?\bdraws?\b/g, "");
  // an instant or a sorcery does its work when it is cast; a permanent, only through its own triggers and abilities
  const spell = /\b(Instant|Sorcery)\b/.test(front(c.t));
  if (
    /(destroy|exile) all |(all|each) creatures? gets? -|damage (equal to [^.]*)?to each (other )?creature|each (player|opponent) sacrifices (all|every)/.test(
      x,
    )
  )
    return "wipes";
  if (/search your library for (a|up to \w+) (basic )?(land|forest|plains|island|swamp|mountain)/.test(x))
    return "ramp";
  if (/search your library/.test(x)) return "tutors";
  // a target you do not control: "exile target creature you control" is a blink, not removal
  const hits =
    /(destroy|exile|counter) target(?![^.]*\byou control)|shuffles? it into (its owner's|their) library/;
  const burns = /damage to (any )?target|target (creature|player|opponent) .*sacrifices/;
  const bounce = /return target [^.]*to its owner's hand/;
  if (!creature && spell && (hits.test(x) || burns.test(x) || bounce.test(x))) return "removal";
  if (
    !creature &&
    !spell &&
    // a permanent: a trigger when it enters or attacks, or an ability with a cost before the colon
    (/\b(enters|attacks)\b[^.]*(destroy|exile) target(?![^.]*\byou control)/.test(x) ||
      /\{[^}]+\}[^.]*: [^.]*(destroy|exile) target(?![^.]*\byou control)|(\{t\}|sacrifice a creature): [^.]*damage to (any )?target/.test(
        x,
      ))
  )
    return "removal";
  if (
    /adds? (an additional )?\{|adds? (one|two|three|x) mana|adds? an additional|additional land|put (a|that|up to \w+) land cards? .*onto the battlefield/.test(
      x,
    ) ||
    (/treasure token/.test(x) && !(!creature && /draws? (a|two|three|four|x|\w+) cards?/.test(own)))
  )
    return "ramp";
  if (!creature && /draws? (a|two|three|four|x|that many|\w+) cards?|draw cards/.test(own)) return "draw";
  if (creature && /whenever .* draw (a|two) cards?|: draw (a|two) cards?/.test(x)) return "draw";
  if (creature && /(destroy|exile) target(?![^.]*\byou control)/.test(x)) return "removal";
  if (creature) return "creatures";
  return "utility";
}

/** The five basic lands and Wastes, as Scryfall serves them (not in the sample pool, which has no basics). */
const BASICS: Record<string, ProtoCard> = {
  W: basic("Plains", "W", "0/9/09ac862f-0a51-44dd-b86f-9412b8218b13.jpg?1791578423"),
  U: basic("Island", "U", "1/3/1335d293-3dd2-4f13-bd2c-22181f4528ee.jpg?1791578424"),
  B: basic("Swamp", "B", "b/2/b233b117-9369-45c1-80c5-cc857386b6be.jpg?1791578437"),
  R: basic("Mountain", "R", "8/5/85177bd7-6c50-48da-b692-ae5fe7bd357c.jpg?1791578439"),
  G: basic("Forest", "G", "2/e/2e781bfd-f8cb-4d20-b977-4359f3a21311.jpg?1791578317"),
  C: basic("Wastes", "", "b/a/baf8f4f2-9f25-4cd2-8d78-1041e134aeac.jpg?1783906001"),
};
function basic(name: string, colour: string, path: string): ProtoCard {
  return {
    n: name,
    mc: "",
    t: name === "Wastes" ? "Basic Land" : `Basic Land — ${name}`,
    ci: colour,
    e: 0.1,
    r: 0,
    x: `({T}: Add {${colour || "C"}}.)`,
    img: `https://cards.scryfall.io/normal/front/${path}`,
  };
}

/** A SAMPLE price in EUR: the pool's own, or one made up from the card's rank (much played cards cost more). */
const samplePrice = (c: ProtoCard): number => c.e ?? Math.max(0.1, Math.round(4000 / (c.r + 40)) / 10);

const entry = (card: ProtoCard, pool: number, qty = 1, category = guessCategory(card)): DeckCard => ({
  card,
  pool,
  qty,
  category,
  mv: manaValue(card.mc),
  colours: card.ci,
  type: typeOf(card),
  land: isLand(card),
  basic: pool < 0,
  price: samplePrice(card),
});

/** How many cards of each role a sample deck takes, where the pool has them; 34 lands in all, basics filling up. */
const QUOTA: [CategoryId, number][] = [
  ["ramp", 10],
  ["draw", 9],
  ["removal", 9],
  ["wipes", 3],
  ["tutors", 4],
  ["creatures", 22],
  ["utility", 6],
];
const LANDS = 34;
const NONBASIC = 14;

/** The Lab's sample results: the same kill turns its chart shows ("median 7, 64% by turn 8"). */
export const LAB_SAMPLE: DeckSim = {
  games: 1000,
  medianKillTurn: 7,
  killByTurn8: 0.64,
  podWinRate: 0.27,
  mulliganRate: 0.18,
  firstPlayerWinRate: 0.31,
  firstTurn: 3,
  killTurns: [0.01, 0.04, 0.09, 0.16, 0.2, 0.14, 0.12, 0.09, 0.07, 0.04, 0.03, 0.01],
  ran: "2026-12-10",
};
const SLOWER_SAMPLE: DeckSim = {
  games: 400,
  medianKillTurn: 9,
  killByTurn8: 0.38,
  podWinRate: 0.22,
  mulliganRate: 0.24,
  firstPlayerWinRate: 0.25,
  firstTurn: 4,
  killTurns: [0.01, 0.03, 0.07, 0.11, 0.16, 0.19, 0.15, 0.11, 0.08, 0.05, 0.03, 0.01],
  ran: "2026-12-04",
};

function seeded(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A SAMPLE deck for a commander: about a hundred cards of the pool that fit its colour identity, picked by role and by
 * how much they are played (the same deck every time for the same commander and `index`), basic lands for the rest.
 * `index` is the deck's place among the decks: the first has Lab results, the third older ones, the others none.
 */
export function sampleDeck(commander: ProtoCard, data: ProtoData, index: number): Deck {
  const rnd = seeded(101 + index * 7919);
  const fits = (c: ProtoCard) => [...c.ci].every((k) => commander.ci.includes(k));
  const candidates = data.cards
    .map((card, pool) => ({ card, pool }))
    .filter(({ card }) => card.n !== commander.n && fits(card))
    // most played first, the deck's own colours before colourless staples, and a little chance so decks differ
    .map((c) => ({ ...c, key: c.card.r * (c.card.ci ? 0.55 : 1) * (0.6 + rnd() * 0.8) }))
    .sort((a, b) => a.key - b.key);
  const picked: DeckCard[] = [];
  const taken = new Set<number>();
  const take = (id: CategoryId, n: number) => {
    for (const c of candidates) {
      if (n <= 0) return;
      if (taken.has(c.pool) || guessCategory(c.card) !== id) continue;
      taken.add(c.pool);
      picked.push(entry(c.card, c.pool));
      n--;
    }
  };
  for (const [id, n] of QUOTA) take(id, n);
  take("lands", NONBASIC);
  const spells = () => picked.filter((c) => !c.land).length;
  // a role the pool is short of leaves room: shared out among the roles, one card at a time
  for (let round = 0; round < 40 && spells() < 99 - LANDS; round++)
    for (const id of ["creatures", "utility", "ramp", "draw", "removal", "tutors", "wipes"] as const)
      if (spells() < 99 - LANDS) take(id, 1);
  // basic lands make up the hundred, shared out among the commander's colours
  const kinds = commander.ci ? [...commander.ci] : ["C"];
  const left = 99 - picked.length;
  kinds.forEach((k, i) => {
    const qty = Math.floor(left / kinds.length) + (i < left % kinds.length ? 1 : 0);
    if (qty > 0) picked.push(entry(BASICS[k], -1, qty, "lands"));
  });
  const pool = data.cards.findIndex((c) => c.n === commander.n);
  const head = entry(commander, pool, 1, "commander");
  const all = [head, ...picked];
  const order = (a: DeckCard, b: DeckCard) =>
    Number(a.basic) - Number(b.basic) || a.mv - b.mv || a.card.r - b.card.r;
  const categories: DeckCategory[] = CATEGORIES.map((cat) => {
    const cards = all.filter((c) => c.category === cat.id).sort(order);
    return { id: cat.id, name: cat.name, count: cards.reduce((n, c) => n + c.qty, 0), cards };
  }).filter((c) => c.count > 0);
  const rankOf = (id: CategoryId) => CATEGORIES.findIndex((c) => c.id === id);
  const curve: CurveColumn[] = Array.from({ length: 8 }, (_, mv) => {
    const cards = all
      .filter((c) => !c.land && Math.min(7, c.mv) === mv)
      .sort((a, b) => rankOf(a.category) - rankOf(b.category) || a.card.r - b.card.r);
    const byCategory: Partial<Record<CategoryId, number>> = {};
    for (const c of cards) byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
    return { mv, label: mv === 7 ? "7+" : String(mv), count: cards.length, cards, byCategory };
  });
  const types = Object.fromEntries(CARD_TYPES.map((t) => [t, 0])) as Record<CardType, number>;
  const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let lands = 0,
    basics = 0,
    mvSum = 0,
    value = 0;
  for (const c of all) {
    types[c.type] += c.qty;
    value += c.price * c.qty;
    if (c.land) lands += c.qty;
    else mvSum += c.mv;
    if (c.basic) basics += c.qty;
    for (const m of c.card.mc.matchAll(/\{([^}]+)\}/g))
      for (const k of "WUBRG") if (m[1].includes(k)) pips[k as keyof typeof pips]++;
  }
  const count = all.reduce((n, c) => n + c.qty, 0);
  return {
    id: `sample-${index}`,
    title: deckTitle(commander),
    commander: head,
    cards: picked,
    categories,
    curve,
    counts: { cards: count, lands, basics, spells: count - lands, creatures: types.Creature },
    types,
    pips,
    averageMv: Math.round((mvSum / Math.max(1, count - lands)) * 100) / 100,
    value: Math.round(value * 100) / 100,
    simulated: index === 0 ? LAB_SAMPLE : index === 2 ? SLOWER_SAMPLE : null,
  };
}
