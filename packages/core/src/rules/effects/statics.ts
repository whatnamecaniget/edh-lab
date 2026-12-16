/**
 * More static and replacement templates (T-166b): "as ~ enters, choose …", doublers, cost increases,
 * characteristic-defining P/T, "for each" anthems, untap and flash grants, attack taxes and trigger doublers.
 * Every template consumes the whole line; anything else falls through to the older templates or Manual.
 */

import { parseCopyExcept } from "./copy.ts";
import { parseCost } from "./cost.ts";
import { parseCondition } from "./effect.ts";
import { parseFilter } from "./filter.ts";
import { newCtx, parseAmount, parseEqualTo, parseObjectRef } from "./refs.ts";
import { COLOUR_WORDS, GRANTABLE_KEYWORDS, NUM } from "./text.ts";
import type { Amount, Condition, Filter, Replacement, StaticEffect } from "./types.ts";

/** One parsed line part: a static effect or a replacement effect. */
export type StaticPart =
  | { readonly kind: "Static"; readonly effect: StaticEffect }
  | { readonly kind: "Replacement"; readonly replacement: Replacement };

const st = (effect: StaticEffect): StaticPart => ({ kind: "Static", effect });
const rep = (replacement: Replacement): StaticPart => ({ kind: "Replacement", replacement });

const CHOICES: Readonly<Record<string, Extract<Replacement, { kind: "ChooseAsEnters" }>["choice"]>> = {
  color: "colour",
  "creature type": "creatureType",
  "card type": "cardType",
  "basic land type": "basicLandType",
  player: "player",
  opponent: "opponent",
};

/** "As ~ enters, choose a color [other than blue]" (CR 614.12). */
function chooseAsEnters(text: string): StaticPart | null {
  const m =
    /^As (?:~|it) enters, choose an? (color|creature type|card type|basic land type|player|opponent)(?: other than (white|blue|black|red|green))?$/.exec(
      text,
    );
  if (m) {
    const choice = CHOICES[m[1] as string];
    if (choice === undefined) return null;
    if (m[2] !== undefined && choice !== "colour") return null;
    const except = m[2] === undefined ? undefined : COLOUR_WORDS[m[2]];
    return rep(
      except === undefined ? { kind: "ChooseAsEnters", choice } : { kind: "ChooseAsEnters", choice, except },
    );
  }
  if (text === "As ~ enters, choose artifact, creature, enchantment, instant, or sorcery")
    return rep({
      kind: "ChooseAsEnters",
      choice: "cardType",
      options: ["Artifact", "Creature", "Enchantment", "Instant", "Sorcery"],
    });
  return null;
}

/** "Spells your opponents cast cost {1} more to cast", "Creature spells you cast of the chosen type cost {1} less". */
function costChange(text: string): StaticPart | null {
  const m =
    /^(?:(.+?) )?[Ss]pells(?: (you cast|your opponents cast))?( of the chosen type| with (?:power|mana value) \d+ or (?:greater|less))?(?: (you cast|your opponents cast))? cost \{(\d+)\} (more|less) to cast$/.exec(
      text,
    );
  if (!m) return null;
  if (m[2] !== undefined && m[4] !== undefined) return null;
  const caster = m[2] ?? m[4];
  const desc = (m[1] ?? "").replace(/ and /g, " or ");
  const lower = desc.charAt(0).toLowerCase() + desc.slice(1);
  // "Angel spells" keeps its capital (a subtype); "Noncreature spells" is read in lower case
  const f =
    parseFilter(`${desc.length > 0 ? `${desc} ` : ""}spells${m[3] ?? ""}`, "stack") ??
    parseFilter(`${lower.length > 0 ? `${lower} ` : ""}spells${m[3] ?? ""}`, "stack");
  if (f === null || f.zone !== "stack") return null;
  const who = caster === "you cast" ? "you" : caster === "your opponents cast" ? "opponents" : "each";
  const amount = Number(m[5]);
  if (m[6] === "more") return st({ kind: "CostIncrease", spells: f, amount, who });
  return st({ kind: "CostReduction", spells: f, amount, who });
}

