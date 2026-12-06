# Handoff (local orchestrator, 2026-12-06, session 10 -> 11) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` and create their branch `t/<id>` from current main HEAD (never reuse old worktrees; if a hook blocks writes inside .claude/worktrees, `git worktree add D:/Claude/edh-lab-<id>`); a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after a CHANGES round re-check the fix yourself (re-review when the fix is logic); UI tasks need visual review (avg >= 8, none < 7, reviewer must READ ALL screenshots), screenshots generated LOCALLY. Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; no python; web filter name is `web`; `pnpm exec biome format --write ops` before committing ops. I merge reviewed branches myself in the main checkout (merge --no-ff; gate the push on `pnpm check`, `pnpm test`, build ALL exiting 0, never chain push after a failing step) and push. gh account whatnamecaniget; if a push 403s tell the owner. NEVER `gh run watch`: poll `gh run view <id> --json status` every 2+ min. EDIT TASK STATUSES BY CARD ID ONLY (awk by `### T-nnn` then the `phase:` line); a sed range `/^### T-x /,/^commands:/` runs past the card because commands lines are indented.

## State at handoff (main = see `git log -1`, pushed)

Gate P4 PASSED 2026-12-06 (nightly 47586012116, strict gate exit 0 on d9ce629; docs/gate-p4.md re-check section). Merged this session: T-089..T-092 (goldfish engine/profile follow-ups), T-093 (core optimiser: deckKey, proposeVariants, designExperiment, judge with minGames/complete), T-094 (forge optimise plan/merge/totals, same-opponent arms), T-096 (guide card-name checker), T-097 (packages/guide + guide.yml, mocked SDK, manual), T-100 (gate script reads run ids from gh), T-101 (rank perf median of 5).

## In flight

forge-calibrate run 47598059565 (started 02:24 UTC on main 94b6126, ~100 min): refreshes the published calibration on the new goldfish engine. The strict gate's CAL row currently FAILS on main (re-run differs) until the published calibration is refreshed. When it succeeds: `git fetch origin data --depth 1`, check `forge/calibration-latest.md` pooled verdict (commander cast turn delta was +0.73 vs tolerance +-0.75: the faster engine may push it out of tolerance -> then write a calibration follow-up card / adjust goldfish or note), run `node scripts/gate/forge-gate.mjs --strict`, update docs/gate-p4.md (CAL line) and push.

## Next

1. Check CI on main HEAD (gh run list --workflow ci); local timing tests (rank/perf, sim/profile 300 ms) can fail only when CPU is saturated by agents.
2. T-095 optimiser page (sonnet/medium + visual review; card has T-094 formats, `designExperiment seats: 8`) and T-098 guide viewer (needs guide JSON shape from packages/guide: wrapper with `.guide`); then T-099 Gate P5 (needs a real optimise run; weakened baseline deck).
3. Backlog in TASKS.md: parked nits (T-092 review), flaky e2e pod.spec 390 light, Mishra's Bauble/Coiling Oracle/Mystic Confluence models, T-100 nits.

## Needs you

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; secret CLAUDE_CODE_OAUTH_TOKEN (repo Settings > Secrets > Actions) for the play guide (T-097 code is merged; first real run unverified: SDK headless on ubuntu-latest, `claude setup-token`, model id, cost).

## Auto-handoff

At ~180k context (between tasks, no builders in flight): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit and push, then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief that started this session, then end.
