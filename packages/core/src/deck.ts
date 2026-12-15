/**
 * Commander deck validation (CR 903.3, 903.5, 903.5e commander deck-construction abilities, 903.11a, 702.124
 * partners, 702.139 companions) plus deck stats.
 * Uses Scryfall's `ci` for colour identity and `leg.commander` for the ban list.
 */
import type { ColourString, CompactCard } from "./card.ts";
import {
  basicLandTypeColours,
  cardFaces,
  cardRulesLines,
  copyLimit,
  frontType,
  hasType,
  isBasicLand,
  isLand,
  parseTypeLine,
} from "./card-helpers.ts";
import { computeColourIdentity, isSubsetIdentity, normaliseColours } from "./colour.ts";
import {
  canBeCommander,
  choosesColour,
  commanderColourIdentity,
  type DeckConstruction,
  deckConstruction,
  NO_DECK_CONSTRUCTION,
  singleColour,
  validateCommanderPair,
} from "./commander.ts";

export interface DeckEntry {
  card: CompactCard;
  qty: number;
}

export interface CommanderDeckInput {
  /** One commander, or two with a partner ability. Not repeated in `cards`. */
  commanders: CompactCard[];
  /** The rest of the deck (the 99, or 98 with two commanders). */
  cards: DeckEntry[];
  /** Companion, outside the 100 (CR 702.139a). */
  companion?: CompactCard;
  /**
   * Colour chosen for each commander that says "choose a color before the game begins" (CR 903.4b), by
   * commander name: "W", "U", "B", "R" or "G". It becomes part of the deck's colour identity.
   */
  chosenColours?: Record<string, string>;
  /**
   * The one extra colour the player picked for instants and sorceries under a Tolabow-style commander
   * (CR 903.5e). Without it the colour most such cards use is assumed.
   */
  chosenExtraColour?: string;
}

export type IssueCode =
  | "DECK_SIZE"
  | "INVALID_QUANTITY"
  | "SINGLETON"
  | "COLOUR_IDENTITY"
  | "BASIC_LAND_TYPE"
  | "BANNED"
  | "BANNED_AS_COMPANION"
  | "NOT_LEGAL"
  | "LEGALITY_UNKNOWN"
  | "NO_COMMANDER"
  | "TOO_MANY_COMMANDERS"
  | "INVALID_COMMANDER"
  | "INVALID_PAIR"
  | "NOT_A_COMPANION"
  | "COMPANION_CONDITION"
  | "COMPANION_UNVERIFIED"
  | "COMPANION_IN_DECK"
  | "COLOUR_CHOICE"
  | "CONSTRUCTION_UNVERIFIED";

export interface ValidationIssue {
  code: IssueCode;
  /** Comprehensive Rules number, e.g. "903.5b", when source is "cr"; otherwise a label such as "Commander banned list". */
  rule: string;
  /** "cr": rule is a Comprehensive Rules number. "list": rule names a non-CR source (the Commander banned list). */
  source: "cr" | "list";
  message: string;
  /** Names of the cards involved. */
  cards?: string[];
}

export interface DeckStats {
  /** Cards in the deck including commanders, excluding the companion. */
  total: number;
  /** Combined colour identity of the commanders. */
  colourIdentity: ColourString;
  /** Copies of cards on the Game Changers list (commanders included). */
  gameChangers: number;
  /** Land cards (front face), commanders included. */
  lands: number;
}

export interface DeckValidation {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: DeckStats;
}

export const DECK_SIZE = 100;

/** Label for issues that come from the Commander banned list, which is not Comprehensive Rules text. */
export const BANNED_LIST_LABEL = "Commander banned list";
/** Label for issues about Scryfall's Commander legality field (not legal, or no data). */
export const LEGALITY_LABEL = "Commander legality";

const issue = (code: IssueCode, rule: string, message: string, cards?: string[]): ValidationIssue => {
  const source = /^\d/.test(rule) ? "cr" : "list";
  return cards ? { code, rule, source, message, cards } : { code, rule, source, message };
};

/** Commanders as entries of quantity 1, followed by the other cards. */
function allEntries(input: CommanderDeckInput): DeckEntry[] {
  return [...input.commanders.map((card) => ({ card, qty: 1 })), ...input.cards];
}

