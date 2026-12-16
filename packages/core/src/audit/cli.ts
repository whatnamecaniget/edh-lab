/**
 * pnpm --filter @edh-lab/core audit:cards -- --cards <cards.v2.json.gz> [options]   (T-196a)
 *
 * Scans every card with the effects parser, audits every permanent with a triggered ability against the oracle
 * (124 recorded four-player games, the card in seat 0 and in seat 2), plays the findings out as whole games with
 * bots, checks the static abilities that carry a controller, and writes coverage.json, audit.json and
 * coverage-report.md. With --check it exits 1 when a mismatch class has more cards than filed in baseline.json
 * or when more Commander-legal cards have a word-matched trigger than before.
 *
 * Options: --cards <file> (or EDH_DATA_DIR/cards.v2.json.gz), --edhrec <file> (EDH_DATA_DIR/edhrec.json.gz),
 * --out <dir> (audit-out), --report <file.md> (also write the summary there), --jobs <n> (worker threads),
 * --sample <n> (every n-th card: a quick look), --check, --update-baseline, --decks <dir> (plain-text deck
 * lists, one "1 Card Name" per line: a per-deck list of findings in <out>/decks.md; never committed),
 * --decks-only (audit only the cards of those decks).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { gunzipSync } from "node:zlib";
import type { CompactCard } from "../card.ts";
import { decodeCards } from "../card-wire.ts";
import type { CardAudit } from "./audit.ts";
import { auditable, auditCard, confirm } from "./audit.ts";
import type { Baseline, CardInfo } from "./report.ts";
import { checkBaseline, counts, renderReport, summariseAudit } from "./report.ts";
import { deckWeights, scanCard, summarise } from "./scan.ts";
import type { StaticFinding } from "./statics.ts";
import { auditStatics, staticsBoard, staticsCandidate } from "./statics.ts";
import { buildTapes, probes } from "./tapes.ts";

interface Job {
  readonly cards: string;
  readonly jobs: number;
  readonly index: number;
  readonly sample: number;
  readonly only: readonly string[] | null;
}

function readJson(path: string): unknown {
  const raw = readFileSync(path);
  return JSON.parse((path.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"));
}

function loadCards(path: string): CompactCard[] {
  const raw = readJson(path) as unknown[];
  const first = raw[0] as { leg?: unknown } | undefined;
  return typeof first?.leg === "string" ? decodeCards(raw as never) : (raw as CompactCard[]);
}

/** The slice of the audit one thread does: every jobs-th auditable card, findings played out. */
function auditSlice(job: Job): CardAudit[] {
  const cards = loadCards(job.cards);
  const p = probes(cards);
  const tapes = buildTapes(p);
  const bad = tapes.filter((t) => t.problems.length > 0);
  if (bad.length > 0)
    throw new Error(`tapes failed: ${bad.map((t) => `${t.id}: ${t.problems[0]}`).join("; ")}`);
  const only = job.only ? new Set(job.only) : null;
  const list = cards
    .filter((c) => (only ? only.has(c.oid) : true) && auditable(c))
    .filter((_, i) => i % job.sample === 0)
    .filter((_, i) => i % job.jobs === job.index);
  return list.map((card) => {
    const a = auditCard(card, tapes);
    return a.findings.length === 0 ? a : { ...a, findings: a.findings.map((f) => confirm(p, card, f)) };
  });
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

function deckNames(path: string): string[] {
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*\d+x?\s+/, "")
        .replace(/\s+\([A-Z0-9]+\)\s+\S+.*$/, "")
        .trim(),
    )
    .filter((l) => l.length > 0 && !/^(?:Deck|Commander|Sideboard|Companion|About|Name )/i.test(l));
}

