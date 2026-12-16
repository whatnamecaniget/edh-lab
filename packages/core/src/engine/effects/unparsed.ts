/**
 * Trigger conditions the parser couldn't read (T-195, review round 2): whether an event can satisfy one, so that a
 * "check whether this triggers" reminder appears only when the ability may really have triggered (CR 603.2).
 *
 * A condition is read clause by clause: one ability can have several trigger events ("Whenever an opponent casts a
 * spell during your turn and when ~ dies", CR 603.1), and the words of one clause say nothing about another
 * clause's event. A clause about another event can't match. In a clause about this event only explicit patterns
 * are checked, each with one meaning:
 *  - who acts: "you" / "an opponent" … directly before the verb that is the event (CR 102.2, 109.5);
 *  - whose object: "you control" / "an opponent controls" / "you don't control" on the subject's own noun, or
 *    "enters under your control" (CR 109.5); a "you control" after "that", "by", "with", "of" … belongs to another
 *    noun (an Aura, a planeswalker, another permanent) and proves nothing;
 *  - which object: "~" is the source, "another" isn't, "enchanted / equipped creature" is the one the source is
 *    attached to (CR 301.5, 303.4);
 *  - whose turn: "during your turn" / "during an opponent's turn" at the clause's end, "at the beginning of your
 *    upkeep" (CR 500.1).
 * Anything else ("you or an opponent", compound subjects, words it doesn't know) proves nothing. The reminder is
 * silenced only when every clause is shown not to match; a clause that may match, or one that can't be read,
 * keeps it.
 */
import {
  ARTIFACT_TYPES,
  CREATURE_TYPES,
  ENCHANTMENT_TYPES,
  LAND_TYPES,
  PLANESWALKER_TYPES,
  SPELL_TYPES as SPELL_SUBTYPES,
} from "../../rules/effects/subtypes.ts";
import type { TriggerEvent } from "../runtime.ts";

type Kind = TriggerEvent["kind"];

/** The parts of an event the words are matched against (a TriggerEvent is one). */
export type EventShape =
  | { readonly kind: "leaves"; readonly dies: boolean; readonly sacrificed?: boolean; readonly to?: string }
  | { readonly kind: "life"; readonly delta: number }
  | { readonly kind: "step"; readonly step: string }
  | { readonly kind: "tap"; readonly tapped: boolean }
  | { readonly kind: "bend"; readonly bend: string }
  | { readonly kind: Exclude<Kind, "leaves" | "life" | "step" | "tap" | "bend"> };

/** The one object an event is about (what entered, left, attacked, dealt combat damage or was tapped for mana). */
export interface EventObject {
  /** Controlled by the trigger's controller (a permanent that left: as it last existed, CR 603.10a). */
  readonly yours: boolean;
  /** It is the trigger's source. */
  readonly isSource: boolean;
  /** The trigger's source is attached to it (CR 301.5, 303.4). */
  readonly hostsSource: boolean;
  /** It is tapped (an entering permanent: as it entered). */
  readonly tapped: boolean;
  /** It has counters on it (CR 122.1). */
  readonly counters: boolean;
  /** Lower-case words of its type line: card types, supertypes and subtypes. */
  readonly types: readonly string[];
}

/** An event as facts relative to the trigger's controller ("you", CR 109.5). */
export interface EventFacts {
  readonly event: EventShape;
  /**
   * Whether the player who acts is the trigger's controller: who casts, draws, gains or loses life, discards,
   * searches, sacrifices (the controller, CR 701.17a), plays a land, attacks (CR 508.1) or taps for mana
   * (CR 605.3a). Null: the event has no such player.
   */
  readonly actorIsYou: boolean | null;
  readonly object: EventObject | null;
  /** It is the trigger's controller's turn. */
  readonly yourTurn: boolean;
}

