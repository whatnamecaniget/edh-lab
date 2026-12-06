# Handoff (local orchestrator, 2026-12-06, session 13 -> 14) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review via SendMessage to the same reviewer; UI tasks: reviewer READS ALL screenshots (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in background, `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>`. Merge reviewed branches in the main checkout (--no-ff); push only when check, test, build ALL pass (chain with &&; `pull --rebase` flattens merge commits, avoid). Run `pnpm exec biome format --write ops docs` before committing. NEVER `gh run watch` (poll `gh run view` in a sleep loop). workflow_dispatch with big inputs: write {ref,inputs} JSON and `gh api repos/{owner}/{repo}/actions/workflows/<f>/dispatches --input file`. Owner chats with the session: answer briefly.

## Done this session (all on main)

T-117 tuned-goldfish-policy UI (Tuned play panel + toggle, runBatch/worker policy), T-118 headless optimise request script, T-099 Gate P5 script (PENDING until real run), T-119 AI-report rotation double count, T-120 deflaked throughput test, T-115 Gate P7 script (PASSED: AI1 closed by STOP, AI2 5/6 policies). T-110 closed: forge-ai-experiment run 47608250989 gave decision STOP (no profile / -mc detectable at 14.8 points; -mc 1.64x slower), recorded in docs/forge-ai-notes.md; T-111/T-112/T-114 dropped. policy-tune run 47610748552 published 6 policy files to `data`.

## In flight

- forge-nightly run 47615075161 (dispatched 05:51 UTC, queued behind scheduled nightly 47612846943; concurrency group forge-nightly): the Gate P5 optimise run (T-118 request, `--no-half`: Edgar Markov weakened baseline vs original, 1,984 games, ~100 min after it starts). Request file in scratch (regenerate with `node --experimental-transform-types --no-warnings scripts/gate/optimise-request.mjs --archetypes <git show origin/data:archetypes.json> --no-half --out req.json`).
- When it succeeds: `git fetch origin data --depth 1`, then `node scripts/gate/optimise-gate.mjs --request req.json`. F12 needs the full design (992 games/arm for 2 arms) — one run should do it. F13 needs a guide run (guide.yml, needs repo secret CLAUDE_CODE_OAUTH_TOKEN; if missing F13 stays PENDING/names-only). Write result into docs/gate-p5.md, mark T-099 done (or failed with blocker), update STATE/TASKS, push.

## Next

1. After T-099: Phase 5/7 gates done; check docs/PLAN.md roadmap for the next phase, write cards (writing-plans skill) or pick backlog.
2. Backlog: T-116 guide uses policy facts (todo, deps met: policy files exist); T-110 clock-rule threshold nit; T-095 nits; flaky e2e pod.spec 390 light; rank perf test flake; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; T-100 nits; tune.test.mjs does not assert policy `options` field; optimise-gate imports apps/web optimise/model.ts (rename would break it).

## Needs you (owner)

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; repo secret CLAUDE_CODE_OAUTH_TOKEN (play guide, T-097/T-098 unverified in Actions).

## Auto-handoff

At ~180k context (between tasks, no builders in flight): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format, commit, push. No session-start tool exists: say so in the final message so the owner starts the next session.
