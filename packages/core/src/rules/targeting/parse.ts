/**
 * Oracle text -> target specs (CR 115). Splits the text into abilities (spell text, activated, triggered,
 * keyword, granted), modes (CR 700.2, spree) and finds each instance of the word "target". A phrase that is
 * not fully understood is reported in `unparsed` instead of being guessed, so the engine can offer
 * "resolve manually" for that ability.
 */
import type { CompactCard } from "../../card.ts";
import { cardFaces, stripReminderText } from "../../card-helpers.ts";
import { parseTargetNoun, type SpecFlags } from "./phrase.ts";
import type {
  AbilityKind,
  ModeChoice,
  ParsedAbility,
  ParsedCardTargets,
  ParsedFaceTargets,
  ParsedMode,
  ParsedTargets,
  ParseStatus,
  TargetOption,
  TargetSpec,
  UnparsedTarget,
} from "./types.ts";
import { escapeRegExp, joinTokens, NUMBER_WORDS, tokenize } from "./words.ts";

export interface ParseOptions {
  /** Card or face name; occurrences become "~". */
  readonly name?: string;
  /** Type line of the face; decides spell vs static text and Aura enchant targets. */
  readonly typeLine?: string;
}

/** "any target": a creature, player, planeswalker or battle (CR 115.4). */
export const ANY_TARGET: readonly TargetOption[] = [
  { kind: "permanent", filter: { types: ["Creature"] } },
  { kind: "player", who: { rel: "any" } },
  { kind: "permanent", filter: { types: ["Planeswalker"] } },
  { kind: "permanent", filter: { types: ["Battle"] } },
];

/** Words before "target" that make it a noun or verb, not a new target ("becomes the target", "that target"). */
const NOT_A_TARGET_BEFORE = new Set([
  "the",
  "a",
  "an",
  "new",
  "its",
  "their",
  "single",
  "each",
  "only",
  "his",
  "her",
  "this",
  "these",
  "those",
  "same",
  "legal",
  "illegal",
  "first",
  "second",
  "that",
  "which",
  "it",
  "they",
  "can",
  "could",
  "cannot",
  "can't",
  "would",
  "must",
  "may",
  "who",
  "spell",
  "spells",
  "ability",
  "abilities",
  "doesn't",
  "don't",
  "didn't",
  "you",
  "~",
]);

// ---------------------------------------------------------------------------------------------------------
// Text preparation

/** Replaces the card's own name (and a legendary short name) with "~". */
export function normaliseNames(text: string, name: string | undefined): string {
  let out = text;
  const names = new Set<string>();
  if (name) {
    for (const n of name.split(" // ")) {
      names.add(n);
      const short = n.split(", ")[0];
      if (short && short !== n && short.length > 2) names.add(short);
    }
  }
  for (const n of [...names].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`\\b${escapeRegExp(n)}\\b`, "g"), "~");
  }
  return out.replace(
    /\b[Tt]his (creature|spell|artifact|enchantment|land|permanent|card|Equipment|Vehicle|Aura|planeswalker|battle|token|Saga|Spacecraft)\b/g,
    "~",
  );
}

interface Group {
  header: string;
  modes: { text: string; cost?: string }[];
  spree: boolean;
}

function groupLines(lines: readonly string[]): Group[] {
  const groups: Group[] = [];
  for (const line of lines) {
    const last = groups[groups.length - 1];
    if (line.startsWith("•") && last) {
      last.modes.push({ text: line.replace(/^•\s*/, "") });
      continue;
    }
    const spree = /^\+\s*((?:\{[^}]*\})+)\s*—\s*(.*)$/.exec(line);
    if (spree && last) {
      last.modes.push({ text: spree[2] ?? "", cost: spree[1] ?? "" });
      last.spree = true;
      continue;
    }
    groups.push({ header: line, modes: [], spree: /^Spree$/i.test(line) });
  }
  return groups;
}