/** CR 604.3: "~'s power and toughness are each equal to …", "~'s power is equal to …". */
function characteristicPT(text: string): StaticPart | null {
  const m = /^~'s (power and toughness are each|power is|toughness is) equal to (.+)$/.exec(text);
  if (!m) return null;
  const amount = parseEqualTo(m[2] as string, newCtx({ kind: "Self" }));
  if (amount === null) return null;
  if (m[1] === "power is") return st({ kind: "CharacteristicPT", power: amount });
  if (m[1] === "toughness is") return st({ kind: "CharacteristicPT", toughness: amount });
  return st({ kind: "CharacteristicPT", power: amount, toughness: amount });
}

/** "Equipped creature gets +1/+1 for each artifact you control" (layer 7c). */
function perAnthem(text: string): StaticPart | null {
  const m = /^(.+?) gets? \+(\d+)\/\+(\d+) for each (.+)$/.exec(text);
  if (!m) return null;
  const subject = m[1] as string;
  const ctx = newCtx();
  let what = null;
  if (subject === "~") what = { kind: "Self" } as const;
  else if (/^(?:Enchanted|Equipped) creature$/.test(subject)) what = { kind: "Attached" } as const;
  else return null;
  const per: Filter | null = parseFilter(m[4] as string);
  void ctx;
  if (per === null || per.zone === "stack") return null;
  return st({ kind: "Anthem", what, power: Number(m[2]), toughness: Number(m[3]), keywords: [], per });
}

const TRIGGER_EVENTS: Readonly<Record<string, "EntersBattlefield" | "Dies" | "Attacks">> = {
  dying: "Dies",
  entering: "EntersBattlefield",
  "entering the battlefield": "EntersBattlefield",
  attacking: "Attacks",
};

/** CR 603.2d: "If a creature dying causes a triggered ability of a permanent you control to trigger, …". */
function triggerAdditional(text: string): StaticPart | null {
  const m =
    /^If an? (.+?) (dying|entering the battlefield|entering|attacking) causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time$/.exec(
      text,
    );
  if (!m) return null;
  const f = parseFilter(m[1] as string);
  const event = TRIGGER_EVENTS[m[2] as string];
  if (f === null || event === undefined || f.controller !== undefined) return null;
  return st({ kind: "TriggerAdditional", event, filter: f, controller: "you" });
}

/** CR 614.1a doublers and the other "If … would … instead" lines this module reads. */
function modify(text: string): StaticPart | null {
  if (
    text ===
      "If one or more tokens would be created under your control, twice that many of those tokens are created instead" ||
    text ===
      "If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead"
  )
    return rep({ kind: "Modify", what: "tokens", mode: "multiply", factor: 2, controller: "you" });
  if (
    text ===
    "If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead"
  )
    return rep({
      kind: "Modify",
      what: "counters",
      mode: "multiply",
      factor: 2,
      on: { zone: "battlefield", controller: "you", text: "permanent you control" },
    });
  if (text === "If you would gain life, you gain twice that much life instead")
    return rep({ kind: "Modify", what: "lifeGain", mode: "multiply", factor: 2 });
  let m =
    /^If one or more \+1\/\+1 counters would be put on (an? .+? you control|another .+? you control), (twice that many|that many plus one) \+1\/\+1 counters are put on (?:it|that creature|that permanent) instead$/.exec(
      text,
    );
  if (m) {
    const desc = (m[1] as string).replace(/^an? /, "").replace(/^another /, "other ");
    const f = parseFilter(desc);
    if (f === null || f.controller !== "you") return null;
    return rep(
      m[2] === "twice that many"
        ? { kind: "Modify", what: "counters", mode: "multiply", factor: 2, counter: "+1/+1", on: f }
        : { kind: "Modify", what: "counters", mode: "plusOne", counter: "+1/+1", on: f },
    );
  }
  m =
    /^If (a source you control|a source) would deal (noncombat )?damage to (a permanent or player|an opponent or a permanent an opponent controls), it deals (double|triple) that damage(?: to that (?:permanent or player|player or permanent))? instead$/.exec(
      text,
    );
  if (m) {
    const base = {
      kind: "Modify" as const,
      what: "damage" as const,
      mode: "multiply" as const,
      factor: m[4] === "double" ? 2 : 3,
      sources: m[1] === "a source" ? ("any" as const) : ("yours" as const),
      to: m[3] === "a permanent or player" ? ("any" as const) : ("opponents" as const),
    };
    return rep(m[2] !== undefined ? { ...base, noncombatOnly: true } : base);
  }
  if (
    text ===
    "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead"
  )
    return rep({ kind: "ShuffleInsteadOfGraveyard" });
  return null;
}

