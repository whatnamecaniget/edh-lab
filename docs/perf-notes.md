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
- Card-data pages import their main component dynamically (`routes/LazyPart.svelte`), so the page shell
  hydrates with ~27 scripts instead of 42-48 and the component code loads alongside the data.
- `/collection/import/`: the form renders at once; Preview waits for the data if needed; a one-line status
  under it says "Loading card data…" (fixed height, so nothing moves when the data arrives).

## Before and after (local, median of 3; LCP / TBT)

The last column is an experiment outside this task's paths (see "Left to do", item 1).

| Route                 | Before            | Before LCP / TBT | CLS   | After             | After LCP / TBT | CLS   | After + chunk merge |
| --------------------- | ----------------- | ---------------- | ----- | ----------------- | --------------- | ----- | ------------------- |
| `/`                   | 99 (99/99/99)     | 0.9 s / 62 ms    | 0.079 | 99 (98/99/99)     | 0.9 s / 57 ms   | 0.079 | 98 (98/98/98)       |
| `/collection/`        | 44 (40/46/44)     | 8.9 s / 1938 ms  | 0     | 75 (70/75/80)     | 5.8 s / 172 ms  | 0     | 84 (74/84/84)       |
| `/collection/import/` | 60 (59/60/60)     | 1.1 s / 1172 ms  | 0.306 | 100 (100/100/100) | 0.9 s / 50 ms   | 0.04  | –                   |
| `/commanders/`        | 49 (49/49/49)     | 7.9 s / 1251 ms  | 0     | 83 (83/83/83)     | 4.6 s / 43 ms   | 0     | 88 (88/88/87)       |
| `/decks/`             | 50 (49/50/50)     | 7.0 s / 1338 ms  | 0     | 84 (83/84/84)     | 4.6 s / 48 ms   | 0     | 89 (88/89/89)       |
| `/decks/build/`       | 67 (67/68/67)     | 1.1 s / 1992 ms  | 0     | 88 (88/88/87)     | 1.0 s / 437 ms  | 0     | 89 (89/89/88)       |
| `/decks/guide/`       | 75 (76/75/74)     | 1.2 s / 1363 ms  | 0     | 100 (100/100/100) | 1.2 s / 56 ms   | 0     | –                   |
| `/decks/upgrade/`     | 71 (71/72/71)     | 1.2 s / 1427 ms  | 0.003 | 99 (99/99/100)    | 1.1 s / 91 ms   | 0.003 | –                   |
| `/lab/`               | 100 (100/100/100) | 1.0 s / 22 ms    | 0     | 100 (100/100/100) | 1.3 s / 5 ms    | 0     | –                   |
| `/lab/bench/`         | 100 (100/100/100) | 1.1 s / 20 ms    | 0     | 100 (100/100/100) | 1.3 s / 10 ms   | 0     | –                   |
| `/lab/goldfish/`      | 47 (47/47/47)     | 8.0 s / 1401 ms  | 0.003 | 82 (82/82/82)     | 4.7 s / 114 ms  | 0.003 | 87 (87/86/88)       |
| `/lab/kit/`           | 99 (98/99/99)     | 1.2 s / 132 ms   | 0     | 99 (99/98/99)     | 1.1 s / 117 ms  | 0     | –                   |
| `/lab/matchups/`      | 47 (48/47/47)     | 8.1 s / 1428 ms  | 0     | 83 (83/82/83)     | 4.7 s / 54 ms   | 0     | 88 (88/88/88)       |
| `/lab/optimise/`      | 71 (71/71/71)     | 1.1 s / 1364 ms  | 0     | 99 (99/99/99)     | 1.3 s / 74 ms   | 0     | –                   |
| `/lab/replay/`        | 76 (75/76/76)     | 1.3 s / 1259 ms  | 0     | 100 (100/100/100) | 1.1 s / 59 ms   | 0     | –                   |
| `/pod/`               | 48 (48/49/48)     | 7.3 s / 1326 ms  | 0     | 83 (83/83/83)     | 4.6 s / 71 ms   | 0     | 88 (88/83/88)       |

a11y is 100 on every route before and after; axe on the new loading states has no serious or critical issues.

Margin above 80 after this change: 2-4 points on the LCP-bound routes (commanders, decks, goldfish, matchups,
pod), none on `/collection/` (75; runs 70/75/80). The LCP-bound routes all sit at LCP ~4.6 s =
hydration (~3.7 s) + the meta.json round trip (~0.6 s, the service worker does not yet control a cold load)

- render. Runs vary by whether the service worker finished precaching before the lazy chunks are asked for:
  when it has not, those chunks queue on the throttled network (one goldfish run went to LCP 7.9 s).

## Left to do (outside this task's paths)

1. **Fewer JS chunks** (`apps/web/vite.config.ts`): `build.rollupOptions.output.experimentalMinChunkSize: 20_000`
   takes the client from 86 to 42 chunks. Measured with this branch: commanders 83 -> 88, decks 84 -> 89,
   goldfish 82 -> 87, matchups 83 -> 88, pod 83 -> 88, collection 75 -> 84 (runs 74/84/84), home unchanged
   (98). This is the change that gives real margin above 80 in the audit. Not tried against the e2e suite.
2. **`collection-view/pipeline.ts` `joinRows`** builds a map of all 113k printings even when the collection is
   empty: a 140-250 ms task right before the collection's LCP. Index only the owned printing ids.
3. **Card data size** (packages/data): `leg` (13 formats of legality per card) is 9.4 MB of the 27.9 MB
   cards JSON. Shrinking it cuts the real first-visit download and the main-thread hand-over (~0.5 s for cards +
   printings on a throttled CPU). Not needed for the audit score once items 1-2 are done.
4. The service worker precache list (`$service-worker` `build`) does not include `_app/immutable/workers/*`;
   the data worker is now inlined, but the goldfish `sim.worker` still loads over the network.
5. `DataGate`'s loading `<section class="panel">` is unstyled (Panel's styles are scoped to Panel).

The audit thresholds are unchanged; `audit.mjs` only gained a note on the two measurement facts above.
