// Refreshes packages/core/test/search/reference/scryfall.json from the live Scryfall API.
// Usage: node scripts/gate/fetch-reference.mjs   (network; polite 120 ms between requests)
import { readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../../packages/core/test/search/reference/", import.meta.url);
const queries = JSON.parse(readFileSync(new URL("queries.json", dir), "utf8"));
const headers = { "User-Agent": "EDHLab-gate/0.1", Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX = 400;

const results = [];
for (const q of queries) {
  let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=cards`;
  const ids = [];
  let total = 0;
  let error = null;
  while (url) {
    await sleep(150);
    let res = await fetch(url, { headers });
    if (res.status === 429) {
      console.log("rate-limited; waiting 90 s");
      await sleep(90_000);
      res = await fetch(url, { headers });
    }
    const body = await res.json();
    if (!res.ok) {
      error = body.details ?? `HTTP ${res.status}`;
      break;
    }
    total = body.total_cards;
    for (const c of body.data) ids.push(c.oracle_id ?? c.card_faces?.[0]?.oracle_id);
    if (ids.length > MAX) break;
    url = body.has_more ? body.next_page : null;
  }
  if (error) console.log(`ERR   ${q}: ${error}`);
  else console.log(`${String(total).padStart(5)} ${q}`);
  // 10 hex chars of the oracle id keep the fixture small; the test checks they are unambiguous.
  results.push({
    q,
    total,
    ids: error || total > MAX ? [] : [...new Set(ids)].map((i) => i.slice(0, 10)).sort(),
    error,
  });
}
const out = { fetchedAt: new Date().toISOString(), idLength: 10, results };
writeFileSync(new URL("scryfall.json", dir), `${JSON.stringify(out)}\n`);
