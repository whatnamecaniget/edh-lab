# Perf notes: routes that load card data (T-133)

The weekly audit (run 47756385116) scored the card-data routes 44-73 on Lighthouse mobile perf.
This note says what blocked them, what changed, and what is left.

## How it was measured

Same settings as `scripts/ci/audit.mjs`: Lighthouse 12.8, mobile defaults, `throttlingMethod: "devtools"`,
scryfall hosts blocked, 3 runs per route in one Chrome, median. The build is served by `vite preview` with the
real `data` branch copied into `apps/web/.svelte-kit/output/client/data` (as audit-weekly does). Local
machine (Windows), so absolute numbers differ from the CI runner, but the local "before" matched CI closely
(`/collection/` 44 locally and 44 in CI; goldfish 47 vs 44; matchups 47 vs 44).

Two facts about this setup matter for reading the scores:

- Lighthouse clears the HTTP cache, service workers and Cache Storage before every run, but **not IndexedDB**.
  Only the first card-data route of an audit downloads `cards.json.gz`; every later run reads the cached copy.
  So the median is a cold-network, warm-IndexedDB load.
- `vite preview` speaks HTTP/1.1. With devtools throttling each request costs ~560 ms and Chrome opens 6
  connections, so the number of JS files a page needs before it hydrates sets most of its LCP
  (`/lab/`: 20 scripts, hydrated at 3.4 s; card-data routes: 42-48 scripts, hydrated at 5.2-5.7 s).
  Production (GitHub Pages) is HTTP/2, where these load in parallel.

## What blocked (before)

From the traces of `/collection/`, `/lab/goldfish/` and `/pod/`:

1. **TBT 1.2-2.0 s on every card-data route**, all of it after the data arrived:
   - one ~970 ms task: the parse worker posted the whole result (35k cards, 113k printings and the index Maps)
     in one message, and structured-clone deserialisation of that runs on the main thread;
   - 2-3 tasks of 150-180 ms: Dexie writing/reading the 5-6 MB files to/from IndexedDB on the main thread;
   - building the name index (`normaliseName` x 35k) and the printing maps (113k) on the main thread.
2. **LCP 7-9 s**: the LCP element is the first content drawn after the data (e.g. the collection's empty
   state), and the data path only started after hydration (5.2-5.7 s, see above), then ran meta.json ->
   IndexedDB -> parse -> the 970 ms hand-over -> render.
3. **`/collection/import/` CLS 0.31**: the Backup panel jumped when the data gate swapped its loading panel
   for the much taller form.
4. Not the blocker in the audit: the download itself. Data requests go through the service worker once it has
   claimed the page, and service-worker fetches are not throttled by Lighthouse, so 5.3 MB arrived in ~0.5 s.
   On a real slow connection the download does dominate a first visit.

## What changed

- `lib/data`: one worker (inlined as a Blob, so starting it costs no request) owns IndexedDB, gunzip,
  JSON.parse and the name keys. Records come back in chunks (1,000 cards / 3,000 printings per message, each
  ~10-25 ms to take in on a 4x-throttled CPU), and the name index is filled as chunks arrive.
- Printings load only where they are shown or matched: `/collection/` and `/collection/import/` call
  `cardData.loadPrints()`; every other page downloads and parses cards only. The printing maps of the index
  (`byPrintId`, `bySetCn`, `printsByOid`, ~0.75 s on a throttled CPU) are built on first use (import matching).
- meta.json is fetched while the cache is read, and a cached file is parsed straight away; the result is used
  only if meta.json says it is current (or the network is down). Network-first semantics are unchanged.
- Progress updates to the UI are throttled to one per 100 ms.
- Cards and printings have separate status: a failed printings download never blocks a page that only needs
  cards; the collection then shows card-level prices with a note and a retry. Once meta.json shows a cached
  copy is out of date, its speculative parse is cancelled in the worker.
- `DataGate` loading and error states use Panel, a display-font heading and a themed progress bar.
- `collection-view/pipeline.ts` `joinRows` indexes only owned cards and printings, not the catalogue.
- Chunks under 20 kB are merged (`vite.config.ts`, `experimentalMinChunkSize`), so pages hydrate after ~30 requests fewer.
- Card-data pages import their main component dynamically (`routes/LazyPart.svelte`), so the page shell
  hydrates with ~27 scripts instead of 42-48 and the component code loads alongside the data.
- `/collection/import/`: the form renders at once; Preview waits for the data if needed; a one-line status
  under it says "Loading card data…" (fixed height, so nothing moves when the data arrives).

## Before and after (local, median of 3; LCP / TBT)

"After" is this branch as committed: everything under "What changed", including the chunk merge.

