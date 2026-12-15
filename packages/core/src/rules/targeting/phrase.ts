/**
 * Noun-phrase parser for what follows the word "target": "nonland permanent you don't control",
 * "creature card with mana value 3 or less from your graveyard", "instant or sorcery spell", ...
 * Returns the options plus how many tokens were read, or an error when a qualifier is not understood.
 */
import type { CardZone, ColourFilter, NumberFilter, ObjectFilter, PlayerRef, TargetOption } from "./types.ts";
import {
  CARD_TYPES,
  COLOUR_WORDS,
  FILTER_KEYWORDS,
  numberWord,
  SUPERTYPE_WORDS,
  singularSubtype,
} from "./words.ts";

type Cls = "permanent" | "spell" | "card" | "player" | "opponent" | "ability";
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

interface Item {
  types: string[];
  notTypes: string[];
  subtypes: string[];
  notSubtypes: string[];
  supertypes: string[];
  notSupertypes: string[];
  colours: {
    anyOf: string;
    noneOf: string;
    colourless?: boolean;
    multicoloured?: boolean;
    monocoloured?: boolean;
  };
  abilityKinds: ("activated" | "triggered")[];
  tapped?: boolean;
  attacking?: true;
  blocking?: boolean;
  attackingOrBlocking?: true;
  unblocked?: true;
  faceDown?: boolean;
  token?: boolean;
  commander?: boolean;
  historic?: true;
  cls?: Cls;
  fromPermanentWord?: boolean;
}

const newItem = (): Item => ({
  types: [],
  notTypes: [],
  subtypes: [],
  notSubtypes: [],
  supertypes: [],
  notSupertypes: [],
  colours: { anyOf: "", noneOf: "" },
  abilityKinds: [],
});

const hasNoun = (it: Item): boolean =>
  it.types.length > 0 || it.subtypes.length > 0 || it.cls !== undefined || it.abilityKinds.length > 0;

/** Qualifiers after the noun ("you control", "with flying", "from your graveyard"). */
interface Post {
  controller?: PlayerRef;
  owner?: PlayerRef;
  power?: NumberFilter;
  toughness?: NumberFilter;
  manaValue?: NumberFilter;
  keywords: string[];
  notKeywords: string[];
  counter?: string;
  chosenType?: true;
  chosenColour?: true;
  tapped?: boolean;
  attacking?: true | "you";
  blocking?: boolean;
  coloured?: true;
  singleTarget?: true;
  dealtDamageThisTurn?: true;
  enteredThisTurn?: true;
  zone?: CardZone;
}

const emptyPost = (): Post => ({ keywords: [], notKeywords: [] });
const postIsEmpty = (p: Post): boolean =>
  Object.entries(p).every(([, v]) => v === undefined || (Array.isArray(v) && v.length === 0));

/** Context the phrase parser needs from the surrounding ability. */
export interface PhraseScope {
  /** Id the next "target" spec in this ability will get (for "target player's graveyard" nesting). */
  readonly nextSpecId: string;
  /** Id of the most recent earlier player target in this ability, for "that player". */
  readonly lastPlayerSpec?: string;
  /** Inside "for each opponent/player, ...": "that player" is each of them in turn. */
  readonly perPlayer?: boolean;
}

export interface SpecFlags {
  excludeSource?: boolean;
  differentControllers?: boolean;
  sameOwner?: boolean;
}

export type PhraseResult =
  | {
      readonly ok: true;
      readonly options: TargetOption[];
      readonly length: number;
      readonly flags: SpecFlags;
    }
  | { readonly ok: false; readonly reason: string; readonly length: number };

/** Words that, right after a parsed noun phrase, mean a qualifier we did not understand. */
const SUSPICIOUS = new Set([
  "with",
  "that",
  "that's",
  "who",
  "whose",
  "which",
  "named",
  "of",
  "other",
  "not",
  "you",
  "an",
  "a",
  "your",
  "defending",
  "its",
  "their",
  "the",
  "attacking",
  "blocking",
  "tapped",
  "untapped",
  "in",
  "card",
  "cards",
  "spell",
  "spells",
  "permanent",
  "controlled",
  "owned",
  "among",
  "chosen",
  "exiled",
  "dealt",
  "blocked",
  "attacked",
]);

