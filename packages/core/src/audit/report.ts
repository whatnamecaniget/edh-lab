/**
 * The audit's report (T-196a): summaries of the card scan, the trigger audit and the statics audit, the markdown
 * for docs/rules/coverage-report.md, and the check against the filed baseline (baseline.json).
 */
import type { CardAudit, Finding, FindingClass } from "./audit.ts";
import { splitCondition } from "./oracle.ts";
import type { ScanSummary } from "./scan.ts";
import type { StaticClass, StaticFinding } from "./statics.ts";

export interface CardInfo {
  readonly legal: boolean;
  readonly rank: number | null;
  readonly decks: number;
}

export interface Shape {
  readonly cls: FindingClass;
  /** The trigger condition with numbers and names folded, and what happened. */
  readonly shape: string;
  readonly cards: number;
  readonly legal: number;
  readonly decks: number;
  /** Most played first. */
  readonly examples: readonly string[];
}

export interface AuditSummary {
  readonly audited: number;
  readonly abilities: number;
  /** Abilities whose condition the oracle read. */
  readonly read: number;
  /** Scenarios with a firm oracle verdict compared with the engine. */
  readonly compared: number;
  readonly unmatched: number;
  readonly classes: Readonly<Record<FindingClass, { cards: number; legal: number; scenarios: number }>>;
  readonly shapes: readonly Shape[];
  readonly statics: Readonly<
    Record<StaticClass, { cards: number; legal: number; examples: readonly string[] }>
  >;
  /** Findings played out as whole games with bots: how many showed again. */
  readonly played: { readonly findings: number; readonly confirmed: number; readonly botActed: number };
}

const CLASSES: readonly FindingClass[] = [
  "fires-wrong",
  "window-wrong",
  "silent-wrong",
  "no-event",
  "not-automated",
];
const STATIC_CLASSES: readonly StaticClass[] = [
  "anthem-wrong-player",
  "anthem-not-applied",
  "claims-triggers-wrong",
  "claims-triggers",
];
/** Classes that are rules mistakes (the others only say "by hand"). */
export const MISMATCH: readonly (FindingClass | StaticClass)[] = [
  "fires-wrong",
  "window-wrong",
  "silent-wrong",
  "no-event",
  "anthem-wrong-player",
  "anthem-not-applied",
  "claims-triggers-wrong",
];

/** A condition with numbers and names folded, so cards of one template group together. */
export function foldCondition(ability: string): string {
  const sentence = ability.replace(/^[A-Z0-9][A-Za-z0-9',’+. -]{0,40} — /, "");
  return (splitCondition(sentence)?.condition ?? sentence)
    .replace(/\d+/g, "N")
    .replace(/(?<=\s)[A-Z][A-Za-z'-]+(?: [A-Z][A-Za-z'-]+)*/g, "Xx");
}

function eventKind(example: Finding["example"]): string {
  return example.event
    .replace(/ (?:of|by) seat \d| seat \d/g, "")
    .replace(/^(\w+) (?:basic |legendary )?(\w+)?.*$/, (_, k, o) => (o === "itself" ? `${k} (itself)` : k));
}

export function summariseAudit(
  audits: readonly CardAudit[],
  statics: readonly StaticFinding[],
  info: (oid: string) => CardInfo,
  shapes = 60,
): AuditSummary {
  const classes = Object.fromEntries(CLASSES.map((c) => [c, { cards: 0, legal: 0, scenarios: 0 }])) as Record<
    FindingClass,
    { cards: number; legal: number; scenarios: number }
  >;
  const byShape = new Map<
    string,
    { cls: FindingClass; shape: string; cards: { name: string; decks: number; legal: boolean }[] }
  >();
  let played = 0;
  let confirmed = 0;
  let botActed = 0;
  for (const a of audits) {
    const i = info(a.oid);
    const seen = new Set<FindingClass>();
    for (const f of a.findings) {
      const c = classes[f.cls];
      c.scenarios += f.count;
      if (!seen.has(f.cls)) {
        seen.add(f.cls);
        c.cards++;
        if (i.legal) c.legal++;
      }
      if (f.played) {
        played++;
        if (f.played.confirmed > 0) confirmed++;
        if (f.played.byHand.length > 0) botActed++;
      }
      const shape = `${foldCondition(f.ability)}  →  ${eventKind(f.example)}: ${f.example.engine}`;
      const key = `${f.cls}|${shape}`;
      const s = byShape.get(key) ?? { cls: f.cls, shape, cards: [] };
      s.cards.push({ name: a.card, decks: i.decks, legal: i.legal });
      byShape.set(key, s);
    }
  }
  const st = Object.fromEntries(
    STATIC_CLASSES.map((c) => [c, { cards: 0, legal: 0, examples: [] as string[] }]),
  ) as Record<StaticClass, { cards: number; legal: number; examples: string[] }>;
  const order = [...statics].sort((a, b) => info(b.oid).decks - info(a.oid).decks);
  const counted = new Set<string>();
  for (const f of order) {
    if (counted.has(f.cls + f.oid)) continue;
    counted.add(f.cls + f.oid);
    const c = st[f.cls];
    c.cards++;
    if (info(f.oid).legal) c.legal++;
    if (c.examples.length < 12) c.examples.push(f.card);
  }
  return {
    audited: audits.length,
    abilities: audits.reduce((n, a) => n + a.abilities, 0),
    read: audits.reduce((n, a) => n + a.read, 0),
    compared: audits.reduce((n, a) => n + a.compared, 0),
    unmatched: audits.reduce((n, a) => n + a.unmatched, 0),
    classes,
    shapes: [...byShape.values()]
      .map((s) => {
        const cards = [...s.cards].sort((a, b) => b.decks - a.decks);
        return {
          cls: s.cls,
          shape: s.shape,
          cards: cards.length,
          legal: cards.filter((c) => c.legal).length,
          decks: cards.reduce((n, c) => n + c.decks, 0),
          examples: cards.slice(0, 4).map((c) => c.name),
        };
      })
      .sort(
        (a, b) => CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls) || b.decks - a.decks || b.cards - a.cards,
      )
      .filter((s, i, all) => all.slice(0, i).filter((x) => x.cls === s.cls).length < shapes),
    statics: st,
    played: { findings: played, confirmed, botActed },
  };
}

