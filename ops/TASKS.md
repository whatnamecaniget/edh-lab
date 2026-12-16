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
- T-025 Core/Data: Lutri override + weekly stale-override check · status: done (ebfbbc5). Source URL added and checked 2026-12-08.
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

phase: P2 · priority: 2 · deps: T-064 · model: sonnet/medium + visual review · status: done (c97f1d4; sonnet review visual avg ~8.1 min 8; e2e 240/240)
paths: apps/web/src/routes/commanders/**, apps/web/src/lib/commanders/**, apps/web/e2e/commanders.spec.ts
goal: T-062 added `breakdown.coverage` ({score, factor, colours[], uncovered}) but the UI still shows "Playable" for a commander whose colour you own no cards in. Show "You own no blue or red cards" from `coverage.uncovered`, add a "Colour coverage" line to the breakdown dialog, and make the "Playable" chip and playable-only filter require `coverage.uncovered === ""` (web-side, do not change core viable semantics).
acceptance: e2e for a commander with an uncovered colour (chip not Playable, message shown, playable-only filter hides it); visual review >= 8; `pnpm check && pnpm test && pnpm build`.

## Phase 3 — Goldfish simulator (F7). Gate: maths within 1% of exact hypergeometric; >= 100k games/min in browser

Context, constraints, dependency waves and review focus: docs/phase3-cards-draft.md (lines 1-62). Cards below are copied from it.

### T-050 Core sim: types, seeded RNG, mana cost parser, library and London mulligan

phase: P3 · priority: 1 · deps: none · model: opus/high · status: done (bd6dcba; opus reviewed APPROVE; follow-ups: landsAndFillers commanderCost option, simCard mv from mc, GameRecord field docs → fold into T-054)
paths: packages/core/src/sim/types.ts, packages/core/src/sim/rng.ts, packages/core/src/sim/cost.ts, packages/core/src/sim/mulligan.ts, packages/core/src/sim/index.ts, packages/core/src/index.ts (one export line), packages/core/test/sim/rng.test.ts, packages/core/test/sim/cost.test.ts, packages/core/test/sim/mulligan.test.ts, packages/core/test/sim/fixtures.ts
goal: The shared types every later sim card codes against, a fast seeded RNG with independent streams, a mana-cost parser, and game setup: commander(s) to the command zone, shuffle the rest into the library, draw seven, London mulligan with the multiplayer free first mulligan and a deterministic keep/bottom policy.
acceptance:

- `rng.test.ts`: `createRng(seed)` same seed → same sequence; `deriveSeed(s, i)` streams differ for i = 0..999 (no equal first values); `int(10)` over 1,000,000 draws passes chi-square (9 df, p > 0.001); `shuffle` of a 4-element array over 240,000 shuffles gives all 24 permutations within chi-square (23 df, p > 0.001); 10,000,000 `next()` calls < 200 ms in Node.
- `cost.test.ts` (titles cite CR): `CR 202.3e: {X} counts as 0 for mana value` (`{X}{R}` → mv 1, x 1); `CR 107.4e: {W/U} is one pip payable by W or U`; `CR 107.4e: {2/W} is a two-brid pip`; `CR 107.4f: {G/P} is a Phyrexian pip`; `CR 107.4c: {C} needs colourless mana`; `CR 202.3f: hybrid {2/W} counts 2 toward mana value`; empty cost → mv 0, no pips; `{S}` counted as generic (documented simplification).
- `mulligan.test.ts`: `CR 903.6: the commander starts in the command zone and the library has 99 cards` (98 with partners); `CR 903.7: each player draws a hand of seven`; `CR 103.5: a mulligan shuffles the hand into the library and draws seven again`; `CR 103.5: after keeping, the player bottoms one card per counted mulligan`; `CR 103.5c: in multiplayer the first mulligan is free (nothing bottomed)`; `CR 103.5: no further mulligan once the opening hand would be zero cards` (maxMulligans clamped to 7 counted); policy tests: keep iff lands in the drawn seven ∈ [minLands, maxLands]; the last allowed attempt is always kept; bottoming takes lands while lands > `bottomLandsAbove`, then the highest-MV nonland, then lands; bottomed cards are at the library bottom in that order.
- `pnpm --filter @edh-lab/core test` and `pnpm check` green.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim && pnpm check
  notes:
- produces (types.ts): `ColourMask = number` (W 1, U 2, B 4, R 8, G 16, colourless mana C 32); `ManaCost { mv; generic; x; colourless; pips: number[] /* ColourMask per coloured or hybrid symbol */; twoBrid: number[]; phyrexian: number[] }`; `CardKind = "land" | "creature" | "permanent" | "spell"`; `CardProfile` (fields below); `CompiledDeck { profiles: CardProfile[]; library: Uint16Array /* 99 or 98 profile indices, basics repeated */; commanders: number[]; identity: ColourMask; combos: CompiledCombo[]; coverage: ProfileCoverage; warnings: string[] }` (plain data, structured-cloneable); `CompiledCombo { id: string; pieces: number[] /* profile indices */; win: "table" | "one" | null }`; `ProfileCoverage { modelled: number; textOnly: number; unmodelled: { oid: string; name: string; roles: string[] }[] }`; `MulliganRule { minLands: number; maxLands: number; maxMulligans: number; freeFirst: boolean; bottomLandsAbove: number }` default `{2, 5, 3, true, 3}`; `GoldfishOptions { games; seed; maxTurns /* default 10, 1..20 */; mulligan: MulliganRule; firstDraw: boolean /* default true, CR 103.8c */; opponents: 1 | 3 /* default 1 */; commanderRemovedOnTurns: number[] /* default [] */ }`; `GameRecord` (preallocated, reused: `mulligans; handSize; openingLands; landsInPlay: Uint8Array; manaAvailable: Uint8Array; manaSpent: Uint8Array; colours: Uint8Array /* mask per turn */; firstMissedDrop; cardsSeen; landsSeen /* by turn min(8, maxTurns) */; commanderTurn: Uint8Array /* per commander, 0 = never */; comboTurn; comboIndex /* -1 */; killTurn; killCause: 0 | 1 | 2 | 3 /* none, damage, commander damage, combo */; decked: boolean`); `createGameRecord(maxTurns, commanders): GameRecord`.
- `CardProfile { oid; name; kind: CardKind; cost: ManaCost; land?: { colours: ColourMask; amount: number; tapped: "never" | "always" | "unless"; fetch?: ColourMask }; mana?: { amount: number; colours: ColourMask; sick: boolean; once: boolean }; rampLands?: { battlefield: number; tapped: boolean; hand: number; types: ColourMask /* 0 = any basic */ }; draw?: { onCast: number; perTurn: number }; extraLandDrops?: number; tutor?: { filter: "any" | "creature" | "artifact" | "enchantment" | "instant" | "sorcery" | "land"; to: "hand" | "battlefield" | "top" }; power: number; haste: boolean; source: "text" | "model" | "none"; unmodelled: string[] }`. T-051 fills it; this card only declares it.
- produces (rng.ts): `interface Rng { next(): number /* [0,1) */; int(n: number): number /* 0..n-1 */ }`, `createRng(seed: number): Rng` (sfc32 seeded through splitmix32), `deriveSeed(seed: number, stream: number): number`, `shuffle(a: Uint16Array, rng: Rng, from?: number, to?: number): void` (Fisher–Yates).
- produces (cost.ts): `parseManaCost(mc: string): ManaCost`. produces (mulligan.ts): `DEFAULT_MULLIGAN: MulliganRule`, `openingHand(deck: CompiledDeck, rule: MulliganRule, rng: Rng, lib: Uint16Array, hand: Uint16Array): { handSize: number; mulligans: number; libraryTop: number; libraryEnd: number }` (in place: `lib` reshuffled, hand filled, bottomed cards moved to `lib[libraryEnd..]`). Only `kind === "land"` and `cost.mv` are read.
- fixtures.ts: `simCard(spec)` built on `mk` from `test/rank/fixtures/world.ts`, `landsAndFillers({ lands, fillerMv, colours })` → `CommanderDeckInput` with a commander; T-055/T-056 reuse it.
- `packages/core/src/index.ts`: add `export * from "./sim/index.ts";`.

### T-051 Core sim: card profiles (bounded effect model from Oracle text + roles)

phase: P3 · priority: 1 · deps: T-050 · model: opus/high · status: done (740c4fe via branch t/T-051b; opus reviewed 3 rounds (round 3 escalated to xhigh); fp rate <1% on sampled top-3000; adds land.otherLands/opponentsMin to types.ts)
paths: packages/core/src/sim/profile.ts, packages/core/src/sim/models.ts (seed only), packages/core/src/sim/index.ts (export line), packages/core/test/sim/profile.test.ts, packages/core/test/sim/fixtures/real-cards.json
goal: `profileCard` turns one `CompactCard` into a `CardProfile` from its Oracle text with an explicit, documented pattern list; Tagger roles never invent behaviour, they only mark roles the text model did not capture (`unmodelled`). Hand models (`HAND_MODELS`, filled by T-057) take precedence over text.
acceptance:

- Fixture `real-cards.json`: ~60 real cards extracted from `cards.json.gz` on `origin/data` (name, oid, mc, mv, type, text, pow, kw, ci, layout, faces); every assertion below uses them.
- Lands: `CR 305.6: a basic land taps for its colour` (Forest → G, never tapped); `CR 305.6: a land with basic land types taps for those colours` (Breeding Pool → G|U); `CR 614.1d: "This land enters tapped." is always tapped` (Golgari Guildgate); `"enters tapped unless" is tapped: "unless"` (Drowned Catacomb); Command Tower, Exotic Orchard and Fellwar Stone make any colour of the deck identity (goldfish assumption, commented); Ancient Tomb amount 2 colourless; Evolving Wilds → fetch any basic, tapped; Polluted Delta → fetch U|B, untapped; Thriving Grove → G plus one chosen identity colour, always tapped; MDFC with a land back face (`modal_dfc`) is a spell, not a land (documented).
- Mana: `CR 106.1b: Sol Ring adds two colourless` (amount 2, C, not sick); Arcane Signet any identity colour; Talisman of Dominance amount 1 U|B|C; `CR 302.6: Llanowar Elves is a summoning-sick mana source`; Birds of Paradise sick, any colour; Dark Ritual `once` BBB; `CR 111.10a: a spell that creates a Treasure is one mana of any colour, once`.
- Ramp spells: Cultivate → battlefield 1 tapped + hand 1, basic; Rampant Growth → battlefield 1 tapped; Three Visits → battlefield 1 untapped, Forest; Farseek → battlefield 1 tapped, W|U|B|R types.
- Draw: Harmonize onCast 3; Divination onCast 2; Phyrexian Arena perTurn 1; Rhystic Study → no draw from text, `unmodelled` contains "draw" (opponent-dependent; T-057 decides its model).
- Combat: power from `pow` (`*` → 0), `CR 702.10b: haste from keywords`; Swords to Plowshares → kind spell, `unmodelled: ["removal"]`.
- `profileCard` with a `HAND_MODELS` entry returns `source: "model"` and the model's fields override text fields.
- Coverage test: over the fixture, every card tagged `ramp`, `mana-rock` or `mana-dork` either has `land`, `mana` or `rampLands`, or lists `"ramp"` in `unmodelled`; never silently both missing.
- 30,000 profiles (fixture cards repeated) in < 300 ms.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/profile.test.ts && pnpm check
  notes:
- consumes: `CardProfile`, `ManaCost`, `ColourMask` from types.ts; `parseManaCost` (T-050); `cardRulesLines`, `stripReminderText`, `isLand`, `basicLandTypeColours` (card-helpers.ts); `landColours` (build/stats.ts) may be reused for colour logic.
- produces: `profileCard(card: CompactCard, identity: ColourMask, tags: readonly string[], models?: Readonly<Record<string, CardModel>>): CardProfile` (default models = `HAND_MODELS`); `type CardModel = Partial<Omit<CardProfile, "oid" | "name" | "cost" | "source">> & { note: string }` and `HAND_MODELS: Readonly<Record<string /* oid */, CardModel>>` in models.ts, seeded with 3 entries (Rhystic Study perTurn 1 "assumes one opponent declines to pay per turn", Smothering Tithe, Exploration extraLandDrops 1); `OUT_OF_SCOPE: readonly string[]` (the "Not modelled" list from the top of this file, one plain sentence each, for the UI); `MODELLED_ROLES` (tags whose behaviour the text model handles: ramp, mana-rock, mana-dork, draw, card-advantage, tutor) and the rest are flagged as unmodelled when present.
- Patterns live in one table with a comment per entry; reminder text stripped first; back faces of transform cards ignored (documented); DFC lands use the front face.

### T-052 Core sim: mana sources and payment solver

phase: P3 · priority: 1 · deps: T-050 · model: opus/high · status: done (4e16d21 via branch t/T-052b; opus reviewed 3 rounds (escalated to xhigh for round 3); pay(pool,cost,x,used,keep) keeps most colours, T-055 passes keep mask + life-first Phyrexian)
paths: packages/core/src/sim/mana.ts, packages/core/src/sim/index.ts (export line), packages/core/test/sim/mana.test.ts
goal: Decide fast whether a set of untapped sources can pay a `ManaCost` (coloured pips, hybrid, two-brid, Phyrexian, `{C}`, generic, X) and pay it choosing sources that keep the most flexibility; report the most mana available and which identity colours can be produced.
acceptance:

- `CR 202.1a: coloured symbols must be paid with mana of that colour` ({G}{G} not payable by G + U sources); `CR 107.4e: a hybrid pip is paid by either colour`; `CR 107.4e: {2/W} paid with two generic when no white source`; `CR 107.4f: a Phyrexian pip is paid with its colour or 2 life when no source` (life returned in the result); `CR 107.4c: {C} needs a colourless-producing source`; `CR 107.4b: generic paid by any mana`; `CR 107.3a: X spells pay the largest X the remaining mana allows when asked`.
- Flexible-choice tests: with sources {G}, {G or U}, cost {G} pays with the mono-G source; a 2-mana rock is used for generic before splitting dual lands; sources producing 2 (Sol Ring, Ancient Tomb) cannot split across colours they do not make.
- `canPay` agrees with a brute-force reference (enumerate every assignment) on 5,000 random (sources ≤ 8, cost ≤ 6 symbols) cases.
- 1,000,000 `canPay` calls on 8 sources in < 500 ms in Node.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/mana.test.ts && pnpm check
  notes:
- consumes: `ManaCost`, `ColourMask` (types.ts).
- produces: `ManaPool` (struct-of-arrays over untapped sources: `colours: Uint8Array; amount: Uint8Array; count: number`), `createManaPool(capacity: number): ManaPool`, `canPay(pool: ManaPool, cost: ManaCost, x?: number): boolean`, `pay(pool: ManaPool, cost: ManaCost, x: number, used: Uint8Array): { ok: boolean; life: number }` (marks sources used), `maxX(pool, cost): number`, `totalMana(pool): number`, `producibleColours(pool): ColourMask`.
- Algorithm: most-constrained pip first (fewest matching sources), then generic from least flexible sources; brute force only in the test. No allocation per call.

### T-053 Core sim: exact maths reference (hypergeometric, colours, London mulligan, land drops)

phase: P3 · priority: 1 · deps: none · model: opus/high · status: done (1e6d930; opus reviewed APPROVE, maths independently verified vs engine; NOTE keepAttempt[3] = (1-q)^3 = 0.007552 (engine reading: last attempt always keeps; card text 0.006070 is stale), counted has 3 entries, maxMulligans counts all mulligans incl. the free one)
paths: packages/core/src/sim/exact.ts, packages/core/test/sim/exact.test.ts
goal: The referee for the gate: exact probabilities (no sampling) for opening hands, mulligan outcomes under the T-050 policy, lands seen and land drops by turn, and colour coverage, for a 99-card library.
acceptance:

- Pinned values (N = 99 library, K = 37 lands, 6 decimals): hypergeometric pmf for 7 cards = 0.033035, 0.152788, 0.289493, 0.291156, 0.167785, 0.055369, 0.009682, 0.000692 (k = 0..7); P(2 ≤ lands ≤ 5 in 7) = 0.803803; P(≥ 3 lands in 10 cards) = 0.800380; P(≥ 4 lands in 11) = 0.648804; P(≥ 1 of 18 sources in 9) = 0.849288; colour coverage with 12 G-only, 12 U-only, 6 G/U duals, 69 others: P(≥ 1 G source and ≥ 1 U source in 10) = 0.780686.
- Mulligan chain (rule `{2, 5, 3, true, 3}`, K = 37): P(keep on attempt i) = q(1 − q)^i for i = 0..3 → 0.803803, 0.157704, 0.030941, 0.006070, last attempt absorbs the remainder; the distributions sum to 1 within 1e-12; `CR 103.5c: the free first mulligan bottoms nothing` (final hand size 7 after attempt 1).
- `pOnCurveLandDrops` (land drop every turn 1..t) equals a brute-force enumeration over all library orders for a 12-card toy deck (4 lands, hand 3, t ≤ 4), and is monotone non-increasing in t; `CR 103.8a` and `CR 103.8c` titled tests show `firstDraw: false` vs `true` differ exactly by one card seen on turn 1.
- Every function returns probabilities in [0, 1] and is exact to 1e-12 against BigInt-rational evaluation for the pinned cases.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/exact.test.ts && pnpm check
  notes:
- No deps on purpose: declare `ExactMulliganRule` locally with the same field names as T-050's `MulliganRule` so either is assignable. Export from `sim/index.ts` is added by whichever of T-050/T-053 merges second (orchestrator: tell the second builder).
- produces: `hypergeometricPmf(N, K, n, k): number`, `atLeast(N, K, n, k): number`; `pColoursCovered(N: number, groups: readonly { mask: number; count: number }[], n: number, required: number): number` (multivariate; groups ≤ 6); `mulliganOutcome(N, K, rule, handSize = 7): { keepAttempt: number[]; counted: number[]; finalLands: number[][] /* [finalHandSize][lands] */ }`; `pLandsSeenAtLeast(N, K, rule, turn, k, firstDraw): number` (cards seen = kept hand + draws; bottomed cards unreachable, so the draw pool is the 99 minus the 7 last drawn with K − L₇ lands); `pOnCurveLandDrops(N, K, rule, turn, firstDraw): number` (Markov DP over lands in hand); `pLandsPlayedAtLeast(N, K, rule, turn, k, firstDraw): number` (one drop per turn, CR 305.2).
- Use log-space or multiplicative doubles; BigInt only in tests.

### T-054 Core sim: results model (accumulator, merge, report)

phase: P3 · priority: 2 · deps: T-050 · model: sonnet/medium · status: done (7167839; sonnet reviewed APPROVE; keep7 = mulligans===0 (UI copy in T-059: opening seven kept as drawn); also landed fixture follow-ups from T-050 review)
paths: packages/core/src/sim/report.ts, packages/core/src/sim/index.ts (export line), packages/core/test/sim/report.test.ts
goal: Fold `GameRecord`s into a mergeable, structured-cloneable `Accumulator` and turn it into a `GoldfishReport`: mulligans, mana consistency, curve-out, commander turn distribution, combo turn, kill turn, each probability with a 95% Wilson interval.
acceptance:

- `mergeAccumulators` is associative and commutative: folding 10,000 synthetic records in one accumulator equals folding them in 7 random chunks and merging (deep equal).
- Wilson interval (z = 1.96) matches reference values: p̂ = 0.5, n = 100 → [0.4038, 0.5962]; p̂ = 0, n = 40 → [0, 0.0876] (4 decimals).
- Definitions pinned by tests on hand-made records: on-curve lands at turn t = land drop every turn 1..t; curve-out = spent ≥ t mana on each of turns 2, 3, 4 (false when maxTurns < 4); flood = lands ≥ 60% of cards seen by turn min(8, maxTurns); all-colours[t] = every identity colour producible at end of turn t (colourless identity → always true); commander/combo/kill `byTurn` are cumulative (CDF) and `median` is null when under 50% by maxTurns.
- `structuredClone(acc)` round-trips; JSON size of an accumulator for maxTurns 20, 2 commanders < 20 KB.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/report.test.ts && pnpm check
  notes:
- consumes: `GameRecord`, `CompiledDeck` (combo ids, identity, commanders count) from types.ts.
- produces: `Accumulator` (plain arrays of counts, per turn; no Maps), `createAccumulator(deck: Pick<CompiledDeck, "identity" | "commanders" | "combos">, maxTurns: number): Accumulator`, `addGame(acc, rec: GameRecord): void`, `mergeAccumulators(a, b): Accumulator` (pure), `toReport(acc): GoldfishReport`, `Estimate { p: number; lo: number; hi: number }`, `GoldfishReport { games; maxTurns; mulligan: { keep7: Estimate; mean: number; shares: number[] }; lands: { onCurve: Estimate[]; meanInPlay: number[]; openingShares: number[] }; mana: { meanAvailable: number[]; meanSpent: number[]; allColours: Estimate[] }; curveOut: Estimate; flood: Estimate; commander: { byTurn: Estimate[][]; median: (number | null)[]; never: Estimate[] }; combo: { byTurn: Estimate[]; median: number | null; top: { id: string; share: number }[]; considered: number } | null; kill: { byTurn: Estimate[]; median: number | null; causes: { damage: number; commander: number; combo: number } }; decked: Estimate }`.

### T-055 Core sim: game engine and `runGoldfish`

phase: P3 · priority: 1 · deps: T-050, T-051, T-052, T-054 · model: opus/high · status: done (8ef0918 via t/T-055; opus reviewed 2 rounds APPROVE; ~33k games/s; adds optional land.types/land.basic to types.ts and one OUT_OF_SCOPE line in profile.ts; follow-ups: tutor type mask, Treasure spells as rituals, skipped cards not reconsidered, draw spells can deck)
paths: packages/core/src/sim/compile.ts, packages/core/src/sim/engine.ts, packages/core/src/sim/run.ts, packages/core/src/sim/bench.ts, packages/core/src/sim/index.ts (export lines), packages/core/test/sim/engine.test.ts, packages/core/test/sim/compile.test.ts, packages/core/test/sim/perf.test.ts
goal: Compile a Commander deck (with roles and Spellbook combos) once, then play seeded goldfish games turn by turn with a documented greedy policy, filling a `GameRecord` per game; `runGoldfish` runs a batch in-thread and returns an accumulator.
acceptance:

- compile: `compileDeck runs a 93-card deck and reports a size warning`; combos kept only when every piece's oid is in the deck (commander pieces must be a commander); combos with a piece in zone G, E, L or C are dropped and counted in a warning; `win` = "table" for results matching `/win the game|each opponent loses|^(near-)?infinite (combat )?(damage|lifeloss)$/i`, "one" for `target opponent|one opponent|target player`, else null; `coverage` lists cards with non-empty `unmodelled`.
- Turn structure (titles cite CR): `CR 502.3: permanents untap at the start of each turn`; `CR 103.8c: no player skips the first draw in multiplayer` and `CR 103.8a: with firstDraw false the first draw step is skipped`; `CR 504.1: one card drawn in the draw step`; `CR 305.2: one land per turn` (and `extraLandDrops` raises it); `CR 614.1d: a tapped land gives no mana the turn it enters`; `CR 302.6: a mana creature cannot tap for mana the turn it enters`; `CR 702.10c: unless it has haste`; `CR 903.8: the commander costs {2} more for each previous cast from the command zone` (via `commanderRemovedOnTurns`); `CR 903.9a: a removed commander returns to the command zone`; `CR 903.8: each partner has its own commander tax`; `CR 514.1: discard down to seven in cleanup`; `CR 704.5b: drawing from an empty library ends the game, recorded as decked`; `CR 103.4c: the opponent starts at 40 life`; `CR 704.5a: the kill turn is the turn the opponent reaches 0 life`; `CR 903.10a: 21 combat damage from one commander is a kill`; `CR 508.1a: creatures attack only if they have haste or were controlled since the turn began`.
- Policy tests: plays a land that adds a missing identity colour first; plays a tapped land on a turn its mana is not needed; casts the commander as soon as castable; casts ramp before other spells of equal cost; then spends the most mana possible (highest MV first); rituals only when they enable a spell this turn; fetch lands search the library (thinning it) and keep the fetched land's tapped state; `rampLands` takes basics of the right types from the library; tutors take a missing combo piece first; a combo counts as assembled at end of turn when every piece is on the battlefield or in hand with enough unspent mana to cast the rest.
- Determinism: same seed → identical accumulator; `runGoldfish` of 4 × 2,500 games with `deriveSeed` batches equals 1 × 10,000 games with the same batch layout.
- `perf.test.ts`: `syntheticBenchDeck()` 10 turns ≥ 1,000 games/s single thread in Node (log the actual rate; warm-up first).
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim && pnpm check
  notes:
- consumes: `profileCard`, `HAND_MODELS` (T-051); `ManaPool`, `canPay`, `pay`, `maxX` (T-052); `openingHand`, `createRng`, `deriveSeed`, `shuffle`, types (T-050); `createAccumulator`, `addGame` (T-054); `CommanderDeckInput` (deck.ts), `RolesInput`, `ComboInput` (rank/types.ts). The Spellbook `zone` field is on the data but not on `ComboPieceInput`: read it as `(piece as { zone?: string }).zone` behind a typed helper.
- produces: `SimData { roles?: RolesInput; combos?: readonly ComboInput[]; models?: Readonly<Record<string, CardModel>> }`; `compileDeck(input: CommanderDeckInput, data?: SimData): CompiledDeck`; `playGame(deck: CompiledDeck, opts: GoldfishOptions, rng: Rng, state: GameState, out: GameRecord): void`; `createGameState(deck, opts): GameState` (preallocated buffers); `resolveOptions(partial: Partial<GoldfishOptions>): GoldfishOptions` (clamps maxTurns 1..20, games ≥ 1); `BATCH_SIZE = 2000`; `runBatch(deck: CompiledDeck, opts: GoldfishOptions, batchIndex: number, games: number): Accumulator` (seed = `deriveSeed(opts.seed, batchIndex)`); `runGoldfish(deck: CompiledDeck, opts: GoldfishOptions): Accumulator`; `syntheticBenchDeck(): CommanderDeckInput` (bench.ts: hand-made 100 cards in Scryfall shape: 36 lands incl. basics, duals, 3 tapped, 2 fetches; 10 rocks/dorks; 6 ramp spells; 8 draw; 30 creatures with power; one 2-card win combo with a `ComboInput`, exported as `syntheticBenchCombos()`).
- Opponents: `opponents: 3` needs 120 total damage for a damage kill; commander damage counts toward one opponent; "one"-kill combos end the game only when `opponents` is 1.
- Conventions from the T-051/T-052 reviews (the engine MUST follow): `tapped: "unless"` always carries exactly one of `land.otherLands` ([min,max], 99 = no upper bound: untapped iff the count of OTHER lands you control as it enters is within range; the 1st land has 0 others) or `land.opponentsMin` (untapped iff `opts.opponents >= opponentsMin`); `never`/`always` carry neither; read the profile.ts header "Conventions the engine relies on" for the full list; `land.fetch` 0 = any basic land card, otherwise a basic-land-type mask (any land with those types incl. duals); a fetch land has colours 0 / amount 0 and `land.tapped` is the FETCHED land's state; `mana.sick` applies to ANY nonland mana source (Smothering Tithe, enters-tapped rocks), haste already folded in; `tapped: "unless"` needs one stated assumption (define it, document it); "any colour" is resolved against the deck identity at compile time (WUBRG in a colourless deck); a nonland card with an empty `mc` is never cast (CR 118.6); `pay` mutates the pool and reuses its result object; Phyrexian symbols: precompile a cost copy with an empty `phyrexian` list and add 2 life per symbol (life-first is the goldfish default); `pay` has an optional keep mask (identity colours, plus MANA.C only if the deck has {C} symbols); commander tax needs precompiled cost variants or an extra-generic argument; a source mask with amount n lets a cost like {R}{G} be paid RR (T-052 data-model limit, state it in OUT_OF_SCOPE).

### T-056 Core sim: statistical validation against exact maths (gate test)

phase: P3 · priority: 1 · deps: T-053, T-055 · model: opus/high · status: done (a4297e8 via t/T-056; opus APPROVE; 62 checks pass at 1M games, max |delta| 0.0011, max 2.63 SE)
paths: packages/core/test/sim/validation.test.ts, scripts/gate/goldfish-validate.mjs
goal: Prove the engine's sampling matches exact maths within the gate tolerance on decks where the exact answer is known, and keep that proof in the test suite.
acceptance:

- Scenario A (37 Forests, 62 uncastable fillers of MV 20, commander `{2}{G}{G}`, default mulligan rule, firstDraw true), 100,000 games, seed 1: mulligan-attempt shares (0..3), opening-land shares (0..7), on-curve land drops t = 1..8, commander cast by turn t = 4..10 vs `pLandsPlayedAtLeast(…, k = 4)`; every |sim − exact| ≤ 0.01 and ≤ 4.5 standard errors.
- Scenario B (40 basics, no mulligans: `maxMulligans 0, freeFirst false`, firstDraw false, CR 103.8a): P(≥ k lands seen by turn t) for k = 2..6, t = 1..6 vs `pLandsSeenAtLeast`; same tolerances.
- Scenario C (12 Forest, 12 Island, 6 untapped G/U duals, 69 fillers, no mulligans): all-colours at turns 2..6 vs `pColoursCovered` on cards seen (the land policy plays a missing colour first, so lands played cover what was seen from turn 2); same tolerances.
- Titles cite CR where a rule is what is being checked (`CR 103.5c: …`, `CR 305.2: …`, `CR 103.8a: …`).
- Whole file < 60 s on a laptop; `GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs` runs the same scenarios with 1M games and prints a table (check, exact, sim, delta, SE) for docs/gate-p3.md.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/validation.test.ts && node scripts/gate/goldfish-validate.mjs
  notes:
- consumes: `exact.ts` (T-053), `compileDeck`, `runGoldfish`, `resolveOptions`, `toReport` (T-055/T-054), `landsAndFillers` (T-050 fixtures).
- If a check fails, the fix goes into the engine (new card if outside this card's paths); never widen the tolerance. The 4.5 SE guard catches small systematic bias the 1-point gate would hide.
- The script runs the TS sources with `node --experimental-strip-types` (Node 22) or `pnpm exec vite-node`; pick whichever the repo already uses in scripts/gate.

### T-057 Core sim: hand models for the top ~300 cards

phase: P3 · priority: 2 · deps: T-051 · model: sonnet/medium · status: done (e146c54 via t/T-057; opus reviewed 2 rounds APPROVE; 60 models; follow-ups for profile.ts: narrow model ANY to deck identity, note-only models should keep text source+flags)
paths: packages/core/src/sim/models.ts, packages/core/test/sim/models.test.ts, scripts/sim/top-cards.mjs
goal: Fill `HAND_MODELS` for the most played nonland cards whose Oracle-text profile is wrong or empty (Rhystic Study, Smothering Tithe, Mana Vault, Dockside Extortionist, Esper Sentinel, Exploration, Azusa, Oracle of Mul Daya, Sylvan Library, Mystic Remora, Ancient Tomb-style lands, MDFC lands …), each with a one-line goldfish assumption.
acceptance:

- `models.test.ts`: every hand model with a `land` field obeys the contract (`tapped: "unless"` iff exactly one of `otherLands` / `opponentsMin`; range valid; structuredClone-safe).

- `node scripts/sim/top-cards.mjs` (reads `origin/data` cards.json.gz + roles.json) lists the top 300 cards by EDHREC `rank` with their text profile and `unmodelled` roles; its output summary is pasted in the PR/report.
- After this card: of the top 300 by rank, every card tagged ramp/mana-rock/mana-dork/draw/card-advantage has `source` "text" or "model" with a non-empty mana/land/rampLands/draw/extraLandDrops field, or an explicit `{ note: "not modelled: <why>" }` entry. Asserted by an env-gated test (`EDH_CARDS_JSON` + `EDH_ROLES_JSON`, skipped without them, as in scripts/gate/run-reference.mjs).
- Hermetic tests: every key is a UUID-shaped oid; every entry has a non-empty `note`; no model sets fields outside `CardModel`; a model-overridden card in `real-cards.json` (T-051 fixture) profiles with `source: "model"`.
- Env-gated test: every model key resolves to a card in the data branch and the name in the trailing comment matches.
  commands: pnpm --filter @edh-lab/core exec vitest run test/sim/models.test.ts && node scripts/sim/top-cards.mjs && pnpm check
  notes:
- consumes: `CardModel`, `HAND_MODELS` seed, `profileCard` (T-051). Keys are oracle ids with `// Card Name` comments.
- Goldfish assumptions must be stated plainly (e.g. "Rhystic Study: one card per turn, assumes one opponent declines to pay"). Keep models inside `CardModel`'s fields; anything needing a new field is listed as not modelled, not hacked in.
- Review: opus/high (card fidelity), per ORCHESTRATOR §5 "rules fidelity".

