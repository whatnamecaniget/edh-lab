/**
 * Mana abilities read from a card (CR 605.1a): "{T}: Add {G}.", "{1}, {T}: Add {U}{B}.", "{T}, Sacrifice this
 * token: Add one mana of any color.", "Add one mana of any color in your commander's color identity", filter
 * lands, pain lands, and the intrinsic abilities of basic land types (CR 305.6). Anything that adds mana but
 * can't be read (Cabal Coffers' "for each Swamp", devotion, X) is listed as manual, so the UI can offer
 * "resolve manually". Spells that add mana (Dark Ritual) are not mana abilities (CR 605.5b) and are left to the
 * stack.
 */
import type { CompactCard } from "../../card.ts";
import { cardFaces, parseTypeLine } from "../../card-helpers.ts";
import { MANA } from "../../sim/types.ts";
import { countWord, parseCostClause, parseManaRequirement, selfLines } from "./cost.ts";
import { ANY_TYPE, COLOURS_MASK, firstType, popcount } from "./symbols.ts";
import type {
  AdditionalCost,
  ManaAbility,
  ManaMask,
  ManaProduction,
  ManaRequirement,
  ManaRestriction,
  ManaSourceProfile,
  ManaSourceState,
  ManualManaLine,
} from "./types.ts";

/** Basic land type → its intrinsic mana (CR 305.6). */
const BASIC_TYPE_MANA: Readonly<Record<string, ManaMask>> = {
  Plains: MANA.W,
  Island: MANA.U,
  Swamp: MANA.B,
  Mountain: MANA.R,
  Forest: MANA.G,
};

