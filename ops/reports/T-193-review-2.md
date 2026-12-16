# T-193 review, round 2 (independent re-review)

Reviewer: an agent that wrote neither T-193 nor the first review. Branch `t/T-193` at 0bdf14ca (over main ac05c3ac),
checked out detached in a scratch worktree, with a second worktree of main ac05c3ac to compare against. The probe tests
(not committed) are in `D:/Temp/claude/s/297212223250/scratchpad/probes2/rv2/`. The fixture with the extra probe cards
is `D:/Temp/claude/s/297212223250/scratchpad/probes2/cards-with-probe-cards.json`. Card data:
`origin/data:cards.v2.json.gz`, fetched 2026-12-16.

## Verdict: CHANGES

Both round-1 blockers are fixed for the cards the first review named. The fix is a blocklist of parsed reference kinds
(`splitsReflexive`). It doesn't catch the other ways a reflexive trigger still depends on its parent. A scan of every
"when you do" card on the data branch finds 8 cards where the engine now splits the trigger off and resolves it wrong
with no manual window. On main every one of them opened a manual window. Two are popular commanders, Inti (rank 1935)
and Ziatora (rank 3188). All other checks pass.

## Checks run (one process at a time)

| Check                                                  | Result                                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `pnpm check`                                           | pass (biome: warnings that were already there only; tsc and svelte-check: 0 errors)                 |
| `pnpm build`                                           | pass                                                                                                |
| core `pnpm --filter @edh-lab/core test`                | pass (run 2 had 1 load timeout in `optimise/candidates.test.ts`; it passed 15/15 when re-run alone) |
| core `test/engine/corpus` (reflexive.test.ts included) | 15 files pass                                                                                       |
| `ENGINE_FUZZ=100` (`test/engine/fuzz.test.ts`)         | 100/100                                                                                             |
| `EFFECTS_FUZZ=30`                                      | 30/30                                                                                               |
| `EARTHBEND_FUZZ=10`                                    | 11/11 (104 earthbends)                                                                              |
| web `pnpm --filter web test`                           | 49 files pass                                                                                       |

## (1) The two round-1 blockers

**Re-running the first reviewer's probes:**

- **Minsc & Boo −2:** opens "Do by hand: a reflexive triggered ability". The trigger isn't split.
- **Tip the Scales:** opens "Resolve by hand".
- **Back for More:** opens the manual window. Both targets are still chosen on casting, as on main.
- **Wildborn Preserver:** opens the manual window after the X payment.
- **Leyline Tyrant:** not split (PreviousResult).
- **Faebloom Trick:** a target given at cast is now refused ("no target t0"). The target is asked once, after the
  Faeries are made.
- **Earth Rumble:** castable with no opposing creature. The fight targets are asked once (builder tests, re-run).
- **Grist −2:** no target on activation (builder test).
- **Eden, Seat of the Sanctum:** I ran the full activation. No target on activation. Its graveyard target is asked after
  the sacrifice, and Hill Giant returns to hand.
- **Minsc & Boo −2 targets:** asked once, on activation, as on main, then the manual window.

So far correct.

**Corpus scan.** 410 data-branch cards have "when you do". 108 of them have it only in reminder text (madness, casualty,
conspire), which the change doesn't touch. The other 302 give 243 parsed reflexive effects:

- **123 split** (put on the stack by the engine).
- **120 left in the parent's manual window:** 101 contain an unparsed part, and 19 refer to the parent (the builder's
  list).

I read all 123 split ones against their oracle text and played 12 of them through `submit()`.

- **Automated on main, now manual because of this change: 0.** Main sent every parsed reflexive to a manual window
  (`Reflexive` in the manual labels, runtime-effects.ts on main), so nothing can get worse that way. Against main's parser
  only 4 parses differ (Ajani: still manual; Blood Spatter Analysis: still manual; Earth Rumble and Earthbender
  Ascension: intended).
- **Split off but lose context: 8 cards, listed in fix 1 below.**

## Required changes

