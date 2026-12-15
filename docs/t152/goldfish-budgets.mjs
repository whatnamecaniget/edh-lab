// T-152: builds T-154's five commanders and Meren of Clan Nel Toth at every budget from their stand-in collections
// (a seeded random half of the cards under 3 EUR on the commander's EDHREC page, never the owner's collection) and
// plays each deck in the goldfish on the same shuffles (game i seeded deriveSeed(152, i)): the turn the plan is
// online (key turn: the commander cast, or a combo) and the T-113 objective, paired against the 0 EUR deck and
// against every smaller budget. Writes one JSON row per commander and budget; the report tables come from it.
//
// Usage (from the repo root; <core root> is a checkout with packages/core, e.g. "." or an archive of main):
//   for f in cards.json.gz edhrec.json.gz edhrec-expensive.json.gz combos.json.gz roles.json; do
//     git show origin/data:$f > <data dir>/$f; done
//   node --experimental-transform-types --no-warnings docs/t152/goldfish-budgets.mjs <core root> <data dir> <out.json> [games]
// ONLY="Edgar Markov|Krenko, Mob Boss" and BUDGETS="0,500,2000" narrow the run.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const [ROOT, DATA, OUT, G] = process.argv.slice(2);
const GAMES = Number(G ?? 2000);
const core = await import(pathToFileURL(resolve(ROOT, "packages/core/src/index.ts")).href);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(`${DATA}/${f}`)).toString("utf8"));
const cards = gz("cards.json.gz");
const edhrec = gz("edhrec.json.gz");
const combos = gz("combos.json.gz");
const expensive = core.parseEdhrecExpensive(gz("edhrec-expensive.json.gz"));
const roles = JSON.parse(readFileSync(`${DATA}/roles.json`, "utf8"));
const byName = new Map(cards.map((c) => [c.name, c]));
const byOid = new Map(cards.map((c) => [c.oid, c]));
const T154 = [
  "Edgar Markov",
  "Atraxa, Praetors' Voice",
  "Zethi, Arcane Blademaster",
  "The Ur-Dragon",
  "Krenko, Mob Boss",
  "Meren of Clan Nel Toth",
];
const ONLY = process.env.ONLY ? process.env.ONLY.split("|") : T154;
const BUDGETS = (process.env.BUDGETS ?? "0,50,200,500,1000,2000,5000").split(",").map(Number);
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
const opts = core.resolveOptions({});
function play(deck) {
  const compiled = core.compileDeck(
    { commanders: deck.commanders, cards: deck.picks.map((p) => ({ card: p.card, qty: p.qty })) },
    { roles, combos },
  );
  return core.playPolicy(compiled, core.DEFAULT_POLICY, opts, 152, 0, GAMES);
}
const out = [];
for (const name of ONLY) {
  const { cmd, collection } = standIn(name);
  let base;
  const prev = [];
  for (const budgetEur of BUDGETS) {
    const t0 = performance.now();
    const deck = core.buildDeck(
      cmd,
      collection,
      cards,
      edhrec,
      roles,
      {},
      { seed: 1, budgetEur, combos, expensive },
    );
    const ms = performance.now() - t0;
    const played = play(deck);
    if (budgetEur === 0) base = played;
    const vs = {};
    for (const [b0, p0] of prev) {
      const k = core.pairedInterval(p0.keyTurns, played.keyTurns);
      const o = core.pairedInterval(p0.scores, played.scores);
      vs[b0] = { key: [k.mean, k.lo, k.hi], obj: [o.mean, o.lo, o.hi] };
    }
    prev.push([budgetEur, played]);
    const obj = core.pairedInterval(base.scores, played.scores);
    const key = core.pairedInterval(base.keyTurns, played.keyTurns);
    const br = core.deckBracket(deck, combos);
    const rc = Object.fromEntries(deck.roles.map((r) => [r.role, r.count]));
    out.push({
      commander: name,
      budget: budgetEur,
      spent: deck.buys.totalEur,
      bought: deck.buys.count,
      upgrades: (deck.upgrades ?? []).length,
      bracket: br.bracket,
      ms: Math.round(ms),
      vs,
      stop: deck.upgradeStop ?? null,
      roles: rc,
      obj: [obj.mean, obj.lo, obj.hi],
      key: [key.mean, key.lo, key.hi],
      meanKey: played.keyTurns.reduce((a, b) => a + b, 0) / GAMES,
      cards: deck.picks.map((p) => (p.qty > 1 ? `${p.card.name} x${p.qty}` : p.card.name)),
      buys: deck.picks
        .filter((p) => p.source === "buy")
        .map((p) => [p.card.name, p.eur, p.roles.join("/"), p.why]),
      ups: (deck.upgrades ?? []).map((u) => [
        u.card.name,
        u.replaces.name,
        u.eur,
        Math.round(u.gain * 1000) / 1000,
        u.reasons.join(" "),
      ]),
    });
    console.error(
      name,
      budgetEur,
      deck.buys.totalEur.toFixed(2),
      "obj",
      obj.mean.toFixed(2),
      "key",
      key.mean.toFixed(2),
      `${Math.round(ms)}ms`,
    );
  }
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