/** Does an unparsed trigger condition name this event (by its words)? The gate: no words, no reminder. */
export function manualMatch(event: EventShape, text: string): boolean {
  const t = text.toLowerCase();
  switch (event.kind) {
    case "enters":
      return /\benters?\b/.test(t);
    case "leaves":
      return (
        /leaves the battlefield/.test(t) ||
        (event.dies && /\bdies\b/.test(t)) ||
        // T-197: "dies or is put into exile" (Kaya's Ghostform): a permanent exiled from the battlefield.
        (event.to === "exile" && /\b(?:is|are) put into exile\b|\b(?:is|are) exiled\b/.test(t))
      );
    case "attacks":
      return /\battacks?\b/.test(t);
    case "combatDamage":
      return /combat damage/.test(t);
    case "step": {
      const words: Record<string, RegExp> = {
        upkeep: /upkeep/,
        draw: /draw step/,
        main1: /(?:first|precombat) main phase/,
        beginCombat: /beginning of combat/,
        main2: /(?:second|postcombat) main phase/,
        end: /end step/,
      };
      return /at the beginning of/.test(t) && (words[event.step]?.test(t) ?? false);
    }
    case "cast":
      return /\bcasts?\b/.test(t);
    case "draw":
      return /\bdraws?\b/.test(t);
    case "blocks":
      return /\bblocks?\b|becomes blocked/.test(t);
    case "life":
      return event.delta > 0 ? /\bgains? life\b/.test(t) : /\bloses? life\b/.test(t);
    case "discard":
      return /\bdiscards?\b|\bcycles?\b/.test(t);
    case "search":
      return /\bsearch(?:es)?\b/.test(t);
    case "tap":
      return event.tapped ? /becomes tapped|\bis tapped\b(?! for mana)/.test(t) : /becomes untapped/.test(t);
    case "tappedForMana":
      return /\bfor mana\b/.test(t);
    case "counters":
      // T-197: "you put one or more counters on …" (the player who put them, CR 122.6a).
      return /counters? (?:is|are) put\b|\bputs? (?:one or more |a |an )?(?:\S+ )?counters? on\b/.test(t);
    case "classLevel":
      return /becomes level\b/.test(t);
    case "graveyardLeaves":
      return /\bleaves? (?:your|a|an opponent's|their|a player's|one or more graveyards|that player's) graveyards?\b/.test(
        t,
      );
    case "bend":
      return new RegExp(`\\b${event.bend}s?\\b`).test(t);
  }
}

/**
 * CR 603.1: the clauses of a condition with several trigger events ("A and whenever B", "A or when B", "A and at
 * the beginning of …"). "~ and at least one other creature attack" is one clause.
 */
export function triggerClauses(condition: string): string[] {
  return condition
    .split(/,? (?:and|or) (?=(?:when|whenever|at the beginning of)\b)|;\s*/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

/**
 * CR 603.2: can this event satisfy the condition? False only when the words name no such event, or every clause is
 * shown not to match it.
 */
export function manualPossible(condition: string, facts: EventFacts): boolean {
  if (!manualMatch(facts.event, condition)) return false;
  return triggerClauses(condition).some((c) => clausePossible(c.toLowerCase(), facts));
}

/**
 * CR 201.5: the card's own name in its text means the card itself. The parser writes "~" for most self references;
 * this also catches the ones it leaves (a legendary card's short name, "General Kudro" of General Kudro of
 * Drannith; names with letters outside a-z, "Éomer"; short names, "Ao").
 */
export function selfReferences(text: string, name: string, legendary: boolean): string {
  const names = [name.split(" // ")[0] as string];
  const first = names[0] as string;
  const comma = first.indexOf(", ");
  if (comma > 0) names.push(first.slice(0, comma));
  const short = legendary ? /^(.{3,}?) (?:of|the|from|in) /.exec(first)?.[1] : undefined;
  if (short && !/^(?:the|a|an)$/i.test(short)) names.push(short);
  let out = text;
  for (const n of names) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "gu"), "~");
  }
  return out;
}