/** An activated ability "cost: effect" whose cost holds no quoted text (CR 602.1). */
const ACTIVATED = /^([^:"]+): (.+)$/;
const SYMBOLS = /^(?:\{[WUBRGC]\})+$/;

/** Masks of the mana in a run of symbols, one per symbol: "{U}{B}" → [U, B]. */
function symbolMasks(run: string): ManaMask[] {
  return [...run.matchAll(/\{([WUBRGC])\}/g)].map((m) => MANA[m[1] as keyof typeof MANA]);
}

/**
 * Is `options` every multiset of `size` types drawn from `mask`? Then the mana is `size` independent
 * choices ("{W}{W}, {W}{U}, or {U}{U}" = two mana, each W or U).
 */
function isAllCombinations(options: readonly (readonly ManaMask[])[], mask: ManaMask, size: number): boolean {
  const types = popcount(mask);
  // Multisets of `size` from `types` kinds: C(types + size − 1, size).
  let expected = 1;
  for (let i = 0; i < size; i++) expected = (expected * (types + i)) / (i + 1);
  if (options.length !== expected) return false;
  const keys = new Set(options.map((o) => [...o].sort((a, b) => a - b).join(",")));
  return (
    keys.size === expected && options.every((o) => o.length === size && o.every((m) => (m & ~mask) === 0))
  );
}

/** Reads what the "Add …" clause makes, or undefined if it can't be read. */
export function parseProduction(clause: string): ManaProduction | undefined {
  const c = clause.trim().replace(/\.$/, "");
  if (SYMBOLS.test(c)) return { kind: "fixed", units: symbolMasks(c) };
  // "{U} or {B}", "{W}, {U}, or {B}", "{W}{W}, {W}{U}, or {U}{U}"
  const alts = c.split(/,? or |, /);
  if (alts.length > 1 && alts.every((a) => SYMBOLS.test(a))) {
    const options = alts.map(symbolMasks);
    const size = options[0]?.length ?? 0;
    const mask = options.reduce((m, o) => o.reduce((x, y) => x | y, m), 0);
    if (size === 1) return { kind: "fixed", units: [mask] };
    if (isAllCombinations(options, mask, size)) return { kind: "fixed", units: Array(size).fill(mask) };
    return { kind: "options", options };
  }
  let m = /^(\w+) mana of any (one )?colou?r$/i.exec(c);
  if (m) {
    const n = countWord(m[1] ?? "");
    if (n === undefined) return undefined;
    if (m[2] && n > 1) return { kind: "oneType", amount: n, mask: COLOURS_MASK };
    return { kind: "fixed", units: Array(n).fill(COLOURS_MASK) };
  }
  m = /^(\w+) mana in any combination of ((?:\{[WUBRGC]\}(?:,? and\/or |, )?)+)$/i.exec(c);
  if (m) {
    const n = countWord(m[1] ?? "");
    const mask = symbolMasks(m[2] ?? "").reduce((a, b) => a | b, 0);
    return n === undefined ? undefined : { kind: "fixed", units: Array(n).fill(mask) };
  }
  m = /^(\w+) mana in any combination of colou?rs$/i.exec(c);
  if (m) {
    const n = countWord(m[1] ?? "");
    return n === undefined ? undefined : { kind: "fixed", units: Array(n).fill(COLOURS_MASK) };
  }
  m = /^(\w+) mana of any colou?r in your commander's colou?r identity$/i.exec(c);
  if (m) {
    const n = countWord(m[1] ?? "");
    return n === undefined ? undefined : { kind: "identity", amount: n };
  }
  m = /^one mana of any (type|colou?r) that a land (you control|an opponent controls) could produce$/i.exec(
    c,
  );
  if (m) {
    return {
      kind: "landTypes",
      whose: /^you/i.test(m[2] ?? "") ? "you" : "opponents",
      coloursOnly: !/^type$/i.test(m[1] ?? ""),
    };
  }
  m = /^\{([WUBRGC])\} or one mana of the chosen colou?r$/i.exec(c);
  if (m) return { kind: "chosenColour", amount: 1, plus: MANA[m[1] as keyof typeof MANA] };
  m = /^(\w+) mana of the chosen colou?r$/i.exec(c);
  if (m) {
    const n = countWord(m[1] ?? "");
    return n === undefined ? undefined : { kind: "chosenColour", amount: n };
  }
  return undefined;
}

/** Restriction codes from "Spend this mana only …" and "This mana can't be spent …" (CR 106.6). */
export function parseRestriction(sentence: string): ManaRestriction {
  const s = sentence.trim();
  let code: ManaRestriction["code"] = "other";
  if (/only to cast (?:your )?commander/i.test(s)) code = "commander";
  else if (/can't be spent to cast (?:a )?nonartifact spells?/i.test(s)) code = "artifact";
  else if (/only to cast (?:a )?creature spells?$/i.test(s.replace(/\.$/, ""))) code = "creature";
  else if (/only to cast (?:a )?multicolou?red spells?$/i.test(s.replace(/\.$/, ""))) code = "multicoloured";
  else if (/only to cast (?:a )?legendary spells?$/i.test(s.replace(/\.$/, ""))) code = "legendary";
  return { code, text: s };
}

/** Splits text into sentences on ". " (keeps quoted text intact enough for mana lines). */
function sentences(text: string): string[] {
  return text
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

type Parsed = { ability: ManaAbility } | { manual: ManualManaLine } | undefined;

/** Reads one rules line as a mana ability; undefined when it is not one. */
export function parseManaAbilityLine(line: string): Parsed {
  const m = ACTIVATED.exec(line);
  if (!m) return undefined;
  const costText = m[1] ?? "";
  const effect = m[2] ?? "";
  // Loyalty abilities are never mana abilities (CR 605.1a): "+1: Add {R}{R}."
  if (/^[+−-]?\d+$|^[+−-]X$/.test(costText.trim())) return undefined;
  if (!/^Add\b/.test(effect)) {
    // "{T}: Exile target land card from a graveyard. Add one mana of any color." targets: not a mana ability
    // (CR 605.5a); the engine puts it on the stack.
    return /\badd\b[^.]*(?:\{[WUBRGC]\}|\bmana\b)/i.test(effect) && !/\btarget\b/i.test(effect)
      ? { manual: { text: line, reason: "adds mana after another effect" } }
      : undefined;
  }
  const [addSentence = "", ...rest] = sentences(effect);
  const produces = parseProduction(addSentence.replace(/^Add /, ""));
  if (!produces) return { manual: { text: line, reason: "amount or type of mana not readable" } };

  // Cost (CR 602.1a): "{T}", "{1}", "{W/U}", "Pay 1 life", "Sacrifice ~", "Remove a mining counter from ~" …
  let tap = false;
  let untap = false;
  let manaReq: ManaRequirement | undefined;
  let life = 0;
  let sacrificeSelf = false;
  let removeCounters: ManaAbility["removeCounters"];
  let zone: ManaAbility["zone"] = "battlefield";
  const other: AdditionalCost[] = [];
  for (const part of costText.split(/, /)) {
    const p = part.trim();
    if (/^(?:\{[^}]+\})+$/.test(p) && !/\{[TQ]\}/.test(p)) {
      const req = parseManaRequirement(p);
      if (req.x > 0 || req.phyrexian.length > 0 || req.twoBrid.length > 0 || req.snow > 0)
        return { manual: { text: line, reason: "activation cost not handled" } };
      manaReq = req;
      continue;
    }
    const c = parseCostClause(p);
    if (c.kind === "tap") tap = true;
    else if (c.kind === "untap") untap = true;
    else if (c.kind === "payLife") life += c.amount;
    else if (c.kind === "sacrifice" && c.what === "self") sacrificeSelf = true;
    else if (c.kind === "removeCounters") removeCounters = { counter: c.counter, count: c.count };
    else if (c.kind === "exile" && c.what === "self" && /from your hand/i.test(p)) {
      zone = "hand";
      other.push(c);
    } else other.push(c);
  }

  let damage = 0;
  let restriction: ManaRestriction | undefined;
  let condition: string | undefined;
  const unmodelled: string[] = [];
  for (const s of rest) {
    const d = /^~ deals (\d+) damage to you\.?$/i.exec(s);
    if (d) damage += Number(d[1]);
    else if (/^(?:Spend this mana only|This mana can't be spent)/i.test(s)) restriction = parseRestriction(s);
    else if (/^Activate only as an instant\.?$/i.test(s))
      continue; // timing only (CR 605.1)
    else if (/^Activate only if /i.test(s)) condition = s;
    else unmodelled.push(s);
  }
  const ability: ManaAbility = {
    tap,
    ...(untap ? { untap } : {}),
    ...(manaReq ? { manaCost: manaReq } : {}),
    ...(life > 0 ? { life } : {}),
    ...(sacrificeSelf ? { sacrificeSelf } : {}),
    ...(removeCounters ? { removeCounters } : {}),
    ...(other.length > 0 ? { otherCosts: other } : {}),
    produces,
    ...(damage > 0 ? { damage } : {}),
    ...(restriction ? { restriction } : {}),
    ...(condition ? { condition } : {}),
    ...(unmodelled.length > 0 ? { unmodelled: unmodelled.join(" ") } : {}),
    zone,
    text: line,
  };
  return { ability };
}

/** The intrinsic "{T}: Add [mana]" of each basic land type of a land (CR 305.6). */
export function basicLandTypeAbilities(typeLine: string): ManaAbility[] {
  const t = parseTypeLine(typeLine);
  if (!t.types.includes("Land")) return [];
  const out: ManaAbility[] = [];
  for (const sub of t.subtypes) {
    const mask = BASIC_TYPE_MANA[sub];
    if (mask === undefined || out.some((a) => a.produces.kind === "fixed" && a.produces.units[0] === mask))
      continue;
    const text = `{T}: Add {${firstType(mask) ?? "C"}}.`;
    out.push({ tap: true, produces: { kind: "fixed", units: [mask] }, zone: "battlefield", text });
  }
  return out;
}

/**
 * The mana abilities of one face of a card as a permanent (default: the front face, the one that enters,
 * CR 712.8). Instants and sorceries have none (CR 605.5b): their mana is added on resolution.
 */
export function parseManaSource(card: CompactCard, options: { face?: number } = {}): ManaSourceProfile {
  const faces = cardFaces(card);
  const face = faces[options.face ?? 0] ?? faces[0];
  const typeLine = face?.type ?? card.type;
  const types = parseTypeLine(typeLine);
  const snow = types.supertypes.includes("Snow");
  const lines = selfLines(face?.name ?? card.name, face?.text ?? card.text);
  if (types.types.includes("Instant") || types.types.includes("Sorcery")) {
    const manual = lines
      .filter((l) => /^Add\b/.test(l))
      .map((text) => ({ text, reason: "a spell that adds mana resolves on the stack (CR 605.5b)" }));
    return { abilities: [], manual, snow };
  }
  const abilities: ManaAbility[] = [];
  const manual: ManualManaLine[] = [];
  let entersTapped: ManaSourceProfile["entersTapped"];
  let noUntap = false;
  let damageWhenTapped = 0;
  for (const line of lines) {
    const parsed = parseManaAbilityLine(line);
    if (parsed && "ability" in parsed) abilities.push(parsed.ability);
    else if (parsed) manual.push(parsed.manual);
    if (sentences(line).some((s) => /^~ enters tapped\.?$/i.test(s))) entersTapped = "always";
    else if (/\benters tapped\b|\bit enters tapped\b/i.test(line) && entersTapped === undefined)
      entersTapped = "maybe";
    if (/^~ doesn't untap during your untap step/i.test(line)) noUntap = true;
    const d = /^Whenever ~ becomes tapped, it deals (\d+) damage to you\.?$/i.exec(line);
    if (d) damageWhenTapped += Number(d[1]);
  }
  // CR 305.6: the intrinsic abilities of basic land types, unless the text already has the same ability.
  for (const a of basicLandTypeAbilities(typeLine)) {
    const unit = a.produces.kind === "fixed" ? a.produces.units[0] : 0;
    const dup = abilities.some(
      (b) =>
        b.tap &&
        !b.manaCost &&
        !b.otherCosts &&
        b.produces.kind === "fixed" &&
        b.produces.units.length === 1 &&
        b.produces.units[0] === unit,
    );
    if (!dup) abilities.push(a);
  }
  return {
    abilities,
    manual,
    snow,
    ...(entersTapped ? { entersTapped } : {}),
    ...(noUntap ? { noUntap } : {}),
    ...(damageWhenTapped > 0 ? { damageWhenTapped } : {}),
  };
}

/** Rules text of predefined tokens that make mana (CR 111.10), plus the common Eldrazi Spawn and Scion. */
export const TOKEN_MANA_TEXT: Readonly<Record<string, { readonly type: string; readonly text: string }>> = {
  Treasure: {
    type: "Token Artifact — Treasure",
    text: "{T}, Sacrifice this token: Add one mana of any color.",
  },
  Gold: { type: "Token Artifact — Gold", text: "Sacrifice this token: Add one mana of any color." },
  Powerstone: {
    type: "Token Artifact — Powerstone",
    text: "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.",
  },
  Vibranium: {
    type: "Token Artifact — Vibranium",
    text: "Indestructible\n{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.",
  },
  Heartwood: { type: "Token Artifact — Heartwood", text: "{T}: Add {R} or {G}." },
  "Eldrazi Spawn": { type: "Token Creature — Eldrazi Spawn", text: "Sacrifice this creature: Add {C}." },
  "Eldrazi Scion": { type: "Token Creature — Eldrazi Scion", text: "Sacrifice this creature: Add {C}." },
  Food: { type: "Token Artifact — Food", text: "{2}, {T}, Sacrifice this token: You gain 3 life." },
};

/** Mana abilities of a predefined token by name (Treasure, Gold, Powerstone …); none for Food or unknown names. */
export function tokenManaSource(name: string): ManaSourceProfile {
  const t = TOKEN_MANA_TEXT[name];
  if (!t) return { abilities: [], manual: [], snow: false };
  const card: CompactCard = {
    oid: `token:${name}`,
    name,
    layout: "token",
    mc: "",
    mv: 0,
    type: t.type,
    text: t.text,
    ci: "",
    colors: "",
    kw: [],
    leg: {},
    eur: null,
    img: "",
    set: "",
  };
  return parseManaSource(card);
}

/** The solver's view of a permanent from its profile and its table state. */
export function manaSourceState(
  id: string,
  profile: ManaSourceProfile,
  state: Omit<ManaSourceState, "id" | "abilities" | "snow" | "damageWhenTapped"> = {},
): ManaSourceState {
  return {
    id,
    abilities: profile.abilities,
    ...(profile.snow ? { snow: true } : {}),
    ...(profile.damageWhenTapped ? { damageWhenTapped: profile.damageWhenTapped } : {}),
    ...state,
  };
}

/** Every type an ability could ever make, without context (identity and land types count as any). */
export function productionMask(p: ManaProduction): ManaMask {
  switch (p.kind) {
    case "fixed":
      return p.units.reduce((m, u) => m | u, 0);
    case "options":
      return p.options.reduce((m, o) => o.reduce((x, u) => x | u, m), 0);
    case "oneType":
      return p.mask;
    case "identity":
    case "chosenColour":
      return COLOURS_MASK;
    case "landTypes":
      return p.coloursOnly ? COLOURS_MASK : ANY_TYPE;
  }
}
