# State

Phase: P2 (commanders, decks, buying). Gate P1 passed 2026-12-04 (T-037, docs/gate-p1.md). Updated by local orchestrator (session 3). See ops/HANDOFF.md.

## Now

- Phase 0 gate passed: preview live with real data, `ci-status` latest.json ok:true (c6ef0b5: perf 98, a11y 100, axe 0). T-008 closed.
- Phase 1 done so far: data feeds (T-010..T-012, T-031, T-033), loader (T-013), collection store/import/backup (T-015), collection browser (T-016), deck check (T-018), design system (T-019), parsers (T-014, T-028), layouts (T-023), Commander fixtures verified against real data (T-024), CI fixes (T-032, T-034, T-035).
- Merged this session: T-034, T-018, T-016, T-028, T-023, T-035, T-024, T-021, T-025, T-030, T-036, T-040. Phase 2 cards T-040..T-047 written; T-037 (Gate P1) in progress (builder on t/T-037).
- Pending: T-021 (approved on branch t/T-021; merge after CI on main confirms T-035 stabilised Lighthouse). Remaining follow-ups: T-022, T-025, T-029, T-030. Then Gate P1 (F1–F3) and Phase 2 cards.

- Phase 2 in flight: T-041 ranker (opus, t/T-041), T-047 pod mode (sonnet, t/T-047). T-048 follow-up (unsupported search syntax warnings) added.

## Needs you

- T-029: need a real Delver Lens and Archidekt CSV export (or tell Claude where to find them) to confirm importer headers. Non-blocking.
- Node 20 action deprecation warnings in workflows (non-blocking).

## Recent

- 2026-12-03: plan, skeleton, ops playbook; Scryfall pipeline; rules validator; web shell; CI/deploy/intake; local orchestrator sessions merged T-013..T-035 (see TASKS.md).
