/**
 * pnpm --filter @edh-lab/core audit:decks -- --decks <dir|file|list> [options]   (T-196b)
 *
 * Bot-vs-bot games of real decks through the engine with the effects runtime; writes ledger.json (every manual
 * window, reminder and refusal grouped by card and reason, ranked) and ledger.md (a short summary) to --out, and
 * exits 1 when an invariant broke (each listed with the smallest seed that shows it; replay it with --seed <s>
 * --games 1).
 *
 * Decks: --decks takes a folder of .txt exports, .txt files, or the engine fixture (packages/core/test/engine/
 * fixtures/decks.json), comma-separated; default D:/Claude/edh-lab-private/decks (the owner's decks: local only,
 * never committed; --out then defaults to D:/Claude/edh-lab-private/ledger). --edhrec <edhrec.json.gz> --top <n>: decks of the n most
 * popular commanders from the data branch's EDHREC cache instead. Text decks and EDHREC decks need --cards
 * <cards.v2.json.gz> (or EDH_DATA_DIR).
 *
 * Options: --games <n> (20), --seed <first seed> (1), --turns <turn cap> (40), --level <random|basic|threat-aware>
 * (basic), --jobs <n> worker threads (1), --out <dir> (audit-out/decks, gitignored; the owner's decks: D:/Claude/edh-lab-private/ledger), --no-fail (exit 0 on violations).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { gunzipSync } from "node:zlib";
import type { CompactCard } from "../card.ts";
import { decodeCards } from "../card-wire.ts";
import type { engine } from "../index.ts";
import type { DeckFixture, EdhrecCache } from "./decks.ts";
import {
  deckFromText,
  decksFromEdhrec,
  decksFromFixture,
  defaultOut,
  nameIndex,
  OWNER_DECKS,
  tableForSeed,
} from "./decks.ts";
import { buildLedger, renderLedger } from "./ledger.ts";
import type { SweepDeck, SweepGame } from "./sweep.ts";
import { playSweepGame } from "./sweep.ts";

interface Job {
  readonly decks: readonly SweepDeck[];
  readonly seeds: readonly number[];
  readonly level: engine.bots.BotLevel;
  readonly turns: number;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

function readJson(path: string): unknown {
  const raw = readFileSync(path);
  return JSON.parse((path.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"));
}

function loadCards(path: string): CompactCard[] {
  const raw = readJson(path) as unknown[];
  const first = raw[0] as { leg?: unknown } | undefined;
  return typeof first?.leg === "string" ? decodeCards(raw as never) : (raw as CompactCard[]);
}

/** Each game's table comes from its seed alone (the same for every --jobs and for --games 1). */
function playJob(job: Job): SweepGame[] {
  return job.seeds.map((seed) =>
    playSweepGame(tableForSeed(job.decks, seed), seed, { level: job.level, turnCap: job.turns }),
  );
}

function deckFiles(spec: string): string[] {
  return spec
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .flatMap((p) =>
      existsSync(p) && statSync(p).isDirectory()
        ? readdirSync(p)
            .filter((f) => f.endsWith(".txt") || f.endsWith(".json"))
            .sort()
            .map((f) => join(p, f))
        : [p],
    );
}

