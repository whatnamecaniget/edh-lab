# T-193 review (independent)

Reviewer: an agent that did not write T-193. Branch `t/T-193` at 5678a3b6 (over main ac05c3ac), checked out detached in
a scratch worktree. Probe tests (not committed) are kept in `D:/Temp/claude/s/297212223250/scratchpad/probes/`. They
use real cards from the data branch `cards.v2.json.gz`, and some of them also ran on main ac05c3ac to compare.

## Verdict: CHANGES

Earthbend, the animation model, the delayed return, the haste change, Airbend and the manual action are right
(details below). One change outside Earthbend is not: making every parsed "when you do" a separate trigger on the
stack (CR 603.12) loses what the reflexive part refers to in the parent resolution. Some cards that opened a manual
window on main now resolve wrong without one. One of them is a popular commander.

## Checks run (one at a time)

| Check                                                              | Result                                                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `pnpm check`                                                       | pass (biome: warnings that were already there only; tsc and svelte-check: 0 errors) |
| `pnpm build`                                                       | pass                                                                                |
| core `test/engine/corpus/earthbend.test.ts` + `owner-deck.test.ts` | 39/39                                                                               |
| core `test/engine/effects` (7 files)                               | 42/42                                                                               |
| `ENGINE_FUZZ=100` (`test/engine/fuzz.test.ts`)                     | 100/100                                                                             |
| `EFFECTS_FUZZ=30`                                                  | 30/30                                                                               |
| `EARTHBEND_FUZZ=10`                                                | 11/11                                                                               |
| web `src/lib/table/ui/animated.test.ts`                            | 5/5                                                                                 |

## Required changes

1. **Reflexive triggers lose their context. Cards that used to open a manual window now resolve wrong without one**
   (`packages/core/src/engine/runtime-effects.ts:386` in `engineActions`, `:875` `queueReflexives`).
   The reflexive effect is moved into a new trigger. Its `TriggerData` keeps only `triggerObject` and
   `triggerPlayer`, so the references that point into the parent resolution have nothing to point at when the new
   trigger resolves: `Previous` ("it", "that creature"), `PreviousResult` ("that much"), `Sacrificed` ("the
   sacrificed creature's power"), `X` and `Kicked`. On main these cards all opened "Do by hand: a reflexive
   triggered ability" windows. On the branch they resolve wrong and nothing tells the players:
   - **Minsc & Boo, Timeless Heroes** (EDHREC rank 4064) −2 with Hill Giant: the reflexive trigger resolves, Ben stays
     at 40 life. It should deal 3 damage. The Hamster check is also asked in the parent resolution, not in the
     reflexive trigger.
   - **Tip the Scales**, sacrificing Hill Giant (toughness 3): Grizzly Bears (2/2) survives. It should get -3/-3 and
     die.
   - **Back for More** targeting Llanowar Elves: Grizzly Bears returns, the reflexive trigger resolves, there is no
     fight, and the Elves live (`Fight a: Previous`).
   - The same pattern shows up when the parsed abilities of every "when you do" card on the data branch are scanned
     (142 reflexives are now automated, and these 17 depend on context): Leyline Tyrant, Wildborn Preserver, Rose Room
     Treasurer, Surtland Flinger, Territorial Aetherkite, Stensia Uprising, Escape Protocol, Quantum Entanglement,
     Megatron Tyrant, Tiger-Tribe Hunter, Caldera Breaker, Vhal, Yotia Declares War, Jugan Defends the Temple.

   Fix: do not split a reflexive whose effect contains `Previous`, `PreviousResult`, `Sacrificed`, `X`, `Kicked`
   or `ItMatches`. Leave it on the old manual path. Or carry the parent's resolved values into `TriggerData`
   (previous ids, paid LKI, x, kicked) and rebuild them in `rawPlan`. Add corpus tests that name CR 603.12, with
   Minsc & Boo −2 (3 damage) and Tip the Scales.

2. **Reflexive targets are still chosen when a spell is cast or an ability is activated, so they are chosen twice, and
   some spells can't be cast at all** (`effects/triggers.ts:428` filters the reflexive slots out for triggered
   abilities only; `actions.ts:422` `castable` and `actions.ts:1282/1737` for activations still expand every
   spec). CR 603.12 and 601.2c say a reflexive trigger's targets are chosen when that trigger is put on the stack, not
   when the spell is cast. On the branch:
   - **Earth Rumble** (an Earthbend card that engine-effects.md:128 lists as automated) can't be cast when no opponent
     controls a creature. The refusal is "Choose a target for 'target creature an opponent controls'" (601.2c), and
     the hint says "There are no legal targets". By the rules it can be cast just to earthbend 2.
   - When there is a creature, Earth Rumble, Faebloom Trick and Minsc & Boo −2 ask for the reflexive targets at cast
     or activation ("Ann casts Earth Rumble targeting Forest, Grizzly Bears, Llanowar Elves"), then ask again on the
     "(when you do)" trigger. The first choice does nothing, but it can make the spell fizzle (608.2b) if it becomes
     illegal.

   Fix: in `castable` and the activation paths, drop the specs whose slot is in `reflexiveSlots(parsed effect)` when
   that reflexive is split. Use the same helper as triggers.ts. Add tests: Earth Rumble can be cast with no opposing
   creature, and it is targeted once.