async function main(): Promise<void> {
  const t0 = Date.now();
  const dataDir = process.env.EDH_DATA_DIR;
  const cardsPath = arg("cards") ?? (dataDir ? join(dataDir, "cards.v2.json.gz") : undefined);
  if (!cardsPath || !existsSync(cardsPath)) {
    console.error(
      "audit:cards needs --cards <cards.v2.json.gz> (git show origin/data:cards.v2.json.gz > file)",
    );
    process.exit(2);
  }
  const edhrecPath = arg("edhrec") ?? (dataDir ? join(dataDir, "edhrec.json.gz") : undefined);
  const out = arg("out") ?? "audit-out";
  const sample = Math.max(1, Number(arg("sample") ?? 1));
  const jobs = Math.max(1, Math.min(16, Number(arg("jobs") ?? Math.min(4, availableParallelism()))));
  mkdirSync(out, { recursive: true });

  const cards = loadCards(cardsPath);
  const edhrec = edhrecPath && existsSync(edhrecPath) ? readJson(edhrecPath) : null;
  const weights = deckWeights(edhrec);
  const byOid = new Map(cards.map((c) => [c.oid, c]));
  const info = (oid: string): CardInfo => {
    const c = byOid.get(oid);
    return {
      legal: c?.leg.commander === "legal",
      rank: typeof c?.rank === "number" ? c.rank : null,
      decks: weights.get(oid) ?? 0,
    };
  };

  // Decks (local files, never committed): which cards to look at.
  const decksDir = arg("decks");
  const decks = new Map<string, CompactCard[]>();
  if (decksDir && existsSync(decksDir)) {
    const byName = new Map<string, CompactCard>();
    for (const c of cards) {
      byName.set(c.name.toLowerCase(), c);
      const front = c.name.split(" // ")[0];
      if (front && !byName.has(front.toLowerCase())) byName.set(front.toLowerCase(), c);
    }
    for (const file of readdirSync(decksDir).filter((f) => f.endsWith(".txt")))
      decks.set(
        file.replace(/\.txt$/, ""),
        deckNames(join(decksDir, file)).flatMap((n) => byName.get(n.toLowerCase()) ?? []),
      );
  }
  const only = flag("decks-only") ? [...new Set([...decks.values()].flat().map((c) => c.oid))] : null;

  console.log(`scan: ${cards.length} cards`);
  const scan = summarise(cards.map((c) => scanCard(c, weights.get(c.oid) ?? 0)));

  console.log("statics");
  const board = staticsBoard(probes(cards));
  const statics: StaticFinding[] = cards
    .filter((c) => (only ? only.includes(c.oid) : true) && staticsCandidate(c))
    .flatMap((c) => auditStatics(c, board));

  console.log(`trigger audit: ${jobs} thread(s)${sample > 1 ? `, every ${sample}. card` : ""}`);
  const slices = await Promise.all(
    Array.from({ length: jobs }, (_, index) => {
      const job: Job = { cards: cardsPath, jobs, index, sample, only };
      if (jobs === 1) return Promise.resolve(auditSlice(job));
      return new Promise<CardAudit[]>((done, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: job });
        w.once("message", (m: CardAudit[]) => done(m));
        w.once("error", fail);
        w.once("exit", (code) =>
          code === 0 ? undefined : fail(new Error(`audit worker exited with ${code}`)),
        );
      });
    }),
  );
  const audits = slices.flat().sort((a, b) => (a.card < b.card ? -1 : a.card > b.card ? 1 : 0));
  const audit = summariseAudit(audits, statics, info);
  const seconds = (Date.now() - t0) / 1000;

  const here = dirname(fileURLToPath(import.meta.url));
  const baselinePath = join(here, "baseline.json");
  const now = counts(scan, audit);
  if (flag("update-baseline")) {
    const { fallback, ...mismatch } = now;
    const next: Baseline = {
      note: "Cards per mismatch class that are filed gaps in docs/rules/engine-gaps.md (T-196a). The nightly audit fails above these numbers; lower them as the gaps are fixed, never raise them without filing the gap.",
      mismatch,
      fallbackCommanderLegal: fallback,
    };
    writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
  }
  const baseline = existsSync(baselinePath) ? (readJson(baselinePath) as Baseline) : undefined;

  const date = new Date().toISOString().slice(0, 10);
  const dataBuilt = (edhrec as { builtAt?: string } | null)?.builtAt?.slice(0, 10);
  const md = renderReport({
    date,
    ...(dataBuilt ? { dataBuilt } : {}),
    scan,
    audit,
    seconds,
    ...(baseline ? { baseline } : {}),
  });
  writeFileSync(
    join(out, "coverage.json"),
    JSON.stringify({ date, scan, audit: { ...audit }, counts: now }, null, 1),
  );
  writeFileSync(
    join(out, "audit.json"),
    JSON.stringify({ date, findings: audits.filter((a) => a.findings.length > 0), statics }, null, 1),
  );
  writeFileSync(join(out, "coverage-report.md"), md);
  const report = arg("report");
  if (report && sample === 1 && !only) writeFileSync(report, `${md}\n`);

  if (decks.size > 0) {
    const byCard = new Map(audits.map((a) => [a.oid, a]));
    const lines: string[] = ["# Deck audit (local file, not for the repo)", ""];
    for (const [name, list] of decks) {
      lines.push(`## ${name}`, "");
      let clean = 0;
      for (const c of list) {
        const a = byCard.get(c.oid);
        const st = statics.filter((f) => f.oid === c.oid);
        if (!a && st.length === 0) continue;
        const rows = [
          ...(a?.findings ?? []).map(
            (f) =>
              "  - " +
              f.cls +
              " (" +
              f.count +
              " scenarios): " +
              f.ability.slice(0, 140) +
              " | e.g. " +
              f.example.event +
              ", card in seat " +
              f.example.source +
              ", active seat " +
              f.example.active +
              ": oracle " +
              f.example.oracle +
              ", engine " +
              f.example.engine +
              (f.played?.byHand.length ? ` | bot: ${f.played.byHand.join("; ")}` : ""),
          ),
          ...st.map((f) => `  - ${f.cls}: ${f.text.slice(0, 140)} | ${f.detail}`),
        ];
        if (a && a.read < a.abilities)
          rows.push(
            `  - (oracle could not read ${a.abilities - a.read} of ${a.abilities} trigger conditions)`,
          );
        if (rows.length === 0) clean++;
        else lines.push(`- ${c.name}`, ...rows);
      }
      lines.push("", `${clean} cards with triggers and no finding.`, "");
    }
    writeFileSync(join(out, "decks.md"), lines.join("\n"));
  }

  console.log(
    JSON.stringify({
      seconds: Math.round(seconds),
      audited: audit.audited,
      compared: audit.compared,
      counts: now,
    }),
  );
  if (flag("check") && baseline) {
    const { failures, lower } = checkBaseline(baseline, scan, audit);
    for (const l of lower) console.log(`baseline can be lowered: ${l}`);
    if (failures.length > 0) {
      for (const f of failures) console.error(`AUDIT FAILED: ${f}`);
      process.exit(1);
    }
    console.log("audit check passed");
  }
}

if (isMainThread) {
  main().catch((e) => {
    console.error(e);
    process.exit(2);
  });
} else parentPort?.postMessage(auditSlice(workerData as Job));
