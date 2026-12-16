# Deck sweep (T-196b)

Code: `packages/core/src/audit/sweep.ts` (one game), `ledger.ts` (grouping, ranking, summary), `decks.ts` (deck
lists), `sweep-cli.ts` (the command) · tests: `packages/core/test/audit/sweep.test.ts`, `decks.test.ts`.

Bot-vs-bot games of real decks through the engine with the effects runtime: bots ("basic" by default) in all four
seats, every pass a move of its own (auto-pass off), turn cap 40. Every move is recorded and grouped into a ranked
ledger, the work list for the automation tasks (T-183a/T-183b, T-197): fix the top entries, sweep again, watch the
numbers fall.

## What the ledger counts

| Kind     | What                                                                                                     | Reason column                                                                                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| manual   | a manual window (CR 608.2 by hand)                                                                       | `a static may change it: <cards>` (CR 616.1, the runtime's hazard window), `a static changes this trigger: <cards>` (CR 603.2d), `resolve/cost/enter: part not automated (<what>)`, `… not automated`     |
| reminder | a "check whether this triggers" window                                                                   | `condition false` (the T-196a oracle says it did not trigger), `unreadable trigger (matched by its words)` (the parser's Manual trigger), `no engine event for this trigger`, `the event can't settle it` |
| refusal  | the engine refused an intent a bot ranked (the bot fell back to its next one: a hint the engine disowns) | intent type and engine error code                                                                                                                                                                         |
| error    | the runtime threw while looking for triggers (the engine went on as if nothing triggered)                | the message                                                                                                                                                                                               |

Windows also count whether the bot carried them out by hand (bots/manual.ts) or closed them with nothing done:
bots hide parser gaps from the table, so a window "the bot did" is still a gap. Each sighting has a game key
(`s<seed> m<move> t<turn> <step>`).

## Invariants (checked after every move; a violation fails the run)

- **No trigger fires for a source whose condition is false** (CR 603.2, 109.5): every automatic trigger instance the
  runtime makes is placed on the card's printed ability and given to the T-196a oracle with the event in game terms
  (`oracleEvents`: where the engine event doesn't say, e.g. whether a creature was sacrificed, the value that lets
  more abilities trigger is used, so the sweep never guesses against the engine). "silent" for every event = violation.
- **No permanent changes controller by accident** (CR 108.4): a change is fine only when the move resolved or logged
  something about control, a player left (CR 800.4a), or a borrowed permanent went home.
- **Mana pools empty as steps end** (CR 500.4), except mana an effect keeps (`keep`: Upwelling, Birgi).
- **State-based actions leave no illegal state** (CR 704.3): when a player is about to act, no SBA applies and the
  game waits on priority, attackers or blockers.
- Engine errors (a throw, a deadlock, the bot failing) count as violations too.

Violations are listed once per kind and card with the smallest seed that shows it and the move; the same decks and
seed replay the same game (`--seed <s> --games 1`): each game's table comes from its seed alone, so this holds for any
number of decks and any run (EDHREC replay lines include `--cards`).

## Running it

```
pnpm --filter @edh-lab/core audit:decks -- --decks test/engine/fixtures/decks.json --games 20
pnpm --filter @edh-lab/core audit:decks -- --edhrec <edhrec.json.gz> --cards <cards.v2.json.gz> --top 100 --games 25 --jobs 3
pnpm --filter @edh-lab/core audit:decks -- --cards <cards.v2.json.gz> --games 20
```

The last one reads the owner's decks (default `--decks D:/Claude/edh-lab-private/decks`, Moxfield/MTGA text
exports; the commander is the "Commander" section, else the card the file is named after). They stay out of the
repo: without `--out` the owner's decks write to `D:/Claude/edh-lab-private/ledger`, other sources to `audit-out/decks`
(gitignored). Writes `ledger.json` and `ledger.md` (totals, violations, top 50 by card and reason
per game, top 50 cards); exit 1 on a violation (`--no-fail`: 0), 2 when the sweep can't run. EDHREC decks: the
commander's most included Commander-legal cards in its colour identity (64 nonlands, up to 36 lands), basics to 99;
with four decks or more each game takes the next four, with fewer they rotate through the seats. The nightly
`rules-audit-nightly` runs the EDHREC top 100 (25 games, every deck once) and publishes the ledger under
`audit/decks/` on the data branch.

## First runs (2026-12-16, main 953ad59c + this branch)

| Decks                     | Games | Time | Violations | Manual / game | Reminders / game | Bot did it / undone | Refusals | Reminders with a false condition |
| ------------------------- | ----: | ---: | ---------: | ------------: | ---------------: | ------------------: | -------: | -------------------------------: |
| engine fixtures (4 decks) |    20 | 47 s |          0 |         17.45 |            34.35 |            55 / 981 |        0 |                               30 |
| EDHREC top 100 commanders |    25 | 57 s |          0 |         27.16 |            18.08 |           144 / 987 |       22 |                              161 |

No invariant broke. The automatic triggers the oracle could place and judge: 870 (fixtures) and 1 297 (EDHREC); none
fired against its condition (T-195 fixed that class). Top of the EDHREC ledger: unreadable "whenever you attack / cast"
triggers (Flubs, the Fool; Xyris; Derevi; Jin Sakai), reminders whose condition is false (Breena, the Demagogue;
Magda, Brazen Outlaw; Aurelia, the Law Above; Kinnan), statics that turn triggers into windows (Isshin, Two Heavens as
One), and refusals of Hangarback Walker / Goldvein Hydra casts (X costs: the hint offers a cast the engine refuses on
cost). Fixtures: Edgar Markov's eminence trigger is a reminder 32.85 times a game (unreadable).
