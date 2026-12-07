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
// --groups (T-121c): no weakening. The baseline is the archetype deck exactly as listed; the variants are core's
// proposeGroupVariants: the budget upgrader's swaps for that list, grouped by the incoming card's role (ramp,
// removal, draw, other; at most 8 swaps each, owned cards first), plus one variant with every group's swaps. The
// goldfish (as --prefilter, always on here) orders them; --keep N sends only the best N (default: all). Each
// variant's `meta` names its group, a label and its swaps with the upgrader's reasons. --collection (a JSON list
// of { oid, qty }) marks owned cards; without it every card is a buy under --budget EUR (default 25).
//
// --structural (T-121d): no weakening either. The variants are core's proposeStructuralVariants for the list: the
// land count -2/+2 (basics by the spells' coloured mana symbols) and the ramp, removal and draw counts +3/-3 (the
// weakest spells with no role swapped for the best cards of the role, or the reverse). Ordered by the goldfish as
// --groups; --keep N sends only the best N, and without it the goldfish's last are left out until the request fits
// (`notSent`). --only takes a comma list of groups. Each variant's `meta` names its group, a label and its swaps
// with reasons. --collection marks owned cards (they come in first); --budget caps the buys of each variant.
//
// Usage: node --experimental-transform-types --no-warnings scripts/gate/optimise-request.mjs \
//   --archetypes <archetypes.json> [--deck <id or name>] [--swap 8] [--games N] [--no-half] --out <request.json>
//   [--cards <cards.json.gz>] [--roles <roles.json>]   (both default to origin/data via git show)
//   [--prefilter [--prefilter-games 1000] [--seed 121]]
//   [--groups [--edhrec <edhrec.json.gz>] [--collection <owned.json>] [--budget 25] [--min-gain 0.1] [--keep N]]   (--swap, --no-half unused)
//   [--structural [--edhrec <edhrec.json.gz>] [--collection <owned.json>] [--budget 25] [--only lands-2,lands+2]
//     [--keep N]]   (--swap, --no-half unused)
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import {
  addCard,
  buildDeck,
  deckKey,
  designExperiment,
  isBasicLand,
  PREFILTER_CANDIDATES,
  PREFILTER_GAMES,
  PREFILTER_SEED,
  prefilterVariants,
  proposeGroupVariants,
  proposeStructuralVariants,
  removeCard,
  STRUCTURAL_GROUPS,
} from "../../packages/core/src/index.ts";
import { armKey } from "../../packages/forge-runner/src/run/ai.ts";
import { MAX_AI_EXPERIMENT_GAMES, resolveDeck } from "../../packages/forge-runner/src/run/ai-experiment.ts";
import { DEFAULT_GAMES_PER_POD, parseRequest } from "../../packages/forge-runner/src/run/plan.ts";

export const DEFAULT_DECK = "Edgar Markov";
export const DEFAULT_SWAP = 8;
export const REQUEST_MAX_CHARS = 60_000;
/** Fewest swaps in a role group worth a night of Forge games (docs/optimiser-notes.md, role groups). */
export const MIN_USEFUL_GROUP = 6;
/** Upgrade budget (EUR) for --groups, as the optimiser page's default. */
export const DEFAULT_GROUP_BUDGET = 25;
/** Roles whose cards count as "good": the ones a deck feels missing. */
export const GOOD_ROLES = ["ramp", "mana-rock", "mana-dork", "removal", "draw", "card-advantage"];
const SEATS = 4;
const FILLER_MAX_MV = 3;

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
      ...byId.get(s.id).meta,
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
  const { request, design } = finishRequest({ deck, lists, original, games });
  return { request, swaps, design, warning: design.warning ?? null, goldfish };
}

/**
 * The request for `lists` (baseline first) of `deck`: keys, card-count and singleton checks, the experiment
 * design for the games budget, and the runner's parseRequest.
 */
function finishRequest({ deck, lists, original, games }) {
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
  return { request, design };
}

/**
 * The archetype list as a core BuiltDeck (what the upgrader reads), made the way the app restores a saved deck:
 * an empty-collection build for the commanders, edited to the list with core's addCard and removeCard so
 * validation, stats and role counts come from the same code. Cards in `owned` count as owned, others as buys.
 */