/** Drops an ability word or mode name ("Landfall — ", "• Khans — "), CR 207.2c. */
function stripAbilityWord(line: string): string {
  const m = /^([A-Z][A-Za-z'’ ,-]{0,40}?) — (.+)$/.exec(line);
  if (!m || /^Choose\b/i.test(m[1] ?? "")) return line;
  return m[2] ?? line;
}

function modeCount(header: string, modeTotal: number, spree: boolean): Omit<ModeChoice, "modes"> {
  if (spree) return { min: 1, max: modeTotal, spree: true };
  const h = header.toLowerCase();
  let min = 1;
  let max = 1;
  const m =
    /choose (one or both|one or more|one or two|up to (?:one|two|three|four|five)|any number|one|two|three|four|five)\b/.exec(
      h,
    );
  const what = m?.[1] ?? "one";
  if (what === "one or both") max = 2;
  else if (what === "one or more") max = modeTotal;
  else if (what === "one or two") max = 2;
  else if (what === "any number") {
    min = 0;
    max = modeTotal;
  } else if (what.startsWith("up to ")) {
    min = 0;
    max = NUMBER_WORDS[what.slice(6)] ?? 1;
  } else {
    min = NUMBER_WORDS[what] ?? 1;
    max = min;
  }
  const out: { -readonly [K in keyof Omit<ModeChoice, "modes">]: Omit<ModeChoice, "modes">[K] } = {
    min,
    max,
  };
  const inst = /you may choose (both|two|three|four|any number) instead/.exec(h);
  if (inst)
    out.conditionalMax =
      inst[1] === "both" ? 2 : inst[1] === "any number" ? modeTotal : (NUMBER_WORDS[inst[1] ?? ""] ?? max);
  if (/same mode more than once/.test(h)) out.repeatable = true;
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Scanning one piece of text for targets

interface ScanState {
  next: number;
}

interface ScanResult {
  specs: TargetSpec[];
  unparsed: UnparsedTarget[];
}

interface Quantity {
  min: number;
  max: number | null;
  variable?: "X" | "upToX";
  start: number;
  counted: boolean;
  distinct: boolean;
  any: boolean;
}

const low = (tokens: readonly string[], i: number): string => (tokens[i] ?? "").toLowerCase();

function readQuantity(tokens: readonly string[], i: number): Quantity {
  let j = i - 1;
  let distinct = false;
  let any = false;
  if (low(tokens, j) === "other" || low(tokens, j) === "another") {
    distinct = true;
    j--;
  }
  if (low(tokens, j) === "any") {
    any = true;
    j--;
  }
  const n = (k: number) => {
    const t = tokens[k] ?? "";
    // only number words or X: digits before "target" are damage amounts, not counts
    if (t === "X") return "X" as const;
    return NUMBER_WORDS[t.toLowerCase()];
  };
  const base = { distinct, any };
  if (!any) {
    const c = n(j);
    if (c !== undefined && low(tokens, j - 1) === "to" && low(tokens, j - 2) === "up") {
      return c === "X"
        ? { ...base, min: 0, max: null, variable: "upToX", start: j - 2, counted: true }
        : { ...base, min: 0, max: c, start: j - 2, counted: true };
    }
    if (low(tokens, j) === "of" && low(tokens, j - 1) === "number" && low(tokens, j - 2) === "any") {
      return { ...base, min: 0, max: null, start: j - 2, counted: true };
    }
    if (low(tokens, j) === "two" && low(tokens, j - 1) === "or" && low(tokens, j - 2) === "one") {
      return { ...base, min: 1, max: 2, start: j - 2, counted: true };
    }
    if (
      low(tokens, j) === "three" &&
      low(tokens, j - 1) === "or" &&
      low(tokens, j - 2) === "," &&
      low(tokens, j - 3) === "two" &&
      low(tokens, j - 4) === "," &&
      low(tokens, j - 5) === "one"
    ) {
      return { ...base, min: 1, max: 3, start: j - 5, counted: true };
    }
    if (c !== undefined && c !== 0) {
      return c === "X"
        ? { ...base, min: 0, max: null, variable: "X", start: j, counted: true }
        : { ...base, min: c, max: c, start: j, counted: true };
    }
  }
  return { ...base, min: 1, max: 1, start: j + 1, counted: false };
}

function templateOf(phrase: string): string {
  return phrase
    .toLowerCase()
    .replace(/\{[^}]+\}/g, "{N}")
    .replace(/\b\d+\b/g, "N")
    .trim();
}

function hasPlayerOption(spec: TargetSpec): boolean {
  return spec.options.some((o) => o.kind === "player");
}

function scan(text: string, st: ScanState, scope: readonly TargetSpec[]): ScanResult {
  const tokens = tokenize(text);
  const specs: TargetSpec[] = [];
  const unparsed: UnparsedTarget[] = [];
  let reflexiveFrom = Number.POSITIVE_INFINITY;
  for (let k = 0; k < tokens.length; k++) {
    if (
      (low(tokens, k) === "when" || low(tokens, k) === "whenever") &&
      low(tokens, k + 1) === "you" &&
      (low(tokens, k + 2) === "do" || low(tokens, k + 2) === "don't") &&
      low(tokens, k + 3) === ","
    ) {
      reflexiveFrom = k;
      break;
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    const w = low(tokens, i);
    if (w !== "target" && w !== "targets") continue;
    const prev = low(tokens, i - 1);
    const next = low(tokens, i + 1);
    if (next === "of") continue;
    const q = readQuantity(tokens, i);
    if (!q.any && !q.distinct && !q.counted && NOT_A_TARGET_BEFORE.has(prev)) continue;
    if (w === "targets" && !q.counted && !q.any) continue;

    const earlier = [...scope, ...specs];
    const id = `t${st.next}`;
    const divided =
      low(tokens, q.start - 1) === "among" &&
      low(tokens, q.start - 2) === "choose" &&
      low(tokens, q.start - 5) === "divided";
    let options: readonly TargetOption[] | undefined;
    let length = 0;
    let excludeSource = false;
    let flags: SpecFlags = {};
    let failure: string | undefined;

    if (w === "targets" || q.any) {
      options = ANY_TARGET;
    } else {
      const lastPlayer = [...earlier].reverse().find(hasPlayerOption);
      const r = parseTargetNoun(tokens, i + 1, {
        nextSpecId: `t${st.next + 1}`,
        ...(lastPlayer ? { lastPlayerSpec: lastPlayer.id } : {}),
      });
      if (r.ok) {
        options = r.options;
        length = r.length;
        excludeSource = r.flags.excludeSource === true;
        flags = r.flags;
      } else if (q.distinct && r.reason === "no noun after target" && earlier.length > 0) {
        options = (earlier[earlier.length - 1] as TargetSpec).options;
      } else failure = r.reason;
    }

    const phraseTokens = tokens.slice(q.start, i + 1 + length);
    if (!options || failure !== undefined) {
      const phrase = joinTokens(tokens.slice(q.start, i + 9));
      unparsed.push({ phrase, reason: failure ?? "not understood", template: templateOf(phrase) });
      continue;
    }
    st.next++;
    const spec: { -readonly [K in keyof TargetSpec]: TargetSpec[K] } = {
      id,
      text: joinTokens(phraseTokens),
      min: q.min,
      max: q.max,
      options,
    };
    if (q.variable) spec.variable = q.variable;
    if (q.distinct) {
      if (earlier.length > 0) spec.distinctFrom = earlier.map((s) => s.id);
      else excludeSource = true;
    }
    if (excludeSource) spec.excludeSource = true;
    if (divided) spec.divided = true;
    if (flags.differentControllers) spec.differentControllers = true;
    if (flags.sameOwner) spec.sameOwner = true;
    if (i > reflexiveFrom) spec.reflexive = true;
    specs.push(spec);
  }
  return { specs, unparsed };
}

function affectsOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(
    /\beach (other )?(opponent|player|creature|nonland permanent|permanent|artifact|enchantment|land|planeswalker)s?\b/gi,
  )) {
    const phrase = m[0].toLowerCase();
    if (!out.includes(phrase)) out.push(phrase);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Keyword abilities whose rules text targets (the reminder text is stripped, so the rule is rebuilt here)

interface KeywordExpansion {
  readonly kind: AbilityKind;
  readonly text: string;
  readonly cost?: string;
}

const COST = "((?:\\{[^}]*\\})+|—.+)";

function expandKeyword(piece: string): KeywordExpansion | undefined {
  const p = piece.trim().replace(/\.$/, "");
  let m = new RegExp(`^Equip(?:\\s+([^{—\\s].*?))?\\s*${COST}$`).exec(p);
  if (m) {
    // CR 702.6a; an Equipment that is also a creature can't equip itself (CR 301.5c)
    const qual = m[1]?.trim();
    const noun = !qual ? "creature" : /\bcreature\b/.test(qual) ? qual : `${qual} creature`;
    return { kind: "keyword", text: `Attach to another target ${noun} you control.`, cost: costOf(m[2]) };
  }
  m = new RegExp(`^Fortify\\s*${COST}$`).exec(p);
  if (m) return { kind: "keyword", text: "Attach to target land you control.", cost: costOf(m[1]) }; // CR 702.67a
  m = new RegExp(`^Reconfigure\\s*${COST}$`).exec(p);
  if (m)
    return { kind: "keyword", text: "Attach to another target creature you control.", cost: costOf(m[1]) }; // CR 702.151a
  m = /^Bestow\s+((?:\{[^}]*\})+)$/.exec(p);
  if (m) return { kind: "keyword", text: "Enchant target creature.", cost: m[1] ?? "" }; // CR 702.103
  m = /^Backup (\d+|X)$/.exec(p);
  if (m) return { kind: "keyword", text: `Put ${m[1]} +1/+1 counters on target creature.` }; // CR 702.165a
  m = /^Modular (\d+|X)$/.exec(p);
  if (m) return { kind: "keyword", text: "Put its +1/+1 counters on target artifact creature." }; // CR 702.43a
  m = /^Scavenge\s+((?:\{[^}]*\})+)$/.exec(p);
  if (m) return { kind: "keyword", text: "Put +1/+1 counters on target creature.", cost: m[1] ?? "" }; // CR 702.97a
  m = /^Soulshift (\d+)$/.exec(p);
  if (m)
    return {
      kind: "keyword",
      text: `Return target Spirit card with mana value ${m[1]} or less from your graveyard to your hand.`,
    }; // CR 702.46a
  m = /^Mutate\s+((?:\{[^}]*\})+)$/.exec(p);
  if (m) return { kind: "keyword", text: "Mutate onto target non-Human creature you own.", cost: m[1] ?? "" }; // CR 702.140a
  if (/^Provoke$/.test(p))
    return {
      kind: "keyword",
      text: "Untap target creature defending player controls and it blocks ~ if able.",
    }; // CR 702.39a
  return undefined;
}