/** What the nightly run is held to: card counts per mismatch class that are filed gaps (docs/rules/engine-gaps.md). */
export interface Baseline {
  readonly note: string;
  /** Cards (all, not only Commander-legal) with at least one finding of the class. */
  readonly mismatch: Readonly<Record<string, number>>;
  /** Commander-legal cards with a triggered ability whose condition is matched by words only. */
  readonly fallbackCommanderLegal: number;
}

export function counts(scan: ScanSummary, audit: AuditSummary): Baseline["mismatch"] & { fallback: number } {
  const out: Record<string, number> = {};
  for (const c of MISMATCH)
    out[c] =
      c in audit.classes ? audit.classes[c as FindingClass].cards : audit.statics[c as StaticClass].cards;
  return { ...out, fallback: scan.routes.words.cards };
}

/** Problems against the baseline (empty: the run passes) and the classes whose baseline can be lowered. */
export function checkBaseline(
  base: Baseline,
  scan: ScanSummary,
  audit: AuditSummary,
): { failures: string[]; lower: string[] } {
  const failures: string[] = [];
  const lower: string[] = [];
  for (const c of MISMATCH) {
    const now =
      c in audit.classes ? audit.classes[c as FindingClass].cards : audit.statics[c as StaticClass].cards;
    const filed = base.mismatch[c] ?? 0;
    if (now > filed) failures.push(`${c}: ${now} cards, ${filed} filed as known gaps (engine-gaps.md)`);
    else if (now < filed) lower.push(`${c}: ${now} (baseline ${filed})`);
  }
  const words = scan.routes.words.cards;
  if (words > base.fallbackCommanderLegal)
    failures.push(
      `word-matched fallback triggers: ${words} Commander-legal cards, ${base.fallbackCommanderLegal} before`,
    );
  else if (words < base.fallbackCommanderLegal)
    lower.push(`word-matched fallback: ${words} (baseline ${base.fallbackCommanderLegal})`);
  return { failures, lower };
}

const n = (x: number): string => x.toLocaleString("en-US");
const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export interface ReportInput {
  readonly date: string;
  readonly dataBuilt?: string;
  readonly scan: ScanSummary;
  readonly audit: AuditSummary;
  readonly seconds: number;
  readonly baseline?: Baseline;
}

