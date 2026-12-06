# State

Phase 4 in progress: T-070..T-081, T-083 merged. First real forge-nightly (games=200) ran OK 2026-12-05 (182 games, 106 min on 1 shard; findings on T-084 card). T-085 merged (parser alt-win texts). T-084 merged (calibration workflow forge-calibrate.yml, pooled verdict, nightly MIN_PER_GAME 1.15 / MAX_SHARDS 16). T-086 merged (mulligan tolerance 10 pts with evidence, Anti-Venom harness-excluded, calibration 120 games/deck). First calibration run done 2026-12-05; 2000-game nightly run 47564014084 in progress. T-087 merged (nightly: 3g heap + OOM retry, MIN_PER_GAME 1.45, loss-by-effect parsed). 2,400-game nightly (run 47574133622) played 2,350 games on 14 shards, 101.6 min, 0 failures, 0 unknown cards (F9 evidence); 120-game calibration rerun (47571615299) pooled verdict OK (29 decks, 3,480 games). Gate P4 script+doc merged (docs/gate-p4.md): F9, calibration, unknown cards PASS; F10/F11 failed on same-day rerun leftovers; T-088 merged. Next: one clean nightly (new UTC date), then `node scripts/gate/forge-gate.mjs --strict`. Then T-082 gate P4 after a larger nightly. Updated by local orchestrator (session 9). See ops/HANDOFF.md.

## Now

- Phase 0 gate passed: preview live with real data, `ci-status` latest.json ok:true (c6ef0b5: perf 98, a11y 100, axe 0). T-008 closed.
- Phase 1 done so far: data feeds (T-010..T-012, T-031, T-033), loader (T-013), collection store/import/backup (T-015), collection browser (T-016), deck check (T-018), design system (T-019), parsers (T-014, T-028), layouts (T-023), Commander fixtures verified against real data (T-024), CI fixes (T-032, T-034, T-035).
- Merged this session: T-034, T-018, T-016, T-028, T-023, T-035, T-024, T-021, T-025, T-030, T-036, T-040. Phase 2 cards T-040..T-047 written; T-037 (Gate P1) in progress (builder on t/T-037).
- Pending: T-021 (approved on branch t/T-021; merge after CI on main confirms T-035 stabilised Lighthouse). Remaining follow-ups: T-022, T-025, T-029, T-030. Then Gate P1 (F1–F3) and Phase 2 cards.

- Phase 2 in flight: Merged: T-041 ranker (70cccf9). Merged T-043 deck builder (12f20ce), pod e2e CI fix (7aa55fc). Merged T-042 commanders page (1430b8c); roles.json now shipped to site (7aaffb6). Merged T-045 upgrader core (d7eb3fc). Merged T-044 deck builder page (ac52d3b). Merged T-046 upgrader page (21e185c). Merged T-049 polish (1e2604b). Gate P2 run (docs/gate-p2.md): F5/F8 pass, F4 FAIL (colour coverage + cost cap → T-062), F6 partial (Wants format unverified). Merged T-061 partner pairs (92d7fae); Merged T-062 ranker colour coverage (e7373b5); T-064 pair UI merged locally (f69588e, unpushed); T-065 coverage UI merged (c97f1d4); Gate P2 recheck merged (4f62aa0); Phase 3 cards in TASKS.md, Phase 3 wave 1+2 merged (T-050..T-054 done, local main 2801e7d); T-057 hand models merged (e146c54); T-055 engine merged (8ef0918), T-056 validation merged (a4297e8); T-058 worker runner merged (9fb2851); T-060 evidence merged (39457f9, row 4 pending); T-059 goldfish page merged (b3e8e49); Gate P3 PASS locally; Merged T-063 role counts (5d6fb4f); T-064 pair UI. Phase 3 cards wait for Gate P2 pass. Phase 3 cards drafted in docs/phase3-cards-draft.md (T-050..T-060; move into TASKS.md after Gate P2). Then Phase 2 gate. Also merged: T-047 pod mode (909a488), T-048 search-warning tests (5f3bc6b).

## Needs you

- F6: do one live Cardmarket Wants import with a double-faced card to confirm the export format (Gate P2 partial, non-blocking).

- T-029: need a real Delver Lens and Archidekt CSV export (or tell Claude where to find them) to confirm importer headers. Non-blocking.
- Node 20 action deprecation warnings in workflows (non-blocking).

## Recent

- 2026-12-03: plan, skeleton, ops playbook; Scryfall pipeline; rules validator; web shell; CI/deploy/intake; local orchestrator sessions merged T-013..T-035 (see TASKS.md).
