/**
 * Card-level parser: oracle text, type line and Scryfall keywords → typed abilities per face (T-166).
 * Paragraph kinds, in order: Saga chapters, keyword lines, activated (cost: effect), triggered
 * (When/Whenever/At), replacement and static templates, and for instants/sorceries the spell ability.
 */
import { looksLikeCost, parseCost } from "./cost.ts";
import { parseCondition, parseEffect } from "./effect.ts";
import { parseFilter, subtypeOf } from "./filter.ts";
import { newCtx, type ParseCtx, parseAmount, parseEqualTo, parseObjectRef } from "./refs.ts";
import { activationReduction, parseMoreStatics } from "./statics.ts";
import { ABILITY_WORDS, LAND_TYPES } from "./subtypes.ts";
import {
  normaliseText,
  parseKeywordList,
  splitOutsideQuotes,
  splitParagraphs,
  splitSentences,
} from "./text.ts";
import { parseTriggerCondition, splitTurnQualifier } from "./trigger.ts";
import type {
  Ability,
  ActivationLimit,
  Amount,
  Condition,
  Effect,
  ParsedCard,
  ParsedFace,
  Ref,
  StaticEffect,
  Trigger,
} from "./types.ts";

/** The card fields the parser reads (a CompactCard fits). */
export interface OracleFaceInput {
  readonly name: string;
  readonly type: string;
  readonly text: string;
}

export interface OracleCardInput extends OracleFaceInput {
  /** Scryfall "keywords": keyword abilities and actions on the card, any face. */
  readonly kw?: readonly string[];
  readonly faces?: readonly OracleFaceInput[];
}

/** Every Manual text inside a parsed structure (effects, costs, conditions, triggers, limits). */
export function manualTexts(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const n of node) manualTexts(n, out);
    return out;
  }
  if (node !== null && typeof node === "object") {
    const rec = node as Record<string, unknown>;
    if (rec.kind === "Manual" && typeof rec.text === "string") out.push(rec.text);
    for (const [k, v] of Object.entries(rec)) if (k !== "text") manualTexts(v, out);
  }
  return out;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type AbilityDraft = DistributiveOmit<Ability, "partial">;

/** Adds "partial" (true when any part is Manual). */
function finish(a: AbilityDraft): Ability {
  return { ...a, partial: manualTexts(a).length > 0 } as Ability;
}

const ROMAN: Readonly<Record<string, number>> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

