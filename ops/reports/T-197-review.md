# T-197 review (independent): CHANGES

Branch t/T-197 at b44351ae, base 56a83e47. origin/main 2058e113 (ops-only commits after the base): merge-tree is clean.
The reviewer's probes ran through submit() with real cards, four seats, controller in seat 0 and seat 2, on the branch and on main.
The probe file is kept outside the repo: D:/Temp/claude/s/166474038681/scratchpad/rv197data/zz-rv197.test.ts (it needs extra fixture cards; add them with add.mjs).

## Findings

1. **Blocker: a Saga sacrificed by the SBA is reported as not sacrificed (a new wrong silence).**
   File: packages/core/src/engine/sba.ts:269 (`perform`). Every SBA move to the graveyard goes through one `tbl(... move ...)` without
   `{ sacrifice: true }`, so the 704.5s action ("the Saga's controller sacrifices it", CR 714.4) gives `sacrificed: false`.
   Probe: History of Benalia with 2 lore counters, plus Korvold and Juri (seat 0) and Mayhem Devil (seat 2). Play to seat 0's next
   precombat main: chapter III resolves, then "History of Benalia is put into the graveyard."
   Expected: Korvold, Juri and Mayhem Devil trigger (CR 701.21a, 704.5s). Main gives three reminders.
   Branch: nothing fires and nothing reminds. The unparsed "sacrifice" conditions are silenced too (unparsed.ts:480).
   Fix: split the 704.5s permanents out of `toGraveyard` (SbaEvent rule "704.5s") and move them with `{ sacrifice: true }`.
   Also check that no other engine path sacrifices without the flag. The builder's "Uncertain" note names this risk.

2. **Blocker: unparsed cast conditions read the spell's face 0, not the face cast (a new wrong silence for adventure, omen and MDFC back faces).**
   File: packages/core/src/engine/effects/triggers.ts:511/516 (`objectOf`, case "cast": `wobject(g, w.card, "stack", 0)`). T-197 made it
   the cast event's object (`objectIdOf`, triggers.ts:817), and `spellTypesFit` (unparsed.ts) uses its types.
   Probe: Forum Necroscribe plus Grizzly Bears (seat 0 and seat 2). Cast Bonecrusher Giant // Stomp as Stomp (face 1, an instant) targeting the Bears.
   Expected: a "Check whether this triggers" reminder (an instant spell that targets a creature). Main reminds.
   Branch: silent. The parsed path is right because it uses `g.stack[event.stack].face`: Gale triggers once on Stomp.
   The same silence hits any unparsed "noncreature / instant or sorcery / … spell" condition when an adventure's spell half, an omen or an MDFC back face is cast.
   Fix: in `objectOf` for "cast", use `g.stack[event.stack]?.face ?? 0`. Add a scenario (Stomp with Forum Necroscribe or Windrider Wizard).

3. **Minor: Erebos's Titan triggers from the battlefield (a new wrong fire).**
   Its "Whenever a creature card leaves an opponent's graveyard, you may discard a card. If you do, return ~ from your graveyard …"
   works only from the graveyard (CR 113.6k). It is now parsed as LeavesGraveyard, and `triggersFor` (triggers.ts:1567) considers only battlefield
   and command-zone sources.
   Probe: Titan on seat 0's battlefield; Scavenging Ooze exiles Grizzly Bears from seat 2's graveyard.
   Branch: "Erebos's Titan triggers." / "resolves" (a bot may discard for nothing). Main: nothing.
   Fix: skip LeavesGraveyard (or any ability that returns "~ from your graveyard") on a battlefield source; from the graveyard it stays a gap.

4. **Minor: the web relay-budget seed change (apps/web/src/lib/table/engine/session.test.ts:643, seed 9 -> 11) is not justified.**
   On the branch tip, seed 9 plays 500 moves and passes (three runs). Its stats match seed 11 exactly: turn 40, 0.63 MB, life [9,13,10,23],
   so `engineWorld`'s seed doesn't change the game. The comment "seed 9's game now ends after 430 moves" is false at b44351ae.
   Revert to 9, or correct the comment.

5. **Minor: the trigger matrix lost its "from your graveyard" template** (packages/core/test/engine/effects/trigger-matrix.test.ts:240).
   It was replaced, not kept. The new behaviour (a cast from the hand is silent for "from your graveyard") is untested in the matrix.
   Keep both templates; the graveyard one should expect no fire and no reminder.

6. **Note: the sweep oracle now trusts the engine's flag** (src/audit/sweep.ts:222, `sacrificed: e.sacrificed ?? true`).
   So a missing `sacrifice: true` (finding 1) is invisible to the deck sweep. The tapes stay independent, but no tape sacrifices a Saga or
   exercises another SBA sacrifice. The two tapes.ts edits (main1/main2 matchers) are strictly stronger: they were `() => false`.
   Acceptable, but say so in the report.

## Verified OK (probes, branch vs main)

- Main phases (CR 505.1a): Black Market Connections fires only in its controller's first main phase. Neheb and Tymna fire only in their
  controller's own postcombat main phase (seat 0 and seat 2), never in other turns. Relentless Assault (extra combat and main): Neheb
  fires twice (both later mains are postcombat), BMC once. No reminders.
- Sacrifice (CR 701.21a): Mayhem Devil fires automatically for Lotus Petal (mana-ability sacrifice), Mogg Fanatic, Diabolic Edict (seat 1 with
  two creatures, seat 3 with one), evoke (Mulldrifter), and Korvold's own ETB sacrifice. It stays silent, with no reminder, for Doom Blade, Swords,
  Wrath and Bolt; main reminded on all of these. Korvold, Tolls of War and Szarel (seat 2): nothing for a sacrifice in another player's turn,
  one fire each in their own turn. "Sacrifice a creature" costs (Viscera Seer, Village Rites) are manual cost windows (by hand: unknown, as
  designed). JSON round-trip after a sacrifice passes (expectJson). The flag lives only on the event, never in state.
