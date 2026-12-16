# T-196c review: APPROVE with minor notes

pnpm check: biome fails only on packages/core interpret.ts (not in diff, pre-existing on main); biome on apps/web/src/lib/table clean, svelte-check 0 errors. Web table vitest 310 pass. vite build ok. Table e2e 42 pass (chrome, 2 workers, axe specs included).

1. report.ts add(): eviction at 200 drops the oldest entry but its key stays in 'seen', so it can never be re-noted this visit (low).
2. report.ts entryKey: seed is always null on screen, so dedupe is per screen visit and across games in one visit; two games in one visit lose the second's entry (medium until seed lands).
3. Seed: HostState (session/host.ts:118) has no seed; seed created at host.ts:633 startGame. Fix is ~4 lines: add seed: number|null to HostState, set it after kind.create, then TableApp.svelte attach() sets board.seed from hostClient state. host.ts is outside the card paths, so widen paths or do a follow-up; guests need protocol change (skip).
4. ActionBar.svelte: More actions only shown when legal exists; fine. Copy report uses navigator.clipboard with error message; ok.
5. Tests are ctx-level, not DOM (no jsdom); acceptable, not weakened.