/** Words that may belong to each kind of event (wider than manualMatch: a clause with them may be about it). */
const ABOUT: Readonly<Record<Kind, RegExp>> = {
  enters: /\benter|\bonto the battlefield\b|\bcreates?\b|\bplays?\b/,
  leaves:
    /\bleaves?\b|\bleaving\b|\bdie[sd]?\b|\bdying\b|\bgraveyard\b|\bexile|\bsacrific|\bdestroy|\breturn|\bput into\b|\bphases? out\b/,
  attacks: /\battack/,
  combatDamage: /\bdamage\b|\bdealt\b/,
  step: /\bbeginning of\b|\bupkeep\b|\bend step\b|\bdraw step\b|\bcombat\b|\bmain phase\b/,
  cast: /\bcast|\bcop(?:y|ies)\b|\bspells?\b/,
  draw: /\bdraw/,
  blocks: /\bblock/,
  life: /\blife\b/,
  discard: /\bdiscard|\bcycl/,
  search: /\bsearch/,
  tap: /\btap|\buntap/,
  tappedForMana: /\bmana\b|\btap/,
  counters: /\bcounter/,
  classLevel: /\blevel\b/,
  graveyardLeaves: /\bgraveyard/,
  bend: /\b(?:earth|water|air)bend/,
};

/** Events the engine raises no event for: a clause about one of these is about another event than this one. */
const OTHER_EVENTS =
  /\b(?:unlock|transform|turned face up|expend|activate|solve|loses the game|wins the game|mutate|speciali[sz]e|crank|exploit|commit|monstrous|renowned|scr(?:y|ies)|surveil|ring tempts|dilemma|roll|proliferate|exert|explore|connive|coin|dungeon|phases? in|crew|saddle|monarch|initiative|clash|discover|evolve|plotted|sticker|evidence|vote|conjure|gift|becomes? the target|becomes? attached|becomes? unattached|day becomes|night becomes)/;

/** A clause that may be about this event: it has words for it, or it can't be read at all. */
function mayBeAbout(kind: Kind, clause: string): boolean {
  if (ABOUT[kind].test(clause)) return true;
  return !Object.values(ABOUT).some((re) => re.test(clause)) && !OTHER_EVENTS.test(clause);
}

const TURN =
  / during (your turn|each of your turns|an opponent's turn|each opponent's turn|one of your opponents' turns|your opponents' turns|a turn other than your own)$/;

