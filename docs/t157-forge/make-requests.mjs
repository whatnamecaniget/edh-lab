// T-157 Forge A/B requests (optimiser runs, as T-154's): for Edgar Markov, Atraxa and Krenko, four decks each,
// built from T-154's stand-in collections (a seeded random half of the cards under 3 EUR on the commander's
// EDHREC page, seed 1540 + the commander's place in T-154's list; never the owner's collection):
//   <c>-500        the 500 EUR deck (baseline; the T-157 cap changes nothing up to 500 EUR)
//   <c>-500fm      the same deck plus every Commander-legal fast mana card of FAST_MANA it lacks, each replacing
//                  its weakest ramp card (only role ramp, lowest page inclusion + 0.3 x synergy), then its weakest
//                  card with no role. Ancient Tomb counts as ramp here, so that deck has one land more.
//   <c>-2000nocap  the 2000 EUR deck as T-154 built it (expensive weight rising to 1 at 2000 EUR)
//   <c>-2000cap    the 2000 EUR deck with the T-157 cap (weight held at its 500 EUR value)
// One request per commander (4 decks x 360 games = 1440), so each commander's decks meet the same opponents in
// the same seats with the same seeds.
//
// Data: the committed inputs files were built from the data branch commit f05351601ac4130cf5e613e62e3e129fb1c2dcfc
// (weekly build 2026-12-08 22:29 UTC, the snapshot T-154 used; blobs: cards.json.gz 016d2d0f, edhrec.json.gz
// 719304b6, edhrec-expensive.json.gz 9b6242d5, combos.json.gz e2eaf1e9, roles.json 175a0455). The data branch is
// replaced on every publish, so that commit is no longer on it; today's data (nightly 2026-12-09 03:30 UTC on, new
// cards.json.gz) builds different decks, with other deck keys. Rebuild only from those files to get the same decks.
//
// Usage (from the repo root; the uncapped builder is main before T-157, e.g. 50a0676):
//   git archive 50a0676 packages/core | tar -x -C <nocapDir>
//   node --experimental-transform-types --no-warnings docs/t157-forge/make-requests.mjs \
//     --data <dir with cards.json.gz, edhrec.json.gz, edhrec-expensive.json.gz, combos.json.gz, roles.json> \
//     --nocap <nocapDir> --out docs/t157-forge
// Writes <c>.inputs.json (the workflow inputs: games and the request as a string, for gh workflow run --json)
// and prints each deck's id, key, bracket, card count and the fast mana swaps.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
  return process.argv[i + 1];
};
const DATA = arg("data");
const NOCAP = arg("nocap");
const OUT = arg("out");
const ROOT = process.cwd();
const load = (p) => import(pathToFileURL(resolve(p)).href);
const core = await load(`${ROOT}/packages/core/src/index.ts`);
const oldCore = await load(`${NOCAP}/packages/core/src/index.ts`);
const { armKey } = await load(`${ROOT}/packages/forge-runner/src/run/ai.ts`);
const { parseRequest } = await load(`${ROOT}/packages/forge-runner/src/run/plan.ts`);
if (typeof core.expensiveWeightFor !== "function") throw new Error("this checkout has no T-157 cap");
if (typeof oldCore.expensiveWeightFor === "function")
  throw new Error("--nocap must be the builder before T-157");

const gz = (f) => JSON.parse(gunzipSync(readFileSync(`${DATA}/${f}`)).toString("utf8"));
const cards = gz("cards.json.gz");
const edhrec = gz("edhrec.json.gz");
const combos = gz("combos.json.gz");
const expensiveRaw = gz("edhrec-expensive.json.gz");
const roles = JSON.parse(readFileSync(`${DATA}/roles.json`, "utf8"));
const byName = new Map(cards.map((c) => [c.name, c]));
const byOid = new Map(cards.map((c) => [c.oid, c]));

/** T-154's commander order: the place sets the stand-in collection's seed. */
const T154 = [
  "Edgar Markov",
  "Atraxa, Praetors' Voice",
  "Zethi, Arcane Blademaster",
  "The Ur-Dragon",
  "Krenko, Mob Boss",
];
const COMMANDERS = ["Edgar Markov", "Atraxa, Praetors' Voice", "Krenko, Mob Boss"];
/** Mana Crypt, Jeweled Lotus and Dockside Extortionist are banned in Commander; the legality check drops any other. */
const FAST_MANA = [
  "Mox Diamond",
  "Chrome Mox",
  "Mox Opal",
  "Mox Amber",
  "Mana Vault",
  "Lotus Petal",
  "Ancient Tomb",
  "Grim Monolith",
];
const GAMES_PER_DECK = 360;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function standIn(name) {
  const cmd = byName.get(name);
  const page = edhrec.commanders[cmd.oid];
  const rand = rng(1540 + T154.indexOf(name));
  const cheap = page.cards.filter(([oid]) => {
    const c = byOid.get(oid);
    return c && c.eur !== null && c.eur !== undefined && c.eur < 3;
  });
  return { cmd, collection: cheap.filter(() => rand() < 0.5).map(([oid]) => ({ oid, qty: 1 })) };
}