/** Strips an ability word or flavor word ("Landfall — ", CR 207.2c). Keeps keyword lines and modal headers. */
function stripAbilityWord(p: string, keywords: readonly string[]): string {
  const m = /^([A-Za-z][A-Za-z' ,!-]*?) — ([\s\S]+)$/.exec(p);
  if (!m) return p;
  const left = m[1] as string;
  const lower = left.toLowerCase();
  if (ABILITY_WORDS.has(lower) || EXTRA_ABILITY_WORDS.has(lower)) return m[2] as string;
  if (/^choose\b/i.test(left) || /^(?:When|Whenever|At) /.test(left)) return p;
  if (left.split(" ").length > 5) return p;
  // A prefix Scryfall lists as a keyword but the CR does not list as an ability word ("Max speed",
  // "Unlock Ability", "Companion") can carry rules meaning: keep the line whole so it stays Manual.
  // Scryfall also lists flavor words as keywords ("Phalanx Commander", "Cosmo Memory", "Avoidance": CR 207.2d).
  // Before a triggered ability only the prefixes that gate it carry rules meaning (T-196a: 250 cards whose
  // triggers were unreadable statics and never triggered).
  if (keywords.some((k) => k.toLowerCase() === lower))
    return /^(?:When|Whenever|At) /.test(m[2] as string) && !GATING_PREFIXES.has(lower)
      ? (m[2] as string)
      : p;
  // anything else is a flavor word (CR 207.2d), which has no rules meaning
  return m[2] as string;
}

/** Prefixes before a triggered ability that say when it works (CR 702.179 max speed, 719.3 a solved Case). */
const GATING_PREFIXES: ReadonlySet<string> = new Set(["max speed", "solved"]);

/** Ability words Scryfall prints that the CR list (207.2c) on the data branch does not have yet. */
const EXTRA_ABILITY_WORDS: ReadonlySet<string> = new Set(["corrupted"]);

/** A line made only of keyword abilities from the card's Scryfall keywords ("Flying, ward {2}"). */
function keywordAbilities(p: string, keywords: readonly string[]): Ability[] | null {
  if (keywords.length === 0) return null;
  // " — " with spaces introduces a whole ability, not a keyword cost; only Companion uses it as a keyword
  if (/ — /.test(p) && !/^Companion — /.test(p)) return null;
  const sorted = [...keywords].sort((a, b) => b.length - a.length);
  const parts = /—/.test(p) ? [p] : p.split(/, |; /);
  const out: Ability[] = [];
  for (const part of parts) {
    const kw = sorted.find((k) => part.toLowerCase().startsWith(k.toLowerCase()));
    if (kw === undefined) return null;
    const rest = part.slice(kw.length);
    if (rest.length > 0 && !/^[ —]/.test(rest)) return null;
    const param = rest.replace(/^[ —]+/, "").trim();
    if (!/—/.test(part) && /\.$/.test(param)) return null;
    const base = { kind: "Keyword" as const, keyword: kw, text: part, partial: false };
    out.push(param.length > 0 ? { ...base, param } : base);
  }
  return out;
}

/** Splits off "Activate only …" sentences from an activated ability's effect. */
function activationLimits(effectText: string): {
  text: string;
  limits: ActivationLimit[];
  reducedBy?: Amount;
} {
  const limits: ActivationLimit[] = [];
  const kept: string[] = [];
  let reducedBy: Amount | undefined;
  for (const s of splitSentences(effectText)) {
    const reduction = reducedBy === undefined ? activationReduction(s) : null;
    if (reduction !== null) {
      reducedBy = reduction;
      continue;
    }
    const m = /^Activate (?:this ability )?only (.+)$/.exec(s);
    if (!m) {
      kept.push(s);
      continue;
    }
    for (const part of (m[1] as string).split(/ and only | and /)) {
      const q = part.replace(/^only /, "");
      if (q === "as a sorcery") limits.push({ kind: "SorcerySpeed" });
      // CR 602.5d-style wording with no effect: an activated ability can be activated any time its controller has priority
      else if (q === "as an instant") continue;
      else if (q === "once each turn") limits.push({ kind: "OncePerTurn" });
      else if (q === "during your turn") limits.push({ kind: "YourTurnOnly" });
      else if (/^if /.test(q))
        limits.push({ kind: "Condition", condition: parseCondition(q.slice(3), newCtx()) });
      else limits.push({ kind: "Manual", text: `Activate only ${q}` });
    }
  }
  const text = kept.map((s) => `${s}.`).join(" ");
  return reducedBy === undefined ? { text, limits } : { text, limits, reducedBy };
}

/** CR 605.1a: an activated mana ability adds mana, has no target and is not a loyalty ability. */
function isManaEffect(e: Effect): boolean {
  if (e.kind === "AddMana") return true;
  if (e.kind === "Sequence")
    return e.steps.some(isManaEffect) && !JSON.stringify(e).includes('"kind":"Target"');
  return false;
}

function parseActivated(costText: string, effectText: string): Ability {
  const ctx = newCtx({ kind: "Self" });
  const cost = parseCost(costText, ctx);
  const { text, limits, reducedBy } = activationLimits(effectText);
  const effect = parseEffect(text, ctx);
  const loyalty = cost.loyalty !== undefined;
  const fromGraveyard = /from your graveyard/.test(costText) && /Exile ~/.test(costText);
  const fromHand =
    /^Discard ~|, Discard ~/.test(costText) ||
    /Reveal ~ from your hand/.test(costText) ||
    /^Put ~ from your hand onto the battlefield/.test(effectText);
  return finish({
    kind: "Activated",
    cost,
    effect,
    limits,
    ...(reducedBy !== undefined ? { reducedBy } : {}),
    manaAbility: !loyalty && isManaEffect(effect),
    loyalty,
    zone: fromGraveyard ? "graveyard" : fromHand ? "hand" : "battlefield",
    text: `${costText}: ${effectText}`,
  });
}

const BEND = "(?:waterbend|earthbend|firebend|airbend)";
const BEND_LIST = new RegExp(`^(you ${BEND}(?:,? (?:or )?${BEND})+), (?!(?:or )?${BEND}\\b)([\\s\\S]+)$`);

/**
 * T-197: the chunk at `i` continues a comma list of the condition ("on a Goblin, Orc, or Army you control"): it
 * starts with "or"/"and", or it is a short noun (no more than three words) and the next chunk starts with one.
 */
function inList(commas: readonly string[], i: number): boolean {
  const here = commas[i] ?? "";
  if (/^(?:or|and|and\/or) /.test(here))
    return !/^(?:or|and|and\/or) (?:attacks|blocks|dies|enters|leaves|becomes|deals|is)\b/.test(here);
  const next = commas[i + 1];
  // A list of verbs ("~ attacks, blocks, or becomes the target …") is two events, not a noun list (T-203).
  if (/^(?:attacks|blocks|dies|enters|leaves|becomes|deals|draws|casts|gains|loses|is|are)\b/.test(here))
    return false;
  return (
    next !== undefined && /^(?:or|and|and\/or) /.test(next) && /^[A-Za-z'-]+(?: [A-Za-z'-]+){0,2}$/.test(here)
  );
}

function parseTriggered(p: string): Ability | null {
  const m = /^(When|Whenever|At) ([\s\S]+)$/.exec(p);
  if (!m) return null;
  const word = m[1] as string;
  const body = m[2] as string;
  // T-193: "Whenever you waterbend, earthbend, firebend, or airbend, …": the whole list is the condition.
  const bends = BEND_LIST.exec(body);
  if (word === "Whenever" && bends) {
    const ctx = newCtx();
    const trigger = parseTriggerCondition(word, bends[1] as string, ctx);
    if (trigger !== null) return buildTriggered(p, trigger, bends[2] as string, ctx);
  }
  const commas = splitOutsideQuotes(body, ", ");
  for (let i = 1; i < commas.length; i++) {
    // T-197: "a Goblin, Orc, or Army you control" is one list: a split inside it would read only its first item.
    if (inList(commas, i)) continue;
    const cond = commas.slice(0, i).join(", ");
    const ctx = newCtx();
    const trigger = parseTriggerCondition(word, cond, ctx);
    if (trigger !== null) return buildTriggered(p, trigger, commas.slice(i).join(", "), ctx);
    // T-195: "… during your turn" / "during an opponent's turn" qualifies the event, it isn't part of it.
    const turn = splitTurnQualifier(cond);
    if (turn === null) continue;
    const ctx2 = newCtx();
    const inner = parseTriggerCondition(word, turn.cond, ctx2);
    if (inner === null) continue;
    return buildTriggered(p, inner, commas.slice(i).join(", "), ctx2, turn.during);
  }
  if (commas.length < 2) return finish({ kind: "Static", effect: { kind: "Manual", text: p }, text: p });
  // T-197: the unread condition keeps a whole comma list ("an instant, sorcery, or Wizard spell").
  let end = 1;
  while (end < commas.length - 1 && inList(commas, end)) end++;
  const first = commas.slice(0, end).join(", ");
  const ctx = newCtx();
  return buildTriggered(p, { kind: "Manual", text: `${word} ${first}` }, commas.slice(end).join(", "), ctx);
}

function buildTriggered(
  p: string,
  trigger: Trigger,
  rest: string,
  ctx: ParseCtx,
  during?: "you" | "opponent",
): Ability {
  let effectText = rest;
  let oncePerTurn = false;
  effectText = effectText.replace(/ This ability triggers only once each turn\.$/, () => {
    oncePerTurn = true;
    return "";
  });
  const ifm = /^if (.+?), ([\s\S]+)$/.exec(effectText);
  let condition: Condition | undefined;
  if (ifm) {
    condition = parseCondition(ifm[1] as string, ctx);
    effectText = ifm[2] as string;
    // T-183b, CR 608.2c: "At the beginning of your draw step, if ~ is tapped, it deals 1 damage to you" (Mana
    // Vault): with no object in the trigger, "it" is the source the condition names.
    if (ctx.it === null && /^~ /.test(ifm[1] as string)) ctx.it = { kind: "Self" };
  }
  const effect = parseEffect(effectText.charAt(0).toUpperCase() + effectText.slice(1), ctx);
  const base = {
    kind: "Triggered" as const,
    trigger,
    effect,
    oncePerTurn,
    text: p,
    ...(during !== undefined ? { during } : {}),
  };
  return finish(condition === undefined ? base : { ...base, condition });
}

function anthem(
  subjectText: string,
  power: number,
  toughness: number,
  keywords: string[],
): StaticEffect | null {
  const s = subjectText.charAt(0).toLowerCase() + subjectText.slice(1);
  const ctx = newCtx();
  let what: Ref | null = null;
  if (s === "~") what = { kind: "Self" };
  else if (/^(?:enchanted|equipped) (?:creature|permanent|land)$/.test(s)) what = { kind: "Attached" };
  else {
    // "Goblins you control have haste": a subtype subject keeps its capital
    const f =
      parseFilter(s) ?? (subtypeOf(subjectText.split(" ")[0] as string) ? parseFilter(subjectText) : null);
    if (f !== null && (f.controller !== undefined || /s$/.test(s))) what = { kind: "All", filter: f };
    else what = parseObjectRef(s, ctx);
  }
  if (what === null) return null;
  return { kind: "Anthem", what, power, toughness, keywords };
}

/** Statics and replacements a permanent's line may be. Null → Manual static. */
function parseStaticLine(p: string): Ability | null {
  const text = p.replace(/\.$/, "");
  let m: RegExpExecArray | null;
  if (text === "~ enters tapped")
    return finish({ kind: "Replacement", replacement: { kind: "EntersTapped" }, text: p });
  m = /^~ enters tapped unless (.+)$/.exec(text);
  if (m) {
    const unless = parseCondition((m[1] as string).replace(/ or an? /g, " or "), newCtx());
    return finish({ kind: "Replacement", replacement: { kind: "EntersTapped", unless }, text: p });
  }
  m = /^~ enters with (a|an|one|two|three|four|five|six|X|\d+) (\S+) counters? on it$/.exec(text);
  if (m) {
    const amount = parseAmount(m[1] as string, newCtx());
    if (amount !== null)
      return finish({
        kind: "Replacement",
        replacement: { kind: "EntersWithCounters", counter: m[2] as string, amount },
        text: p,
      });
  }
  m = /^~ enters with an? (\S+) counter on it for each (.+)$/.exec(text);
  if (m) {
    const f = parseFilter(m[2] as string);
    if (f !== null)
      return finish({
        kind: "Replacement",
        replacement: {
          kind: "EntersWithCounters",
          counter: m[1] as string,
          amount: { kind: "Count", filter: f },
        },
        text: p,
      });
  }
  m = /^~ enters with X (\S+) counters on it, where X is (.+)$/.exec(text);
  if (m) {
    const amount = parseEqualTo(m[2] as string, newCtx({ kind: "Self" }));
    if (amount !== null)
      return finish({
        kind: "Replacement",
        replacement: { kind: "EntersWithCounters", counter: m[1] as string, amount },
        text: p,
      });
  }
  m = /^As ~ enters, you may pay (\d+) life\. If you don't, it enters tapped$/.exec(text);
  if (m) {
    const unlessPay = parseCost(`Pay ${m[1]} life`, newCtx());
    return finish({ kind: "Replacement", replacement: { kind: "EntersTapped", unlessPay }, text: p });
  }
  if (/^(?:If|As) .*(?:would|enters)/.test(text))
    return finish({ kind: "Replacement", replacement: { kind: "Manual", text: p }, text: p });
  if (text === "~ can't be countered")
    return finish({ kind: "Static", effect: { kind: "CantBeCountered" }, text: p });
  if (text === "You may play an additional land on each of your turns") {
    return finish({ kind: "Static", effect: { kind: "AdditionalLand", count: 1 }, text: p });
  }
  if (text === "You have no maximum hand size")
    return finish({ kind: "Static", effect: { kind: "NoMaximumHandSize" }, text: p });
  if (text === "~ doesn't untap during your untap step")
    return finish({ kind: "Static", effect: { kind: "DoesntUntap", what: { kind: "Self" } }, text: p });
  if (text === "~ can't block")
    return finish({ kind: "Static", effect: { kind: "CantBlock", what: { kind: "Self" } }, text: p });
  if (text === "~ can't be blocked")
    return finish({ kind: "Static", effect: { kind: "CantBeBlocked", what: { kind: "Self" } }, text: p });
  // CR 701.15a: "Enchanted creature gets +2/+2 [, has deathtouch,] and is goaded"
  m = /^((?:Enchanted|Equipped) creature) gets ([+-]\d+)\/([+-]\d+)(?:, has ([a-z ]+),)? and is goaded$/.exec(
    text,
  );
  if (m) {
    const kws = m[4] === undefined ? [] : parseKeywordList(m[4]);
    const eff = kws === null ? null : anthem(m[1] as string, Number(m[2]) || 0, Number(m[3]) || 0, kws);
    if (eff !== null && eff.kind === "Anthem")
      return finish({ kind: "Static", effect: { ...eff, goaded: true }, text: p });
  }
  m = /^(.+?) gets? ([+-]\d+)\/([+-]\d+)(?: and (?:has|have) (.+))?$/.exec(text);
  if (m) {
    const kws = m[4] === undefined ? [] : parseKeywordList(m[4]);
    if (kws !== null) {
      // "|| 0" folds "-0" to 0 so parses stay JSON-stable
      const eff = anthem(m[1] as string, Number(m[2]) || 0, Number(m[3]) || 0, kws);
      if (eff !== null) return finish({ kind: "Static", effect: eff, text: p });
    }
  }
  m = /^~ costs \{(\d+)\} less to cast for each (.+)$/.exec(text);
  if (m) {
    const f = parseFilter(m[2] as string);
    const per = Number(m[1]);
    if (f !== null && per === 1)
      return finish({
        kind: "Static",
        effect: { kind: "SelfCostReduction", amount: { kind: "Count", filter: f } },
        text: p,
      });
  }
  m = /^~ costs \{X\} less to cast, where X is (.+)$/.exec(text);
  if (m) {
    const amount = parseEqualTo(m[1] as string, newCtx());
    if (amount !== null)
      return finish({ kind: "Static", effect: { kind: "SelfCostReduction", amount }, text: p });
  }
  m = /^(.+?) gets? ([+-]\d+)\/([+-]\d+) and (?:has|have) (?:(.+?) and )?"([^"]+)"$/.exec(text);
  if (m) {
    const kws = m[4] === undefined ? [] : parseKeywordList(m[4]);
    if (kws !== null) {
      const eff = anthem(m[1] as string, Number(m[2]) || 0, Number(m[3]) || 0, kws);
      if (eff !== null && eff.kind === "Anthem")
        return finish({ kind: "Static", effect: { ...eff, abilities: [m[5] as string] }, text: p });
    }
  }
  m = /^(.+?) (?:has|have) (?:(.+?) and )?"([^"]+)"$/.exec(text);
  if (m) {
    const kws = m[2] === undefined ? [] : parseKeywordList(m[2]);
    if (kws !== null) {
      const eff = anthem(m[1] as string, 0, 0, kws);
      if (eff !== null && eff.kind === "Anthem")
        return finish({ kind: "Static", effect: { ...eff, abilities: [m[3] as string] }, text: p });
    }
  }
  m = /^(.+?) (?:has|have) (.+)$/.exec(text);
  if (m) {
    const kws = parseKeywordList(m[2] as string);
    if (kws !== null) {
      const eff = anthem(m[1] as string, 0, 0, kws);
      if (eff !== null) return finish({ kind: "Static", effect: eff, text: p });
    }
  }
  m = /^(.+?) spells (you cast|your opponents cast) cost \{(\d+)\} (less|more) to cast$/.exec(text);
  if (m) {
    const desc = (m[1] as string).replace(/ and /g, " or ");
    const f =
      parseFilter(`${desc} spells`, "stack") ??
      parseFilter(`${desc.charAt(0).toLowerCase() + desc.slice(1)} spells`, "stack");
    if (f !== null && m[4] === "less") {
      return finish({
        kind: "Static",
        effect: {
          kind: "CostReduction",
          spells: f,
          amount: Number(m[3]),
          who: m[2] === "you cast" ? "you" : "opponents",
        },
        text: p,
      });
    }
  }
  m = /^As an additional cost to cast (?:~|this spell), (.+)$/.exec(text);
  if (m) {
    const costText = (m[1] as string).charAt(0).toUpperCase() + (m[1] as string).slice(1);
    const cost = parseCost(costText, newCtx());
    return finish({ kind: "Static", effect: { kind: "AdditionalCost", cost }, text: p });
  }
  return null;
}