export function builtDeckFromList({ deck, cardsByOid, edhrec, roles, owned }) {
  const commanders = deck.commanders.map((c) => cardsByOid.get(c.oid));
  if (commanders.some((c) => !c)) throw new Error("a commander of the deck is not in the card data");
  const missing = deck.cards.filter((c) => !cardsByOid.has(c.oid)).map((c) => c.name);
  if (missing.length > 0 || (deck.unmatched ?? []).length > 0) {
    const names = [...missing, ...(deck.unmatched ?? []).map((u) => u.name)];
    throw new Error(
      `${names.length} cards of the deck are not in the card data: ${names.slice(0, 5).join(", ")}`,
    );
  }
  let built = buildDeck(commanders, [], cardsByOid, edhrec, roles, {}, { seed: 1, budgetEur: 0 });
  for (const p of [...built.picks]) for (let n = 0; n < p.qty; n++) built = removeCard(built, p.card.oid);
  for (const e of deck.cards) {
    const card = cardsByOid.get(e.oid);
    const source = isBasicLand(card) ? "basic" : owned.has(e.oid) ? "owned" : "buy";
    for (let n = 0; n < e.qty; n++) built = addCard(built, card, roles, { source });
  }
  const rebuilt = {
    commanders: built.commanders,
    cards: built.picks.map((p) => ({ card: p.card, qty: p.qty })),
  };
  if (deckKey(rebuilt) !== deckKey({ commanders: deck.commanders, cards: deck.cards })) {
    throw new Error("the deck list could not be rebuilt exactly");
  }
  return built;
}

/**
 * A swap in a variant's `meta`: card names (the oids are in the card list) and the upgrader's reasons (the
 * price is among them). The "all" variant leaves the reasons out, as its group variants carry them, so a request
 * with four full groups stays under REQUEST_MAX_CHARS.
 */
const swapMeta = (s, withReasons) => ({
  in: s.in.name,
  out: s.out.name,
  owned: s.owned,
  ...(withReasons ? { reasons: s.reasons } : {}),
});

/**
 * --groups: baseline = the deck as listed, variants = core's role-group variants for it (proposeGroupVariants),
 * ordered by the goldfish against the baseline on identical seeds; the best `keep` (default all) are sent.
 * Returns the parsed request, the design, the groups made and the goldfish summary.
 */
export function buildGroupRequest({
  deck,
  cardsByOid,
  roles,
  edhrec,
  collection = [],
  budget = DEFAULT_GROUP_BUDGET,
  minGain,
  keep,
  games,
  prefilterGames = PREFILTER_GAMES,
  seed = PREFILTER_SEED,
}) {
  const owned = new Set(collection.filter((c) => c.qty > 0).map((c) => c.oid));
  const built = builtDeckFromList({ deck, cardsByOid, edhrec, roles, owned });
  const proposal = proposeGroupVariants(built, {
    collection,
    cards: cardsByOid,
    edhrec,
    roles,
    upgrade: { budgetEur: budget, ...(minGain !== undefined ? { minGain } : {}) },
  });
  if (proposal.variants.length === 0) {
    throw new Error(`the upgrader found no swaps for ${deck.name} (EUR ${budget} budget)`);
  }
  const original = deck.cards.map((c) => ({ ...c }));
  const baseline = { id: "t121c-baseline", name: deck.name, cards: original };
  const candidates = proposal.variants.map((v) => {
    const swapIn = new Map(v.swaps.map((s) => [s.out.oid, s.in]));
    return {
      id: `t121c-${v.group}`,
      name: `${deck.name} (${v.label.toLowerCase()})`,
      cards: original.map((c) => (swapIn.has(c.oid) ? { ...ref(swapIn.get(c.oid)), qty: 1 } : c)),
      meta: { group: v.group, label: v.label, swaps: v.swaps.map((s) => swapMeta(s, v.group !== "all")) },
    };
  });
  const made = prefilterLists({
    deck,
    baseline,
    candidates,
    keep: Math.max(1, Math.min(keep ?? candidates.length, candidates.length)),
    cardsByOid,
    roles,
    games: prefilterGames,
    seed,
  });
  const lists = [{ ...baseline, meta: made.baselineMeta }, ...made.kept];
  const { request, design } = finishRequest({ deck, lists, original, games });
  const groups = proposal.variants.map((v) => ({
    group: v.group,
    label: v.label,
    costEur: v.costEur,
    swaps: v.swaps.map((s) => `${s.out.name} -> ${s.in.name}${s.owned ? " (owned)" : ` (EUR ${s.eur})`}`),
  }));
  const small = proposal.variants.filter((v) => v.group !== "all" && v.swaps.length < MIN_USEFUL_GROUP);
  const groupWarning =
    small.length === 0
      ? null
      : `${small.map((v) => `${v.group} has ${v.swaps.length}`).join(", ")} ${small.length === 1 && small[0].swaps.length === 1 ? "swap" : "swaps"}: groups under ${MIN_USEFUL_GROUP} swaps are unlikely to show an effect in Forge (docs/optimiser-notes.md)`;
  return { request, design, warning: design.warning ?? null, groupWarning, groups, goldfish: made.summary };
}