- Cast from (CR 601.2a, 707.10): Gale, Myra, Young Pyromancer and Archmage Emeritus: Bolt from hand 1, creature 0. Bolt + Reverberate: 2,
  so the copy is not cast. Archmage's "or copy" also gives 2; main is the same, so that is pre-existing.
  Dirgur Focusmage: Mana Geyser (MV 5) fires, Bolt doesn't. Lilah: Electrolyze fires, Bolt doesn't.
  Jodah: from hand 1, commander from the command zone 0, an airbended Inti cast from exile 0 (seat 0 and seat 2).
  Geist of Regret, Melek and Rivaz: silent for hand casts (main reminded on each).
  Forum Necroscribe: Bolt at a creature reminds, a creature spell is silent.
- Counters (CR 122.6, 122.6a): Terrasymbiosis (seat 2) fires once for its own Battlegrowth on its own creature, also in another player's turn.
  It doesn't fire for an opponent's Battlegrowth on its creature, nor for its controller's counter on an opponent's creature.
  With Hardened Scales: one trigger. Hangarback Walker X=2: one trigger, not two (the double-event fix holds).
  Contagion Clasp: Hapatra, Nest of Scarabs, Obelisk Spider and Generous Patron each fire once for their controller's Clasp, never for an
  opponent's. Exemplar of Light: life gain, then counter, then draw (2 triggers).
  Proliferate (Steady Progress, Grim Affliction) adds no counters and opens no window, the same on main: pre-existing, worth a follow-up card.
- Graveyard leaves (CR 603.10a: abilities that trigger when a card leaves a graveyard look back):
  Scavenging Ooze exiling from seat 2's graveyard: seat 2's Ark, Roots, Tomb and Tormod each fire once; seat 0's don't.
  Own graveyard: only the owner's watchers fire, and Kishla fires in its own turn only.
  Reanimate from another graveyard: that graveyard's owner's watchers fire. Bojuka Bog: once per graveyard.
  Regrowth of an instant: Ark, Tormod and Kishla fire; Roots and Tomb don't.
  Treasure Cruise delving 6: each "one or more" watcher fires once.
  Elixir of Immortality, Living Death and Murktide with an Ooze activation are manual windows, the same on main (Murktide is noted in the report).
- Kaya's Ghostform: Swords on the enchanted creature reminds; Swords on another creature doesn't; Bolt on the enchanted creature reminds (seat 0 and seat 2).
- Parser: every Commander-legal triggered ability parsed on main and on the branch; 113 changed. All 113 were judged by hand (more than the
  required 30): 24 cast-from, 25 counters-by, 42 graveyard, Belbe, and 21 from the comma-list guard. The guard's 21 are all correct or strictly better.
  Fixed misreads: Sram, Jin-Gitaxias (both), April O'Neil, Lucky, Guru Pathik and Thurid read only the first list item before.
  Reminder conditions now keep the whole list: Windrider Wizard, Umara Wizard/Mystic, Master of Winds, Relic Amulet, Rockslide Sorcerer,
  Harsh Mentor, Immolation Shaman, Talion, Keeper of Progenitus, River Song, Lady Loki, The Fantastic Four.
  Syr Konrad is now one unread condition with a parsed effect, which is right.
  Gandalf keeps "during an opponent's turn". No ability lost a parse.
- Differential bot fuzz, the owner's two decks (read-only, nothing copied), 60 games, main vs branch:
  - No card that fired on main is silent on the branch.
  - New fires: Terrasymbiosis 149 and Ark of Hunger 9. All 158 checked by instrumentation: the event's player is the trigger's controller, and
    Terrasymbiosis's creature is theirs.
  - Endings: won 50 / turn cap 10 on main, 49 / 11 on the branch. Average turns 35.4 / 35.3; moves 1 712 / 1 753. 0 invariant violations, no stall or loop.
  - Seed 12 is the outlier (3 276 moves, 7.8 s vs 1 724): Terrasymbiosis draws feed more landfall. It ended with a win.
- Audit baseline diff: removals only (window-wrong -111, no-event -68, fallback 2 177 -> 2 095).
  `audit:cards --jobs 2 --check` passed: 0 / 235 / 179 / 0, fallback 2 095.
- Test changes: no .skip, .only or deleted assertions. audit.test.ts, commander.test.ts, reflexive.test.ts (Ant-Man) and trigger-matrix were
  changed to the new behaviour; see finding 5.
- Commands (one heavy process at a time, --maxWorkers=1), all exit 0:
  - `pnpm check` (6 warnings, 8 infos, 0 type errors)
  - core vitest without perf: 3 667 passed, 105 skipped (the report says 3 673)
  - ENGINE_FUZZ=100: 100 passed; EFFECTS_FUZZ=30: 30 passed
  - web: 624 passed
  - `pnpm build`: ok
- CR numbers: 505.1a, 603.10a ("a card leaves a graveyard" is a look-back trigger), 701.21a, 122.6a, 704.5s / 714.4 and 707.10 ("a copy of a
  spell isn't cast"; 706.10 is the pre-2021 number) are right.
  Nit: 505.4 (cited for main-phase triggers) is, as I recall, the Saga lore-counter turn-based action. Check it, and cite 505.1a / 603.2 instead.
