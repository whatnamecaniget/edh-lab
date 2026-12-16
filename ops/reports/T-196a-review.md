# T-196a review (independent reviewer)

Branch t/T-196a at f1e81842, reviewed in a detached worktree (D:/Temp/claude/s/297212223250/scratchpad/t196a-rev) with
the data branch of 2026-12-16 (cards.v2.json.gz 5.0 MB, edhrec.json.gz 2.6 MB). One process at a time.

## Verdict: CHANGES

The tooling is good and the headline numbers reproduce exactly. The oracle is independent of the parser, and four of
the five finding classes are precise. But a quarter of the silent-wrong class is the audit's own mistake, not the
engine's. engine-gaps.md files it as an engine gap and baseline.json locks it in. Items 1 to 3 are small and required.
Items 4 to 7 should be done, or filed.

## Required

1. **packages/core/src/audit/audit.ts:145-146 (`abilityOf`): 62 silent-wrong cards are false positives.** The effects
   text normaliser (rules/effects/text.ts:27) rewrites "enters the battlefield" to "enters". So the engine's instance
   text is "When ~ enters, ..." while the oracle's key is `squash("When ~ enters the battlefield")`. The instance is
   counted as `unmatched`, the ability as "nothing", and the result is silent-wrong. All 62 silent-wrong cards whose
   text says "enters the battlefield" have `unmatched` > 0. Checked directly: `triggersFor` on the self-enters tape
   gives "When ~ enters, all unblocked creatures attacking you become blocked by ~." (Noble Ox) and "When ~ enters,
   incubate 1." (Phyrexian Cytoshaper). Self-tape findings are never played out (`confirm` skips `self-`), so nothing
   catches this. Fix: normalise "enters the battlefield" to "enters" on both sides of `abilityOf`. Also, a card with
   unmatched instances on a call should give "unknown" for that call, not "nothing". The same bug can hide window-wrong
   findings (an unmatched reminder is not counted). Then re-run the audit, lower silent-wrong in baseline.json (239 to
   about 176), and rewrite the engine-gaps.md silent-wrong row. Its "58 cards that aren't Commander-legal (enters the
   battlefield in old wording)" is not an engine gap: the engine triggers them.
2. **packages/core/src/audit/oracle.ts:348: "permanent spell" is read as any spell.** `w === "permanent"` sets
   `noun` and adds no type, so "Whenever you cast a permanent spell" fires on Fog. CR 110.4b says a permanent spell
   is an artifact, battle, creature, enchantment or planeswalker spell. False positive in the run: The Countess of
   Counterspells, silent-wrong, "cast instant of seat 0 by seat 0", oracle fires, engine nothing. In spell mode, read
   "permanent" as `noneOf: [instant, sorcery]` (or anyOf the five types). Add an oracle test with this card.
