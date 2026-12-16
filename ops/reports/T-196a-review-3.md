# T-196a review 3 (independent narrow re-reviewer, c16afed3..379cbb7b)

Scratch worktree at 379cbb7b (D:/Temp/claude/s/166474038681/scratchpad/wt196a, removed afterwards), data branch
cards.v2.json.gz of 2026-12-16 (review 2's copy). Review 2's run directories were the "before" side
(audit-out = f1e81842, audit-out-196a2 = 51e5a025, which has the same code as c16afed3). One heavy process at a time.

## Verdict: APPROVE

All four review-2 items are fixed. Every number reproduces. Nothing is hidden, and nothing was removed from the baseline.
There are two nits about wording the narrower rule doesn't cover yet. Neither affects a card that exists today.

## (1) onlyNarrows (oracle.ts:297-302)

- Instrumented copy of oracle.ts over all 35,132 cards: 146 tails with "or"/"and" reach onlyNarrows (53 unique).
  - Unread (exactly 6, all real second clauses): Glava, Neerdiv, Kai Winn, Faldorn, The Lost and the Damned,
    The Strixhaven-Lorwyn Rover.
  - Read (47 unique): every one is a plain narrowing list (amounts, colour pairs, "enchanted or equipped",
    "flash or haste", "power or toughness 1 or less", "4, 5, or 6", "targets you or a creature you control",
    Volo's "a creature you control or a creature card in your graveyard", Second Stage, Thought Prison ...). There is no
    false read on real cards.
- Conditions read: 14,160 of 16,474 (all cards). That is 14,166 with onlyNarrows forced to true and 14,131 of 16,339 Commander
  basis, as reported.
- My 33 wordings (15 real conditions, 18 built from real text fragments), run through readCondition: 24 correct, 9 wrong.
  None of the 9 matches a card that exists today (a regex sweep of the corpus finds none).
  - False unread (the list only narrows, expected read, got null). The cause is `(?:an?|another) [^,]*?\bspells?` in NEW_CLAUSE:
    - "Whenever an opponent casts a spell that targets you or a permanent or spell you control"
    - "Whenever you cast a spell that targets a creature or a spell"
    - "Whenever you cast an instant or sorcery spell that targets a creature or another spell"
  - False read (a real second clause, expected null, got a cast reading with narrowed: true). The verb list doesn't cover these:
    - "... from your hand or cycle a card"
    - "... from your graveyard or sacrifice a permanent" (the fetch tape sacrifices, so this could give a false silent-wrong)
    - "... from your graveyard or discard a card"
    - "... from exile or an opponent activates an ability" (a new subject whose verb isn't in the list)
    - "... targets one or more creatures you control or a player draws a card"
    - "... from exile or an artifact, creature, or enchantment you control enters" (`[^,]` stops at the comma)
  - Correct: the 6 real clause cards; "or ~ attacks", "or play a land", "or copy a spell", "or a creature you
    control dies", "or you cast"; and all 15 narrowing lists I tried.
- Tests: oracle.test.ts:317-356 cover both sides. The "flying or reach" test is flipped.

## (2) Krovikan Whispers / NOT_A_TRIGGER (audit.ts:127, 284-287)

- I ran the full audit at 379cbb7b with the rule on, and again with the rule off (a local edit, reverted afterwards). Findings were keyed by
  class, card and ability.
  - On but not off: only "silent-wrong | Krovikan Whispers".
  - Off but not on: none.
  - No count changed on any shared finding.
- Compared with 51e5a025 (review 2's run): nothing lost. Gained: 24 window-wrong (the list below), Krovikan as silent-wrong, and
  a not-automated finding for both Shadow the Hedgehog and The Fantastic Four.
- The regex only matches the runtime's control-change notice (engine/effects/triggers.ts:452). Nothing else is hidden.

## (3) Workflow

- rules-audit-nightly.yml:69 now reads `if: ${{ !cancelled() }}`. Nothing else in the file changed.

## (4) baseline.json

Compared c16afed3 and 379cbb7b class by class. No id was removed from any class.

- window-wrong, 722 to 746, +24 ids:
  - Battlegate, Riverfall, Shorecrasher, Woodlurker and Nightsky Mimic; Shadow the Hedgehog; Fluros; Reparations;
  - Arnyn; Danitha; Dogmeat; Fin Fang Foom; Vesuvan Duplimancy; Duskana; Tetsuko Umezawa, Pursuer; Second Stage;
  - Talion; The Fantastic Four; "Name Sticker" Goblin; The Rhystic Storyteller; Reyav; Bess; Volo; Rainbow Dash.
- silent-wrong, 180 to 181, +1 id: 4baf3db86f, Krovikan Whispers.
- Every other class and fallbackCommanderLegal (2,370) is unchanged. The 24 match the 24 new window-wrong cards of the fresh run exactly.
- 30 cards dropped in round 1. 6 of them are still not tracked, and they are exactly the 6 clause cards (Glava, Neerdiv, Kai Winn,
  Faldorn, The Lost and the Damned, Rover). That is by design.

## (5) Numbers

Fresh `audit:cards --jobs 3 --check`: 121 s, 14,529 audited, 16,323,352 compared, "audit check passed".

| Measure                      | Fresh run                   |
| ---------------------------- | --------------------------- |
| fires-wrong                  | 4                           |
| window-wrong                 | 746 (665), 49,040 scenarios |
| silent-wrong                 | 181 (167), 1,600 scenarios  |
| no-event                     | 68 (61)                     |
| not-automated                | 257 (224), 5,426 scenarios  |
| claims-triggers-wrong        | 35 (32)                     |
| fallback                     | 2,370                       |
| play-outs                    | 870 / 839 / 97              |
| conditions read              | 14,131 of 16,339            |
| shape "put into a graveyard" | 63 (60)                     |

- All of these match docs/rules/coverage-report.md, engine-gaps.md (77 noncreature, 2 208 unread) and ops/reports/T-196a.md.
- My run had no edhrec.json.gz (review 2's scratchpad doesn't have it). So the Decks columns are 0, and the example and row
  orders in sections 1-3 and in the top-shape tables differ. The counts don't depend on it.

## Commands

- `pnpm check`: exit 0 (6 warnings, 8 infos, the same as before).
- `vitest run test/audit --maxWorkers=1`: 67/67.

## Nits (non-blocking, file or ignore)

1. oracle.ts:298 NEW_CLAUSE, false reads. The verb list lacks cycle, sacrifice, discard and draw(s), and a new subject
   followed by a verb outside the list ("or an opponent activates", "or a player draws") isn't caught. `[^,]*?` misses comma-list
   subjects. 0 cards today. A new card with such wording would show as a new finding (the --check fails), not stay hidden.
   A safer form would be: "or/and" + article/you/player/opponent + any verb, or a denylist of narrowing words instead of an
   allowlist of verbs.
2. oracle.ts:298, false unread: "or a spell" / "or another spell" inside a "targets ..." tail. 0 cards today. It only costs
   coverage.
3. ops/reports/T-196a.md:134 (round 2 item 1) names the 6 conditions that stay unread. It doesn't say these 6 were true
   window-wrong findings in round 1 that the audit no longer tracks (review 2 checked Kai Winn by hand). One clause would fix it.