/**
 * --structural: baseline = the deck as listed, variants = core's structural variants for it
 * (proposeStructuralVariants: lands -2/+2, ramp/removal/draw +3/-3), ordered by the goldfish against the baseline
 * on identical seeds; the best `keep` (default all) are sent. Returns the parsed request, the design, the variants
 * made and the goldfish summary.
 */
export function buildStructuralRequest({
  deck,
  cardsByOid,
  roles,
  edhrec,
  collection = [],
  budget = DEFAULT_GROUP_BUDGET,
  only,
  keep,
  games,
  prefilterGames = PREFILTER_GAMES,
  seed = PREFILTER_SEED,
}) {
  const owned = new Set(collection.filter((c) => c.qty > 0).map((c) => c.oid));
  const built = builtDeckFromList({ deck, cardsByOid, edhrec, roles, owned });
  const proposal = proposeStructuralVariants(built, {
    cards: cardsByOid,
    edhrec,
    roles,
    collection,
    budgetEur: budget,
  });
  const variants = proposal.variants.filter((v) => !only || only.includes(v.group));
  if (variants.length === 0) {
    throw new Error(
      `no structural variant can be made for ${deck.name} (EUR ${budget} budget${only ? `, groups ${only.join(", ")}` : ""})`,
    );
  }
  const original = deck.cards.map((c) => ({ ...c }));
  const baseline = { id: "t121d-baseline", name: deck.name, cards: original };
  const candidates = variants.map((v) => ({
    id: `t121d-${v.group}`,
    name: `${deck.name}: ${v.label.toLowerCase()}`,
    cards: v.cards.map((e) => ({ ...ref(e.card), qty: e.qty })),
    meta: { group: v.group, label: v.label, swaps: v.swaps.map((s) => swapMeta(s, true)) },
  }));
  const made = prefilterLists({
    deck,
    baseline,
    candidates,
    keep: Math.max(1, Math.min(keep ?? candidates.length, candidates.length)),
    cardsByOid,
    roles,
    games: prefilterGames,
    seed,
  });
  // Without --keep: every variant, the goldfish's last left out until the request fits.
  const build = (lists) => finishRequest({ deck, lists, original, games });
  const base = { ...baseline, meta: made.baselineMeta };
  const { request, design, notSent } =
    keep === undefined
      ? fitRequest({ baseline: base, kept: made.kept, build })
      : { ...build([base, ...made.kept]), notSent: [] };
  const structural = variants.map((v) => ({
    group: v.group,
    label: v.label,
    costEur: v.costEur,
    swaps: v.swaps.map((s) => `${s.out.name} -> ${s.in.name}${s.owned ? "" : ` (EUR ${s.eur})`}`),
  }));
  return {
    request,
    design,
    warning: design.warning ?? null,
    structural,
    notSent: notSent.map((l) => l.id),
    goldfish: made.summary,
  };
}

/**
 * The request for `baseline` and as many of `kept` (best first) as fit in `maxChars`: `build(lists)` is tried with
 * all of them, then without the last, and so on. Returns build's result and the lists left out (`notSent`).
 * Throws when even one variant does not fit.
 */