/** Total copies per card name, keeping the first card seen for each name. */
function countByName(entries: readonly DeckEntry[]): Map<string, { card: CompactCard; qty: number }> {
  const out = new Map<string, { card: CompactCard; qty: number }>();
  for (const { card, qty } of entries) {
    const prev = out.get(card.name);
    out.set(card.name, {
      card: prev?.card ?? card,
      qty: (prev?.qty ?? 0) + qty,
    });
  }
  return out;
}

function checkCommanders(commanders: readonly CompactCard[]): ValidationIssue[] {
  const [a, b] = commanders;
  if (!a) return [issue("NO_COMMANDER", "903.3", "The deck needs a commander.")];
  if (commanders.length > 2) {
    return [
      issue(
        "TOO_MANY_COMMANDERS",
        "702.124g",
        `A deck can have at most two commanders; this one has ${commanders.length}.`,
        commanders.map((c) => c.name),
      ),
    ];
  }
  if (!b) {
    return canBeCommander(a)
      ? []
      : [
          issue(
            "INVALID_COMMANDER",
            "903.3",
            `${a.name} cannot be your commander: it must be a legendary creature, a legendary Vehicle, a legendary Spacecraft with power and toughness, or say it can be your commander.`,
            [a.name],
          ),
        ];
  }
  const pair = validateCommanderPair(a, b);
  return pair.ok ? [] : [issue("INVALID_PAIR", pair.rule, pair.message, [a.name, b.name])];
}

function checkSize(entries: readonly DeckEntry[], noMaximumSize: boolean): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const bad = entries.filter((e) => !Number.isInteger(e.qty) || e.qty < 1);
  if (bad.length > 0) {
    out.push(
      issue(
        "INVALID_QUANTITY",
        "903.5a",
        `Quantities must be whole numbers of at least 1: ${bad.map((e) => `${e.card.name} (${e.qty})`).join(", ")}.`,
        bad.map((e) => e.card.name),
      ),
    );
  }
  const total = entries.reduce((n, e) => n + e.qty, 0);
  if (noMaximumSize && total < DECK_SIZE) {
    out.push(
      issue(
        "DECK_SIZE",
        "903.5e",
        `A deck with this commander has no maximum size but needs at least ${DECK_SIZE} cards including its commander; this one has ${total}.`,
      ),
    );
  } else if (!noMaximumSize && total !== DECK_SIZE) {
    out.push(
      issue(
        "DECK_SIZE",
        "903.5a",
        `A Commander deck has exactly ${DECK_SIZE} cards including its commander; this one has ${total}.`,
      ),
    );
  }
  return out;
}

function checkSingleton(entries: readonly DeckEntry[]): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  for (const [name, { card, qty }] of countByName(entries)) {
    const limit = copyLimit(card);
    if (qty <= limit) continue;
    const allowed = limit === 1 ? "one copy" : `up to ${limit} copies`;
    out.push(issue("SINGLETON", "903.5b", `${name}: ${qty} copies, but a deck can have ${allowed}.`, [name]));
  }
  return out;
}

/** Whether a commander's deck-construction ability (CR 903.5e) lets this card ignore 903.5c and 903.5d. */
function exemptFromIdentity(card: CompactCard, c: DeckConstruction): boolean {
  if (c.anyColourIdentity) return true;
  // Instants and sorceries are checked as a group by checkSpellExtraColour.
  if (c.spellExtraColour && (hasType(card, "Instant") || hasType(card, "Sorcery"))) return true;
  if (c.anyLand && isLand(card)) return true;
  if (c.anyBasicLand && isBasicLand(card)) return true;
  return c.anyIdentityCards.some((k) => k.test(card));
}

/** Colours of `card` outside the commander's identity, in WUBRG order. */
function colourExcess(card: CompactCard, identity: ColourString): string {
  return [...normaliseColours(card.ci)].filter((c) => !identity.includes(c)).join("");
}

/**
 * CR 903.5e, Tolabow-style: instant and sorcery cards may use one extra colour, the same one for the whole
 * deck. The colour used by most such cards is taken as the player's choice; cards outside it are errors.
 */
