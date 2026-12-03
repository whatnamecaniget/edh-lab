# State

Phase: P1 (collection). Updated 2026-12-03 by local orchestrator. See ops/HANDOFF.md.

## Now

- T-002..T-007 built, reviewed (independent reviewers) and merged locally. Waiting for the GitHub repo to push.
- Checks at merge: core 183/183, data 23/23, web 7/7 unit + 9/9 e2e, CI/intake scripts 21/21, build OK, axe 0 serious/critical.
- Visual review of the app shell: average 8.6, minimum 8.
- Phase 1 progress: T-010..T-012 (weekly data feeds), T-014 (collection importers, 6 formats), T-017 (Scryfall search syntax) built, reviewed and merged. Checks: core 299/299, data 37/37, web 7/7 + 9/9 e2e, scripts 21/21.
- 2026-12-03 (local orch 2): T-034 done; T-018 (deck check) merged 9db0092; T-016 (collection browser) merged f3269c3; T-035 (Lighthouse flaky 85 vs 98) in build. CI on 422b746 ok:false only due to Lighthouse perf 85. T-008 closes when ok:true.

## Needs you

- (done) repo + Pages exist.
- Create the scheduled tasks in `ops/SCHEDULES.md` (or tell Claude in chat to create them) and set them to "Automatically approve".

## Recent

- 2026-12-03: plan written; skeleton, ops playbook, skills; Scryfall data pipeline; Commander rules validator (verified against CR effective 2026-11-06); web app shell; CI, Pages deploy and owner-intake workflows.
