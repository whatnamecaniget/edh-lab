# Handoff (local orchestrator, 2026-12-06, session 12 -> 13) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged from session 11): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review logic fixes (SendMessage the same reviewer); UI tasks: reviewer must READ ALL screenshots (avg >= 8, none < 7); screenshots generated locally. Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright webServer config does not work on Windows: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in the background, then `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>` (rebuild before restarting preview, stop it after). Merge reviewed branches in the main checkout (merge --no-ff; push only after pnpm check, pnpm test, build all exit 0). Edit TASKS statuses by card id only. `pnpm exec biome format --write ops` before committing ops. NEVER `gh run watch`. Owner is chatting with the session: answer his questions briefly.

## Done this session (all on main)

T-095 optimiser page (+ axe fix: hub Panels no aria-labelledby), T-098 guide viewer (+ copy-data.sh publishes guide/*.json), T-102 stale-chunk recovery (owner hit "Failed to fetch dynamically imported module"; deploy.yml now ignores ops/** docs/**), T-110 Forge AI experiment code, T-113 goldfish policy search, Gate P4 calibration refresh PASS (gate script now re-runs only the summary night's logs). Phase 7 AI-tuning cards T-110..T-117 written at the owner's request (decision logged).

## In flight

- forge-ai-experiment run 47608250989 (dispatched 04:26 UTC, ~100 min, Edgar Markov, 1,728 games). When it succeeds: `git fetch origin data --depth 1`, read `forge/ai-experiment/report-<date>.md`, copy the tables into docs/forge-ai-notes.md, record CONTINUE or STOP in it and in TASKS (T-110 stays open until then). STOP => mark T-111, T-112, T-114, T-115(AI1 row), T-116 dropped; keep T-113/T-117. CONTINUE => T-111 then T-112.
- Do not dispatch other Forge workflows while it runs (forge-nightly starts 04:23 UTC daily; the experiment's guard refuses while a nightly runs).

## Next

1. T-117 (sonnet/medium + visual review), then dispatch policy-tune.yml once (needs a request input like the nightly, see its header) so real policy files exist.
2. T-099 Gate P5: needs a real optimise run (weakened baseline deck, e.g. 8 good cards swapped for filler) via forge-nightly request with purpose optimise built on /lab/optimise/ (copy request JSON -> Run workflow); then write scripts/gate/optimise-gate.mjs + docs/gate-p5.md.
3. Backlog: T-110 clock-rule threshold nit; T-095 nits (note when design complete; stack CI at 390); flaky e2e pod.spec 390 light; rank perf test load flake; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; T-100 nits.

## Needs you

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; repo secret CLAUDE_CODE_OAUTH_TOKEN (play guide, T-097/T-098 unverified in Actions).

## Auto-handoff

At ~180k context (between tasks, no builders in flight): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit, push. No session-start tool existed this session: if none, say so in the final message so the owner starts the next session.