function checkSpellExtraColour(
  entries: readonly DeckEntry[],
  identity: ColourString,
  commanders: readonly CompactCard[],
  picked: ColourString,
): ValidationIssue[] {
  const spells = new Map<string, CompactCard>();
  for (const { card } of entries) {
    if (commanders.includes(card) || spells.has(card.name)) continue;
    if (hasType(card, "Instant") || hasType(card, "Sorcery")) spells.set(card.name, card);
  }
  const uses = new Map<string, number>();
  for (const card of spells.values())
    for (const c of colourExcess(card, identity)) uses.set(c, (uses.get(c) ?? 0) + 1);
  const chosen =
    picked || [...uses].sort((a, b) => b[1] - a[1] || "WUBRG".indexOf(a[0]) - "WUBRG".indexOf(b[0]))[0]?.[0];
  const out: ValidationIssue[] = [];
  for (const card of spells.values()) {
    const excess = colourExcess(card, identity);
    if (excess === "" || excess === chosen) continue;
    out.push(
      issue(
        "COLOUR_IDENTITY",
        "903.5e",
        `${card.name} (${normaliseColours(card.ci)}) is outside the commander's colour identity (${identity === "" ? "colourless" : identity}) by more than the one extra colour that instants and sorceries may use${chosen ? ` (${chosen})` : ""}.`,
        [card.name],
      ),
    );
  }
  return out;
}

/**
 * CR 903.5c (colour identity) and 903.5d (basic land types) for one card, one error per cause.
 * Scryfall's `ci` counts basic land types (Bayou is BG), but under CR 903.4 a land's basic land types add
 * nothing to its colour identity (Bayou's text is reminder text, 903.4c); 903.5d is what bars it. So colours
 * explained only by basic land types are reported once, under 903.5d (Dryad Arbor's green colour indicator
 * still counts under 903.5c).
 */
function checkIdentity(
  card: CompactCard,
  identity: ColourString,
  construction: DeckConstruction = NO_DECK_CONSTRUCTION,
): ValidationIssue[] {
  if (exemptFromIdentity(card, construction)) return [];
  const out: ValidationIssue[] = [];
  const shown = identity === "" ? "colourless" : identity;
  const landColours = normaliseColours(basicLandTypeColours(card));
  const strict = computeColourIdentity(card, { basicLandTypes: false });
  const ciBeyondLandTypes = [...normaliseColours(card.ci)]
    .filter((c) => !landColours.includes(c) || strict.includes(c))
    .join("");
  if (!isSubsetIdentity(ciBeyondLandTypes, identity)) {
    out.push(
      issue(
        "COLOUR_IDENTITY",
        "903.5c",
        `${card.name} (${normaliseColours(card.ci)}) is outside the commander's colour identity (${shown}).`,
        [card.name],
      ),
    );
  }
  if (!isSubsetIdentity(landColours, identity)) {
    out.push(
      issue(
        "BASIC_LAND_TYPE",
        "903.5d",
        `${card.name} has basic land types that produce ${landColours}, outside the commander's colour identity (${shown}).`,
        [card.name],
      ),
    );
  }
  return out;
}

/**
 * Cards on the Commander "banned as a companion" list (announcement of 2026-02-09): legal in the deck or as
 * the commander, not as a companion. Scryfall's legality field cannot express this (it reports Lutri as
 * "banned"), so for these cards a Scryfall "banned" is read as "banned as a companion only".
 * The ban is a Wizards Commander-format announcement, not Comprehensive Rules text (CR 702.139a only defines
 * the companion keyword). Mirrored by the companion-scoped entries in packages/data/src/weekly/overrides.ts;
 * a data test asserts the two lists stay equal.
 */
export const BANNED_AS_COMPANION: ReadonlySet<string> = new Set(["Lutri, the Spellchaser"]);

/**
 * Format legality comes from the Commander banned list (a Wizards document), not the Comprehensive Rules.
 * Its issues use a non-CR label (source "list"); CR 100.6 is about tournament rules and does not apply.
 */