/** docs/rules/coverage-report.md: the summary (the full lists are in coverage.json and audit.json). */
export function renderReport(r: ReportInput): string {
  const { scan, audit } = r;
  const L: string[] = [];
  L.push("# Rules coverage and trigger audit (T-196a)");
  L.push("");
  L.push(
    "Generated " +
      r.date +
      " by " +
      String.fromCharCode(96) +
      "pnpm --filter @edh-lab/core audit:cards" +
      String.fromCharCode(96) +
      " from the data branch (" +
      n(scan.cards) +
      " cards, " +
      n(scan.commanderLegal) +
      " Commander-legal" +
      (r.dataBuilt ? `, EDHREC lists built ${r.dataBuilt}` : "") +
      "), in " +
      Math.round(r.seconds) +
      " s. " +
      "Summary only: the full lists (coverage.json, audit.json) are published on the data branch under " +
      String.fromCharCode(96) +
      "audit/" +
      String.fromCharCode(96) +
      " by the nightly workflow. Do not edit by hand.",
  );
  L.push("");
  L.push("## 1. Parser coverage (Commander-legal cards)");
  L.push("");
  L.push("| Cards by EDHREC rank | Cards | No Manual part | Share |");
  L.push("| --- | ---: | ---: | ---: |");
  for (const [k, v] of Object.entries(scan.tiers))
    L.push(
      `| ${k === "all" ? "all" : `top ${n(Number(k.slice(3)))}`} | ${n(v.cards)} | ${n(v.full)} | ${v.percent}% |`,
    );
  L.push("");
  L.push(
    "Weighted by play (estimated decks: EDHREC's 500 most-played commanders, decks times inclusion): **" +
      scan.weightedPercent +
      "%** of card slots are cards with no Manual part. Parse failures: " +
      scan.parseFailures +
      ".",
  );
  L.push("");
  L.push("| Ability kind | Abilities | With a Manual part | Fully parsed |");
  L.push("| --- | ---: | ---: | ---: |");
  for (const [k, v] of Object.entries(scan.abilities).sort((a, b) => b[1].total - a[1].total))
    L.push(
      `| ${k} | ${n(v.total)} | ${n(v.manual)} | ${v.total ? Math.round((1000 * (v.total - v.manual)) / v.total) / 10 : 0}% |`,
    );
  L.push("");
  L.push("## 2. How triggered abilities reach the runtime (Commander-legal)");
  L.push("");
  L.push("| Route | Abilities | Cards | Estimated decks |");
  L.push("| --- | ---: | ---: | ---: |");
  const routeText: Record<string, string> = {
    event: "event: parsed, triggered from an engine event",
    words: "**words: condition not parsed, matched by its words (can ask the wrong player)**",
    reminder: "reminder: parsed, no engine event, a reminder when an event plausibly fits",
    never: "never: parsed, the runtime never triggers it",
    engine: "engine: Saga chapters (lore counters)",
  };
  for (const k of ["event", "words", "reminder", "never", "engine"] as const)
    L.push(
      `| ${routeText[k]} | ${n(scan.routes[k].abilities)} | ${n(scan.routes[k].cards)} | ${n(scan.routes[k].decks)} |`,
    );
  L.push("");
  L.push(
    `### Most played cards with a word-matched trigger (top 40 of ${n(scan.fallback.filter((f) => f.route === "words").length)} abilities)`,
  );
  L.push("");
  L.push("| Card | Rank | Trigger |");
  L.push("| --- | ---: | --- |");
  for (const f of scan.fallback.filter((x) => x.route === "words").slice(0, 40))
    L.push(`| ${cell(f.name)} | ${f.rank ?? ""} | ${cell(f.text.slice(0, 150))} |`);
  L.push("");
  L.push("### Most played cards with a trigger that never triggers or only reminds (top 25)");
  L.push("");
  L.push("| Card | Rank | Route | Kind | Trigger |");
  L.push("| --- | ---: | --- | --- | --- |");
  for (const f of scan.fallback.filter((x) => x.route !== "words").slice(0, 25))
    L.push(
      `| ${cell(f.name)} | ${f.rank ?? ""} | ${f.route} | ${f.trigger} | ${cell(f.text.slice(0, 120))} |`,
    );
  L.push("");
  L.push("## 3. Manual clause shapes (top 40 by estimated decks)");
  L.push("");
  L.push("| Decks | Cards | Phrase | Most played example |");
  L.push("| ---: | ---: | --- | --- |");
  for (const s of scan.shapes.slice(0, 40))
    L.push(`| ${n(s.decks)} | ${s.cards} | ${cell(s.phrase.slice(0, 110))} | ${cell(s.example)} |`);
  L.push("");
  L.push("## 4. Trigger audit: the oracle against the engine");
  L.push("");
  L.push(
    n(audit.audited) +
      " permanents with a triggered paragraph; the oracle (packages/core/src/audit/oracle.ts, independent of the parser) read " +
      n(audit.read) +
      " of " +
      n(audit.abilities) +
      " conditions. Each card sat in seat 0 and seat 2 of 124 recorded four-player games " +
      "(every acting and active seat: land played, fetch land cracked, spells cast, cards drawn, life gained, creatures entering, dying, attacking, " +
      "blocking, dealing combat damage, steps), and the effects runtime was asked for every recorded event: **" +
      n(audit.compared) +
      " comparisons** with a firm oracle verdict.",
  );
  L.push("");
  L.push("| Class | Cards | Commander-legal | Scenarios | Meaning |");
  L.push("| --- | ---: | ---: | ---: | --- |");
  const meaning: Record<FindingClass, string> = {
    "fires-wrong": "triggers automatically although the condition is false (wrong player or event)",
    "window-wrong":
      'a "check whether this triggers" window although the condition is false; bots carry it out',
    "silent-wrong": "the condition is true and nothing happens (no trigger, no window)",
    "no-event": "the condition is true and the engine raises no event for it",
    "not-automated": "the condition is true and only a reminder window opens (correct, by hand)",
  };
  for (const c of CLASSES)
    L.push(
      `| ${c} | ${n(audit.classes[c].cards)} | ${n(audit.classes[c].legal)} | ${n(audit.classes[c].scenarios)} | ${meaning[c]} |`,
    );
  L.push("");
  L.push(
    "Played out as whole games through submit with bots (human in seat 0 and in seat 2): " +
      n(audit.played.findings) +
      " findings, " +
      n(audit.played.confirmed) +
      " showed again; in " +
      n(audit.played.botActed) +
      " a bot carried out the window of a trigger that had not triggered.",
  );
  L.push("");
  for (const c of CLASSES) {
    const list = audit.shapes.filter((s) => s.cls === c).slice(0, c === "not-automated" ? 10 : 25);
    if (list.length === 0) continue;
    L.push(`### ${c}: top shapes`);
    L.push("");
    L.push("| Cards | Legal | Decks | Condition → event: engine | Examples |");
    L.push("| ---: | ---: | ---: | --- | --- |");
    for (const s of list)
      L.push(
        `| ${s.cards} | ${s.legal} | ${n(s.decks)} | ${cell(s.shape.slice(0, 150))} | ${cell(s.examples.join(", "))} |`,
      );
    L.push("");
  }
  L.push("## 5. Static abilities with a controller");
  L.push("");
  L.push("| Class | Cards | Commander-legal | Most played |");
  L.push("| --- | ---: | ---: | --- |");
  for (const c of STATIC_CLASSES)
    L.push(
      `| ${c} | ${audit.statics[c].cards} | ${audit.statics[c].legal} | ${cell(audit.statics[c].examples.join(", "))} |`,
    );
  L.push("");
  L.push(
    "anthem: \"Creatures you control / your opponents control get +N/+N\" against the runtime's continuous effects on every seat's creatures. " +
      'claims-triggers-wrong: with the card on the battlefield, another player\'s ordinary trigger (Soul Warden) becomes a "check this trigger" ' +
      "reminder although the card speaks only of its controller's permanents (or not of triggering at all).",
  );
  L.push("");
  if (r.baseline) {
    L.push("## 6. Baseline");
    L.push("");
    L.push(
      "The nightly run fails when a class has more cards than filed here (packages/core/src/audit/baseline.json; the gaps are in engine-gaps.md):",
    );
    L.push("");
    L.push("| Class | Filed |");
    L.push("| --- | ---: |");
    for (const [k, v] of Object.entries(r.baseline.mismatch)) L.push(`| ${k} | ${v} |`);
    L.push(`| word-matched fallback (Commander-legal cards) | ${r.baseline.fallbackCommanderLegal} |`);
    L.push("");
  }
  return L.join("\n");
}