async function main(): Promise<void> {
  const t0 = Date.now();
  const games = Math.max(1, Number(arg("games") ?? 20));
  const first = Number(arg("seed") ?? 1);
  const turns = Math.max(1, Number(arg("turns") ?? 40));
  const level = (arg("level") ?? "basic") as engine.bots.BotLevel;
  const jobs = Math.max(1, Math.min(16, Number(arg("jobs") ?? 1)));
  const out = arg("out") ?? defaultOut({ edhrec: arg("edhrec"), decks: arg("decks") });
  const dataDir = process.env.EDH_DATA_DIR;
  const cardsPath = arg("cards") ?? (dataDir ? join(dataDir, "cards.v2.json.gz") : undefined);
  let cards: CompactCard[] | null = null;
  const needCards = (): CompactCard[] => {
    if (cards) return cards;
    if (!cardsPath || !existsSync(cardsPath)) {
      console.error("audit:decks needs --cards <cards.v2.json.gz> for text and EDHREC decks");
      process.exit(2);
    }
    cards = loadCards(cardsPath);
    return cards;
  };

  const decks: SweepDeck[] = [];
  const edhrec = arg("edhrec");
  if (edhrec) {
    const top = Math.max(1, Number(arg("top") ?? 100));
    decks.push(...decksFromEdhrec(readJson(edhrec) as EdhrecCache, needCards(), top));
  } else {
    const spec = arg("decks") ?? OWNER_DECKS;
    const files = deckFiles(spec);
    if (files.length === 0) {
      console.error(`audit:decks: no decks in ${spec}`);
      process.exit(2);
    }
    for (const file of files) {
      if (file.endsWith(".json")) {
        decks.push(...decksFromFixture(readJson(file) as DeckFixture));
        continue;
      }
      const byName = nameIndex(needCards());
      const { deck, unknown } = deckFromText(
        basename(file).replace(/\.txt$/, ""),
        readFileSync(file, "utf8"),
        byName,
      );
      if (unknown.length > 0)
        console.log(`${deck.name}: ${unknown.length} names not found: ${unknown.join("; ")}`);
      decks.push(deck);
    }
  }
  for (const d of decks)
    if (d.commanders.length === 0) {
      console.error(`audit:decks: no commander found for ${d.name}`);
      process.exit(2);
    }
  console.log(
    `${decks.length} decks (${decks.map((d) => `${d.name}: ${d.commanders.length + d.cards.length} cards`).join(", ")}); ${games} games, seeds ${first}..${first + games - 1}, ${jobs} thread(s)`,
  );

  const seeds = Array.from({ length: games }, (_, i) => first + i);
  const slices = await Promise.all(
    Array.from({ length: jobs }, (_, index) => {
      const job: Job = { decks, seeds: seeds.filter((_, i) => i % jobs === index), level, turns };
      if (jobs === 1) return Promise.resolve(playJob(job));
      return new Promise<SweepGame[]>((done, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: job });
        w.once("message", (m: SweepGame[]) => done(m));
        w.once("error", fail);
        w.once("exit", (code) =>
          code === 0 ? undefined : fail(new Error(`sweep worker exited with ${code}`)),
        );
      });
    }),
  );
  const played = slices.flat().sort((a, b) => a.seed - b.seed);
  for (const g of played)
    console.log(
      `seed ${g.seed}: ${g.end} after ${g.turns} turns, ${g.moves} moves, ${g.sightings.length} sightings, ${g.violations.length} violations`,
    );
  const ledger = buildLedger(played);
  const seconds = (Date.now() - t0) / 1000;
  const source = edhrec
    ? `--edhrec ${edhrec} --top ${arg("top") ?? 100} --cards ${cardsPath ?? "<cards.v2.json.gz>"}`
    : `--decks ${arg("decks") ?? OWNER_DECKS}`;
  const md = renderLedger(ledger, {
    title: "# Deck sweep ledger",
    date: new Date().toISOString().slice(0, 10),
    decks: decks.map((d) => d.name),
    seeds: `${first}..${first + games - 1}`,
    level,
    turnCap: turns,
    seconds,
    replay: `pnpm --filter @edh-lab/core audit:decks -- ${source} --seed <seed> --games 1`,
  });
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, "ledger.json"),
    JSON.stringify({ date: new Date().toISOString(), seconds, ledger }, null, 1),
  );
  writeFileSync(join(out, "ledger.md"), md);
  console.log(
    JSON.stringify({
      seconds: Math.round(seconds),
      games: ledger.games,
      totals: ledger.totals,
      byBot: ledger.byBot,
      undone: ledger.undone,
      triggers: ledger.triggers,
      violations: ledger.violations.length,
    }),
  );
  if (ledger.violations.length > 0) {
    for (const v of ledger.violations)
      console.error(
        `INVARIANT BROKEN: ${v.kind} ${v.card} (${v.count}x): seed ${v.seed}, move ${v.move}, turn ${v.turn} ${v.step}: ${v.detail}`,
      );
    if (!flag("no-fail")) process.exit(1);
  }
}

if (isMainThread) {
  main().catch((e) => {
    console.error(e);
    process.exit(2);
  });
} else parentPort?.postMessage(playJob(workerData as Job));
