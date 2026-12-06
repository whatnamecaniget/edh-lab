/**
 * Card profiles for the goldfish simulator (F7): `profileCard` turns one CompactCard into a `CardProfile`.
 *
 * Behaviour comes from, in order of precedence:
 *  1. a hand model (`HAND_MODELS`, models.ts), whose fields replace the text fields;
 *  2. Oracle-text patterns (the `PATTERNS` table below), read from the front face with reminder text removed;
 *  3. nothing: Tagger roles never invent behaviour. A role the profile does not capture is listed in
 *     `unmodelled` so the UI can say what the simulation ignores.
 * A wrong profile is worse than a missing one: when a text pattern is not sure (restricted mana, "for each"
 * mana, qualified tutors, bounce lands…), the behaviour is left out and the role is flagged in `unmodelled`.
 *
 * Faces: only the front face is read (CR 712.8: a double-faced card is cast front face up). So a modal DFC
 * with a spell front and a land back is a spell, a DFC with a land front is that land, and transform back
 * faces are ignored. Split, adventure and flip cards are read as their first half, like `parseManaCost`.
 *
 * Conventions the engine (T-055) relies on:
 *  - `land.fetch`: 0 = any basic land card, else the mask of basic land types it can find (Polluted Delta
 *    U|B, which also finds duals with those types). A fetch land has `colours` 0 and `amount` 0 and its
 *    `tapped` is the fetched land's state, or "always" when the fetch land itself enters tapped.
 *  - `land.tapped: "unless"` (check, battle, slow, fast, snarl, threshold, crowd lands; CR 614.1c, 614.1d)
 *    always carries exactly one condition, which the engine evaluates when the land is played:
 *    `otherLands: [min, max]`, untapped iff the number of OTHER lands you control as it enters is in
 *    [min, max] (max 99 = no upper bound), or `opponentsMin`, untapped iff `opts.opponents` >= it. A land
 *    with `tapped: "unless"` and neither field never comes out of the text model (hand models must keep the
 *    same rule). Conditions are read by the `UNTAPPED_IF` table, which states its approximations; a
 *    condition it does not know is "always" tapped.
 *  - A land creature (Dryad Arbor) is summoning sick (CR 302.6): `tapped: "always"`, the same for its mana.
 *  - `mana.sick` applies to any nonland source, not just creatures: a mana creature without haste
 *    (CR 302.6), a rock that enters tapped (CR 614.1d), Smothering Tithe's first Treasure. A sick source
 *    gives no mana the turn it enters.
 *  - Colour masks are resolved at profile time: "any colour" means any colour of the deck identity (W|U|B|R|G
 *    in a colourless deck); commander-identity mana in a colourless deck makes nothing (CR 106.5).
 *  - `amount` n with a colour mask means n mana per activation, each of them any one type of the mask, chosen
 *    independently: the reading of the T-052 payment solver (mana.ts). Exact for Sol Ring ({C}{C}), a
 *    Talisman, Relic of Sauron ("two mana in any combination of {U}, {B}, and/or {R}"). Approximation, slightly
 *    overstated: n mana "of any one color" (Gilded Lotus, Coveted Jewel, Zaxara) is stored the same way, and
 *    so are sources with several fixed symbols (Timeless Lotus {W}{U}{B}{R}{G}, Nantuko Elder {C}{G}), so
 *    they can pay any mix of their types (Nantuko Elder pays {G}{G}).
 *  - A nonland card with an empty mana cost (suspend cards, Lotus Bloom) gets no behaviour and is flagged
 *    `no-mana-cost`: the engine must never cast a nonland card whose `mc` is empty (CR 118.6: no mana cost is
 *    an unpayable cost).
 *
 * Goldfish assumptions (no opponents act): "a colour an opponent's land / a basic land you control could
 * produce" means any identity colour; shock lands are paid for with life and enter untapped; a "chosen colour"
 * is the first identity colour (WUBRG order) the card does not already make; a free self-sacrifice land
 * search (Sakura-Tribe Elder) is used when the card resolves; a card with a repeatable and a sacrifice mana
 * ability (Crystal Vein) is profiled by its repeatable ability only; bounce and sacrifice-on-entry lands
 * (Karoo lands, Lotus Field) are profiled as one mana of their colours (their net gain per land drop, the
 * less-wrong option: an extra land's worth of mana is never assumed) and flagged `ramp`.
 */
