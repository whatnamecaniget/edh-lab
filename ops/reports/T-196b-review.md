# T-196b review (independent), tip 8036ecdf

Verdict: CHANGES (1 blocking for acceptance, 2 minor). Otherwise solid.

## Verification

- Scratch detached worktree at 8036ecdf, pnpm install --frozen-lockfile OK.
- Fixtures run: audit:decks --games 20 --decks test/engine/fixtures/decks.json -> exit 0, 38 s; totals manual 349 (17.45/g), reminder 687 (34.35/g), bot 55 / undone 981, triggers checked 870, falseReminders 30, 0 violations. Matches ops/reports/T-196b.md exactly.
- ledger.json + ledger.md written; md has Invariant violations, Top 50 by card and reason (per game), Top 50 cards.
- pnpm check exit 0 (6 warnings/8 infos, none in new files). Core tests --maxWorkers=1: 139 files, 3554 passed, 105 skipped (241 s). pnpm build exit 0.

## Mutation probes (reverted, worktree clean afterwards)

- A: engine/core.ts emptyPools returns early unless endOfTurn -> exit 1, "INVARIANT BROKEN: mana-not-emptied (29x): seed 1, move 688, turn 16 beginCombat: seat 2 still has C after main ended".
- B: engine/sba.ts checkSba drops 704.5g (lethal damage) -> exit 1, "sba-not-fixpoint (40x): seed 1, move 2010, turn 35 firstStrikeDamage: destroy (CR 704.5g)".
- Trigger-for-wrong-controller already covered by sweep.test.ts (faulty Impact Tremors runtime). Invariants are real.

## Findings

1. packages/core/src/audit/sweep-cli.ts:61 (MEDIUM-HIGH, acceptance "minimal game seed to reproduce"): the table is tableFor(decks, seed - first), so the seating depends on --seed's offset, not the seed. The printed replay "--seed <s> --games 1" only replays when exactly 4 decks are used. Repro: 3-deck fixture (fx3.json), --games 2 -> "seed 2: turn cap, 2181 moves, 23 sightings"; --seed 2 --games 1 -> "seed 2: 1942 moves, 13 sightings". Affects exactly the real runs: EDHREC top 100 (each game takes decks 4i..4i+3) and the owner's 2-deck rotation. Fix: seat by absolute seed (e.g. tableFor(decks, seed - 1)), and add a test that a game of a 5+ deck run replays alone.
2. sweep-cli.ts:87 (MEDIUM, privacy guard): default --out is "audit-out/decks", relative to packages/core under pnpm --filter, and not gitignored (git check-ignore: no match). Running the documented owner command without --out writes the owner's ledger (deck names, window texts) into the repo tree where a git add -A picks it up. Fix: default --out outside the repo when the owner's default decks are used (D:/Claude/edh-lab-private/ledger), and/or add audit-out/ to .gitignore.
3. sweep-cli.ts:160-161 (LOW): replay line for EDHREC runs omits --cards, so pasting it exits 2 ("needs --cards"). Add --cards <path> to the replay string.

## Judged weak spots (accept, keep in report)

- sweep.ts:424 control check: any event/resolved text matching /\bcontrol\b/ excuses every controller change in that move; "you control" appears in many resolving texts (anthems, removal), so masking is plausible, not rare. Acceptable for v1; a tighter check would compare against the resolving object's targets.
- Oracle gaps (back faces, face-down, tokens without data, earthbend) yield "none", never a false violation; the sweep under-reports rather than over-reports. Fine; documented.
- Mana check depends on auto-pass off (one step per move): documented.

## Privacy

- No file from D:/Claude/edh-lab-private in the diff; test fixtures are synthetic (Isamaru/Soul Warden/Katara Waterbending Master etc.).
- ops/reports/T-196b.md names ~19-20 of ~92 cards per owner deck (top-30 window table) plus both commanders: window card names, not a reconstructable list. OK. docs/rules/deck-sweep.md has no owner data.
- Workflow never touches owner decks.

## Workflow (.github/workflows/rules-audit-nightly.yml)

- Top-level contents: read; only publish has contents: write. Checkouts persist-credentials: false. No secrets; only github.token in publish (pre-existing).
- Deck step reads edhrec.json.gz + cards.v2.json.gz from the .data-branch checkout, writes to $RUNNER_TEMP/audit/decks, uploaded in the same artifact; publish copies only to audit/decks/ on data (force push to data, pre-existing pattern), never main.
- if: !cancelled() so it runs after a failing card audit; publish also runs. Note: if the card audit exits 2 without coverage.json, the decks ledger is not published (publish's guard) - minor.
- Timeouts: audit job 30 min; sweep is ~1 min locally for 25 games. Fine.
- YAML: actionlint/python yaml unavailable; read by hand: folded scalar like the existing step, indentation consistent. Looks valid.
