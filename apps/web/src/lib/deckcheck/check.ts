import {
  type CommanderDeckInput,
  type CompactCard,
  canBeCommander,
  type DeckEntry,
  type DeckValidation,
  normaliseName,
  validateCommanderDeck,
} from "@edh-lab/core";
import { type ParsedList, parseDeckList } from "./parse";

export interface Unmatched {
  name: string;
  qty: number;
  line: number;
}

export interface Resolved {
  /** Cards in a Commander section or detected from the first block. */
  commanders: CompactCard[];
  /** Everything else except the companion, still containing any picked commander. */
  main: DeckEntry[];
  companion?: CompactCard;
  unmatched: Unmatched[];
  /** Cards in `main` that can be a commander, for the picker. */
  candidates: CompactCard[];
  warnings: string[];
  /** Number of copies left out (sideboard, maybeboard). */
  ignored: number;
}

export interface DeckCheck extends Resolved {
  /** True when no commander could be found and the user has not picked one. */
  needsCommander: boolean;
  input?: CommanderDeckInput;
  validation?: DeckValidation;
}

type ByName = ReadonlyMap<string, CompactCard>;

function addEntry(map: Map<string, DeckEntry>, card: CompactCard, qty: number): void {
  const e = map.get(card.oid);
  if (e) e.qty += qty;
  else map.set(card.oid, { card, qty });
}

/** Looks the names up and sorts lines into commander, main, companion and unmatched. */
export function resolveList(parsed: ParsedList, byName: ByName): Resolved {
  const commanders = new Map<string, DeckEntry>();
  const main = new Map<string, DeckEntry>();
  const unmatched = new Map<string, Unmatched>();
  let companion: CompactCard | undefined;
  let ignored = 0;

  // First-line convention: with no Commander header, a leading block of one or two single cards that is
  // followed by more cards (Moxfield and MTGGoldfish exports) is the commander.
  const lead = parsed.hasCommanderSection
    ? []
    : parsed.lines.filter((l) => l.section === "main" && l.block === 0);
  const hasMore = parsed.lines.some((l) => l.section === "main" && l.block > 0);
  const leadIsCommander = lead.length >= 1 && lead.length <= 2 && lead.every((l) => l.qty === 1) && hasMore;
  const leadLines = new Set(leadIsCommander ? lead : []);

  for (const l of parsed.lines) {
    if (l.section === "other") {
      ignored += l.qty;
      continue;
    }
    const card = byName.get(normaliseName(l.name));
    if (!card) {
      const key = normaliseName(l.name);
      const u = unmatched.get(key);
      if (u) u.qty += l.qty;
      else unmatched.set(key, { name: l.name, qty: l.qty, line: l.line });
      continue;
    }
    if (l.section === "companion") companion = card;
    else if (l.section === "commander" || leadLines.has(l)) addEntry(commanders, card, 1);
    else addEntry(main, card, l.qty);
  }

  // A lead block whose cards cannot lead is just a short first block: treat it as ordinary cards.
  let leadCards = [...commanders.values()].map((e) => e.card);
  if (leadIsCommander && !leadCards.every(canBeCommander)) {
    for (const e of commanders.values()) addEntry(main, e.card, e.qty);
    leadCards = [];
  }

  const mainEntries = [...main.values()];
  return {
    commanders: leadCards,
    main: mainEntries,
    ...(companion ? { companion } : {}),
    unmatched: [...unmatched.values()],
    candidates: mainEntries.map((e) => e.card).filter(canBeCommander),
    warnings: parsed.warnings,
    ignored,
  };
}

/** Removes one copy of each picked commander from the main list. */
function withoutCommanders(main: readonly DeckEntry[], picked: readonly CompactCard[]): DeckEntry[] {
  const drop = new Set(picked.map((c) => c.oid));
  return main
    .map((e) => (drop.has(e.card.oid) ? { card: e.card, qty: e.qty - 1 } : e))
    .filter((e) => e.qty > 0);
}

/**
 * Pasted text → validation report. `picks` are oids chosen in the picker; they apply only when the list
 * itself names no commander.
 */
export function checkDeckText(text: string, byName: ByName, picks: readonly string[] = []): DeckCheck {
  const resolved = resolveList(parseDeckList(text), byName);
  let commanders = resolved.commanders;
  let cards = resolved.main;
  if (commanders.length === 0) {
    const picked = picks
      .map((oid) => resolved.main.find((e) => e.card.oid === oid)?.card)
      .filter((c): c is CompactCard => c !== undefined);
    if (picked.length > 0) {
      commanders = picked;
      cards = withoutCommanders(resolved.main, picked);
    }
  }
  if (commanders.length === 0) return { ...resolved, needsCommander: true };
  const input: CommanderDeckInput = {
    commanders,
    cards,
    ...(resolved.companion ? { companion: resolved.companion } : {}),
  };
  return {
    ...resolved,
    commanders,
    main: cards,
    needsCommander: false,
    input,
    validation: validateCommanderDeck(input),
  };
}