| Route                 | Before            | Before LCP / TBT | CLS   | After             | After LCP / TBT | CLS   |
| --------------------- | ----------------- | ---------------- | ----- | ----------------- | --------------- | ----- |
| `/`                   | 99 (99/99/99)     | 0.9 s / 62 ms    | 0.079 | 98 (98/98/98)     | 1.0 s / 90 ms   | 0.079 |
| `/collection/`        | 44 (40/46/44)     | 8.9 s / 1938 ms  | 0     | 83 (76/83/83)     | 4.6 s / 85 ms   | 0.002 |
| `/collection/import/` | 60 (59/60/60)     | 1.1 s / 1172 ms  | 0.306 | 99 (99/99/99)     | 0.9 s / 69 ms   | 0.04  |
| `/commanders/`        | 49 (49/49/49)     | 7.9 s / 1251 ms  | 0     | 86 (86/85/86)     | 4.3 s / 61 ms   | 0.002 |
| `/decks/`             | 50 (49/50/50)     | 7.0 s / 1338 ms  | 0     | 85 (85/86/85)     | 4.3 s / 66 ms   | 0.002 |
| `/decks/build/`       | 67 (67/68/67)     | 1.1 s / 1992 ms  | 0     | 89 (89/90/89)     | 1.0 s / 431 ms  | 0.002 |
| `/decks/guide/`       | 75 (76/75/74)     | 1.2 s / 1363 ms  | 0     | 100 (100/100/100) | 1.0 s / 44 ms   | 0.002 |
| `/decks/upgrade/`     | 71 (71/72/71)     | 1.2 s / 1427 ms  | 0.003 | 99 (100/99/98)    | 1.3 s / 95 ms   | 0.011 |
| `/lab/`               | 100 (100/100/100) | 1.0 s / 22 ms    | 0     | 100 (100/100/100) | 1.1 s / 10 ms   | 0     |
| `/lab/bench/`         | 100 (100/100/100) | 1.1 s / 20 ms    | 0     | 100 (100/100/100) | 1.1 s / 50 ms   | 0     |
| `/lab/goldfish/`      | 47 (47/47/47)     | 8.0 s / 1401 ms  | 0.003 | 84 (84/83/84)     | 4.4 s / 96 ms   | 0.011 |
| `/lab/kit/`           | 99 (98/99/99)     | 1.2 s / 132 ms   | 0     | 98 (98/95/99)     | 1.1 s / 141 ms  | 0     |
| `/lab/matchups/`      | 47 (48/47/47)     | 8.1 s / 1428 ms  | 0     | 85 (85/86/85)     | 4.4 s / 37 ms   | 0.002 |
| `/lab/optimise/`      | 71 (71/71/71)     | 1.1 s / 1364 ms  | 0     | 100 (100/100/100) | 1.2 s / 65 ms   | 0.002 |
| `/lab/replay/`        | 76 (75/76/76)     | 1.3 s / 1259 ms  | 0     | 100 (100/100/100) | 1.2 s / 52 ms   | 0     |
| `/pod/`               | 48 (48/49/48)     | 7.3 s / 1326 ms  | 0     | 85 (85/85/86)     | 4.3 s / 64 ms   | 0.002 |

a11y is 100 on every route before and after; axe on the new loading states has no serious or critical issues.

Margin above 80: every route's median is 83 or more; the lowest single run was 76 (`/collection/`, the
first card-data route of the pass, so the only one that downloads cards.json.gz). The LCP-bound routes sit at
LCP ~4.3 s = hydration (~3.1 s with merged chunks) + the meta.json round trip (~0.6 s; the service worker does
not yet control a cold load) + render. Without the merge they were 82-83, with single runs down to 72 when the
service worker had not finished precaching before the page's lazy chunks were requested.

## Done and left to do

1. Done: `vite.config.ts` merges chunks under 20 kB (86 -> 41 client chunks; the service worker still
   precaches all of them). This folds the goldfish runner into a chunk the lab imports up front, so
   `e2e/stale-deploy.spec.ts` now fails the goldfish lab's own chunk (found by content, loaded on demand by
   `routes/LazyPart`) instead of the runner's. Its assertions are unchanged in substance (one reload and no raw
   error; with the guard set, banner + alert and no reload); it fails if that chunk is never requested and fails
   with the recovery in `lib/stale.ts` disabled.
2. Done: `collection-view/pipeline.ts` `joinRows` now indexes only owned cards and printings (empty collection:
   no work). It was a 140-250 ms task right before the collection's LCP.
3. Done (T-134): the app downloads `cards.v2.json.gz`, where `leg` is one letter per format. See below.
4. The service worker precache list (`$service-worker` `build`) does not include `_app/immutable/workers/*`;
   the data worker is now inlined, but the goldfish `sim.worker` still loads over the network.

## Card data size (T-134)

Measured on the `data` branch build of 2026-12-07 (35,129 cards); every decoded card equals its old record.

| cards file                  | JSON        | gzip -9    |
| --------------------------- | ----------- | ---------- |
| `cards.json.gz` (old shape) | 27,942,578  | 5,353,371  |
| `cards.v2.json.gz`          | 19,051,733  | 5,020,616  |
| saved                       | 8.9 MB, 32% | 333 kB, 6% |

The repeated keys compressed well, so the download shrinks only a little. The gain is after it: in Node on a
desktop CPU, JSON.parse went 78 -> 50 ms and structured clone of the 1,000-card chunks (the cost of the
hand-over to the page) 140 -> 84 ms, with 5 ms of decoding in the worker. Cards with equal legality share one
object (186 distinct). Lighthouse was not re-run for this change.

Compatibility: `cards.json.gz` is still published unchanged, because app builds cached by a service worker
read it (and would find nothing legal in the new shape), as do the Actions scripts. `meta.json` keeps
`schemaVersion` 1 and names the new file in `cardsFile`; without that field the new app reads the old file.
In IndexedDB each file has its own row, so an old tab never reads the new format; once one card file is
saved the other row is deleted. The `data` branch and the Pages site carry about 5 MB more.

The audit thresholds are unchanged; `audit.mjs` only gained a note on the two measurement facts above.
