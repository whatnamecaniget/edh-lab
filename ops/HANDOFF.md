# Handoff (local orchestrator, 2026-12-05, session 8 -> 9) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` and must create their branch `t/<id>` from current main HEAD (never reuse old worktrees); a different agent reviews every task (opus/high for sim/rules/stats/workflow logic, sonnet/medium otherwise); two failed rounds -> escalate a tier; UI tasks need visual review (avg >= 8, none < 7, reviewer must READ ALL screenshots) with screenshots generated LOCALLY. Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright needs `vite preview --port <PORT> --strictPort` + PW_CHANNEL=chrome + PW_PORT; no python; `pnpm exec biome format --write ops` before committing ops. Integrator = haiku/low in the main checkout (merge --no-ff, install+check+test+build, NO push). Resume reviewers/builders with SendMessage (also after a usage-limit cutoff). Real Forge 2.0.16 at D:/Temp/forge (docs/forge-notes.md).

## Push works now

Owner allowed switching: gh active account is whatnamecaniget. origin/main = efe792f at handoff (pushed 2026-12-05 evening). Push after each merge once checks are green; never force-push; if 403, tell the owner.

## State at handoff (main efe792f + handoff commit)

Merged this session: T-079 matchups page, T-075 calibration, T-080 replay extraction, T-074 Forge nightly workflow, T-081 replay viewer, T-083 replay wiring + nits, ci-fix-1 (goldfish runner test timeout, Lab stub flag). Nothing in flight.
CI on 41ef39c was RED (goldfish runner timeout + stale Lab e2e flag; both fixed in efe792f). CI on efe792f just started: check `gh run list --limit 3` / `git fetch origin ci-status --depth 1 && git show origin/ci-status:latest.json` (sha must == HEAD, ok:true). If red, fix first. Then read the `goldfish bench:` line from the CI job log into docs/gate-p3.md row 2.

## Next

1. When CI on HEAD is green: start the FIRST real nightly by hand: `gh workflow run forge-nightly.yml -f games=200` (small first run; no request), watch with `gh run list --workflow forge-nightly.yml` and `gh run view <id> --log-failed`; fix what breaks (Linux/Java/xvfb/shared-dir/`[Sideboard]` companion are untested; commander of the Do-nothing decks is Progenitus; setup-java@v4 new). Read forge/summary.json on `data` for ms per game, maxShardMinutes, skipped pods, timeouts, unknown cards. Alternate-win parser follow-up (e.g. "has won due to effect of ..." mislabelled as life win) goes into a card.
2. Then T-084 (card written: separate cheaper pooled calibration workflow, MAX_SHARDS toward 12-16 once timings justify; owner approved) with opus/high; then T-082 gate P4 (needs a nightly with replays + calibration run).
3. Phase 3 follow-up backlog (end of Phase 3 in TASKS.md) when idle. Review nits parked on T-083 card (BOUNCED "their owners' hands" form, stale comment in replay/file.ts, replay warnings cap, e2e mock pod ids).

## Needs you

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

At ~180k context (between tasks): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit and push, then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief that started this session, then end.