3. **packages/core/src/audit/oracle.ts:713 and :10: "dies" requires a creature, which goes against CR 700.4.** CR 700.4
   says "dies" means "is put into a graveyard from the battlefield", with no creature in it. G'raha Tia's "one or more
   other creatures and/or artifacts you control die" and Ajani's Last Stand's "a creature or planeswalker you control
   dies" read as silent when a noncreature artifact or a planeswalker goes to the graveyard. No probe kills a
   noncreature today, so the numbers don't change yet, but the first such probe would give false findings. Drop the
   creature test (the pattern's `anyOf` already says which types count). Fix the header (line 10). Lines 10 and 482
   cite 701.17a for sacrifice, but in this CR 701.17a is mill and sacrifice is 701.21a.

## Should (or file)

4. **oracle.ts:299 (`readObject` tail): a cut tail can hide a second alternative.** The `with |that ...` cut drops
   everything after it, including "or activate an ability ...". Glava, Five-Advents Mage ("Whenever you cast a
   permanent spell with {X} in its mana cost or activate an ability with {X} ...") is read as cast only. An
   activation would get a firm "silent", which breaks the soundness rule in the header ("every word the reader skips
   can only narrow"). Return null when the cut tail contains " or " followed by a verb. Latent: no probe activates.
5. **report.ts `checkBaseline`: the baseline counts cards, so new regressions can hide behind fixes.** If T-195 fixes
   280 window-wrong cards and a later change breaks 20 others, the nightly stays green. Keep the oids per class
   (about 1,100 ids, small: this is not bulk data) and fail on any oid that isn't filed.
6. **.github/workflows/rules-audit-nightly.yml: least privilege and lock time.**
   - `contents: write` and the persisted checkout token are live while `pnpm install` and the whole audit run.
     audit-weekly.yml and ci.yml already split the work: a read-only job, then a publish job with
     `contents: write`. Do the same here, and set `persist-credentials: false` on the audit job.
   - The `data-branch-publish` concurrency group is held for the whole run (about 5 minutes) instead of only the
     publish step. forge-nightly, guide and policy-tune set it on the publish job only. GitHub keeps at most one
     pending run per group, so a long holder raises the chance that another workflow's pending publish is cancelled.

   The rest is fine:
   - no secrets, only `github.token`;
   - actions pinned to @v4 like every other workflow here (none of them uses SHA pins);
   - the data branch is read with `git fetch --depth 1 origin data`;
   - it publishes `audit/` on the data branch with the same orphan force-push as data-nightly, plus an artifact, and
     nothing on main;
   - the fail rule runs after publishing;
   - it is cheap: about 2 to 3 minutes of audit plus install, roughly 150 runner-minutes a month;
   - Actions can run it: 5 MB input, and 133 s with 3 threads here.

   It has never run. Run it once with `workflow_dispatch` after merge.
7. **Owner-deck cards the oracle can't read (all five confirmed unread):**
   - Sokka, Lateral Strategist: "~ and at least one other creature attack". A probe exists (self-attacks), so this
     can be read.
   - Unsettled Mariner: becomes the target. No probe.
   - Ark of Hunger: cards leave your graveyard. No probe.
   - Giggling Skitterspike: "attacks, blocks, or becomes the target of a spell". The comma list defeats
     `readClause`. The attacks and blocks halves could still give "fires".
   - Terrasymbiosis: counters. No probe.

   Suggest reading Sokka and Skitterspike. File the other three as "needs a probe".

## What I checked

### (1) Independence and oracle correctness

- `oracle.ts` has no imports at all. Its reading code (`readObject`, `readClause`, `readPlayerEvent`,
  `fitsAlternative`) is built differently from rules/effects (regex per clause, Fit = yes/no/maybe), and I found
  no logic copied from the parser. `audit.ts` and `statics.ts` import the engine, which is correct: they are the
  comparison side.
- Hand check of 40 random distinct read conditions (seeded, from the 1,320 distinct read conditions on the data
  branch) against the CR: **38 right, 2 wrong.** The two wrong are G'raha Tia (dies on artifacts, item 3) and Glava,
  Five-Advents Mage (dropped "or activate" alternative, item 4). Both are latent with today's probes.
- Separately found: "permanent spell" (item 2, a live false positive).
- Right in the sample:
  - "another" and "or another" (Umbris, Thieves' Guild Enforcer);
  - "attacks you or a planeswalker you control" (Palazzo Archers);
  - "one or more ... attack";
  - "enchanted creature" (Breath of Fury, Lust for War);
  - "player or planeswalker" read as player;
  - "for the first time each turn", "first spell each turn" and colour or subtype words, all as narrowing;
  - Rock Basilisk / Abomination "blocks or becomes blocked by X": both halves narrowed.

### (2) Reproduction

`audit:cards --jobs 3 --check`: 133 s, 14,529 audited, 16,299,372 comparisons, check passed. Counts are identical to
the report:

| Class                                              |         Report |     Reproduced |
| -------------------------------------------------- | -------------: | -------------: |
| fires-wrong                                        |              4 |              4 |
| window-wrong                                       |            717 |            717 |
| silent-wrong                                       |            239 |            239 |
| no-event                                           |             68 |             68 |
| claims-triggers-wrong                              |             35 |             35 |
| anthem classes                                     |              0 |              0 |
| word-matched fallback (legal)                      |          2,370 |          2,370 |
| play-outs played / shown again / bot acted by hand | 846 / 811 / 96 | 846 / 811 / 96 |

### (3) Precision (by hand, against oracle text and the example scenario)

| Class        | Sampled | Right | Precision | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------ | ------: | ----: | --------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fires-wrong  | 4 (all) |     4 |      100% | Edric, Gonti, Firkraag, Gix: damage to seat 2 = the source's controller                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| window-wrong |      30 |    30 |      100% | Kels / Kingpin / Skittering Precursor (dies is not a sacrifice; checked the tape uses lethal damage), Pangosaur (fetched land is not played, CR 305.1), Troi, Nightmare Sower, Storm, Hissing Miasma, ...                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| silent-wrong |      30 |    19 |       63% | 11 false: Polis, Really Charming Prince, Processing Plant, All-Star Kicker, Kylem All-Star, Leech Medic, Burn the Phyresis, Noble Ox, Mana Conference, Phyrexian Cytoshaper, Liliana's Other Contract (item 1). True: noncreature "is put into a graveyard" (Spellbombs, Spine of Ish Sah, Lembas ...), "one or more creatures you control deal combat damage" (Midnight Pathlighter, Orochi Soul-Reaver), "deals damage" (Paladin of Prahv, Horned Cheetah), "deals combat damage to a creature" (Kashi-Tribe Warriors, Death Charmer), Szarel, Jumbo Cactuar ("10,000 Needles —" flavor word with a comma). Class-wide at least 63/239 false (62 + The Countess), so at most 74% |
| no-event     |      30 |    30 |      100% | all main-phase triggers (CR 505.4); the engine raises no event                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Twenty tricky cards the audit calls clean: I looked at every engine trigger instance per tape and seat.

- All right: Rhystic Study, Smothering Tithe (the draw-step card included), Mulldrifter, Blood Artist, Soul Warden,
  Impact Tremors, Esper Sentinel (once per turn on the instants tape), Mystic Remora, Zulaport Cutthroat, Grim
  Haruspex, Sheoldred, the Apocalypse (both halves to the right player), Ohran Frostfang, Toski, Bitterblossom,
  Phyrexian Arena, Lotus Cobra (two triggers on the fetch line), Aetherflux Reservoir.
- Statics:
  - Panharmonicon and Yarok are correctly flagged claims-triggers-wrong in seat 2.
  - Torpor Orb, Hushbringer and Elesh Norn, Mother of Machines turn seat 0's Soul Warden into a reminder from both
    seats. That is in scope, so correctly not wrong.
  - Statics in scope that the engine ignores (auto-triggers anyway) are not a class. Not seen here; worth a class
    later.

### (4) Parser fixes, all 35,132 cards, merge base 452c6cd9 vs branch

- **256 cards and 268 abilities changed:**
  - 255 Static (Manual) to Triggered, with 251 distinct flavor words;
  - 12 DealsDamage `to: any` to `player`;
  - 1 Spell to Triggered (Summitfest Closing Ceremony "Covercast —", Alchemy, harmless).
- No other ability changed, and nothing went from parsed to Manual.
- **25 changed abilities checked by hand: all 25 right.** For example:
  - Gau "Rage" attacks;
  - Magus Lucea Kane, beginning of combat, yours;
  - Thijarian Witness: Dies, with the intervening "if" kept as a Manual condition;
  - Jaya's Phoenix and Plain Walker: player;
  - Duchess, Wayward Tavernkeep: DealsDamage, you, combat.
- No prefix that carries rules meaning is stripped. Max speed and Solved are kept, and the list is flavor words
  (Warhammer, Doctor Who, Final Fantasy, Marvel, Fallout, Un-sets).
- Two side effects, both documented by the builder:
  - Some newly readable triggers have unread conditions, so they now take the word-matched route (fallback +35;
    e.g. Cleopatra's "Betrayal", Owlbear Cub's "Mama's Coming").
  - Combat damage to a planeswalker no longer triggers "player or planeswalker" (filed in engine-gaps.md).

  Net effect: a clear improvement, no regression found.

### (6) Commands

- `pnpm check`: exit 0. Biome warnings are only in pre-existing files; the T-196a files are clean.
- Audit tests: 57/57 in 3.2 s.
- Core suite: 3,046 passed, 104 skipped, plus 11 perf tests.
- `pnpm build`: ok.

### Card acceptance

- Report generated from real data and committed (summary only): yes. The full JSON goes to the data branch or an
  artifact.
- Under 15 minutes: yes.
- Every remaining mismatch filed with a count: yes, but the silent-wrong count and row are wrong (item 1).
- CR-numbered regression tests with real cards for both fixes: yes (Royal Warden, Displacer Kitten, Red XIII, Psychic
  Frog).
- Oracle unit tests for the ten named cards: yes, all ten are in oracle.test.ts with CR numbers.
- The nightly fails on "mismatches > 0" only above the baseline, which the card allows through "filed gap", but see
  item 5.
