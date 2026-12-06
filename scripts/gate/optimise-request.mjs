// Gate P5 helper: builds an optimiser request (purpose "optimise") for the forge-nightly workflow without the app.
// An archetype deck is weakened on purpose: its N highest-impact cards (ramp, removal, draw by role, most played
// on EDHREC first) are swapped for plain cheap vanilla creatures. That list is the baseline (decks[0]); the variants
// give the good cards back (all N, and optionally the best N/2), so a real Forge run should call them better.
// The request is made with the repo's own builders: deckKey/armKey for the keys, designExperiment for the games,
// parseRequest to check it, exactly as buildAiExperiment (forge-runner ai-experiment.ts) does.
//
// --prefilter (T-121a, default off): more candidate variants are made (all restored, the best half, the other
// half, and each card alone), scored in the goldfish against the baseline on identical seeds with core's
// prefilterVariants, and only the best go in the request (as many as without the filter). Each deck's goldfish
// delta is recorded under `meta.goldfish` (the runner ignores `meta`). Forge stays the judge.
//
// Usage: node --experimental-transform-types --no-warnings scripts/gate/optimise-request.mjs \
//   --archetypes <archetypes.json> [--deck <id or name>] [--swap 8] [--games N] [--no-half] --out <request.json>
//   [--cards <cards.json.gz>] [--roles <roles.json>]   (both default to origin/data via git show)
//   [--prefilter [--prefilter-games 1000] [--seed 121]]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { designExperiment, PREFILTER_GAMES, prefilterVariants } from "../../packages/core/src/index.ts";
import { armKey } from "../../packages/forge-runner/src/run/ai.ts";
import { MAX_AI_EXPERIMENT_GAMES, resolveDeck } from "../../packages/forge-runner/src/run/ai-experiment.ts";
import { DEFAULT_GAMES_PER_POD, parseRequest } from "../../packages/forge-runner/src/run/plan.ts";

export const DEFAULT_DECK = "Edgar Markov";
export const DEFAULT_SWAP = 8;
export const REQUEST_MAX_CHARS = 60_000;
/** Roles whose cards count as "good": the ones a deck feels missing. */
export const GOOD_ROLES = ["ramp", "mana-rock", "mana-dork", "removal", "draw", "card-advantage"];
const SEATS = 4;
const FILLER_MAX_MV = 3;
/** Most candidates the goldfish scores (the optimiser page asks for the same number). */
export const PREFILTER_CANDIDATES = 12;
export const PREFILTER_SEED = 121;

const isLand = (c) => /\bLand\b/.test(c.type);
const subset = (ci, of) => [...ci].every((x) => of.includes(x));
const sum = (cards) => cards.reduce((n, c) => n + c.qty, 0);

/** The swap list: [{ good, filler }] with the good cards by EDHREC rank (most played first), then name. */
export function pickSwaps({ deck, cardsByOid, roles, swap }) {
  const roleOf = new Set(GOOD_ROLES.flatMap((r) => roles[r] ?? []));
  const inDeck = new Set([...deck.cards.map((c) => c.oid), ...deck.commanders.map((c) => c.oid)]);
  const commander = deck.commanders.map((c) => cardsByOid.get(c.oid));
  if (commander.some((c) => !c)) throw new Error("a commander of the deck is not in the card data");
  const ci = [...new Set(commander.flatMap((c) => [...c.ci]))].join("");
  const good = deck.cards
    .filter((e) => e.qty === 1 && roleOf.has(e.oid))
    .map((e) => cardsByOid.get(e.oid))
    .filter((c) => c && !isLand(c))
    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.name.localeCompare(b.name))
    .slice(0, swap);
  if (good.length < swap)
    throw new Error(`the deck has only ${good.length} good non-land cards, ${swap} asked`);
  const fillers = [...cardsByOid.values()]
    .filter(
      (c) =>
        c.type.startsWith("Creature") &&
        !c.type.includes("Legendary") &&
        c.text === "" &&
        c.mv <= FILLER_MAX_MV &&
        c.leg?.commander === "legal" &&
        !c.gc &&
        !inDeck.has(c.oid) &&
        subset(c.ci, ci),
    )
    .sort((a, b) => a.mv - b.mv || (b.rank ?? 0) - (a.rank ?? 0) || a.name.localeCompare(b.name));
  if (fillers.length < swap) throw new Error(`only ${fillers.length} vanilla filler creatures fit the deck`);
  return good.map((g, i) => ({ good: g, filler: fillers[i] }));
}

const ref = (c) => ({ oid: c.oid, name: c.name });