const CLS_WORDS: Readonly<Record<string, Cls>> = {
  permanent: "permanent",
  permanents: "permanent",
  spell: "spell",
  spells: "spell",
  card: "card",
  cards: "card",
  player: "player",
  players: "player",
  opponent: "opponent",
  opponents: "opponent",
  ability: "ability",
  abilities: "ability",
};

const lowerAt = (tokens: readonly string[], i: number): string => (tokens[i] ?? "").toLowerCase();

function stripPossessive(word: string): { word: string; possessive: boolean } {
  if (/(?:'s|’s)$/.test(word)) return { word: word.slice(0, -2), possessive: true };
  if (/s(?:'|’)$/.test(word)) return { word: word.slice(0, -1), possessive: true };
  return { word, possessive: false };
}

const isCapitalised = (w: string): boolean => /^[A-Z][a-z]/.test(w);

type HeadResult = { item: Item; next: number; possessive: boolean } | { error: string } | undefined;

/** Reads one item: pre-modifiers and the noun ("nonland permanent", "instant or sorcery" items are split by the caller). */
function readHead(tokens: readonly string[], start: number): HeadResult {
  const cur = newItem();
  let i = start;
  while (i < tokens.length) {
    const { word, possessive } = stripPossessive(tokens[i] as string);
    const w = word.toLowerCase();
    const next = lowerAt(tokens, i + 1);
    const bare = !hasNoun(cur);
    if (w === "," && bare && i > start) {
      // "nonland, nontoken permanent": a comma between modifiers
      i++;
      continue;
    }
    if (bare && COLOUR_WORDS[w] !== undefined) {
      cur.colours.anyOf += COLOUR_WORDS[w];
      if ((next === "or" || next === "and/or") && COLOUR_WORDS[lowerAt(tokens, i + 2)] !== undefined) {
        cur.colours.anyOf += COLOUR_WORDS[lowerAt(tokens, i + 2)];
        i += 3;
      } else i++;
      continue;
    }
    if (bare && (w === "colorless" || w === "colourless")) {
      cur.colours.colourless = true;
      i++;
      continue;
    }
    if (bare && (w === "multicolored" || w === "multicoloured")) {
      cur.colours.multicoloured = true;
      i++;
      continue;
    }
    if (bare && (w === "monocolored" || w === "monocoloured")) {
      cur.colours.monocoloured = true;
      i++;
      continue;
    }
    if (bare && w.startsWith("non") && w.length > 3 && w !== "none") {
      const rest = word.slice(3).replace(/^-/, "");
      const rl = rest.toLowerCase();
      if (CARD_TYPES[rl]) cur.notTypes.push(CARD_TYPES[rl] as string);
      else if (SUPERTYPE_WORDS[rl]) cur.notSupertypes.push(SUPERTYPE_WORDS[rl] as string);
      else if (COLOUR_WORDS[rl]) cur.colours.noneOf += COLOUR_WORDS[rl];
      else if (rl === "token") cur.token = false;
      else if (rl === "commander") cur.commander = false;
      else if (isCapitalised(rest)) cur.notSubtypes.push(rest);
      else return { error: `unknown modifier "${word}"` };
      i++;
      continue;
    }
    if (bare && (w === "tapped" || w === "untapped")) {
      cur.tapped = w === "tapped";
      i++;
      continue;
    }
    if (bare && (w === "attacking" || w === "blocking") && next === "or") {
      const other = lowerAt(tokens, i + 2);
      if ((w === "attacking" && other === "blocking") || (w === "blocking" && other === "attacking")) {
        cur.attackingOrBlocking = true;
        i += 3;
        continue;
      }
    }
    if (bare && w === "attacking") {
      cur.attacking = true;
      i++;
      continue;
    }
    if (bare && w === "blocking") {
      cur.blocking = true;
      i++;
      continue;
    }
    if (bare && w === "unblocked") {
      cur.unblocked = true;
      cur.attacking = true;
      i++;
      continue;
    }
    if (bare && (w === "face-down" || w === "face-up")) {
      cur.faceDown = w === "face-down";
      i++;
      continue;
    }
    if (bare && w === "historic") {
      cur.historic = true;
      i++;
      continue;
    }
    if (SUPERTYPE_WORDS[w] && cur.cls === undefined) {
      cur.supertypes.push(SUPERTYPE_WORDS[w] as string);
      i++;
      continue;
    }
    if ((w === "activated" || w === "triggered") && cur.cls === undefined) {
      cur.abilityKinds.push(w);
      i++;
      continue;
    }
    if (CARD_TYPES[w] && cur.cls === undefined) {
      cur.types.push(CARD_TYPES[w] as string);
      i++;
      if (possessive) return { item: cur, next: i, possessive };
      continue;
    }
    if ((w === "token" || w === "tokens") && cur.cls === undefined) {
      cur.token = true;
      if (bare) cur.cls = "permanent";
      i++;
      continue;
    }
    if ((w === "commander" || w === "commanders") && cur.cls === undefined) {
      cur.commander = true;
      if (bare) cur.cls = "permanent";
      i++;
      if (possessive) return { item: cur, next: i, possessive };
      continue;
    }
    // "permanent card" / "permanent spell": a card or spell with a permanent type (CR 110.4)
    if (cur.fromPermanentWord && (w === "card" || w === "cards" || w === "spell" || w === "spells")) {
      cur.cls = w.startsWith("card") ? "card" : "spell";
      cur.notTypes.push("Instant", "Sorcery");
      cur.fromPermanentWord = false;
      i++;
      continue;
    }
    if (CLS_WORDS[w] && cur.cls === undefined) {
      if (w.startsWith("permanent")) cur.fromPermanentWord = true;
      cur.cls = CLS_WORDS[w];
      i++;
      if (possessive) return { item: cur, next: i, possessive };
      continue;
    }
    if (word !== "~" && word !== "X" && isCapitalised(word) && cur.cls === undefined) {
      cur.subtypes.push(singularSubtype(word));
      i++;
      if (possessive) return { item: cur, next: i, possessive };
      continue;
    }
    break;
  }
  if (!hasNoun(cur)) {
    return i > start ? { error: `no noun after "${tokens.slice(start, i).join(" ")}"` } : undefined;
  }
  return { item: cur, next: i, possessive: false };
}

function separatorAt(tokens: readonly string[], i: number): number {
  const a = lowerAt(tokens, i);
  const b = lowerAt(tokens, i + 1);
  if (a === "," && (b === "or" || b === "and/or")) return 2;
  if (a === "," || a === "or" || a === "and/or") return 1;
  return 0;
}

function keywordAt(tokens: readonly string[], i: number): { kw: string; len: number } | undefined {
  const two = `${lowerAt(tokens, i)} ${lowerAt(tokens, i + 1)}`;
  if (FILTER_KEYWORDS.has(two)) return { kw: two, len: 2 };
  const one = lowerAt(tokens, i);
  if (FILTER_KEYWORDS.has(one)) return { kw: one, len: 1 };
  return undefined;
}

interface PostResult {
  post: Post;
  next: number;
  /** A nested target ("target player controls") follows; the scanner reads it as its own spec. */
  nested: boolean;
  error?: string;
}

function readPost(
  tokens: readonly string[],
  start: number,
  isCard: boolean,
  scope: PhraseScope,
  flags: SpecFlags,
): PostResult {
  const post = emptyPost();
  let i = start;
  const seq = (...words: string[]): boolean => words.every((x, k) => lowerAt(tokens, i + k) === x);
  const thatPlayer: PlayerRef = scope.perPlayer
    ? { rel: "perPlayer" }
    : scope.lastPlayerSpec
      ? { rel: "spec", spec: scope.lastPlayerSpec }
      : { rel: "contextPlayer" };

  const readNumberFilter = (): NumberFilter | undefined => {
    const a = lowerAt(tokens, i);
    const n = numberWord(tokens[i] ?? "");
    if (n !== undefined) {
      if (seq(a, "or", "greater") || seq(a, "or", "more")) {
        i += 3;
        return { op: ">=", value: n };
      }
      if (seq(a, "or", "less") || seq(a, "or", "fewer")) {
        i += 3;
        return { op: "<=", value: n };
      }
      i += 1;
      return { op: "=", value: n };
    }
    const after = (k: number, op: NumberFilter["op"]): NumberFilter | undefined => {
      const m = numberWord(tokens[i + k] ?? "");
      if (m === undefined) return undefined;
      i += k + 1;
      return { op, value: m };
    };
    if (seq("less", "than", "or", "equal", "to")) return after(5, "<=");
    if (seq("greater", "than", "or", "equal", "to")) return after(5, ">=");
    if (seq("less", "than")) return after(2, "<");
    if (seq("greater", "than")) return after(2, ">");
    if (seq("exactly")) return after(1, "=");
    if (seq("equal", "to")) return after(2, "=");
    return undefined;
  };

  const zoneWord = (w: string): CardZone | undefined =>
    w === "graveyard" || w === "graveyards"
      ? "graveyard"
      : w === "hand"
        ? "hand"
        : w === "library"
          ? "library"
          : undefined;

  /** after "from"/"in": your graveyard, a graveyard, an opponent's graveyard, target player's graveyard, exile */
  const readZone = (): { zone: CardZone; owner?: PlayerRef; nested?: boolean } | undefined => {
    if (seq("exile")) {
      i += 1;
      return { zone: "exile" };
    }
    if (seq("the", "command", "zone")) {
      i += 3;
      return { zone: "command" };
    }
    if (zoneWord(lowerAt(tokens, i)) === "graveyard" && lowerAt(tokens, i) === "graveyards") {
      i += 1;
      return { zone: "graveyard" };
    }
    const own = (ref: PlayerRef | undefined, n: number, nested = false) => {
      const z = zoneWord(lowerAt(tokens, i + n));
      if (!z) return undefined;
      i += n + 1;
      const out: { zone: CardZone; owner?: PlayerRef; nested?: boolean } = { zone: z };
      if (ref) out.owner = ref;
      if (nested) out.nested = true;
      return out;
    };
    if (seq("your")) return own({ rel: "you" }, 1);
    if (seq("a", "single", "graveyard")) {
      flags.sameOwner = true;
      return own(undefined, 2);
    }
    if (seq("a") || seq("any")) return own(undefined, 1);
    if (seq("an", "opponent's") || seq("an", "opponent’s")) return own({ rel: "opponent" }, 2);
    if (seq("that", "player's") || seq("that", "player’s")) return own(thatPlayer, 2);
    if (seq("their")) return own(thatPlayer, 1);
    if (seq("defending", "player's")) return own({ rel: "defending" }, 2);
    if (seq("target", "player's") || seq("target", "opponent's"))
      return own({ rel: "spec", spec: scope.nextSpecId }, 2, true);
    return undefined;
  };

  for (;;) {
    if (seq("you", "control")) {
      post.controller = { rel: "you" };
      i += 2;
    } else if (seq("you", "don't", "control") || seq("you", "do", "not", "control")) {
      i += seq("you", "don't", "control") ? 3 : 4;
      post.controller = { rel: "notYou" };
    } else if (seq("an", "opponent", "controls") || seq("your", "opponents", "control")) {
      post.controller = { rel: "opponent" };
      i += 3;
    } else if (seq("opponents", "control")) {
      post.controller = { rel: "opponent" };
      i += 2;
    } else if (seq("a", "player", "controls")) {
      i += 3;
    } else if (seq("defending", "player", "controls")) {
      post.controller = { rel: "defending" };
      i += 3;
    } else if (seq("that", "player", "controls") || seq("that", "opponent", "controls")) {
      post.controller = thatPlayer;
      i += 3;
    } else if (seq("the", "chosen", "player", "controls")) {
      post.controller = { rel: "contextPlayer" };
      i += 4;
    } else if (seq("target", "player", "controls") || seq("target", "opponent", "controls")) {
      post.controller = { rel: "spec", spec: scope.nextSpecId };
      return { post, next: i, nested: true };
    } else if (seq("controlled", "by", "different", "players")) {
      flags.differentControllers = true;
      i += 4;
    } else if (seq("you", "own")) {
      post.owner = { rel: "you" };
      i += 2;
    } else if (seq("you", "don't", "own")) {
      post.owner = { rel: "notYou" };
      i += 3;
    } else if (seq("an", "opponent", "owns")) {
      post.owner = { rel: "opponent" };
      i += 3;
    } else if (seq("you", "both", "own", "and", "control")) {
      post.owner = { rel: "you" };
      post.controller = { rel: "you" };
      i += 5;
    } else if (seq("with", "power") || seq("with", "toughness") || seq("with", "mana", "value")) {
      const which =
        lowerAt(tokens, i + 1) === "mana" ? "manaValue" : (lowerAt(tokens, i + 1) as "power" | "toughness");
      const save = i;
      i += which === "manaValue" ? 3 : 2;
      const f = readNumberFilter();
      if (!f) {
        i = save;
        break;
      }
      post[which] = f;
    } else if (seq("with", "a", "single", "target")) {
      post.singleTarget = true;
      i += 4;
    } else if (seq("with", "a", "counter", "on", "it")) {
      post.counter = "any";
      i += 5;
    } else if (
      (seq("with", "a") || seq("with", "an")) &&
      seq(lowerAt(tokens, i), lowerAt(tokens, i + 1), lowerAt(tokens, i + 2), "counter", "on", "it")
    ) {
      post.counter = lowerAt(tokens, i + 2);
      i += 6;
    } else if (
      seq("with", "one", "or", "more") &&
      seq("with", "one", "or", "more", lowerAt(tokens, i + 4), "counters", "on", "it")
    ) {
      post.counter = lowerAt(tokens, i + 4);
      i += 8;
    } else if ((seq("with") || seq("without")) && keywordAt(tokens, i + 1)) {
      const kw = keywordAt(tokens, i + 1) as { kw: string; len: number };
      const after = lowerAt(tokens, i + 1 + kw.len);
      // "with flying or reach" is an either-or we do not model
      if (after === "or" || after === "and" || after === "and/or") break;
      (lowerAt(tokens, i) === "with" ? post.keywords : post.notKeywords).push(kw.kw);
      i += 1 + kw.len;
    } else if (seq("of", "the", "chosen", "type")) {
      post.chosenType = true;
      i += 4;
    } else if (seq("of", "the", "chosen", "creature", "type")) {
      post.chosenType = true;
      i += 5;
    } else if (seq("of", "the", "chosen", "color") || seq("of", "the", "chosen", "colour")) {
      post.chosenColour = true;
      i += 4;
    } else if (seq("that's", "attacking", "you")) {
      post.attacking = "you";
      i += 3;
    } else if (seq("attacking", "you")) {
      post.attacking = "you";
      i += 2;
    } else if (seq("that's", "attacking")) {
      post.attacking = true;
      i += 2;
    } else if (seq("that's", "blocking")) {
      post.blocking = true;
      i += 2;
    } else if (seq("that's", "tapped") || seq("that's", "untapped")) {
      post.tapped = lowerAt(tokens, i + 1) === "tapped";
      i += 2;
    } else if (
      seq("that's", "one", "or", "more", "colors") ||
      seq("that's", "one", "or", "more", "colours")
    ) {
      post.coloured = true;
      i += 5;
    } else if (seq("that", "was", "dealt", "damage", "this", "turn")) {
      post.dealtDamageThisTurn = true;
      i += 6;
    } else if (
      seq("that", "entered", "this", "turn") ||
      seq("that", "entered", "the", "battlefield", "this", "turn")
    ) {
      post.enteredThisTurn = true;
      i += seq("that", "entered", "this", "turn") ? 4 : 6;
    } else if (seq("other", "than", "~")) {
      flags.excludeSource = true;
      i += 3;
    } else if (isCard && (seq("from") || seq("in"))) {
      const save = i;
      i += 1;
      const z = readZone();
      if (!z) {
        i = save;
        return { post, next: i, nested: false, error: `unknown zone "${tokens.slice(i, i + 4).join(" ")}"` };
      }
      post.zone = z.zone;
      if (z.owner) post.owner = z.owner;
      if (z.nested) {
        // "from target player's graveyard": the scanner reads the nested player target next
        i = save + 1;
        return { post, next: i, nested: true };
      }
    } else break;
  }
  const stop = lowerAt(tokens, i);
  if (SUSPICIOUS.has(stop) || (stop === "without" && lowerAt(tokens, i + 1) !== "paying")) {
    return { post, next: i, nested: false, error: `unknown qualifier "${tokens.slice(i, i + 5).join(" ")}"` };
  }
  return { post, next: i, nested: false };
}

/**
 * Parses the phrase starting at tokens[start] (the word after "target"). With no class noun the target is a
 * permanent (CR 115.2). Qualifiers after the last item apply to every item ("artifact or creature an opponent
 * controls") unless earlier items have their own ("opponent, creature an opponent controls, or ...").
 */
export function parseTargetNoun(tokens: readonly string[], start: number, scope: PhraseScope): PhraseResult {
  const entries: { item: Item; post: Post }[] = [];
  const flags: SpecFlags = {};
  let i = start;
  for (;;) {
    const head = readHead(tokens, i);
    if (head === undefined) break;
    if ("error" in head) return { ok: false, reason: head.error, length: Math.max(i - start, 1) };
    i = head.next;
    let post = emptyPost();
    let stop = head.possessive;
    if (!head.possessive) {
      const isCard = head.item.cls === "card" || (separatorAt(tokens, i) > 0 && cardAhead(tokens, i));
      const p = readPost(tokens, i, isCard, scope, flags);
      // an unknown qualifier only matters if no further item follows ("creature, except it has ...")
      if (p.error && separatorAt(tokens, p.next) === 0) {
        return { ok: false, reason: p.error, length: Math.max(p.next - start, 1) };
      }
      post = p.post;
      i = p.next;
      stop = p.nested;
    }
    entries.push({ item: head.item, post });
    if (stop) break;
    const sep = separatorAt(tokens, i);
    if (sep === 0) break;
    const peek = readHead(tokens, i + sep);
    if (peek === undefined) break;
    if ("error" in peek) return { ok: false, reason: peek.error, length: Math.max(i - start, 1) };
    i += sep;
  }
  if (entries.length === 0) return { ok: false, reason: "no noun after target", length: 1 };

  // shared head noun: "instant or sorcery spell", "artifact or creature card", "Shaman, Warlock, or Wizard creature"
  const last = (entries[entries.length - 1] as { item: Item }).item;
  for (const { item } of entries) {
    if (item.cls === undefined && last.cls !== undefined && item.abilityKinds.length === 0)
      item.cls = last.cls;
    if (item !== last && item.types.length === 0 && item.subtypes.length > 0 && last.subtypes.length > 0) {
      item.types.push(...last.types);
    }
    if (item.cls === undefined && item.abilityKinds.length > 0) item.cls = "ability";
  }
  // shared qualifiers: only the last item has any
  const lastPost = (entries[entries.length - 1] as { post: Post }).post;
  const shared = entries.slice(0, -1).every((e) => postIsEmpty(e.post));

  const options: TargetOption[] = [];
  for (const [k, { item, post: own }] of entries.entries()) {
    const post = shared ? lastPost : own;
    const cls = item.cls ?? "permanent";
    if (cls === "player" || cls === "opponent") {
      if (!shared && !postIsEmpty(own))
        return { ok: false, reason: "qualifier on a player target", length: i - start };
      if (k === entries.length - 1 && entries.length === 1 && !postIsEmpty(own))
        return { ok: false, reason: "qualifier on a player target", length: i - start };
      options.push({ kind: "player", who: cls === "player" ? { rel: "any" } : { rel: "opponent" } });
      continue;
    }
    const filter = buildFilter(item, post);
    if (cls === "ability") {
      const kinds: ("activated" | "triggered")[] =
        item.abilityKinds.length > 0 ? item.abilityKinds : ["activated", "triggered"];
      const prev = options[options.length - 1];
      if (prev && prev.kind === "ability" && JSON.stringify(prev.filter) === JSON.stringify(filter)) {
        options[options.length - 1] = { ...prev, abilityKinds: [...prev.abilityKinds, ...kinds] };
      } else options.push({ kind: "ability", abilityKinds: kinds, filter });
    } else if (cls === "card") {
      if (!post.zone) return { ok: false, reason: "card target without a zone", length: i - start };
      options.push({ kind: "card", zone: post.zone, filter });
    } else if (cls === "spell") options.push({ kind: "spell", filter });
    else options.push({ kind: "permanent", filter });
  }
  return { ok: true, options, length: i - start, flags };
}

/** Whether a later item in the list is a card ("artifact or creature card from ..."). */
function cardAhead(tokens: readonly string[], i: number): boolean {
  for (let k = i; k < Math.min(tokens.length, i + 8); k++) {
    const w = lowerAt(tokens, k);
    if (w === "card" || w === "cards") return true;
    if (w === "." || w === "from" || w === "in") return false;
  }
  return false;
}

function buildFilter(it: Item, post: Post): ObjectFilter {
  const f: Mutable<ObjectFilter> = {};
  if (it.types.length) f.types = it.types;
  if (it.notTypes.length) f.notTypes = it.notTypes;
  if (it.subtypes.length) f.subtypes = it.subtypes;
  if (it.notSubtypes.length) f.notSubtypes = it.notSubtypes;
  if (it.supertypes.length) f.supertypes = it.supertypes;
  if (it.notSupertypes.length) f.notSupertypes = it.notSupertypes;
  const c: Mutable<ColourFilter> = {};
  if (it.colours.anyOf) c.anyOf = it.colours.anyOf;
  if (it.colours.noneOf) c.noneOf = it.colours.noneOf;
  if (it.colours.colourless) c.colourless = true;
  if (post.coloured) c.colourless = false;
  if (it.colours.multicoloured) c.multicoloured = true;
  if (it.colours.monocoloured) c.monocoloured = true;
  if (Object.keys(c).length) f.colours = c;
  if (post.power) f.power = post.power;
  if (post.toughness) f.toughness = post.toughness;
  if (post.manaValue) f.manaValue = post.manaValue;
  if (post.keywords.length) f.keywords = post.keywords;
  if (post.notKeywords.length) f.notKeywords = post.notKeywords;
  const tapped = post.tapped ?? it.tapped;
  if (tapped !== undefined) f.tapped = tapped;
  const attacking = post.attacking ?? it.attacking;
  if (attacking !== undefined) f.attacking = attacking;
  const blocking = post.blocking ?? it.blocking;
  if (blocking !== undefined) f.blocking = blocking;
  if (it.attackingOrBlocking) f.attackingOrBlocking = true;
  if (it.unblocked) f.unblocked = true;
  if (it.faceDown !== undefined) f.faceDown = it.faceDown;
  if (it.token !== undefined) f.token = it.token;
  if (it.commander !== undefined) f.commander = it.commander;
  if (it.historic) f.historic = true;
  if (post.counter) f.counter = post.counter;
  if (post.chosenType) f.chosenType = true;
  if (post.chosenColour) f.chosenColour = true;
  if (post.singleTarget) f.singleTarget = true;
  if (post.dealtDamageThisTurn) f.dealtDamageThisTurn = true;
  if (post.enteredThisTurn) f.enteredThisTurn = true;
  if (post.controller) f.controller = post.controller;
  if (post.owner) f.owner = post.owner;
  return f;
}
