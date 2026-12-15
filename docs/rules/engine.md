# Rules engine (T-171)

Code: `packages/core/src/engine/` · tests: `packages/core/test/engine/` · exported as `engine` from `@edh-lab/core`.

The authoritative game behind the shared pod table: deterministic, plain JSON, enforcing the rules modules
(turn, mana, targeting, combat, SBA, setup) by default and opening a manual-resolution window wherever card text
isn't automated. (Full documentation follows in this file as the engine lands.)

## API

- `createGame(seats, { seed, ruleMode?, startingSeat?, skipDeckValidation? })` → `{ ok, state }`.
- `submit(state, intent, actor, { runtime? })` → `{ ok: true, state, events }` or `{ ok: false, error }`; never throws.
- `viewForSeat(state, seat)`, `legalIntents(state, seat)`, `pendingActors(state)`, `engineDiff(prev, next)`.
