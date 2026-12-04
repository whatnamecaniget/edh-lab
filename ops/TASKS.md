# Tasks

Status: todo · doing · review · done · blocked. Cards follow `ops/ORCHESTRATOR.md` §4.
A task without a full card must get one (written by the orchestrator) before it is dispatched.

## Phase 0 — Foundations and autopilot

### T-001 Monorepo skeleton, CLAUDE.md, skills, ops files

phase: P0 · priority: 1 · deps: none · model: opus/high · status: done
notes: done in the planning session on 2026-12-03.

### T-002 SvelteKit app scaffold

phase: P0 · priority: 1 · deps: T-001 · model: sonnet/medium · status: done
paths: apps/web/**
goal: Static SvelteKit app (adapter-static, base `/edh-lab`), Tailwind, dark game-table theme + light theme, mana-font + keyrune, an app shell with nav (Collection, Commanders, Decks, Pod, Lab) and a polished placeholder home.
acceptance:

- `pnpm --filter web build` produces `apps/web/build/index.html`
- `pnpm --filter web test` (vitest) and `pnpm --filter web e2e` (playwright smoke: home renders, nav works, theme toggle) pass
  commands: pnpm install && pnpm --filter web build && pnpm --filter web test && pnpm --filter web e2e

### T-003 CI workflow with ci-status branch

phase: P0 · priority: 1 · deps: T-002 · model: sonnet/medium · status: done
paths: .github/workflows/ci.yml, scripts/ci/**
goal: On push/PR: install, check, test, build, Playwright e2e, screenshots (390/768/1440 × dark/light), axe, Lighthouse. Write `latest.json` (+ screenshots under `screens/`) and force-push to orphan branch `ci-status`.
acceptance:

- workflow YAML passes `actionlint` (run via npx or docker if available; otherwise careful review)
- `scripts/ci/write-status.mjs` unit-tested: produces the documented JSON shape
  notes: latest.json shape: {sha, ref, startedAt, finishedAt, ok, steps:{check,test,build,e2e}, lighthouse:{perf,a11y}, axe:{serious,critical}, screens:[paths]}

### T-004 GitHub Pages deploy

phase: P0 · priority: 1 · deps: T-002 · model: sonnet/medium · status: done
paths: .github/workflows/deploy.yml
goal: Deploy apps/web/build to Pages on push to main and after the nightly data build; copy the compact data files from the `data` branch into `build/data/`.
acceptance: workflow valid; uses actions/upload-pages-artifact + actions/deploy-pages; works when `data` branch is missing (skips copy).

### T-005 Owner intake workflow

phase: P0 · priority: 2 · deps: none · model: sonnet/medium · status: done
paths: .github/workflows/intake.yml, scripts/intake/**
goal: Issues opened BY THE REPO OWNER ONLY with label `feedback` → appended under `## New` in ops/FEEDBACK.md; label `deck` → body saved to `decks/<slug>.txt`; commit, push, close issue with a comment.
acceptance: owner check uses `github.event.issue.user.login == github.repository_owner`; parser unit-tested.

### T-006 Nightly data build: Scryfall compact cards

phase: P0 · priority: 1 · deps: T-001 · model: sonnet/medium · status: done
paths: packages/data/**, .github/workflows/data-nightly.yml
goal: Download Scryfall bulk (oracle_cards + default_cards) by streaming, emit `cards.json.gz` (one record per oracle_id, compact fields) and `prints.json.gz` (printing id/set/collector number/name → oracle_id, EUR prices), plus `meta.json`; force-push to orphan branch `data`; then trigger deploy.
acceptance: unit tests on fixture bulk files pass; output schema documented in packages/data/README.md; workflow valid.

### T-007 Core: card model, colour identity, Commander deck validator

phase: P0 · priority: 1 · deps: T-001 · model: opus/high · status: done
paths: packages/core/**
goal: Types for compact cards and decks; colour identity per CR 903.4; full Commander deck validation (CR 903.3, 903.5, 903.6 and related, partners/backgrounds/companions, singleton exceptions, bans); rules suite ≥ 60 cases citing CR numbers, using hand-written fixtures in Scryfall shape.
acceptance: `pnpm --filter @edh-lab/core test` green; ≥ 60 tests titled `CR <number>: …`.

### T-008 Autopilot dry run

phase: P0 · priority: 1 · deps: T-002..T-007 · model: (orchestrator) · status: done (2026-12-03: ci-status ok:true on c6ef0b5; preview live with data)
goal: One full orchestrator loop completes unattended: lock, read, dispatch, review, merge, push, release.
acceptance: STATE.md shows the run; Phase 0 gate (preview URL live, CI green) recorded.

## Phase 1 — Card data and collection (cards to be written by the orchestrator)

- T-010 Data: Commander Spellbook combos ingest (weekly) → `combos.json.gz` · sonnet/medium · status: done (2026-12-03)
- T-011 Data: Scryfall otag role lists (ramp, draw, removal, wipe, tutor, counter, protection, recursion, wincon…) → `roles.json` · sonnet/medium · status: done (2026-12-03)
- T-012 Data: Game Changers list + banlist + Comprehensive Rules text into `data` · haiku/medium · status: done (2026-12-03)

### T-013 Web: data loader

phase: P1 · priority: 1 · deps: T-006 · model: sonnet/medium · status: done (e5a45a2)
paths: apps/web/src/lib/data/**, apps/web/static/data-fixtures/** (small hand-made fixtures), apps/web/vite.config.ts only if needed
goal: Load `cards.json.gz`, `prints.json.gz`, `meta.json` (and later weekly files) from `${base}/data/`, cache in IndexedDB (Dexie, table `datafiles`), refetch only when `meta.json` `builtAt` changes, expose a Svelte 5 store `cardData` with `status` (idle|loading|ready|error), `cards`, `prints`, `index` (core `buildIndex`), progress. Decompress with `DecompressionStream('gzip')`; parse off the main thread (a Web Worker) so the UI stays responsive with ~30k cards.
acceptance:

- unit tests (vitest + fake-indexeddb): cold load fetches and caches; warm load with same `builtAt` makes only the meta request; changed `builtAt` refetches; newer `schemaVersion` major is refused with a clear error; fetch failure with a cache present falls back to the cache and sets `stale: true`
- in dev (`pnpm --filter web dev`) with fixtures served at `/edh-lab/data/`, the store reaches `ready`
- a small `DataGate.svelte` shows loading/error/ready states (no spinner-only screens; say what is loading and its size)
  commands: pnpm --filter web test && pnpm --filter web build && pnpm check
  notes: schema in packages/data/README.md; types from @edh-lab/core. Deploy copies the `data` branch into build/data/. Dexie is allowed (also used by T-015; add it here with `fake-indexeddb` as a dev dep). Initial JS budget < 250 KB gz: lazy-import the worker and Dexie code paths used only on data pages.

### T-015 Web: collection store, import flow, backup

phase: P1 · priority: 1 · deps: T-013 · model: sonnet/medium · status: done (4fbdc9c)
paths: apps/web/src/lib/collection/**, apps/web/src/routes/collection/import/**, apps/web/e2e/collection-import.spec.ts
goal: Dexie `collection` table (key = oracle_id + printing id + foil + lang; fields qty, name cache), store API (`add/merge/replace/remove/clear`, totals), import page: paste or file-drop → `detectFormat` + `parseCollection` → `matchRows` against the card index → preview (matched count, unmatched list with reason, warnings) → choose Merge or Replace → commit. JSON backup (download) and restore (file input) with schema version.
acceptance:

- unit tests: merge sums quantities, replace clears first, backup→restore round trips, 5,000-row import commits in < 3 s (fake-indexeddb)
- e2e (fixture data): paste a 20-line list, preview shows matched/unmatched, commit, reload, cards persist
- unmatched rows never silently dropped: shown with name and reason; nothing leaves the browser
  commands: pnpm --filter web test && pnpm --filter web e2e && pnpm check
  notes: parsers/matcher are in packages/core/src/collection (T-014). Use T-019's components if merged; otherwise plain Tailwind.

### T-016 Web: collection browser

phase: P1 · priority: 2 · deps: T-015, T-019 · model: sonnet/medium · status: done (f3269c3)
paths: apps/web/src/routes/collection/+page.svelte, apps/web/src/lib/collection-view/**, apps/web/e2e/collection-browser.spec.ts
goal: Virtualised image grid (windowed rendering, 10k cards smooth) and list view of the owned collection; filter chips (colour identity, type, MV, set, EUR price range), a search box using core `search()` (Scryfall syntax subset), sort (name, MV, price, rank), qty badges, total EUR value and card count header. Card click opens a detail panel (Oracle text, price, legality).
acceptance:

- unit test: filter + search pipeline over a 10k generated collection runs < 100 ms
- e2e: with fixture collection, query `t:creature c:g` narrows the grid; EUR total updates with filters
- empty state when no collection (links to import); screenshots at 390/768/1440 × both themes reviewed
  commands: pnpm --filter web test && pnpm --filter web e2e && pnpm check
  notes: images are Scryfall CDN URLs from `img` (never altered); lazy-load; reserve aspect-ratio 488/680.

### T-018 Web: deck check page

phase: P1 · priority: 2 · deps: T-013, T-019 · model: sonnet/medium · status: done (9db0092)
paths: apps/web/src/routes/decks/**, apps/web/src/lib/deckcheck/**, apps/web/e2e/deck-check.spec.ts
goal: Paste a decklist (Moxfield/Archidekt/plain text, with a `Commander` header/section or first-line convention) → resolve names via the card index → run `validateCommanderDeck` → show the report: pass/fail banner, errors and warnings with CR numbers, stats (total, identity pips, lands, Game Changers), unmatched names. Commander picker if not detectable.
acceptance:

- unit tests for the list→input mapping (commander detection, qty, split/DFC names, unmatched)
- e2e with fixtures: a legal list shows pass; a list with an off-identity card shows a COLOUR_IDENTITY error naming the card and CR 903.4
- shareable via URL hash (compressed list), restores on load
  commands: pnpm --filter web test && pnpm --filter web e2e && pnpm check

### T-019 Web: design system pass

phase: P1 · priority: 1 · deps: none · model: sonnet/medium + visual review · status: done (aefd6a6)
paths: apps/web/src/app.css, apps/web/src/lib/components/**, apps/web/src/lib/theme.ts, apps/web/src/routes/+layout.svelte, apps/web/src/routes/+page.svelte, apps/web/src/routes/lab/kit/**, apps/web/e2e/**
goal: Tokens (colour, spacing, radius, elevation, type scale) in one place; reusable components: `Card` (real image with placeholder, foil sheen, qty badge, price chip; replaces showcase-only MtgCard usage), `ManaCost`, `SetSymbol` (imports keyrune CSS here — covers T-026), `Button`, `Chip`, `Panel`, `Stat`, `Skeleton`, `Banner` (info/warn/error/success), `Dialog`, form inputs; loading/empty/error states; includes the T-020 fixes (hero fan clips outer card titles at 1440; light-theme panels too low-contrast). Add a `/lab/kit` dev route (not in nav) showing every component in both themes, used for screenshots.
acceptance:

- axe: 0 serious/critical on `/` and `/lab/kit` in both themes; body-text contrast ≥ 4.5
- Playwright screenshots at 390/768/1440 × dark/light of `/` and `/lab/kit`; visual review avg ≥ 8, none < 7
- initial JS stays < 250 KB gz
  commands: pnpm --filter web test && PW_CHANNEL=chrome pnpm --filter web e2e && pnpm check && pnpm build
  notes: keep MTG authenticity: real mana symbols (mana-font), real set symbols (keyrune), Scryfall images unaltered.

### T-031 Data: Scryfall bulk now JSONL

phase: P1 · priority: 1 · deps: none · model: sonnet/medium · status: done (1e5c64e)
paths: packages/data/**
goal: Scryfall's /bulk-data now exposes only `jsonl_download_uri` (gzipped JSON Lines). data-nightly failed on `download_uri` undefined (2026-12-03). Support the new shape; verify with a real run.
acceptance: unit tests for listing shape + jsonl.gz parsing; real run produces cards/prints/meta.

### T-032 Web: Lighthouse perf ≥ 90 in CI

phase: P0 · priority: 1 · deps: T-019 · model: sonnet/medium · status: done (2026-12-03; local mobile-sim perf 89 -> 99)
paths: apps/web/**, scripts/ci/lighthouse.mjs
goal: CI run 47131711291 reports perf 87 (< 90), so `latest.json` has `ok:false`. Find the cause (hero images from the Scryfall named-card redirect? render-blocking fonts? LCP?) and fix; do not lower the threshold.
acceptance: `node scripts/ci/lighthouse.mjs` locally shows perf ≥ 90 on three consecutive runs; CI `ok:true`.

- T-014 Core: collection CSV/text parsers (ManaBox, Delver Lens, Dragon Shield, Moxfield, Archidekt, plain list) with 200-row fixtures each · sonnet/medium · status: done (2026-12-03)
- Gate P1: F1–F3 "done when" checks pass (docs/PLAN.md §Feature specs). (T-016, T-018 done; check after CI is ok:true)

## Follow-ups from Phase 0 reviews (cards to be written by the orchestrator)

- T-020 Web: hero fan clips outer card titles at 1440 px; light-theme panels too low-contrast · sonnet/medium + visual review
- T-021 Web: playwright PW_PORT/CHROME_PATH + ci.yml least-privilege publish job · status: done (65e2db5; publish job verified on CI)
- T-022 Lint: clear the 47 Biome warnings (mostly unused imports) · haiku/medium
- T-023 Data: handle `reversible_card` layout; front_card skipped, gc:false omitted · status: done (c9bad66)
- T-024 Core: real Vehicle/Spacecraft commander fixtures; fixtures verified vs data branch · status: done (5ef660d)
- T-025 Core/Data: Lutri override + weekly stale-override check · status: done (ebfbbc5). Owner: fill override `source` URL
- T-026 Web: import keyrune CSS where set symbols are first used · haiku/low
- T-027 Data: pick a protection role tag (candidates `protects-creature`, `gives-protection` on scryfall.com/docs/tagger-tags); dropped otags: land-ramp, spot-removal, protection · haiku/medium · status: done in T-033 (protects-creature)
- T-028 Core: text-list qty heuristics, ; CSV detection, unmatched id/name codes · status: done (fe025b5)
- T-029 Core: confirm Delver Lens and Archidekt CSV headers against a real export (ask owner for a sample in FEEDBACK if needed) · haiku/medium
- T-030 Data: audit of real Actions runs (data healthy), retry logging · status: done (5b20699)

### T-033 Data: weekly Spellbook fetch hits HTTP 429 at ~22.5k combos

phase: P1 · priority: 1 · deps: T-031 · model: sonnet/medium · status: done (bc67cd0)
paths: packages/data/src/spellbook/**, packages/data/src/http.ts, packages/data/src/weekly/**, packages/data/README.md
goal: data-weekly run 47134209978 failed: Spellbook `variants/?limit=100&…` returned 429 on page 226 (offset 22500), the server caps `limit` at 100 so the full list is 225+ pages. Honour `Retry-After`/back off on 429 (≥ 3 retries, exponential), and cap the output at the most popular N combos (decide N so combos.json.gz stays < 3 MB gz; order is already `-popularity`; also keep any combo whose cards appear in Game Changers? no — keep it simple). Keep ≥ 250 ms between requests. Also confirm roles/overrides/rules steps work for real (run them locally; network available) and fix empty otags (overlaps T-027/T-030: do the protection tag choice here).
acceptance: unit tests for 429 backoff and the cap; real local run of `--only combos,roles,overrides,rules` completes and reports sizes and any empty otags.

### T-034 CI: `pnpm check` (biome) red on Linux

phase: P0 · priority: 1 · deps: none · model: haiku/medium · status: done (e9abfc4; biome also ignores .claude/worktrees)
paths: biome.json, .gitattributes, any file Biome flags (formatting only), apps/web/src/lib/components/*.svelte
goal: CI run 47177287463 on main (42c6133): check=failure (test/build/e2e/lighthouse pass; perf 98, a11y 100, axe 0). Biome reports 6 errors: formatting of ops/HANDOFF.md, ops/LOCK.json, apps/web/src/lib/components/Field.svelte and other files, plus noUnusedVariables on Svelte `$props()` destructuring in Dialog/Field/ManaCost/PageHead/Stat (false positives for Svelte 5 runes — configure a Biome override for `**/*.svelte` turning noUnusedVariables/noUnusedImports off, or fix properly). Add `.gitattributes` (`* text=auto eol=lf`) so Windows checkouts stop producing CRLF diffs; bump biome.json `$schema` to the installed Biome version if the CLI says it is outdated (`pnpm exec biome migrate --write`). Do formatting-only changes with `pnpm exec biome format --write .` and verify `git diff --ignore-all-space --stat` shows no logic changes.
acceptance: `pnpm check` green locally (after `git add --renormalize .`) and in CI; ci-status latest.json `ok:true`.

### T-035 CI: Lighthouse perf flaky (98 → 85) keeps ci-status ok:false

phase: P0 · priority: 1 · deps: none · model: sonnet/medium · status: done (47885a3; first CI run on it pending)
paths: scripts/ci/lighthouse.mjs, scripts/ci/**, .github/workflows/ci.yml (lighthouse step only), apps/web/src/routes/+page.svelte, apps/web/src/app.html, apps/web/src/lib/components/** (only if the cause is there)
goal: CI run on main 422b746 (T-034 merge): check/test/build/e2e all success, a11y 100, but Lighthouse perf = 85 (< 90) → ok:false, whereas the run on 42c6133 scored 98. The script already takes the median of 3 runs. Find what varies (`gh run list --repo whatnamecaniget/edh-lab`, `gh run view <id> --log` for the lighthouse step; per-run scores and LCP/TBT/CLS details; external Scryfall CDN hero images in the lab? network throttling on shared runners?) and make the measurement deterministic and the page fast: e.g. block/stub external image hosts in the Lighthouse run, preload/size hero images, use `--throttling-method=simulate` with fixed CPU slowdown, print per-run metrics into the log and into latest.json. Do not lower the 90 threshold.
acceptance: `node scripts/ci/lighthouse.mjs` locally ≥ 90 on three consecutive runs; the script logs per-run perf + LCP/TBT/CLS; after push, three consecutive CI runs on main have perf ≥ 90 (check `git fetch origin ci-status --depth 1; git show origin/ci-status:latest.json` — you may only verify the first; say so).
commands: pnpm check && pnpm test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build && node scripts/ci/lighthouse.mjs

### T-036 Core: re-cite CR 100.6 legality labels

phase: P1 · priority: 3 · deps: none · model: sonnet/medium · status: done (604d44e)
paths: packages/core/src/deck.ts, packages/core/test/**
goal: Generic Commander legality issue codes (banned, not legal, unknown) carry a `100.6` rule label (tournament rules) and older test titles cite CR 100.6. Verify each rule against rules.txt on the `data` branch, re-label with the correct CR number or a non-CR source label ("Commander banned list"), keep issue codes stable.
acceptance: rules suite green; no test title cites a CR number that does not match the rules text; `pnpm check && pnpm test`.

### T-037 Gate P1 verification (F1–F3)

phase: P1 · priority: 1 · deps: none · model: sonnet/medium · status: done (2c5bf03 + 950a6b9; Gate P1 passed)
paths: packages/core/test/search/**, docs/gate-p1.md, scripts/gate/**
goal: Verify F1–F3 done-when checks with evidence; build the 50-reference-query F2 suite (env-gated).
acceptance: docs/gate-p1.md table all PASS.

## Phase 2 — Commanders, decks, buying (F4–F6, F8). Gate: checks pass; visual review ≥ 8 on new screens

### T-040 Data: EDHREC weekly cache

phase: P2 · priority: 1 · deps: T-030 · model: sonnet/medium · status: done (8087251; real weekly run pending: check logs/edhrec.json.gz on data)
paths: packages/data/src/edhrec/**, packages/data/test/edhrec*.ts, .github/workflows/data-weekly.yml (add step), packages/data/README.md
goal: Weekly step (Actions only) fetching EDHREC JSON for the top ~500 commanders by popularity plus any commander id listed in an optional `commanders-extra.json` (owner collection is NOT available in Actions): per commander the card list with inclusion % and synergy, theme tags, average deck cost. 1 request/s max, personal-use User-Agent, retry/backoff as in http.ts, cap output < 6 MB gz → `edhrec.json.gz` on `data`.
acceptance: unit tests on recorded fixtures (parse, rate limit, 429 backoff, cap); real local run for 5 commanders reports sizes; README documents schema; stale/missing commanders tolerated.

### T-041 Core: commander ranker (F4)

phase: P2 · priority: 1 · deps: T-040, T-010, T-011, T-013, T-016 · model: opus/high · status: done (70cccf9; 2 review rounds; nits: combo near-miss ties at 0.57, highInclusion default 10 misnamed)
paths: packages/core/src/rank/**, packages/core/test/rank/**
goal: Pure function `rankCommanders(collection, cards, edhrec, combos, roles, prices, opts)` → ranked list with per-commander breakdown: owned staples (inclusion-weighted), synergy score, completable combos (all pieces owned, or ≤ 2 missing with EUR cost), EUR cost of missing high-inclusion pieces, deck viability (enough owned playables in colour identity). Deterministic, explainable (each score lists contributing cards).
acceptance: fixtures-based unit tests; documented scoring formula in code comments; Top-10 for a hand-built test collection (≥ 3 archetypes) reviewed by an Opus reviewer against EDHREC data; performance < 500 ms for 5,000 owned cards × 500 commanders.

### T-042 Web: commanders page (F4 UI)

phase: P2 · priority: 2 · deps: T-041, T-019 · model: sonnet/medium + visual review · status: done (1430b8c; visual avg ~8.3 min 8; full e2e 169/169; follow-ups in T-049)
paths: apps/web/src/routes/commanders/**, apps/web/src/lib/commanders/**, apps/web/e2e/commanders.spec.ts
goal: Ranked commander grid with breakdown panel (owned staples, combos, missing cost), filters (colour identity, budget), links to deck builder; DataGate + empty states.
acceptance: e2e with fixtures; screenshots 390/768/1440 × both themes, visual avg ≥ 8, none < 7; axe clean.

### T-043 Core: deck builder (F5)

phase: P2 · priority: 1 · deps: T-041 · model: opus/high · status: done (12f20ce; 2 review rounds; also narrowed .gitignore/biome build ignores to apps/web/build)
paths: packages/core/src/build/**, packages/core/test/build/**
goal: `buildDeck(commander(s), collection, cards, edhrec, roles, targets, opts)` → legal 99 from owned cards (+ optional cheap buys under a EUR budget) honouring role targets (ramp/draw/removal/wipe/tutor/protection/wincon, land count, curve), colour-source balance; editing helpers (swap, add, remove with revalidation); stats (curve, colour sources, role counts).
acceptance: every auto-built deck validates with `validateCommanderDeck` over ≥ 20 generated scenarios (different commanders/collections); role counts within targets; deterministic given a seed; performance < 1 s.

### T-044 Web: deck builder page (F5 UI)

phase: P2 · priority: 2 · deps: T-043, T-018, T-019 · model: sonnet/medium + visual review · status: done (ac52d3b; visual avg ~8.1 min 7.5; e2e 192/192; adds @observablehq/plot, lazy chunk)
paths: apps/web/src/routes/decks/build/**, apps/web/src/lib/deckbuild/**, apps/web/e2e/deck-build.spec.ts
goal: Pick commander → generate deck → card list grouped by role/type with images, curve + colour-source charts (Observable Plot), swap suggestions, validation banner, save decks in Dexie, export (text/Moxfield/Archidekt).
acceptance: e2e (generate, edit, reload persists); screenshots both themes at 3 widths, avg ≥ 8, none < 7.

### T-045 Core: budget upgrader + Cardmarket Wants export (F6)

phase: P2 · priority: 2 · deps: T-043 · model: sonnet/medium · status: done (d7eb3fc; nits in T-049)
paths: packages/core/src/upgrade/**, packages/core/test/upgrade/**, apps/web/src/lib/deckbuild/**, apps/web/src/routes/decks/build/**, apps/web/e2e/deck-build.spec.ts
goal: Given a deck, collection and EUR budget → ranked buy list by value score (inclusion %, synergy, role need, price); output Cardmarket Wants list text in their import format ("1 Card Name" per line; verify format with a quick source check) plus CSV.
acceptance: unit tests; picks beat a random baseline on the value score over ≥ 20 scenarios; export format test; total price under budget.

### T-046 Web: upgrader page (F6 UI)

phase: P2 · priority: 3 · deps: T-045, T-044 · model: sonnet/medium + visual review · status: done (21e185c; visual avg ~8.1 min 7 (768px sets 7.9); e2e 206/206; nits: free-swaps branch has no e2e fixture, CSV content unchecked, chip wrap at 1440, 768 label wrap)
paths: apps/web/src/routes/decks/upgrade/**, apps/web/src/lib/upgrade/**, apps/web/e2e/upgrade.spec.ts
goal: Budget slider, ranked buy list with images/prices, one-click Wants copy/download.
acceptance: e2e; visual review ≥ 8.

### T-047 Pod mode (F8)

phase: P2 · priority: 3 · deps: T-018 · model: sonnet/medium + visual review · status: done (909a488; visual avg ~8.6 min 7; Lighthouse/axe to confirm on ci-status; combos 'n/a' until Spellbook data is in the web app; Archidekt CORS unverified)
paths: apps/web/src/routes/pod/**, apps/web/src/lib/pod/**, packages/core/src/pod/**, apps/web/e2e/pod.spec.ts
goal: Add friends' decks by pasted list or Archidekt URL (fetch from the browser if CORS allows; otherwise paste-only with a clear message), validate each, bracket/power estimate (Game Changers count, combos, tutors, MV curve), store pod in Dexie, share via URL hash.
acceptance: pod decks validate; e2e; visual review ≥ 8; decks exportable to the gauntlet format (JSON) for T-9xx later.

### T-048 Search: unsupported syntax must warn, not match everything

phase: P2 · priority: 3 · deps: T-037 · model: sonnet/medium · status: done (5f3bc6b; parser/UI already warned — tests only. Still open: eur on lands, pow/tou/loy, per-printing r:/is:reprint need data work)
paths: packages/core/src/search/**, packages/core/test/search/**
goal: `r:mythic`, `is:reprint` (and any other unsupported Scryfall keyword) silently match everything. Either support them (needs per-printing rarity/reprint data — see docs/gate-p1.md Gaps) or return a parse warning surfaced by the search API. Also consider `eur>=` on lands (67 of ~70 missing in the Gate P1 diff) and adding pow/tou/loy to CardFace (data schema bump).
acceptance: unit tests for each unsupported keyword producing a warning; `pnpm check && pnpm test`.

### T-049 Polish: commanders page + ranker nits

phase: P2 · priority: 3 · deps: T-044 · model: sonnet/medium · status: done (1e2604b; opus reviewed ranker/upgrader; visual avg 8.1 min 7; e2e 210/210; skipped: partner picker, real-image fixture; loader memo shared; EDHREC has no partner-pair pages → T-061)
paths: apps/web/src/routes/commanders/**, apps/web/src/lib/commanders/**, apps/web/e2e/commanders.spec.ts, packages/core/src/rank/**, packages/core/test/rank/**, packages/core/src/upgrade/**, packages/core/test/upgrade/**
goal: (1) set BUILDER_READY=true in lib/commanders/view.ts once /decks/build exists (T-044) and cover the link in e2e; (2) detail screenshots should capture the dialog foot (missing-cost list, fit, build button), and use a fixture with a real card image; (3) at 390 px stack card art above text in the dialog header; (4) ranker: complete combos should outweigh near-misses (many commanders tie at 0.57), rename/document highInclusion (default now 10); (5) dedupe the EDHREC/roles/combos loader between lib/commanders/feeds.ts and lib/deckbuild if T-044 added its own.
(6) upgrader: reject non-finite/negative prices (`Number.isFinite(price) && price >= 0` next to the null check; NaN currently passes the budget check), toCsv CRLF per RFC 4180 (optional), Thrasios+Tymna partner pair yields zero buys (check EDHREC key for pairs), baseline test uses held-out measure. T-046 UI must keep the caveat that the Cardmarket Wants format is unverified (verify with one live import).
(7) deck builder page (from T-044 review): Moxfield export needs a blank line after the commander (Moxfield treats the card before the first blank line as the commander; drop the 'mark it manually' hint); filled page is ~9–16k px tall: add collapsible groups or compact list view and move Roles/Buy-list reports up on mobile; partner commanders in the picker; Archidekt export bracket syntax unverified (note in UI/README).
acceptance: e2e + screenshots both themes; unit tests for the combo weighting and price guard; pnpm check && pnpm test.

### T-061 Data: EDHREC pages for partner commanders and pairs

phase: P2 · priority: 3 · deps: none · model: sonnet/medium · status: done (92d7fae; opus reviewed 2 rounds; EDHREC lists partner pairs as "A // B" entries → mapped to pair keys, 10 pairs on real listing; ranker includePairs default off; web UI/builder pair support → T-064)
paths: packages/data/src/edhrec/**, packages/data/test/**, packages/core/src/upgrade/**, packages/core/src/rank/**
goal: `edhrec.json.gz` has 490 commander pages and none for partner pairs (e.g. Thrasios + Tymna), so upgrader and builder yield zero buys for them (found in T-049 review). Fetch partner pair pages (EDHREC pair slugs) within the plan's request limits, and make the core upgrader/ranker look up the pair key; ranker should score partner pairs (CR 903.3c, 702.124).
acceptance: unit tests for pair key construction and lookup; data step test with fixtures; `pnpm check && pnpm test`.
notes: first check EDHREC pair URL format against the existing fetcher; stay within the rate limits in docs/PLAN.md.

### T-062 Core: ranker colour coverage and robust cost (F4)

phase: P2 · priority: 1 · deps: T-061 · model: opus/high · status: done (e7373b5; opus reviewed; coverageFloor 0.1 kept (0.25/0.4 tested, hard tier rejected); maxCardEur 20 cap in cost score; breakdown.coverage added)
paths: packages/core/src/rank/**, packages/core/test/rank/**, packages/core/test/gate/p2-real.test.ts
goal: Gate P2 Opus review (docs/gate-p2.md "Opus review") found F4 FAIL: viability counts owned cards inside the commander's colours, so a white-only collection makes WUR commanders look viable; and `scoreCost` sums plain prices of the 30 most-included missing cards so one EUR 150 card at 21% inclusion can flip a ranking (Korvold vs Prossh).
Add a per-colour coverage term (lowest owned-nonland-card count over the commander's colours ÷ `minColourCards`, default 12; multiplier e.g. 0.4 + 0.6c, or folded into gate/viability), expose it in the breakdown so the UI can say "you own no red cards". Cap each missing card's price at `maxCardEur` (default 20) or weight by inclusion; commander's own price uncapped.
acceptance:

- unit tests (synthetic): white-only collection ranks mono-W above an equally covered WUR commander; one EUR 150 card at 20% inclusion does not flip two otherwise tied commanders; five-colour commander still needs coverage in all five colours; ties deterministic.
- real data (EDH_DATA_DIR, extend p2-real.test.ts with a text-built mono-colour collection): no top-10 commander needs a colour with 0 owned nonland cards; Korvold ranks above Prossh in collection A; ranking < 500 ms.
- `pnpm check && pnpm test`.
  notes: prototype by the reviewer: scratch scripts proto.ts/coverage.ts (not in repo). Start after T-061 merges (both touch rank/**).

### T-063 Core+web: role counts treat utility lands separately (F5)

phase: P2 · priority: 2 · deps: none · model: sonnet/medium · status: done (5d6fb4f; sonnet review: deck contents unchanged on 80 real decks, 0/80 over; e2e 210/210; visual ~8)
paths: packages/core/src/build/**, packages/core/test/build/**, apps/web/src/lib/deckbuild/**, apps/web/e2e/deck-build.spec.ts
goal: In 58 of 80 real-data decks a role is reported "over" only because nonbasic utility lands (Phyrexian Tower = ramp, Otawara = removal) add their role tags; spells alone are never over a max. Count only nonland cards toward min/max status; report lands that also fill a role separately (`RoleReport.lands`, shown as "16 + 1 land"). Leave the cap-lift pass but add a unit test forcing it (tiny all-ramp collection) checking status and the "Over the … cap" reason.
acceptance: real-data F5 re-check (p2-real.test.ts, EDH_DATA_DIR) shows 0 of 80 decks "over" from lands alone; existing build scenarios green; role table e2e + screenshots updated; `pnpm check && pnpm test && pnpm build`.

### T-064 Web+core: partner pairs in commanders page and deck builder

phase: P2 · priority: 3 · deps: T-061 · model: sonnet/medium + visual review · status: done (merged locally f69588e — NOT yet pushed, see Needs you; sonnet review visual 8.0; axe fixed; e2e 231/231)
paths: apps/web/src/routes/commanders/**, apps/web/src/lib/commanders/**, apps/web/src/lib/deckbuild/**, packages/core/src/build/**, apps/web/e2e/**
goal: After T-061, pair pages are cached under pair keys (rankCommanders `includePairs`, default off). Show pair entries (two cards, "A + B"), make 'Build this deck' carry both commanders (builder is single-commander today — needs pair support in session/saved deck/generate()), use edhrecPagesFor in core build.ts `mergeEdhrec` and deckbuild/swaps.ts. Then enable includePairs in the web.
acceptance: e2e for a pair entry and builder; visual review >= 8; `pnpm check && pnpm test && pnpm build`.

### T-065 Web: show colour coverage on commanders page

phase: P2 · priority: 2 · deps: T-064 · model: sonnet/medium + visual review · status: built (t/T-065 af778ef, e2e 240/240; needs review + merge)
paths: apps/web/src/routes/commanders/**, apps/web/src/lib/commanders/**, apps/web/e2e/commanders.spec.ts
goal: T-062 added `breakdown.coverage` ({score, factor, colours[], uncovered}) but the UI still shows "Playable" for a commander whose colour you own no cards in. Show "You own no blue or red cards" from `coverage.uncovered`, add a "Colour coverage" line to the breakdown dialog, and make the "Playable" chip and playable-only filter require `coverage.uncovered === ""` (web-side, do not change core viable semantics).
acceptance: e2e for a commander with an uncovered colour (chip not Playable, message shown, playable-only filter hides it); visual review >= 8; `pnpm check && pnpm test && pnpm build`.