function checkLegality(card: CompactCard, errors: ValidationIssue[], warnings: ValidationIssue[]): void {
  const status = card.leg.commander;
  if (status === "banned" && BANNED_AS_COMPANION.has(card.name)) return;
  if (status === "banned")
    errors.push(issue("BANNED", BANNED_LIST_LABEL, `${card.name} is banned in Commander.`, [card.name]));
  else if (status === "not_legal")
    errors.push(issue("NOT_LEGAL", LEGALITY_LABEL, `${card.name} is not legal in Commander.`, [card.name]));
  else if (status === undefined) {
    warnings.push(
      issue("LEGALITY_UNKNOWN", LEGALITY_LABEL, `${card.name} has no Commander legality data.`, [card.name]),
    );
  }
}

/** The companion condition text, if the card has companion (CR 702.139a). */
function companionCondition(card: CompactCard): string | undefined {
  for (const line of cardRulesLines(card)) {
    const m = /^Companion\s*[—–-]\s*(.+)$/i.exec(line);
    if (m?.[1]) return m[1].trim();
  }
  return undefined;
}

/**
 * Card types in the library (lower case): the front face (CR 712.6a), except a split card, which has each
 * type of either half (CR 709.4c).
 */
function cardTypes(card: CompactCard): string[] {
  const types = (card.layout === "split" ? cardFaces(card).map((f) => f.type) : [frontType(card)]).flatMap(
    (t) => parseTypeLine(t).types,
  );
  return [...new Set(types.map((t) => t.toLowerCase()))];
}

const PERMANENT_TYPES = ["artifact", "creature", "enchantment", "land", "planeswalker", "battle"];
const isPermanentCard = (card: CompactCard): boolean =>
  cardTypes(card).some((t) => PERMANENT_TYPES.includes(t));
const isNonland = (card: CompactCard): boolean => !cardTypes(card).includes("land");

const KAHEERA_TYPES = ["cat", "elemental", "nightmare", "dinosaur", "beast"];

function isKaheeraCreature(card: CompactCard): boolean {
  const t = parseTypeLine(frontType(card));
  if (!t.types.includes("Creature")) return true;
  if (cardRulesLines(card).some((l) => /^changeling\b/i.test(l)) || card.kw.includes("Changeling"))
    return true;
  return t.subtypes.some((s) => KAHEERA_TYPES.includes(s.toLowerCase()));
}

/**
 * Jegantha: the card's mana cost repeats a mana symbol. In the library only the front face has a mana cost
 * (CR 712.6a), except a split card, whose cost is both halves combined (CR 709.4b: Fire // Ice has {1} twice).
 * Hybrid and Phyrexian symbols are distinct symbols.
 */
function repeatsManaSymbol(card: CompactCard): boolean {
  const faces = cardFaces(card);
  const costs = card.layout === "split" ? faces.map((f) => f.mc) : [faces[0]?.mc ?? card.mc];
  const symbols = costs.flatMap((mc) => mc.match(/\{[^}]+\}/g) ?? []);
  return new Set(symbols).size < symbols.length;
}

interface ConditionCheck {
  /** Names of the starting-deck cards that break the condition; empty when it holds. */
  failing: string[];
  /** Why the condition fails when no card is to blame (a count). */
  reason?: string;
}

const normCondition = (s: string): string => s.toLowerCase().replace(/\.$/, "").trim();

/**
 * The checkable companion conditions (CR 702.139a), keyed by their normalised text. The starting deck is the
 * whole deck including the commander (702.139b), not the companion. Zirda (activated abilities) and the
 * nostalgic and expansion-symbol conditions need data this app does not have: they stay "not verified".
 */