import type { CompactCard } from "../card.ts";
import { parseTypeLine, rulesLines } from "../card-helpers.ts";
import { parseManaCost } from "./cost.ts";
import { type CardModel, HAND_MODELS } from "./models.ts";
import {
  CARD_TYPE,
  type CardKind,
  type CardProfile,
  type CardTypeMask,
  type ColourMask,
  MANA,
} from "./types.ts";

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
  "Mana that can only be spent on some spells, and mana that scales with the board, is ignored.",
  "Lands that enter tapped unless a condition holds check only your other lands or the number of opponents.",
  "A source that makes several fixed mana, like {R}{G}, may pay any mix of them, like {R}{R}.",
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
/** Card types a tutor description may name (CR 205.2a), as mask bits. */
const TUTOR_TYPES: Readonly<Record<string, CardTypeMask>> = {
  creature: CARD_TYPE.creature,
  artifact: CARD_TYPE.artifact,
  enchantment: CARD_TYPE.enchantment,
  instant: CARD_TYPE.instant,
  sorcery: CARD_TYPE.sorcery,
  planeswalker: CARD_TYPE.planeswalker,
};
/** The card types of a type line (CR 205.2a), as mask bits; kindred is not tracked. */
const TYPE_BITS: Readonly<Record<string, CardTypeMask>> = {
  Artifact: CARD_TYPE.artifact,
  Creature: CARD_TYPE.creature,
  Enchantment: CARD_TYPE.enchantment,
  Instant: CARD_TYPE.instant,
  Land: CARD_TYPE.land,
  Planeswalker: CARD_TYPE.planeswalker,
  Sorcery: CARD_TYPE.sorcery,
  Battle: CARD_TYPE.battle,
};

type Tapped = "never" | "always" | "unless";

/** The condition a `tapped: "unless"` land carries (see `CardProfile.land`). */
type UntappedIf = { otherLands: [number, number] } | { opponentsMin: number };

/** One mana ability (or ritual / Treasure effect) as read from the text. */
interface ManaAbility {
  colours: ColourMask;
  amount: number;
  /** Single use: sacrifices the card, a ritual or a Treasure. */
  once: boolean;
  /** Has {T} in its cost (a creature's such ability is summoning sick, CR 302.6). */
  taps: boolean;
  /** Makes "one mana of the chosen color". */
  chosen: boolean;
  /** Creates Treasure tokens (CR 111.10a): mana that outlasts the phase, not an "Add" effect. */
  treasure?: boolean;
}

