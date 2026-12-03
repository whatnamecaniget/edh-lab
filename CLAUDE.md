# EDH Lab — instructions for every Claude session and agent

EDH Lab is a static, browser-based Magic: The Gathering Commander app: collection tracking, commander
ranking, deck building from owned cards + cheap buys, goldfish and Forge simulations, matchup reports,
optimiser and play guides. The owner checks in once a day. Work autonomously; never wait for him.

The full plan (product, architecture, phases, quality bar) is `docs/PLAN.md`. Read only the section you need.

## Ground rules

- The repo is the only memory. Anything a later session needs goes in `ops/` and is pushed.
- Orchestrating sessions follow `ops/ORCHESTRATOR.md` exactly.
- Builders work only inside the files their task card lists, on their own branch/worktree.
- Never commit secrets, the owner's collection, or generated bulk data to `main` (data lives on the `data` branch).
- Cloud sessions cannot reach Scryfall/EDHREC/Maven. Anything needing those runs in GitHub Actions.
  For real card data during development: `git fetch origin data --depth 1` and read from that branch.
- CI results are on the `ci-status` branch (`git fetch origin ci-status --depth 1`; read `latest.json`).

## Stack

- pnpm monorepo, Node 22, TypeScript strict everywhere, Biome for lint + format.
- `apps/web`: SvelteKit (adapter-static, base path `/edh-lab`), Tailwind, Dexie (IndexedDB), Observable Plot.
- `packages/core`: pure TS — card model, colour identity, legality, deck validation, goldfish sim, scoring. No DOM, no network.
- `packages/data`: Node scripts run in Actions — Scryfall bulk → compact JSON, Spellbook, roles (otags), EDHREC cache.
- `packages/forge-runner`: deck → Forge `.dck`, run Forge headless, parse logs (Actions only).
- `packages/guide`: play-guide writer via Claude Agent SDK (Actions only, owner's token secret).
- Tests: Vitest (unit), Playwright (e2e + screenshots). Every rules test names its Comprehensive Rules number in the title, e.g. `CR 903.4: colour identity counts hybrid symbols`.

## Commands

- `pnpm install` · `pnpm check` (biome + typecheck) · `pnpm test` · `pnpm build`
- One package: `pnpm --filter @edh-lab/core test`

## Definition of done (every task)

1. Acceptance checks on the task card pass, plus `pnpm check && pnpm test && pnpm build`.
2. Rules changes: rules suite green, each new rule test cites a CR number.
3. UI changes: Playwright screenshots at 390/768/1440 px, both themes; visual review ≥ 8 average, no score < 7;
   axe: no serious/critical; Lighthouse perf ≥ 90, a11y ≥ 95 (CI checks these).
4. Reviewed by an agent that did not write it.
5. `ops/STATE.md` and `ops/TASKS.md` updated in the same push.

## Style

- Small pure functions, explicit types at module boundaries, no `any`.
- Card identity = Scryfall `oracle_id`. Printing identity = Scryfall `id`.
- Real card images from Scryfall CDN, unaltered. Mana symbols via `mana-font`, set symbols via `keyrune`.
- UI copy: short, plain, sentence case. Prices in EUR.

## Skills in `.claude/skills/`

subagent-driven-development, dispatching-parallel-agents, writing-plans, executing-plans,
test-driven-development, systematic-debugging, verification-before-completion,
requesting-code-review, receiving-code-review, using-git-worktrees, webapp-testing, frontend-design.
Use them; they define how builders, reviewers and the orchestrator work.