const COMPANION_CONDITIONS: ReadonlyMap<string, (cards: readonly CompactCard[]) => ConditionCheck> = new Map([
  [
    "each creature card in your starting deck is a cat, elemental, nightmare, dinosaur, or beast card",
    (cards) => ({ failing: cards.filter((c) => !isKaheeraCreature(c)).map((c) => c.name) }),
  ],
  [
    "each permanent card in your starting deck has mana value 2 or less",
    (cards) => ({ failing: cards.filter((c) => isPermanentCard(c) && c.mv > 2).map((c) => c.name) }),
  ],
  [
    "your starting deck contains only cards with even mana values",
    (cards) => ({ failing: cards.filter((c) => c.mv % 2 !== 0).map((c) => c.name) }),
  ],
  [
    "your starting deck contains only cards with odd mana values and land cards",
    (cards) => ({ failing: cards.filter((c) => !isLand(c) && c.mv % 2 !== 1).map((c) => c.name) }),
  ],
  [
    "your starting deck contains only cards with mana value 3 or greater and land cards",
    (cards) => ({ failing: cards.filter((c) => !isLand(c) && c.mv < 3).map((c) => c.name) }),
  ],
  [
    "each nonland card in your starting deck shares a card type",
    (cards) => {
      const spells = cards.filter(isNonland);
      const [first, ...rest] = spells.map(cardTypes);
      const shared = (first ?? []).filter((t) => rest.every((types) => types.includes(t)));
      return shared.length > 0 || spells.length === 0
        ? { failing: [] }
        : { failing: [], reason: "no card type is shared by every nonland card" };
    },
  ],
  [
    "your starting deck contains at least twenty cards more than the minimum deck size",
    (cards) =>
      cards.length >= DECK_SIZE + 20
        ? { failing: [] }
        : {
            failing: [],
            reason: `it needs at least ${DECK_SIZE + 20} cards (${DECK_SIZE} is the minimum deck size) and this deck has ${cards.length}`,
          },
  ],
  [
    "no card in your starting deck has more than one of the same mana symbol in its mana cost",
    (cards) => ({ failing: cards.filter(repeatsManaSymbol).map((c) => c.name) }),
  ],
  [
    "each nonland card in your starting deck has a different name",
    (cards) => {
      const seen = new Set<string>();
      const dupes = new Set<string>();
      for (const c of cards.filter((card) => !isLand(card))) {
        if (seen.has(c.name)) dupes.add(c.name);
        seen.add(c.name);
      }
      return { failing: [...dupes] };
    },
  ],
]);

/** Starting-deck cards, one per copy. */
function startingDeck(entries: readonly DeckEntry[]): CompactCard[] {
  return entries.flatMap(({ card, qty }) => (Number.isInteger(qty) && qty > 0 ? Array(qty).fill(card) : []));
}

function listNames(names: readonly string[]): string {
  const shown = names.slice(0, 5).join(", ");
  return names.length > 5 ? `${shown} and ${names.length - 5} more` : shown;
}

/**
 * Companion checks. CR 903.11a lets a card from outside the game into the game only if its name differs from
 * every card in the starting deck and its colour identity fits the commander's. The commander's own
 * deck-construction abilities (903.5e) do not change that: they alter deck construction, not colour identity.
 * CR 702.139a: the companion's condition must hold for the starting deck (702.139b: it includes the commander).
 */
function checkCompanion(
  companion: CompactCard,
  entries: readonly DeckEntry[],
  identity: ColourString,
  hasCommander: boolean,
  errors: ValidationIssue[],
  warnings: ValidationIssue[],
): void {
  checkLegality(companion, errors, warnings);
  if (BANNED_AS_COMPANION.has(companion.name))
    errors.push(
      issue(
        "BANNED_AS_COMPANION",
        BANNED_LIST_LABEL,
        `${companion.name} is banned as a companion in Commander (it can still be in the deck or be the commander).`,
        [companion.name],
      ),
    );
  const condition = companionCondition(companion);
  if (condition === undefined) {
    errors.push(
      issue("NOT_A_COMPANION", "702.139a", `${companion.name} does not have companion.`, [companion.name]),
    );
    return;
  }
  if (entries.some((e) => e.card.name === companion.name))
    errors.push(
      issue(
        "COMPANION_IN_DECK",
        "903.11a",
        `${companion.name} is also in the deck, so it cannot be brought in from outside the game as a companion.`,
        [companion.name],
      ),
    );
  if (hasCommander) {
    errors.push(
      ...checkIdentity(companion, identity)
        .filter((i) => i.code === "COLOUR_IDENTITY")
        .map((i) => ({ ...i, rule: "903.11a" })),
    );
  }
  const check = COMPANION_CONDITIONS.get(normCondition(condition));
  if (!check) {
    warnings.push(
      issue(
        "COMPANION_UNVERIFIED",
        "702.139a",
        `${companion.name}: companion condition not verified ("${condition}").`,
        [companion.name],
      ),
    );
    return;
  }
  const result = check(startingDeck(entries));
  const failing = [...new Set(result.failing)];
  if (failing.length > 0 || result.reason) {
    const why =
      failing.length > 0 ? `${listNames(failing)} break${failing.length === 1 ? "s" : ""} it` : result.reason;
    errors.push(
      issue(
        "COMPANION_CONDITION",
        "702.139a",
        `${companion.name}'s condition fails: ${why}.`,
        failing.length > 0 ? failing : [companion.name],
      ),
    );
  }
}