const build = (lib, cmd, collection, budgetEur) =>
  lib.buildDeck(
    cmd,
    collection,
    cards,
    edhrec,
    roles,
    {},
    {
      seed: 1,
      budgetEur,
      combos,
      expensive: lib.parseEdhrecExpensive(expensiveRaw),
    },
  );

const quality = (p) => (p.inclusion ?? 0) / 100 + 0.3 * (p.synergy ?? 0);
const weakestFirst = (a, b) => quality(a) - quality(b) || (a.card.name < b.card.name ? -1 : 1);

/** The deck plus every legal fast mana card it lacks, each replacing its weakest ramp card, then filler. */
function withFastMana(deck) {
  const inDeck = new Set(deck.picks.map((p) => p.card.name));
  const add = FAST_MANA.map((n) => byName.get(n)).filter(
    (c) => c && core.isDeckLegal(c) && !inDeck.has(c.name),
  );
  const keep = new Set([...FAST_MANA, "Sol Ring"]);
  const spells = deck.picks.filter((p) => !p.land && p.why !== "combo" && !keep.has(p.card.name));
  const ramp = spells
    .filter((p) => p.roles.length > 0 && p.roles.every((r) => r === "ramp"))
    .sort(weakestFirst);
  const filler = spells.filter((p) => p.roles.length === 0).sort(weakestFirst);
  const out = [...ramp, ...filler].slice(0, add.length);
  if (out.length < add.length) throw new Error("not enough ramp or filler to replace");
  const swaps = add.map((card, i) => ({ outOid: out[i].card.oid, card, opts: { source: "buy" } }));
  return {
    deck: core.swapMany(deck, swaps, roles),
    swaps: add.map((c, i) => ({ in: c.name, out: out[i].card.name, eur: c.eur })),
  };
}

function requestDeck(id, name, deck, meta) {
  const br = core.deckBracket(deck, combos);
  const d = {
    id,
    name,
    legal: deck.validation.errors.length === 0,
    bracket: br.bracket,
    power: br.power ?? 0,
    commanders: deck.commanders.map((c) => ({ oid: c.oid, name: c.name })),
    cards: deck.picks.map((p) => ({ oid: p.card.oid, name: p.card.name, qty: p.qty })),
    unmatched: [],
    ...(meta ? { meta } : {}),
  };
  return { ...d, key: armKey(d) };
}

const printed = [];
for (const name of COMMANDERS) {
  const { cmd, collection } = standIn(name);
  const short = name.split(/[ ,]/)[0].toLowerCase();
  const d500 = build(core, cmd, collection, 500);
  const old500 = build(oldCore, cmd, collection, 500);
  const same = (a, b) =>
    JSON.stringify(a.picks.map((p) => [p.card.oid, p.qty])) ===
    JSON.stringify(b.picks.map((p) => [p.card.oid, p.qty]));
  if (!same(d500, old500)) throw new Error(`${name}: the 500 EUR deck differs with the cap`);
  const fm = withFastMana(d500);
  const decks = [
    requestDeck(`t157-${short}-500`, `${name} (500 EUR)`, d500),
    requestDeck(`t157-${short}-500fm`, `${name} (500 EUR + fast mana)`, fm.deck, { swaps: fm.swaps }),
    requestDeck(
      `t157-${short}-2000nocap`,
      `${name} (2000 EUR, no cap)`,
      build(oldCore, cmd, collection, 2000),
    ),
    requestDeck(`t157-${short}-2000cap`, `${name} (2000 EUR, cap)`, build(core, cmd, collection, 2000)),
  ];
  const request = parseRequest(
    JSON.parse(
      JSON.stringify({
        schema: 1,
        games: GAMES_PER_DECK * decks.length,
        opponents: "archetypes",
        purpose: "optimise",
        gauntlet: {
          app: "edh-lab",
          kind: "gauntlet",
          schema: 1,
          exportedAt: "2026-12-09T00:00:00.000Z",
          decks,
        },
      }),
    ),
  );
  const text = JSON.stringify(request);
  if (text.length > 60000)
    throw new Error(`${name}: request is ${text.length} characters (limit about 65,535)`);
  writeFileSync(
    `${OUT}/${short}.inputs.json`,
    `${JSON.stringify({ games: String(GAMES_PER_DECK * decks.length), request: text }, null, 2)}\n`,
  );
  printed.push({
    commander: name,
    chars: text.length,
    decks: decks.map((d) => ({
      id: d.id,
      key: d.key,
      legal: d.legal,
      bracket: d.bracket,
      cards: d.cards.reduce((n, c) => n + c.qty, 0),
    })),
    fastMana: fm.swaps,
  });
}
console.log(JSON.stringify(printed, null, 1));