function costOf(raw: string | undefined): string {
  return (raw ?? "").replace(/^—/, "").trim();
}

// ---------------------------------------------------------------------------------------------------------

function statusOf(abilities: readonly ParsedAbility[]): ParseStatus {
  if (abilities.some(needsManualTargets)) return "unparsed";
  if (abilities.some((a) => allTargetSpecs(a).length > 0)) return "parsed";
  return "none";
}

/**
 * True when some target phrase of the ability (or one of its modes) was not understood: the engine should show
 * "resolve manually" for it instead of enforcing targets.
 */
export function needsManualTargets(ability: ParsedAbility): boolean {
  return ability.unparsed.length > 0 || (ability.modes?.modes.some((m) => m.unparsed.length > 0) ?? false);
}

/** Every target spec of an ability: its own plus those of every mode. */
export function allTargetSpecs(ability: ParsedAbility): TargetSpec[] {
  return [...ability.targets, ...(ability.modes?.modes.flatMap((m) => m.targets) ?? [])];
}

/** Target specs that apply when these modes are chosen (CR 601.2c: other modes' targets are not chosen). */
export function targetsForModes(ability: ParsedAbility, modeIndices: readonly number[]): TargetSpec[] {
  const modes = ability.modes?.modes ?? [];
  return [...ability.targets, ...modeIndices.flatMap((i) => modes[i]?.targets ?? [])];
}

