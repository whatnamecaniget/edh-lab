/**
 * The trigger oracle (T-196a): a second, deliberately simple reader of trigger conditions, written from the
 * Comprehensive Rules and independent of the effects parser (it imports nothing from rules/effects or the engine).
 * It answers one question: given who controls the source of a triggered ability, whose turn it is and what just
 * happened, does the ability trigger (CR 603.2)?
 *
 * Rules it encodes: CR 603.1 (the "[When/Whenever/At] [condition], [effect]" template), 109.5 ("you" is the
 * ability's controller, "you control" its controller's permanents), 102.2-102.3 (opponents), 603.4 (an intervening
 * "if" only ever stops a trigger), 603.6a/603.6c/603.10a (enters and leaves-the-battlefield abilities), 700.4
 * ("dies": put into a graveyard from the battlefield, whatever the permanent), 701.21a (sacrifice: its controller
 * moves it to the graveyard), 110.4b (a permanent spell is not an instant or sorcery), 508.1/509.1 (attacks,
 * blocks, becomes blocked), 510.2 + 120.2a (combat damage), 601.2i (cast),
 * 121.1 (draw), 119.3 (life), 305.1 (playing a land), 605.1b (tapped for mana), 503.1/504.1/507.1/513.1 (steps).
 *
 * Soundness rule: every word the reader skips can only narrow a condition ("with power 4 or greater", an
 * intervening "if", a subtype). So a "silent" verdict that follows from the parts it did read is firm, and a
 * "fires" verdict is given only when every word was understood; otherwise the verdict is "unknown". A condition
 * whose shape it doesn't know is not read at all (always "unknown"): the oracle never guesses.
 */

export type Who = "you" | "opponent" | "any";
export type Verdict = "fires" | "silent" | "unknown";

/** A permanent or spell an event is about, as plain facts (no rules knowledge). */
export interface OracleObject {
  /** Seat of its controller (CR 108.4; for a permanent that left: its last controller, CR 603.10a). */
  readonly controller: number;
  /** It is the permanent whose ability is asked about. */
  readonly isSource: boolean;
  /** The source is attached to it (enchanted / equipped, CR 303.4, 301.5). */
  readonly hostsSource: boolean;
  /** Lower-case card types, supertypes and subtypes from its type line. */
  readonly types: readonly string[];
  readonly token: boolean;
}

export type StepName = "upkeep" | "draw" | "main1" | "combat" | "main2" | "end";

/** What happened, in game terms (written by the scenario driver, never derived from the engine's own events). */
export type OracleEvent =
  /** A permanent entered the battlefield (CR 603.6a). played: a land played from hand (CR 305.1). */
  | { readonly kind: "enters"; readonly object: OracleObject; readonly played?: boolean }
  /** A permanent left the battlefield (CR 603.6c). */
  | {
      readonly kind: "leaves";
      readonly object: OracleObject;
      readonly to: "graveyard" | "hand" | "exile" | "library" | "command";
      readonly sacrificed?: boolean;
    }
  /** A creature was declared as an attacker (CR 508.1). first: the first attacker of this declaration. */
  | {
      readonly kind: "attacks";
      readonly object: OracleObject;
      readonly defender: number;
      readonly first: boolean;
      /** Creatures declared as attackers with it, itself included (1 when not given). */
      readonly attackers?: number;
    }
  /** A creature was declared as a blocker (CR 509.1). */
  | { readonly kind: "blocks"; readonly object: OracleObject }
  /** An attacking creature became blocked (CR 509.1h). */
  | { readonly kind: "becomesBlocked"; readonly object: OracleObject }
  /** A source dealt damage (CR 120): to a player (seat) or to a permanent. */
  | {
      readonly kind: "damage";
      readonly object: OracleObject;
      readonly combat: boolean;
      readonly toPlayer: number | null;
      readonly toTypes?: readonly string[];
    }
  /** A player cast a spell (CR 601.2i); the object is the spell. */
  | { readonly kind: "cast"; readonly object: OracleObject; readonly player: number }
  /** A player drew one card (CR 121.1). drawStep: the draw of that player's own draw step (CR 504.1). */
  | { readonly kind: "draw"; readonly player: number; readonly drawStep?: boolean }
  | { readonly kind: "gainLife"; readonly player: number }
  | { readonly kind: "loseLife"; readonly player: number }
  /** A step or phase of the active player's turn began. */
  | { readonly kind: "step"; readonly step: StepName }
  /** A permanent was tapped for mana by its controller (CR 605.1b). */
  | { readonly kind: "tappedForMana"; readonly object: OracleObject }
  | { readonly kind: "tapped"; readonly object: OracleObject }
  | { readonly kind: "untapped"; readonly object: OracleObject }
  | { readonly kind: "discard"; readonly player: number }
  /** A player searched their own library (CR 701.23a). */
  | { readonly kind: "search"; readonly player: number };