### T-058 Web: goldfish worker pool, batching and throughput benchmark

phase: P3 · priority: 1 · deps: T-055 · model: sonnet/medium · status: done (9fb2851 via t/T-058; sonnet APPROVE; ~7.5M games/min on 12 cores; nits: dispose runner on bench unmount, share worker/fallback batch handler, throttle live region)
paths: apps/web/src/lib/goldfish/protocol.ts, apps/web/src/lib/goldfish/sim.worker.ts, apps/web/src/lib/goldfish/runner.ts, apps/web/src/lib/goldfish/runner.test.ts, apps/web/src/routes/lab/bench/+page.svelte, apps/web/e2e/goldfish-bench.spec.ts
goal: Run goldfish batches in a pool of module Web Workers (size `max(1, min(8, hardwareConcurrency − 1))`), stream progress, merge accumulators, support cancel, fall back to in-thread batches without Worker; a hidden `/lab/bench` route measures games/min on `syntheticBenchDeck()`.
acceptance:

- `runner.test.ts` (vitest, fake worker that calls `runBatch` in-thread): the merged result for 20,000 games is identical with pool size 1, 3 and 8 (same seed); progress events are monotone and end at `games`; `cancel discards in-flight batches (run id check)`; a worker error rejects the run with a message naming the batch and terminates the pool.
- `goldfish-bench.spec.ts` (Playwright, built app): `/lab/bench` runs 100,000 games of the bench deck at 10 turns and shows games/min; the test logs the number and asserts ≥ 100,000 games/min (CI runner; locally log only if `CI` is unset and the machine has < 4 cores).
- Initial JS of the site unchanged: the worker and core sim code load only on `/lab/*` goldfish routes (check `pnpm build` output sizes in the report).
  commands: pnpm --filter web test && pnpm --filter web build && PW_CHANNEL=chrome pnpm --filter web e2e -- goldfish-bench && pnpm check
  notes:
- consumes: `compileDeck`, `resolveOptions`, `runBatch`, `BATCH_SIZE`, `mergeAccumulators`, `createAccumulator`, `syntheticBenchDeck`, `syntheticBenchCombos` (T-055/T-054).
- produces: `protocol.ts` message types (`{ type: "run"; runId; deck: CompiledDeck; opts: GoldfishOptions; batchIndex; games }` → `{ type: "done"; runId; batchIndex; acc: Accumulator; ms }` | `{ type: "error"; runId; batchIndex; message }`); `createGoldfishRunner(opts?: { poolSize?: number; workerFactory?: () => Worker }): GoldfishRunner`; `GoldfishRunner.run(deck: CompiledDeck, opts: GoldfishOptions, onProgress: (p: { games: number; total: number; gamesPerMin: number; partial: Accumulator }) => void): Promise<Accumulator>`; `.cancel(): void`; `.dispose(): void`.
- Worker created as in `lib/data/worker-parser.ts`: `new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" })`. Workers are reused across runs; the compiled deck is posted once per run per worker (cache by runId), not per batch.
- `/lab/bench` is not in the nav and not in the CI screenshot routes.

### T-059 Web: goldfish page (F7 UI)

