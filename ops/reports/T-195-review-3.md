# T-195 review round 3 (independent reviewer)

Branch `t/T-195` at 885d45b7 (over main d40dcf02). My own detached worktrees, all under
`D:/Temp/claude/s/297212223250/scratchpad/t195rv3/`: `br` (branch, instrumented), `main` (d40dcf02, instrumented),
`a1` (branch, clean, for the official commands), `a0` (9273cc9e, for the audit "before"). Nothing pushed or merged.
Probes, logs and sweeps are in the same folder (`probes-*.jsonl`, `l-*.jsonl`, `efz-*.jsonl`, `sweep-*.json`).

## Verdict: CHANGES

The clause-level reader is sound: I found no wrong silence that comes from how `unparsed.ts` reads the words.
The 200-condition sweep, 40 wordings I wrote myself, the oracle property test, and both fuzz differentials all
came out clean. But two facts the reader gets from `factsFor` are not provable, and each one silences a real
trigger that main reminded. One of them is in the owner's own Toph deck.

## Required changes

1. **packages/core/src/engine/effects/triggers.ts:487** (`hostsSource`), read at unparsed.ts:449. CR 603.10a: a
   leaves-the-battlefield trigger looks back in time. When the trigger is read, the engine has already detached the
   Aura or Equipment from the permanent that left: `attachedTo` is `null` on the Bears' leave event. So
   "enchanted/equipped X dies" is always silenced.
   - **Kaya's Ghostform** ("When enchanted permanent dies or is put into exile, return it to the battlefield"), a
     common Commander card, on its controller's Bears:
     - The controller bolts the Bears in their own turn: main reminds, the branch gives nothing.
     - An opponent bolts the Bears in the opponent's turn: the same.
     - Probes P8 and P12 in `probes-*.jsonl`. A debug log shows `leaves Grizzly Bears … ghostform battlefield:570->null`.
   - **Forgeborn Phoenix** ("~ or equipped creature dies") has the same shape.
   - Fix: on a leaves event, the source's attachment has to come from look-back information. Record what the
     Aura/Equipment was attached to in the event, or keep `attachedTo` on the LKI. Until then, treat a detached
     Aura/Equipment source as "may be the host" (keep the reminder).
   - Add a submit()-level test: Kaya's Ghostform plus Lightning Bolt on the enchanted creature, in both turns.
   - Same root cause, pre-existing, not a T-195 regression: the PARSED "equipped creature dies" never fires either.
     **Skullclamp** on Bears, bolted: nothing on main or on the branch (probe P10; triggers.ts:84 reads the same
     `attachedTo`). Worth a card, since Skullclamp is a staple.