/** CR 118.9 alternative costs: "[If …,] you may … rather than pay ~'s mana cost", "… cast ~ without paying its mana cost". */
function alternativeCost(text: string): StaticPart | null {
  const free = /^If (.+?), you may cast ~ without paying its mana cost$/.exec(text);
  if (free) {
    const condition = parseCondition(free[1] as string, newCtx());
    const cost = { mana: "", tap: false, untap: false, parts: [], text: "" };
    return st({ kind: "AlternativeCost", cost, condition });
  }
  const m = /^(?:If (.+?), y|Y)ou may (.+?) rather than pay ~'s mana cost$/.exec(text);
  if (!m) return null;
  const costText = (m[2] as string)
    .split(" and ")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(", ");
  const cost = parseCost(costText, newCtx());
  if (m[1] === undefined) return st({ kind: "AlternativeCost", cost });
  return st({ kind: "AlternativeCost", cost, condition: parseCondition(m[1], newCtx()) });
}

/** CR 707.9 clones: "You may have ~ enter [tapped] as a copy of any creature on the battlefield [, except …]". */
function enterAsCopy(text: string): StaticPart | null {
  const m =
    /^You may have ~ enter( tapped)? as a copy of (any .+? on the battlefield|any .+? in a graveyard|an? .+? you control|a creature an opponent controls)(?:, except (.+))?$/.exec(
      text,
    );
  if (!m) return null;
  const of = parseFilter((m[2] as string).replace(/^(?:any|an?) /, ""));
  if (of === null || of.mv !== undefined || of.power !== undefined) return null;
  const except = m[3] === undefined ? undefined : parseCopyExcept(m[3]);
  if (except === null) return null;
  const base = { kind: "EnterAsCopy" as const, of, tapped: m[1] !== undefined };
  return rep(except === undefined ? base : { ...base, except });
}