phase: P3 · priority: 2 · deps: T-058, T-057, T-044 · model: sonnet/medium + visual review · status: done (b3e8e49 via t/T-059; sonnet reviewed 2 rounds; visual avg ~8.4 min 7; e2e 32/32; nits: DeckView link has no ?deck= id (needs DeckBuilder change), fixture deck only 43 cards)
paths: apps/web/src/routes/lab/goldfish/**, apps/web/src/routes/lab/+page.svelte, apps/web/src/lib/goldfish/GoldfishLab.svelte, apps/web/src/lib/goldfish/Charts.svelte, apps/web/src/lib/goldfish/deck-source.ts, apps/web/src/lib/goldfish/goldfish.test.ts, apps/web/src/lib/deckbuild/DeckView.svelte (one "Goldfish this deck" link), apps/web/e2e/goldfish.spec.ts, scripts/ci/lib.mjs (add route `{ name: "goldfish", path: "/lab/goldfish/" }`)
goal: `/lab/goldfish`: pick a saved deck (Dexie `DeckStore`) or paste a list (deckcheck parser), set games (1k–1M, default 100k), max turns, mulligan rule, first-draw and opponents, seed; run with live progress and games/min; show results with Observable Plot charts and plain-language headlines; list what the simulator does not model and which cards in this deck are not modelled.
acceptance:

- Unit (`goldfish.test.ts`): `deck-source.ts` maps a `SavedDeck` and a pasted list to `CommanderDeckInput` (unmatched names listed, never dropped silently); options form clamps values; a report → view-model mapping produces the headline sentences (e.g. "Commander out by turn 4 in 62% of games").
- Results show: mulligan shares and keep-7 rate; lands in play by turn and on-curve land drops; mean mana available/spent by turn; all-colours by turn; curve-out; commander-turn CDF (one line per partner); combo-turn CDF with the top combos named (only when the deck has combos); kill-turn CDF with causes; decked rate; every probability with its 95% interval on hover/focus; `OUT_OF_SCOPE` list and the deck's unmodelled cards in a collapsible panel.
- e2e (fixtures): paste a fixture list → run 5,000 games → charts and headlines render; reload with `?deck=<savedId>` restores the saved deck; cancel stops the run; empty state when no deck and no card data (DataGate).
- Screenshots 390/768/1440 × dark/light of the empty and results states; visual review avg ≥ 8, none < 7; axe no serious/critical; Lighthouse perf ≥ 90, a11y ≥ 95; initial JS < 250 KB gz (Plot and the runner lazy-loaded).
  commands: pnpm --filter web test && PW_CHANNEL=chrome pnpm --filter web e2e -- goldfish && pnpm check && pnpm build
  notes:
- consumes: `createGoldfishRunner` (T-058), `compileDeck`, `resolveOptions`, `toReport`, `OUT_OF_SCOPE`, `GoldfishReport` (core); `cardData` store, `DataGate`, `DeckStore` (lib/deckbuild/store.ts), `checkDeckText` (lib/deckcheck/check.ts); combos + roles via `loadFeeds` (lib/commanders/feeds.ts), and on a `FeedError` run without them and say so ("Combos not loaded: combo turn not shown").
- Charts follow the existing `lib/deckbuild/Charts.svelte` style; use the design-system components (Panel, Stat, Chip, Banner, Button, Field). Copy: short, plain, sentence case.
- `/lab` becomes a hub: a card linking to Goldfish (Forge and matchups "coming later" without dead links).
- `lib/deckbuild/DeckView.svelte` is shared with T-046/T-049: only add the link; if either is in flight, dispatch this card after it merges.

### T-060 Gate P3 verification (F7)

phase: P3 · priority: 1 · deps: T-056, T-058, T-059 · model: sonnet/medium · status: done (39457f9 + row 4 filled 2026-12-05: Gate P3 PASS locally; row 2 CI number pending push)
paths: docs/gate-p3.md, scripts/gate/goldfish-bench.mjs
goal: Verify the F7 done-when checks with evidence, in the format of docs/gate-p1.md.
acceptance:

- docs/gate-p3.md has a table (Feature · check · evidence · result) with: (1) maths within 1%: output of `GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs` (every row, max |delta|, max delta in SE) plus the `validation.test.ts` run; (2) ≥ 100k games/min in browser: the `goldfish-bench.spec.ts` number from the latest CI run (job log link) and one local run, with pool size and CPU; (3) one real deck: `scripts/gate/goldfish-bench.mjs` compiles a deck auto-built by `buildDeck` for a top-10 commander on `origin/data` and reports single-thread games/s, profile coverage (modelled / text-only / unmodelled counts) and the report headlines.
- Gaps section: anything not modelled that visibly skews results for that deck, each with a follow-up task id suggestion.
- All rows PASS, or the gate is marked failed with the blocking task listed.
  commands: pnpm check && pnpm test && pnpm build && node scripts/gate/goldfish-validate.mjs && node scripts/gate/goldfish-bench.mjs
  notes: Gate passed → orchestrator writes Phase 4 cards (ORCHESTRATOR §2). Real card data: `git fetch origin data --depth 1`.

### Phase 3 follow-ups (backlog, no cards yet; ids are placeholders, see docs/gate-p3.md Gaps)

phase: P3 · priority: 3 · status: backlog

- Engine: tutor card-type mask (artifact creatures vs artifact tutors); Treasure-making spells create single-use mana permanents (not rituals); re-check skipped cards later in the same main phase; draw spells should not be cast with a nearly empty library; model Y'shtola-style commander triggers (needs new CardModel fields).
- Profile/models: narrow hand-model "any colour" to deck identity; note-only models keep text source + flags; model draw cards (14 of 34 unmodelled in the bench deck).
- Web: bench page disposes runner on unmount; share batch handler between worker and inline fallback; throttle progress live region.

## Phase 4 — Forge gauntlet, matchups, replay (F9–F11). Gate: >= 2,000 games/night free in Actions; calibration vs goldfish in tolerance

Forge only runs in GitHub Actions (Java 17 is on the local machine, so a builder MAY try Forge locally; Maven is not installed). Locally the harness code, parsers, schedulers and UI are tested against fixtures; real Forge output is captured once by T-070 and committed as fixtures. Push is blocked until the owner fixes the gh account, so workflow runs (T-074) are verified after the push (Gate P4, T-082). Pod/archetype deck input reuses `Gauntlet` from `packages/core/src/pod/gauntlet.ts` (T-047). Card identity stays the Scryfall `oracle_id`; Forge sees card names, so the `.dck` writer maps oid to the Forge name.

### T-070 Forge-runner: package, `.dck` writer, Forge install and one real game (spike)

phase: P4 · priority: 1 · deps: none · model: opus/high · status: done (990ffff via t/T-070; real Forge 2.0.16 fixtures; opus review APPROVE; nits moved to T-071/T-074 notes)
paths: packages/forge-runner/** (new package `@edh-lab/forge-runner`: package.json, tsconfig.json, src/**, test/**, fixtures/**, forge-version.json, README.md), pnpm-lock.yaml, scripts/forge/** (install, run and fixture-deck scripts), docs/forge-notes.md, .gitignore (install dir only)
goal: Create the package and prove the harness against real Forge: write Commander `.dck` files from our deck model, install a pinned Forge, run one 4-player Commander game headless and capture its real output as fixtures for the parser (T-071). Document exactly what works.
acceptance:

- `src/dck.ts`: `writeDck(deck: DckDeck): string` where `DckDeck = { name: string; commanders: string[]; companion?: string; cards: { name: string; qty: number; set?: string }[] }` emits Forge's Commander format (`[metadata]`, `[Commander]`, `[Main]` sections, `qty Name|SET` lines). `forgeName(card: CompactCard): string` maps our names to Forge's (double-faced and split cards as Forge's card scripts expect; verified against the installed Forge). Tests in `dck.test.ts`: golden file for a 100-card fixture deck, a partner pair, a DFC, a split card, a card with comma/apostrophe, qty > 1 for basics, lines without a set have no `|`.
- `scripts/forge/install.mjs <dir>`: downloads a pinned Forge (version/commit and sha256 recorded in `packages/forge-runner/forge-version.json`), extracts it into `<dir>`, verifies the jar exists. Prefers the official release asset; if none runs headless, document and implement the Maven build instead (`mvn -pl forge-gui-desktop -am package -DskipTests`; Actions installs Maven, do not require it locally).
- `scripts/forge/run-game.mjs --decks a.dck b.dck c.dck d.dck --out <file>`: runs `java -Xmx2g -jar <forge jar> sim -d ... -f Commander -n 1 -c 300 -q` (flags confirmed against `sim --help` of the pinned version; find the flag that gives the per-turn game log) from the right working directory, headless (`-Djava.awt.headless=true`, xvfb only if needed), with a wall-clock timeout; exit code, stdout and stderr captured.
- `fixtures/real/`: stdout of >= 3 real games (one quiet, one verbose, one that ended by timeout or draw if reproducible) plus the 4 `.dck` files used, each < 500 KB. `docs/forge-notes.md` records the exact command line, version, working-dir requirements, how winner/turn/seat are printed, how commander damage and loss reasons appear, memory and time per game (games/min on this machine), and what Forge does with a card name it does not know.
- If Forge cannot be run locally (no network to GitHub releases, Java problems), say so in `docs/forge-notes.md`, hand-write fixtures from Forge's documented output format, mark them `synthetic: true` in `fixtures/README.md`, and list what T-074/T-082 must verify in Actions. Still deliver the writer and scripts.
  commands: pnpm install && pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/forge-runner typecheck && pnpm check && node scripts/forge/install.mjs D:/Temp/forge && node scripts/forge/run-game.mjs --help
  notes:
- CLAUDE.md: `packages/forge-runner` = deck to Forge `.dck`, run Forge headless, parse logs (Actions only). Keep it pure ESM TS like `packages/data` (tsx, vitest, `@edh-lab/core` workspace dep). No Forge binaries, jars or card scripts in git (install dir ignored; fixtures only).
- Forge `sim` mode options (verify with `sim --help`): `-d` decks, `-f` format, `-n` games, `-c` clock seconds, `-q` quiet, `-m` match size, `-D` decks dir; Commander needs 3-4 decks.
- Fixture decks: 4 auto-built decks from `origin/data` (`git fetch origin data --depth 1`, `cards.json.gz`) via `buildDeck`; keep the generator as `scripts/forge/make-fixture-decks.mjs`.
- Card names can differ between Scryfall and Forge; expose `unknownToForge(...)` (parse of Forge's unknown-card message) so T-071/T-074 can report them. Document the check used.

### T-071 Forge-runner: game log parser (result, turns, seats, per-game events)

phase: P4 · priority: 1 · deps: T-070 · model: opus/high · status: done (642b7ab via t/T-071; opus review 2 rounds APPROVE; real-fixture parser, GameEvent.id, firstSeat; seat = active player for damage/death events, see docs/forge-notes.md)
paths: packages/forge-runner/src/parse/**, packages/forge-runner/test/parse/**, packages/forge-runner/fixtures/**, packages/forge-runner/src/index.ts
goal: Turn Forge sim stdout into structured results: `GameResult` (seats, winner or draw/timeout, turn count, end reason) and, from verbose logs, a compact event list that goldfish calibration (T-075) and replay (T-080) use.
acceptance:

- `parseSimOutput(text: string): { games: GameResult[]; unknownCards: string[]; warnings: string[] }`; `GameResult = { index: number; seats: string[]; winner: number | null; turns: number; endReason: "life" | "commander" | "poison" | "decked" | "concede" | "timeout" | "draw" | "unknown"; lossReasons: (string | null)[]; ms?: number }`.
- `parseGameLog(text: string): GameEvent[]` with `GameEvent = { turn: number; seat: number; phase?: string; kind: "land" | "cast" | "resolve" | "attack" | "damage" | "lifeChange" | "death" | "draw" | "commanderCast" | "mulligan" | "other"; card?: string; amount?: number; text: string }`. Unparsed lines are kept as `kind: "other"` with their text (never dropped).
- Tests against every real/synthetic fixture from T-070: exact expected JSON (golden files) plus property tests: games.length equals `-n`, every winner index is a valid seat, per-seat turn counts are monotone, a truncated log yields a warning and `endReason: "unknown"` and never throws.
- `pnpm --filter @edh-lab/forge-runner parse <file>` prints the summary (used by the Actions step).
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/forge-runner typecheck && pnpm check
  notes: Reviewer checks each regex against raw fixture lines, not the builder's description. Fixtures are REAL Forge 2.0.16 output (T-070); read docs/forge-notes.md first. Real-output facts the parser MUST honour: a clock stop prints `Stopping slow match as draw` before that game's block and Forge then still names a "winner" (every survivor "has won because all opponents have lost"), so count it as `timeout`, never a win; `Game Outcome: Turn N` is ceil(T/2), not the turn count, so count `Turn: Turn T (...)` lines; `Match Result` is a running total; each game's log is one block printed after the game ends; seats are `Ai(N)-<deck Name=>` in deck order, first player random; unknown cards appear on stderr as `An unsupported card was requested: "<name>" from "<set|null>".` (twice per card); CRLF/LF mix on Windows. More from T-070's review (verify against the fixtures and extend docs/forge-notes.md): log entries can span several lines including blank lines (e.g. `Resolve Stack` with bullet lines), so never split entries or games on blank lines; `Add To Stack` has three verbs (`cast`, `triggered`, `activated`); `Damage` lines occur with no qualifier (`deals N damage`) as well as `combat`/`non-combat`; commander damage is not marked in `Damage` lines, only via the source being a commander and the final "damage from generals" loss line; the `ceil(T/2)` rule rests on only 2 verbose games; stderr carries card-script warnings (e.g. `SVar 'Double' not found`) that are not errors. Poison/decking/concede loss text was never observed (from Forge's language file only): parse leniently, `endReason: "unknown"` plus a warning.

### T-072 Core: gauntlet scheduler and win-rate statistics

phase: P4 · priority: 1 · deps: none · model: opus/high · status: done (5d89e5a via t/T-072; opus review 2 rounds APPROVE; stats type exported at root as GauntletDeckStats; round-robin pair spread <= 2 equal games, <= 3 otherwise)
paths: packages/core/src/gauntlet/** (new: schedule.ts, stats.ts, types.ts, index.ts, tests), packages/core/src/index.ts (one export line)
goal: Pure TS planning and statistics for Forge runs: which 4-player pods to play, seat rotation, seeds, and win rates with 95% intervals that stay honest in 4-player games.
acceptance:

- `planPods(input: { subject: string[]; pool: string[]; podsPerSubject: number; seed: number }): PodPlan[]` (`PodPlan = { id: string; seats: string[]; seed: number }`): deterministic by seed; every deck appears equally in every seat (+-1) over the plan; no deck twice in a pod; each subject meets each pool deck about equally (+-1 where the plan allows it); a plan for 12 subjects x 3 opponents is stable (golden file). An all-pool plan (archetype round robin, `subject = pool`) is supported.
- `splitShards(plan, shards)` balanced +-1 and order-stable; `gamesPerNight(plan)` helper.
- `winRate(wins, games, z = 1.96): { p, lo, hi }` with the Wilson interval; `compareToBaseline` reports p vs 0.25 (4-player baseline) with an exact binomial two-sided p-value; `mergeResults(results: PodResult[]): DeckStats[]` where `PodResult = { podId: string; seats: string[]; winner: number | null; turns: number; endReason: string }` and `DeckStats = { deck: string; games: number; wins: number; draws: number; bySeat: { games: number; wins: number }[]; winRate: { p: number; lo: number; hi: number }; meanWinTurn: number | null; vsDeck: Record<string, { games: number; wins: number }> }`. Seat bias is reported (`seatBias` chi-square p) so a biased harness is visible.
- Tests named plainly (`planPods: seat balance`, `winRate: Wilson known values (0/10, 5/10, 100/100)`); binomial p-values checked against hand-computed values; `mergeResults` on a 2,000-game synthetic run with a known seed recovers the planted win rates within the interval.
  commands: pnpm --filter @edh-lab/core test && pnpm --filter @edh-lab/core typecheck && pnpm check
  notes: Plan §Simulation layers: Forge AI is weak, so compare decks/packages, not single cards. Statistics must never overstate certainty (4 players: baseline 25%, draws count as no winner). No Forge dependency: results come in as plain `PodResult[]`.

### T-073 Data: archetype gauntlet decks (~30) built from EDHREC averages

phase: P4 · priority: 1 · deps: none · model: sonnet/medium · status: done (e12ecb1 via t/T-073; sonnet review APPROVE; nits: bracket-spread not asserted in tests, `gauntlet` not in --help; picks 30 legal decks on real data; Urza/Vivi built at power 10)
paths: packages/data/src/gauntlet/** (new), packages/data/src/cli/build.ts (register `--only gauntlet`), packages/data/test/gauntlet.test.ts, packages/data/README.md, .github/workflows/data-weekly.yml (only the `--only` list and the copy loop)
goal: A weekly data step that picks ~30 diverse archetype commanders from the cached EDHREC data and builds a legal 100-card list for each (no owner collection), written as a `Gauntlet` JSON (`archetypes.json`) that the Forge nightly consumes.
acceptance:

- `pickArchetypes(edhrec, cards, { count: 30 })`: deterministic; covers every mono colour, colourless, >= 6 two-colour and >= 3 three-plus-colour commanders, >= 8 distinct EDHREC themes (or all the data has), bracket spread 2-4 via `estimateBracket`; every commander has >= 2,000 decks on EDHREC; output records why each was picked.
- Each deck is built with `buildDeck` (core, T-043) from a synthetic "owns every card" collection restricted to that commander's EDHREC card list (top ~99 by inclusion), then validated with the core deck validator: all decks `legal: true` or the step fails naming the commander.
- Writes `archetypes.json` (`Gauntlet` shape via `buildGauntlet`) and `archetypes-meta.json` (per deck: archetype tag, theme, bracket, EDHREC deck count, pick reason); `build:data --only gauntlet` documented in packages/data/README.md; the weekly workflow adds `gauntlet` to `--only` and copies the two files to `data`.
- Tests with fixtures (no network): picks are stable, coverage rules hold, an illegal build fails loudly. A local run against `origin/data` (`git fetch origin data --depth 1`) produces ~30 legal decks; report the list.
  commands: pnpm --filter @edh-lab/data test && pnpm --filter @edh-lab/data typecheck && pnpm check && pnpm build
  notes: `edhrec.json.gz` shape: `commanders[oid] = { n, deckCount, themes[], cards: [oid, inclusionPct, synergy][] }`. See T-041/T-043 for how `buildDeck` takes a collection.

### T-074 Actions: Forge install cache and nightly gauntlet workflow

phase: P4 · priority: 1 · deps: T-070, T-071, T-072, T-073 · model: opus/high · status: done (e7d1dd5 via t/T-074; opus review 3 rounds APPROVE; first real Actions run pending (T-082); calibration capped at 40% of night, 10 pods/deck default; nits: header says ~1,440 regular games (really ~1,440-1,500), retune CALIBRATION_MIN_PER_GAME and MAX_SHARDS after first run; setup-java@v4 new to repo)
paths: .github/workflows/forge-nightly.yml, packages/forge-runner/src/run/** (new: runPod, runShard, plan CLI), packages/forge-runner/test/run/**, scripts/forge/**, packages/forge-runner/package.json
goal: A sharded nightly workflow that builds/caches the pinned Forge, plays a plan of 4-player pods, parses the results and publishes them, reaching >= 2,000 games per night inside the free Actions allowance.
acceptance:

- `runShard(opts: { plan: PodPlan[]; decks: Gauntlet; forgeDir: string; outDir: string; concurrency: number; timeoutSec: number; keepLogs: "all" | "sample" | "none" }): Promise<ShardResult>` writes one `.dck` per deck, runs each pod with a wall-clock timeout, parses with T-071, retries a crashed pod once, writes `results.jsonl` (`PodResult` + `ms`), `unknown-cards.json`, and keeps verbose logs (gzip) for a deterministic sample (>= 20 games/night plus every timeout) for the replay viewer. Unit tests use a fake Forge (a node script printing fixture output), so logic is tested without Java; failures, timeouts, unknown cards and the retry are covered.
- CLI `pnpm --filter @edh-lab/forge-runner run-shard --plan plan.json --decks decks.json --forge <dir> --out <dir>` and `plan` CLI: default plan = archetype round robin sized to a budget of N games (default 2,400) with `planPods`; optional `request.json` (format from T-078: `Gauntlet` of owner decks + options) adds subject pods.
- `.github/workflows/forge-nightly.yml`: schedule (daily, off-peak minute) + `workflow_dispatch` with inputs `games` (default 2400), `request` (optional JSON text), `calibrate` (bool); job `plan` (fetch `archetypes.json` from `data`, make the plan, upload it), matrix job `shard` (up to 8 in parallel, `timeout-minutes: 120`, Java 17 via `actions/setup-java`, Forge cached with `actions/cache` keyed on `forge-version.json`, xvfb only if T-070 found it necessary), job `publish` merges shards (`mergeResults`), writes `forge/results-<date>.json.gz`, `forge/latest.json`, `forge/summary.json` (games, ms/game, unknown cards, timeouts) and sample replays to the orphan branch `data`, using the concurrency group `data-branch-publish` and the publish pattern of `data-weekly.yml`; keeps 14 days of result files. The header states the free-tier budget (public repo: unlimited minutes; if private the 2,000 min/month cap binds: say so in docs/forge-notes.md) and the arithmetic games = shards x concurrency x minutes / min-per-game.
- Workflow reviewed for syntax (`npx actionlint` if fetchable, else careful reading); no secrets; external actions only at versions already used in this repo.
- Cannot run without pushing: done when tests pass and an independent reviewer checks the workflow; Gate P4 (T-082) checks the real run.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/forge-runner typecheck && pnpm check
  notes: T-070 review nits for you (scripts/forge/** and package.json are yours): set `engines.node` to `>=22.18` (the .mjs scripts import .ts with plain node) or run them via tsx; `run-game.mjs` must validate numeric options (`--seed abc`, `--timeout abc`) and remove its temp deck dir on failure; `findForgeJar` should prefer `forge-version.json`'s `jar` over the first directory match; add `forgeName` tests for the new "prepare" layout and room cards; a companion in `[Sideboard]` is unverified against real Forge (probe it in the first Actions run); `copy-data.sh` (T-078) must not flatten `forge/replays/<id>.json.gz` into the data root: add a `forge/*) ;;` case or handle replays before T-080 lands. ALWAYS pass a per-night `idPrefix` to `planPods` (`mergeResults` throws on repeated pod ids; keep one result per pod on retries). Core exports the gauntlet stats type at the package root as `GauntletDeckStats` (clashes with deck.ts `DeckStats`). Measured in T-070 (Ryzen 5 9600X): ~9 s JVM+card-DB start per process, 8.5-62 s per game (median 15 s) single process, ~1 GB RSS at -Xmx2g, ~2 cores busy per process. Actions ubuntu-latest has 4 vCPUs (public repo) so budget ~2 concurrent processes per shard at ~40 s/game under load: ~3 games/min per shard; 2,400 games need ~800 shard-minutes (e.g. 8 shards x ~100 min): near the 120-min job cap, so keep a per-shard time budget (stop starting pods when 100 min used and report games played), run multiple games per JVM start with `-n` where seeds allow, and size `games` to what the shards actually finish. Forge must run with the install dir as working directory (else MissingResourceException); `sim` has no verbose flag (omit `-q` for the full log); `-s <seed>` makes a game reproducible. Forge does not check Commander legality in sim (our decks are already validated). Per-game results: the clock `-c` bounds games and timeouts are counted, never dropped.

### T-075 Calibration: goldfish vs Forge (extractors, comparison, tolerance report)

phase: P4 · priority: 2 · deps: T-071, T-056 · model: opus/high · status: done (3b834aa via t/T-075; opus review 2 rounds APPROVE; requirements for T-074 calibrate pods in docs/forge-notes.md; forge-runner src/index.ts does not export calibrate yet)
paths: packages/forge-runner/src/calibrate/** (new), packages/forge-runner/test/calibrate/**, packages/core/src/gauntlet/calibrate.ts (pure comparison maths, new; add one export line to packages/core/src/gauntlet/index.ts), scripts/gate/calibrate.mjs
goal: Prove the goldfish simulator agrees with Forge where both can be compared. Method: Forge plays each calibration deck against 3 do-nothing decks (basic lands only), so the game is effectively goldfish; from the verbose log extract per game: turn of first commander cast, lands in play at turns 3/5/7, mulligans, turn the game ended; compare with `runGoldfish` reports of the same deck.
acceptance:

- `extractMetrics(events: GameEvent[], seat: number): CalibrationMetrics` (`commanderTurn: number | null; landsByTurn: number[]; mulligans: number; endTurn: number | null`) tested on fixture logs.
- `compareMetrics(forge: CalibrationMetrics[], goldfish: GoldfishReport, tol: Tolerance): CalibrationReport`: per metric the Forge mean (95% CI), goldfish mean (95% CI), signed delta, within-tolerance. Default tolerances (documented and justified): commander turn +-0.75 turns; lands at turn 5 +-0.6; mulligan rate +-5 points. Forge AI is not an optimal pilot, so a slower Forge is expected and reported by sign.
- `scripts/gate/calibrate.mjs --results <dir> --decks <gauntlet.json>` prints a markdown table; the nightly (T-074, `calibrate: true`) can run the calibration pods. Tests use synthetic Forge metrics and a real goldfish report from the T-059 fixture deck.
- Out of scope: running Forge. Without a real run the report says "pending real run".
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/core test && pnpm check
  notes: Forge run command and fixtures: docs/forge-notes.md. Forge AI takes ~15 s median per game; calibration games vs do-nothing decks may end early or not at all (Forge "Stopping slow match" clock draws): choose a clock and ignore timeouts in end-turn stats. See docs/gate-p3.md for what goldfish does not model. A tolerance miss does not fail CI: the report says which side to fix (goldfish model or harness) and the orchestrator opens a follow-up task.

### T-076 Core: matchup model (speed vs interaction), fitted to Forge results

phase: P4 · priority: 2 · deps: T-072, T-056, T-051 · model: opus/high · status: done (b97e08e via t/T-076; opus review APPROVE; nits recorded in T-077 notes)
paths: packages/core/src/matchup/** (new: features.ts, model.ts, fit.ts, types.ts, default-weights.json, index.ts, tests), packages/core/src/index.ts (one export line)
goal: A transparent, cheap predictor of 4-player win probability from deck features, used where Forge has no data and to explain Forge results. Features per deck: goldfish speed (median commander turn, median kill/combo turn from `GoldfishReport`), interaction (counts of removal, counterspells, sweepers, tutors, protection from roles), mana consistency, bracket. Model: Plackett-Luce style strength per deck = linear function of features, fitted to Forge `DeckStats` by regularised maximum likelihood with a small hand-written optimiser (no ML libraries).
acceptance:

- `deckFeatures(...)`, `predictPod(features: DeckFeatures[], weights: Weights): number[]` (win probabilities, draw mass explicit, sum <= 1), `fitWeights(training: { features: DeckFeatures[]; winner: number | null }[], opts): { weights: Weights; logLoss: number; baselineLogLoss: number }`, `explain(features, weights): { feature: string; contribution: number }[]`.
- Tests: in a synthetic world with known weights the fit recovers signs and ordering and beats the uniform baseline log-loss; probabilities are symmetric under seat permutation; adding interaction to an opponent never raises our predicted win chance; a missing goldfish report falls back to role-only features and sets a flag.
- `default-weights.json` hand-set from reasoning (documented in a comment file) until a real Forge fit replaces it; the model exposes `weightsSource: "default" | "fitted"` and `n` training pods ("low confidence" when n < 500) so the UI never presents default weights as calibrated.
  commands: pnpm --filter @edh-lab/core test && pnpm --filter @edh-lab/core typecheck && pnpm check
  notes: Plan §Simulation layers 3. Every term is a named feature with a sign a reviewer can sanity-check. No claims without data.

### T-077 Core: matchup report (counters, beats, pros/cons, threats, every claim linked to data)

phase: P4 · priority: 2 · deps: T-072, T-076 · model: opus/high · status: done (d3f166d via t/T-077; opus review 2 rounds APPROVE; BH-corrected claims, per-opponent baselines, podsUsed, evidence winsOf/wonPodIds)
paths: packages/core/src/matchup/report.ts (new), packages/core/src/matchup/report.test.ts, packages/core/src/matchup/index.ts (one export line)
goal: The F10 report for a subject deck from Forge `DeckStats` (and the model where Forge data is thin): who it beats, who beats it, pros/cons and a ranked threat list, each statement carrying `evidence` that points at the data behind it.
acceptance:

- `buildMatchupReport(input: { subject: string; stats: DeckStats[]; pods: PodResult[]; features?: Map<string, DeckFeatures>; weights?: Weights }): MatchupReport` with `MatchupReport = { subject; games; winRate; beats: Claim[]; losesTo: Claim[]; pros: Claim[]; cons: Claim[]; threats: Threat[] }`, `Claim = { text: string; evidence: Evidence[]; strength: "strong" | "weak" | "model-only" }`, `Evidence = { kind: "pods" | "stats" | "feature"; podIds?: string[]; deck?: string; games?: number; wins?: number; interval?: [number, number]; feature?: string }`.
- Rules (tested, stated in a code comment): a "beats X" claim needs >= 30 games vs X and a Wilson interval clear of the baseline; otherwise `weak` or omitted; model-only claims are marked and worded "model estimates", never as measured; `threats` rank opponents by how often they won pods that included the subject, with the winning turn; every claim has >= 1 evidence item; every `podIds` entry exists in the input (test fails otherwise); no claim names a card or deck absent from the input.
- Plain-language text: short sentences, sentence case, numbers with intervals ("Wins 31% of 120 games (24-40%) against Atraxa, Grand Unifier").
  commands: pnpm --filter @edh-lab/core test && pnpm --filter @edh-lab/core typecheck && pnpm check
  notes: T-076 API (merged): `deckFeatures`, `predictPodOutcome`, `explain`, `weightsConfidence`, `trainingFromPods`, default weights with `weightsSource`. Model facts to respect in claims: the "opponent interaction never helps us" guarantee covers only removal/counterspell/sweeper weights (tutor/protection weights are unconstrained in sign); `logLoss` is in-sample (use holdout before claiming gains with real data); role-only decks (no goldfish report) are scored at reference speed, so mark such claims model-only/low-confidence; never show "fit beats baseline" when there are no decided pods. Inside core import `DeckStats` from `./gauntlet/types.ts`. A "beats X" claim must ALSO pass the exact binomial test (`compareToBaseline` p < 0.05), not only a Wilson interval clear of the baseline (Wilson on 3/4 clears 25% but exact p = 0.051), and use a draw-adjusted baseline `(1 - drawRate) / 4`. F10 done-when: every claim links to its simulation data. The page (T-079) turns `evidence` into expanders and replay links.

### T-078 Web: gauntlet request builder and results loader (data plumbing)

phase: P4 · priority: 2 · deps: T-072; format agreement with T-074 · model: sonnet/medium · status: done (dc4293f via t/T-078; sonnet review APPROVE; nits: copy-data.sh flattens forge/replays, see T-074 notes)
paths: apps/web/src/lib/forge/** (new: request.ts, results.ts, store.ts, tests), apps/web/src/lib/data/** (only to add a loader for `forge/latest.json` and `forge/results-*.json.gz` if that is the right home; keep it small), scripts/ci/copy-data.sh (copy `forge/` from `data` to the site if present)
goal: Let the owner send decks to the nightly gauntlet and read results back, with no server.
acceptance:

- `buildRequest(decks: SavedDeck[], opts: { games: number; opponents: "archetypes" | "pod" | "both" }): { json: string; byteLength: number; tooLong: boolean }` makes the `request` input for `forge-nightly.yml` (a `Gauntlet` plus options, <= 60,000 characters, the workflow-input limit; larger sets are rejected with a message to select fewer decks); `actionsDispatchUrl(repo)` returns the "Run workflow" page URL; pod decks (T-047) can be included.
- `loadForgeResults()` fetches `forge/latest.json` and the named results file lazily and returns `{ status: "none" | "ready" | "error"; date; summary; stats }`, with an honest empty state when nothing has run yet; schema-validated, no `any`; tests with fixture JSON.
- No UI route in this task (pure lib + store): no visual review.
  commands: pnpm --filter web test && pnpm --filter web typecheck && pnpm check && pnpm build
  notes: Owner deck lists must never be committed to `main`; the request lives in the Actions input and results land on `data`. Respect base path `/edh-lab`.

### T-079 Web: matchups page (F10) at /lab/matchups

phase: P4 · priority: 2 · deps: T-077, T-078 · model: sonnet/medium + visual review · status: done (8a2adeb via t/T-079; sonnet review APPROVE, visual avg ~8.1; local Lighthouse perf 0.79 unthrottled-noisy, confirm in CI; real commander art unseen; replay pod links plain ids until T-081)
paths: apps/web/src/routes/lab/matchups/**, apps/web/src/lib/forge/MatchupsLab.svelte, apps/web/src/lib/forge/*.svelte (new components), apps/web/src/routes/lab/+page.svelte (enable the Matchups card), apps/web/e2e/matchups.spec.ts, scripts/ci/lib.mjs (add route `{ name: "matchups", path: "/lab/matchups/" }`)
goal: Pick a saved deck, see the matchup report from the latest Forge results (or the model-only estimate with a clear label), and build/copy a gauntlet request for decks that have no results yet.
acceptance:

- Shows: header with games and win rate + interval; "Beats" and "Loses to" lists with opponent commander art; pros/cons; threat ranking; each claim has an expander with its evidence (games, wins, interval, pod links to replays once T-081 is merged, else plain numbers). Model-only claims carry an "estimate" badge; `weightsSource: "default"` shows a "not calibrated" note.
- States: no results yet (explains the nightly, "Build request" with copy and the Run workflow link), loading, error, deck without results (model-only + request builder), stale results (> 7 days) banner.
- e2e with fixture results (route interception): report renders, expander opens, request copy works (clipboard stub), empty state.
- Screenshots 390/768/1440 x dark/light of the empty and report states; visual review avg >= 8, none < 7; axe no serious/critical; Lighthouse perf >= 90, a11y >= 95; initial JS unchanged (route lazy).
  commands: pnpm --filter web test && PW_CHANNEL=chrome pnpm --filter web e2e -- matchups && pnpm check && pnpm build
  notes: T-077 API facts (merged): `buildMatchupReport` THROWS on bad input (repeated pod ids, two stats entries for the subject, malformed `vsDeck.draws`), so the page must catch and show the error state; harden `apps/web/src/lib/forge/results.ts` to reject `vsDeck.draws` that is not a whole number in [0, games] (or drop it as unknown). Report fields for the UI: `comparisons` (opponents tested, BH-corrected at 5%), `podsUsed` vs games (show "from N of M games"), `drawRate`, `baseline`, `model` (weights confidence: always show the "not calibrated" note), `Claim.opponent`, `Evidence.winsOf/wonPodIds`. Help text must explain that head-to-heads come from 4-player pods (a deck can look like it "loses to" F3 only because a third deck won shared pods). Use design-system components (Panel, Stat, Chip, Banner, Button, Field); an Observable Plot of win rate with intervals per opponent is welcome. Copy short, plain, sentence case.

### T-080 Replay extraction (verbose log to compact replay)

phase: P4 · priority: 3 · deps: T-071 · model: opus/high · status: done (e1d9fe0 via t/T-080; opus review 2 rounds APPROVE; runShard --replays wiring NOT done: convertLogToReplayFile in src/replay is the hook; nits: commander damage keyed by name not id, enters-token seat guess, multi-target bounce regex, 608.3b cite; ReplayFrame.exile counts only exiled-from-battlefield: T-081 label "exiled from play")
paths: packages/forge-runner/src/replay/**, packages/forge-runner/test/replay/**, packages/core/src/replay/** (types only: `Replay`, `ReplayFrame`), packages/core/src/index.ts (one export line)
goal: Convert a verbose Forge game log into a `Replay`: seats with commanders and an ordered list of frames (turn, phase, active seat, event text and a reconstructed lightweight board: life per seat, battlefield permanent names per seat, graveyard/exile counts, command-zone casts) so a viewer can play it to the end.
acceptance:

- `buildReplay(events: GameEvent[], meta: { seats: string[]; commanders: string[][] }): Replay` with `ReplayFrame = { i: number; turn: number; seat: number; phase?: string; text: string; life: number[]; battlefield: string[][]; graveyard: number[]; exile: number[]; commanderCasts: number[]; boardConfidence: "log" | "estimated" }`; frames monotone in `i` and `turn`; the last frame carries winner and end reason; unparsed lines become text-only frames with the board unchanged (never dropped).
- Best-effort scope documented (counters, attachments, token types are not reconstructed). Golden tests on each fixture check life totals follow the logged life changes and the replay ends on the logged result. A typical game replay < 150 KB gzip (largest fixture); `Replay` JSON has a schema version.
- `runShard` (T-074) converts sampled logs to `forge/replays/<gameId>.json.gz` through one small `--replays` option.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/core test && pnpm check
  notes: If T-070 only has synthetic fixtures, list the converter's assumptions for Gate P4 verification.

### T-081 Web: replay viewer (F11) at /lab/replay

phase: P4 · priority: 3 · deps: T-080, T-078 · model: sonnet/medium + visual review · status: done (f4d66ef via t/T-081; sonnet review APPROVE, visual avg ~8.4 all 14 shots read; local Lighthouse perf 81-95 noisy, confirm in CI; polish nits go to T-083)
paths: apps/web/src/routes/lab/replay/**, apps/web/src/lib/forge/Replay*.svelte (new), apps/web/src/lib/forge/replay.ts, apps/web/src/lib/forge/replay.test.ts, apps/web/e2e/replay.spec.ts, apps/web/src/routes/lab/+page.svelte (enable Replay card), scripts/ci/lib.mjs (add route `{ name: "replay", path: "/lab/replay/" }`)
goal: Open a nightly game (by id from the matchups page or a pasted/dropped replay file) and play it to the end: four seats around a table with life, commander art, battlefield names (card images from the Scryfall CDN via the loaded card data), event log, play/pause/step/speed, scrub bar, jump to turn.
acceptance:

- Playback state machine in `replay.ts` (play, pause, step, seek, speed 0.5x-8x, ends on the last frame) unit-tested; keyboard: space, arrows, home/end; reduced-motion respected (step only, no auto-animation).
- e2e: load a fixture replay, plays to the end (last frame shows winner and reason); seek to turn 5; step back and forward; invalid file shows an error banner.
- Screenshots 390/768/1440 x dark/light of a mid-game and the end state; visual review avg >= 8, none < 7; axe no serious/critical; Lighthouse perf >= 90, a11y >= 95; initial JS unchanged.
  commands: pnpm --filter web test && PW_CHANNEL=chrome pnpm --filter web e2e -- replay && pnpm check && pnpm build
  notes: Stay useful when the board is only `estimated` (small "approximate board" label). Unknown card names render as text chips.

### T-083 Wire replays into the nightly + replay and calibration follow-ups

phase: P4 · priority: 2 · deps: T-074, T-080, T-081 · model: sonnet/medium · status: done (a82636f via t/T-083; opus review APPROVE; replay ids are the game ids <night>-r0001-g1 end to end; nits: BOUNCED may need "to their owners' hands" form, stale comment in replay/file.ts, cli.test only asserts replays count, replay warnings share MAX_WARNINGS cap, e2e uses mock pod ids)
paths: packages/forge-runner/src/run/**, packages/forge-runner/test/run/**, packages/forge-runner/src/index.ts, packages/forge-runner/src/replay/**, packages/forge-runner/test/replay/**, .github/workflows/forge-nightly.yml, apps/web/src/lib/forge/ReplayLab.svelte, apps/web/src/lib/forge/ReplaySeat.svelte, apps/web/e2e/replay.spec.ts
goal: Make the nightly actually publish replays, and clear the review nits of T-080/T-081/T-074.
acceptance:

- `runShard` gets a `replays` option (CLI `--replays`) converting each kept sample log game to `replays/<gameId>.json.gz` where gameId is the game record id `<pod>-g<n>` (this is what matchups evidence and the viewer use; NOT the bare pod id); merge publishes to `forge/replays/`. Conversion failure is a warning, never fails the shard.
- Export the calibrate and replay modules from `packages/forge-runner/src/index.ts`.
- T-080 nits: key the commander-damage tally by object id (not name); bounce regex handles several `(id)` targets; cite CR 608.3b for Auras entering attached.
- T-081 polish nits: at 1440 the seat stat labels wrap unevenly (align value row or shorten labels); dangling `·` separators at 390; "Back to matchups" button indentation at 390; add a space before the count multiplier ("Mountain ×8"). Re-run the replay e2e, screenshots optional; no visual re-review needed if only these four.
- T-074 header text: "~1,440-1,500 regular games" arithmetic note.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter web test && PW_CHANNEL=chrome pnpm --filter web e2e -- replay && pnpm check && pnpm build
  notes: Replays are sampled (`keepLogs` sample, >= 20 games per night plus timeouts), so many matchups pod links legitimately show "No replay was saved".

### T-084 Calibration workflow: separate, cheaper, pooled (owner-approved 2026-12-05)

phase: P4 · priority: 2 · deps: T-083 and the first real forge-nightly run (timings) · model: opus/high · status: done (merged, reviewer opus/high APPROVE; first calibrate run pending: read reach share, clock stops, shardMinutesPerGame)
paths: .github/workflows/forge-calibrate.yml (new), .github/workflows/forge-nightly.yml, packages/forge-runner/src/run/**, packages/forge-runner/src/calibrate/**, packages/core/src/gauntlet/calibrate.ts, scripts/gate/calibrate.mjs, tests, docs/forge-notes.md
goal: Get a calibration verdict in one run without eating the nightly's 2,000-game budget.
acceptance:

- Remove calibration from the nightly plan (keep the code path, default off, so the nightly always spends 100% on the gauntlet); new `forge-calibrate.yml` (`workflow_dispatch` plus weekly schedule) runs up to 20 shards of calibration pods only and publishes `forge/calibration-<date>.json.gz` and the report markdown to `data`.
- Cheaper games, measured first: use the first nightly's timings (ms per game, JVM start) to choose (a) a short clock (target ~60 s) that still reaches own turn >= 7 for most games (report the share that does), (b) several games per Forge process (`-n 5`; relax the one-seed-per-game rule in T-075 docs/tests: games in one process are independent shuffles from one seed), (c) optionally 2-player pods (1 deck + 1 do-nothing) if the Forge sim supports it: probe once and keep only if the metrics are unchanged; otherwise keep 4-player.
- Pooled judgement in `compareMetrics`/report: per metric, mean delta (Forge - goldfish) across decks with a CI over decks, judged against the tolerance; per-deck rows informational. Tests with synthetic bias.
- Nightly: raise `MAX_SHARDS` toward 12-16 (public repo allows 20) once timings show >= 2,000 games needs it; update header arithmetic. Confirm the repo is public first (private repos have a minutes cap, see docs/forge-notes.md).
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Do not tune blind: read `forge/summary.json` of the first real nightly (ms per game, maxShardMinutes, skipped pods, timeouts). T-075 requirements for calibration pods are in docs/forge-notes.md (Do nothing names, no -q, raw logs kept).

  FIRST REAL NIGHTLY (run 47547536411, 2026-12-05, games=200, 1 shard, ubuntu-latest, repo public, Forge 2.0.16, CONCURRENCY 2): workflow works end to end (plan, shard, publish; forge/summary.json, latest.json, results, 56 replays, logs on `data`). 182 of 196 planned games played in 106.4 min (maxShardMinutes 106.4, msPerGame 63341 per game as measured by the runner), 8 timeouts (4.4%), 7 pods skipped for budget, 0 unknown cards, 0 failures, seat-bias chi-square p 0.54. Real cost is about 1.17 shard-min per game at concurrency 2 (planner assumed MIN_PER_GAME 0.666, i.e. 1.75x too optimistic) so 2,000 games need about 12 shards of 100 min: set MIN_PER_GAME near 1.15 and MAX_SHARDS 12-16. Archetypes.json only existed after a manual data-weekly run (it had not run since T-073): the nightly silently planned 0 pods until then; consider making plan fail loudly or the nightly dispatch data-weekly when archetypes.json is missing.

### T-082 Gate P4 verification (F9-F11, calibration)

phase: P4 · priority: 1 · deps: T-074, T-075, T-077, T-079, T-081 + owner push + first nightly run · model: sonnet/medium · status: done (Gate P4 PASS 2026-12-06: nightly 47586012116, strict gate exit 0 on d9ce629; docs/gate-p4.md re-check section; CAL refresh run 47598059565 pending on current engine)
paths: docs/gate-p4.md, scripts/gate/forge-gate.mjs
goal: Verify the P4 done-when checks with evidence in the format of docs/gate-p1.md: (1) F9 >= 2,000 games in one nightly run within free Actions limits, with win rates and intervals; (2) F10 every claim in a sample report has resolvable evidence; (3) F11 any 5 nightly games open and play to the end; (4) calibration table within tolerance or a follow-up task per miss; (5) unknown cards < 2% of archetype cards.
acceptance: all rows PASS, or the gate is marked failed with the blocking task listed. Until the repo is pushed and a nightly has run, the gate status is "pending run" and the orchestrator works on the Phase 3 follow-ups.
commands: node scripts/gate/forge-gate.mjs && pnpm check && pnpm test && pnpm build
notes: Real run data: `git fetch origin data --depth 1` (forge/ directory) and `ci-status`.

### T-085 Parser: alternate-win loss texts from the first real nightly

phase: P4 · priority: 2 · deps: T-074 · model: sonnet/medium · status: done (merged 9a86fb8)
paths: packages/forge-runner/src/parse/**, packages/forge-runner/src/calibrate/** (only if EndReason is consumed there), tests and fixtures under packages/forge-runner
goal: The first real nightly produced loss texts the parser does not classify. Fix classification so end reasons are right.
acceptance:

- Real texts (fetch `git fetch origin data --depth 1`, read forge/logs/2026-12-05-a0024.log.gz, a0049, a0065, a0069 and the results file): "has lost because an opponent has won by spell 'Mechanized Production' / 'Triskaidekaphile' / 'Simic Ascendancy'" is classified as an alternate win (a new EndReason value or the existing closest one; check how EndReason is consumed by calibration and the report so nothing breaks), not unknown, and the winner/loser attribution stays correct.
- "has lost trying to draw cards from empty library" and "has lost because of obtaining 10 poison counters" are now seen in real output: add them to the real-seen list and add a short real-log fixture test for each (test titles cite CR 704.5b and CR 704.5c; alt win CR 104.2b).
- Also check the earlier-noted mislabel "has won due to effect of ..." (life win wrongly) if any real log has it; fix or note in docs/forge-notes.md.
- A run of the parser over all downloaded real logs yields zero "unclassified loss text" warnings.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: Do not touch run/** (T-084 works there).

FIRST REAL CALIBRATION RUN (forge-calibrate run 47560912426, 2026-12-05, 30 decks x 40 games, 5 shards): 1,200 games in 30.8 min max shard; msPerGame 12.6 s (median 8.7, p90 21.0); shardMinutesPerGame 0.12 (planned 0.75, so the calibration pods are 6x cheaper than planned); 41 clock stops (3.4%), 0 skipped pods; own turn 7 reached in 99.1% of games (clock 60 s is right). Pooled verdict INCONCLUSIVE: commander cast turn +0.72 (+0.52..+0.91) vs tolerance +-0.75 (ok, near the edge); lands T5 -0.14 ok; games with a mulligan Forge 26.5% vs goldfish 19.0% (+7.5 pts, CI +3.7..+11.3, tolerance 5.0): inconclusive/likely real. Anti-Venom, Horrifying Healer: commander never cast in 40 Forge games (100%), per-deck "incomplete".

### T-086 Calibration follow-ups: mulligan delta, Anti-Venom, more games per deck

phase: P4 · priority: 2 · deps: T-084 · model: opus/high · status: done (merged, opus reviewer APPROVE; rerun forge-calibrate pending)
paths: packages/core/src/goldfish/** (hand/mulligan model only, if a real model bug), packages/core/src/gauntlet/calibrate.ts, packages/forge-runner/src/calibrate/**, scripts/gate/calibrate.mjs, .github/workflows/forge-calibrate.yml, docs/forge-notes.md, tests
goal: Explain or close the calibration gaps found by the first real run, with evidence from the logs on `data` (git fetch origin data --depth 1: forge/calibration-logs, forge/calibration-<date>.json.gz).
acceptance:

- Mulligan: find out why Forge shows 26.5% games with a mulligan vs goldfish 19.0%. Check (1) how the Forge parser counts mulligans (does the Commander free first mulligan `has mulliganed down to 7 cards` count as a mulligan while goldfish counts only paid ones, or goldfish counts both?), (2) the goldfish keep/mulligan rule (T-057 hand models) vs Forge AI's keep rule. Either fix the metric definition so both sides count the same thing (CR 103.5 / Commander free mulligan, cite in test titles) or, if a real model difference, document it and set the tolerance/direction note ("expected direction") with the evidence. The pooled mulligan row must end ok/miss with a stated reason, not inconclusive for lack of a definition.
- Anti-Venom, Horrifying Healer: read the logs of its pods, find why the commander is never cast (card text unsupported by Forge's AI, an X/alt cost, bad deck legality, harness bug). Fix in the harness if it is ours; otherwise exclude/flag the deck in the report ("harness-excluded: reason") and note in docs/forge-notes.md.
- Calibration cost is 6x below plan: set `CALIBRATION_MIN_PER_GAME` and the workflow env to the measured value (about 0.25 with margin) and raise the default `games_per_deck` to ~120 (check the shard count stays <= 20 and one run stays well under 2 h), so per-metric intervals are tight enough to give ok/miss instead of inconclusive; update header arithmetic and tests.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Do not change the pooled statistics. The pooled report of the first run: git show origin/data:forge/calibration-latest.md. After merge the orchestrator reruns forge-calibrate by hand.

FIRST 2,000-GAME NIGHTLY (run 47564014084, games=2000, 12 shards): 1,894 games (plan 1,996), maxShardMinutes 104.3, msPerGame 64.5 s, timeouts 104 (5.5%), 50 pods skipped for budget, 1 failed pod (a0203, Krenko deck, `java.lang.OutOfMemoryError: Java heap space` at -Xmx2g, 2 attempts), seat bias p 0.47, 0 unknown cards, 270 replays. F9 needs >= 2,000 played games, so the nightly default (2,400, 14 shards) is the evidence run.

### T-087 Nightly robustness: heap OOM, loss-by-effect text, skipped pods

phase: P4 · priority: 2 · deps: T-084 · model: sonnet/medium · status: done (merged; sonnet reviewer: no code bugs; planner 1.45 caps 2,400 request to 2,192 games on 16 shards; retune from next nightly summary)
paths: packages/forge-runner/src/forge.ts, packages/forge-runner/src/run/**, packages/forge-runner/src/parse/**, .github/workflows/forge-nightly.yml, .github/workflows/forge-calibrate.yml, docs/forge-notes.md, tests
goal: Make the 2,400-game nightly land >= 2,000 games reliably.
acceptance:

- OOM: a pod died with `OutOfMemoryError: Java heap space` at `-Xmx2g` (2 processes per 16 GB runner): raise the default heap to 3g (check runner memory in docs/forge-notes.md; ubuntu-latest public = 16 GB), keep it a parameter, test the arg; on an OOM failure the pod's retry uses a larger heap (4g) if cheap to do, else just document.
- Skipped pods: 50 of ~1,050 pods were skipped for budget although the plan fit (planner said 1,996 games in 12 shards at 1.15 min/game; real 104 min for the slowest shard). Look at how a shard decides to skip (deadline vs BUDGET_MIN) and at the per-shard balance in forge/summary.json on `data` (and results file) to see whether the plan's per-shard load is uneven (e.g. pods sorted by deck so slow decks cluster) and fix the planner to balance shards by predicted cost (spread decks round-robin over shards), plus raise MIN_PER_GAME if the evidence says 1.15 is still too low (nightly: measure shard-minutes per played game from the summary). Target: skipped pods < 2% at the default 2,400 games with MAX_SHARDS 16.
- Parser: loss text `has lost due to effect of spell 'X'` (2 in the run, logs under forge/logs on `data`) gets a real classification (likely `altwin`-like or `effect`; decide from the log; cite CR 104.3e/104.2b in test titles) with a real-log fixture; zero unclassified warnings over the logs on `data`.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: Run data: git fetch origin data --depth 1; forge/summary.json, forge/results-2026-12-05.json.gz.

GATE P4 RESULT (T-082 builder, branch t/T-082): F9 PASS (2,350 games), calibration PASS (pooled ok), unknown cards PASS (0%), F10 and F11 FAIL from one cause: pod ids restart at a0001 each run and the merge copies files over the existing ones, so earlier same-day runs left 224 of 508 replays/logs under reused ids (they open a different game). Normal one-run-a-day nights are unaffected.

### T-088 Nightly merge: remove same-night leftovers of logs and replays

phase: P4 · priority: 1 · deps: T-082 · model: sonnet/medium · status: done (merged; reviewer APPROVE; strict gate re-run pending a clean nightly)
paths: packages/forge-runner/src/run/cli-merge.ts, packages/forge-runner/src/run/merge.ts, packages/forge-runner/test/run/**, docs/forge-notes.md
goal: Kept logs and replays under `forge/` always belong to the results file of the same night. Pod ids restart at `a0001` each run and the merge copies new files over whatever is on `data`, so a second run on one date leaves the first run's files under ids the new results reuse.
acceptance:

- Before copying a run's `logs/`, `replays/` (and `calibration-logs/` for a calibration run), delete the existing files of the same night prefix (`<night>-*`) in `--out`; other nights untouched (still pruned by `--keep-days`). Unit test: `--out` with stale `<night>-a0001` and `<night>-a0999` files plus an older night: after merge only this run's files and the older night remain. Calibration and nightly runs on the same date must not delete each other's files (different directories or id prefix: check).
- After merge and one clean `forge-nightly` run: `node scripts/gate/forge-gate.mjs --strict` exits 0.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build

## Phase 3/4 follow-ups (cards written by orchestrator session 10)

### T-089 Goldfish engine fixes: tutor mask, Treasure makers, second pass, safe draws

phase: P3 · priority: 3 · deps: none · model: opus/high · status: done (merged 305e995 via t/T-089; opus review CHANGES (doc conflict, CR titles) then fixed; rampFirst step added beyond card, judged sound; fields unfilled until T-092)
paths: packages/core/src/sim/engine.ts, packages/core/src/sim/mana.ts, packages/core/src/sim/types.ts, packages/core/src/sim/cost.ts, tests under packages/core/src/sim (new test files `engine-followups.test.ts`), docs/gate-p3.md (Gaps table only). Do NOT touch profile.ts, models.ts, compile.ts, mulligan.ts.
goal: Close the engine gaps listed in docs/gate-p3.md "Gaps": (1) tutors respect a card-type mask (artifact creature tutor must not fetch an artifact-only tutor target and vice versa; add an optional `mask` to the tutor effect type in types.ts, engine honours it; absent mask = any card as today), (2) a spell that makes Treasure creates single-use mana permanents (carry over to later turns, CR 111.10a) instead of being a one-phase ritual, (3) after each cast in a main phase the hand is re-scanned so a card skipped earlier is reconsidered (second pass, bounded loop, still deterministic and allocation-free per game), (4) draw spells are not cast with a nearly empty library (cast only if library size > drawn count + 1) so a draw spell cannot deck the caster by policy (CR 704.5b still applies to the natural draw).
acceptance:

- Tests (titles cite CR numbers): `CR 111.10a: a spell that makes Treasure leaves single-use mana for the next turn`, `CR 704.5b: draw spell is not cast with a nearly empty library`, tutor mask test (creature-only mask never fetches a noncreature card), second-pass test (ramp spell then a 4-drop castable in the same turn).
- Existing tests, exact-maths checks (within 1% of hypergeometric) and the goldfish gate still pass; perf: `pnpm --filter @edh-lab/core test` includes the >= 100k games/min bench and it must not regress by more than 10% (report numbers before/after).
- docs/gate-p3.md Gaps rows for these four are updated to "fixed (T-089)".
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Profile/model data that would feed `mask` and the Treasure flag is T-090's job; this task only adds the engine support plus tests that build profiles by hand. Keep the new type fields optional so T-090 can land in either order.

### T-090 Goldfish profiles and hand models: identity narrowing, note-only flags, draw models

phase: P3 · priority: 3 · deps: none (feeds T-089 fields; optional fields) · model: sonnet/medium · status: done (merged cf22f19 via t/T-090; opus review CHANGES (text notes) then fixed; env-gated top-300 test fails on Phyrexian Altar also on clean main, predates; optional later: Mishra's Bauble, Coiling Oracle, Mystic Confluence models)
paths: packages/core/src/sim/profile.ts, packages/core/src/sim/models.ts, packages/core/src/sim/compile.ts, tests under packages/core/src/sim (new test file `models-followups.test.ts`), docs/gate-p3.md (Gaps rows for these items). Do NOT touch engine.ts, mana.ts, types.ts (if a type field is needed, ask via a TODO in the report, do not edit).
goal: (1) Hand-modelled "any colour" mana is narrowed to the deck's colour identity (CR 903.4), as text profiles already do; (2) a note-only hand model keeps the text-derived flags (so removing a model's numbers does not drop e.g. haste/tutor flags); (3) add hand models for the ~20 most common draw/loot cards among commanders in the data (Rhystic Study-style engines excluded; plain "draw N", "draw N then discard M", cantrips), using the existing model format.
acceptance:

- Tests: `CR 903.4: any-colour hand model only makes colours in the deck identity`, note-only model keeps text flags, each new draw model loads and compiles (table test over all new entries).
- Bench deck (apps/web or core fixture used by bench.ts): count of unmodelled draw cards drops (report before/after).
- `pnpm --filter @edh-lab/core test` green, goldfish gate maths unchanged.
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Use `git fetch origin data --depth 1` for real card data; models format is in models.ts.

### T-091 Web follow-ups: bench disposal, shared batch handler, progress throttle; replay nits

phase: P3/P4 · priority: 3 · deps: none · model: sonnet/medium · status: done (merged f088448 via t/T-091; sonnet review APPROVE; e2e goldfish-bench not run locally, CI covers; nit: merge-level cap can still cut late replay warnings)
paths: apps/web/src/routes/lab/bench/+page.svelte, apps/web/src/lib/goldfish/** (runner.ts, GoldfishLab.svelte, worker file, tests), packages/forge-runner/src/replay/build.ts, packages/forge-runner/src/replay/file.ts, packages/forge-runner/test/replay/**, packages/forge-runner/src/run/types.ts (only to split replay warnings from MAX_WARNINGS), tests.
goal: Web: the bench page disposes its runner on unmount; the batch handler is shared between the worker and the inline fallback (one function, two callers); progress live region is throttled (<= 1 announcement per 2 s, final result always announced). Replay (T-083 nits): BOUNCED also matches the "to their owners' hands" form, fix the stale comment in replay/file.ts, replay warnings no longer share the MAX_WARNINGS cap with game warnings (own cap), and a cli test asserts the replay file ids, not only the count.
acceptance:

- Unit tests for each item (runner dispose called on unmount, throttle with fake timers, BOUNCED plural form on a real log line fixture, separate caps).
- `pnpm check && pnpm test && pnpm build` green; no visual change, so no screenshots needed (UI behaviour only; reviewer confirms).
  commands: pnpm --filter web test && pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: e2e mock pod ids may stay as they are.

### T-092 Fill the T-089 engine fields from profiles: tutor mask, cardTypes, Treasure flag

phase: P3 · priority: 3 · deps: T-089, T-090 · model: sonnet/medium · status: done (merged 691c9f0 via t/T-092; opus review APPROVE; Smothering Tithe deliberately unflagged: treasure means once-on-resolve)
paths: packages/core/src/sim/profile.ts, packages/core/src/sim/compile.ts, packages/core/src/sim/models.ts, tests under packages/core/test/sim (new `profile-followups.test.ts`), docs/gate-p3.md (Gaps rows only). Do NOT touch engine.ts, mana.ts, types.ts.
goal: T-089 added optional engine fields (`tutor.mask`/`maskAll`, profile `cardTypes`, `mana.treasure`) that nothing sets yet. Derive them from card data: `cardTypes` from the type line for every profile; `tutor.mask` from tutor text ("search your library for a(n) <type> card", "artifact creature", land/instant/etc.; absent = any card); `mana.treasure` for spells whose text creates Treasure tokens (CR 111.10a) and are currently profiled as rituals.
acceptance:

- Tests: table of real Oracle texts (Demonic Tutor any; Fabricate/Enlightened Tutor-style typed; an artifact-creature tutor; Dockside Extortionist and Smothering Tithe Treasure makers get treasure, a pure ritual like Dark Ritual does not).
- Bench deck (Y'shtola, `goldfish-bench.mjs`) before/after numbers reported; exact-maths gate unchanged; perf bench no regression > 10%.
- docs/gate-p3.md rows for tutor mask and Treasure updated from "fixed (T-089)" to "fixed (T-089, data T-092)".
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Real card data: git fetch origin data --depth 1.

Parked nits from T-092 review (backlog, none blocking): stale comment "Two types keep the first (conservative)" at packages/core/src/sim/profile.ts ~432; split cards (CR 709.4) should combine both halves' types for tutor masks; removal/counter spells that make Treasure (Hornswoggle, Contract Killing, ...) are now plannable ramp without legal targets (skip the Treasure when the effect needs a target); test title `CR 106.1b: Dark Ritual ... no flag` should cite CR 106.4; more draw models (Mishra's Bauble, Coiling Oracle, Mystic Confluence); Phyrexian Altar rank-304 env-gated test failure predates T-090.

## Phase 5 — Optimiser (F12) and play guide (F13). Gate: variants beat baseline in Forge at p < 0.05; guide card-name check passes

Cards written by orchestrator session 10 (docs/PLAN.md has only the gate line, so the design is here). Design: no server. The optimiser reuses the existing Forge path: the web app builds a request (T-078 format, schema 1) whose gauntlet holds the baseline deck and K variant decks, the owner dispatches it (as for the nightly) and the results file on `data` holds every deck's games against the same opponent pool. A pure core module designs the experiment (candidates, sample size) and judges it (two-proportion test, Holm correction across variants, counts accumulated across nights by deck-content hash). Power reality: with a 25% base win rate, +5 points at 80% power needs ~1,100 games per arm, so a night (~2,190 games) tests about one real variant or several with a big effect; the planner must say so and accumulate across nights. The guide (F13) runs only in Actions with the owner's `CLAUDE_CODE_OAUTH_TOKEN` secret (Needs you: add the repository secret; until then T-097 is tested with a mocked SDK and its workflow stays manual).

### T-093 Core: optimiser experiment design and judgement (pure)

phase: P5 · priority: 1 · deps: none (uses core upgrade/gauntlet modules) · model: opus/high · status: done (merged c9acb8b via t/T-093; opus review CHANGES (peeking: minGames/complete; one-sided matched interval) then fixed; ops notes carried to T-094/T-095)
paths: packages/core/src/optimise/** (new: candidates.ts, design.ts, judge.ts, types.ts, index.ts), packages/core/src/index.ts (export only), tests packages/core/src/optimise/*.test.ts
goal: (1) `proposeVariants(deck, ctx, k)`: from `suggestUpgrades` (owned cards first, then cheap buys) build up to k variant decks, each a bounded swap set (<= 5 cards in/out, legal per `validateCommanderDeck`, colour identity respected, commander untouched), distinct and ranked by expected value; (2) `designExperiment({baseline, variants, gamesBudget, baseRate, minEffect, power})` returns games per arm (equal opponents and seats for every arm), the minimum detectable effect at that budget, and a plain warning when the budget cannot detect `minEffect`; (3) `judge(counts)` returns per variant: win rate with CI, difference to baseline, one-sided two-proportion z test p, Holm-adjusted p across variants, verdict `better | worse | inconclusive` (better only if adjusted p < 0.05); (4) `deckKey(deck)` stable content hash so counts from different nights for the same list can be summed (`accumulate`).
acceptance:

- Tests: Holm correction on a known p-value vector; z test against hand-computed values; simulated experiments (seeded binomial draws) have false-positive rate <= 6% at true effect 0 over 2,000 trials and power >= 75% at the designed sample for the designed effect; `deckKey` is order-independent and changes with any card change; every proposed variant validates and differs from baseline by <= 5 cards.
- `designExperiment` warns (does not throw) when the budget is too small.
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: stats helpers in packages/core/src/gauntlet/stats.ts (winRate, mergeResults, BASELINE_4P); a 4-player free-for-all has a 0.25 base rate. Test titles for rules cite CR numbers; statistical tests need no CR.

### T-094 Forge-runner: optimise plan, equal-opponent pods and results (nightly path)

phase: P5 · priority: 1 · deps: T-093 · model: opus/high · status: done (merged 1497273 via t/T-094; opus review CHANGES (same-date experiments wiped totals) then fixed + re-review APPROVE; copy-data.sh now copies optimise files)
paths: packages/forge-runner/src/run/plan.ts, packages/forge-runner/src/run/pod.ts, packages/forge-runner/src/run/merge.ts, packages/forge-runner/src/run/types.ts (only what is needed), packages/forge-runner/test/run/**, .github/workflows/forge-nightly.yml, docs/forge-notes.md
goal: A request with `purpose: "optimise"` (schema stays 1, new optional field) plans pods so that the baseline and every variant face the SAME opponent decks in the same number of games and seats (paired by opponent pod, one request deck per pod), writes `forge/optimise-<night>.json.gz` (per deck key: games, wins, per-opponent wins), and the merge accumulates into `forge/optimise-totals.json.gz` keyed by `deckKey` so repeat nights add up. Normal requests behave exactly as before.
acceptance:

- Plan test: for baseline + 3 variants the planned games per arm are equal and every arm meets the same opponent multiset; a deck-count change does not change opponent pairing.
- Merge test: two nights of results for the same deck key sum; a changed list starts a new key; a night with no optimise request writes nothing.
- Existing plan/merge tests unchanged; `pnpm --filter @edh-lab/forge-runner test` green.
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: KEY CONSISTENCY (T-093 review): `deckKey` must be computed from the SAME structure in the web app and in the runner, i.e. the exact `GauntletDeck` that goes into the request (including `unmatched`); carry each deck key in the request (`gauntlet.decks[i].key`, optional, validated against a recomputed `deckKey` in parseRequest) so the two sides can never differ. Use core `judge`, `accumulate` and `designExperiment` (T-093; `judge` takes `minGames` and reports `complete`; `designExperiment` takes `played`); forge-runner imports only core. Request parsing in packages/forge-runner/src/run/plan.ts (parseRequest); web builder in apps/web/src/lib/forge/request.ts (T-095 adds the field there). Games per night ~2,190 (see forge-nightly.yml header); optimise requests count against the same budget.

### T-095 Web: optimiser page /lab/optimise (F12)

phase: P5 · priority: 2 · deps: T-093, T-094 · model: sonnet/medium + visual review · status: done (merged e67d49b via t/T-095; sonnet review APPROVE, visual ~8.4; nits: note when design already complete, stack CI at 390)
paths: apps/web/src/routes/lab/optimise/**, apps/web/src/lib/optimise/**, apps/web/src/lib/forge/request.ts (add purpose), apps/web/src/lib/forge/results.ts (load optimise totals), nav entry, e2e spec apps/web/e2e/optimise.spec.ts
goal: Pick a saved deck, see proposed variants (swaps in/out with EUR cost of buys, owned vs buy), see the experiment design (games per arm, minimum detectable effect, warning if too small), copy the request JSON for "Run workflow" (same flow as the gauntlet request builder), and view results from `data` (win rate with CI per arm, difference, adjusted p, verdict better/worse/inconclusive, nights accumulated). Every verdict links to the counts it comes from. Empty, loading and error states.
acceptance:

- e2e with mocked data/results: variants listed, request copy works, verdict "better" and "inconclusive" shown for fixture results; Playwright screenshots 390/768/1440 both themes; visual review average >= 8, none < 7 (reviewer reads every screenshot); axe no serious/critical; Lighthouse perf >= 90, a11y >= 95 in CI.
  commands: pnpm --filter web test && pnpm check && pnpm build
  notes: T-094 FORMATS (see docs/forge-notes.md 'Optimise requests'): request = { schema:1, games, opponents:"archetypes", purpose:"optimise", gauntlet } with each deck's `key` = core deckKey of the exact GauntletDeck sent (baseline first). Call designExperiment with `seats: 8` (= 4 x games per pod, the runner's block), gamesBudget <= 2192, `played` = smallest arm total in optimise-totals, and send games = design.totalGames so nothing is lost to rounding. Files on data: forge/optimise-<date>-<baseline key>.json.gz (night, with per-arm timeouts and groups planned/complete) and forge/optimise-totals.json.gz; scripts/ci/copy-data.sh already copies forge/optimise-*.json.gz after T-094 (extend e2e fixtures). Show timeouts and dropped groups next to each verdict (timeouts count as no-win games). use the deck key carried in the request (see T-094 notes), never recompute it from picks; show `complete: false` as "still collecting games (n of N per arm)" and never a verdict; `nightsNeeded` may be null. Follow the matchups page (T-079) patterns for results loading and claim links.

### T-096 Core: guide card-name checker and guide schema (pure)

phase: P5 · priority: 1 · deps: none · model: sonnet/medium · status: done (merged cfbc8a9 via t/T-096; sonnet review APPROVE)
paths: packages/core/src/guide/** (new: schema.ts, check.ts, index.ts), packages/core/src/index.ts (export only), tests
goal: A `Guide` JSON schema (sections: plan summary, opening hands, mulligan advice, turn-by-turn line, combos, matchup notes, mistakes to avoid; each paragraph may reference cards as `[[Card Name]]`) and `checkGuide(guide, deck, oracleNames)` that finds every card name in the text (bracket references and any capitalised phrase matching a known card) and fails when a referenced name is not in the deck or Oracle data, a bracket name is misspelt (suggest the nearest valid name), or a number claim contradicts deck facts (card count, colour identity, commander).
acceptance:

- Tests: valid guide passes; invented card name fails with the offending text and a suggestion; a real card not in this deck is flagged as `not-in-deck` (allowed only in matchup notes); split/DFC names (`Fire // Ice`, front face alone) resolve; case and apostrophe variants resolve.
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: card names from the compact card data (name + faces).

### T-097 Guide: Agent SDK writer package and workflow (Actions only)

phase: P5 · priority: 2 · deps: T-096 · model: opus/high · status: done (merged 4ca947c via t/T-097; opus review CHANGES (core deckKey, unmatched warning, hardening) then fixed; real SDK run and secret still needed)
paths: packages/guide/** (new package `@edh-lab/guide`), .github/workflows/guide.yml, pnpm-lock.yaml, docs/guide-notes.md
goal: `packages/guide` builds a prompt from a deck, its goldfish report and (when present) the latest matchup report from `data`, calls the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`, pinned) to write the guide JSON, validates it with `checkGuide` (T-096), retries up to twice with the checker's errors fed back, and writes `guide/<deckKey>.json` to `data`. `guide.yml` (workflow_dispatch with a deck request input, same format as the nightly request) uses the repository secret `CLAUDE_CODE_OAUTH_TOKEN`; no secret value is ever logged or committed.
acceptance:

- Tests with a mocked SDK: a clean response is accepted; a response with an invented card is retried with the error text and then accepted; three bad responses fail the run with a clear message and write nothing; the token is read only from the environment and never appears in logs (test the logger).
- The workflow file lints (actionlint if available, else YAML parse) and guards with `if: secrets.CLAUDE_CODE_OAUTH_TOKEN != ''` equivalent (a clear failure message when the secret is missing).
- docs/guide-notes.md: cost per guide, model used, how to add the secret.
  commands: pnpm --filter @edh-lab/guide test && pnpm check && pnpm build
  notes: Needs you: the owner adds the secret `CLAUDE_CODE_OAUTH_TOKEN` in repo settings. Do not run the real SDK in the build task.

### T-098 Web: guide viewer on the deck page (F13)

phase: P5 · priority: 3 · deps: T-096, T-097 · model: sonnet/medium + visual review · status: done (merged f797e3a via t/T-098; sonnet review: all 18 screenshots read, ~8.1; reviewer found copy-data.sh did not publish guide/*.json, fixed in the same merge; nits: popover covers text on mobile, viewer trusts check.ok)
paths: apps/web/src/lib/guide/**, apps/web/src/routes/decks/** (a Guide tab or section), e2e spec apps/web/e2e/guide.spec.ts
goal: Load `guide/<deckKey>.json` from `data` for the open deck, render sections with card names as hover/tap card images (reuse card hover component), show "not generated yet" with the dispatch instructions when missing, and show the check status (all card names verified).
acceptance:

- e2e with a mocked guide: sections render, card names link to images, missing-guide state shown; Playwright screenshots 390/768/1440 both themes; visual review average >= 8, none < 7; axe no serious/critical; Lighthouse as CI thresholds.
  commands: pnpm --filter web test && pnpm check && pnpm build

### T-120 Deflake T-113 throughput test

phase: P7 · priority: 3 · deps: none · model: sonnet/medium · status: done (t/T-120 merged; sonnet review APPROVE; healthy ~0.97, 10% slowdown ~0.94 under heavy load, a flake is still possible)
paths: packages/core/test/sim/policy.test.ts

### T-119 Fix double-counted rotations in AI experiment report

phase: P7 · priority: 3 · deps: none · model: haiku/medium · status: done (t/T-119 merged; sonnet review APPROVE)
paths: packages/forge-runner/src/run/ai-experiment.ts (+ its test)
goal: line ~540 computes `night.groups.planned * 4 * e.gamesPerPod`, but groups already include the 4 rotations, so the "plan gave N games per arm" warning in the AI report is 4x off. Fix and add a test.
acceptance: report for a night with groups.planned=G and gamesPerPod=P says G*P games per arm; forge-runner tests green.
commands: pnpm --filter @edh-lab/forge-runner test && pnpm check

### T-118 Headless optimise request for Gate P5

phase: P5 · priority: 1 · deps: T-093, T-094 · model: sonnet/medium · status: done (merged via t/T-118; sonnet review APPROVE). `scripts/gate/optimise-request.mjs` builds the weakened-baseline request (Edgar Markov, 8 good cards swapped for filler, variants restore all / restore 4). Use `--no-half` (2 arms need 992 games/arm, fits one night) — 3 arms need 1256 = 2 nights. Nit: ai-experiment.ts:540 multiplies groups.planned by 4 again (groups already include rotations) so the AI report warning "plan gave N games per arm" may fire spuriously.

### T-099 Gate P5 verification

phase: P5 · priority: 1 · deps: T-093..T-098 and a real optimise run · model: sonnet/medium · status: done (Gate P5 PASSED 2026-12-06: F12 PASS run 47615075161, thin pass +3.8 points p 0.040; F13 PASS guide.yml run 47669507379, 1 of 1 guide checked against the full deck)
paths: scripts/gate/optimise-gate.mjs (new), docs/gate-p5.md (new)
goal: Script that reads `data` (`forge/optimise-totals.json.gz`, `guide/*.json`), runs `judge` on the accumulated counts and `checkGuide` on every guide, and prints PASS/FAIL per row: F12 (at least one variant `better` at adjusted p < 0.05 against its baseline; use a deliberately weakened baseline deck, e.g. 8 good cards swapped for filler, so the effect is large enough to detect), F13 (every guide passes the card-name check).
acceptance: all rows PASS, or the gate is marked failed with the blocking task listed. Until a real run exists the status is "pending run".
commands: node scripts/gate/optimise-gate.mjs && pnpm check && pnpm test && pnpm build

### T-100 Gate script: stop pinning run ids and job minutes

phase: P4 · priority: 3 · deps: T-082 · model: haiku/medium · status: done (merged 90b44d8 via t/T-100; sonnet review APPROVE; nits: --limit 20 may miss old dates, label pinned fallback as not-this-night, merge the two stderr notes)
paths: scripts/gate/forge-gate.mjs
goal: `NIGHTLY_RUN` and `CALIBRATION_RUN` are hard-coded (47574133622 and 47571615299, with wall and job minutes), so a report for a newer night prints the wrong run. Read the run id from `gh run list --workflow forge-nightly.yml --status success` by the `date` of `forge/summary.json` (and the calibration run from `forge/calibration-summary.json`), and compute wall and job minutes from `gh run view <id> --json jobs` (keep the pinned values only for `--offline`).
acceptance: `node scripts/gate/forge-gate.mjs` for the 2026-12-06 night prints run 47586012116 with 18 jobs' minutes; `--offline` unchanged; `pnpm check` green.
commands: node scripts/gate/forge-gate.mjs --out D:/Temp/report.md && pnpm check

Flaky test note (session 10): packages/core/test/rank/perf.test.ts ("ranks 500 commanders ... under 500 ms") takes ~400 ms alone and fails under concurrent load (seen once while other agents ran tests). Loosen to 1,000 ms or measure the median of 3 when next touching rank.

### T-101 Make the rank perf test robust under load

phase: P2 · priority: 3 · deps: none · model: haiku/medium · status: done (merged 926ab66 via t/T-101; sonnet review APPROVE; median of 5, 2x regression not caught by design)
paths: packages/core/test/rank/perf.test.ts
goal: `ranks 500 commanders for 5,000 owned cards in under 500 ms` takes ~400 ms alone and fails when other test processes run (seen twice in session 10). Measure the median of 5 runs after one warm-up and keep the 500 ms threshold on the median (or raise the limit to 1,000 ms if the median is still tight); keep the assertion meaningful (a real regression to 2x must still fail).
acceptance: test passes 5 times in a row while `pnpm --filter web test` runs in parallel; `pnpm --filter @edh-lab/core test` green.
commands: pnpm --filter @edh-lab/core test && pnpm check

Flaky notes (session 10): (1) CI run 47598117678 (docs-only commit 69974a9) failed once on e2e/pod.spec.ts:241 "screenshot: pod filled 390px light" (30 s timeout; the next run passed): candidate for a retry or a longer timeout on pod screenshots. (2) Timing-based unit tests (rank/perf median of 5, sim/profile "30,000 profiles in < 300 ms") fail locally while builders saturate the CPU (87% load); they pass alone and in CI so far. If CI ever shows them red, loosen like T-101.

### T-102 Stale-deploy chunk errors: recover instead of "Failed to fetch dynamically imported module"

phase: P5 · priority: 1 · deps: none · model: sonnet/medium · status: done (merged 4ee54ac via t/T-102; sonnet review CHANGES then fixed and re-checked; deploy.yml now ignores ops/** docs/** pushes)
paths: apps/web/svelte.config.js, apps/web/src/routes/+layout.svelte (or +layout.ts), apps/web/src/lib/** (a small helper such as lib/stale.ts), call sites of dynamic import() and new Worker (grep: GoldfishLab.svelte runner import, Charts.svelte, any other), e2e spec apps/web/e2e/stale-deploy.spec.ts
goal: GitHub Pages serves page HTML with max-age=600 and we deploy many times a day, so a cached or open page references hashed chunks that now 404 (reported by the owner: "Failed to fetch dynamically imported module .../chunks/Bch9N91A.js" when running a goldfish simulation). Make the app recover: (1) set kit.version.pollInterval (e.g. 60_000) and use the `updated` store so the app reloads on the next navigation / shows a "New version available — Reload" banner; (2) wrap every dynamic import and worker start in a helper that, on a chunk-load failure, reloads the page once (guard with sessionStorage so it cannot loop) or shows a clear banner with a Reload button; never leaves the run in a silent "failed" state; (3) in the goldfish runner, a failed worker start must report "The app was updated. Reload to continue." rather than the raw error.
acceptance:

- e2e: route-intercept a chunk request to 404 then click Run on the goldfish page: the page shows the reload message (or reloads once and runs), never the raw "Failed to fetch dynamically imported module" text; a second failure does not loop.
- Unit test for the helper (retry once, loop guard).
- pnpm check && pnpm --filter web test && pnpm build green; axe no serious/critical on the banner (both themes).
  commands: pnpm check && pnpm --filter web test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build
  notes: Also consider (separate commit, only if trivial): deploy.yml currently runs on every ops-only push; add paths-ignore for ops/** and docs/** so ops commits do not redeploy.

## Phase 7 — AI tuning: make the AI play a deck better (owner request 2026-12-06). Gate: tuned beats untuned in Forge at adjusted p < 0.05 on at least one deck, or a documented negative result

Background: Forge's AI is fixed heuristics and does not learn. "Self-learning" here means an automated tuning loop: propose AI settings for one deck, A/B them in Forge against the same opponents with the optimiser's statistics (T-093), keep a setting only when the verdict is `better`. A second, cheaper track tunes a play policy in our own goldfish engine. Budget stays the nightly's ~2,190 Forge games; effects must be large to be detectable. Step 1 decides whether the phase continues at all.

### T-110 Forge AI experiment: do profiles and Monte Carlo change anything?

phase: P7 · priority: 1 · deps: T-094 · model: opus/high · status: done (code merged 77a80c5; run 47608250989 2026-12-06 played 1,728 games; decision STOP recorded in docs/forge-ai-notes.md: no profile or -mc changes Edgar Markov win rate by >= 14.8 points; -mc costs 1.64x time). Follow-up nit: clock-rule 'slower' test is any amount; use a threshold (>= 1.2x) or apply it to -mc arms only
paths: packages/forge-runner/src/** (request field, `-a` and `-mc` pass-through, result keys), .github/workflows/forge-ai-experiment.yml (new, workflow_dispatch), docs/forge-ai-notes.md (new), tests
goal: Add an optional `ai: { profile?: string, mc?: "on"|"max"|"off" }` per gauntlet deck (seat) to the request, passed to Forge as `-a` / `-mc`, recorded in results and in the arm key. A manually dispatched workflow runs the same deck against the same opponents under every AI profile shipped with the pinned Forge (list `res/ai/*.ai`) and under `-mc on`, and writes per-arm win rate, game length, timeouts and wall time per game.
acceptance:

- Tests: request with `ai` parses, round-trips, changes the arm key; without `ai` nothing changes (existing tests green).
- docs/forge-ai-notes.md lists the profiles found, what each property file tunes, the measured speed cost of `-mc`, and a verdict table using core `judge`: does any profile or `-mc` change the deck's win rate (effect, CI, adjusted p)?
- Explicit decision at the end of the doc: CONTINUE (some setting changes results) or STOP (nothing does; mark T-111..T-115 `dropped` and keep T-113 only).
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: Same-opponent arms and accumulating totals already exist (T-094); reuse `designExperiment` with seats: 8. A real run needs Actions (budget the games, do not exceed the nightly's). Profile files and their keys: read from the Forge distribution the runner installs, not from memory.

### T-111 Core: AI-tuning search (pure)

phase: P7 · priority: 2 · deps: T-110 (decision CONTINUE), T-093 · model: opus/high · status: dropped (T-110 decision STOP, 2026-12-06)
paths: packages/core/src/optimise/tune.ts (new), packages/core/src/index.ts (export only), tests
goal: Pure, seeded search over a deck's AI settings. `aiSpace(profileProps)` describes tunable properties with ranges (read from T-110's notes); `proposeAiVariants(baseline, history, seed)` returns up to 5 candidate settings (one-at-a-time changes first, then combinations of previous winners); `nextRound(arms, results)` runs successive halving using `judge`: drop `worse`, promote `better`, keep collecting `inconclusive` until `minGames`. A winner must beat the baseline at adjusted p < 0.05 in a final confirmation round on fresh seeds (no reuse of the games that selected it).
acceptance:

- Tests: deterministic for a seed; never proposes the same setting twice; halving drops a clearly worse arm and promotes a clearly better one on synthetic counts; a setting that only wins in the selection games fails confirmation (test with synthetic data); the total games requested never exceed the budget.
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Multiple-comparison control matters: reuse the adjustment in `judge`; report how many settings were tried next to every claimed win.

### T-112 Forge runner: per-deck AI settings, generated profile files and request kind `tune`

phase: P7 · priority: 2 · deps: T-110, T-111 · model: opus/high · status: dropped (T-110 decision STOP, 2026-12-06)
paths: packages/forge-runner/src/**, .github/workflows/forge-nightly.yml (only the request handling), docs/forge-notes.md, tests
goal: A request with `purpose: "tune"` and a list of AI settings per deck generates one `.ai` profile file per setting (base profile plus overrides), plays baseline and variants against identical opponents, and writes `forge/tune-<date>-<deck key>.json.gz` and accumulating `forge/tune-totals.json.gz` (same shape as the optimise files, plus the setting for each arm). Never overwrites Forge's own profiles; the generated files live only in the run's temp dir.
acceptance:

- Tests: profile generation (overrides applied, unknown property rejected), plan/merge/totals as for optimise, arm keys include the setting, copy-data pattern covered.
- `scripts/ci/copy-data.sh` publishes `forge/tune-*.json.gz` (keep path).
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: Per-card hints (for example telling the AI to hold a combo piece) are only worth adding if T-110 shows Forge honours them; verify in the Forge card scripts before adding a hint type.

### T-113 Core + Actions: goldfish play-policy search

phase: P7 · priority: 2 · deps: T-091 · model: opus/high · status: done (merged 567b6a6 via t/T-113; opus review CHANGES x1 then APPROVE; policy-tune.yml never run yet; docs/goldfish-notes.md added)
paths: packages/core/src/sim/policy.ts (new, parametrised policy), packages/core/src/sim/tune.ts (new), packages/core/src/sim/index.ts (export), scripts/tune/** (new, runs in Actions), .github/workflows/policy-tune.yml (new, workflow_dispatch), tests
goal: Make the goldfish engine's decisions (mulligan thresholds, which land to play, spell priority weights, when to hold mana) a small JSON `Policy` with defaults equal to today's behaviour, then search it per deck (random search then local refinement) for the best objective (median turn the commander is cast or the combo fires, mana spent) on seeds that are never reused for the final report. Output `policy/<deckKey>.json` to `data` with the before/after distributions on held-out seeds.
acceptance:

- Tests: default policy reproduces current results exactly (existing sim tests unchanged); a toy deck where the optimal policy is known is found by the search; held-out result is reported, never the selection result; objective improvement claimed only when the held-out CI excludes zero.
- Throughput of the default policy not worse than 95% of today's (perf test).
  commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
  notes: Does not teach Forge anything; its outputs feed the play guide (T-116) and the goldfish page. Keep policies small (under 20 parameters) to avoid overfitting.

### T-114 Web: AI tuning page /lab/tune

phase: P7 · priority: 3 · deps: T-111, T-112 · model: sonnet/medium + visual review · status: dropped (T-110 decision STOP, 2026-12-06)
paths: apps/web/src/routes/lab/tune/**, apps/web/src/lib/tune/**, apps/web/src/lib/forge/request.ts (purpose tune), apps/web/src/lib/forge/results.ts, nav entry on the lab hub (no aria-labelledby on hub Panels, axe label-content-name-mismatch), e2e spec apps/web/e2e/tune.spec.ts
goal: Pick a saved deck, see the baseline AI settings and the candidate settings, copy the tune request (same flow as optimise), and read results: win rate with CI per setting, verdict, how many settings were tried, rounds completed, and the confirmed winner if any. Follow the optimise page (T-095) patterns for loading, claim links, honest empty/error/collecting states.
acceptance:

- e2e with mocked results: a confirmed winner, an unconfirmed (selection-only) winner shown as unconfirmed, and a collecting state; screenshots 390/768/1440 both themes saved to apps/web/test-results/screens/tune-*.png; visual review average >= 8, none < 7 (reviewer reads ALL screenshots); axe no serious/critical.
  commands: pnpm --filter web test && pnpm check && pnpm build
  notes: never show a verdict while a round is incomplete; show tried-count next to every win.

### T-115 Gate P7 verification

phase: P7 · priority: 1 · deps: T-110..T-114 and real runs · model: sonnet/medium · status: done (t/T-115 merged; opus review APPROVE x2; AI1 closed by STOP, AI2 PASS on 5 of 6 policy files; docs/gate-p7.md). Phase 7 gate PASSED
paths: scripts/gate/tune-gate.mjs (new), docs/gate-p7.md (new)
goal: Reads `data` (tune totals, policy files), runs `judge` on the confirmation round and prints PASS/FAIL per row: AI1 (at least one deck has a tuned AI setting that beats the untuned baseline at adjusted p < 0.05 on fresh games), AI2 (at least one deck has a goldfish policy whose held-out CI beats default). A documented negative result from T-110 (STOP) also closes the phase.
acceptance: all rows PASS, or the gate records the blocking task; until real runs exist the status is "pending run".
commands: node scripts/gate/tune-gate.mjs && pnpm check && pnpm test && pnpm build

### T-116 Guide: use the tuned policy and AI notes (optional, after T-113)

phase: P7 · priority: 3 · deps: T-113, T-097 · model: sonnet/medium · status: done (merged session 15; sonnet review APPROVE after one round: checker made conservative, skips any sentence that is not a plain "keep" statement). Nit: goldfish numbers in the guide prompt still come from default play; turn numbers unchecked
paths: packages/guide/src/**, docs/guide-notes.md
goal: When `policy/<deckKey>.json` exists, include its numbers (mulligan rule, land order, key turns) in the guide prompt as facts the writer must not contradict, and have the checker flag guide numbers that disagree with them.
acceptance: mocked-SDK tests: facts appear in the prompt; a guide contradicting the policy facts is retried with the error; no policy file → behaviour unchanged.
commands: pnpm --filter @edh-lab/guide test && pnpm check && pnpm build

### T-117 Publish and show tuned goldfish policies

phase: P7 · priority: 3 · deps: T-113 · model: sonnet/medium + visual review · status: done (merged 5a48bb7; opus logic review APPROVE, visual avg 8.1 none < 7). Nits: T-113 perf test (policy.test.ts "keeps at least 95% of throughput") flaked once under parallel pnpm test: run serially or loosen; tune.test.mjs does not assert the new `options` field; policy-tune run 47610748552 published 6 policy files to data (5 improved, 1 kept default; request = 6 archetype decks, see scratch) so AI2 evidence exists, deck-key match to the owner decks is unit-pinned only
paths: scripts/ci/copy-data.sh (copy policy/_.json keeping the folder), apps/web/src/lib/goldfish/** (load policy/<deckKey>.json and pass it to the runner/worker; show "Tuned play" panel: default vs tuned held-out numbers, changed settings in plain words, trade-off sentence), packages/core only if runBatch needs a policy option, e2e apps/web/e2e/policy.spec.ts
goal: Goldfish page offers "Use tuned play" when a policy file exists for the deck (default off; results labelled), runBatch/worker accept a policy, copy-data.sh publishes policy/. Never present single settings as proven (only the whole policy is validated on held-out games).
acceptance: e2e with mocked policy file: panel shown, toggle changes the labelled results; missing file shows nothing; screenshots 390/768/1440 both themes saved to apps/web/test-results/screens/policy-_.png; reviewer reads ALL, avg >= 8, none < 7; axe clean; default (toggle off) results identical to today.
commands: pnpm --filter web test && pnpm check && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build
notes: T-113 output format in docs/goldfish-notes.md and packages/core/src/sim/policy.ts; no policy file exists until policy-tune.yml has been dispatched once (needs a request input like the nightly).

### T-121 Optimiser upgrade: cheaper, sharper tests (owner asked 2026-12-06 how to get better gains)

phase: P8 · priority: 2 · deps: T-099 · status: parent of T-121a..d (cards below)
Evidence: Gate P5 F12 passed thinly: restoring 8 top staples gave +3.8 points (p 0.040) with 992 games per arm; the design detects about 6.6 points. Real upgrade swaps are smaller, so most budget upgrades are undetectable with win/loss alone. Order: a and b in parallel, then c, then d.

### T-121a Goldfish pre-filter for optimiser variants

phase: P8 · priority: 2 · deps: T-099 · model: opus/high · status: done
paths: packages/core/src/optimise/prefilter.ts (new), packages/core/src/optimise/index.ts, packages/core/test/optimise/prefilter.test.ts (new), apps/web/src/lib/optimise/model.ts (+ model.test.ts), apps/web/src/lib/optimise/Optimiser.svelte, scripts/gate/optimise-request.mjs (+ test), docs/optimiser-notes.md (new)
goal: Over-generate variants (proposeVariants with a large k), score each with the goldfish engine on identical seeds against the baseline deck, and send only the top MAX_VARIANTS to Forge. Forge stays the only judge; goldfish only chooses which variants get tested.
acceptance:

- `prefilterVariants(baseline: BuiltDeck, variants: Variant[], opts: {games, seed, objective?, policy?}): ScoredVariant[]` in core: compiles each deck (compileDeck), runs runBatch on the same seeds for baseline and variant, returns per-variant paired mean difference of gameScore (T-113 objective, lower is better), a paired interval (pairedInterval from tune.ts), and rank. Pure and deterministic for a given seed. Test names cite no CR unless a rule is tested.
- Test: a variant that swaps a ramp spell for a vanilla creature scores worse than baseline; one that adds ramp scores better; ranking is stable across two runs with the same seed; a variant identical to baseline scores 0 with interval containing 0.
- Variants that fail validation or cannot compile are dropped with a reason, never thrown.
- Optimiser.svelte: asks proposeVariants for up to 12 candidates, prefilters (in the existing worker or a chunked loop so the UI stays responsive, show progress), keeps the top MAX_VARIANTS, shows each variant's goldfish delta as a labelled hint ("goldfish estimate, not a result"). A switch "Skip goldfish filter" restores today's behaviour.
- optimise-request.mjs gains `--prefilter` (default off) using the same core function; test covers it with a tiny deck.
- docs/optimiser-notes.md: what the filter claims and does not (goldfish has no opponents, so it cannot see removal/interaction value). Record the goldfish delta in the request JSON under each deck's `meta` (ignored by the runner) so a later task can correlate goldfish delta with Forge delta.
- No change to judge/design/gate semantics.
  commands: pnpm --filter @edh-lab/core test; pnpm --filter web test; pnpm check && pnpm test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build; Playwright optimise.spec.ts (screenshots 390/768/1440, both themes, UI change)
  notes: reuse runBatch/gameScore/pairedInterval from packages/core/src/sim (run.ts, tune.ts). 2000-game batches take seconds; budget 1000 games per variant, 12 variants.

### T-121b Placement score instead of win/loss only

phase: P8 · priority: 2 · deps: T-099 · model: opus/high · status: done
paths: packages/forge-runner/src/parse/*, packages/forge-runner/src/run/pod.ts, merge.ts, plan.ts (only as needed), their tests under packages/forge-runner/test, packages/core/src/optimise/types.ts, judge.ts, design.ts, their tests, apps/web/src/lib/forge/results.ts, apps/web/src/lib/optimise/model.ts (+ tests), docs/optimiser-notes.md
goal: Extract per-game placement (1st..4th by elimination order, game winner is 1st) for the seat under test and judge variants on mean placement score as well as win rate, so each game carries more than one bit.
acceptance:

- Step 1 (investigate, write findings in docs/optimiser-notes.md): from the existing Forge sim fixtures in packages/forge-runner/test, show whether elimination order or elimination turn per seat is recoverable from the sim output (lossReasons, game log lines). If only a winner exists, extend the parser to read the per-player loss lines; if impossible, fall back to "turns survived" for the seat under test and say so.
- GameResult gains `placements?: number[]` (seat index -> 1..n) or equivalent; GameRecord and the optimise night file keep a per-arm `placeSum` and `placeSumSq` (additive, so merging nights still works; old files without them still load and are judged on wins only).
- Score: win = 1, 2nd = 0.5, 3rd = 0.2, 4th = 0 (constant exported, tested). Core `judge` gets a second statistic: one-sided Welch z on mean score using placeSum/placeSumSq, Holm-adjusted together with the win test (report both; verdict "better" if either test passes at the Holm level of the pair, documented). design.ts: requiredGames for the score statistic using a variance estimate from the baseline arm; minDetectableEffect reports both.
- Tests: additive merge of night files; legacy night file still judges; synthetic data where win rate is flat but placement improves is detected with the score test and not by wins alone; type-I error simulation (null variant, 2000 trials, rate <= alpha + 0.01).
- UI model.ts shows placement score and delta next to win rate when available; no new screens, so Playwright screenshot of the existing results block only.
- gate scripts (optimise-gate.mjs) still pass their tests unchanged.
  commands: pnpm --filter @edh-lab/forge-runner test; pnpm --filter @edh-lab/core test; pnpm check && pnpm test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build
  notes: same opponents and same seats per arm already (plan.ts), so arms are comparable; pairing by group is optional, keep unpaired Welch for simplicity unless variance is clearly better paired.

### T-121c Swap-group variants (by role) for real decks

phase: P8 · priority: 2 · deps: T-121a, T-121b · model: opus/high · status: done
paths: packages/core/src/optimise/groups.ts (new), packages/core/src/optimise/index.ts, packages/core/test/optimise/groups.test.ts (new), scripts/gate/optimise-request.mjs, scripts/gate/optimise-request.test.mjs, apps/web/src/lib/optimise/model.ts (+test) only if the UI lists variants, docs/optimiser-notes.md
goal: Replace "5 consecutive upgrader swaps" with role groups: partition the upgrader's swaps (proposeVariants' swap list) by the incoming card's role (ramp, removal, draw, other) into one variant per role group (cap 8 swaps each, owned first), plus an "all groups" variant. Each variant says which role it tests, so a verdict reads "more removal helps". Order by goldfish prefilter (T-121a), judge with the existing Welch/Holm design (T-121b).
evidence: docs/optimiser-notes.md (session 15): 8 good cards = +4.2 points over 1,720 games; one swap is about 0.5 point and cannot be seen at 728 games per arm. Groups of 6 to 8 cards are the smallest unit worth testing.
acceptance:

- `CR 903.4`/`CR 903.5b`: every group variant is a legal Commander deck in colour identity, singleton, commanders untouched (same validateCommanderDeck check as proposeVariants).
- groups never share a swap; every variant has `group: "ramp" | "removal" | "draw" | "other" | "all"` and the swaps' reasons; deterministic.
- optimise-request.mjs --groups builds a request from a real deck list (no weakening) with these variants, using --prefilter ordering; test covers it with fixture data.
- docs/optimiser-notes.md: how to read a group verdict, and the minimum games needed per group size.
  commands: pnpm --filter @edh-lab/core test; node --test scripts/gate/optimise-request.test.mjs; pnpm check && pnpm test && pnpm build
  notes: no multi-round protocol and no successive halving (dropped: single swaps are below detectability). Keep type-only imports from apps/web in gate scripts.

### T-121d Structural variants (land count, ramp/removal/draw counts)

phase: P8 · priority: 3 · deps: T-121c · model: opus/high · status: done
paths: packages/core/src/optimise/structural.ts (new), packages/core/src/optimise/index.ts, packages/core/test/optimise/structural.test.ts (new), scripts/gate/optimise-request.mjs, scripts/gate/optimise-request.test.mjs, docs/optimiser-notes.md
goal: Variants that change the deck's shape, not its cards one by one: land count -2/+2 (cut the weakest spell or the worst land, add a basic of the colours most needed by the mana costs) and role counts +-3 (swap the lowest-ranked non-role spells for the best in-identity ramp / removal / draw cards, or the reverse). Goldfish shows large effects here, so Forge can see them. Each variant has `group: "lands-2" | "lands+2" | "ramp+3" | ...` and a label. Scored with the existing prefilter, judged with the existing design.
acceptance:

- `CR 903.4`/`CR 903.5b`/`CR 903.1`: each variant is a legal 100-card Commander deck in identity, singleton except basics, commanders untouched (validateCommanderDeck, no more errors than the baseline).
- land variants keep 100 cards; basics split by coloured mana symbols of the spells; deterministic.
- optimise-request.mjs --structural builds a request for a real deck (no weakening) with these variants, ordered by the goldfish prefilter; fixture test covers it.
- docs/optimiser-notes.md: how to read a structural verdict and the expected effect sizes (use the goldfish deltas on a fixture deck).
  commands: pnpm --filter @edh-lab/core test; node --test scripts/gate/optimise-request.test.mjs; pnpm check && pnpm test && pnpm build
  notes: no feedback into upgrader value scores (dropped until a real run shows goldfish rank predicts Forge rank). Keep type-only imports from apps/web in gate scripts. Reuse groups.ts/candidates.ts helpers.

### T-130 PWA: manifest, icons, offline shell

phase: P6 · priority: 1 · deps: none · model: sonnet/medium · status: done
paths: apps/web/static/ (manifest.webmanifest, icons), apps/web/src/service-worker.ts (new), apps/web/src/app.html, apps/web/e2e/pwa.spec.ts (new), apps/web/svelte.config.js only if needed for the service worker
goal: The app installs to the home screen and the shell (HTML, JS, CSS, fonts, favicons) loads offline after the first visit. Card data and card images are NOT precached; card data (cards.json.gz from the data branch / site) is cached on first fetch (stale-while-revalidate) so a returning user works offline.
acceptance:

- manifest has name, short_name, start_url and scope under /edh-lab/, display standalone, theme and background colours matching both themes' base, 192/512 and maskable icons generated from favicon.svg (checked-in PNGs).
- service worker registers only in production builds; base path /edh-lab respected; versioned cache cleaned on activate.
- e2e (Playwright): after one load, going offline and reloading / and /collection renders the shell without errors.
- Lighthouse perf >= 90, a11y >= 95 unchanged; axe no serious/critical.
  commands: pnpm check && pnpm test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build; Playwright per CLAUDE.md
  notes: SvelteKit's $service-worker module gives build and files lists. No new runtime dependency.

### T-131 Weekly audit workflow

phase: P6 · priority: 1 · deps: none · model: sonnet/medium · status: done
paths: .github/workflows/audit-weekly.yml (new), scripts/ci/audit.mjs (new), scripts/ci/audit.test.mjs (new), ops/STATE.md only for a line about it
goal: A weekly (and manual) workflow that builds the site and audits every route (not only home): Lighthouse perf/a11y/best-practices/SEO, axe (serious/critical), JS bundle size per route against a budget, broken internal links, console errors. Writes audit.json to the ci-status branch (same publish pattern as ci.yml) with a severity per finding (high: axe serious/critical, a11y < 90, perf < 80, console error, broken link; medium: perf 80-89, bundle over budget).
acceptance:

- audit.mjs unit-tested on fixture inputs: severity classification, summary line, exit code non-zero only when a high finding exists.
- workflow passes actionlint-style review (reviewer reads it); uses the same Playwright/Lighthouse setup as ci.yml, no secrets.
- docs/PLAN.md P6 gate wording unchanged; STATE.md says where audit.json lands.
  commands: node --test scripts/ci/audit.test.mjs; pnpm check
  notes: reuse scripts/ci helpers; routes list from apps/web/src/routes.

### T-132 First-run onboarding

phase: P6 · priority: 2 · deps: none · model: sonnet/medium · status: done
paths: apps/web/src/routes/+page.svelte, apps/web/src/lib/onboarding/ (new), apps/web/e2e/onboarding.spec.ts (new)
goal: A new visitor with an empty collection sees three steps on the home page (1 import your collection, 2 pick a commander, 3 build and check a deck), each linking to the right page, ticked automatically from IndexedDB state; dismissible; hidden once all three are done. Includes the empty-state copy and a sample-collection button that loads a tiny demo collection into a clearly marked demo state that can be cleared.
acceptance:

- unit tests for the step-state function (empty, partial, done); e2e: empty profile shows steps, loading the demo ticks step 1, clearing removes it.
- UI definition of done: screenshots at 390/768/1440, both themes, visual review >= 8 average, none < 7; axe clean.
  commands: pnpm check && pnpm test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build
  notes: never touch real collection data when clearing the demo; UI copy short, plain, sentence case.

### T-133 Perf: routes that load card data score 44-73 in the weekly audit

phase: P6 · priority: 1 · deps: T-131 · model: opus/high · status: done (merge fd378c4; audit 47907642128: 0 high, 8 routes at 80-83)
paths: apps/web/src/lib/data/ (loader and any worker), apps/web/src/routes/** only where a page blocks on data, scripts/ci/audit.mjs (thresholds/notes only), apps/web/e2e/perf-data.spec.ts (new), apps/web/vite.config.ts (chunking only), apps/web/src/lib/collection-view/pipeline.ts (+ its tests), apps/web/e2e/stale-deploy.spec.ts, apps/web/src/lib/components/DataGate.svelte, docs/perf-notes.md
goal: Audit run 47756385116 (real data copied into .svelte-kit/output/client/data): Lighthouse mobile perf 44 on /collection/, /lab/goldfish/, /lab/matchups/; 45-48 on /pod/, /commanders/, /decks/, /decks/guide/; 57-73 elsewhere; home, /lab/, /lab/bench/, /lab/kit/ are 98-100. The cold first visit downloads and parses cards.json.gz (5.4 MB) and prints.json.gz (5.9 MB). Find what blocks (TBT/LCP), then fix: parse/decompress off the main thread (worker), show the page shell and skeletons first, load prints lazily (only when images/prices are shown), defer unused routes' data, cache in IndexedDB (already) so only the first visit is slow.
acceptance:

- re-run of audit-weekly on main: no route below perf 80 (high) and at most a few between 80-89; a11y stays >= 95; axe clean.
- e2e: a page that needs card data renders its heading and a loading state before the data finishes (route mocked to delay meta/cards by 3 s).
- write findings (what blocked, before/after scores per route) to docs/perf-notes.md.
  commands: pnpm check && pnpm test && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build; Playwright per CLAUDE.md; gh workflow run audit-weekly.yml, then poll gh run view in a sleep loop (about 20 min)
  notes: Lighthouse runs cold with simulated slow 4G, so part of the gap is the 11 MB download itself; if the score cannot reach 80 without shrinking the data, add a card-data size task (drop unused fields, split prints per set) and let the audit's cold-load threshold for data routes be 70 with the reason written in audit.mjs. Decide with evidence, not by lowering the bar first.

### T-134 Shrink card data

phase: P6 · priority: 2 · deps: T-133 · model: sonnet/medium (review opus/high) · status: done (ffbc829)
paths: packages/data/, apps/web/src/lib/data/ (decoding only), packages/core (card model and legality readers, only if the shape changes), any other reader of cards.json (forge-runner, guide, scripts), docs/perf-notes.md
goal: Make a first visit faster and lift the 8 card-data routes (80-83 in audit 47907642128). The legality field is 9.4 MB of the 27.9 MB cards JSON (docs/perf-notes.md); encode it compactly without losing any legality the app reads.
acceptance:

- cards JSON is at least 6 MB smaller before gzip, measured on the real data branch; a test proves decoded legality equals the old values for every card in a fixture.
- old cached data in IndexedDB still loads or is refetched, never half-read.
- an already-installed old app (service-worker cached JS) does not break when the nightly publishes the new format, and the new app works with the old data file still on the data branch.
- every reader of cards.json is updated.
  commands: pnpm check && pnpm test && pnpm build

### T-135 Stabilise flaky tests

phase: P6 · priority: 1 · deps: none · model: sonnet/medium · status: done (7c1aa36)
paths: packages/core/test/, apps/web/e2e/, vitest/playwright config only if needed
goal: main must not go red by chance. Fix the throughput-ratio test (CI run 47913912987), the rank perf test, pod.spec 390 light and the app.spec/design.spec click-before-hydration flakes.
acceptance:

- each fix names the cause; no test is deleted or skipped, and no retry hides a product bug.
- perf tests still fail on a real slowdown (show it with a temporary slowdown).
- the touched specs pass 5 times in a row.

commands: pnpm check && pnpm test && pnpm build

### T-136 Fix bugs found by T-134 and T-135

phase: P6 · priority: 2 · deps: T-135 · model: sonnet/medium · status: done (cc94f20)
paths: apps/web/src/lib/onboarding/, apps/web/src/lib/pod/, apps/web/src/lib/data/loader.ts and its test, apps/web/e2e/app.spec.ts, apps/web/e2e/pod.spec.ts, packages/forge-runner/test/run/cli.test.ts
goal: Fix two product bugs, one cheap data fallback and one flaky test.
acceptance:

- Onboarding.svelte guards `localStorage`; with storage blocked the home page has no page errors, and the app.spec test uses `hydrated()`.
- PodBoard.add() keeps what is typed while a deck is being added, and a double click adds it once.
- a first visit where cards.v2.json.gz fails to download falls back to cards.json.gz (T-134 nit 1).
- forge-runner cli.test.ts no longer times out under parallel load (EBUSY on cleanup).

commands: pnpm check && pnpm test && pnpm build
notes: rank/perf.test.ts can still exceed 500 ms locally under outside load; if it recurs, run perf tests outside the parallel package run.

### T-144 Play guide page: say the site has to redeploy first

phase: P5 · priority: 1 · deps: none · model: haiku/medium · status: done (3383902)
paths: apps/web/src/lib/guide/GuideViewer.svelte, apps/web/e2e/guide.spec.ts
goal: Owner feedback 2026-12-08: the guide run was green but the page showed no guide. Step 4 says "When the run is green, reload this page", but the site is redeployed by a second workflow that finishes about a minute or two later (run 47983326039, live at 04:04:06Z, run green about 04:03Z).
acceptance:

- the step says to wait for the deploy that follows the guide run (a couple of minutes), then reload.
- the "Not generated yet" panel has a way to check again without reloading.
- e2e: the file is missing first, then present; checking again shows the guide.

commands: pnpm check && pnpm test && pnpm build
review nits: focus the guide heading after a successful check (screen readers hear nothing now); step 4 should say "press Check again"; the error text shows the file path.

### T-145 Your saved decks, easy to find

phase: P2 · priority: 1 · deps: none · model: sonnet/medium · status: done (merged 44ce07a)
paths: apps/web/src/routes/decks/+page.svelte, apps/web/src/lib/deckbuild/ (UI and a new list component), apps/web/src/lib/deckcheck/, apps/web/e2e/ deck specs
goal: Owner feedback 2026-12-08: "I can't really check a saved deck, there's no tab for that." Today the only list is at the bottom of /decks/build and it is hidden once a deck is open, which happens automatically (DeckBuilder.svelte:109-110, :378).
acceptance:

- /decks shows "Your decks" first: open, rename, delete (with a confirm), and an empty state.
- opening one shows its card list and its legality check; /decks/build/?deck=<id> opens that deck.
- the saved list stays reachable while a deck is open in the builder.
- screenshots 390/768/1440 both themes, visual review and axe per CLAUDE.md.

commands: pnpm check && pnpm test && pnpm build

### T-146 (replaced by T-148 and T-149)

status: dropped. Owner, 2026-12-08: combos need not be forced in when they are weak or do not fit; what matters is optimal decks and a budget that gets used.

### T-148 The upgrader uses the budget

phase: P2 · priority: 1 · deps: none · model: opus/high (review opus/high) · status: done (merged 126407e; nonbasic lands never leave; buy count can dip by a few as the budget rises)
paths: packages/core/src/upgrade/, packages/core/test/upgrade/, apps/web/src/lib/upgrade/, apps/web/e2e/ upgrade spec
goal: Owner feedback 2026-12-08: "not proposing any upgrades even when setting a big budget, budget stays unspent". Measured causes (real data, made-up collections): UI budget and per-card cap clamp to 200 EUR (upgrade/model.ts:3,23,30); at most 15 buys, cheap first (upgrade.ts:172,271); basics and lands are never cut (upgrade.ts:135,206); a same-role swap loses 0.15 at the role cap, more than the 0.1 threshold (upgrade.ts:128-129,174); with 2000 EUR runs spent 0 to 486.
acceptance:

- budget and per-card cap accept at least 5000 EUR; the number of buys grows with the budget.
- surplus basics can be replaced and lands can be upgraded, keeping colour sources sound.
- a same-role swap is not penalised when the outgoing card frees the slot.
- a larger budget never gives a worse deck (tests over several budgets); small budgets stay as good as now.
- when it stops, the page says why in plain words.

commands: pnpm check && pnpm test && pnpm build

### T-149 Big budgets buy speed and consistency

phase: P2 · priority: 1 · deps: T-148 · model: opus/high (review opus/high) · status: done (merged 2191d4b; follow-ups in T-152)
paths: packages/core/src/build/, packages/core/src/upgrade/, packages/core/test/, apps/web/src/lib/deckbuild/, apps/web/src/lib/upgrade/
goal: Popularity on the commander's EDHREC page (250 cards) is the only measure of "better", and price is punished hard (build.ts:61-63: a 56 EUR card keeps about 2% of its score). Let money buy fast mana, tutors, free interaction, premium lands and combos that fit, even off the page.
design (owner, 2026-12-08: "first a good foundation with great synergy, more expensive alternatives if budget allows; aim for good, popular and cheap, unless budget allows for worthy upgrades"):

1. Foundation: synergy first, then popularity, preferring cheap cards. Today's small-budget behaviour is the baseline to keep.
2. Upgrades: spend what is left only on swaps that are clearly better, judged without a price penalty (price only limits what fits). Unspent money is fine when nothing is worth it; say so.
3. Each upgrade shows what it replaces, the price and why.

acceptance:

- a short, tested list of power cards (plus Game Changers) is considered when the budget allows, within colour identity and legality (CR numbers cited).
- the price penalty, the 10% inclusion floor and the ramp and tutor caps ease as the budget grows.
- combos are added only when they fit the deck; never forced. Test case from the owner: Zethi, Arcane Blademaster + Teferi's Protection (a two-card combo with the commander, 33.70 EUR, 22.8% of Zethi decks) is included when the card is owned or affordable.
- on real data, a 2000 EUR deck is measurably faster in the goldfish than the 0 EUR one (numbers in the report).
- the result shows its bracket, so a jump in power is visible.
- from the T-148 reviews, lands: cap always-tapped lands (a 4-colour deck can reach 10 of 37); The Seedcore counted as a 4-colour land, Valakut in mono-red, Path of Ancestry in 2 colours; expensive duals bought for tiny gains; weak owned nonbasics (guildgates) may be replaced once there is a better measure than inclusion.
- from the T-148 review: big budgets reach marginal, expensive swaps that cut owned staples (Skithiryx replaces Vampiric Tutor, Contaminant Grafter replaces Mana Drain, Glistening Sphere replaces Smothering Tithe): owned power cards must not be cut for popularity alone; "Nothing else is clearly better" reads as final while a larger budget still buys Cyclonic Rift and Smothering Tithe.

commands: pnpm check && pnpm test && pnpm build

### T-147 A combo marked "Ready to play" really is

phase: P2 · priority: 2 · deps: T-149 · model: opus/high (review opus/high) · status: todo
paths: packages/data/src/spellbook/, packages/core/src/rank/, packages/core/test/rank/, apps/web/src/lib/commanders/Breakdown.svelte
goal: Two possible false "Ready" labels: an unowned commander is removed from the missing list (rank.ts:556), and parseVariant reads only `uses`, dropping extra requirements and quantities (spellbook/combos.ts:86-100; check the live API shape in Actions before relying on it).
acceptance:

- the commander page separates "you have these" from "you would need to buy".
- a combo needing a commander the user does not own says so.
- "About X EUR to finish" says what it counts (owner asked, 2026-12-08): the 30 most-played cards on the commander's page not owned (10% inclusion or more) plus an unowned commander (rank.ts scoreCost); it is not what the builder would buy.
- a combo with an extra requirement or more than one copy is not "Ready"; the requirement is shown.

commands: pnpm check && pnpm test && pnpm build

### T-137 Button drops onclick when it has an href

phase: P6 · priority: 2 · deps: T-136 · model: haiku/medium · status: done (f179a7c)
paths: apps/web/src/lib/components/Button.svelte, apps/web/e2e/onboarding.spec.ts
goal: The link branch of Button ignores `onclick`, so onboarding's "Pick a commander" step is only ticked once a deck is saved (confirmed in a browser during the T-136 review).
acceptance:

- a Button with `href` calls its `onclick` and still navigates.
- e2e: following the commander step's link ticks that step.
- every other caller that passes both `href` and `onclick` is checked and named in the report.

commands: pnpm check && pnpm test && pnpm build

## Phase 8: shared pod table

Owner idea, see docs/future-pod-table.md. The owner gave the go-ahead on 2026-12-08.

Common rules for every card: peer messages are untrusted input (parse against a typed schema, cap sizes, never render as HTML); the host is authoritative and sends each player only what that player may see (hands and library order stay private); card identity is `oracle_id`; no server of our own and no new accounts.

### T-140 Spike: two browsers share one table over a link

phase: P8 · priority: 1 · deps: none · model: sonnet/medium (review opus/high) · status: done (0fcd535)
paths: apps/web/src/routes/lab/table/, apps/web/src/lib/table/net/, apps/web/package.json, pnpm-lock.yaml, apps/web/e2e/table-net.spec.ts, docs/pod-table-spike.md
goal: Prove the owner's group can connect. A hidden /lab/table page creates a room, shows an invite link, and syncs a shared counter and a chat line between up to 4 peers.
acceptance:

- a small `Transport` interface (join, leave, send, onMessage, onPeer) with an in-memory fake used by unit tests; the real adapter is the only file that imports the WebRTC library.
- library: Trystero (MIT, public-relay signalling, no account), version pinned, licence checked at install; docs/pod-table-spike.md records why, and what PeerJS would change.
- the room id and secret are random, travel only in the URL fragment, and the secret encrypts the signalling.
- the page says plainly, before joining, that players' IP addresses are visible to each other and to the public relays.
- a failed connection shows a clear message after a timeout, with a retry; the library loads only on this route.
- e2e uses the fake transport (CI must not depend on public relays).

commands: pnpm check && pnpm test && pnpm build
notes: there is no free TURN relay, so some mobile or strict networks will not connect. Owner test (two homes, one phone on mobile data) decides whether to continue; a TURN service would need an account (flag it).

### T-155 Relay for the pod table (owner's choice, 2026-12-09)

phase: P8 · priority: 1 · deps: T-140 · model: sonnet/medium (review opus/high) · status: done (bc8d685; not yet tried with a real relay. Follow-up: owner's dashboard, 2026-12-09, has no "ICE" button, only "Copy configuration snippet" and "Copy all"; fix the wording in RelayPanel.svelte and docs/pod-table-spike.md)
paths: apps/web/src/lib/table/net/, apps/web/src/routes/lab/table/, apps/web/e2e/table-net.spec.ts, docs/pod-table-spike.md
goal: Players on mobile data or strict networks connect through the owner's free TURN relay (Metered), with no relay login in the repo, the build or a GitHub secret.
acceptance:

- the host pastes the relay's ICE servers array on /lab/table once; it is saved in that browser only, can be removed, and the page says whether a relay is set.
- the paste parser accepts what Metered's dashboard copies (a JavaScript literal with unquoted keys and trailing commas, with or without an `iceServers:` wrapper, urls as string or list) and plain JSON; it never evaluates the text; only turn:/turns: entries with a username and credential are kept; count and lengths are capped; bad input gets a plain message.
- the invite link carries the relay in the URL fragment, so guests need no setup. Links without it still work. A guest's own saved relay is not overwritten. A malformed or oversized relay part is ignored and the table still joins.
- the transport passes it to Trystero as `turnConfig` (default STUN servers stay); without a relay the options are as today.
- a "Check relay" button reports in plain words whether the relay actually gave a relay candidate (RTCPeerConnection, relay-only, with a timeout).
- before joining, the page says traffic may pass through the relay provider, and that anyone with the invite link can use the relay's quota. A failed connection with no relay set suggests adding one.
- unit tests cover parser, link round trip and transport options; e2e uses the fake transport; screenshots 390/768/1440 in both themes, axe clean.
- docs/pod-table-spike.md records the choice (Metered free: 500 MB a month, no card; Cloudflare needs a server to mint logins) and the setup steps: dashboard, "TURN Server & SFU" then "Credentials", "Create Credential", the "ICE" button copies the array.

commands: pnpm check && pnpm test && pnpm build

### T-141 Table state model (pure)

phase: P8 · priority: 1 · deps: T-140, T-155, owner connection test · model: opus/high (review opus/high) · status: todo (owner test passed 2026-12-09: both ways on mobile data through the relay; start after T-154)
paths: packages/core/src/table/, packages/core/src/index.ts, packages/core/test/table/
goal: A deterministic `TableState` plus `apply(state, action, actor)` for manual play, and `viewFor(state, player)` that strips hidden information.
acceptance:

- zones: library, hand, battlefield, graveyard, exile, command, stack as a plain pile; per-card ids, tapped, face down, counters, attachments; tokens.
- actions: draw, mulligan, shuffle (seeded, `createRng`), move, tap, counter, life, commander damage, commander tax, pass turn, undo.
- a property test shows `viewFor` never contains another player's hand or any library order.
- an actor cannot act on another player's cards unless the action is marked as allowed.
- rules tests cite CR numbers (903.4, 903.7, 903.8, 903.10a).

commands: pnpm --filter @edh-lab/core test && pnpm check && pnpm build
notes: do not extend the goldfish `GameState` (single player, typed arrays) or the replay types (read-only snapshots). `withTax` in sim/engine.ts is private; write it here.

### T-142 Table screen

phase: P8 · priority: 1 · deps: T-141 · model: sonnet/medium · status: todo
paths: apps/web/src/routes/lab/table/, apps/web/src/lib/table/, apps/web/e2e/table.spec.ts, scripts/ci/lib.mjs, apps/web/src/routes/lab/+page.svelte
goal: Play a manual game on the table, phone first: your zones large, opponents compact, tap and drag or move menus.
acceptance:

- load a saved deck (`DeckStore`, `fromSavedDeck`) or a pasted list (`fromPastedList`); real card images, unaltered.
- every action works by tap and keyboard, not only drag.
- screenshots 390/768/1440 in both themes, visual review and axe per CLAUDE.md.

commands: pnpm check && pnpm test && pnpm build
notes: reuse the ReplaySeat header layout, `imageIndex`, and Card, Dialog and ManaCost components.
Also fix the relay setup wording (see T-155 follow-up); docs/pod-table-spike.md is in scope for that.

### T-143 Lobby, invite and reconnect

phase: P8 · priority: 2 · deps: T-142 · model: sonnet/medium (review opus/high) · status: todo
paths: apps/web/src/lib/table/, apps/web/src/routes/lab/table/, apps/web/e2e/table.spec.ts
goal: Seats, ready check and legality check (`evaluate` from lib/pod); a player who reloads gets their seat back; the host's reload restores the game from IndexedDB.
acceptance:

- a seat is reclaimed only with that player's stored token.
- host loss shows a clear state; no silent host migration.
- e2e with the fake transport covers join, reload and rejoin.
- relay data is limited (free plan, 500 MB a month): send only what changed after a move, never the whole state each time (full state only on join or rejoin); a test counts the bytes of a scripted 4-player game (500 actions) and keeps them under 5 MB sent by the host.

commands: pnpm check && pnpm test && pnpm build
notes: the assist layer, targeting parser and per-card scripts get cards after T-143 and a real game with the group.
From the T-140 review, required before any hidden hand is sent: a guest must not accept table state from whichever peer sends it first (anyone with the link can pose as host); add a per-peer rate limit in `hostMessage` (a flood of count messages is amplified about 1000x).

### T-138 Table spike: ignore a second "Try again" while one is running

phase: P8 · priority: 2 · deps: T-140 · model: haiku/medium · status: done (2f33b44)
paths: apps/web/src/lib/table/net/, apps/web/src/routes/lab/table/, apps/web/e2e/table-net.spec.ts
goal: Two quick "Try again" clicks make the second Trystero `joinRoom` throw "already joined", so the page says unavailable while the first room is live (T-140 review nit 2). Fix before the owner test if possible.
acceptance:

- a unit test with a slow fake transport shows two `retry()` calls join once and end in the same state as one call.
- a later retry, after the first has finished, still works.

commands: pnpm check && pnpm test && pnpm build

### T-139 Stabilise the default-policy throughput test

phase: P6 · priority: 1 · deps: none · model: sonnet/medium · status: done (37b4a8a)
paths: packages/core/test/, packages/core/vitest config and package.json only if needed (also fix test/rank/perf.test.ts, same flake under load)
goal: `test/sim/policy.test.ts` "an explicit default policy keeps at least 95% of the engine's throughput" fails by chance under parallel load (0.945 on 2026-12-08, 1 run in 3).
acceptance:

- the cause is named, with measured ratios idle and under load, before and after.
- the test still fails on a real slowdown of the policy path (show it with a temporary slowdown); no skip, no retry, and the 0.95 bar stays unless the measurements show it cannot hold.
- `pnpm test` passes 3 times in a row.
- no artificial CPU load: this PC is the owner's.

commands: pnpm check && pnpm test && pnpm build

### T-156 Optimiser runs must not overwrite the night's Forge results

phase: P2 · priority: 2 · deps: none · model: sonnet/medium (review opus/high) · status: done (50a0676; optimise runs write optimise-DATE-EXPERIMENT.json.gz plus optimise-DATE-EXPERIMENT.summary.json only; still to check after the 04:23 UTC nightly that forge/latest.json is the night's round robin; follow-up: plan.ts still plays a wasted round robin on optimise dispatches)
paths: the merge tool of T-094 (find it with git grep "latest.json" in packages/forge-runner and .github/workflows), its tests
goal: Found in the T-154 review: an optimiser-request run (the Atraxa experiment) replaced forge/results-DATE.json.gz and forge/latest.json on the data branch, so the Forge page showed 1,800 experiment games instead of the night's round robin (run 48239932838 lost). The guide's matchup reader also reads latest.json.
acceptance:

- an optimiser-request or experiment run never replaces latest.json or the night's results file; it writes its own file only.
- a test with a night's results present shows both survive an experiment run.
- the next nightly (04:23 UTC) restores the Forge page; check after it.

commands: pnpm check && pnpm test && pnpm build

### T-157 Hold the expensive-deck weight near its 500 EUR level, and test fast mana

phase: P2 · priority: 1 · deps: T-154 · model: opus/high (review opus/high) · status: done (cap merged 207a2cf; Forge A/B played 2026-12-09, results in docs/upgrade-budget-report.md: fast mana loses about 8 points for Edgar and Atraxa, the cap gains 2-7 points over uncapped, 500 EUR stays best; Krenko not run)
paths: packages/core/src/upgrade/expensive.ts, packages/core/src/build/, packages/core/src/upgrade/, packages/core/test/, docs/upgrade-budget-report.md, the Forge workflow inputs (reuse the T-154 optimiser-request runs)
goal: Owner, 2026-12-09: keep the expensive view's weight near its 500 EUR level (0.54), instead of rising to 1 at 2000 EUR. Owner's doubt: fast mana (Moxen, Mana Vault, Chrome Mox, Ancient Tomb, Grim Monolith) should make decks win earlier, yet 1000 EUR won less than 500 for Edgar and Atraxa. The T-154 decks hold almost no fast mana below 2000 EUR (Mana Crypt and Jeweled Lotus are banned in Commander), so the drop is tutors and tax engines replacing creatures and removal, not fast mana.
acceptance:

- the weight never exceeds its 500 EUR value above 500 EUR; budgets up to 500 build as before (tested). Check that capping does not remove fast mana the page itself plays heavily (Ancient Tomb 47 % of Edgar's expensive decks); say what changed at 1000 and 2000 for the five commanders.
- Forge A/B, 360 games per deck, same opponents, seats and seeds, Edgar and Atraxa and one more: the 500 EUR deck against the same deck plus a fast mana package (every legal fast mana that fits: Mox Diamond, Chrome Mox, Mox Opal, Mox Amber, Mana Vault, Lotus Petal, Ancient Tomb, Grim Monolith, each replacing the weakest ramp or filler card), and the 2000 EUR deck with and without the cap. Report win rate and winning turn with intervals. A package that does not win more is a finding (the AI may misuse Mana Vault's drawbacks and Chrome Mox's imprint), not to hide.
- optimiser-request runs must not overwrite the night's results (T-156 first, or write to their own files).

commands: pnpm check && pnpm test && pnpm build

### T-150 Ask before leaving an unsaved deck

phase: P2 · priority: 3 · deps: T-145 · model: sonnet/medium · status: todo
paths: apps/web/src/lib/deckbuild/, apps/web/e2e/deck-build.spec.ts
goal: Leaving the builder through a link (navigation, "Your decks (n)", "Goldfish this deck") or closing the tab drops an unsaved deck without asking (older than T-145).
acceptance:

- in-app navigation and tab close ask first when an unsaved deck has changes.
- deleting the open deck, then switching, asks too.

commands: pnpm check && pnpm test && pnpm build
notes: nit from T-145 review: syncUrl and newDeck call native history.replaceState; use replaceState from $app/navigation.

### T-151 Cheapest price ignores cards you cannot play

phase: P2 · priority: 1 · deps: none · model: sonnet/medium (review opus/high) · status: done (merged 43c0d2d; data run 48002291255, Badlands 338.27)
paths: packages/data/src/, packages/data/test/
goal: Seen during T-148 on the data branch: Tundra 0.25 EUR, Badlands 0.02 EUR (Underground Sea 280 EUR). The cheapest price probably comes from printings that are not tournament legal or not real cards (gold border, Collectors' Edition, 30th Anniversary, oversized, art series, digital), so the upgrader would suggest buys at a false price. Find the cause first.
acceptance:

- such printings never set a card's price (test with fixtures for each kind).
- after a data-nightly run, Badlands, Tundra and other original duals show plausible prices on the data branch.

commands: pnpm check && pnpm test && pnpm build

### T-152 Big-budget decks: follow-ups from the T-149 review

phase: P2 · priority: 2 · deps: T-149 · model: opus/high (review opus/high) · status: todo
paths: packages/core/src/build/, packages/core/src/upgrade/, packages/core/test/, apps/web/src/lib/deckbuild/, apps/web/src/lib/upgrade/
goal: Fix what the T-149 reviewer left as non-blocking.
acceptance:

- a bigger budget is not slower in the goldfish: Edgar +0.11 and Zethi +0.06 turns at 2000 vs 50 EUR, Meren +0.08 at 2000 vs 200 (Legion's Landing and Carmen keep the ramp tag and take slots two Talismans had).
- big budgets leave most money unspent (Edgar spends 375 of 2000 EUR; 5000 builds the same deck as 2000): check this is justified.
- the deck's theme is protected: Atraxa at 2000 runs 5 or 6 tutors and swaps infect cards for generic staples.
- repeating Treasure makers (Tireless Provisioner, Galazeth Prismari, Bootleggers' Stash) and Basalt Monolith: decide whether they are ramp.
- Mana Drain and similar never show "Fills a ramp gap" where Tagger's ramp tag survives.
- a build or budget change probably takes about 1 s on a phone; Lighthouse was not run on the builder or upgrader pages.
- the card-pool caches are keyed on the array object (stale if it is mutated in place).

commands: pnpm check && pnpm test && pnpm build

### T-153 Fetch what expensive decks play

phase: P2 · priority: 1 · deps: T-149 · model: sonnet/medium (review opus/high) · status: done (92e6275)
paths: packages/data/src/edhrec/, packages/data/test/ or the colocated tests, .github/workflows/ data workflows, packages/core/src/rank/types.ts
goal: Owner feedback 2026-12-08: "it doesnt have to be only faster, there is lots of expensive high value cards. If edhrec or moxfield list any cards that are expensive but make the deck more reliable, faster, higher the chances of winning, then builder should consider if budget allows and its compatible with the deck". Popularity over all decks hides expensive cards because many players cannot afford them. EDHREC has a "Budget: Expensive" view per commander (the most expensive 10% of its decks); store its cards next to the normal list.
acceptance:

- first confirm the JSON address and shape of the expensive view in Actions (sessions cannot reach EDHREC; the address is not verified).
- for each fetched commander and pair: inclusion and synergy from the expensive view, in the data file the app already loads or a lazy one; missing pages are fine; size stays within the existing ceiling.
- same politeness as now (1 request per second, weekly, stop on blocking). This adds about one request per commander.
- a data run publishes it and a spot check shows cards for 3 commanders.

notes: Moxfield has no official public API as far as a search found; do not scrape it without its permission.
commands: pnpm check && pnpm test && pnpm build
result: lazy file edhrec-expensive.json.gz, parser parseEdhrecExpensive (core/src/rank/types.ts). Review nits: a run that stops early replaces last week's fuller file; extra commanders and pairs are tried last.
data run 48173121363 (2026-12-08): 500 of 500 expensive views written, 0 missing, 2.39 MB. Spot check: Atraxa 4705 decks, Edgar Markov 5356, Thrasios + Tymna 1164, dual lands and tutors on top.

### T-154 The builder buys expensive cards that make the deck better

phase: P2 · priority: 1 · deps: T-153 · model: opus/high (review opus/high) · status: done (2c9cee8, CI green; report docs/upgrade-budget-report.md; non-blocking review nits in STATE.md)
paths: packages/core/src/build/, packages/core/src/upgrade/, packages/core/test/, apps/web/src/lib/deckbuild/, apps/web/src/lib/upgrade/
goal: Same feedback. "Better" is more reliable, faster or more likely to win, not only faster in the goldfish (which cannot see interaction, protection or card quality).
acceptance:

- cards that expensive decks of this commander play are candidates when affordable, in colour identity, legal and fitting the deck.
- price only limits what fits the budget. Remove the T-149 rule "a swap must gain 0.1 plus 0.1 per 100 EUR": it leaves out every card above about 300 EUR and contradicts T-149's own design ("judged without a price penalty"). Remove its UI sentence too.
- a large budget gets used while worthy cards remain; what is left over is explained. Owner, 2026-12-09: unspent money is fine; never force spending that brings no real benefit.
- small budgets keep today's behaviour; lasting mana sources are not traded for one-shot cards; the deck's theme is kept (see T-152).
- report real-data decks at 50, 200, 500, 1000, 2000 and 5000 EUR with every upgrade listed, for 5 commanders (at least one costly one, such as The Ur-Dragon or Vivi Ornitier), for the owner to judge. Games stay at 0 to 2000.
- owner, 2026-12-08: "the best way to check is to play the deck and test it. Better decks win faster and more often." Run Forge games in Actions for at least 3 commanders: the 0, 200, 500, 1000 and 2000 EUR versions against the same opponents and seeds plan; report win rate and win turn with confidence intervals and the game counts. A bigger-budget deck that does not win more is a finding to explain (the AI may misplay combos and counterspells), not to hide.

Owner's logic, 2026-12-09 (agreed, with refinements): super expensive cards are extras on top of a working deck.

1. Foundation first: lands and colours, ramp, draw, removal, win condition and combo pieces, theme.
2. A premium card competes once the foundation is complete, or earlier if it is itself an engine or combo piece, or nothing cheaper does that job.
3. Judge an expensive card by what it adds over the best cheaper card that does the same job, not by its quality alone.
4. One expensive card against several cheaper ones: compare total improvement; marginal swaps must not add up to look better than a real one. Unspent money is fine.
   Tests should show a case each way (a 500 EUR budget with a gap-filled and a gappy deck).

commands: pnpm check && pnpm test && pnpm build
notes: the data is edhrec-expensive.json.gz (T-153), not loaded by the app yet. parseEdhrecExpensive checks only the outer shape, so guard each entry. Samples are small for rarely played commanders and pairs; weigh by deckCount.

## Phase 9: the lab as a 3D world (owner request 2026-12-09)

Research and stack: docs/immersive-3d.md. Reference art brief: docs/higgsfield-brief.md (the owner runs it by hand).
Decided: press space (or tap/click/Enter) to enter; sound and ambience on every action; non-commercial, so
ElevenLabs free plan sounds are allowed with a credit line. Open: full 3D or flat UI on phones.

### T-158 3D spike: persistent stage, nucleus gate, collection vortex

phase: P9 · priority: 2 · deps: none · model: opus/high (review sonnet/medium + visual review) · status: todo
paths: apps/web/src/lib/stage/ (new), apps/web/src/routes/+layout.svelte, apps/web/src/routes/collection/+page.svelte, apps/web/package.json, pnpm-lock.yaml, apps/web/e2e/stage.spec.ts (new), docs/immersive-3d.md (results section only)
goal: Prove the docs/immersive-3d.md architecture before any art: one persistent Threlte 8 canvas (three r187 pinned, WebGLRenderer) behind the layout, loaded by dynamic import after first paint. A "Press space to enter" gate shows a rough nucleus (five mana-colour discs orbiting a core, placeholder shader) that opens on space/tap/click/Enter. On /collection the owned cards float in a vortex grouped by colour identity: one InstancedMesh, Scryfall small images in an atlas built in a worker. Click a card: it flies forward, spins, enlarges to the normal image, and the existing Detail panel opens beside it; Escape returns it. Foil cards use holospot (MIT). Filtered-out cards dissolve (noise threshold plus embers). Three quality tiers (full / lite / flat), with flat forced by prefers-reduced-motion, no WebGL2, or a toggle. Flat = today's UI. Placeholder sounds (Kenney CC0) for enter, select and dissolve through Howler, muted until the gate, with a mute toggle.
acceptance:

- flat mode: every existing e2e spec passes unchanged.
- /collection with 2,000 real cards (data branch fixtures): 60 fps desktop Chrome, at least 30 fps on a mid phone (Playwright CPU/GPU throttle or a real device; say which), measured and written in docs/immersive-3d.md.
- Lighthouse on /collection: perf >= 90, a11y >= 95; axe: no serious/critical; three.js is not in the first-load JS.
- keyboard only: space/Enter enters, Tab reaches every card action via the DOM layer, Escape closes the focused card.
- deterministic screenshots: ?still=<seconds> freezes animation time; Playwright screenshots at 390/768/1440 px, both themes.
- the stage never unmounts between routes (test: canvas element identity survives navigation).

commands: pnpm check && pnpm test && pnpm build && pnpm --filter web e2e
notes: Use the frontend-design skill. Read only docs/immersive-3d.md §2-3 and §6. Card images are Scryfall CDN, unaltered (CORS is open). pokemon-cards-css is GPL-3.0: do not copy it. Escalate to Fable if the nucleus or dissolve shader fails review twice.

## Phase 8b: rules-enforced pod table (owner request 2026-12-15, swarm session)

done = merged to main and reviewed by a different agent. Docs: docs/rules/*.md, docs/table-session.md, docs/bracket-model.md.

- T-141 table state; T-160 combat; T-161 turn/priority/stack; T-162 mana; T-163 state-based actions; T-164 setup; T-165 targeting; T-166 and T-166b effects parser + interpreter (57.7% of the top-3000 cards fully parsed, rest Manual): done.
- T-171 rules engine (strict/assist/off, manual-resolution windows, fuzz 100 games); T-172 effects runtime (58% of resolutions automated in the fuzz, a safety net opens manual windows for unapplied replacement/static effects); T-174 bot seats (basic bot wins 81% vs 3 random); T-180 scenario corpus (148 rules scenarios, 18 engine bugs fixed; open gaps in docs/rules/engine-gaps.md): done.
- T-143 session layer; T-175 engine + bots in the session (lobby rule mode, add bots, away/stand-in); T-142 table screen /lab/table (the old connection test is now /lab/table/check): done. Visual review: independent score 7.6 before the last fix round, no independent re-score after it; CI axe/Lighthouse results for /lab/table not yet seen.
- T-147, T-150, T-152, T-157, T-170 (brackets), T-173 (builder fixes + bracket picker, no screenshots of the two selects), T-178 (903.5e/903.11a deck validation), T-179 (CI fixes): done.
- Open: T-181 independent visual re-review of /lab/table at 390/768/1440 both themes + Lighthouse; T-182 engine gaps list (docs/rules/engine-gaps.md B/C items: triggers with no engine event, alternative costs/convoke/delve, spell copies, extra combats); T-183 effects coverage beyond 58%; T-184 dedicated scry/search/may screens and engine refusal messages with CR numbers in the UI; T-185 spectators and host transfer; T-186 engine-vs-Forge cross-check; T-187 T-152 real-data gate (Meren 1000 vs 50 EUR +0.14 turns) and Thrasios 50 EUR 54 lands.

### Cards, session 2026-12-15b

### T-188 Flaky e2e on main (stale-deploy reload count, table target tap)

phase: P8b · priority: 1 · deps: none · model: sonnet/medium · status: done (merged c152f774, reviewed)
paths: apps/web/e2e/stale-deploy.spec.ts, apps/web/e2e/table.spec.ts, apps/web/playwright.config.ts (only if needed)
goal: CI run 49501020858 on main failed two tests that passed one commit earlier (same code): `stale-deploy.spec.ts:94` (expected 2 page loads, got 1) and `table.spec.ts:296` (`targetTapped` false: the random game never offered a targeted spell). Make both deterministic, not retried.
acceptance:

- stale-deploy: find the race (read apps/web/src/lib stale-deploy code + the route handler in the test) and fix the test or the code so the reload count is stable; 10 consecutive local runs green.
- table.spec: the phone-width target tap no longer depends on what the random game deals (seeded game, a fixed first hand, or a dedicated step that sets up a targeted spell); 5 consecutive local runs green.
  commands: PW_CHANNEL=chrome, hand-started preview (BASE_PATH=/edh-lab vite preview --port N), `pnpm --filter @edh-lab/web exec playwright test e2e/stale-deploy.spec.ts --repeat-each=10`; then pnpm check && pnpm test && pnpm build.
  notes: see ops/HANDOFF.md gotchas (Windows Playwright). Do not add blanket retries.

### T-181 Visual re-review of /lab/table (independent)

phase: P8b · priority: 1 · deps: none · model: sonnet/high (review) then sonnet/medium (fixes) · status: fixes done on t/T-181-fix, third-pass review pending
paths: review only: apps/web/src/lib/table/ui/**, apps/web/src/routes/lab/table/**; fixes: same plus apps/web/e2e/table.spec.ts
goal: Score /lab/table (lobby, mulligan, board, stack, decision dialog, manual window, blockers, zone dialog, card sheet) at 390/768/1440, dark and light, with real art. 1-10 on hierarchy, typography, spacing/alignment, colour and MTG authenticity, states, responsiveness, polish. Pass = average >= 8, none < 7. Also axe (no serious/critical) and Lighthouse perf >= 90 / a11y >= 95 on the table route (CI only measures the home page: run Lighthouse locally on /lab/table lobby and on a started game, and extend scripts/ci/lighthouse.mjs to include /lab/table if cheap).
acceptance:

- written scores and a numbered issue list in docs/visual-review-table.md
- all issues scoring < 8 fixed by a different agent, re-reviewed by a third pass
  commands: see T-188 commands for the Windows Playwright setup.
  notes: pass 1 scored 7.2 (docs/visual-review-table.md). All 19 defects fixed on t/T-181-fix (see "Fixes" at the end of that file); axe 0 violations in 20 states x 2 themes x 2 widths, table start screen Lighthouse 98/100. Third pass: re-capture with the same harness (a scratch spec built from table.spec.ts helpers, SHOT_IMAGES=1) and score again; new e2e: an eliminated seat runs axe in both themes, and at 1440 x 900 your battlefield and hand heading are on screen.

### T-182a Engine: trigger events that have none (B items)

phase: P8b · priority: 2 · deps: none · model: opus/high · status: done (merged bfb72644, reviewed by opus)
paths: packages/core/src/engine/** (not bots/), packages/core/test/engine/**, docs/rules/engine-gaps.md, docs/rules/engine.md
goal: docs/rules/engine-gaps.md open B items: engine events for discards, searches (library search), tapped/untapped, tapped for mana, cycled, counters put, class level, so triggers like "whenever you discard a card" (Archivist of Oghma-style, Waste Not, Rattlechains) fire at the moment of the event, not as a reminder when the permanent enters; and the monarch passing by combat damage (CR 726.2) updating the runtime's record.
acceptance:

- each new trigger event has a test whose title names its CR number (e.g. CR 701.8 discard, CR 701.19 search)
- the old "reminder when it enters" path remains only for events still without an engine event
- ENGINE_FUZZ=100 and EFFECTS_FUZZ=30 stay green; automated-resolution percentage in the fuzz does not drop
- engine-gaps.md updated (items moved to Fixed)
  commands: pnpm --filter @edh-lab/core test; ENGINE_FUZZ=100 pnpm --filter @edh-lab/core test fuzz; pnpm check && pnpm test && pnpm build
  notes: real cards for tests: git fetch origin data --depth 1. Work additive; do not break the web adapter (apps/web/src/lib/table/engine) types.

### T-182b Engine: alternative costs, convoke/delve, extra combats, spell copies

phase: P8b · priority: 2 · deps: T-182a · model: opus/high · status: done (merged d5ff694b, reviewed by opus; see docs/rules/engine-gaps.md for what stays by hand)

### T-184 Dedicated scry/search/may screens, refusal rule numbers, effects runtime in the table

phase: P8b · priority: 2 · deps: T-181 · model: sonnet/high · status: done (merged with T-181 fixes; independent opus review approved). Note: engine.effectsRuntime is now wired into the table (spells resolve automatically when the interpreter can read them). Core refusals without a CR number are listed in docs/table-session.md.

### T-189 Table visual follow-ups (pass 6 leftovers)

phase: P8b · priority: 3 · deps: T-181 · model: sonnet/medium · status: todo
paths: apps/web/src/lib/table/ui/**, apps/web/e2e/table.spec.ts
goal: from docs/visual-review-table.md pass 6: (1) a busy battlefield (8+ permanents) pushes the hand below the first screen at 1100-1440 (cap battlefield height or shrink cards; add an e2e with 8 permanents); (2) hand cards only 80-90 px at 1100-1250 (rules text unreadable, no hover on tablets); (3) 768-1099: your zone and hand are below the first screen (fold opponents to summary rows); (4) 768-1099 open manual sheet covers your battlefield and hand; (5) hover zoom covers the command zone at 1100; (6) table e2e game test takes ~4.3 of its 7 min limit (flaky risk): speed up or raise the limit.
acceptance:

- re-score >= 8 on every group by an independent reviewer

### T-190 Four-player table: Arena-style board, motion and friends-first UX

phase: P8b · priority: 1 · deps: T-181 · model: fable/high · status: done (merged 9eec0809 on 2026-12-16 after an independent review APPROVE, ops/reports/T-190-review.md; fallback board, no further visual investment)
paths: apps/web/src/lib/table/ui/**, apps/web/src/lib/components/** (only new shared bits), apps/web/e2e/table*.spec.ts, docs/table-4p-design.md
goal: the owner will play /lab/table with three friends. Make a 4-seat game look and feel like MTG Arena's board (references: C:\Users\kamil\Downloads\mtg-arena-1.jpg, magic-the-gathering-final-fantasy-1-1920x1080-5e721ef41dea.png, mtg-arena-gameplay-attack-target.webp): one shared themed mat, a glowing portrait medallion with the life total per player, stacked lands and tokens (x4 badges), tapped-card turns, attack lines, target arrows, big hover zoom, hand fan. Then add motion. Keep every rule, prompt and refusal working: this is presentation only (do not touch packages/core or the session code).
acceptance:

- 1100px and wider: all four boards are on screen at once with the viewer at the bottom and the three opponents across the top (or a cross layout if it reads better); each seat has a medallion (commander art crop, name, life, hand/library counts, poison, commander damage received per source); the active player has a spotlight, the player holding priority a ring, the seat the game waits on a pulse; an eliminated seat greys out with a skull.
- opponents' lands and same-name tokens stack with an xN badge (like Arena); creatures in front, lands behind; opponent boards stay readable at 8+ permanents.
- a human friend is told apart from bots at a glance; each seat has a colour plus a name (not colour alone); the log lines carry the seat colour.
- 768-1099 and phone: opponents fold to summary rows (T-189 items 1-4 folded in: your zone and hand reach the first screen, manual sheet does not cover your board).
- motion (all off under prefers-reduced-motion, and cheap: transform/opacity only, no layout thrash): life total ticks with a red/green flash, turn banner ("Your turn" / "<name>'s turn"), cards fly from hand/library to the battlefield or the stack, resolved spells leave the stack, destroyed permanents dissolve toward the graveyard, tapped cards rotate smoothly, attackers lunge and an SVG attack line runs from each attacker to the defender's medallion, targets get an arrow from the source, damage numbers float up, eliminated seat animation, game-over banner.
- docs/table-4p-design.md records the layout and motion decisions with the references used.
- visual review by an independent agent >= 8 average and no score < 7 at 390/768/1100/1440, both themes, with 4 seats (3 bots) and a busy board (8+ permanents each); axe 0 serious/critical; Lighthouse table perf >= 90, a11y >= 95; table e2e still passes and takes under 6 min.
  commands: pnpm check && pnpm test && pnpm build; PW_CHANNEL=chrome pnpm --filter @edh-lab/web exec playwright test table (see HANDOFF gotchas)
  notes: docs/visual-review-table.md has the pass 6 scores and open issues; docs/table-session.md the session model. Seats come from the engine view (up to 4). Folds in T-189.

### T-193 Earthbend and animate-a-permanent (owner playtest bug)

phase: P8b · priority: 1 · deps: T-172, T-182 · model: opus/high · status: done (merged to main 55903956; follow-ups: T-198 costs in resolutions, can't-block enforcement, flow.ts Saga CR cites)
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**, and only small hunks in apps/web/src/lib/table/** (T-190 is rewriting apps/web/src/lib/table/ui/GameBoard.svelte and ManualWindow.svelte on branch t/T-190: put new UI in NEW files and touch the existing ones by a few lines at most so the merge is easy)
goal: the owner could not use an Earthbend ability in a game: there was no way to turn a land into a 0/0 creature with haste that is still a land. (1) Automate Earthbend N (CR 701.66a: "Target land you control becomes a 0/0 land creature with haste in addition to its other types. Put N +1/+1 counters on it. When that land dies or is put into exile, return it to the battlefield tapped under your control."; 701.66b: abilities that trigger whenever a player earthbends trigger when the delayed trigger is created) in the effects parser and runtime, as a spell/ability effect and as a cost word where it is one, for every card with Earthbend in the data branch (Badgermole Cub, Toph and the other Avatar cards: list them from cards.v2.json.gz on the data branch). (2) A generic manual action for what is not parsed: in the manual window, "Make a permanent a creature" with base P/T, haste yes/no, keeps its types, +1/+1 counters, and duration (permanent or until end of turn), so animate-land effects (Awaken, Nissa, Animate Land style) are never blocked again; assist/off modes only as the existing manual rules allow, logged as an override. (3) Check Waterbend (701.67, tap artifacts/creatures for generic mana) and Airbend (701.65) in the same way: automate if it is cheap, otherwise make sure a manual window opens and list them in docs/rules/engine-gaps.md.
acceptance:

- unit/scenario tests with real cards, each title citing its CR number: CR 701.66a Earthbend makes the land a 0/0 land creature with haste, with N counters; CR 613.1d it keeps the land type (can still tap for mana); CR 611.2a it stays a creature until it leaves (not until end of turn); CR 702.10a haste lets it attack the turn it was made; CR 704.5f Earthbend 0 dies and returns tapped; CR 701.66a it returns tapped under your control when it dies or is exiled, as a land only; CR 701.66b earthbend triggers; CR 122.1b counters; also a land that was already a creature, a land you do not control is not a legal target, a copy effect or bounce (it leaves and returns as a plain land)
- the corpus scenario (packages/core/test/engine/corpus) gets an Earthbend game that plays through submit() with the effects runtime
- the table (web) shows the earthbended land as a creature (P/T with counters, summoning-sickness hint gone because of haste) and the manual window has the new action; web unit tests for it; an e2e only if cheap (the table e2e budget is tight: 6 min limit)
- docs/rules/engine-effects.md, effects.md coverage numbers and engine-gaps.md updated; fuzz (100 games) still passes
  commands: pnpm --filter @edh-lab/core test (re-run alone if load timeouts), pnpm check && pnpm test && pnpm build
  notes: owner's words: "It looks like I cannot really use earthbend ability in the game, no way to turn land into 0/0 creature with haste that's still a land". Engine notes: docs/rules/engine.md, engine-effects.md, effects.md (the unsupported clause table lists 'Earthbend N' with 5 cards), cost.ts already knows Earthbend/Waterbend/Airbend as cost words. The data branch rules.txt.gz has the CR text (701.65 to 701.67).

### T-183a Conditional enters-tapped lands and ETB replacements, no manual window

phase: P8b · priority: 1 · deps: T-172 · model: opus/high · status: done (merged 32aa1933, 2026-12-16, review APPROVE round 2)
paths: packages/core/src/rules/effects/**, packages/core/src/engine/**, packages/core/test/**, docs/rules/**
goal: the owner played a land that enters tapped unless they control a basic land and had to resolve it by hand. Every "enters tapped unless" / "enters tapped if" land and every simple "as it enters" replacement must resolve with no manual window; a prompt is only for a real choice (shock lands: pay 2 life yes/no; "reveal a land card from your hand"; "choose a basic land type"). The condition is checked as the land enters (CR 614.1c, 614.12: the permanent is not yet on the battlefield, so "other lands" and "basic land" exclude itself).
acceptance:

- list from the data branch every card whose text matches enters tapped (unless|if) / enters with / "as ~ enters" patterns (cards.v2.json.gz), group them by condition shape, implement each shape in the parser and runtime (check lands, fast lands "two or fewer other lands", slow lands "two or more other lands", battle lands "two or more basic lands", "a basic land", "a Town", reveal lands, bond lands "two or more opponents", cycling and snow variants, "unless you pay N life", "unless it's turn N", "any player controls", Gate/Cave/Desert style types) and add a scenario test for EVERY real card in each shape (title cites CR 614.1c or 614.12 and names the card)
- no manual window opens for them (corpus assertion: windows opened = 0); where a real choice exists the existing prompt screens are used
- the simple ETB replacements next to them: enters with counters, "enters tapped" always, as-enters choose a basic land type or colour or creature type (prompt), copy-as-enters stays as it is
- docs/rules/engine-effects.md coverage table and engine-gaps.md updated; the 100-game fuzz still passes
  commands: pnpm --filter @edh-lab/core test (re-run alone if load timeouts), pnpm check && pnpm test && pnpm build
  notes: owner's rule (2026-12-16): "most things should be automatically resolved unless there is a choice the player has to make".

### T-183b Automatic resolution drive: from 58% to 85% of stack resolutions with no manual window

phase: P8b · priority: 1 · deps: T-183a · model: opus/high · status: done (merged 9aee20d3, 2026-12-16, fuzz automation 76.2% -> 93.2%, review rounds 1-2 APPROVE)
paths: packages/core/src/rules/effects/**, packages/core/src/engine/**, packages/core/test/**, docs/rules/**
goal: close as many automatic-resolution gaps as possible. Rank the unsupported clause table in docs/rules/effects.md and the manual-window reasons in a fuzz run by how often they occur in real Commander decks (weight by EDHREC popularity from the data branch and by the owner's decks), then work down the list. Safety-net windows for unapplied static and replacement effects are the second target (cost reducers, "if would die, exile instead", prevention, "can't" effects, "enters with" effects, as-enters choices). Everything that is a real choice gets a dedicated prompt, not a manual window: scry, search, may, mode, order, X, divvy, vote, choose a card type or name.
acceptance:

- the fuzz report prints the share of resolutions with no manual window; before 58%, after >= 85% (or the next clauses are each under 1% of resolutions: say so with the numbers)
- every new clause has a CR-numbered test with real cards; classify every remaining manual window as real-choice or parser gap in docs/rules/engine-gaps.md, with card counts
- no regression in the 148 corpus scenarios; the 100-game fuzz passes; the web table still shows the manual window for what remains
  commands: pnpm --filter @edh-lab/core test, pnpm check && pnpm test && pnpm build
  notes: split the work in sessions by clause family; keep every merge small. Earthbend (T-193) and animate-a-permanent are being done separately.

### T-194 The playtest in the 3D pod room: Arena-style, scenery over interface

phase: P8b · priority: 1 · deps: T-191 (rooms and the pod room), T-190 merged to main (the pile and tile helpers, the engine session client stays the same) · model: fable/high · status: todo
paths: apps/web/src/lib/world/** (new folder table3d/), apps/web/src/routes/world/+page.svelte (small hunks), apps/web/src/lib/table/** (reuse; additive changes only), apps/web/static/** for assets
goal: the whole playtest happens inside the pod room of the 3D world (concept stills for every interaction: edh-lab-art/gameplay/g1 to g6), with the engine and the T-141 session untouched (HostSession/GuestSession, engine/1, bots, friends by link). Branch: t/T-194 from the finished t/T-191-rooms, and merge main into it first (the prototype has no engine or table client; its diff to main is additive, see docs/immersive-rooms.md). Everything stays on the prototype lineage: NOTHING of the 3D world is merged to main until the owner says it is 100% ready (DECISIONS 2026-12-16); main stays the usable app, and the prototype pulls main in from time to time. Owner's spec (2026-12-16), as written: scenery, less UI; play a card by dragging it to the battlefield; hovering over a card shows what it does (no click needed unless you act with it); double tap on a land adds the chosen mana (choose only when there is a choice); tap on a card that can attack or has an ability opens an action menu to choose either; mana crystals/orbs appear as you get mana or tap for mana.
acceptance:

- GAMEPLAY CAMERA (owner 2026-12-16): in play the camera is HEAD-ON and HIGH above the table (about 75 to 80 degrees down, nearly top-down, not first person) centred on the field disc, like the Arena screenshot / a digital card game board (concept still: edh-lab-art/gameplay/g9-play-camera-topdown.png is the target; g7 was too low), and EVERY card on it, yours and the opponents', is turned to face the viewer and is readable (never seen from behind or edge-on; tapped = turned 90 degrees; opponents' rows mirrored so their lands are behind their creatures as seen from you); the standing cards of the beauty shot are only for the idle room. Concept stills: edh-lab-art/gameplay/g7-play-camera.png (angle and readability), g8-drag-no-hand.png. A dragged card floats with a gold light trail and a glow on the legal spots: NO hand, no fingers, no drawn cursor.
- MINIATURES on the field (owner 2026-12-16): cards played to the battlefield are the small tile versions, as in the Arena screenshots and as the main app's HTML table already does (art crop with name strip and power/toughness, counters and status as small badges: reuse its look and its helpers from apps/web/src/lib/table/ui, TableCard.svelte / OppPermanent.svelte / model.ts, once T-190 is merged to main); hovering any of them shows the REAL full card large; this saves a lot of space on the disc
- PILES: identical lands stack on top of each other as one pile with the amount in a counter badge at its top right, not side by side; identical tokens pile the same way unless one differs (different counters, damage, attachments, controller, tapped state, summoning sickness, face-down...); tapping one card of a pile takes THAT card off the pile (it shows tapped next to it) and the count drops; a tapped card never merges back into the untapped pile; use the same pile rules as the HTML table (model.ts pileTokens / pile helpers and their tests, which also hold the controller and attachment rules from the T-190/T-195 reviews)
- LOOK AT AN OPPONENT: a button (and a key and a tap on their ghost) that swings the camera round the table to that player's side so you see THEIR board head-on with their cards facing you, then another button/Escape swings back to your seat; the camera orbits the disc smoothly (about 0.8 s), always keeps the disc centred, works on touch (a seat selector with the three opponents' names and life), and never changes whose cards you can act on
- the field disc (T-191) is the battlefield: four quadrants, lands behind and creatures in front, cards as real 3D card meshes with the real Scryfall images (check CORS and cache; atlas or per-card textures; lite setting for phones), tapped cards turn, stacks of identical lands/tokens pile with a count, +1/+1 counters and damage shown on the card
- hand: a fan at the bottom of the view; drag a card up to the field to play it (legal drops glow; a land goes to the land row; a spell with targets then asks for them with a glowing arrow; payment is automatic unless there is a choice); drag back or Escape cancels
- hover (pointer) or long-press (touch) on any card in the world shows a large readable card with its text; no click needed. In your own hand fan the hovered card rises out of the fan toward the camera, straightens and lights up so it can be read (owner, 2026-12-16); on the field it shows a large floating copy beside the disc (concept stills: edh-lab-art/gameplay/g2-card-hover.png, g6-hand-hover.png)
- double tap/click on a land taps it for mana: one colour taps at once, a land with a choice opens a small radial of colour orbs; every mana produced appears as an orb above the player's seat pool and is spent or fades with the step
- tap on a card that can attack or has an activated ability opens a radial action menu (Attack / each ability); with nothing to do it does nothing; attackers and blockers are chosen the same way (drag a blocker onto the attacker); targets and decisions (scry, search, may, modes) as floating in-world interfaces; only the lobby (invite link, bots, deck picks), the log and chat may stay as a small HTML panel
- seats: ghosts for bots and people (T-191 setSeat), life on engraved plates, the phase as a rune ring round the disc, priority and the seat being waited on lit; the room reacts to events (T-191 room.react); effects art from edh-lab-art/table-art/web (slash, heal, damage, cast, dissolve, shield) on the matching events; sounds cues
- automatic by default: auto-pass when nothing can be done, auto-resolve, no confirm dialogs for things the rules make forced
- scripted e2e on a production build: a 4-seat game with three bots in the 3D room: drag a land, double-tap for mana, drag-cast a creature, attack through the menu, bots play on; no console errors; frame times at 1440 and 390 px; screenshots; no visual review score gate (owner decision 2026-12-16), but an independent code review and a recorded demo for the owner
- the HTML /lab/table on main stays the app people use until the 3D world is released; once released it stays as the fallback (no WebGL, assistive tech, very small phones)
  commands: pnpm check && pnpm test && pnpm build, the new e2e on a production preview
  notes: docs/immersive-handoff.md, docs/immersive-rooms.md (T-191), docs/rules/table.md, docs/table-session.md. The owner reviews by playing: give him a ?auto=1&station=4 link and a bot game that starts in one click.

### T-195 Triggers fire for the wrong player (owner playtest bug)

phase: P8b · priority: 1 · deps: T-172, T-182a · model: opus/high · status: done (merged fff471ee + 0588f9f4, 2026-12-16; reviews 1-4, review 4 APPROVE)
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**
goal: in a real game (the owner is seat 0, three bots in the other seats) (1) the table asked the owner to resolve by hand the triggers of the OPPONENTS' Suki and Katara every time the owner played a card: those are "you" triggers of the opponents (Suki, Courageous Rescuer: "Whenever another permanent you control leaves the battlefield during your turn, create a 1/1 Ally"; Katara, Waterbending Master: "Whenever you cast a spell during an opponent's turn, you get an experience counter"), they must not trigger on the owner's actions at all; (2) the owner's own Lotus Cobra ("Landfall: whenever a land you control enters, add one mana of any color") did NOT trigger when the owner played Arid Mesa (and should trigger again when the fetched land enters). So who "you" is, and whose permanents "you control" covers, is evaluated for the wrong player somewhere between the trigger event, the parsed trigger condition and the runtime. Find the root cause (systematic-debugging skill: reproduce first), fix it, and make the whole class impossible.
acceptance:

- scenario tests through submit() with the effects runtime, real cards, in a 4-seat game, run for the human in seat 0 AND seat 2 (to catch index/seat mixups): CR 603.2 + 207.2c the Lotus Cobra of the player who plays Arid Mesa triggers (mana of any colour: a colour prompt is a real choice), and again for the land it fetches (CR 701.23 search, 603.2); CR 603.2 opponents' Lotus Cobras do not trigger for it; CR 603.2 the opponent's Suki does not trigger when someone else's permanent (the Mesa sacrificing itself) leaves the battlefield, nor in someone else's turn; CR 603.2 the opponent's Katara does not trigger on the other players' spells; the same cards DO trigger for their own controller in the right turn
- a matrix test over trigger templates (you / an opponent / another player / each player / "another permanent you control" / "during your turn" / "during an opponent's turn" / "whenever ~ attacks/dies/enters/leaves/cast/draw/gain life") by (controller of the trigger source, controller of the event object, active player): who triggers, once
- the safety-net manual window ("unreadable trigger") opens only for a trigger that really triggered and cannot be automated, never for a trigger whose condition is false: add a corpus assertion that no manual window opens in a game where only non-matching triggers exist
- the 148 corpus scenarios and the 100-game fuzz pass
  commands: pnpm --filter @edh-lab/core test (re-run alone if load timeouts), pnpm check && pnpm test && pnpm build
  notes: engine trigger events were added in T-182a (docs/rules/engine-gaps.md, engine-effects.md). Landfall handled there? check that playLand and put-onto-battlefield both emit the enter event with the controller. Owner's words: "game is asking me to manually resolve enemy triggers that don't even happen ... it asked for enemy trigger, yet Lotus Cobra's landfall did not trigger when I played Arid Mesa".

### T-196a Rules audit: scan every card, find what is not automated or misfires

phase: P8b · priority: 1 · deps: T-195 (the first bug fix; start the tooling in parallel, the oracle comparison after T-195 lands) · model: fable/high · status: done (merged e76d948c + baseline 80a71b22, 2026-12-16; nightly workflow run by hand once 2026-12-16, run 49788487499)
paths: packages/core/src/audit/** (new), packages/core/test/audit/**, packages/core/package.json (script only), docs/rules/coverage-report.md, docs/rules/engine-gaps.md
goal: the owner's first playtest hit several wrong-player trigger and manual-window problems in minutes. Make sure that class of problem is found by machines, not by playtests. (1) Card scan: run the effects parser over EVERY card of the data branch (cards.v2.json.gz) and write docs/rules/coverage-report.md + coverage.json: per card and ability whether it parsed (kind) or is Manual, grouped by clause shape with card counts, with commander-legal cards weighted by EDHREC popularity; list separately every card whose triggered ability reaches the WORD-MATCHED FALLBACK (engine/effects/triggers.ts manualMatch / unhandled) because these are the ones that can fire for the wrong player. (2) Trigger oracle: an independent, simple, text-derived oracle (it must NOT reuse the parser's code: read 'you control', 'an opponent controls', 'another', 'each player', 'during your turn', 'during an opponent's turn', 'whenever you cast', 'enters/leaves/dies/attacks/blocks/deals damage/draw/gain life/landfall/tapped for mana') that says whether a trigger should fire for an event given (controller of the source, controller of the event object, active player). Generate synthetic 4-seat scenarios for EVERY card with a triggered ability on the battlefield (seat s) against the events that could trigger it (acted by seat o, active player a), run them through the engine with the effects runtime (the bots' manual windows included), and compare with the oracle: report each mismatch as a bug list (fires when it should not / does not fire when it should / opens a manual window although it does not fire). Run it for the human in seat 0 and seat 2. (3) The same for static and replacement shapes that carry a controller ('creatures you control get', 'creatures your opponents control', 'if a creature you control would die'). (4) A script (pnpm --filter @edh-lab/core audit:cards) that can run on GitHub Actions against the data branch, a nightly workflow that publishes the report on the data branch and FAILS when oracle mismatches > 0 or when the number of commander-legal word-matched fallback triggers goes up.
acceptance:

- the report is generated from real data and committed (docs/rules/coverage-report.md summary only; the full JSON stays on the data branch / CI artifact, never bulk data on main)
- the oracle comparison runs over all triggered cards in under 15 minutes on CI; the mismatch list is empty or every remaining entry is a filed gap in engine-gaps.md with its card count
- each mismatch class that is fixed gets a CR-numbered regression test with a real card
- unit tests for the oracle itself with hand-written cases (Suki, Courageous Rescuer; Katara, Waterbending Master; Lotus Cobra; Rhystic Study; Smothering Tithe; Mulldrifter; Blood Artist; Soul Warden; Impact Tremors; Panharmonicon)
  commands: pnpm --filter @edh-lab/core test, pnpm check && pnpm test && pnpm build
  notes: owner's words (2026-12-16): "its my first manual playtest and i already encountered these problems, we need to scan all possible cases so it does not happen again". Related: T-195, T-183a, T-183b.

### T-196b Deck sweep: play real decks, rank every manual window

phase: P8b · priority: 1 · deps: T-195, T-196a · model: fable/high · status: done (merged 97679678, 2026-12-16, review APPROVE round 2; ledger of the first runs in ops/reports/T-196b.md)
paths: packages/core/src/audit/**, packages/core/test/audit/**, scripts/**, docs/rules/**
goal: bot-vs-bot games with REAL decks (the owner's decks first, then the EDHREC top lists of the 100 most popular commanders from the data branch) through the engine with the effects runtime; record every manual window, reminder, refusal and unreadable trigger with card name, reason and game state key, and produce a ranked ledger. The ledger is the work list for T-183a/T-183b (fix the top entries first, re-run, watch the number fall). A game must also check invariants every move: no trigger fires for a source whose controller condition is false (use the T-196a oracle), no permanent changes controller by accident, mana pools empty at step ends, state-based actions leave no illegal state.
acceptance:

- pnpm --filter @edh-lab/core audit:decks -- --decks <dir|list> --games N writes ledger.json and a short markdown summary (top 50 windows by frequency per game and by card); runs on CI with the data branch decks
- the owner's own decks: they are kept OUT of the repo (CLAUDE.md: never commit the owner's collection): the script reads them from a local folder (default D:/Claude/edh-lab-private/decks/*.txt, plain Moxfield or MTGA text exports) and prints the ledger to a local file; the first run with the four decks the owner playtested is part of the report
- the invariant checks run in the sweep and fail the run on a violation, with the minimal game seed to reproduce
  commands: pnpm --filter @edh-lab/core audit:decks -- --games 20 --decks <fixtures>, pnpm check && pnpm test
  notes: bots carry out manual windows (docs/rules/bots.md); count those too, they hide parser gaps from the table.

### T-196c "This should be automatic" button on every manual window (main app)

phase: P8b · priority: 2 · deps: T-190 merged · model: sonnet/medium · status: done (merged 02922adb, 2026-12-16, review APPROVE; seed not recorded yet, see T-201)
paths: apps/web/src/lib/table/ui/ManualWindow.svelte (small hunk), apps/web/src/lib/table/ui/** (new small component), apps/web/src/lib/table/report.ts (new), apps/web/src/routes/lab/table/**
goal: when a manual window or a reminder opens, a small "Should be automatic" button records card name, window reason, ability text, turn, rules mode and the game's seed into a list kept in the browser (IndexedDB or localStorage), and a "Copy report" button on the table menu copies the list as text (markdown) so the owner can paste it into FEEDBACK.md without writing it up. No game state beyond the card names, no personal data.
acceptance:

- unit tests for the recorder (dedupes the same card and reason per game), a component test for the button, no layout change to the manual window beyond one small button; axe stays at 0
  commands: pnpm check && pnpm test && pnpm build
  notes: this is the feedback channel for the playtests; it feeds the T-196b ledger.

### T-191b Pod room: close the gap to the painting (ghosts, light, table, cards)

phase: P8b · priority: 2 · deps: T-191 · model: fable/high · status: built (t/T-191-rooms f591197e), owner to look; independent code review pending
paths: apps/web/src/lib/world/** (podroom.ts, podfield.ts, roomkit.ts, room.ts hooks), apps/web/static/proto/**, docs/immersive-rooms.md; branch t/T-191-rooms (worktree D:/Claude/edh-lab-rooms); NOT merged to main
goal: the owner liked the pod and gameplay concepts; T-191 built the structure but the report lists what is off against edh-lab-art/pod-room/pod-hybrid-1.png (compare pictures in edh-lab-art/rooms/compare-*.jpg). Fix, in this order: (1) GHOSTS: replace the mannequin shape with a soft wispy seated spirit. Owner asked my opinion: 3D figure + soft shader (rim light, noise-dissolved hem, volumetric wisps, seat-colour tint, states empty/bot/human/away/out, leans and flares on room.react events) rather than painted clips (clips are fixed-view, 24 fps, hard to recolour or pose per seat, heavy). Route (decided 2026-12-16, corrected the same day): the painting's ghosts are soft glowing translucent HUMAN SILHOUETTES with a bright wispy outline (NOT hooded spirits). Higgsfield multi_image_to_3d is not available on the free trial and every Blender MCP generator is off, so MODEL THE FIGURE OURSELVES (three.js geometry in code, or Blender 5.3.1 which is running with the MCP: execute_blender_code, export a Draco glb): modelling reference = edh-lab-art/ghost/ghost-ref-seated-silhouette.png (neutral seated human on a stone chair); look target = the left crop in edh-lab-art/rooms/compare-crop-ghost.jpg. A simple smooth human figure rendered with a rim-light/noise-edge ghost shader is enough. About 16 Higgsfield credits are left; spend none unless you need one more reference (2 each). (2) Light and mood: the room smaller, warmer and brighter around the table like the painting; (3) table: pale carved stone top, inlaid gold circle; (4) disc: gold-orange, higher, with larger standing cards that carry real art (use card images when a table is running, art-card stand-ins when idle); (4b) FIELD CAMERA: world.command("field","focus") must give the head-on, high, near top-down view over the disc (75-80 degrees, your seat at the bottom edge, the three opponents left/top/right, every card readable from your side, the hand fan along the bottom edge): target edh-lab-art/gameplay/g9-play-camera-topdown.png; the beauty-shot low camera stays for the idle room; (5) fire tablet in gold relief (the tablet art, not red lines); door leaves from the fire tablet art (edh-lab-art/pod-room/pod-D-tablet-opening.png and hall-tablets/tablet-R.png); (6) door sounds: ElevenLabs free plan or procedural cues in sound.ts (seed_audio is blocked on the trial).
acceptance:

- side-by-side crops against pod-hybrid-1.png (ghost, disc, table, tablet) saved in edh-lab-art/rooms/, honestly annotated with what is still off; owner judges by looking
- frame time on a production build measured again at 1440x900 and a phone emulation; lite setting for phones; no console errors at the four sizes
- credits spent and assets generated listed in the report and in edh-lab-art PROMPTS.md
  notes: owner's rules in memory (references first, one quick still to him when unsure, do not rebuild what he rejected: stone deck boxes).

### T-198 Costs paid inside a resolution (pay 2 life, pay {E}{E}) are accepted and nothing is paid

phase: P8b · priority: 2 · deps: T-193 merged · model: opus/high · status: done (merged e90d0ed7, 2026-12-16, review rounds 1-2, edge fixed in round 3 and checked by the orchestrator diff)
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**
goal: found by the T-193 escalation builder: 'you may pay 2 life' or 'pay {E}{E}' during a resolution is accepted and nothing is paid, because kit.pay only pays mana (main does the same). Example: Ambulatory Edifice, paying 2 life leaves its controller at 40 life. Make every cost a resolving ability can ask for payable by the engine (life, energy, counters, sacrifice, discard, exile from graveyard, tap an untapped permanent, mana) with the prompt only when there is a choice, and refuse when it cannot be paid (CR 118.3). Also check whether mana abilities with 'when you do' (Rubble Rouser, Shaun & Rebecca) offer their reflexive at all.
acceptance:

- scenario tests with real cards for each cost type, CR 118.3 / 118.12 in the titles; the T-196a audit and the 100-game fuzz stay green
  commands: pnpm --filter @edh-lab/core test, pnpm check && pnpm test && pnpm build
  notes: engine-gaps.md has it as an open A (priority: the engine gives a wrong result silently).

### T-197 Unreadable triggers that no engine event reaches; "cast … from your hand" automated

phase: P8b · priority: 2 · deps: T-195 · model: opus/high · status: done (merged eaff292a, 2026-12-16, review rounds 1-2; no-event 68 -> 0, window-wrong 346 -> 235)
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**
goal: (1) a trigger the parser can't read and whose words match no event the engine raises never fires at all,
not even as a "check whether this triggers" reminder (0 events in 120 bot-vs-bot games of the owner's decks in
the T-195 review): Terrasymbiosis ("Whenever you put one or more +1/+1 counters on a creature you control"),
Ark of Hunger ("Whenever one or more cards leave your graveyard") and the like silently do nothing. Find every
unparsed trigger shape in the owner's two decks and the fixture decks with no matching `manualMatch` event, and
either read it (parser + an engine event: counters put by a player, cards leaving a graveyard …) or raise a
reminder from the event that can cause it. (2) 14 of the 23 "cast … from your hand" triggers that T-195 turned
into reminders could be automated: the stack records the zone a spell was cast from (`StackDetail.from`), so
`Cast.from: "hand"` (and "from your graveyard") can be checked like "anywhere other than your hand".
acceptance:

- CR 603.2 scenario tests with real cards: Terrasymbiosis triggers (or reminds) when its controller puts +1/+1
  counters on their creature and not for another player's counters; Ark of Hunger when a card leaves its
  controller's graveyard
- CR 601.2, 603.2: "whenever you cast a spell from your hand" resolves automatically for a spell cast from the
  hand and doesn't trigger for one cast from the command zone or graveyard
- the T-195 trigger matrix and the owner's-decks corpus game still pass; corpus and 100-game fuzz pass
  commands: pnpm --filter @edh-lab/core test (one process), pnpm check && pnpm test && pnpm build
  notes: T-195 review (ops/reports/T-195-review.md) has the counts and the instrumentation patches.
  Added after T-195 review 3/4 and the T-196a merge (2026-12-16): (3) Sokka, Lateral Strategist reminds when he attacks alone (needs the declared attackers in the reader); (4) the 15 "cast an instant or sorcery from your hand / mana value 5+" cards (Gale, Dirgur Focusmage, Geist of Regret, Jodah, Lilah, Melek, Myra, Rivaz ...) remind on creature spells: give the cast event its spell object or automate "from your hand" from StackDetail.from; (5) Szarel and Tolls of War (sacrifice during your turn) window-wrong in the audit baseline; (6) "enchanted creature dies or is put into exile" (Kaya's Ghostform): the exile half never reminds (unparsed.ts manualMatch only lets leaves through on "leaves the battlefield" / "dies").

### T-199 Parsed "equipped/enchanted creature dies" never fires (Skullclamp and co)

phase: P8b · priority: 2 · deps: T-195 · model: opus/medium · status: done (merged 7c74a788, 2026-12-16, review APPROVE)
paths: packages/core/src/engine/effects/triggers.ts, packages/core/test/engine/effects/**, docs/rules/**
goal: the parsed check for "enchanted/equipped creature dies" reads the Aura's current attachment, which is already cleared when the creature leaves, so Skullclamp (rank 39), Sticky Fingers, Gift of Immortality, Angelic Destiny, Heirloom Blade and Mask of Griselbrand never trigger. T-195 added `attached` to leave events; use it: call `hostsSource(event, src, Number(obj.id))` at triggers.ts ~83-84. Also Forgeborn Phoenix: the state-based action unequips a reconfigure Equipment (CR 702.151b), Alchemy only, low priority.
acceptance:

- CR 603.10a scenario tests through submit() with real cards: Skullclamp draws two when the equipped creature dies (bolt, in both turns, seats 0 and 2); the same for Sticky Fingers and Gift of Immortality; another player's equipment does not trigger
- core suite, effects fuzz and engine fuzz pass
  commands: pnpm --filter @edh-lab/core test (one process), pnpm check && pnpm test && pnpm build
  notes: found in ops/reports/T-195-review-3.md and T-195-review-4.md (item 4 of the non-blocking list).

### T-200 Entering prompts: search for long lists, own heading, card picture

phase: P8b · priority: 2 · deps: T-183a merged · model: sonnet/medium · status: todo
paths: apps/web/src/lib/table/ui/ModeChoice.svelte, apps/web/src/lib/table/ui/EffectScreen.svelte, apps/web/e2e/table-decisions.spec.ts, apps/web/src/lib/table/**/*.test.ts
goal: the "choose a creature type" prompt (Cavern of Souls, Kindred Discovery style) lists 367 options with no search or type-ahead, says "Choose one mode." / "Use this mode", and shows no card picture because EffectScreen looks the card up through decision.stack. Add a filter box (type-ahead) for lists over ~12 options, use the prompt's own text as the heading, and show the entering permanent's picture. Plain fallback board: no visual gate.
acceptance:

- unit test: the filter narrows 367 types to the typed prefix and keyboard Enter picks the first match
- e2e in table-decisions: play Cavern of Souls, type "gob", pick Goblin; heading is the card's text
  commands: pnpm --filter @edh-lab/web test, pnpm check && pnpm build, the table e2e (2 workers)
  notes: found in ops/reports/T-183a-review.md finding 2.

### T-201 Report recorder: seed and eviction

phase: P8b · priority: 3 · deps: T-196c merged · model: sonnet/low · status: todo
paths: apps/web/src/lib/table/session/host.ts, apps/web/src/lib/table/TableApp.svelte (attach), apps/web/src/lib/table/ui/board.svelte.ts, apps/web/src/lib/table/report.ts, tests next to them
goal: (1) the 'Should be automatic' report has no game seed because the board's view lacks it: add seed: number | null to HostState (set in startGame after kind.create, host.ts ~line 633), copy it into board.seed in TableApp's attach for the host (guests stay null, no protocol change). (2) report.ts add(): when the 200 cap evicts the oldest entry, delete its key from the seen set too.
acceptance:

- unit tests for both; report lines show the seed for a host game
  commands: pnpm --filter web exec vitest run --maxWorkers=1, pnpm check && pnpm build
  notes: from ops/reports/T-196c-review.md notes 1-3.

