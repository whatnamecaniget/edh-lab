# State

Phase 4 done (Gate P4 PASSED 2026-12-06, nightly 47586012116). Phase 3 follow-ups T-089..T-092 and Phase 5 T-093, T-094, T-096, T-097 merged; T-095 and T-098 merged; T-099 (needs a real optimise run) next; Phase 7: T-110 experiment run, decision STOP (AI profiles/-mc change nothing detectable; T-111/112/114 dropped), T-113 and T-117 (tuned goldfish play) merged, policy files published; T-115 reduced to AI2; T-099 gate script merged, waits for a real optimise run (T-118 request); calibration refresh run 47598059565 in flight. T-117 tuned-policy UI merged (5a48bb7). Gate P7 script passed (T-115). Gate P5 PASSED (F12 run 47615075161, F13 guide run 47669507379). T-121a (goldfish pre-filter) and T-121b (placement score judging) merged (session 14); T-121c/d wait for real effect sizes. T-121c (role-group variants) and T-121d (structural variants) merged session 16; Pantlaza structural run inconclusive. Phase 6 started: T-131 weekly audit merged (audit-weekly.yml, result at ci-status:audit.json, run it once with workflow_dispatch to confirm first-load JS budget); T-130 PWA merged (/data/ is network-first, not SWR); T-132 onboarding merged. Phase 6 cards T-130..T-132 all done; CI on main green (a55ceb9). T-133 (perf) merged fd378c4 (session 17); Gate P6 PASSED 2026-12-07 (audit 47907642128: 0 high; 8 card-data routes still 80-83, below the 90 target; T-134 shrinks card data next). T-133 review nits: printings warning reuses the generic download message; stale banner says 'offline' when only a big file failed; app.spec/design.spec click-before-hydration flakes. e2e now blocks service workers except in pwa.spec. T-134 built on t/T-134, in review at handoff. Updated by local orchestrator (session 17). See ops/HANDOFF.md.

## Now

- Phase 0 gate passed: preview live with real data, `ci-status` latest.json ok:true (c6ef0b5: perf 98, a11y 100, axe 0). T-008 closed.
- Phase 1 done so far: data feeds (T-010..T-012, T-031, T-033), loader (T-013), collection store/import/backup (T-015), collection browser (T-016), deck check (T-018), design system (T-019), parsers (T-014, T-028), layouts (T-023), Commander fixtures verified against real data (T-024), CI fixes (T-032, T-034, T-035).
- Merged this session: T-034, T-018, T-016, T-028, T-023, T-035, T-024, T-021, T-025, T-030, T-036, T-040. Phase 2 cards T-040..T-047 written; T-037 (Gate P1) in progress (builder on t/T-037).
- Pending: T-021 (approved on branch t/T-021; merge after CI on main confirms T-035 stabilised Lighthouse). Remaining follow-ups: T-022, T-025, T-029, T-030. Then Gate P1 (F1–F3) and Phase 2 cards.

- Phase 2 in flight: Merged: T-041 ranker (70cccf9). Merged T-043 deck builder (12f20ce), pod e2e CI fix (7aa55fc). Merged T-042 commanders page (1430b8c); roles.json now shipped to site (7aaffb6). Merged T-045 upgrader core (d7eb3fc). Merged T-044 deck builder page (ac52d3b). Merged T-046 upgrader page (21e185c). Merged T-049 polish (1e2604b). Gate P2 run (docs/gate-p2.md): F5/F8 pass, F4 FAIL (colour coverage + cost cap → T-062), F6 partial (Wants format unverified). Merged T-061 partner pairs (92d7fae); Merged T-062 ranker colour coverage (e7373b5); T-064 pair UI merged locally (f69588e, unpushed); T-065 coverage UI merged (c97f1d4); Gate P2 recheck merged (4f62aa0); Phase 3 cards in TASKS.md, Phase 3 wave 1+2 merged (T-050..T-054 done, local main 2801e7d); T-057 hand models merged (e146c54); T-055 engine merged (8ef0918), T-056 validation merged (a4297e8); T-058 worker runner merged (9fb2851); T-060 evidence merged (39457f9, row 4 pending); T-059 goldfish page merged (b3e8e49); Gate P3 PASS locally; Merged T-063 role counts (5d6fb4f); T-064 pair UI. Phase 3 cards wait for Gate P2 pass. Phase 3 cards drafted in docs/phase3-cards-draft.md (T-050..T-060; move into TASKS.md after Gate P2). Then Phase 2 gate. Also merged: T-047 pod mode (909a488), T-048 search-warning tests (5f3bc6b).

## Needs you

- F6: do one live Cardmarket Wants import with a double-faced card to confirm the export format (Gate P2 partial, non-blocking).

- F13 (Phase 5): add the repository secret `CLAUDE_CODE_OAUTH_TOKEN` (repo Settings > Secrets > Actions) before the play guide can run in Actions (T-097). Non-blocking: code is built and tested with a mocked SDK.
- T-029: need a real Delver Lens and Archidekt CSV export (or tell Claude where to find them) to confirm importer headers. Non-blocking.
- Node 20 action deprecation warnings in workflows (non-blocking).

## Recent

- 2026-12-03: plan, skeleton, ops playbook; Scryfall pipeline; rules validator; web shell; CI/deploy/intake; local orchestrator sessions merged T-013..T-035 (see TASKS.md).