1. **Reflexive triggers that are split off but still depend on the parent.** The gate is
   `packages/core/src/engine/effects/triggers.ts:70` `splitsReflexive`, used at `runtime-effects.ts:387`. It only looks
   for some reference kinds inside the reflexive effect. Three more cases get past it, all verified in game (probes in
   `probes2/rv2/probe.test.ts` and `probe2.test.ts`):

   a. **The parser binds "that creature" / "that permanent" to the source.** This mis-parse was already on main, but it
   did no harm there because the window was manual. CR 603.12 and 608.2h: the value should be the sacrificed
   creature's last known information.
   - **Ziatora, the Incinerator** (rank 3188): sacrificing Grizzly Bears makes Ben lose **6** life (Ziatora's power).
     It should be 2. Parsed as `PowerOf Self`.
   - **Heart-Piercer Manticore** (20003): sacrificing Hill Giant deals **4** (the Manticore's power). It should be 3.
   - **Bolg of the North** (12391): the same parse.
   - **Behemoth of Vault 0** (7571): "destroy that permanent" is parsed as `Destroy Self`, so the target nonland
     permanent is never destroyed.

   b. **A sentence after the reflexive that refers to its target is parsed outside it.** The builder's merge at
   `rules/effects/effect.ts:1409` handles only the `Conditional` shape (Earthbender Ascension), not
   `Optional … ifDone: Reflexive`. The reflexive slot is taken out of the parent's targets, so the parent's `Pump` has
   no target and silently does nothing. The CR 603.12 effect should be the whole "When you do" text.
   - **Inti, Seneschal of the Sun** (rank 1935): after a discard, the attacking Grizzly Bears get the +1/+1 counter
     but **no trample** (`modsOf(...).keywords` is `[]`).
   - **Spined Tyrranax** (22453): the same, "That creature gains trample".

   c. **The source has left the battlefield.** The reflexive's `TriggerData` (`runtime-effects.ts:902`) carries only
   `triggerObject` and `triggerPlayer`. It has no `sourceLki` (CR 603.10a, 608.2h), and also no `defendingPlayer` or
   `eventAmount`.
   - **Evereth, Viceroy of Plunder** (7704): Murder it and pay {1}{B/R}. The "(when you do)" trigger resolves, and the
     opponent stays at **40** life.
   - **Cyclops Superconductor** (17713): the same shape ("When ~ dies … ~ deals damage equal to its power").

   **Fix:**
   - Pass the parent's context into the reflexive trigger: `sourceLki`, `defendingPlayer`, `eventAmount`, and the paid
     or sacrificed LKI. CR 603.12 says the reflexive trigger is linked to the parent's resolution.
   - Fold "It/That creature gains … until end of turn" into the reflexive for the `Optional`/`ifDone` shape as well.
   - Don't split when any `Target` slot of the reflexive is also used outside it.
   - Don't split when a reflexive refers to `Self` after the parent sacrificed or chose "another" object, until the
     parser binds "that creature" correctly. Either way the card must not be both split and wrong.
   - Add CR 603.12 corpus tests for Ziatora (2 damage) and Inti (counter and trample). Also add a scan test: for every
     split reflexive in the fixtures, no shared target slot.

## Should fix

2. **A split reflexive after a "do" step that was done by hand.** In 37 of the 123 split reflexives, the parent also has
   a Manual part. For **Hypothesizzle** (15460), the player answers "yes" to "you may discard a nonland card" and then
   gets a manual window to discard. The reflexive trigger goes on the stack whether or not a card was discarded (it dealt
   4 damage in the probe). CR 603.12 says it triggers only if the action was done. If the step that is done by hand is the
   "do" itself, ask in the manual window whether it was done, or don't split.
3. **Owner's card: playing Ba Sing Se always opens a manual window.** The window says "This land enters tapped unless
   you control a basic land". It opens with one or two basic Forests and with none, and the land never enters tapped.
   Main does the same, so this is not new to T-193. But the report says Ba Sing Se plays "end to end with no manual
   window", and that isn't true: the builder's test only activates a Ba Sing Se that is already on the battlefield.
   `EntersTapped.unless` already exists. Parsing "you control a basic land" as `YouControl` should be cheap. Fix it, or
   correct the report and open a follow-up card.
4. **The reflexive's slot is never asked.** For these cards, `specsFor` returns no specs for the reflexive slot
   (`runtime-effects.ts:891` falls back to `?? []`), so the trigger goes on the stack with nothing to act on:
   - **Teachings of the Kirin // Kirin-Touched Orochi** (15357), modal: the +1/+1 counter mode.
   - Princess Snowfall and Solitary Study (digital).

   Fall back to a manual window when a reflexive's slots have no specs. Invasion of New Capenna is fine: its whole
   trigger goes manual.

## Checked and correct

- **Round-1 fixes 3 to 7:**
  - engine-effects.md now says what waterbend-with-mana does.
  - The engine-gaps.md trigger row is updated.
  - `intents.ts` refuses `until: "turn"` together with `returns`, and the web form disables the box and never sends the
    pair (with a test).
  - The button says "Earthbend preset".
  - The screenshot follow-up is recorded in the report. DoD item 3 stays open until T-190 merges.
- **`laterTargetsOut` matches the right specs.** For all 101 abilities with a split reflexive, the targeting parser's
  slot ids match the effects parser's `Target` texts slot for slot. The exceptions are the 4 cards with no specs in
  fix 4.
- **Context-free split reflexives work through `submit()`:**
  - Riveteers Overlook (rank 714): sacrifice, search a basic, enters tapped, +1 life.
  - Generous Plunderer: the opponent gets a tapped Treasure.
  - Eden, Seat of the Sanctum.
  - Grist −2, Earth Rumble and Faebloom Trick (builder tests).
- **Owner's cards end to end** (`probes2/rv2/owner.test.ts`, one game through `submit()` with the effects runtime):
  - Badgermole Cub's ETB earthbend 1: the Forest becomes a Land Creature with a counter.
  - Earthbender Ascension's ETB earthbend 2 plus the basic search, then its landfall quest counter.
  - Ba Sing Se's {2}{G}, {T} earthbend 2: target asked on activation, paid with Sol Ring and a Forest.
  - Tapping an earthbended land creature for mana: Badgermole Cub adds the extra {G} as a mana ability.
  - Toph, the First Metalbender's end-step earthbend 2.

  None of these opened a manual window. The only one was Ba Sing Se's land drop (fix 3).
