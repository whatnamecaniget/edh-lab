/**
 * Trigger conditions (CR 603.1): the words after "When", "Whenever" or "At" up to the comma. Each template
 * also tells the effect parser what "it" and "that player" mean in the effect.
 */
import { parseFilter } from "./filter.ts";
import type { ParseCtx } from "./refs.ts";
import type { AttackDefender, Bend, Filter, Step, Trigger, TriggerSubject } from "./types.ts";

export interface ParsedTrigger {
  readonly trigger: Trigger;
}

const SELF: TriggerSubject = { kind: "Self" };

type Who = "you" | "opponent" | "any";

function who(word: string): Who | null {
  if (word === "you") return "you";
  if (word === "an opponent" || word === "opponents") return "opponent";
  if (word === "a player" || word === "each player") return "any";
  return null;
}

/** "a creature you control", "another nontoken creature", "one or more Elves you control" → subject. */
function subject(text: string, ctx: ParseCtx): TriggerSubject | null {
  if (text === "~") {
    ctx.it = { kind: "Self" };
    return SELF;
  }
  if (/^(?:enchanted|equipped) (?:creature|permanent|land)$/.test(text)) {
    ctx.it = { kind: "Attached" };
    return { kind: "Attached" };
  }
  const orSelf = /^~ or (another .+)$/.exec(text);
  if (orSelf) {
    const inner = subject(orSelf[1] as string, ctx);
    if (inner === null || inner.kind !== "Filter") return null;
    ctx.it = { kind: "TriggerObject" };
    return { kind: "Filter", filter: inner.filter, orSelf: true };
  }
  const m = /^(a|an|another|one or more|one or more other) (.+)$/.exec(text);
  if (!m) return null;
  let desc = m[2] as string;
  let controller: Filter["controller"];
  const under = / under (your|an opponent's) control$/.exec(desc);
  if (under) {
    controller = under[1] === "your" ? "you" : "opponent";
    desc = desc.slice(0, under.index);
  }
  const f = parseFilter(desc);
  if (f === null) return null;
  let filter: Filter = f;
  if (m[1] === "another" || (m[1] as string).endsWith("other")) filter = { ...filter, other: true };
  if (controller !== undefined) filter = { ...filter, controller };
  if ((m[1] as string).startsWith("one or more")) {
    // a batch: "it" / "that creature" has no single referent, so anaphora stays unparsed (Manual)
    ctx.it = null;
    return { kind: "Filter", filter, oneOrMore: true };
  }
  ctx.it = { kind: "TriggerObject" };
  // "Whenever a creature an opponent controls enters, … that player": the opponent who controls it
  if (filter.controller === "opponent") ctx.player = { kind: "ControllerOf", of: { kind: "TriggerObject" } };
  return { kind: "Filter", filter };
}

const STEP_NAMES: Readonly<Record<string, Step>> = {
  upkeep: "Upkeep",
  "draw step": "Draw",
  "end step": "End",
  "precombat main phase": "PrecombatMain",
  "first main phase": "PrecombatMain",
};

function parseAt(cond: string, ctx: ParseCtx): Trigger | null {
  let m: RegExpExecArray | null;
  m =
    /^the beginning of (your|each|each player's|each opponent's|the) (upkeep|draw step|end step|precombat main phase|first main phase)$/.exec(
      cond,
    );
  if (m) {
    const step = STEP_NAMES[m[2] as string] as Step;
    const w = m[1] as string;
    if (w === "the" && step !== "End") return null;
    const whose = w === "your" ? "you" : w === "each opponent's" ? "opponent" : "each";
    if (whose !== "you") ctx.player = { kind: "TriggerPlayer" };
    return { kind: "Step", step, whose };
  }
  if (/^the beginning of (?:each of )?your (?:postcombat|second) main phases?$/.test(cond))
    return { kind: "Step", step: "PostcombatMain", whose: "you" };
  // T-197: Belbe, Corrupted Observer ("each postcombat main phase": every player's, CR 505.1a).
  if (/^the beginning of (?:each|each player's) (?:postcombat|second) main phase$/.test(cond)) {
    ctx.player = { kind: "TriggerPlayer" };
    return { kind: "Step", step: "PostcombatMain", whose: "each" };
  }
  if (/^the beginning of combat on your turn$/.test(cond))
    return { kind: "Step", step: "BeginningOfCombat", whose: "you" };
  if (/^the beginning of each combat$/.test(cond))
    return { kind: "Step", step: "BeginningOfCombat", whose: "each" };
  if (/^(?:the )?end of combat$/.test(cond)) return { kind: "Step", step: "EndOfCombat", whose: "each" };
  return null;
}

const EVENT_VERBS =
  "enters|enter|dies|die|attacks|attack|blocks|becomes blocked|leaves the battlefield|is put into a graveyard from the battlefield";

function single(event: string, subj: TriggerSubject): Trigger | null {
  switch (event) {
    case "enters":
    case "enter":
      return { kind: "EntersBattlefield", subject: subj };
    case "dies":
    case "die":
    case "is put into a graveyard from the battlefield":
      return { kind: "Dies", subject: subj };
    case "attacks":
    case "attack":
      return { kind: "Attacks", subject: subj };
    case "blocks":
      return { kind: "Blocks", subject: subj };
    case "becomes blocked":
      return { kind: "BecomesBlocked", subject: subj };
    case "leaves the battlefield":
      return { kind: "LeavesBattlefield", subject: subj };
    default:
      return null;
  }
}

const COUNT_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};

/** T-183b: "you", "you or a planeswalker you control", "a player", "one of your opponents" after "attacks". */
function attackDefender(text: string): AttackDefender | null {
  if (text === "you") return "you";
  if (/^you or (?:a|one or more) planeswalkers? you control$/.test(text)) return "yours";
  if (text === "a player") return "player";
  if (text === "one of your opponents" || text === "an opponent") return "opponent";
  return null;
}

/**
 * T-183b, CR 508.1, 508.3: "you attack [a player] [with N or more <creatures>]", "a player attacks [you] …",
 * "~ attacks alone / you / a player", "~ and at least N other creatures attack".
 */
function parseAttack(cond: string, ctx: ParseCtx): Trigger | null {
  let m =
    /^(you|an opponent|a player) attacks?(?: (a player|you))?(?: with (one|two|three|four|five|six|seven) or more (.+))?$/.exec(
      cond,
    );
  if (m) {
    const player = who(m[1] as string);
    if (player === null) return null;
    let withF: Filter | undefined;
    if (m[4] !== undefined) {
      if (/\b(?:other|another)\b/.test(m[4] as string)) return null;
      const f = parseFilter(m[4] as string);
      if (f === null || [...(f.types ?? []), ...(f.subtypes ?? [])].length === 0) return null;
      // "creatures" alone narrows nothing: every attacker is a creature (CR 506.3)
      withF = f.text === "creatures" ? undefined : f;
    }
    const defender = m[2] === undefined ? undefined : m[2] === "you" ? "you" : "player";
    if (defender === "you" && player === "you") return null;
    if (player !== "you") ctx.player = { kind: "TriggerPlayer" };
    // CR 508.3e: "Whenever you attack a player, … that player …": the player attacked (one trigger per player).
    else if (defender === "player") ctx.player = { kind: "DefendingPlayer" };
    const min = m[3] === undefined ? 1 : (COUNT_WORDS[m[3] as string] as number);
    return {
      kind: "YouAttack",
      ...(player !== "you" ? { player } : {}),
      ...(defender ? { defender } : {}),
      ...(min > 1 ? { min } : {}),
      ...(withF ? { with: withF } : {}),
    };
  }
  m = /^~ and at least (one|two|three|four) other creatures? attack$/.exec(cond);
  if (m) {
    ctx.it = { kind: "Self" };
    return { kind: "Attacks", subject: SELF, others: COUNT_WORDS[m[1] as string] as number };
  }
  m = /^(.+?) attacks (alone|.+)$/.exec(cond);
  if (m) {
    const tail = m[2] as string;
    const defender = tail === "alone" ? null : attackDefender(tail);
    if (tail !== "alone" && defender === null) return null;
    const subj = subject(m[1] as string, ctx);
    if (subj === null || (subj.kind === "Filter" && subj.oneOrMore)) return null;
    return tail === "alone"
      ? { kind: "Attacks", subject: subj, alone: true }
      : { kind: "Attacks", subject: subj, defender: defender as AttackDefender };
  }
  return null;
}

function parseWhen(raw: string, ctx: ParseCtx): Trigger | null {
  // CR 102.3: in a free-for-all game every other player is an opponent ("Whenever another player casts a spell").
  const cond = raw.replace(/^another player /, "an opponent ");
  let m: RegExpExecArray | null;
  if (/^you cast (?:~|this spell)$/.test(cond)) return { kind: "Cast", caster: "you", self: true };
  if (/^you cycle (?:~|this card)$/.test(cond)) return { kind: "Cycled" };
  if (cond === "~ attacks for the first time each turn") {
    ctx.it = { kind: "Self" };
    return { kind: "Attacks", subject: SELF, firstEachTurn: true };
  }
  if (cond === "~ enters untapped") {
    ctx.it = { kind: "Self" };
    return { kind: "EntersBattlefield", subject: SELF, untapped: true };
  }
  if (cond === "~ becomes tapped") {
    ctx.it = { kind: "Self" };
    return { kind: "BecomesTapped", subject: SELF };
  }
  // T-183a: "Whenever a permanent you control enters tapped" (Amulet of Vigor, Tiller Engine): CR 614.12, the
  // entering replacements decide; entering tapped isn't becoming tapped (CR 603.2e).
  m = /^(.+?) enters tapped$/.exec(cond);
  if (m && m[1] !== "~") {
    const subj = subject(m[1] as string, ctx);
    if (subj !== null) {
      ctx.it = { kind: "TriggerObject" };
      return { kind: "EntersBattlefield", subject: subj, tapped: true };
    }
  }
  if (/^~ is put into a graveyard from anywhere$/.test(cond)) {
    ctx.it = { kind: "Self" };
    return { kind: "PutIntoGraveyard", subject: SELF };
  }
  m = /^(.+?) is dealt damage$/.exec(cond);
  if (m) {
    const subj = subject(m[1] as string, ctx);
    if (subj !== null) return { kind: "DealtDamage", subject: subj };
  }
  m = /^(you|an opponent|a player) discards? a card$/.exec(cond);
  if (m) {
    const player = who(m[1] as string);
    if (player !== null) {
      if (player !== "you") ctx.player = { kind: "TriggerPlayer" };
      return { kind: "Discards", player };
    }
  }
  m = /^(you|an opponent|a player) discards? an? (.+ card)$/.exec(cond);
  if (m) {
    const player = who(m[1] as string);
    const f = parseFilter(m[2] as string, "hand");
    if (player !== null && f !== null && f.zone === "hand") {
      if (player !== "you") ctx.player = { kind: "TriggerPlayer" };
      ctx.it = { kind: "TriggerObject" };
      return { kind: "Discards", player, filter: f };
    }
  }
  m = /^(you|an opponent|a player) (searches (?:their|your) library|search your library|plays? a land)$/.exec(
    cond,
  );
  if (m) {
    const player = who(m[1] as string);
    if (player !== null) {
      if (player !== "you") ctx.player = { kind: "TriggerPlayer" };
      return /search/.test(m[2] as string) ? { kind: "Searches", player } : { kind: "PlaysLand", player };
    }
  }
  if (/^enchanted (?:land|Forest|Plains|Island|Swamp|Mountain) is tapped for mana$/.test(cond)) {
    ctx.it = { kind: "Attached" };
    return { kind: "TappedForMana", subject: { kind: "Attached" } };
  }
  m = /^you tap an? (Plains|Island|Swamp|Mountain|Forest|land|creature) for mana$/.exec(cond);
  if (m) {
    const f = parseFilter(`${m[1] as string} you control`);
    if (f !== null) return { kind: "TappedForMana", subject: { kind: "Filter", filter: f } };
  }
  if (cond === "~ becomes untapped") {
    ctx.it = { kind: "Self" };
    return { kind: "BecomesUntapped", subject: SELF };
  }
  if (cond === "you create a token") return { kind: "TokensCreated", creator: "you" };
  m = /^you create one or more (.+ tokens)$/.exec(cond);
  if (m) {
    const f = parseFilter(m[1] as string);
    if (f !== null) return { kind: "TokensCreated", creator: "you", filter: f };
  }
  // T-193: "Whenever you waterbend, earthbend, firebend, or airbend" (CR 701.65b, 701.66b, 701.67c).
  m =
    /^you ((?:waterbend|earthbend|firebend|airbend)(?:,? (?:or )?(?:waterbend|earthbend|firebend|airbend))*)$/.exec(
      cond,
    );
  if (m) {
    const bends = (m[1] as string).match(/waterbend|earthbend|firebend|airbend/g) as Bend[];
    return { kind: "Bends", bends: [...new Set(bends)] };
  }
  m = /^~ becomes level (\d)$/.exec(cond);
  if (m) return { kind: "ClassLevel", level: Number(m[1]) };
  m = /^(you|an opponent|a player) casts? a spell from (exile|anywhere other than (?:your|their) hand)$/.exec(
    cond,
  );
  if (m) {
    const caster = who(m[1] as string);
    if (caster !== null) {
      ctx.it = { kind: "TriggerObject" };
      if (caster !== "you") ctx.player = { kind: "TriggerPlayer" };
      return {
        kind: "Cast",
        caster,
        filter: { zone: "stack", text: "spell" },
        self: false,
        from: m[2] === "exile" ? "exile" : "notHand",
      };
    }
  }
  m = new RegExp(`^(.+?) (${EVENT_VERBS})(?: or (${EVENT_VERBS}))?$`).exec(cond);
  if (m) {
    const subj = subject(m[1] as string, ctx);
    if (subj !== null) {
      const a = single(m[2] as string, subj);
      const b = m[3] === undefined ? null : single(m[3], subj);
      if (a !== null && m[3] === undefined) return a;
      if (a !== null && b !== null) return { kind: "AnyOf", triggers: [a, b] };
    }
  }
  m =
    /^(.+?) deals? (combat )?damage to (a player|an opponent|one of your opponents|a creature|a player or planeswalker|one or more players)$/.exec(
      cond,
    );
  if (m) {
    const subj = subject(m[1] as string, ctx);
    if (subj !== null) {
      const target = m[3] as string;
      // "a player or planeswalker" (Psychic Frog) is read as a player: read as "any" it also triggered on damage to
      // a creature (T-196a). Combat damage to a planeswalker doesn't trigger it yet (engine-gaps.md).
      const to =
        target === "an opponent" || target === "one of your opponents"
          ? "opponent"
          : target === "a creature"
            ? "creature"
            : "player";
      if (to !== "creature") ctx.player = { kind: "TriggerPlayer" };
      return { kind: "DealsDamage", subject: subj, combatOnly: m[2] !== undefined, to };
    }
  }
  if (/^you attack$/.test(cond)) return { kind: "YouAttack" };
  if (/\battacks?\b/.test(cond)) {
    const attack = parseAttack(cond, ctx);
    if (attack !== null) return attack;
  }
  m = /^(you|an opponent|a player) (casts?|cast or copy) (a|an|another) (.+)$/.exec(cond);
  // T-197: "… spell from your hand / graveyard / library": the zone it was cast from (CR 601.2a), kept apart from
  // the filter (which can't say where a spell came from).
  const zone = m ? /^(.+?) from (?:your|their) (hand|graveyard|library)$/.exec(m[4] as string) : null;
  const spellText = zone ? (zone[1] as string) : (m?.[4] ?? "");
  if (m && /\bfrom\b/.test(spellText)) m = null;
  if (m) {
    const caster = who(m[1] as string);
    const parsed = parseFilter(spellText, "stack");
    // T-183b: "another Vampire spell" (Edgar Markov's eminence): not this card being cast (CR 109.2)
    const f = parsed && m[3] === "another" ? { ...parsed, other: true } : parsed;
    if (caster !== null && f !== null && f.zone === "stack") {
      ctx.it = { kind: "TriggerObject" };
      if (caster !== "you") ctx.player = { kind: "TriggerPlayer" };
      const from = zone?.[2] as "hand" | "graveyard" | "library" | undefined;
      const base = { kind: "Cast" as const, caster, filter: f, self: false, ...(from ? { from } : {}) };
      return m[2] === "cast or copy" ? { ...base, orCopy: true } : base;
    }
  }
  m = /^(you|an opponent|a player) casts? (?:your|their) (first|second|third) (.+?) each turn$/.exec(cond);
  if (m) {
    const caster = who(m[1] as string);
    const f = parseFilter(m[3] as string, "stack");
    if (caster !== null && f !== null && f.zone === "stack") {
      ctx.it = { kind: "TriggerObject" };
      if (caster !== "you") ctx.player = { kind: "TriggerPlayer" };
      return {
        kind: "Cast",
        caster,
        filter: f,
        self: false,
        nth: m[2] === "first" ? 1 : m[2] === "second" ? 2 : 3,
      };
    }
  }
  m = /^(an opponent|a player) draws (?:their|his or her) (second|third) card each turn$/.exec(cond);
  if (m) {
    const player = who(m[1] as string);
    if (player !== null) {
      ctx.player = { kind: "TriggerPlayer" };
      return { kind: "Draws", player, nth: m[2] === "second" ? 2 : 3 };
    }
  }
  m = /^(you|an opponent|a player) draws? (?:a card|your (second|third) card each turn)$/.exec(cond);
  if (m) {
    const player = who(m[1] as string);
    if (player !== null) {
      if (player !== "you") ctx.player = { kind: "TriggerPlayer" };
      if (m[2] !== undefined) return { kind: "Draws", player, nth: m[2] === "second" ? 2 : 3 };
      return { kind: "Draws", player };
    }
  }
  m = /^(you|an opponent|a player) gains? life$/.exec(cond);
  if (m) {
    const player = who(m[1] as string);
    if (player !== null) return { kind: "GainLife", player };
  }
  m = /^(you|an opponent|a player) loses? life$/.exec(cond);
  if (m) {
    const player = who(m[1] as string);
    if (player !== null) {
      if (player !== "you") ctx.player = { kind: "TriggerPlayer" };
      return { kind: "LosesLife", player };
    }
  }
  m = /^(you|a player|an opponent) sacrifices? (.+)$/.exec(cond);
  if (m) {
    const subj = subject(m[2] as string, ctx);
    if (subj !== null && subj.kind === "Filter") {
      const controller: Filter["controller"] =
        m[1] === "you" ? "you" : m[1] === "an opponent" ? "opponent" : undefined;
      if (m[1] !== "you") ctx.player = { kind: "TriggerPlayer" };
      const filter = controller === undefined ? subj.filter : { ...subj.filter, controller };
      return { kind: "Sacrificed", subject: { kind: "Filter", filter } };
    }
  }
  m = /^(?:one or more|a) (\+1\/\+1|-1\/-1) counters? (?:is|are) put on (.+)$/.exec(cond);
  if (m) {
    const subj = subject(m[2] as string, ctx);
    if (subj !== null) return { kind: "CountersPut", subject: subj, counter: m[1] as string };
  }
  // T-197: "Whenever one or more [creature] cards leave your graveyard" (Ark of Hunger, Murktide Regent; CR 603.10a).
  m = /^(one or more|a|an) (?:(.+?) )?cards? leaves? (your|an opponent's|a player's|a) graveyard$/.exec(cond);
  if (m) {
    const kind = m[2] === undefined ? null : parseFilter(`${m[2]} card`, "graveyard");
    if (m[2] === undefined || kind !== null) {
      const w = m[3] as string;
      return {
        kind: "LeavesGraveyard",
        whose: w === "your" ? "you" : w === "an opponent's" ? "opponent" : "any",
        ...(kind ? { filter: kind } : {}),
        oneOrMore: m[1] === "one or more",
      };
    }
  }
  // T-197: "Whenever you put one or more +1/+1 counters on a creature you control" (Terrasymbiosis, CR 122.6a).
  m = /^you put (?:one or more |a |an )?(?:(\+1\/\+1|-1\/-1|[a-z]+) )?counters? on (.+)$/.exec(cond);
  if (m) {
    const subj = subject(m[2] as string, ctx);
    if (subj !== null)
      return { kind: "CountersPut", subject: subj, ...(m[1] ? { counter: m[1] } : {}), by: "you" };
  }
  return null;
}

/**
 * "… during your turn" / "… during an opponent's turn" at the end of a trigger condition (Suki, Courageous Rescuer;
 * Katara, Waterbending Master): the condition without it and whose turn it names (T-195, CR 603.2).
 */
export function splitTurnQualifier(cond: string): { cond: string; during: "you" | "opponent" } | null {
  const m =
    /^(.+?) during (your turn|each of your turns|an opponent's turn|each opponent's turn|one of your opponents' turns)$/.exec(
      cond,
    );
  if (!m) return null;
  return { cond: m[1] as string, during: /opponent/.test(m[2] as string) ? "opponent" : "you" };
}

/** Parses "When/Whenever/At" + condition. Returns null when no template matches. */
export function parseTriggerCondition(word: string, cond: string, ctx: ParseCtx): Trigger | null {
  if (word === "At") return parseAt(cond, ctx);
  return parseWhen(cond, ctx);
}
