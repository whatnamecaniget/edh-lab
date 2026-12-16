# T-196a review 2 (independent reviewer, fixes only)

Branch t/T-196a, f1e81842..51e5a025, reviewed in a detached worktree
(D:/Temp/claude/s/297212223250/scratchpad/rev196a2) with the data branch of 2026-12-16 (cards.v2.json.gz 5.0 MB,
edhrec.json.gz 2.6 MB). One process at a time. Review 1's own run at f1e81842 (scratchpad/audit-out) was the
"before" side of every comparison.

## Verdict: CHANGES (one small item)

The three required fixes are right and the numbers reproduce exactly. The baseline by ids and the workflow split
are good. One problem: the fix for review item 4 (skipped tails with "or"/"and") is too broad. It makes 33
conditions unread, and only 6 of them hold a second clause. The other 27 are plain narrowing lists. This drops 30
window-wrong cards. I checked all 30 by hand: every one was a true finding. The report says they were "no longer
read", which is true, but it reads as if they were audit noise. They weren't, and they are now off the baseline.

## Required

1. **packages/core/src/audit/oracle.ts:296-302 (`onlyNarrows`) and test/audit/oracle.test.ts:324: "or"/"and" inside a
   narrowing list makes the condition unread.**
   - Readable conditions (my count over all 35,132 cards, 16,474 conditions): 14,099 at f1e81842, 14,133 now, and
     14,166 with `onlyNarrows` switched off. On the builder's basis (16,339 conditions) that is 14,070 to 14,104:
     the same +34. So `onlyNarrows` takes 33 conditions out (0.2%). That is not many, but most of them are wrong.
   - Correctly unread (a second clause, the Glava case): Glava, Five-Advents Mage; Neerdiv, Devious Diver; Kai Winn,
     Faithless Leader; Faldorn, Dread Wolf Herald; The Lost and the Damned; The Strixhaven-Lorwyn Rover ("or a
     creature spell of the chosen creature type").
   - Wrongly unread (all narrowing): "a spell that's both red and white" and the other four Mimics; "that's enchanted
     or equipped" (Dogmeat, Reyav); "with flash or haste" (Shadow the Hedgehog); "with power or toughness 1 or less"
     (Arnyn, Tetsuko Umezawa, Pursuer); "with flying and/or haste" (Rainbow Dash); "with base power and toughness 2/2"
     (Duskana); "mana value 4, 5, or 6"; "that targets you or a creature you control" (Reparations); "that targets an
     opponent or a creature an opponent controls" (Danitha); "from anywhere other than a graveyard or exile"; Volo;
     Fin Fang Foom; Vesuvan Duplimancy; Talion; Fluros; The Fantastic Four; and more.
   - Cost: window-wrong went from 717 to 722 with 30 cards dropped. I checked all 30 against the oracle text and the
     example. All 30 are true. In each one the oracle's "silent" holds whatever the tail says, because the player,
     the controller or the kind of event is already wrong. Examples: Battlegate Mimic in seat 2 when seat 0 casts Fog;
     Dogmeat and Reyav in seat 2 when seat 0's Bear attacks; Bess and "Name Sticker" Goblin when a Forest is played;
     Kai Winn and Reparations when their own controller casts. The engine still opens these reminders (no engine code
     changed), so these are live engine gaps that are no longer tracked.
   - The test at oracle.test.ts:324 locks this in: "a creature with flying or reach enters" is expected to be unread,
     but that is a narrowing tail.
   - Fix: return false only when the "or"/"and" starts a new clause. That is a verb (activate(s), cast(s), enters,
     dies, attacks ...), a new subject ("you ...", "a land you control enters ..."), or a second spell noun ("or a
     creature spell ..."). Keep noun and adjective lists. I tried a quick sketch of the verb half:
     `\b(?:or|and) (?:activates?|casts?|you |an? (?:land|creature|artifact|permanent|nontoken)[^,]* (?:enters?|dies|attacks?))\b`.
     It reads 14,161 conditions and keeps 5 of the 6 clause cases unread. Rover also needs "or a(n) … spell".
   - After the fix: flip the test at :324, re-run, and put the 30 back into baseline.json. In ops/reports/T-196a.md:110,
     say the 30 were true findings that are no longer read, or that they came back.

## Should (or file)

2. **packages/core/src/audit/audit.ts:274-290 (`unplaced`): an engine notice that isn't a trigger hides a true finding.**
   Turning the rule off for one run changes exactly one card: Krovikan Whispers, silent-wrong ("When this Aura is put
   into a graveyard from the battlefield, you lose 2 life for each age counter"; the engine does nothing). Its only
   unplaced instance is the runtime's "Krovikan Whispers left the battlefield: its control effect ends ... (CR 611.3a,
   613.1b)". That is a control-change notice, not a trigger. Cost today is 1 card (silent-wrong would be 181). Fix:
   skip instances whose text is such a notice, or count them as unmatched without blocking the verdict. Or file it.
3. **.github/workflows/rules-audit-nightly.yml:69 (`publish`, `if: always()`):** the job also runs when someone
   cancels the run. `if: ${{ !cancelled() }}` is the usual form. It does no harm: the download fails, the publish
   step is skipped, and nothing is pushed. Nit.
4. **audit.ts:213 (`doubles`):** any card whose text says "triggers an additional time" never gets "fires too often"
   when max > 0, even for an ability the doubling doesn't cover. That's fine for Veyran. Nit: it could be scoped to
   the doubled ability types later.

## What I checked

### (1) The three required fixes

- **"enters the battlefield" (audit.ts `squash`).** silent-wrong went from 239 to 180: 64 left and 5 came in.
  - Of the 64 that left: the 62 "enters the battlefield" cards, The Countess of Counterspells (item 2), and Krovikan
    Whispers (lost to `unplaced`, see item 2 above).
  - Noble Ox, Phyrexian Cytoshaper and The Countess have no finding of any class now. Noble Ox's engine text is
    "When ~ enters, all unblocked creatures attacking you become blocked by ~." with 0 unmatched.
  - The 5 new ones are all true: Fire Nation Warship and U.S.S. Enterprise-C (a noncreature "dies", CR 700.4);
    Psychomancer and Slagstone Refinery (a noncreature artifact put into a graveyard); Giggling Skitterspike (blocks).
- **silent-wrong precision, 25 of the 180 by hand (seeded): 25/25 right (100%).**
  - Batch combat damage: Gonti, Canny Acquisitor; Grim Hireling; Midnight Pathlighter.
  - Combat damage to a creature: Grotesque Hybrid, Phage, Serpentine and Stone-Tongue Basilisk, Mephitic Ooze,
    Mercurial Kite, Pit Spawn.
  - "deals damage": Phantom Nishoba.
  - A noncreature put into a graveyard: Lembas, Implement of Ferocity, Nihil Spellbomb, Oathkeeper, Fiery Mantle,
    Spirit Loop, Nimblewright Schematic, Summoning Station (itself, CR 603.10a), Psychomancer.
  - A land put into a graveyard: Akki Raider, Sarulf (an opponent's fetch).
  - Szarel: the sacrifice of a nontoken permanent on its controller's turn.
  - Big Spender: becomes blocked.
  - Seer of Stolen Sight: "artifacts and/or creatures".
- **window-wrong 717 to 722: 35 new and 30 dropped, as the builder says.**
  - 10 of the 35 new, by hand: 10/10 true. They are the battalion cards (Wojek Halberdiers, Daring Skyjek, Captain
    America, General Thunderbolt Ross, Firemane Avenger, Boros Strike-Captain, Legion Loyalist) and Sokka: the engine
    reminds when only another creature attacks. Also Isamaru and Yoshimaru and Princess Snowfall: a reminder when a
    Forest is played.
  - The 30 dropped: all checked, all true (Required item 1).
- **"permanent spell" (oracle.ts:376-380):** in spell mode it is read as `noneOf: [instant, sorcery]`. CR 110.4b
  checked against the CR text. Eight conditions changed reading (The Countess, the five Defilers, Unbound
  Flourishing, Archmage of Echoes), all correctly. The test uses The Countess and Fog.
- **"dies" (oracle.ts:764-766):** there is no creature test any more. CR 700.4 checked ("is put into a graveyard
  from the battlefield"), and the header (line 10) is fixed. Tests: G'raha Tia (artifact fires, land silent) and
  Ajani's Last Stand (planeswalker fires, exile silent).
- **Sacrifice:** cited as 701.21a at line 10 and line 515. Checked in the CR: 701.21a is sacrifice and 701.17a is mill.
- The other 67 conditions that are read now and weren't before are the new list and "other" reading: "enters or
  turned face up / transforms / specializes / becomes monstrous", "dies or is put into exile", "~ and at least N other
  creatures attack" (battalion, Sokka), Skitterspike. These are sound: an "other" half makes the ability never
  "silent".

### (2) The should-do items

- **Skipped tails:** see Required item 1. Before and after counts are given there.
- **Baseline by ids** (report.ts `checkBaseline` / `baselineOf`; baseline.json has 1,009 ids = 4 + 722 + 180 + 68 +
  35). Tried end to end with `--check --decks <dir> --decks-only` (Lembas, Grim Hireling):
  - unchanged baseline: exit 0, "audit check passed";
  - Lembas's id removed from silent-wrong: exit 1, "AUDIT FAILED: silent-wrong: 1 card(s) not filed as a known gap
    (engine-gaps.md): Lembas";
  - a new card added to the cards file (a copy of Lembas under a new oracle id): exit 1, "... Lembas Test Clone".
  - The file was restored afterwards (`git status` clean).
  - The unit test also covers a card filed under another class.
- **Workflow:**
  - Top-level `permissions: contents: read`. Only `publish` has `contents: write`.
  - Both checkouts in the audit job have `persist-credentials: false`, and the data branch is read as a second
    checkout.
  - The `data-branch-publish` group is only on the publish job. The workflow-level group is `rules-audit-nightly`.
  - Handoff: `upload-artifact` (`if: always()`) to `download-artifact` (`continue-on-error`), and the publish
    step only runs on a successful download.
  - The publish job pushes only `origin data` from a fresh `git init` (`git push --force origin data`). It never
    touches main.
  - Exit 1 of the audit fails the run after the report is published.
  - It has still never run on Actions; run it once by hand after the merge.
- **Sokka and Giggling Skitterspike are read** (tests in oracle.test.ts).
  - Sokka is now window-wrong when only another creature attacks, which is true.
  - Skitterspike is silent-wrong on blocks, which is true.
  - Unsettled Mariner, Ark of Hunger and Terrasymbiosis are filed in engine-gaps.md as needing a probe.

### (3) Reproduction

`audit:cards --jobs 3 --check`: 151 s, 14,529 audited, 16,292,652 comparisons, "audit check passed", no "baseline
can be lowered" lines.

| Class                                 |           Report |       Reproduced |
| ------------------------------------- | ---------------: | ---------------: |
| fires-wrong                           |                4 |                4 |
| window-wrong                          |        722 (645) |        722 (645) |
| silent-wrong                          |        180 (166) |        180 (166) |
| no-event                              |          68 (61) |          68 (61) |
| claims-triggers-wrong                 |          35 (32) |               35 |
| anthem classes                        |                0 |                0 |
| not-automated                         |        255 (222) |        255 (222) |
| word-matched fallback (legal)         |            2,370 |            2,370 |
| play-outs / shown again / bot by hand |       846/815/94 |       846/815/94 |
| conditions read                       | 14,104 of 16,339 | 14,104 of 16,339 |

The generated coverage-report.md matches the committed docs/rules/coverage-report.md line for line once biome's
table padding is ignored. The only difference is the runtime (151 s against 120 s). The T-195 column was not
re-run (out of scope).

### (4) Commands

- `pnpm check`: exit 0. The 6 warnings are in files that were there before (interpret.ts, interpret.test.ts,
  multiplayer.test.ts, timing.test.ts), none in audit files.
- Audit tests: 65/65 in 3.5 s.
- Core suite (`pnpm --filter @edh-lab/core test`): 3,054 passed and 104 skipped, plus 11 perf tests. It ran alone
  with no timeouts.
- `pnpm build`: ok.
