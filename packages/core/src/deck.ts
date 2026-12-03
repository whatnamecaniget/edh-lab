/**
 * Commander deck validation (CR 903.3, 903.5, 702.124 partners, 702.139 companions) plus deck stats.
 * Uses Scryfall's `ci` for colour identity and `leg.commander` for the ban list.
 */
import type { ColourString, CompactCard } from "./card.ts";
import { basicLandTypeColours, cardRulesLines, copyLimit, isLand } from "./card-helpers.ts";
import { computeColourIdentity, isSubsetIdentity, normaliseColours } from "./colour.ts";
import { canBeCommander, combinedColourIdentity, validateCommanderPair } from "./commander.ts";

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
  | "COMPANION_UNVERIFIED";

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
        "702.124a",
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
            `${a.name} is not a legendary creature and cannot be your commander.`,
            [a.name],
          ),
        ];
  }
  const pair = validateCommanderPair(a, b);
  return pair.ok ? [] : [issue("INVALID_PAIR", pair.rule, pair.message, [a.name, b.name])];
}

function checkSize(entries: readonly DeckEntry[]): ValidationIssue[] {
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
  if (total !== DECK_SIZE) {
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

/**
 * CR 903.5c (colour identity) and 903.5d (basic land types) for one card, one error per cause.
 * Scryfall's `ci` counts basic land types (Bayou is BG), but under CR 903.4 a land's basic land types add
 * nothing to its colour identity (Bayou's text is reminder text, 903.4c); 903.5d is what bars it. So colours
 * explained only by basic land types are reported once, under 903.5d (Dryad Arbor's green colour indicator
 * still counts under 903.5c).
 */
function checkIdentity(card: CompactCard, identity: ColourString): ValidationIssue[] {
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

const LUTRI_CONDITION = /^each nonland card in your starting deck has a different name\.?$/i;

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
  // CR 903.11a: a card brought in from outside the game must fit the commander's colour identity.
  // Not implemented: the 903.11a same-name-as-a-starting-deck-card check (follow-up).
  if (hasCommander)
    errors.push(...checkIdentity(companion, identity).map((i) => ({ ...i, rule: "903.11a" })));
  if (LUTRI_CONDITION.test(condition)) {
    // CR 702.139b: the starting deck, which in Commander includes the commander.
    const dupes = [...countByName(entries)]
      .filter(([, { card, qty }]) => qty > 1 && !isLand(card))
      .map(([name]) => name);
    if (dupes.length > 0) {
      errors.push(
        issue(
          "COMPANION_CONDITION",
          "702.139a",
          `${companion.name}'s condition fails: more than one ${dupes.join(", ")}.`,
          dupes,
        ),
      );
    }
    return;
  }
  warnings.push(
    issue(
      "COMPANION_UNVERIFIED",
      "702.139a",
      `${companion.name}: companion condition not verified ("${condition}").`,
      [companion.name],
    ),
  );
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

/** Validates a Commander deck. Errors make the deck illegal; warnings are things not checked or unknown. */
export function validateCommanderDeck(input: CommanderDeckInput): DeckValidation {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const entries = allEntries(input);
  const identity = combinedColourIdentity(input.commanders);
  const hasCommander = input.commanders.length > 0;

  errors.push(...checkCommanders(input.commanders));
  errors.push(...checkSize(entries));
  errors.push(...checkSingleton(entries));
  const seen = new Set<string>();
  for (const { card } of entries) {
    if (seen.has(card.name)) continue;
    seen.add(card.name);
    checkLegality(card, errors, warnings);
  }
  if (hasCommander) {
    const checked = new Set<string>();
    for (const { card } of input.cards) {
      if (checked.has(card.name)) continue;
      checked.add(card.name);
      errors.push(...checkIdentity(card, identity));
    }
  }
  if (input.companion) checkCompanion(input.companion, entries, identity, hasCommander, errors, warnings);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: computeStats(entries, identity),
  };
}