## Should fix (small)

3. `docs/rules/engine-effects.md:105` and the builder's report say that a waterbend cost with other mana in the same
   cost "opens a manual cost window (701.67b)". The code doesn't do that. `actions.ts:1085` sets `waterbend: 0`, and
   auto-pay pays all of it with mana, so the player loses the waterbend option. No card on the data branch has an
   activated ability like that today ("{1}{U}, Waterbend {N}"), so nothing is wrong in play yet. Either open the
   window or correct the text.
4. `docs/rules/engine-gaps.md:138` still says reflexive triggers are manual or reminders (T-172). Update it to say
   what is automated now, and what stays manual after fix 1.
5. In the manual "Make it a creature" action, `until: "turn"` together with `returns: true` is accepted, but the
   return is dropped (`animate.ts:129` only reads animations that last until the permanent leaves). The form allows
   the combination. Refuse it in `intents.ts`, or honour it.
6. `AnimateAction.svelte:35`: the ghost button named "Earthbend" only fills in the form. It doesn't earthbend.
   Screen-reader users and sighted users will expect an action. Call it "Earthbend preset" (or give it a matching
   aria-label).
7. Definition of done, item 3: there are no Playwright screenshots or visual review for the table UI changes (the
   P/T chip, the creatures row, the form in the manual window). That is deferred because of T-190. The orchestrator
   should keep it open as a follow-up and not count it as done.

## Checked and correct (no change needed)

- **Earthbend, CR 701.66a.** The land becomes a 0/0 Land Creature with haste and keeps its subtypes and its mana
  ability (613.1d). It stays a creature across turns (611.2a). It can attack the turn it is made (702.10b), and its {T}
  mana ability can be used that turn (702.10c, 302.6). Dryad Arbor gets base 0/0 plus counters (613.4b). Two
  Earthbending Lessons on one land: base 0/0, 8 counters, one return trigger, and "whenever you earthbend" (Avatar
  Aang) triggers twice (701.66b). Earthbend 0 (Rockalanche with no Forests) dies to 704.5f and comes back tapped as a
  land only. With Hardened Scales out, it still gets 0 counters and dies, which is correct (614 doesn't apply to 0).
  Murder, Swords to Plowshares, and exile by hand under Rest in Peace all return it tapped. Unsummon doesn't, and it
  comes back as a plain land (400.7). A land you don't control can't be targeted. **Threaten on the earthbended land,
  then Murder by the thief: it returns tapped under the earthbender's control**, not the thief's, which is right. The
  return trigger is a new object each time and is checked against the zone (603.7c). A token can't come back (111.7).
- **hasHaste now counts granted haste.** It is read in four places (actions.ts:118 mana sources, :1165 {T}/{Q}
  activation, :1449, combat.ts:76), and all of them are 702.10b/c situations. Compared with main: Fervor plus a
  Llanowar Elves cast this turn could attack on main but **couldn't tap for mana** there. On the branch it can. That
  is a fix, not a regression. Modifiers that end at end of turn still end through `g.mods`.
- **Airbend, CR 701.65a.** The card is exiled. Only its owner may cast it, and for {2} (the hint shows `from:
  "exile"`, cost {2}). A non-owner gets `wrong-zone`. A sorcery-speed card can't be cast at instant speed from exile.
  Ids change when the card leaves exile, so the permission ends there.
- **Waterbend, CR 701.67a.** Creatures with summoning sickness can be tapped to pay for it. That is right: 302.6 only
  limits a creature's own {T} and {Q} costs, and the waterbend tap is like improvise. The source is left out when {T}
  is part of its own cost (Yue, North Pole Patrol). Spells with waterbend as an additional cost (Water Whip) open a
  manual "waterbend {5}" window, as engine-gaps.md says.
- **Manual `animate` permissions** match `manualAction` (submit.ts:337). You need a manual window of your own. A
  window you asked for only reaches your own permanents; an opponent's needs a confirmable override in assist mode
  and is refused in strict mode. With the rules off, only your own permanents. Each use is logged with
  `override: true`, and the numbers are bounded in intents.ts. A guest can't forge it for another seat, because the
  seat comes from the transport, the same as every other intent.
- **Web.** ManualWindow.svelte changes by 2 lines (an import and one `{#if}`). The form uses details/summary, labels
  that wrap their inputs, and a 2.75rem summary target. `animated.ts` is pure. The tests cover the type line, the
  row, the chip with counters, the sickness hint with and without haste, and the intent bounds.