/** A request deck's list as full cards for the goldfish (an unknown oid stays undefined: that variant is dropped). */
const goldfishList = (deck, cards, cardsByOid) => ({
  commanders: deck.commanders.map((c) => cardsByOid.get(c.oid)),
  cards: cards.map((c) => ({ card: cardsByOid.get(c.oid), qty: c.qty })),
});

const r4 = (x) => Math.round(x * 10_000) / 10_000;

/**
 * Scores `candidates` (lists with ids) against `baseline` in the goldfish and keeps the best `keep`, best first.
 * Returns the kept lists, each with its `meta.goldfish`, the baseline's meta and a summary.
 */
export function prefilterLists({ deck, baseline, candidates, keep, cardsByOid, roles, games, seed }) {
  const scored = prefilterVariants(
    goldfishList(deck, baseline.cards, cardsByOid),
    candidates.map((l) => ({ id: l.id, ...goldfishList(deck, l.cards, cardsByOid) })),
    { games, seed, data: { roles } },
  );
  const ranked = scored.filter((s) => s.rank !== null);
  if (ranked.length === 0) {
    throw new Error(`the goldfish could not score any variant: ${scored.map((s) => s.dropped).join("; ")}`);
  }
  const common = { note: "goldfish estimate, not a result", games, seed, candidates: candidates.length };
  const byId = new Map(candidates.map((l) => [l.id, l]));
  const kept = ranked.slice(0, keep).map((s) => ({
    ...byId.get(s.id),
    meta: {
      goldfish: {
        role: "variant",
        ...common,
        rank: s.rank,
        delta: r4(s.interval.mean),
        lo: r4(s.interval.lo),
        hi: r4(s.interval.hi),
        se: r4(s.interval.se),
      },
    },
  }));
  return {
    kept,
    baselineMeta: { goldfish: { role: "baseline", ...common } },
    summary: {
      candidates: candidates.length,
      games,
      seed,
      ranked: scored.map((s) => ({
        id: s.id,
        rank: s.rank,
        delta: s.delta === null ? null : r4(s.delta),
        dropped: s.dropped,
      })),
    },
  };
}

/**
 * The request: baseline = the deck with the swaps made, variants = the original (all swaps undone) and, unless
 * `half` is false, the baseline with only the best half undone. With `prefilter` more candidates are made
 * (also the other half, and each card alone; at most PREFILTER_CANDIDATES), scored in the goldfish, and the best
 * as many as without the filter are kept. Returns the parsed request and a summary.
 */
export function buildWeakenedRequest({
  deck,
  cardsByOid,
  roles,
  swap = DEFAULT_SWAP,
  games,
  half = true,
  prefilter = false,
  prefilterGames = PREFILTER_GAMES,
  seed = PREFILTER_SEED,
}) {
  const swaps = pickSwaps({ deck, cardsByOid, roles, swap });
  const goodOids = new Map(swaps.map((s, i) => [s.good.oid, i]));
  const original = deck.cards.map((c) => ({ ...c }));
  const weakened = (undo) =>
    original.map((c) => {
      const i = goodOids.get(c.oid);
      return i === undefined || undo.has(i) ? c : { ...ref(swaps[i].filler), qty: 1 };
    });
  const baseline = {
    id: "t118-baseline",
    name: `${deck.name} (weakened, -${swap})`,
    cards: weakened(new Set()),
  };
  const variants = [{ id: "t118-restore-all", name: `${deck.name} (original, +${swap})`, cards: original }];
  const k = Math.floor(swap / 2);
  if ((half || prefilter) && swap >= 2) {
    variants.push({
      id: "t118-restore-half",
      name: `${deck.name} (+${k} of ${swap})`,
      cards: weakened(new Set(swaps.slice(0, k).map((_, i) => i))),
    });
  }
  let goldfish = null;
  let lists = [baseline, ...variants];
  if (prefilter) {
    if (swap >= 2) {
      variants.push({
        id: "t118-restore-rest",
        name: `${deck.name} (+${swap - k} of ${swap}, the others)`,
        cards: weakened(new Set(swaps.slice(k).map((_, i) => k + i))),
      });
      for (let i = 0; i < swap && variants.length < PREFILTER_CANDIDATES; i++) {
        variants.push({
          id: `t118-restore-${i + 1}`,
          name: `${deck.name} (+${swaps[i].good.name})`,
          cards: weakened(new Set([i])),
        });
      }
    }
    const keep = half && swap >= 2 ? 2 : 1;
    const made = prefilterLists({
      deck,
      baseline,
      candidates: variants,
      keep,
      cardsByOid,
      roles,
      games: prefilterGames,
      seed,
    });
    lists = [{ ...baseline, meta: made.baselineMeta }, ...made.kept];
    goldfish = made.summary;
  }
  const decks = lists.map((l) => {
    const d = {
      id: l.id,
      name: l.name,
      legal: deck.legal,
      bracket: deck.bracket,
      power: deck.power,
      commanders: deck.commanders.map(ref),
      ...(deck.companion ? { companion: ref(deck.companion) } : {}),
      cards: l.cards.map((c) => ({ ...ref(c), qty: c.qty })),
      unmatched: [],
      ...(l.meta ? { meta: l.meta } : {}),
    };
    return { ...d, key: armKey(d) };
  });
  for (const d of decks) {
    const names = d.cards.map((c) => c.oid);
    if (sum(d.cards) !== sum(original)) throw new Error(`${d.id}: card count changed`);
    if (names.length !== new Set(names).size) throw new Error(`${d.id}: a card is listed twice`);
  }
  const gamesPerPod = DEFAULT_GAMES_PER_POD;
  const design = designExperiment({
    baseline: decks[0].key,
    variants: decks.slice(1).map((d) => d.key),
    gamesBudget: Math.min(games ?? MAX_AI_EXPERIMENT_GAMES, MAX_AI_EXPERIMENT_GAMES),
    seats: SEATS * gamesPerPod,
  });
  if (design.gamesPerArm === 0) throw new Error(design.warning ?? "the games budget is too small");
  const request = parseRequest(
    JSON.parse(
      JSON.stringify({
        schema: 1,
        games: design.totalGames,
        opponents: "archetypes",
        purpose: "optimise",
        gauntlet: {
          app: "edh-lab",
          kind: "gauntlet",
          schema: 1,
          exportedAt: new Date().toISOString(),
          decks,
        },
      }),
    ),
  );
  return { request, swaps, design, warning: design.warning ?? null, goldfish };
}

