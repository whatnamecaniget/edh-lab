# T-195 review round 2 (independent re-reviewer)

Branch `t/T-195` at 9273cc9e (over main d40dcf02). Reviewed in my own detached worktree; nothing pushed or merged.
Instrumentation (a shadow log around `triggersFor`, same method as round 1) and probe files are outside the repo in
`D:/Temp/claude/s/297212223250/scratchpad/r2/`.

## Verdict: CHANGES

All six round-1 items are fixed and pinned by tests. The doubler change is correct for humans and bots. The parser
diff is unchanged. But the "silence only what the words prove" checks in `manualPlausible` still read words that
don't describe the event in two more shapes: compound conditions ("A and when B") and "you or …". One of the
compound cards is Voice of Resurgence, a common Commander card. Its death trigger was a reminder on main and is now
silent in every case. Separately, an unrecorded "chosen type" on the trigger's own source still hides Katara, the
Fearless (Titan of Littjara, which is in the owner's Katara deck).

## Round-1 items: verified

1. Fecund Greenshell, then Ornithopter: reminds (main: reminds). Fixed.
2. Revenge of Ravens: reminds when seat 0 attacks seat 1 (the Ravens' controller). It also still reminds when the
   Ravens' own controller attacks, as on main: the attack event has no defender check, so this is an extra
   reminder, never a silence. Fixed.
3. Contested Game Ball and Swarmborn Giant ("you're dealt combat damage"): remind for every seat, as on main. Fixed.
4. Roaming Throne with Lotus Cobra (play a Forest) and with Elvish Visionary: the trigger resolves automatically and
   an extra-copy reminder appears. An opponent's Throne leaves Elvish Visionary alone. Fixed.
5. Katara, the Fearless bots: in the 60-game fuzz the Ally triggers resolve (Ondu Cleric 67, Earth King's Lieutenant
   38, Turntimber Ranger 67, against 9 / 3 / 3 on main). Bots skip only the 598 extra-copy reminders. bots.test.ts
   covers this. Fixed.
6. The new tests fail on 2b1f7317 (I swapped in 2b1f7317's `packages/core/src`) and pass on 9273cc9e. That is 12 tests:
   - the 4 matrix cells (one per active player)
   - 4 guard probes: Greenshell, Revenge of Ravens, Contested Game Ball and Roaming Throne
   - 2 trigger-owners tests: Katara, the Fearless with another player's Cobra
   - the corpus test: Chocobo doubles Cobra
   - the bots extra-copy test

## Required changes

1. **packages/core/src/engine/effects/triggers.ts:407-411 and 419-424** (`manualPlausible` turn check and leading-player
   check). Both read the start of the whole condition. In a compound condition ("A and when/whenever B") the start
   describes only clause A, yet the checks also run when clause B's event happens. There are about 120 compound
   Manual conditions. Wrongly silenced:
   - **Voice of Resurgence**: "Whenever an opponent casts a spell during your turn and when ~ dies". When an opponent
     kills it in their own turn, the "during your turn" check silences the death. When it dies in its controller's
     turn, `/^an opponent/` silences it. Probe: seat 1 controls Voice and seat 0 bolts it. Main: `remind:leaves`.
     Branch: `silencedPlaus:leaves`. The same happens when seat 0 bolts its own Voice.
   - **Kratos, Stoic Father**: "Whenever you attack with one or more Gods and whenever a God dies". An opponent's God
     dies: `/^you/` silences it (main reminds). Probe: seat 1 controls Kratos, seat 0 bolts its own God.
   - A synthetic probe, "Whenever an opponent casts a spell and whenever a creature you control dies", is silenced
     when the controller's own creature dies.

   Fix: split the condition on `/,? (?:and|or) (?:when|whenever|at)\b/`. A condition is plausible when some clause
   both matches the event (`manualMatch`) and passes its own checks. A simpler fix is to skip the player and turn
   checks when a second when/whenever/at appears.
2. **triggers.ts:421** (`/^you\b/`). "Whenever you or an opponent casts a spell" (probe, Manual) is silenced when an
   opponent casts. Main reminds. No card in today's pool reaches this through a cast, draw or life event: the "you
   or a permanent you control becomes the target …" cards (Leovold, Rayne, Unsettled Mariner, Parnesse, Reidane,
   Leyline of Combustion) never match `manualMatch`. But the class is exactly what the card asks to make
   impossible, and the fix is one regex: `/^you\b(?! or\b| and\/or\b)/`.
3. **triggers.ts:431-443** (the subject's "you control"). The subject before the verb can contain "you control" that
   modifies a different noun:
   - **Killian, Decisive Mentor**: "Whenever one or more creatures that are enchanted by an Aura you control attack".
     Probe: seat 1 controls Killian and a Vow of Duty attached to seat 0's Grizzly Bears, and the Bears attack seat 2.
     Main: `remind:attacks`. Branch: `silencedPlaus:attacks`. Opponents' creatures wearing your Auras are the main
     case for this card.
   - **Artful Looter**: "a permanent that shares an artist with another permanent you control enters".

   Fix: don't treat "you control" as the subject's controller when it follows `by|with|of|to|from|shares?` (it then
   belongs to another noun), or when the subject contains "that … you control".
4. **triggers.ts:263-271** (`checksFor`, TriggerAdditionalFrom). `withoutUnknownChoice` handles an unrecorded choice
   on the static's side, but not on the trigger source's side. Titan of Littjara ("As this creature enters, choose
   a creature type. This creature is the chosen type …") never counts as an Ally for Katara, the Fearless. Its
   enters/attacks trigger resolves once with no extra-copy reminder (main: a static reminder). Probe: Katara and
   Titan on seat 0, Titan attacks: `unscoped`, then `fire`. In the owner-deck fuzz this happened 38 times: Titan
   is in the owner's Katara deck. Fix: when `src`'s card text has "is the chosen type" and no choice is recorded,
   the static counts (as in round-1 item 4).
5. **packages/core/test/engine/effects/trigger-matrix.test.ts**: add guard probes for items 1-4. Use Voice of
   Resurgence (dies in the opponent's turn and in its own), Kratos (an opponent's God dies), "you or an opponent
   casts", Killian with your Aura on an opponent's attacker, and Titan of Littjara with Katara, the Fearless. Titles
   cite CR 603.2, plus 603.2d for Titan, and 603.10a for Voice (a leaves-the-battlefield trigger looks back).

## The new word-check shapes (probes, 4 seats, seat 0 acts in its own turn)

Each shape ran in two forms: as written, and forced to Manual with a trailing "while you have no cards named Zzz in
exile". Each ran with the trigger on the actor's seat and on another seat.

| Shape                                                                   | Verdict                                                                                               |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| "you or an opponent casts"                                              | **Wrong**: silenced for an opponent's spell (item 2)                                                  |
| "a creature you don't control dies"                                     | correct (parsed: Dies; Manual: own creature silenced, opponent's reminds)                             |
| "each player's upkeep"                                                  | correct (fires / reminds for every seat)                                                              |
| "enters the battlefield under your control"                             | correct (Manual; other seats' entries silenced)                                                       |
| "enters the battlefield under an opponent's control"                    | correct (own entries silenced, others' remind)                                                        |
| "whenever you gain life"                                                | correct                                                                                               |
| "a source an opponent controls deals damage to you"                     | not silenced. The non-combat form never reminds, on main either (`manualMatch` wants "combat damage") |
| "at the beginning of each opponent's upkeep"                            | correct (parsed Step; Manual form reminds every upkeep, as on main)                                   |
| "when you cast your first spell each turn"                              | correct                                                                                               |
| "another creature you control dies"                                     | correct                                                                                               |
| "one or more creatures you control attack"                              | correct                                                                                               |
| compound "an opponent casts … and whenever a creature you control dies" | **Wrong** (item 1)                                                                                    |

A static scan of all 2,821 Manual conditions found the real cards in items 1-3. The scan covered: conditions that
start with "you" or "an opponent" and contain and/or; complex subjects before the verb; compounds; and "under your
control" with "or".

## The doubled-trigger change (CR 603.2d): correct, for humans too

CR 603.2d says the ability triggers additional times. The first instance is the ordinary trigger, so resolving it
automatically is right. A Torpor-style static (anything that is not a doubler) still turns the whole trigger into a
reminder. The intervening-if check runs before the extra-copy reminder, so a false condition drops both. Humans now
do by hand only the extra copy (main: the whole trigger).

Notes, not blocking:

- Doubling a triggered mana ability (Lotus Cobra with Traveling Chocobo, both in the owner's Toph deck) puts the extra
  copy on the stack as a reminder, not as an immediate mana ability (CR 605.4a). The player adds that mana by hand
  when the window resolves.
- A Manual trigger under a doubler gets only the "check whether" reminder, which doesn't mention the doubling. This
  is unchanged from main.

## Differential: main d40dcf02 against 9273cc9e

**Parser, all 35,132 cards (cards.v2.json.gz).** Against main, 59 cards and 61 abilities differ. The 9273cc9e parse is
byte-identical to round 0 (2b1f7317): 0 cards differ.

**Owner-deck bot fuzz.** Katara, the Fearless and Toph, the First Metalbender, two seats each. Basic and
threat-aware bots, 60 seeds, turn cap 60.

|                        | main                                         | 9273cc9e                     |
| ---------------------- | -------------------------------------------- | ---------------------------- |
| reminders              | 7,225 (4,532 "check whether" + 2,693 static) | 1,375 (777 + 598 extra-copy) |
| stuck / deadlock / cap | 0                                            | 0                            |
| games ended            | 52/60                                        | 56/60                        |
| refusals               | 404                                          | 259                          |

Silenced on the branch, with each card judged by hand:

- **Plausibility, 3,233 events**, all correct:
  - Badgermole Cub 1,122: every one was a land tapped for mana.
  - Amulet of Vigor 1,005: 1,385 of the Amulet/Tiller events were untapped entries and 76 were other players' tapped
    ones.
  - Sokka 650: other attackers.
  - Tiller Engine 456: as Amulet.
- **During, 24 events**: Suki in other players' turns. Correct.
- **Unscoped, 2,037 events** (statics present but not applied):
  - Katara, the Fearless on non-Allies or other players' triggers; Roaming Throne on non-creatures or other players';
    Traveling Chocobo on non-land/Bird events: correct.
  - **Titan of Littjara 38**: wrong (item 4).

Cards whose every reminder is gone: The Ozolith, Guardian Project, Lotus Cobra, Felidar Retreat, Solemn Simulacrum,
Elegant Parlor, Commercial District, Biorganic Carapace, Toph, Greatest Earthbender, Brightglass Gearhulk, Allied
Teamwork, Lumbering Worldwagon, The Ooze and The Great Henge. All of them were static reminders from another
player's static, or from a static that can't apply (a non-creature for Throne, a non-land/Bird entry for Chocobo).
Correct.

**Effects fuzz with logging (EFFECTS_FUZZ=30, fuzz + events-fuzz + costs-fuzz, same seeds).**

- Reminders: 1,793 on main (1,696 + 97 static), 703 on the branch (687 + 16 extra-copy).
- Silenced: Edgar Markov 969, other players' casts: correct.
- Unscoped: 144, all Roaming Throne on artifacts or lands (Mana Vault, The One Ring, Herald's Horn, Chrome Mox,
  Bojuka Bog) or on other players' creatures: correct.
- 34 (game, card) pairs lost all reminders; all are of these kinds.

**Corpus and effects test files present on both** (`test/engine/corpus`, `test/engine/effects`): reminders 12 → 12.
None lost.

**Probes (both versions).**

- Silenced on the branch and reminded on main: Voice of Resurgence, Kratos, Killian, "you or an opponent", and the
  synthetic compound (items 1-3).
- Titan of Littjara with Katara: a static reminder on main, a single resolution on the branch (item 4).
- Everything listed under "Round-1 items" behaves as stated.

Not blocking: 7 Amulet/Tiller events had an always-tapped land (Commercial District 4, Jetmir's Garden 3) untapped
when the event fired. These may be the other Toph seat's land: the log can't tell the two Toph seats apart. Round 1
probed that Jetmir's Garden played from hand still reminds. If an engine path puts such lands onto the battlefield
untapped, that is an engine gap: for Amulet the game state comes out the same, but Tiller Engine loses its tap mode.

## What I ran (one process at a time, on the clean tree)

- `pnpm check`: ok (biome 0 errors, 6 pre-existing warnings; all typechecks clean).
- `pnpm build`: ok.
- `pnpm --filter @edh-lab/core test`: 3016 + 11 passed, 104 skipped. This includes engine/effects, corpus,
  trigger-owners, trigger-matrix and bots.
- `ENGINE_FUZZ=100` (test/engine/fuzz.test.ts): 100/100. `EFFECTS_FUZZ=30` (test/engine/effects/fuzz.test.ts): 30/30.
- The new tests against 2b1f7317's `src`: 12 fail (see item 6). Against 9273cc9e: all pass.