export function fitRequest({ baseline, kept, build, maxChars = REQUEST_MAX_CHARS }) {
  let chars = 0;
  for (let n = kept.length; n >= 1; n--) {
    const made = build([baseline, ...kept.slice(0, n)]);
    chars = JSON.stringify(made.request).length;
    if (chars <= maxChars) return { ...made, notSent: kept.slice(n) };
  }
  throw new Error(`the request is ${chars} characters with one variant, over ${maxChars}`);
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
      groups: { type: "boolean", default: false },
      structural: { type: "boolean", default: false },
      only: { type: "string" },
      edhrec: { type: "string" },
      collection: { type: "string" },
      budget: { type: "string", default: String(DEFAULT_GROUP_BUDGET) },
      keep: { type: "string" },
      "min-gain": { type: "string" },
    },
  });
  if (v.groups && v.structural) throw new Error("use --structural or --groups, not both");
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
  if (v.groups) return mainGroups(v, { deck, cardsByOid, roles, prefilterGames, seed });
  if (v.structural) return mainStructural(v, { deck, cardsByOid, roles, prefilterGames, seed });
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
  const chars = writeRequest(made.request, v.out);
  return {
    deck: deck.name,
    chars,
    games: made.request.games,
    gamesPerArm: made.design.gamesPerArm,
    minDetectableEffect: Math.round(made.design.minDetectableEffect * 1000) / 1000,
    arms: made.request.gauntlet.decks.map((d) => d.name),
    swaps: made.swaps.map((s) => `${s.good.name} -> ${s.filler.name}`),
    warning: made.warning,
    ...(made.goldfish ? { goldfish: made.goldfish } : {}),
  };
}

function writeRequest(request, out, hint = "") {
  const json = JSON.stringify(request);
  if (json.length > REQUEST_MAX_CHARS)
    throw new Error(`the request is ${json.length} characters, over ${REQUEST_MAX_CHARS}${hint}`);
  writeFileSync(out, json);
  return json.length;
}

/** --budget, --keep and --collection, shared by --groups and --structural. */
function variantOptions(v) {
  const budget = Number(v.budget);
  if (!Number.isFinite(budget) || budget < 0) throw new Error("--budget must be a number of EUR >= 0");
  const keep = v.keep === undefined ? undefined : Number(v.keep);
  if (keep !== undefined && (!Number.isInteger(keep) || keep < 1))
    throw new Error("--keep must be a whole number >= 1");
  const collection = v.collection ? JSON.parse(readFileSync(v.collection, "utf8")) : [];
  if (!Array.isArray(collection)) throw new Error("--collection must be a JSON list of { oid, qty }");
  return { budget, keep, collection };
}

function mainStructural(v, { deck, cardsByOid, roles, prefilterGames, seed }) {
  const { budget, keep, collection } = variantOptions(v);
  const only = v.only === undefined ? undefined : v.only.split(",").map((g) => g.trim());
  for (const g of only ?? []) {
    if (!STRUCTURAL_GROUPS.includes(g))
      throw new Error(`--only: unknown group ${g} (one of ${STRUCTURAL_GROUPS.join(", ")})`);
  }
  const made = buildStructuralRequest({
    deck,
    cardsByOid,
    roles,
    edhrec: readData(v.edhrec, "edhrec.json.gz"),
    collection,
    budget,
    only,
    keep,
    ...(v.games ? { games: Number(v.games) } : {}),
    prefilterGames,
    seed,
  });
  const chars = writeRequest(made.request, v.out, ": send fewer variants with --keep");
  return {
    deck: deck.name,
    chars,
    games: made.request.games,
    gamesPerArm: made.design.gamesPerArm,
    minDetectableEffect: Math.round(made.design.minDetectableEffect * 1000) / 1000,
    arms: made.request.gauntlet.decks.map((d) => d.name),
    structural: made.structural,
    notSent: made.notSent,
    warning: made.warning,
    goldfish: made.goldfish,
  };
}

function mainGroups(v, { deck, cardsByOid, roles, prefilterGames, seed }) {
  const { budget, keep, collection } = variantOptions(v);
  const minGain = v["min-gain"] === undefined ? undefined : Number(v["min-gain"]);
  if (minGain !== undefined && !Number.isFinite(minGain)) throw new Error("--min-gain must be a number");
  const made = buildGroupRequest({
    deck,
    cardsByOid,
    roles,
    edhrec: readData(v.edhrec, "edhrec.json.gz"),
    collection,
    budget,
    minGain,
    keep,
    ...(v.games ? { games: Number(v.games) } : {}),
    prefilterGames,
    seed,
  });
  const chars = writeRequest(made.request, v.out, ": send fewer variants with --keep");
  return {
    deck: deck.name,
    chars,
    games: made.request.games,
    gamesPerArm: made.design.gamesPerArm,
    minDetectableEffect: Math.round(made.design.minDetectableEffect * 1000) / 1000,
    arms: made.request.gauntlet.decks.map((d) => d.name),
    groups: made.groups,
    warning: made.warning,
    groupWarning: made.groupWarning,
    goldfish: made.goldfish,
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