export interface OracleScenario {
  /** Seat that controls the source of the ability. */
  readonly controller: number;
  /** Seat of the active player (CR 102.1). */
  readonly active: number;
  readonly event: OracleEvent;
}

/** A description of objects in a trigger condition ("another nontoken creature you control"). */
export interface ObjectPattern {
  /** "~": the source itself. */
  readonly self?: boolean;
  /** "enchanted creature", "equipped creature": the permanent the source is attached to. */
  readonly attached?: boolean;
  /** "~ or another ...": the source counts whatever the rest says. */
  readonly orSelf?: boolean;
  /** "another", "other": the source itself never counts. */
  readonly another?: boolean;
  readonly controller: Who;
  /** Any of these card types; empty: no type word. */
  readonly anyOf: readonly string[];
  /** None of these ("noncreature", "nonland"). */
  readonly noneOf: readonly string[];
  /** Every one of these ("legendary", "basic", "snow"). */
  readonly allOf: readonly string[];
  readonly token?: boolean;
  /** Words were skipped: it may match fewer objects than read here. */
  readonly narrowed: boolean;
}

export type Alternative = (
  | { readonly event: "enters"; readonly object: ObjectPattern }
  /** "you play a land" (CR 305.1): only a land played, by that player. */
  | { readonly event: "playsLand"; readonly player: Who }
  /** dies: a creature to the graveyard; leaves: any; graveyard: "is put into a graveyard from the battlefield". */
  | { readonly event: "dies" | "leaves" | "graveyard"; readonly object: ObjectPattern }
  | { readonly event: "sacrifice"; readonly player: Who; readonly object: ObjectPattern }
  /** others: "~ and at least N other creatures attack". */
  | {
      readonly event: "attacks";
      readonly object: ObjectPattern;
      readonly defender: Who;
      readonly others?: number;
    }
  /**
   * A half of the condition the oracle doesn't know ("… or becomes the target of a spell"): it may trigger on
   * anything, so the ability is never "silent".
   */
  | { readonly event: "other" }
  /** "you attack": once per declaration in which that player attacks (CR 508.1). */
  | { readonly event: "playerAttacks"; readonly player: Who }
  | { readonly event: "blocks" | "becomesBlocked"; readonly object: ObjectPattern }
  | {
      readonly event: "damage";
      readonly object: ObjectPattern;
      readonly combat: boolean;
      /** player: any player; you / opponent: relative to the ability's controller; creature; any: anything. */
      readonly to: "player" | "you" | "opponent" | "creature" | "any";
    }
  | { readonly event: "cast"; readonly player: Who; readonly object: ObjectPattern }
  | { readonly event: "draw"; readonly player: Who; readonly exceptDrawStep: boolean }
  | { readonly event: "gainLife" | "loseLife" | "discard" | "search"; readonly player: Who }
  | { readonly event: "step"; readonly step: StepName; readonly whose: Who }
  | { readonly event: "tappedForMana"; readonly object: ObjectPattern }
  | { readonly event: "tapped" | "untapped"; readonly object: ObjectPattern }
) & {
  /** "during your turn" (you) / "during an opponent's turn" (opponent). */
  readonly turn: Who;
  /** Words were skipped ("for the first time each turn", "alone"): it may trigger less often than read here. */
  readonly narrowed: boolean;
};

export interface OracleAbility {
  /** The ability's paragraph as printed (reminder text removed, self references as "~"). */
  readonly text: string;
  /** The paragraph from its "When", "Whenever" or "At" on (no ability word). */
  readonly sentence: string;
  /** The trigger condition. */
  readonly condition: string;
  /** Null: the oracle doesn't know this shape and gives no verdict. */
  readonly alternatives: readonly Alternative[] | null;
  /** An intervening "if" or another clause that can only stop it (CR 603.4). */
  readonly narrowed: boolean;
}

export interface OracleCardInput {
  readonly name: string;
  readonly type: string;
  readonly text: string;
  readonly faces?: readonly { readonly name: string; readonly type: string; readonly text: string }[];
}

// ---------------------------------------------------------------------------------------------- text

const SELF_NOUNS =
  "creature|artifact|enchantment|land|permanent|planeswalker|Aura|Equipment|Vehicle|Saga|Class|battle|Siege|Case|Room|token|Fortification|Spacecraft|Planet|Mount";