function computeStats(entries: readonly DeckEntry[], identity: ColourString): DeckStats {
  let total = 0;
  let gameChangers = 0;
  let lands = 0;
  for (const { card, qty } of entries) {
    total += qty;
    if (card.gc) gameChangers += qty;
    if (isLand(card)) lands += qty;
  }
  return { total, colourIdentity: identity, gameChangers, lands };
}

/**
 * CR 903.4b: commanders that make the player choose their colour before the game. The choice is part of the
 * deck's colour identity; without a valid one the identity is unknown, which is a warning (or an error if
 * a choice was given but is not a single colour).
 */
function checkColourChoices(
  commanders: readonly CompactCard[],
  choices: Readonly<Record<string, string>> = {},
): { known: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[] } {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  for (const c of commanders.filter(choosesColour)) {
    const given = choices[c.name];
    if (singleColour(given) !== "") continue;
    if (given === undefined)
      warnings.push(
        issue(
          "COLOUR_CHOICE",
          "903.4b",
          `${c.name} is the colour its player chooses before the game; none was given, so colour identity was not checked.`,
          [c.name],
        ),
      );
    else
      errors.push(
        issue(
          "COLOUR_CHOICE",
          "903.4b",
          `${c.name}'s chosen colour must be one of W, U, B, R or G, not "${given}".`,
          [c.name],
        ),
      );
  }
  return { known: errors.length === 0 && warnings.length === 0, errors, warnings };
}

/** Validates a Commander deck. Errors make the deck illegal; warnings are things not checked or unknown. */
export function validateCommanderDeck(input: CommanderDeckInput): DeckValidation {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const entries = allEntries(input);
  const identity = commanderColourIdentity(input.commanders, input.chosenColours);
  const hasCommander = input.commanders.length > 0;
  const choice = checkColourChoices(input.commanders, input.chosenColours);
  errors.push(...choice.errors);
  warnings.push(...choice.warnings);
  // With a colour still to choose (CR 903.4b) the identity is not known, so no card is called outside it.
  const identityKnown = hasCommander && choice.known;

  errors.push(...checkCommanders(input.commanders));
  const construction = deckConstruction(input.commanders);
  errors.push(...checkSize(entries, construction.noMaximumSize));
  errors.push(...checkSingleton(entries));
  const seen = new Set<string>();
  for (const { card } of entries) {
    if (seen.has(card.name)) continue;
    seen.add(card.name);
    checkLegality(card, errors, warnings);
  }
  if (identityKnown) {
    const checked = new Set<string>();
    for (const { card } of input.cards) {
      if (checked.has(card.name)) continue;
      checked.add(card.name);
      errors.push(...checkIdentity(card, identity, construction));
    }
    if (construction.spellExtraColour) {
      const picked = singleColour(input.chosenExtraColour);
      if (input.chosenExtraColour !== undefined && picked === "")
        errors.push(
          issue(
            "COLOUR_CHOICE",
            "903.5e",
            `The extra colour for instants and sorceries must be one colour (W, U, B, R or G), not "${input.chosenExtraColour}".`,
          ),
        );
      errors.push(...checkSpellExtraColour(input.cards, identity, input.commanders, picked));
    }
  }
  if (hasCommander) {
    for (const u of construction.unchecked)
      warnings.push(
        issue(
          "CONSTRUCTION_UNVERIFIED",
          "903.5e",
          `${u.card}: deck construction ability not checked ("${u.text}").`,
          [u.card],
        ),
      );
  }
  if (input.companion) checkCompanion(input.companion, entries, identity, identityKnown, errors, warnings);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: computeStats(entries, identity),
  };
}