/** Lines that are one sentence of data. */
function simple(text: string): StaticPart | null {
  let m: RegExpExecArray | null;
  if (text === "~ is the chosen type in addition to its other types") return st({ kind: "IsChosenType" });
  if (text === "You may play lands from your graveyard") return st({ kind: "PlayLandsFromGraveyard" });
  if (text === "You may look at the top card of your library any time")
    return st({ kind: "LookAtTopAnyTime" });
  if (text === "Your opponents can't cast spells during your turn")
    return st({ kind: "CantCast", who: "opponents", during: "yourTurn" });
  if (
    text ===
    "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments"
  )
    return st({
      kind: "CantCast",
      who: "opponents",
      during: "yourTurn",
      orActivateOf: ["Artifact", "Creature", "Enchantment"],
    });
  if (text === "You may play two additional lands on each of your turns")
    return st({ kind: "AdditionalLand", count: 2 });
  if (text === "Each player may play an additional land on each of their turns")
    return st({ kind: "AdditionalLand", count: 1, each: true });
  if (text === "Players can't gain life") return st({ kind: "CantGainLife", who: "each" });
  if (text === "Your opponents can't gain life") return st({ kind: "CantGainLife", who: "opponents" });
  if (text === "~ attacks each combat if able")
    return st({ kind: "AttacksEachCombat", what: { kind: "Self" } });
  // T-193, layer 4 (CR 613.1d): "Nontoken artifacts you control are lands in addition to their other types."
  m = /^(.+) are (lands|artifacts|creatures|enchantments) in addition to their other types$/.exec(text);
  if (m) {
    const f = parseFilter((m[1] as string).charAt(0).toLowerCase() + (m[1] as string).slice(1));
    const type = (
      { lands: "Land", artifacts: "Artifact", creatures: "Creature", enchantments: "Enchantment" } as const
    )[m[2] as "lands" | "artifacts" | "creatures" | "enchantments"];
    if (f !== null && f.zone === "battlefield")
      return st({ kind: "AddTypes", what: { kind: "All", filter: f }, types: [type] });
  }
  m = /^Each land is an? (Plains|Island|Swamp|Mountain|Forest) in addition to its other land types$/.exec(
    text,
  );
  if (m)
    return st({
      kind: "AddSubtypes",
      what: { kind: "All", filter: { zone: "battlefield", types: ["Land"], text: "each land" } },
      subtypes: [m[1] as string],
    });
  m = /^(Enchanted creature|Equipped creature|Creatures you control with .+) can't be blocked$/.exec(text);
  if (m) {
    const subj = m[1] as string;
    if (/^(?:Enchanted|Equipped) creature$/.test(subj))
      return st({ kind: "CantBeBlocked", what: { kind: "Attached" } });
    const f = parseFilter(subj.charAt(0).toLowerCase() + subj.slice(1));
    if (f !== null && f.controller === "you")
      return st({ kind: "CantBeBlocked", what: { kind: "All", filter: f } });
  }
  m =
    /^If a triggered ability of (an? .+?|equipped creature|another .+?) triggers, (?:that ability|it) triggers an additional time$/.exec(
      text,
    );
  if (m && !/ or another /.test(m[1] as string)) {
    const desc = m[1] as string;
    if (desc === "equipped creature")
      return st({ kind: "TriggerAdditionalFrom", source: { kind: "Attached" } });
    const f = parseFilter(desc.replace(/^an? /, "").replace(/^another /, "other "));
    if (f !== null && f.zone === "battlefield")
      return st({ kind: "TriggerAdditionalFrom", source: { kind: "All", filter: f } });
  }
  m = /^Activated abilities of (.+?) can't be activated$/.exec(text);
  if (m) {
    const f = parseFilter(m[1] as string);
    if (f !== null && f.zone === "battlefield")
      return st({ kind: "ActivatedAbilities", of: f, cantActivate: true });
  }
  m =
    /^Activated abilities of (.+?) cost \{(\d)\} less to activate\. This effect can't reduce the mana in that cost to less than one mana$/.exec(
      text,
    );
  if (m) {
    const f = parseFilter(m[1] as string);
    if (f !== null && f.zone === "battlefield")
      return st({ kind: "ActivatedAbilities", of: f, reduce: Number(m[2]), floorOne: true });
  }
  m = /^(Creatures your opponents control) lose ([a-z]+) and can't have or gain \2$/.exec(text);
  if (m) {
    const what = parseObjectRef("creatures your opponents control", newCtx());
    if (what !== null && GRANTABLE_KEYWORDS.has(m[2] as string))
      return st({ kind: "LoseKeyword", what, keyword: m[2] as string });
  }
  if (text === "~ can be your commander") return st({ kind: "CanBeCommander" });
  if (text === "Play with the top card of your library revealed") return st({ kind: "TopCardRevealed" });
  if (text === "If ~ is in your opening hand, you may begin the game with it on the battlefield")
    return st({ kind: "BeginGameOnBattlefield" });
  if (text === "If you would draw a card while your library has no cards in it, you win the game instead")
    return rep({ kind: "EmptyLibraryDrawWins" });
  if (text === "You may activate abilities of creatures you control as though those creatures had haste")
    return st({
      kind: "ActivateAsThoughHaste",
      what: { zone: "battlefield", types: ["Creature"], controller: "you", text: "creatures you control" },
    });
  m =
    /^You may (play lands|cast (.+?) spells|play lands and cast (.+?) spells) from the top of your library$/.exec(
      text,
    );
  if (m) {
    const desc = m[2] ?? m[3];
    const spells = desc === undefined ? null : parseFilter(`${desc} spells`, "stack");
    if (desc === undefined) return st({ kind: "PlayFromTop", lands: true });
    if (spells !== null && spells.zone === "stack")
      return st({ kind: "PlayFromTop", lands: (m[1] as string).startsWith("play lands"), spells });
  }
  m = /^(.*?)[Ss]pells you control can't be countered$/.exec(text);
  if (m) {
    const desc = (m[1] as string).trim();
    const f = parseFilter(`${desc.length > 0 ? `${desc.toLowerCase()} ` : ""}spells you control`, "stack");
    if (f !== null && f.zone === "stack") return st({ kind: "CantBeCountered", spells: f });
  }
  m = /^You may cast (?:(.+?) )?spells as though they had flash$/.exec(text);
  if (m) {
    const f = parseFilter(`${m[1] === undefined ? "" : `${m[1]} `}spells`, "stack");
    if (f !== null && f.zone === "stack") return st({ kind: "CastAsThoughFlash", spells: f });
  }
  m = /^Untap (all .+|~) during each other player's untap step$/.exec(text);
  if (m) {
    const what = parseObjectRef(m[1] as string, newCtx());
    if (
      what !== null &&
      (what.kind === "Self" || (what.kind === "All" && what.filter.zone === "battlefield"))
    )
      return st({ kind: "UntapDuringOthersUntap", what });
  }
  m =
    /^Creatures can't attack you unless their controller pays (\{\d+\}) for each creature they control that's attacking you$/.exec(
      text,
    );
  if (m) return st({ kind: "AttackTax", cost: m[1] as string, planeswalkers: false });
  m =
    /^Creatures can't attack you or planeswalkers you control unless their controller pays (\{\d+\}) for each of those creatures$/.exec(
      text,
    );
  if (m) return st({ kind: "AttackTax", cost: m[1] as string, planeswalkers: true });
  m = /^As ~ enters, you may reveal (an? .+? card) from your hand\. If you don't, ~ enters tapped$/.exec(
    text,
  );
  if (m) {
    const f = parseFilter((m[1] as string).replace(/^an? /, ""), "hand");
    if (f !== null && f.zone === "hand") return rep({ kind: "EntersTappedUnlessReveal", reveal: f });
  }
  // CR 614.1d: "Creatures your opponents control enter tapped" (Authority of the Consuls); T-183a: lists with
  // "nonbasic" and "snow" (Thalia, Heretic Cathar; Frozen Aether) and every player's ("Creatures enter tapped").
  m = /^([A-Z][^~.]*?)( your opponents control)? enter tapped$/.exec(text);
  if (m) {
    const items = (m[1] as string).split(/, and |, | and /);
    const tail = m[2] ?? "";
    const filters = items.map((it) =>
      /s$/.test(it) ? parseFilter(`${it.charAt(0).toLowerCase()}${it.slice(1)}${tail}`) : null,
    );
    const ok = filters.every(
      (f) =>
        f !== null &&
        f.zone === "battlefield" &&
        (tail ? f.controller === "opponent" : f.controller === undefined),
    );
    const [first, ...rest] = filters as Filter[];
    if (ok && first)
      return rep({ kind: "OthersEnterTapped", filter: first, ...(rest.length > 0 ? { or: rest } : {}) });
  }
  return null;
}