interface AbilityDraft {
  kind: AbilityKind;
  text: string;
  cost?: string;
  modes?: { header: string; list: { text: string; cost?: string }[]; spree: boolean };
  enchant?: boolean;
}

function classify(line: string, isPermanentFace: boolean): AbilityDraft {
  // Saga chapter abilities are triggered abilities (CR 714.2b): "I — ...", "II, III — ..."
  const chapter = /^[IVX]+(?:, [IVX]+)* — (.+)$/.exec(line);
  if (chapter) return { kind: "triggered", text: chapter[1] ?? "" };
  const body = stripAbilityWord(line);
  if (/^(When|Whenever|At)\b/.test(body)) return { kind: "triggered", text: body };
  const colon = body.indexOf(":");
  if (colon > 0) {
    const cost = body.slice(0, colon);
    if (!cost.includes(".") && cost.length < 140 && !/^(Choose|If|As long as)\b/.test(cost)) {
      return { kind: "activated", text: body.slice(colon + 1).trim(), cost: cost.trim() };
    }
  }
  return { kind: isPermanentFace ? "static" : "spell", text: body };
}

/** Parses the targets of one face's oracle text. */
export function parseOracleTargets(text: string, options: ParseOptions = {}): ParsedTargets {
  const typeLine = options.typeLine ?? "";
  const isAura = /\bAura\b/.test(typeLine);
  const isPermanentFace = /\b(Creature|Artifact|Enchantment|Land|Planeswalker|Battle)\b/.test(typeLine);
  let norm = normaliseNames(stripReminderText(text), options.name);

  // quoted abilities granted to other objects (CR 113.2c-ish: they are abilities of that object)
  const granted: string[] = [];
  norm = norm.replace(/"([^"]*)"/g, (_all, inner: string) => {
    granted.push(inner);
    return '""';
  });

  const lines = norm
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l !== "//");
  const overload = lines.some((l) => /^Overload\b/.test(l));

  const drafts: AbilityDraft[] = [];
  for (const g of groupLines(lines)) {
    const enchant = /^Enchant (?!ed)(.+)$/.exec(g.header);
    if (enchant && (isAura || typeLine === "") && g.modes.length === 0) {
      drafts.push({ kind: "spell", text: `Enchant target ${enchant[1]}.`, enchant: true });
      continue;
    }
    const pieces = g.header.split(/,\s*/);
    const kws = g.modes.length === 0 ? pieces.map(expandKeyword) : [];
    if (kws.some((k) => k !== undefined) && !/[.:]\s*\S/.test(g.header.replace(/\.$/, ""))) {
      for (const k of kws) if (k) drafts.push({ ...k });
      continue;
    }
    const d = classify(g.header, isPermanentFace);
    if (g.modes.length > 0) {
      d.modes = { header: d.text, list: g.modes, spree: g.spree };
      if (/^choose\b/i.test(d.text) || g.spree) d.text = "";
    }
    drafts.push(d);
  }
  for (const gtext of granted) {
    const d = classify(gtext, true);
    drafts.push({ ...d, kind: "granted" });
  }

  const abilities: ParsedAbility[] = drafts.map((d, index) => {
    const st: ScanState = { next: 0 };
    // a "choose ..." header has no targets of its own; scan only what precedes it
    const headerText = d.modes ? d.text.replace(/,?\s*choose\b[\s\S]*$/i, "") : d.text;
    const head = scan(headerText, st, []);
    const targets = d.enchant ? head.specs.map((s) => ({ ...s, fromEnchant: true })) : head.specs;
    let modes: ModeChoice | undefined;
    if (d.modes) {
      const list: ParsedMode[] = d.modes.list.map((m, mi) => {
        const r = scan(stripAbilityWord(m.text), st, targets);
        const mode: { -readonly [K in keyof ParsedMode]: ParsedMode[K] } = {
          index: mi,
          text: m.text,
          targets: r.specs,
          unparsed: r.unparsed,
        };
        if (m.cost !== undefined) mode.cost = m.cost;
        return mode;
      });
      modes = { ...modeCount(d.modes.header, list.length, d.modes.spree), modes: list };
    }
    const ability: { -readonly [K in keyof ParsedAbility]: ParsedAbility[K] } = {
      index,
      kind: d.kind,
      text: d.modes ? [d.modes.header, ...d.modes.list.map((m) => `• ${m.text}`)].join("\n") : d.text,
      targets,
      unparsed: head.unparsed,
      affects: affectsOf([d.text, ...(d.modes?.list.map((m) => m.text) ?? [])].join(" ")),
    };
    if (d.cost !== undefined) ability.cost = d.cost;
    if (modes) ability.modes = modes;
    if (overload && d.kind === "spell" && allTargetSpecs(ability).length > 0) ability.overload = true;
    return ability;
  });
  return { abilities, status: statusOf(abilities) };
}

/** Parses every face of a card (CR 712: each face has its own abilities). */
export function parseCardTargets(card: CompactCard): ParsedCardTargets {
  const faces: ParsedFaceTargets[] = cardFaces(card).map((f) => ({
    face: f.name,
    ...parseOracleTargets(f.text, {
      name: card.name.includes(" // ") ? `${card.name} // ${f.name}` : card.name,
      typeLine: f.type,
    }),
  }));
  const statuses = faces.map((f) => f.status);
  const status: ParseStatus = statuses.includes("unparsed")
    ? "unparsed"
    : statuses.includes("parsed")
      ? "parsed"
      : "none";
  return { name: card.name, faces, status };
}