const gitShow = (file) => {
  const r = spawnSync("git", ["show", `origin/data:${file}`], { maxBuffer: 1024 * 1024 * 1024 });
  if (r.status !== 0)
    throw new Error(`cannot read origin/data:${file}; run: git fetch origin data --depth 1`);
  return r.stdout;
};
const readData = (path, file) => {
  const buf = path ? readFileSync(path) : gitShow(file);
  return JSON.parse((file.endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8"));
};

export function main(argv) {
  const { values: v } = parseArgs({
    args: argv,
    options: {
      archetypes: { type: "string" },
      deck: { type: "string", default: DEFAULT_DECK },
      swap: { type: "string", default: String(DEFAULT_SWAP) },
      games: { type: "string" },
      "no-half": { type: "boolean", default: false },
      out: { type: "string" },
      cards: { type: "string" },
      roles: { type: "string" },
      prefilter: { type: "boolean", default: false },
      "prefilter-games": { type: "string", default: String(PREFILTER_GAMES) },
      seed: { type: "string", default: String(PREFILTER_SEED) },
    },
  });
  if (!v.archetypes || !v.out)
    throw new Error("usage: --archetypes <file> --out <file> [--deck x] [--swap 8] [--games N]");
  const swap = Number(v.swap);
  if (!Number.isInteger(swap) || swap < 1) throw new Error("--swap must be a whole number >= 1");
  const prefilterGames = Number(v["prefilter-games"]);
  if (!Number.isInteger(prefilterGames) || prefilterGames < 2)
    throw new Error("--prefilter-games must be a whole number >= 2");
  const seed = Number(v.seed);
  if (!Number.isInteger(seed)) throw new Error("--seed must be a whole number");
  const archetypes = JSON.parse(readFileSync(v.archetypes, "utf8"));
  const deck = resolveDeck(archetypes, v.deck);
  const cardsByOid = new Map(readData(v.cards, "cards.json.gz").map((c) => [c.oid, c]));
  const roles = readData(v.roles, "roles.json");
  const made = buildWeakenedRequest({
    deck,
    cardsByOid,
    roles,
    swap,
    ...(v.games ? { games: Number(v.games) } : {}),
    half: !v["no-half"],
    prefilter: v.prefilter,
    prefilterGames,
    seed,
  });
  const json = JSON.stringify(made.request);
  if (json.length > REQUEST_MAX_CHARS)
    throw new Error(`the request is ${json.length} characters, over ${REQUEST_MAX_CHARS}`);
  writeFileSync(v.out, json);
  return {
    deck: deck.name,
    chars: json.length,
    games: made.request.games,
    gamesPerArm: made.design.gamesPerArm,
    minDetectableEffect: Math.round(made.design.minDetectableEffect * 1000) / 1000,
    arms: made.request.gauntlet.decks.map((d) => d.name),
    swaps: made.swaps.map((s) => `${s.good.name} -> ${s.filler.name}`),
    warning: made.warning,
    ...(made.goldfish ? { goldfish: made.goldfish } : {}),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 1));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
}