### T-202 T-198 follow-ups: manual mana tapping during pay prompts, Smothering Tithe's extra question

phase: P8b · priority: 3 · deps: T-198 merged · model: opus/medium · status: todo
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**, apps/web/src/lib/table/ui/MayChoice.svelte
goal: (1) during a pay prompt a player cannot tap mana sources by hand (refused not-now; CR 605.3a allows it): payment is auto-pay only; (2) Smothering Tithe still asks its controller 'the player doesn't?' after the opponent paid: automate; (3) the web 'Yes' button stays clickable when a non-mana cost cannot be paid (MayChoice.svelte: disable it with the reason).
acceptance:

- scenario tests with real cards (CR 605.3a, 118.3); web unit test for the disabled button
  commands: pnpm --filter @edh-lab/core test, pnpm --filter web exec vitest run --maxWorkers=1, pnpm check && pnpm build
  notes: from ops/reports/T-198-review.md follow-up 5 and ops/reports/T-198.md 'still open'.

### T-203 T-183b follow-ups

phase: P8b · priority: 3 · deps: T-183b merged · model: opus/medium · status: todo
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**
goal: (1) GameState.lastKnown keeps the latest batch of left permanents after the stack empties (core.ts ~330-341, types.ts ~626-631): prune on resolution or reword the comment; (2) runtime-effects.ts ~259-264 sourceUnknown finds 'counters on ~' by regex over the ability JSON (key-order fragile): use a typed check; (3) Panharmonicon with Inalla in the command zone opens a 'may change this' window though it cannot apply (CR 603.2d): no window; (4) owner-ledger leftovers: Scythecat Cub, The Earth King, Moraug, Ironwill Forger, Giggling Skitterspike, Kindred Summons, Raise the Palisade (need a choose-a-creature-type prompt), Titan of Littjara under Katara (chosen type not recorded), Horizon Explorer window when a land is put in tapped (untap it instead), Disorder in the Court cost refusal (bot counts one mana per untapped source), EDHREC triggers of Flubs, Xyris, Magda, Kinnan, Breena, Treasure Nabber; Trouble in Pairs split at the first comma; eminence cost reductions (Ur-Dragon, Ur-Sphinx, Efteekay) never applied.
acceptance:

- real-card CR-numbered scenario tests per item; audit --check and fuzz green; the ledger numbers per game fall (report before/after)
  commands: pnpm --filter @edh-lab/core test, pnpm check && pnpm build
  notes: ops/reports/T-183b.md 'Still open' and ops/reports/T-183b-review-2.md nits N1-N3.

### T-204 Trigger leftovers after T-197

phase: P8b · priority: 3 · deps: T-197 merged · model: opus/medium · status: todo
paths: packages/core/src/engine/**, packages/core/src/rules/effects/**, packages/core/test/**, docs/rules/**
goal: (1) window-wrong left: 'plays a land' vs a land put onto the battlefield (Burgeoning), Orcish Bowmasters and Xyris ('except the first one'), tapped / tapped-for-mana subjects (Magda, Kinnan), combat damage 'to you' and modified creatures (Kodama of the West Tree); (2) Terrasymbiosis 'do this only once each turn' is resolved by hand; (3) Murktide Regent's own entering ability makes any graveyard exile a manual window; (4) proliferate adds no counters and opens no window (Steady Progress, Grim Affliction; class A); (5) abilities that work only from the graveyard (Erebos's Titan, Bloodghast, Prized Amalgam, Silversmote Ghoul) never trigger from there; (6) the 179 silent-wrong cards of the audit; (7) the audit has no probes for counters or graveyard moves; 8 enchantment-graveyard cards flagged once the saga tapes join the full audit (Starfield Mystic, Femeref Enchantress ...); (8) counters put in a manual window count as unknown and remind.
acceptance:

- real-card CR-numbered scenario tests per item fixed; audit --check and fuzz green; counts before/after in the report
  commands: pnpm --filter @edh-lab/core test, pnpm check && pnpm build
  notes: ops/reports/T-197.md 'Remaining', ops/reports/T-197-review*.md.