function parseChapter(p: string): Ability | null {
  const m = /^((?:I|II|III|IV|V|VI|VII)(?:, (?:I|II|III|IV|V|VI|VII))*) — ([\s\S]+)$/.exec(p);
  if (!m) return null;
  const chapters = (m[1] as string).split(", ").map((r) => ROMAN[r] as number);
  const ctx = newCtx({ kind: "Self" });
  const effect = parseEffect(m[2] as string, ctx);
  return finish({
    kind: "Triggered",
    trigger: { kind: "Chapter", chapters },
    effect,
    oncePerTurn: false,
    text: p,
  });
}

/** Spree (CR 702.172a): "+ {1} — mode" lines become one modal spell ability with a cost per mode. */
function parseSpree(paragraphs: readonly string[]): Ability | null {
  const modes: Effect[] = [];
  const texts: string[] = [];
  const costs: string[] = [];
  const ctx = newCtx(null, null, true);
  for (const p of paragraphs) {
    const m = /^\+ ((?:\{[^}]+\})+) — ([\s\S]+)$/.exec(p);
    if (!m) return null;
    costs.push(m[1] as string);
    texts.push(m[2] as string);
    const saved = { it: ctx.it, player: ctx.player };
    modes.push(parseEffect(m[2] as string, ctx));
    ctx.it = saved.it;
    ctx.player = saved.player;
  }
  if (modes.length === 0) return null;
  const text = paragraphs.join("\n");
  return finish({
    kind: "Spell",
    effect: { kind: "Modal", min: 1, max: modes.length, modes, texts, modeCosts: costs },
    text,
  });
}