2. **packages/core/src/engine/effects/unparsed.ts:416-419** (the type check in "you tap a creature for mana"). The
   engine applies no type-changing effects. Earthbend is resolved by hand (TableAction has no way to make a land a
   creature). So a land the owner earthbends is still a "land" to the engine, and **Badgermole Cub** ("Whenever you
   tap a creature for mana, add an additional {G}") is silenced when he taps it.
   - Probe P13: Badgermole Cub plus a Forest with a +1/+1 counter, tapped for mana. Main reminds; the branch gives
     nothing.
   - Badgermole Cub and five earthbend cards (Toph, Earthbending Master; Avatar Kyoshi; Earthbender Ascension; …)
     are in the owner's Toph deck, and earthbend is the Cub's own ETB. The words are read right, but the fact
     "this permanent isn't a creature" can't be proved.
   - The builder listed this under "uncertain". By the card's rule ("silence only what is proved") it has to keep the
     reminder.
   - Smallest fix: keep it for a land that has counters on it. Earthbend always adds +1/+1 counters, so this keeps
     the 769 silences of other players' taps and the artifacts. Or keep it for every land of the trigger's controller
     (about 250 more reminders per 60 games).

## Coordinator's extra items (T-196a audit on 885d45b7)

- (a) **Sokka, Lateral Strategist reminds when he attacks alone.** A window for a false condition (CR 603.2: "~ and
  at least one other creature attack" needs a second attacker). This is not a regression and not a silence:
  - Main reminded on every attack (829 in 60 games); the branch reminds only on Sokka's own attack event (70).
  - The attack event is per creature and carries no "who else attacked" fact, so the reader can't tell.
  - **Not blocking, should fix** in a follow-up: give unparsed.ts the declared attackers, or check
    `g.turn` combat attackers for this clause shape.
- (b) **15 "cast an instant or sorcery spell from your hand / with mana value 5 or greater" cards** (Gale, Waterdeep
  Prodigy; Dirgur Focusmage; Geist of Regret; Jodah; Sunbird's Invocation …) remind for a creature spell or a Fog.
  - These triggers became Manual when the parser stopped dropping "from …" (round 0/1; filed as T-197).
  - Right now the cast event gives the reader no object: `objectIdOf` returns nothing for "cast".
  - It is an extra window on the controller's OWN cast, never another player's and never a silence. So it is
    allowed by "in doubt, remind", but it is noise: the spell's types are on the stack.
  - **Not blocking, should fix** with T-197, either way:
    - give the cast event its spell object, so the reader can check "instant or sorcery" / mana value;
    - or automate "from your hand" from `StackDetail.from`, which removes these windows entirely.
  - Note also that main automated these correctly when cast from hand. The branch turns the good case into a manual
    window as well. That is a known, documented trade.

## (1) Round-2 items, my own probes through submit() (4 seats, real cards from the data branch)

| Probe                                                                            | main                 | branch                                                     |
| -------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------- |
| Voice of Resurgence (seat 1) bolted by seat 0 in seat 0's turn                   | remind ×2            | remind ×1 (its death) ✔                                    |
| Voice bolted by its controller in its own turn                                   | remind ×2            | remind ×1 ✔                                                |
| Seat 0 bolts its own Bears in seat 0's turn (Voice on seat 1)                    | remind ×2 (wrong)    | nothing ✔                                                  |
| Seat 0 casts Bolt in Voice's controller's turn                                   | remind               | remind ✔                                                   |
| Kratos (seat 1); seat 0 Murders its own God Anzrag                               | remind               | remind ✔                                                   |
| Killian (seat 1) casts Vow of Duty on seat 0's Bears; Bears attack seat 2        | remind               | remind ✔                                                   |
| Synthetic "Whenever you or an opponent casts a spell" (seat 1); seat 0 casts Opt | remind               | remind ✔                                                   |
| Artful Looter (seat 1); seat 0 plays a Forest                                    | remind               | remind ✔                                                   |
| Titan of Littjara + Katara, the Fearless; Titan attacks                          | static reminder only | automated + extra-copy reminder ✔                          |
| Lotus Cobra + Traveling Chocobo; play a Forest                                   | one static reminder  | orderTriggers, then 2 automated copies, 2 colour prompts ✔ |
| Amulet of Vigor; Evolving Wilds fetches a basic (enters tapped)                  | remind ×2            | remind ×1 ✔                                                |

## (2) Hunt for wrong silences

**(a) Owner-deck bot fuzz.** The decks are Katara, the Fearless and Toph, the First Metalbender, two seats each,
basic and threat-aware bots, 60 seeds, turn cap 60. They are read from edh-lab-private; nothing was copied.

|                        | main d40dcf02                      | branch 885d45b7                    |
| ---------------------- | ---------------------------------- | ---------------------------------- |
| reminders              | 7,225 (4,532 check + 2,693 static) | 1,015 (373 check + 642 extra-copy) |
| automated triggers     | 554                                | 3,257                              |
| stuck / deadlock / cap | 0 / 0 / 0                          | 0 / 0 / 0                          |
| games ended            | 52/60                              | 56/60                              |
| refusals               | 404                                | 257                                |

These numbers are the same as the report's. Every reminder that existed on main and is gone on the branch was
logged at the moment it was silenced, with the event as facts. I judged each distinct card and wording by hand:

- **Unparsed conditions silenced (3,617):**
  - Badgermole Cub 1,129: another player's tap, or a land/artifact.
  - Amulet of Vigor 1,019 and Tiller Engine 451: untapped entries or another player's.
  - Sokka 618: other attackers.
  - Horizon Explorer 400: other players' attacks.
  - All are correct by the printed words. The one exception is Badgermole on a hand-earthbended land (item 2):
    the 252 "own land tapped" events would be wrong for any land the owner had earthbended.
- **"During" (29):** Suki in other players' turns. Correct.
- **Statics no longer applied (2,396):** grouped by static, card and event, with the static's controller logged.
  - Where the static's controller is the trigger's controller (296), the trigger is never one it applies to:
    - Katara, the Fearless with non-Allies: Ironwill Forger, Guardian Project, Biorganic Carapace, Allied Teamwork.
    - Traveling Chocobo with non-land/Bird entries or non-enter events.
    - Roaming Throne with non-creatures.
  - The rest are another player's statics. All correct.
- **Bots:**
  - Bots never carry out reminders: 1,007 "may not have triggered" notes.
  - No stalled game.
  - The Katara bot keeps its Ally triggers. Automated triggers on main → branch: Ondu Cleric 9 → 68, Earth King's
    Lieutenant 3 → 40, Turntimber Ranger 3 → 66, South Pole Voyager 8 → 64. There were 642 extra-copy reminders.

**(b) Effects fuzz** (EFFECTS_FUZZ=30: fuzz, events-fuzz and costs-fuzz, same seeds):

- Reminders: 1,793 on main (1,696 + 97 static) against 703 on the branch (687 + 16 extra).
- Silenced: Edgar Markov 969, all other players' casts. Correct.
- Statics no longer applied: 144, all Roaming Throne on a non-creature, or another player's. Correct.

**(c) New sweep.** The branch parser leaves 2,821 Manual conditions (1,436 distinct). I ran `manualPossible` on all
of them over an enumerated event grid: 21 event shapes × actor × whose object (source / yours / theirs / host) ×
tapped × creature/land/artifact × whose turn.

- Seeded sample of 200 (seed 195): 69 of them silence something. I read each condition and judged the silenced
  cells from the CR (102.3, 109.5, 500.1, 508.1, 603.2, 605.3a). **0 wrong silences.**
- The 1,024 conditions that silence anything, grouped by shape:
  - The large groups are "iff actor=you" 348, "iff source" 289 and "iff yours" 279. A text check found no
    condition in them without the matching words.
  - I read every one of the 150 rarer shapes (opponent's object, host, turn, tapped, type) by hand. All correct.
- The only wrong silences come from facts, not words: items 1 and 2.

**40 wordings I wrote** (the 12 in the brief, compounds with "and when" / "or whenever", "you or an opponent",
"another player", "a player other than you", "~ enters or another creature enters under your control", and others):

- 0 wrong silences. Every difference from my expectation is an extra reminder:
  - "you gain life and whenever an opponent loses life" reminds for both gain and loss.
  - "~ becomes tapped" reminds on every tap.
- Parser side checked too:
  - "Whenever ~ dies or whenever an opponent casts a spell during your turn" stays Manual. `splitTurnQualifier`
    doesn't take the turn qualifier onto the whole compound. Good.
  - "At the beginning of your second main phase" parses (Step PostcombatMain) but no engine event reaches it.
    This was already so on main.
- Parse diff against main: 59 cards. Each is right:
  - 37 "during your/an opponent's turn" cards now parsed with `during`;
  - 20 "cast … from your hand/graveyard/library" cards now Manual;
  - "another player" read as "an opponent" (CR 102.3, free-for-all).

## (3) Property test

`test/engine/effects/unparsed-oracle.test.ts`, with the T-196a oracle copied in from the branch's current HEAD
(bdca288a) and EDH_DATA_DIR set: **passes, 0 disagreements**.

- 2,751 conditions; the oracle reads 778 of them; 161,524 pairs.
- 4,807 pairs silenced: 4,034 confirmed silent by the oracle, 773 unknown. I read the unknown ones: "~ enters or
  specializes / becomes monstrous / transforms", "~ dies or is put into exile", Amulet/Tiller tapped, Kaya's
  Ghostform. All are correct in the grid.
- The oracle's harness has no LKI attachment, so it can't see item 1.
- The counts are higher than the report's (745 / 154,586) because the oracle has grown since.

## (4) T-196a audit, before (9273cc9e) and after (885d45b7)

Setup: `src/audit` copied from the current t/T-196a into scratch worktrees, not committed; 35,132 cards, 3 jobs.
Cards per class:

| class                 | 9273cc9e | 885d45b7 | change                   |
| --------------------- | -------: | -------: | ------------------------ |
| fires-wrong           |       10 |       10 | none                     |
| window-wrong          |      542 |      386 | 159 findings gone, 0 new |
| silent-wrong          |      330 |      329 | 1 gone, 0 new            |
| no-event              |       68 |       68 | none                     |
| not-automated         |      219 |      219 | none                     |
| claims-triggers-wrong |        3 |        3 | none                     |
| fallback              |    2,326 |    2,326 | none                     |

- The absolute numbers differ from the report's (521 → 365, 389 → 388) because t/T-196a has moved on: it has parser
  and audit fixes the report's copy didn't have.
- The deltas are the report's exactly: 159 window-wrong and 1 silent-wrong gone, 0 new findings in any class, no
  class grew.
- The audit can't see item 1 or item 2: its tapes have no LKI attachment and no hand-made type change.

## (6) Commands

All run one at a time, on the clean worktree `a1` (885d45b7):

- `pnpm check`: ok (biome 0 errors, the 6 old warnings; all typechecks clean).
- `pnpm build`: ok.
- `pnpm --filter @edh-lab/core test`: 3,035 + 11 passed, 105 skipped. This covers engine/effects, corpus,
  trigger-owners, trigger-matrix, unparsed and bots.
- `ENGINE_FUZZ=100` (test/engine/fuzz.test.ts): 100/100.
- `EFFECTS_FUZZ=30` (test/engine/effects/fuzz.test.ts): 30/30.