/** Everything the patterns collect while reading one card's lines. */
interface Acc {
  readonly identity: ColourMask;
  readonly kind: CardKind;
  abilities: ManaAbility[];
  /** An "Add" effect was found but not modelled (restricted, "for each", unusual cost or wording). */
  skippedMana: boolean;
  /** A nonland permanent that enters tapped. */
  entersTapped: boolean;
  noUntap: boolean;
  /** Returns or sacrifices lands on entering (Karoo lands, Lotus Field, Khalni Gem). */
  bounce: boolean;
  tapped: Tapped;
  /** Set exactly when `tapped` is "unless". */
  untappedIf: UntappedIf | undefined;
  fetch: ColourMask | undefined;
  fetchTapped: boolean;
  rampLands: CardProfile["rampLands"];
  onCast: number;
  /** Cards discarded as an additional cost to cast the spell. */
  discardCost: number;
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
const ENTERS_TAPPED = `enters (?:the battlefield )?tapped`;
/** Text before an effect that makes it a triggered or activated ability rather than the spell's effect. */
const TRIGGER_OR_COST = /\b(?:When|Whenever|At the beginning|For each|If)\b|:/i;
/**
 * Mana that can only be spent on some things (CR 106.6), or a mana ability with an activation restriction
 * such as "Activate only if you control …" or "Activate only once each turn" (CR 602.5b).
 */
const RESTRICTED = /Spend this mana only|Activate only|can't be spent|only to cast/i;
const THEN_DISCARD = new RegExp(`^\\s*Then (?:if [^,]*, )?(?:discard|put) (${NUM}) cards?`, "i");
const DRAW_NOT_PLAIN = /\bIf\b|instead|—|[Dd]iscard/;
/**
 * Lines that are never read: modes of a modal spell ("• Draw a card.", a choice, not an effect), and every
 * line of a spell with "As an additional cost to cast this spell, sacrifice …" (Natural Order, Village Rites:
 * the engine cannot pay a sacrifice, so the effect is not modelled).
 */
const MODE_LINE = /^•/;
const SACRIFICE_COST = /As an additional cost to cast this spell, sacrifice/i;

/** `otherLands` upper bound for "no upper bound" (a number, not Infinity, so profiles stay JSON-safe). */
const ANY_LANDS = 99;
const BASIC = "Plains|Island|Swamp|Mountain|Forest";
const BASICS = "Plains|Islands|Swamps|Mountains|Forests";

/**
 * Conditions of "enters tapped unless …", "If you don't, this land enters tapped" and "If …, this land enters
 * tapped" lands (CR 614.1c, 614.1d), tested in order against the line; the first match wins and returns the
 * condition under which the land enters untapped, or null for one a goldfish never meets.
 * The engine counts only your other lands, so the land conditions are approximated by that count: "a
 * Plains or an Island" or "a basic land" is one other land, a basic land card in hand (snarls) too, and
 * "three or more other Islands" or "two or more basic lands" is that many other lands.
 * A condition not listed (a legendary creature, a planeswalker, a Mount or Vehicle, an Equipment, a creature
 * type in hand or play, a player at 13 or less life) is not tracked: the land is always tapped, the
 * conservative reading.
 */
const UNTAPPED_IF: readonly { re: RegExp; untapped: (m: RegExpExecArray) => UntappedIf | null }[] = [
  // Check lands and Castles: "unless you control a Plains or an Island.", "unless you control a Forest.",
  // "unless you control a basic land.": one other land.
  {
    re: new RegExp(
      `unless you control (?:a|an) (?:${BASIC}|basic land)(?: or (?:a|an) (?:${BASIC}))?\\.`,
      "i",
    ),
    untapped: () => ({ otherLands: [1, ANY_LANDS] }),
  },
  // Snarls: "you may reveal a Mountain or Forest card from your hand. If you don't, …": one other land.
  {
    re: new RegExp(
      `you may reveal (?:a|an) (?:${BASIC})(?: or (?:a|an )?(?:${BASIC}))? card from your hand\\.`,
      "i",
    ),
    untapped: () => ({ otherLands: [1, ANY_LANDS] }),
  },
  // Battle lands "unless you control two or more basic lands.", slow lands "two or more other lands.",
  // threshold lands "three or more other Islands.": that many other lands.
  {
    re: new RegExp(`unless you control (${NUM}) or more (?:other )?(?:basic )?(?:lands|${BASICS})\\.`, "i"),
    untapped: (m) => ({ otherLands: [count(m[1] ?? ""), ANY_LANDS] }),
  },
  // Fast lands: "unless you control two or fewer other lands.".
  {
    re: new RegExp(`unless you control (${NUM}) or fewer other lands\\.`, "i"),
    untapped: (m) => ({ otherLands: [0, count(m[1] ?? "")] }),
  },
  // Starting Town: "unless it's your first, second, or third turn of the game.": at most two other lands
  // (exact when every land drop was made and no land was ramped).
  {
    re: /unless it['’]s your first, second, or third turn of the game\./i,
    untapped: () => ({ otherLands: [0, 2] }),
  },
  // Creature lands: "If you control two or more other lands, this land enters tapped.": at most one.
  {
    re: new RegExp(`^If you control (${NUM}) or more other lands, (?:this land|~|it) ${ENTERS_TAPPED}`, "i"),
    untapped: (m) => ({ otherLands: [0, count(m[1] ?? "") - 1] }),
  },
  // Crowd lands: "unless you have two or more opponents.": the game's opponent count.
  {
    re: new RegExp(`unless you have (${NUM}) or more opponents\\.`, "i"),
    untapped: (m) => ({ opponentsMin: count(m[1] ?? "") }),
  },
  // Turbulent lands: "unless your opponents control eight or more lands.": goldfish opponents have none.
  { re: /unless your opponents control/i, untapped: () => null },
];

/** The condition under which a land with this line enters untapped; null = always tapped. */
function untappedIf(line: string): UntappedIf | null {
  for (const { re, untapped } of UNTAPPED_IF) {
    const m = re.exec(line);
    if (m) return untapped(m);
  }
  return null;
}

/**
 * The text model. Every line of the front face (reminder text removed, the card's own name and short name
 * replaced by "~") is tested against each entry, in order.
 */
const PATTERNS: readonly Pattern[] = [
  // Shock lands: "As this land enters, you may pay 2 life. If you don't, it enters tapped." Goldfish pays.
  {
    where: "land",
    key: "tapped",
    group: "tapped",
    re: new RegExp(String.raw`you may pay \d+ life\. If you don't, (?:this land|~|it) ${ENTERS_TAPPED}`, "i"),
    apply: (_m, acc) => {
      acc.tapped = "never";
    },
  },
  // Conditional lands (CR 614.1c, 614.1d): "This land enters tapped unless you control …", "If you control
  // two or more other lands, this land enters tapped.", "you may reveal a Forest or Island card from your
  // hand. If you don't, this land enters tapped." The condition comes from `UNTAPPED_IF`; none = always.
  {
    where: "land",
    key: "tapped",
    group: "tapped",
    re: new RegExp(
      `${ENTERS_TAPPED} unless|^If [^,]+, (?:this land|~|it) ${ENTERS_TAPPED}|If you don't, (?:this land|~|it) ${ENTERS_TAPPED}`,
      "i",
    ),
    apply: (m, acc) => {
      const condition = untappedIf(m.input);
      acc.tapped = condition ? "unless" : "always";
      acc.untappedIf = condition ?? undefined;
    },
  },
  // Tapped lands: "This land enters tapped.", "Hall of the Bandit Lord enters tapped." (CR 614.1d).
  {
    where: "land",
    key: "tapped",
    group: "tapped",
    re: new RegExp(String.raw`(?:\bthis land|~|\bit) ${ENTERS_TAPPED}\b`, "i"),
    apply: (_m, acc) => {
      acc.tapped = "always";
    },
  },
  // Rocks that enter tapped (Worn Powerstone, the Diamonds): the mana is sick on the turn it enters.
  {
    where: "nonland",
    key: "tapped",
    re: new RegExp(String.raw`(?:\bthis \w+|~) ${ENTERS_TAPPED}\b`, "i"),
    apply: (_m, acc) => {
      acc.entersTapped = true;
    },
  },
  // Bounce and sacrifice-on-entry lands: "When this land enters, return a land you control to its owner's
  // hand.", "sacrifice it unless you return an untapped Island", "If this land would enter, sacrifice two
  // untapped lands instead"; and rocks that cost lands, like Khalni Gem ("return two lands you control") and
  // Mox Diamond ("If this artifact would enter, you may discard a land card instead").
  {
    where: "any",
    key: "land",
    re: new RegExp(
      String.raw`When (?:this \w+|~) enters, (?:return|sacrifice) (?:${NUM}) (?:untapped )?(?:\w+ )?lands?\b|sacrifice it unless you return|If (?:this \w+|~) would enter, (?:sacrifice|you may discard a land)`,
      "i",
    ),
    apply: (_m, acc) => {
      acc.bounce = true;
    },
  },
  // Mana abilities of lands and permanents (CR 605.1a): "{T}: Add {G}.", "{1}, {T}: Add {U}{B}.", "{T},
  // Sacrifice this artifact: Add one mana of any color." Costs other than {T}, generic mana, life and
  // sacrificing the card itself are not modelled, nor is restricted mana.
  {
    where: "any",
    key: ": add ",
    re: /^([^:]+): Add ([^.]+)/,
    apply: (m, acc) => addManaAbility(acc, m[1] ?? "", m[2] ?? "", m.input),
  },
  // Fetch lands: "{T}, Pay 1 life, Sacrifice this land: Search your library for an Island or Swamp card, put
  // it onto the battlefield, then shuffle." `fetch` 0 = any basic land card (CR 701.23a).
  {
    where: "land",
    key: "search your library",
    re: /^\{T\}(?:, Pay \d+ life)?, Sacrifice (?:this land|~): Search your library for (?:a|an) ([^.]+?) card, put it onto the battlefield( tapped)?/i,
    apply: (m, acc) => {
      acc.fetch = landTypeMask(m[1] ?? "");
      acc.fetchTapped = m[2] !== undefined;
    },
  },
  // Rituals: an instant or sorcery whose line is "Add {B}{B}{B}." is single-use mana.
  {
    where: "spell",
    key: "add ",
    re: /^Add ([^.]+)/,
    apply: (m, acc) => {
      if (RESTRICTED.test(m.input)) acc.skippedMana = true;
      else addMana(acc, m[1] ?? "", 0, true, false);
    },
  },
  // Treasure: "Create a Treasure token." on a spell or as an "enters" trigger is one mana of any colour per
  // Treasure, once (CR 111.10a). Treasure from other triggers depends on opponents and is not modelled.
  {
    where: "nonland",
    key: "treasure",
    re: new RegExp(String.raw`(${ETB})?\bcreate (${NUM}) Treasure tokens?`, "i"),
    apply: (m, acc) => {
      if (acc.kind === "spell" ? TRIGGER_OR_COST.test(m.input.slice(0, m.index)) : !m[1]) return;
      if (/^ (?:if|unless|for each)\b/i.test(m.input.slice(m.index + m[0].length))) return; // conditional
      const amount = count(m[2] ?? "");
      acc.abilities.push({
        colours: anyColour(acc.identity),
        amount,
        once: true,
        taps: false,
        chosen: false,
        treasure: true,
      });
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
      String.raw`^(${ETB}|Sacrifice (?:this \w+|~): )?search your library for (?:up to )?(${NUM}) ([^.]+?) cards?, (?:reveal (?:it|them|those cards), )?put (.+?), then shuffle`,
      "i",
    ),
    apply: (m, acc) => {
      if (acc.kind !== "spell" && !m[1]) return;
      const desc = m[3] ?? "";
      if (!isLandDescription(desc)) return;
      acc.rampLands = rampPut(m[4] ?? "", count(m[2] ?? ""), landTypeMask(desc));
    },
  },
  // Tutors: "Search your library for a creature card, reveal it, then shuffle and put the card on top." Only
  // plain card types are modelled; any qualifier (colour, subtype, supertype, "with mana value X or less",
  // power…) leaves the tutor unmodelled. Two types keep the first (conservative). Land searches are ramp.
  {
    where: "nonland",
    key: "search your library",
    re: new RegExp(String.raw`^(${ETB})?search your library for (?:a|an) (.*?)\s?card\b([^.]*)`, "i"),
    apply: (m, acc) => {
      if (acc.kind !== "spell" && !m[1]) return;
      const desc = m[2] ?? "";
      const rest = m[3] ?? "";
      // Gamble, Curse-Marred Demon: a random discard may lose the card found.
      if (isLandDescription(desc) || !/^(?:,| and )/.test(rest) || /discard/i.test(rest)) return;
      const filter = tutorFilter(desc);
      const to = tutorDestination(rest);
      if (filter && to) acc.tutor = { ...filter, to };
    },
  },
  // Discard as an additional cost: "As an additional cost to cast this spell, discard a card." The discarded
  // cards are subtracted from the spell's draw (Tormenting Voice nets one card).
  {
    where: "spell",
    key: "additional cost",
    re: new RegExp(String.raw`^As an additional cost to cast this spell, discard (${NUM}) cards?\.?$`, "i"),
    apply: (m, acc) => {
      acc.discardCost += count(m[1] ?? "");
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
      // Conditional or replacement draws ("Addendum — If …, instead scry 3, then draw three cards") and wheels
      // ("Discard your hand, then draw four cards") are not modelled.
      if (DRAW_NOT_PLAIN.test(m.input.slice(0, m.index))) return;
      // "Draw two cards. Then discard a card unless you attacked this turn.": the discard is assumed.
      const then = THEN_DISCARD.exec(m.input.slice(m.index + m[0].length));
      acc.onCast += count(m[2] ?? "") - count(m[3] ?? "") - count(m[4] ?? "") - count(then?.[1] ?? "");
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

/**
 * The filter and card-type mask (CR 205.2a) of a tutor description: "" → any card; "creature" → creature;
 * "artifact or enchantment" → either type; "artifact creature" → both types at once (`maskAll`).
 * Any other word (a colour, subtype, supertype, "noncreature"…) is a qualifier: not modelled.
 */
function tutorFilter(
  desc: string,
): Pick<NonNullable<CardProfile["tutor"]>, "filter" | "mask" | "maskAll"> | undefined {
  const words = desc.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { filter: "any" };
  const [first = "", second = "", third = ""] = words;
  const a = TUTOR_TYPES[first];
  if (a === undefined) return undefined;
  if (words.length === 1) return { filter: first === "creature" ? "creature" : "any", mask: a };
  const either = words.length === 3 && second === "or";
  const b = TUTOR_TYPES[either ? third : second];
  if (b === undefined || a === b) return undefined;
  if (either) return { filter: "any", mask: a | b };
  return words.length === 2 ? { filter: "any", mask: a | b, maskAll: true } : undefined;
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
function addManaAbility(acc: Acc, cost: string, phrase: string, line: string): void {
  let generic = 0;
  let tap = false;
  let sacrifice = false;
  for (const part of cost.split(/,\s*/)) {
    const n = /^\{(\d+)\}$/.exec(part);
    if (part === "{T}") tap = true;
    else if (n) generic += Number(n[1]);
    else if (/^Pay \d+ life$/i.test(part)) continue;
    else if (/^Sacrifice (?:this \w+|~)$/i.test(part)) sacrifice = true;
    else {
      acc.skippedMana = true;
      return;
    }
  }
  if ((!tap && !sacrifice) || RESTRICTED.test(line)) {
    acc.skippedMana = true;
    return;
  }
  // Witch Engine: "Target opponent gains control of this creature" after one use.
  addMana(acc, phrase, generic, sacrifice || /gains control of/i.test(line), tap);
}

/** "one mana of any color" + a known goldfish rest; "two mana in any combination of colors". */
const ANY_COLOUR_MANA = new RegExp(
  `^(${NUM}) mana (?:of any (?:one )?colou?r|in any combination of colou?rs)( in your commander's colou?r identity| that a (?:basic )?land (?:an opponent|you) controls? could produce)?$`,
  "i",
);
/** "two mana in any combination of {U}, {B}, and/or {R}" (Relic of Sauron). */
const COMBINATION_OF = new RegExp(
  `^(${NUM}) mana in any combination of ((?:\\{[WUBRGC]\\}|,|\\s|and/or|or|and)+)$`,
  "i",
);
const SYMBOLS = /^((?:\{[WUBRGC]\})+)$/;

/** Parses an "Add …" effect into an ability on `acc`; anything not understood is skipped and noted. */
function addMana(acc: Acc, phrase: string, generic: number, once: boolean, taps: boolean): void {
  let colours = 0;
  let amount = 0;
  let chosen = false;
  const combination = COMBINATION_OF.exec(phrase);
  const alts = combination ? [] : phrase.split(/,? or |, /);
  if (combination) {
    for (const s of (combination[2] ?? "").matchAll(/\{([WUBRGC])\}/g))
      colours |= SYMBOL_MASK[s[1] ?? ""] ?? 0;
    amount = count(combination[1] ?? "");
  }
  for (const alt of alts) {
    const symbols = SYMBOLS.exec(alt);
    const any = symbols ? null : ANY_COLOUR_MANA.exec(alt);
    if (symbols) {
      const list = (symbols[1] ?? "").slice(1, -1).split("}{");
      for (const s of list) colours |= SYMBOL_MASK[s] ?? 0;
      amount = Math.max(amount, list.length);
    } else if (any) {
      colours |= /commander's/i.test(any[2] ?? "") ? acc.identity : anyColour(acc.identity);
      amount = Math.max(amount, count(any[1] ?? ""));
    } else if (/^one mana of the chosen colou?r$/i.test(alt)) {
      chosen = true;
      amount = Math.max(amount, 1);
    } else {
      // "{G} for each Elf", "X mana", "one mana of any color among …": not sure, so not modelled.
      acc.skippedMana = true;
      return;
    }
  }
  amount -= generic;
  if (amount <= 0 || (colours === 0 && !chosen)) {
    acc.skippedMana = true;
    return;
  }
  acc.abilities.push({ colours, amount, once, taps, chosen });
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

/** The card's own name and, for "Name, Title" cards, its short name: both are written "~". */
function selfNames(front: string): string[] {
  const comma = front.indexOf(", ");
  return comma > 2 ? [front, front.slice(0, comma)] : [front];
}

function selfToTilde(line: string, names: readonly string[]): string {
  let out = line;
  for (const n of names) if (n.length > 0 && out.includes(n)) out = out.split(n).join("~");
  return out;
}

function newAcc(identity: ColourMask, kind: CardKind): Acc {
  return {
    identity,
    kind,
    abilities: [],
    skippedMana: false,
    entersTapped: false,
    noUntap: false,
    bounce: false,
    tapped: "never",
    untappedIf: undefined,
    fetch: undefined,
    fetchTapped: false,
    rampLands: undefined,
    onCast: 0,
    discardCost: 0,
    perTurn: 0,
    extraLandDrops: 0,
    tutor: undefined,
  };
}

function readText(card: CompactCard, identity: ColourMask, kind: CardKind, subtypes: readonly string[]): Acc {
  const face = card.faces?.[0]; // the front face; single-faced cards use the top-level fields
  const names = selfNames(face?.name ?? card.name);
  const acc = newAcc(identity, kind);
  // CR 305.6: a land with a basic land type taps for that colour.
  if (kind === "land") {
    let colours = 0;
    for (const sub of subtypes) colours |= LAND_TYPE_MASK[sub.toLowerCase()] ?? 0;
    if (colours !== 0) acc.abilities.push({ colours, amount: 1, once: false, taps: true, chosen: false });
  }
  const text = face?.text ?? card.text;
  if (kind === "spell" && SACRIFICE_COST.test(text)) return acc;
  for (const raw of rulesLines(text)) {
    if (MODE_LINE.test(raw)) continue;
    const line = selfToTilde(raw, names);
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
  if (/sacrifice a land/i.test(text)) acc.rampLands = undefined; // Harrow: the land sacrificed is not modelled
  return acc;
}

interface ResolvedMana {
  colours: ColourMask;
  amount: number;
  once: boolean;
  taps: boolean;
  /** Every ability used creates Treasure tokens. */
  treasure: boolean;
}

/** Repeatable abilities win over single-use ones (Crystal Vein is a {C} land, not a {C}{C} one). */
function resolveMana(acc: Acc): ResolvedMana | undefined {
  const repeatable = acc.abilities.filter((a) => !a.once);
  const use = repeatable.length > 0 ? repeatable : acc.abilities;
  if (use.length === 0) return undefined;
  let colours = 0;
  let amount = 0;
  let chosen = false;
  let taps = false;
  for (const a of use) {
    colours |= a.colours;
    amount = Math.max(amount, a.amount);
    chosen ||= a.chosen;
    taps ||= a.taps;
  }
  if (chosen) colours |= chosenColour(acc.identity, colours);
  if (colours === 0) return undefined;
  const once = repeatable.length === 0 || acc.noUntap;
  return { colours, amount, once, taps, treasure: once && use.every((a) => a.treasure === true) };
}

function cardTypes(types: readonly string[]): CardTypeMask {
  let mask = 0;
  for (const t of types) mask |= TYPE_BITS[t] ?? 0;
  return mask;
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

type TextProfile = Omit<CardProfile, "unmodelled" | "source">;

/** The text profile's fields plus flags that must be listed as unmodelled whatever the tags say. */
function textProfile(card: CompactCard, identity: ColourMask): { profile: TextProfile; flags: string[] } {
  const face = card.faces?.[0];
  const typeLine = parseTypeLine(face?.type ?? card.type);
  const kind = kindOf(typeLine.types);
  const profile: TextProfile = {
    oid: card.oid,
    name: card.name,
    kind,
    cost: parseManaCost(card.mc),
    power: power(card, kind),
    haste: haste(card, kind),
    cardTypes: cardTypes(typeLine.types),
  };
  // CR 118.6: no mana cost is unpayable; suspend and similar cards are never cast from hand.
  if (kind !== "land" && card.mc.trim() === "") return { profile, flags: ["no-mana-cost"] };
  const acc = readText(card, identity, kind, typeLine.subtypes);
  const flags: string[] = [];
  const mana = resolveMana(acc);
  if (kind === "land") {
    let amount = mana?.amount ?? 0;
    if (acc.bounce && amount > 1) amount = 1;
    let tapped = acc.tapped;
    if (acc.fetch !== undefined && tapped !== "always") tapped = acc.fetchTapped ? "always" : tapped;
    // CR 302.6: a land creature (Dryad Arbor) can't tap for mana the turn it enters, like a tapped land.
    if (typeLine.types.includes("Creature") && !card.kw.includes("Haste")) tapped = "always";
    profile.land = { colours: amount > 0 ? (mana?.colours ?? 0) : 0, amount, tapped };
    if (tapped === "unless" && acc.untappedIf) Object.assign(profile.land, acc.untappedIf);
    if (acc.fetch !== undefined) profile.land.fetch = acc.fetch;
    if (acc.bounce) flags.push("ramp");
  } else if (mana && !acc.bounce) {
    profile.mana = {
      amount: mana.amount,
      colours: mana.colours,
      sick: (mana.taps && kind === "creature" && !profile.haste) || (acc.entersTapped && !mana.once),
      once: mana.once,
      ...(mana.treasure ? { treasure: true } : {}),
    };
  } else if (mana) flags.push("ramp"); // Khalni Gem: returning lands costs more than the rock gives early
  if (acc.skippedMana && !capturesRamp(profile)) flags.push("ramp");
  if (acc.rampLands) profile.rampLands = acc.rampLands;
  const onCast = Math.max(0, acc.onCast - acc.discardCost);
  if (onCast > 0 || acc.perTurn > 0) profile.draw = { onCast, perTurn: acc.perTurn };
  if (acc.extraLandDrops > 0) profile.extraLandDrops = acc.extraLandDrops;
  if (acc.tutor) profile.tutor = acc.tutor;
  return { profile, flags };
}

function hasBehaviour(p: TextProfile): boolean {
  return (
    (p.land !== undefined && (p.land.amount > 0 || p.land.fetch !== undefined)) ||
    p.mana !== undefined ||
    p.rampLands !== undefined ||
    p.draw !== undefined ||
    (p.extraLandDrops ?? 0) > 0 ||
    p.tutor !== undefined
  );
}

function capturesRamp(p: TextProfile): boolean {
  return (
    (p.land !== undefined && (p.land.amount > 0 || p.land.fetch !== undefined)) ||
    (p.mana !== undefined && p.mana.amount > 0) ||
    p.rampLands !== undefined ||
    (p.extraLandDrops ?? 0) > 0
  );
}

function captures(family: "ramp" | "draw" | "tutor", p: TextProfile): boolean {
  if (family === "ramp") return capturesRamp(p);
  if (family === "draw") return p.draw !== undefined && p.draw.onCast + p.draw.perTurn > 0;
  return p.tutor !== undefined || p.rampLands !== undefined || p.land?.fetch !== undefined;
}

/** Roles the profile does not capture: uncaptured modelled roles by family, every other role by name. */
function unmodelledRoles(p: TextProfile, tags: readonly string[], flags: readonly string[]): string[] {
  const out = new Set<string>(flags);
  for (const tag of tags) {
    const family = ROLE_FAMILY[tag];
    if (family === undefined) out.add(tag);
    else if (!captures(family, p)) out.add(family);
  }
  return [...out].sort();
}

/**
 * Simulator simplification: a hand model that taps for "any colour" (all five bits) only makes the colours of the
 * deck identity, like a text profile (`anyColour`). Harmless, because every cost in the deck is within the identity
 * (CR 903.4). Other masks are left as written. Returns a copy where it changes.
 */
function narrowAnyColour<T extends Omit<CardProfile, "unmodelled" | "source">>(
  p: T,
  identity: ColourMask,
): T {
  const narrow = (colours: ColourMask): ColourMask =>
    (colours & WUBRG) === WUBRG ? (colours & ~WUBRG) | anyColour(identity) : colours;
  let out = p;
  if (p.land && narrow(p.land.colours) !== p.land.colours)
    out = { ...out, land: { ...p.land, colours: narrow(p.land.colours) } };
  if (p.mana && narrow(p.mana.colours) !== p.mana.colours)
    out = { ...out, mana: { ...p.mana, colours: narrow(p.mana.colours) } };
  return out;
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
  const { profile, flags } = textProfile(card, identity);
  const model = models[card.oid];
  if (model === undefined) {
    const source = hasBehaviour(profile) ? "text" : "none";
    return { ...profile, source, unmodelled: unmodelledRoles(profile, tags, flags) };
  }
  const { note: _note, unmodelled, ...fields } = model;
  const merged = narrowAnyColour({ ...profile, ...fields }, identity);
  // A note-only model changes no behaviour, so the text-derived flags (ramp, no-mana-cost) still apply.
  const noteOnly = Object.keys(fields).length === 0;
  return {
    ...merged,
    source: "model",
    unmodelled: unmodelled ? [...unmodelled] : unmodelledRoles(merged, tags, noteOnly ? flags : []),
  };
}
