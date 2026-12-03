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

phase: P0 · priority: 1 · deps: T-002..T-007 · model: (orchestrator) · status: todo
goal: One full orchestrator loop completes unattended: lock, read, dispatch, review, merge, push, release.
acceptance: STATE.md shows the run; Phase 0 gate (preview URL live, CI green) recorded.

## Phase 1 — Card data and collection (cards to be written by the orchestrator)

- T-010 Data: Commander Spellbook combos ingest (weekly) → `combos.json.gz` · sonnet/medium · status: done (2026-12-03)
- T-011 Data: Scryfall otag role lists (ramp, draw, removal, wipe, tutor, counter, protection, recursion, wincon…) → `roles.json` · sonnet/medium · status: done (2026-12-03)
- T-012 Data: Game Changers list + banlist + Comprehensive Rules text into `data` · haiku/medium · status: done (2026-12-03)
- T-013 Web: data loader (fetch `/edh-lab/data/*`, cache in IndexedDB, version check via meta.json) · sonnet/medium
- T-014 Core: collection CSV/text parsers (ManaBox, Delver Lens, Dragon Shield, Moxfield, Archidekt, plain list) with 200-row fixtures each · sonnet/medium · status: done (2026-12-03)
- T-015 Web: collection store (Dexie), import flow, merge/replace, JSON backup/restore · sonnet/medium
- T-016 Web: collection browser — virtualised card grid, filters, totals in EUR · sonnet/medium
- T-017 Core: Scryfall search-syntax subset parser + 50 reference queries · opus/high · status: done (2026-12-03)
- T-018 Web: deck check page — paste a list, see the validator report · sonnet/medium
- T-019 Web: design system pass — tokens, card component, mana/set symbols, states · sonnet/medium + visual review
- Gate P1: F1–F3 "done when" checks pass (docs/PLAN.md §Feature specs).

## Follow-ups from Phase 0 reviews (cards to be written by the orchestrator)

- T-020 Web: hero fan clips outer card titles at 1440 px; light-theme panels too low-contrast · sonnet/medium + visual review
- T-021 Web: playwright.config.ts should also honour `CHROME_PATH`; ci.yml should scope `contents: write` to the publish job only · haiku/medium
- T-022 Lint: clear the 47 Biome warnings (mostly unused imports) · haiku/medium
- T-023 Data: handle `reversible_card` layout (no top-level oracle_id); decide whether to omit `gc: false` · sonnet/medium
- T-024 Core: real Vehicle/Spacecraft commander fixtures; verify fixtures' `kw` arrays and Friends forever text against data branch · sonnet/medium
- T-025 Core: Lutri — Scryfall shows Commander "banned" but it was unbanned 2026-02-09 except as companion; validator keeps a local override list. Re-check overrides against Scryfall weekly · haiku/medium
- T-026 Web: import keyrune CSS where set symbols are first used · haiku/low
- T-027 Data: pick a protection role tag (candidates `protects-creature`, `gives-protection` on scryfall.com/docs/tagger-tags); dropped otags: land-ramp, spot-removal, protection · haiku/medium
- T-028 Core: text-list parser treats a leading number as quantity ("1996 World Champion" → qty 1996); semicolon CSV without `sep=` detected as text; unmatched reasons should distinguish "id not found" · sonnet/medium
- T-029 Core: confirm Delver Lens and Archidekt CSV headers against a real export (ask owner for a sample in FEEDBACK if needed) · haiku/medium
- T-030 Data: after the first real Actions runs, check logs for empty otags and Spellbook field mismatches; fix · sonnet/medium
