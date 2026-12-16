# T-190 review (de3665be)

Verdict: APPROVE (with minor items). Main merge needs a small manual resolve.
Checks (scratch worktree at t/T-190): pnpm check green (typecheck 0 errors); web unit 51 files/610 tests green (maxWorkers=1); pnpm build green; table e2e (table, table-4p, table-decisions, table-net) 42/42 passed in 3.0 min, 2 workers, system Chrome.
Merge with origin/main (80a71b22): 4 content conflicts, all mechanical: Battlefield.svelte (1), OppPermanent.svelte (2), OpponentSeat.svelte (1), TableCard.svelte (1). Main changed groupBattlefield(..., ctx.view?.animated) and changedPT(card,info) -> ctx.ptOf(card). Branch must adopt both.
Notes: see final reply.