/**
 * "As long as you control four or more artifacts, ~ has hexproof" / "~ gets +2/+2 as long as you have 25 or more
 * life": a static ability that applies only while the condition holds. Null unless both halves parse fully.
 */
function conditionalStatic(p: string): Ability | null {
  const t = p.replace(/\.$/, "");
  if (/ for as long as /.test(t)) return null;
  let condText: string;
  let inner: string;
  const lead = /^As long as (.+?), (.+)$/.exec(t);
  const trail = /^(.+) as long as (.+)$/.exec(t);
  // T-193: "During your turn, ~ has hexproof." (Avatar Kyoshi)
  const during = /^During (your turn|turns other than yours), (.+)$/.exec(t);
  if (during) {
    condText = during[1] === "your turn" ? "it's your turn" : "it's not your turn";
    inner = during[2] as string;
  } else if (lead) {
    condText = lead[1] as string;
    inner = lead[2] as string;
  } else if (trail) {
    inner = trail[1] as string;
    condText = trail[2] as string;
  } else return null;
  if (/as long as/i.test(inner) || /as long as/i.test(condText)) return null;
  // "it" in either half is the source: "~ has trample as long as it has ten or more +1/+1 counters on it"
  const selfCond =
    /^(?:~|it) (?:has|is) /.test(condText) || condText === "it's untapped" || condText === "it's tapped";
  if (!during) condText = condText.replace(/^it's /, "~ is ").replace(/^it /, "~ ");
  if (selfCond || /^~ /.test(inner)) inner = inner.replace(/^it /, "~ ");
  else if (/^it /.test(inner)) return null;
  const condition = parseCondition(condText, newCtx({ kind: "Self" }));
  if (condition.kind === "Manual") return null;
  const parts = parseMoreStatics(inner);
  const effects: StaticEffect[] = [];
  if (parts !== null) {
    for (const part of parts) if (part.kind === "Static") effects.push(part.effect);
    if (effects.length !== parts.length) return null;
  } else {
    const st = parseStaticLine(`${inner}.`);
    if (st === null || st.kind !== "Static" || st.partial) return null;
    effects.push(st.effect);
  }
  const effect = effects[0];
  if (effects.length !== 1 || effect === undefined || manualTexts(effect).length > 0) return null;
  return finish({ kind: "Static", effect, condition, text: p });
}

/** One paragraph of a face → abilities. */
export function parseParagraph(paragraph: string, isSpell: boolean, keywords: readonly string[]): Ability[] {
  const chapter = parseChapter(paragraph);
  if (chapter !== null) return [chapter];
  const p = stripAbilityWord(paragraph, keywords);
  const kws = keywordAbilities(p, keywords);
  if (kws !== null) return kws;
  const colon = splitOutsideQuotes(p, ": ");
  if (colon.length > 1 && looksLikeCost(colon[0] as string)) {
    return [parseActivated(colon[0] as string, colon.slice(1).join(": "))];
  }
  if (/^(?:When|Whenever|At) /.test(p)) {
    const t = parseTriggered(p);
    if (t !== null) return [t];
  }
  if (!isSpell) {
    const conditional = conditionalStatic(p);
    if (conditional !== null) return [conditional];
    const more = parseMoreStatics(p.replace(/\.$/, ""));
    if (more !== null) return more.map((part) => finish({ ...part, text: p }));
    const st = parseStaticLine(p);
    if (st !== null) return [st];
    return [finish({ kind: "Static", effect: { kind: "Manual", text: p }, text: p })];
  }
  const spellStatics = ["AdditionalCost", "CantBeCountered", "SelfCostReduction", "AlternativeCost"];
  const more = parseMoreStatics(p.replace(/\.$/, ""));
  if (more?.every((x) => x.kind === "Static" && spellStatics.includes(x.effect.kind)))
    return more.map((part) => finish({ ...part, text: p }));
  const st = parseStaticLine(p);
  if (st !== null && st.kind === "Static" && spellStatics.includes(st.effect.kind)) return [st];
  const ctx = newCtx(null, null, true);
  return [finish({ kind: "Spell", effect: parseEffect(p, ctx), text: p })];
}

const BASIC_MANA: Readonly<Record<string, string>> = {
  Plains: "{W}",
  Island: "{U}",
  Swamp: "{B}",
  Mountain: "{R}",
  Forest: "{G}",
};

/** CR 305.6: a land with a basic land type has "{T}: Add [mana]" for that type. */
function intrinsicManaAbilities(typeLine: string): Ability[] {
  const [left = "", right = ""] = typeLine.split(/\s+—\s+/);
  if (!/\bLand\b/.test(left)) return [];
  const out: Ability[] = [];
  for (const sub of right.split(/\s+/)) {
    const sym = BASIC_MANA[sub];
    if (sym === undefined || !LAND_TYPES.has(sub)) continue;
    out.push({
      kind: "Activated",
      cost: { mana: "", tap: true, untap: false, parts: [], text: "{T}" },
      effect: { kind: "AddMana", mana: { kind: "Fixed", symbols: sym } },
      limits: [],
      manaAbility: true,
      loyalty: false,
      zone: "battlefield",
      text: `{T}: Add ${sym}.`,
      partial: false,
    });
  }
  return out;
}

/** CR 702.120a: an escalate keyword's cost goes onto the face's modal spell ability. */
function withEscalate(abilities: Ability[]): Ability[] {
  const esc = abilities.find((a) => a.kind === "Keyword" && a.keyword === "Escalate");
  if (esc === undefined || esc.kind !== "Keyword" || esc.param === undefined) return abilities;
  const cost = esc.param;
  return abilities.map((a) =>
    a.kind === "Spell" && a.effect.kind === "Modal" ? { ...a, effect: { ...a.effect, escalate: cost } } : a,
  );
}

/** Parses one face. */
export function parseFace(face: OracleFaceInput, keywords: readonly string[] = []): ParsedFace {
  const legendary = /\bLegendary\b/.test(face.type);
  const text = normaliseText(face.text, face.name, legendary);
  const isSpell = /\b(?:Instant|Sorcery)\b/.test(face.type);
  const abilities: Ability[] = [];
  const paragraphs = splitParagraphs(text);
  const spree = paragraphs.filter((p) => /^\+ \{/.test(p));
  if (spree.length > 0 && isSpell) {
    const s = parseSpree(spree);
    if (s !== null) abilities.push(s);
  }
  const isClass = /\bClass\b/.test(face.type);
  let level = 1;
  for (const p of paragraphs) {
    if (spree.length > 0 && isSpell && /^\+ \{/.test(p) && abilities.length > 0) continue;
    // CR 717.2a: "{2}{U}: Level 2" gains the next level as a sorcery; the abilities after it are that level's
    const lv = isClass ? /^((?:\{[^}]+\})+): Level (\d)$/.exec(p) : null;
    if (lv) {
      level = Number(lv[2]);
      abilities.push({
        kind: "Activated",
        cost: parseCost(lv[1] as string, newCtx()),
        effect: { kind: "GainClassLevel", level },
        limits: [{ kind: "SorcerySpeed" }],
        manaAbility: false,
        loyalty: false,
        zone: "battlefield",
        text: p,
        partial: false,
      });
      continue;
    }
    const parsed = parseParagraph(p, isSpell, keywords);
    abilities.push(...(level > 1 ? parsed.map((a) => ({ ...a, classLevel: level })) : parsed));
  }
  for (const a of intrinsicManaAbilities(face.type))
    if (!abilities.some((b) => b.text === a.text)) abilities.push(a);
  return { name: face.name, abilities: withEscalate(abilities) };
}

/** Parses a card (every face). Deterministic; never throws on odd text. */
export function parseCard(card: OracleCardInput): ParsedCard {
  const kw = card.kw ?? [];
  const faces = card.faces && card.faces.length > 0 ? card.faces : [card];
  const parsed = faces.map((f) => parseFace(f, kw));
  const manual = manualTexts(parsed.map((f) => f.abilities));
  return { name: card.name, faces: parsed, partial: manual.length > 0, manual };
}