/** Two noun phrases joined by "or" / "and" (each with its own determiner): maybe two subjects. */
const COMPOUND =
  /\b(?:or|and|and\/or)\s+(?:a|an|another|one|each|you|your|you're|~|target|enchanted|equipped|it|its|they|their|this|that|any|no|two|three|the|all|those|some)\b/;

type Who = "you" | "opponent" | "any";

const PLAYERS: readonly [string, Who][] = [
  ["you", "you"],
  ["an opponent", "opponent"],
  ["each opponent", "opponent"],
  ["another player", "opponent"],
  ["one of your opponents", "opponent"],
  ["one or more opponents", "opponent"],
  ["one or more of your opponents", "opponent"],
  ["a player other than you", "opponent"],
  ["a player", "any"],
  ["each player", "any"],
  ["any player", "any"],
  ["one or more players", "any"],
];

/** Every verb that can say this event happened. */
const EVENT_VERBS: Partial<Readonly<Record<Kind, RegExp>>> = {
  cast: /\bcasts?\b/g,
  draw: /\bdraws?\b/g,
  life: /\b(?:gains?|loses?)\b/g,
  discard: /\b(?:discards?|cycles?)\b/g,
  search: /\bsearch(?:es)?\b/g,
  leaves:
    /\b(?:sacrifices?|dies|die|leaves?|put into|exiled|exiles|destroyed|destroys?|returned|returns?)\b/g,
  enters: /\b(?:plays?|enters?|enter|creates?|put onto)\b/g,
  attacks: /\battacks?\b/g,
  tappedForMana: /\b(?:taps?|tapped)\b/g,
  combatDamage: /\b(?:deals?|dealt)\b/g,
};

/**
 * Whether every verb for the event in the clause has the first one's subject: "you gain or lose life" and "dies or
 * is put into exile" do; "you sacrifice a permanent or a creature dies" doesn't (a subject after "or").
 */
function onePredicate(c: string, verbs: RegExp): boolean {
  const hits = [...c.matchAll(verbs)];
  for (let i = 1; i < hits.length; i++) {
    const prev = hits[i - 1] as RegExpMatchArray;
    const between = c.slice((prev.index ?? 0) + prev[0].length, (hits[i] as RegExpMatchArray).index);
    const joint = /(?:^|\s)(?:or|and|and\/or)\s+(?:(?:is|are|was|were|becomes?)\s+)?$/.exec(between);
    if (!joint) return false;
  }
  return true;
}

/** The verb, right after the player, that is the event's act. */
const ACTS: Partial<Readonly<Record<Kind, RegExp>>> = {
  cast: /^casts?$/,
  draw: /^draws?$/,
  life: /^(?:gains?|loses?)$/,
  discard: /^(?:discards?|cycles?)$/,
  search: /^search(?:es)?$/,
  leaves: /^sacrifices?$/,
  enters: /^plays?$/,
  attacks: /^attacks?$/,
  tappedForMana: /^taps?$/,
  counters: /^puts?$/,
};

/** The verb whose subject is the event's object. */
const OBJECT_VERB: Partial<Readonly<Record<Kind, RegExp>>> = {
  enters: /\b(?:enters?|enter)\b/,
  leaves: /\b(?:dies|die|leaves?|is put into a graveyard|are put into a graveyard)\b/,
  attacks: /\battacks?\b/,
  combatDamage: /\bdeals?\b/,
  tappedForMana: /\b(?:is|are|becomes?) tapped for mana\b/,
};

const DETERMINERS = [
  "one or more other",
  "one or more",
  "another",
  "two or more",
  "three or more",
  "a",
  "an",
  "each",
  "any",
];
const CONTROLS: readonly [string, "you" | "opponent"][] = [
  ["you control", "you"],
  ["you don't control", "opponent"],
  ["an opponent controls", "opponent"],
  ["your opponents control", "opponent"],
  ["each opponent controls", "opponent"],
  ["another player controls", "opponent"],
  ["one of your opponents controls", "opponent"],
];
/** Words that end the subject's own nouns: what follows them is about something else (or narrows). */
const NOT_NOUN = new Set([
  "a",
  "an",
  "another",
  "the",
  "that",
  "that's",
  "which",
  "who",
  "whose",
  "with",
  "without",
  "by",
  "of",
  "to",
  "from",
  "in",
  "on",
  "at",
  "under",
  "named",
  "than",
  "other",
  "you",
  "your",
  "you're",
  "opponent",
  "opponents",
  "opponent's",
  "player",
  "players",
  "control",
  "controls",
  "it",
  "its",
  "their",
  "they",
  "this",
  "is",
  "are",
  "was",
  "were",
  "has",
  "have",
  "had",
  "not",
  "don't",
  "doesn't",
  "if",
  "while",
  "as",
  "but",
  "during",
  "~",
]);
/** Words that may follow the subject's nouns (or its "you control") and only narrow it. */
const NARROWING =
  /^(?:with|without|that|that's|which|who|whose|of|named|other than|in|from|attached|enchanted by|equipped by)\b/;

const CARD_TYPES = new Set(["creature", "artifact", "enchantment", "land", "planeswalker", "battle"]);

interface NounPhrase {
  readonly another: boolean;
  readonly controller?: "you" | "opponent";
}

/**
 * The subject's noun phrase: a determiner, its own words ("nontoken creature", "artifact or creature"), then
 * maybe "you control" and the like, then only narrowing words ("with power 4 or greater", "that …"). Null: some
 * other shape (two subjects, a possessive, a relative clause before "you control" …).
 */
function nounPhrase(subject: string): NounPhrase | null {
  let rest = subject.trim();
  let another = false;
  for (const d of DETERMINERS)
    if (rest.startsWith(`${d} `)) {
      another = d === "another" || d === "one or more other";
      rest = rest.slice(d.length + 1);
      break;
    }
  const words = rest.split(" ");
  let i = 0;
  let nouns = 0;
  for (; i < words.length; i++) {
    const w = (words[i] as string).replace(/,$/, "");
    if (w === "or" || w === "and" || w === "and/or") continue;
    if (NOT_NOUN.has(w) || !/^[a-z0-9][a-z0-9'+/-]*$/.test(w)) break;
    nouns++;
  }
  if (nouns === 0 || /^(?:or|and|and\/or)$/.test((words[i - 1] ?? "").replace(/,$/, ""))) return null;
  let tail = words.slice(i).join(" ");
  let controller: "you" | "opponent" | undefined;
  for (const [phrase, who] of CONTROLS)
    if (tail === phrase || tail.startsWith(`${phrase} `)) {
      controller = who;
      tail = tail.slice(phrase.length).trim();
      break;
    }
  if (tail.length > 0 && !NARROWING.test(tail)) return null;
  return { another, ...(controller ? { controller } : {}) };
}

/** Card types named by a short phrase ("creature", "artifact or creature"); null: other words (subtypes …). */
function typesOf(phrase: string): string[] | null {
  const words = phrase
    .split(/[\s,]+/)
    .filter((w) => w.length > 0 && !["a", "an", "or", "and", "and/or"].includes(w))
    .map((w) => w.replace(/s$/, ""));
  return words.length > 0 && words.every((w) => CARD_TYPES.has(w)) ? words : null;
}

/** Words of a type line (CR 205): card types, supertypes and every subtype, lower case. */
const TYPE_WORDS: ReadonlySet<string> = new Set(
  [
    [
      "artifact",
      "battle",
      "creature",
      "enchantment",
      "instant",
      "kindred",
      "land",
      "planeswalker",
      "sorcery",
    ],
    ["legendary", "basic", "snow", "world"],
    ...[
      ARTIFACT_TYPES,
      ENCHANTMENT_TYPES,
      LAND_TYPES,
      PLANESWALKER_TYPES,
      SPELL_SUBTYPES,
      CREATURE_TYPES,
    ].map((s) => [...s]),
  ]
    .flat()
    .map((w) => w.toLowerCase()),
);

/**
 * "casts a creature spell" / "an instant, sorcery, or Wizard spell" / "a noncreature spell": false when the spell is
 * shown not to fit; true when it fits or the words say more than type-line words ("a multicolored …", "historic").
 */
function spellTypesFit(c: string, types: readonly string[]): boolean {
  const m = /\bcasts? (?:a|an|another) ([a-z ,]+?) spells?\b/.exec(c);
  if (!m) return true;
  const alternatives = (m[1] as string).split(/,? or |, /).map((w) => w.trim());
  const read = alternatives.map((w) => {
    const not = /^non-?([a-z]+)$/.exec(w);
    const type = not ? (not[1] as string) : w;
    return TYPE_WORDS.has(type) ? { type, not: not !== null } : null;
  });
  if (read.some((r) => r === null)) return true;
  return read.some((r) => r !== null && types.includes(r.type) !== r.not);
}

/** False only when the clause is shown not to match the event. */
function clausePossible(clause: string, f: EventFacts): boolean {
  const kind = f.event.kind;
  if (!mayBeAbout(kind, clause)) return false;
  let c = clause.replace(/^(?:when|whenever)\s+/, "");
  // CR 500.1: "at the beginning of your upkeep" is in its controller's turn; "each opponent's", in another's.
  const step = /^at the beginning of (your|each opponent's|each of your opponents'|an opponent's) /.exec(c);
  if (step) return f.event.kind !== "step" || (step[1] === "your") === f.yourTurn;
  if (/^at\b/.test(c)) return true;
  // "~ or another creature you control …": the source, or what the rest says.
  const orSelf = /^~ or (.+)$/.exec(c);
  if (orSelf && f.object?.isSource) return true;
  if (orSelf) c = orSelf[1] as string;
  // CR 603.2: "during your turn" / "during an opponent's turn" closing the clause: the controller's turn or not
  // (not after two subjects: it may close only the second one).
  const turn = TURN.exec(c);
  if (turn && !COMPOUND.test(c)) {
    if (/^(?:your turn|each of your turns)$/.test(turn[1] as string) !== f.yourTurn) return false;
    c = c.slice(0, turn.index);
  }
  // Two predicates for this event ("you sacrifice a permanent or a creature dies"): no single subject.
  const verbs = EVENT_VERBS[kind];
  if (verbs && !onePredicate(c, verbs)) return true;
  // T-197, CR 701.21a: "sacrifices" is the only verb for leaving, and the engine knows nothing was sacrificed.
  if (f.event.kind === "leaves" && f.event.sacrificed === false && verbs) {
    const said = [...c.matchAll(verbs)].map((m) => m[0]);
    if (said.length > 0 && said.every((v) => /^sacrifices?$/.test(v))) return false;
  }
  // Who acts: "you cast", "an opponent draws", "you attack", "you sacrifice" … (the player right before the verb).
  const act = ACTS[kind];
  if (act && f.actorIsYou !== null)
    for (const [phrase, who] of PLAYERS) {
      if (!c.startsWith(`${phrase} `)) continue;
      const verb = c.slice(phrase.length + 1).split(" ")[0] ?? "";
      if (act.test(verb) && who !== "any" && (who === "you") !== f.actorIsYou) return false;
      break;
    }
  // T-197: "you cast an instant or sorcery spell …" (Gale, Forum Necroscribe): the spell's card types (CR 601.2,
  // 205.2a); only alternatives that are one card type each, or "non" and one (CR 205.4b), are read.
  if (kind === "cast" && f.object && !spellTypesFit(c, f.object.types)) return false;
  // "Whenever you tap a creature for mana" (Badgermole Cub): not a land. The engine applies no type-changing
  // effects (earthbend is resolved by hand), so a land with counters on it may be a creature: kept.
  if (kind === "tappedForMana" && f.object) {
    const what = /^you tap (?:an? |one or more )?([a-z ,/]+?) for mana\b/.exec(c);
    const types = what ? typesOf(what[1] as string) : null;
    const animated = f.object.counters && f.object.types.includes("land");
    if (types && !animated && !types.some((t) => f.object?.types.includes(t))) return false;
  }
  return objectPossible(c, f);
}

/** The event's object against the clause's subject (and "enters under your control", "enters tapped"). */
function objectPossible(c: string, f: EventFacts): boolean {
  const o = f.object;
  const verbRe = OBJECT_VERB[f.event.kind];
  if (!o || !verbRe) return true;
  const verb = verbRe.exec(c);
  if (!verb) return true;
  const subject = c.slice(0, verb.index).trim();
  const after = c.slice(verb.index);
  if (f.event.kind === "enters") {
    const how =
      /^enters?(?: the battlefield)?(?: under (your|an opponent's) control)?(?: (tapped|untapped))?\b/.exec(
        after,
      );
    if (how?.[1] && (how[1] === "your") !== o.yours) return false;
    if (how?.[2] && (how[2] === "tapped") !== o.tapped) return false;
  }
  if (subject === "~") return o.isSource;
  // "Whenever ~ and at least one other creature attack" (Sokka): one reminder, on the source's own event.
  if (/^~ and (?:at least|another|one or more other)\b/.test(subject)) return o.isSource;
  if (
    /^(?:enchanted|equipped|fortified) (?:creature|permanent|land|artifact|enchantment|planeswalker)$/.test(
      subject,
    )
  )
    return o.hostsSource;
  const np = nounPhrase(subject);
  if (!np) return true;
  if (np.another && o.isSource) return false;
  if (np.controller === "you" && !o.yours) return false;
  if (np.controller === "opponent" && o.yours) return false;
  return true;
}