const THIS = new RegExp(`\\b[Tt]his (?:${SELF_NOUNS})\\b`, "g");

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The front face: what the permanent is on the battlefield (CR 712.8a). */
export function frontFace(card: OracleCardInput): { name: string; type: string; text: string } {
  const f = card.faces?.[0];
  return f
    ? { name: f.name, type: f.type, text: f.text }
    : { name: card.name, type: card.type, text: card.text };
}

/**
 * Oracle text with reminder text removed and the card's own name (CR 201.5) written as "~". A legendary card is
 * also called by the first part of its name ("Karlov" of the Ghost Council, "Zo-Zu" the Punisher).
 */
export function selfText(name: string, text: string, legendary = false): string {
  let t = text.replace(/\([^()]*\)/g, "");
  const names = [name];
  const comma = name.indexOf(", ");
  if (comma > 0) names.push(name.slice(0, comma));
  const short = legendary ? /^(.{3,}?) (?:of|the|from|in) /.exec(name)?.[1] : undefined;
  if (short && !/^(?:The|A|An)$/.test(short)) names.push(short);
  for (const n of names) t = t.replace(new RegExp(`(?<![A-Za-z])${escapeRe(n)}(?![A-Za-z])`, "g"), "~");
  return t.replace(THIS, "~").replace(/[ \t]+/g, " ");
}