const ENTERS_WITH = new RegExp(
  `^(If ~ was kicked, (?:it|~)|~) enters with (${NUM}) (\\S+) counters? on (?:it|him|her)(?: if (.+))?$`,
);
const ENTERS_TAPPED_WITH = new RegExp(`^~ enters tapped (?:and )?with (${NUM}) (\\S+) counters? on it$`);

/**
 * T-183a, CR 614.1c, 614.12: entering replacements beside "enters tapped": with counters, "and doesn't untap",
 * "If …, ~ enters tapped", "~ enters tapped if …", reveal-or-control lands, behold, a type choice then a life
 * payment. Conditions the condition reader can't read leave the line to the older templates (Manual).
 */
function entering(text: string): StaticPart[] | null {
  let m = ENTERS_TAPPED_WITH.exec(text);
  if (m) {
    const amount = parseAmount(m[1] as string, newCtx());
    if (amount === null) return null;
    return [
      rep({ kind: "EntersTapped" }),
      rep({ kind: "EntersWithCounters", counter: m[2] as string, amount }),
    ];
  }
  // CR 614.1c: "~ enters with seven +1/+1 counters on it", "If ~ was kicked, it enters with two +1/+1 counters on
  // it" (CR 702.33), "~ enters with a +1/+1 counter on it if you attacked this turn" (raid).
  m = ENTERS_WITH.exec(text);
  if (m) {
    const amount = parseAmount(m[2] as string, newCtx());
    const kicked = (m[1] as string).startsWith("If");
    const cond = m[4] === undefined ? undefined : parseCondition(m[4], newCtx());
    if (amount === null || cond?.kind === "Manual" || (kicked && cond !== undefined)) return null;
    const condition: Condition | undefined = kicked ? { kind: "Kicked" } : cond;
    return [
      rep({
        kind: "EntersWithCounters",
        counter: m[3] as string,
        amount,
        ...(condition ? { condition } : {}),
      }),
    ];
  }
  if (text === "~ enters tapped and doesn't untap during your untap step")
    return [rep({ kind: "EntersTapped" }), st({ kind: "DoesntUntap", what: { kind: "Self" } })];
  m = /^During your first (\w+) turns of the game, ~ enters tapped if you were the starting player$/.exec(
    text,
  );
  if (m) {
    const n = { two: 2, three: 3, four: 4 }[m[1] as string];
    if (n === undefined) return null;
    return [
      rep({
        kind: "EntersTapped",
        when: { kind: "All", all: [{ kind: "StartingPlayer" }, { kind: "YourTurnNumberAtMost", value: n }] },
      }),
    ];
  }
  m = /^If (.+), ~ enters tapped$/.exec(text) ?? /^~ enters tapped if (.+)$/.exec(text);
  if (m) {
    const when = parseCondition(m[1] as string, newCtx());
    return when.kind === "Manual" ? null : [rep({ kind: "EntersTapped", when })];
  }
  m =
    /^As ~ enters, you may reveal an? (.+?) card from your hand\. ~ enters tapped unless you revealed an? \1 card this way or you control an? \1$/.exec(
      text,
    );
  if (m) {
    const reveal = parseFilter(`${m[1]} card`, "hand");
    const orControl = parseFilter(m[1] as string);
    if (reveal?.zone !== "hand" || orControl?.zone !== "battlefield") return null;
    return [rep({ kind: "EntersTappedUnlessReveal", reveal, orControl })];
  }
  // CR 701.4a: to behold a Jace is to choose a Jace you control or reveal a Jace card from your hand.
  m = /^As ~ enters, you may behold an? (.+?)\. If you don't, ~ enters tapped$/.exec(text);
  if (m) {
    const reveal = parseFilter(`${m[1]} card`, "hand");
    const orControl = parseFilter(m[1] as string);
    if (reveal?.zone !== "hand" || orControl?.zone !== "battlefield") return null;
    return [rep({ kind: "EntersTappedUnlessReveal", reveal, orControl })];
  }
  m =
    /^As ~ enters, choose a basic land type\. Then you may pay (\d+) life\. If you don't, it enters tapped$/.exec(
      text,
    );
  if (m)
    return [
      rep({ kind: "ChooseAsEnters", choice: "basicLandType" }),
      rep({ kind: "EntersTapped", unlessPay: parseCost(`Pay ${m[1]} life`, newCtx()) }),
    ];
  return null;
}

/** Tries the T-166b templates on one line (without its final period). Several parts for two-sentence lines. */
export function parseMoreStatics(text: string): StaticPart[] | null {
  const enters = entering(text);
  if (enters !== null) return enters;
  // "This land enters tapped. As it enters, choose a color other than blue." (Thriving lands)
  const two = /^~ enters tapped\. (As it enters, choose .+)$/.exec(text);
  if (two) {
    const c = chooseAsEnters(two[1] as string);
    return c === null ? null : [rep({ kind: "EntersTapped" }), c];
  }
  for (const f of [
    chooseAsEnters,
    costChange,
    characteristicPT,
    perAnthem,
    triggerAdditional,
    modify,
    alternativeCost,
    enterAsCopy,
    simple,
  ]) {
    const r = f(text);
    if (r !== null) return [r];
  }
  return null;
}

/** "This ability costs {1} less to activate for each legendary creature you control" → the reduction. */
export function activationReduction(sentence: string): Amount | null {
  const m = /^This ability costs \{1\} less to activate for each (.+)$/.exec(sentence);
  if (!m) return null;
  const f = parseFilter(m[1] as string);
  return f === null || f.zone !== "battlefield" ? null : { kind: "Count", filter: f };
}