/** Lower-case type-line words: "Legendary Creature — Elf Druid": legendary, creature, elf, druid. */
export function typeWords(typeLine: string): string[] {
  return typeLine
    .toLowerCase()
    .split(/[^a-z'-]+/)
    .filter((w) => w.length > 0 && w !== "-");
}

const START = /^(?:([A-Z0-9][A-Za-z0-9',’+. -]{0,40}) — )?((?:When|Whenever|At) .*)$/;
/** Labels before the dash that are conditions, not ability words (CR 207.2c): the ability works only then. */
const GATE =
  /^(?:Max speed|Solved|Threshold|Hellbent|Fathomless descent|Descend \d+|\d+\+?|Station|Coven|Delirium|Metalcraft|Formidable|Ferocious|Spell mastery|Morbid|Revolt|Raid|Corrupted|Domain|Celebration|Eerie)$/;

/** A comma inside a list ("an instant, sorcery, or Wizard spell") doesn't end the condition. */
function listComma(rest: string): boolean {
  return /^(?:or|and) /.test(rest) || /^[^,.]{1,40}, (?:or|and) /.test(rest);
}

/** Splits "[When/Whenever/At] [condition], [effect]" (CR 603.1) at the first comma that isn't a list comma. */
export function splitCondition(line: string): { condition: string; rest: string } | null {
  let from = 0;
  for (;;) {
    const i = line.indexOf(", ", from);
    if (i < 0) return null;
    const rest = line.slice(i + 2);
    if (!listComma(rest)) return { condition: line.slice(0, i), rest };
    from = i + 2;
  }
}

// ---------------------------------------------------------------------------------------------- objects

const TYPES: ReadonlySet<string> = new Set([
  "creature",
  "artifact",
  "enchantment",
  "land",
  "planeswalker",
  "battle",
]);
const SPELL_TYPES: ReadonlySet<string> = new Set([...TYPES, "instant", "sorcery", "kindred"]);
const SUPER: ReadonlySet<string> = new Set(["legendary", "basic", "snow"]);
/** Adjectives the oracle skips: they only narrow. */
const NARROWING: ReadonlySet<string> = new Set([
  "white",
  "blue",
  "black",
  "red",
  "green",
  "colorless",
  "multicolored",
  "monocolored",
  "attacking",
  "blocking",
  "tapped",
  "untapped",
  "face-down",
  "historic",
  "modified",
  "enchanted",
  "equipped",
  "outlaw",
]);
const PLURAL: Readonly<Record<string, string>> = {
  sorceries: "sorcery",
  instants: "instant",
  tokens: "token",
  permanents: "permanent",
  spells: "spell",
  creatures: "creature",
  artifacts: "artifact",
  enchantments: "enchantment",
  lands: "land",
  planeswalkers: "planeswalker",
  battles: "battle",
};

const NO_OBJECT = { controller: "any" as Who, anyOf: [], noneOf: [], allOf: [], narrowed: false };

/**
 * Words the reader skips may only narrow. A skipped tail whose "or"/"and" starts another clause holds another
 * condition: a verb ("… or activate an ability"), a new subject ("… or you cast", "… or a land you control
 * enters") or a second spell ("… or a creature spell of the chosen type"). Then the phrase isn't read at all.
 * Plain lists ("both red and white", "with flying or reach", "power or toughness 1 or less") only narrow.
 */
const NEW_CLAUSE =
  /\b(?:or|and) (?:activates?|casts?|copies|copy|plays?|you |(?:an?|another|one or more) [^,]*?\b(?:enters?|dies|die|attacks?|blocks?|spells?)\b)/;

export function onlyNarrows(tail: string): boolean {
  return !NEW_CLAUSE.test(tail);
}

/**
 * Reads a noun phrase; with spell = true the phrase names a spell ("a noncreature spell"). Null: a word or shape
 * it doesn't know. Capitalised words are subtypes or names (CR 205.3): skipped as narrowing.
 */
export function readObject(phrase: string, spell = false): ObjectPattern | null {
  let p = phrase.trim();
  if (p === "~") return { ...NO_OBJECT, self: true };
  if (
    !spell &&
    /^(?:enchanted|equipped|fortified) (?:creature|permanent|land|artifact|enchantment|planeswalker)$/.test(p)
  )
    return { ...NO_OBJECT, attached: true };
  let orSelf = false;
  const m = /^~ or (another .+)$/.exec(p);
  if (m) {
    orSelf = true;
    p = m[1] as string;
  }
  if (p.includes("~")) return null;
  let narrowed = false;
  let controller: Who = "any";
  // "with ...", "of the chosen type", "named ...", "that ...": tails that only narrow.
  const tail = /^(.*?) ((?:with |of the chosen |named |that(?:'s| is| was| are|) |who ).*)$/.exec(p);
  if (tail) {
    if (!onlyNarrows(tail[2] as string)) return null;
    p = tail[1] as string;
    narrowed = true;
  }
  const ctrl =
    /^(.*?) (you control|you don't control|an opponent controls|your opponents control|each opponent controls|another player controls|you own|you control but don't own)$/.exec(
      p,
    );
  if (ctrl) {
    p = ctrl[1] as string;
    const c = ctrl[2] as string;
    if (c === "you own" || c === "you control but don't own") return null;
    controller = c === "you control" ? "you" : "opponent";
  }
  const words = p.split(" ");
  let i = 0;
  let another = false;
  // Determiners. "one or more" is a batch (CR 603.2c); "two or more" narrows.
  const det = words.slice(0, 3).join(" ");
  if (det === "one or more") i = 3;
  else if (/^(?:a|an|each|any)$/.test(words[0] ?? "")) i = 1;
  else if (words[0] === "another") {
    another = true;
    i = 1;
  } else if (/^(?:two|three|four|five) or more$/.test(det)) {
    i = 3;
    narrowed = true;
  } else return null;
  if (words[i] === "other") {
    another = true;
    i++;
  }
  const kinds = spell ? SPELL_TYPES : TYPES;
  const anyOf: string[] = [];
  const noneOf: string[] = [];
  const allOf: string[] = [];
  let token: boolean | undefined;
  let noun = false;
  let lastWasType = false;
  for (; i < words.length; i++) {
    const raw = (words[i] as string).replace(/,$/, "");
    if (raw === "or" || raw === "and/or") {
      lastWasType = false;
      continue;
    }
    const w = PLURAL[raw] ?? raw;
    const wasType = lastWasType;
    lastWasType = false;
    if (w === "spell" && spell) noun = true;
    else if (w === "permanent") {
      // CR 110.4b: a permanent spell is an artifact, battle, creature, enchantment or planeswalker spell.
      if (spell) noneOf.push("instant", "sorcery");
      else noun = true;
    } else if (kinds.has(w)) {
      // "an artifact creature" asks for both types; read as "any of", it must not give a firm "fires".
      if (wasType) narrowed = true;
      anyOf.push(w);
      noun = true;
      lastWasType = true;
    } else if (w === "token") {
      token = true;
      noun = true;
    } else if (w === "nontoken") token = false;
    else if (SUPER.has(w)) allOf.push(w);
    else if (/^non/.test(w) && kinds.has(w.replace(/^non-?/, ""))) noneOf.push(w.replace(/^non-?/, ""));
    else if (NARROWING.has(w) || /^non-?[A-Za-z]/.test(w)) narrowed = true;
    else if (/^[A-Z]/.test(raw)) {
      // A subtype ("Elf", "Aura", "Equipment"): narrows, and can stand as the noun.
      narrowed = true;
      noun = true;
    } else return null;
  }
  if (!noun) return null;
  if (spell && words[words.length - 1] !== "spell" && words[words.length - 1] !== "spells") return null;
  return {
    ...(orSelf ? { orSelf } : {}),
    ...(another ? { another } : {}),
    controller,
    anyOf,
    noneOf,
    allOf,
    ...(token !== undefined ? { token } : {}),
    narrowed,
  };
}

// ---------------------------------------------------------------------------------------------- conditions

const WHO: Readonly<Record<string, Who>> = {
  you: "you",
  "an opponent": "opponent",
  "one or more opponents": "opponent",
  "another player": "opponent",
  "a player": "any",
  "any player": "any",
};
const PLAYER = "you|an opponent|one or more opponents|another player|a player|any player";

type Bare = Alternative extends infer A
  ? A extends Alternative
    ? Omit<A, "turn" | "narrowed">
    : never
  : never;

interface Read {
  readonly alts: readonly Bare[];
  readonly narrowed: boolean;
}

const one = (a: Bare, narrowed = false): Read => ({ alts: [a], narrowed });

const STEP_WORDS: Readonly<Record<string, StepName>> = {
  upkeep: "upkeep",
  "draw step": "draw",
  "end step": "end",
  combat: "combat",
  "precombat main phase": "main1",
  "first main phase": "main1",
  "postcombat main phase": "main2",
  "second main phase": "main2",
};

function readStep(c: string): Read | null {
  const m =
    /^at the beginning of (?:(combat) on (your) turn|(each) (combat)|(your|each|the|each player's|each opponent's|each other player's|each of your|each of your opponents') (upkeeps?|draw steps?|end steps?|combat|precombat main phases?|first main phases?|postcombat main phases?|second main phases?))$/.exec(
      c,
    );
  if (!m) return null;
  const whoseWord = m[2] ?? m[3] ?? (m[5] as string);
  const step = STEP_WORDS[(m[1] ?? m[4] ?? (m[6] as string)).replace(/s$/, "")];
  const whose: Who =
    whoseWord === "your" || whoseWord === "each of your"
      ? "you"
      : /opponent|other player/.test(whoseWord)
        ? "opponent"
        : "any";
  return step ? one({ event: "step", step, whose }) : null;
}

function readPlayerEvent(player: Who, verb: string, tail: string): Read | null {
  switch (verb.replace(/^searches$/, "search").replace(/s$/, "")) {
    case "cast": {
      let t = tail.replace(/^or cop(?:y|ies) /, "");
      let narrowed = false;
      // "... from your hand", "your second spell each turn": they only narrow.
      const from = /^(.*? spells?) (from .+)$/.exec(t);
      if (from) {
        if (!onlyNarrows(from[2] as string)) return null;
        t = from[1] as string;
        narrowed = true;
      }
      const nth = /^(?:your|their) (?:first|second|third|fourth) (.*spell) each turn$/.exec(t);
      if (nth) {
        t = `a ${nth[1] as string}`;
        narrowed = true;
      }
      const object = readObject(t, true);
      return object ? one({ event: "cast", player, object }, narrowed) : null;
    }
    case "draw": {
      if (tail === "a card" || tail === "one or more cards")
        return one({ event: "draw", player, exceptDrawStep: false });
      if (/^a card except the first one (?:you|they) draw in each of (?:your|their) draw steps$/.test(tail))
        return one({ event: "draw", player, exceptDrawStep: true });
      if (/^(?:your|their) (?:second|third) card each turn$/.test(tail))
        return one({ event: "draw", player, exceptDrawStep: false }, true);
      return null;
    }
    case "gain":
      if (tail === "life") return one({ event: "gainLife", player });
      if (tail === "or lose life")
        return {
          alts: [
            { event: "gainLife", player },
            { event: "loseLife", player },
          ],
          narrowed: false,
        };
      return tail === "life for the first time each turn" ? one({ event: "gainLife", player }, true) : null;
    case "lose":
      if (tail === "life") return one({ event: "loseLife", player });
      return tail === "life for the first time each turn" ? one({ event: "loseLife", player }, true) : null;
    case "discard":
      if (tail === "a card" || tail === "one or more cards") return one({ event: "discard", player });
      return /^(?:a|an|one or more) .+ cards?$/.test(tail) ? one({ event: "discard", player }, true) : null;
    case "sacrifice": {
      const object = readObject(tail);
      // CR 701.21a: a player sacrifices only permanents they control.
      return object && object.controller === "any" ? one({ event: "sacrifice", player, object }) : null;
    }
    case "play":
      return tail === "a land" ? one({ event: "playsLand", player }) : null;
    case "attack":
      if (tail === "" || tail === "with one or more creatures")
        return one({ event: "playerAttacks", player });
      return /^(?:with |a player$|one of your opponents$)/.test(tail)
        ? one({ event: "playerAttacks", player }, true)
        : null;
    case "tap": {
      const m = /^(.+) for mana$/.exec(tail);
      const object = m ? readObject(m[1] as string) : null;
      if (object?.controller !== "any" || object.self || object.attached) return null;
      return one({ event: "tappedForMana", object: { ...object, controller: player } });
    }
    case "search":
      return /^(?:your|their) library$/.test(tail) ? one({ event: "search", player }) : null;
    default:
      return null;
  }
}

const VERB =
  "enters?|dies?|leaves? the battlefield|attacks?|blocks?|becomes? blocked|deals?|is put into a graveyard from the battlefield|are put into a graveyard from the battlefield|becomes? tapped|becomes? untapped|is tapped for mana";

/** Events of an object the oracle has no description for; they may be one half of a condition it does read. */
const OTHER =
  "becomes? the target of|is dealt|is turned face up|transforms?|mutates?|explores?|is put into exile|specializes|becomes? monstrous|becomes? renowned";

function readObjectVerb(object: ObjectPattern, verb: string, tail: string): Read | null {
  switch (
    verb.replace(/^(enter|die|attack|block|deal|leave|become)s\b/, "$1").replace(/^are put/, "is put")
  ) {
    case "enter": {
      const m =
        /^(?:the battlefield)? ?(under your control|under an opponent's control)? ?(tapped|untapped|from .+)?$/.exec(
          tail,
        );
      if (!m || !onlyNarrows(m[2] ?? "")) return null;
      let o = object;
      if (m[1]) {
        if (object.controller !== "any" || object.self || object.attached) return null;
        o = { ...object, controller: m[1] === "under your control" ? "you" : "opponent" };
      }
      return one({ event: "enters", object: o }, m[2] !== undefined);
    }
    case "die":
      return tail === "" ? one({ event: "dies", object }) : null;
    case "leave the battlefield":
      return tail === "" ? one({ event: "leaves", object }) : null;
    case "is put into a graveyard from the battlefield":
      return tail === "" ? one({ event: "graveyard", object }) : null;
    case "attack": {
      if (tail === "" || tail === "a player") return one({ event: "attacks", object, defender: "any" });
      if (/^(?:alone$|a planeswalker$|a battle$|with )/.test(tail))
        return onlyNarrows(tail) ? one({ event: "attacks", object, defender: "any" }, true) : null;
      if (/^you(?: or a (?:planeswalker|permanent) you control)?$/.test(tail))
        return one({ event: "attacks", object, defender: "you" });
      if (
        /^(?:one of your opponents|an opponent|a player other than you)(?: or a planeswalker (?:they control|an opponent controls))?$/.test(
          tail,
        )
      )
        return one({ event: "attacks", object, defender: "opponent" });
      return null;
    }
    case "block":
      if (tail === "") return one({ event: "blocks", object });
      return /^(?:a|an) /.test(tail) ? one({ event: "blocks", object }, true) : null;
    case "become blocked":
      if (tail === "") return one({ event: "becomesBlocked", object });
      return /^by (?:a|an) /.test(tail) ? one({ event: "becomesBlocked", object }, true) : null;
    case "deal": {
      const m = /^(combat )?damage(?: to (.+))?$/.exec(tail);
      if (!m) return null;
      const combat = m[1] !== undefined;
      const to = m[2];
      // "a player or planeswalker" also covers planeswalkers: no probe damages one, so nothing is lost.
      if (to === undefined) return one({ event: "damage", object, combat, to: "any" });
      if (to === "a player" || to === "a player or planeswalker" || to === "a player or battle")
        return one({ event: "damage", object, combat, to: "player" });
      if (to === "an opponent" || to === "one of your opponents")
        return one({ event: "damage", object, combat, to: "opponent" });
      if (to === "you") return one({ event: "damage", object, combat, to: "you" });
      if (to === "a creature") return one({ event: "damage", object, combat, to: "creature" });
      return null;
    }
    case "become tapped":
      return tail === "" ? one({ event: "tapped", object }) : null;
    case "become untapped":
      return tail === "" ? one({ event: "untapped", object }) : null;
    case "is tapped for mana":
      return tail === "" ? one({ event: "tappedForMana", object }) : null;
    default:
      return null;
  }
}

/** One "when ..." clause without its turn suffix. */
function readClause(clause: string): Read | null {
  const c = clause.trim();
  if (/^at /i.test(c)) return readStep(c.replace(/^At/, "at"));
  const body = /^(?:when|whenever) (.+)$/i.exec(c)?.[1];
  if (!body) return null;
  const pm = new RegExp(`^(${PLAYER}) ([a-z]+)(?: (.+))?$`).exec(body);
  if (pm) {
    const who = WHO[pm[1] as string];
    const r = who ? readPlayerEvent(who, pm[2] as string, pm[3] ?? "") : null;
    if (r) return r;
  }
  // "~ and at least one other creature attack" (CR 508.1): it attacks, and so do that many others.
  const band = /^~ and at least (one|two|three|four) other creatures? attacks?$/.exec(body);
  if (band) {
    const others = ["one", "two", "three", "four"].indexOf(band[1] as string) + 1;
    return one({ event: "attacks", object: { ...NO_OBJECT, self: true }, defender: "any", others });
  }
  // "attacks, blocks, or becomes the target of a spell": a list of events of one subject.
  const listed = body.replace(new RegExp(`, (?:or )?(?=(?:${VERB}|${OTHER})(?: |,|$))`, "g"), " or ");
  const om = new RegExp(`^(.+?) (${VERB})(?: (.+))?$`).exec(listed);
  if (!om) return null;
  const object = readObject(om[1] as string);
  if (!object) return null;
  // "enters or attacks", "attacks or blocks", "blocks or becomes blocked": one subject, several events.
  const parts: [string, string][] = [];
  let verb = om[2] as string;
  let rest = om[3] ?? "";
  for (;;) {
    const next = new RegExp(`^(.*?)(?:^| )or (${VERB}|${OTHER})(?: (.+))?$`).exec(rest);
    if (!next) {
      parts.push([verb, rest]);
      break;
    }
    parts.push([verb, (next[1] as string).trim()]);
    verb = next[2] as string;
    rest = next[3] ?? "";
  }
  const alts: Bare[] = [];
  let narrowed = false;
  for (const [vb, tl] of parts) {
    // A half the oracle has no event for: it stands for "anything", whatever follows it.
    if (new RegExp(`^(?:${OTHER})$`).test(vb)) {
      alts.push({ event: "other" });
      continue;
    }
    const r = readObjectVerb(object, vb, tl);
    if (!r) return null;
    alts.push(...r.alts);
    narrowed ||= r.narrowed;
  }
  return { alts, narrowed };
}

/** Reads a whole trigger condition ("Whenever ... during your turn"). Null: not understood. */
export function readCondition(condition: string): readonly Alternative[] | null {
  const out: Alternative[] = [];
  // "When ~ enters and at the beginning of your upkeep": separate conditions of one ability.
  for (const piece of condition.split(/ (?:and|or) (?=(?:when|whenever|at the beginning of) )/i)) {
    let c = piece.trim();
    let turn: Who = "any";
    let narrowed = false;
    const during =
      / during (your turn|each of your turns|an opponent's turn|each opponent's turn|your opponents' turns|a turn other than your own)$/.exec(
        c,
      );
    if (during) {
      turn = /^(?:your turn|each of your turns)$/.test(during[1] as string) ? "you" : "opponent";
      c = c.slice(0, during.index);
    } else if (/ during /.test(c)) return null;
    const first = / for the first time (?:each turn|during each of your turns)$/.exec(c);
    if (first && !/ life for the first time each turn$/.test(c)) {
      c = c.slice(0, first.index);
      narrowed = true;
    }
    const r = readClause(c);
    if (!r) return null;
    for (const a of r.alts) out.push({ ...a, turn, narrowed: narrowed || r.narrowed } as Alternative);
  }
  return out.length > 0 ? out : null;
}

/** Every triggered ability printed as its own paragraph on the front face (CR 603.1). */
export function readTriggers(card: OracleCardInput): OracleAbility[] {
  const face = frontFace(card);
  const out: OracleAbility[] = [];
  // CR 717.2a: a Class's abilities under a level bar work only once it has that level.
  let levelled = false;
  for (const raw of selfText(face.name, face.text, /\bLegendary\b/.test(face.type)).split("\n")) {
    const line = raw.trim();
    if (/: Level \d+$/.test(line) || /^LEVEL \d/.test(line)) levelled = true;
    const start = START.exec(line);
    const sentence = start?.[2];
    if (!sentence) continue;
    const split = splitCondition(sentence);
    if (!split) {
      out.push({ text: line, sentence, condition: sentence, alternatives: null, narrowed: false });
      continue;
    }
    out.push({
      text: line,
      sentence,
      condition: split.condition,
      alternatives: readCondition(split.condition),
      narrowed:
        levelled ||
        (start[1] !== undefined && GATE.test(start[1])) ||
        /^(?:if|unless|while) /i.test(split.rest) ||
        // CR 113.6: an ability that speaks of "this card" may work only from another zone (Squee's graveyard).
        /\bthis card\b/i.test(line),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- verdicts

type Fit = "yes" | "no" | "maybe";

const and = (a: Fit, b: Fit): Fit =>
  a === "no" || b === "no" ? "no" : a === "maybe" || b === "maybe" ? "maybe" : "yes";
const rel = (who: Who, controller: number, seat: number): Fit =>
  who === "any" || (who === "you") === (controller === seat) ? "yes" : "no";

/** Does the object fit the description, for an ability controlled by this seat? */
export function fitsObject(p: ObjectPattern, o: OracleObject, controller: number): Fit {
  if (p.self) return o.isSource ? "yes" : "no";
  if (p.attached) return o.hostsSource ? "yes" : "no";
  if (o.isSource && p.orSelf) return "yes";
  if (o.isSource && p.another) return "no";
  if (rel(p.controller, controller, o.controller) === "no") return "no";
  if (p.anyOf.length > 0 && !p.anyOf.some((t) => o.types.includes(t))) return "no";
  if (p.noneOf.some((t) => o.types.includes(t))) return "no";
  if (!p.allOf.every((t) => o.types.includes(t))) return "no";
  if (p.token !== undefined && p.token !== o.token) return "no";
  return p.narrowed ? "maybe" : "yes";
}

function fitsAlternative(a: Alternative, s: OracleScenario): Fit {
  const e = s.event;
  const c = s.controller;
  const obj = (p: ObjectPattern, o: OracleObject): Fit => fitsObject(p, o, c);
  switch (a.event) {
    case "enters":
      return e.kind === "enters" ? obj(a.object, e.object) : "no";
    case "playsLand":
      return e.kind === "enters" && e.played === true ? rel(a.player, c, e.object.controller) : "no";
    case "other":
      return "maybe";
    case "dies":
      // CR 700.4: "dies" means "is put into a graveyard from the battlefield"; the description says of what.
      return e.kind === "leaves" && e.to === "graveyard" ? obj(a.object, e.object) : "no";
    case "leaves":
      return e.kind === "leaves" ? obj(a.object, e.object) : "no";
    case "graveyard":
      return e.kind === "leaves" && e.to === "graveyard" ? obj(a.object, e.object) : "no";
    case "sacrifice":
      return e.kind === "leaves" && e.sacrificed === true
        ? and(rel(a.player, c, e.object.controller), obj(a.object, e.object))
        : "no";
    case "attacks":
      if (e.kind !== "attacks" || (a.others !== undefined && (e.attackers ?? 1) - 1 < a.others)) return "no";
      return and(obj(a.object, e.object), rel(a.defender, c, e.defender));
    case "playerAttacks":
      return e.kind === "attacks" && e.first ? rel(a.player, c, e.object.controller) : "no";
    case "blocks":
      return e.kind === "blocks" ? obj(a.object, e.object) : "no";
    case "becomesBlocked":
      return e.kind === "becomesBlocked" ? obj(a.object, e.object) : "no";
    case "damage": {
      if (e.kind !== "damage" || (a.combat && !e.combat)) return "no";
      const o = obj(a.object, e.object);
      if (a.to === "any") return o;
      if (a.to === "creature")
        return e.toPlayer === null && (e.toTypes ?? []).includes("creature") ? o : "no";
      if (e.toPlayer === null) return "no";
      return a.to === "player" ? o : and(o, rel(a.to, c, e.toPlayer));
    }
    case "cast":
      return e.kind === "cast" ? and(rel(a.player, c, e.player), obj(a.object, e.object)) : "no";
    case "draw":
      if (e.kind !== "draw" || (a.exceptDrawStep && e.drawStep === true)) return "no";
      return rel(a.player, c, e.player);
    case "gainLife":
    case "loseLife":
    case "discard":
    case "search":
      return e.kind === a.event ? rel(a.player, c, e.player) : "no";
    case "step":
      return e.kind === "step" && e.step === a.step ? rel(a.whose, c, s.active) : "no";
    case "tappedForMana":
      return e.kind === "tappedForMana" ? obj(a.object, e.object) : "no";
    case "tapped":
    case "untapped":
      return e.kind === a.event ? obj(a.object, e.object) : "no";
  }
}

/** CR 603.2: does this ability trigger in this scenario? "unknown": the oracle can't tell from what it read. */
export function verdict(ability: OracleAbility, s: OracleScenario): Verdict {
  if (!ability.alternatives) return "unknown";
  let maybe = false;
  for (const a of ability.alternatives) {
    let fit = fitsAlternative(a, s);
    if (fit !== "no") fit = and(fit, rel(a.turn, s.controller, s.active));
    if (fit === "yes" && (a.narrowed || ability.narrowed)) fit = "maybe";
    if (fit === "yes") return "fires";
    if (fit === "maybe") maybe = true;
  }
  return maybe ? "unknown" : "silent";
}
