# T-195 review (independent reviewer)

Branch `t/T-195` at 2b1f7317 (7 commits over d40dcf02). Reviewed in a detached worktree; nothing pushed or merged.

## Verdict: CHANGES

The root-cause fixes are right and well tested: `during` split off the condition, PlaysLand / DealsDamage-to-opponent
relative to the trigger controller, and trigger statics scoped to whom they can affect (Katara, the Fearless no longer
turns another player's Lotus Cobra into a reminder). Panharmonicon, Torpor Orb and Hushbringer scope correctly.
The parser diff over all real cards is clean.

But the new word checks on unreadable triggers (`manualPlausible`) silence real triggers in three common shapes.
Each one was a reminder on main and is now silent: exactly what the card says must never happen. Scoped statics also
drop Roaming Throne, which is in the owner's Toph deck.

## Required changes

1. **packages/core/src/engine/effects/triggers.ts:408**: `if (/^~ /.test(t) && id !== src.card.id) return false`
   is meant for "~ and at least one other creature attack" (Sokka). But it also silences every "~ or another X …" /
   "~ enters or …" / "~ and/or one or more other …" trigger when the other object enters, dies or attacks. About 30
   real cards are affected, among them Satoru, the Infiltrator, Fecund Greenshell, Shadow the Hedgehog, Three Tree Scribe,
   The Dogronmaster, Scrap Trawler, Anje, Campsite Cuisine, Carth the Lion, Truss, Jerren, Network Marauder, Giott,
   Millicent, River Kelpie, Heliod's Emissary, Tanuki Transplanter, Forgeborn Phoenix and March from the Black Gate.
   Failing example: Fecund Greenshell on the battlefield, cast Ornithopter (0/2). Main reminds; the branch logs nothing.
   Fix: only `/^~ and (?:at least \w+ |another )/`.
2. **triggers.ts:403** ("you control" checked against the event object's controller): in "Whenever a creature
   attacks you or a planeswalker you control", "you control" describes the attacked planeswalker, not the attacker.
   The check is inverted for 18 cards: it silences opponents' attacks (the only case that triggers) and reminds on
   the controller's own attacks (which never trigger). Cards: Revenge of Ravens, Isperia, Supreme Judge, Sarkhan the
   Masterless, Crown of Doom, Marchesa's Decree, Oath of Kaya, Palazzo Archers, Circle of Flame, Slumbering Dragon,
   Riddlekeeper, Search the Premises, Guardian of the Ages, Lost in the Woods, Blood Reckoning, Thantis, Cunning Rhetoric,
   Tenuous Truce, Mila. Failing example: seat 1 has Revenge of Ravens, seat 0 attacks seat 1 with Grizzly Bears:
   `silenced` on the branch, a reminder on main. Fix: apply the controller check only to the event's subject (the
   words before the event verb), or skip it when the text says "attacks you" or "planeswalker(s) you control".
3. **triggers.ts:388-393** (`eventPlayer` for `combatDamage` is the damage source's controller): "Whenever you're
   dealt combat damage" (Contested Game Ball, Swarmborn Giant) matches `/^you\b/`. The event player is the attacker,
   so the trigger is silenced exactly when it triggers. Failing example: Contested Game Ball on seat 1, seat 0's
   unblocked Grizzly Bears hit seat 1. Main reminds; the branch is silent. The same start checks would also misread
   "an opponent is dealt combat damage" shapes. Fix: for combatDamage, skip the subject check for passive
   "you're / you are / … is dealt" forms, or compare against the damaged player.
4. **triggers.ts:238-248** (`checksFor`, TriggerAdditionalFrom): this trusts `fx.matchesFilter`. The table engine
   never records ChooseAsEnters choices (no `chosen` on world objects anywhere in packages/core/src/engine), and
   rules/effects/interpret.ts:181 returns false when the chosen type is unknown. So Roaming Throne ("another creature
   you control of the chosen type") never scopes in, and its controller's chosen-type creatures resolve once with no
   reminder. Main reminded. Failing example: Roaming Throne plus Elvish Visionary for the same player. Main gives a
   "Roaming Throne: … check this trigger" window; the branch resolves the trigger once (`unscoped`). In the owner-deck
   fuzz this happened on 670 events. Fix: when the filter uses `chosenType` / `chosenColour` (or anything the world
   can't evaluate), the static counts. This keeps the card's own rule: when unsure, remind.
5. **packages/core/src/engine/bots/manual.ts:153, 287** (`isReminder` also matches "— check this trigger" windows): for
   TriggerAdditional / TriggerAdditionalFrom statics the trigger certainly triggered at least once. Now the bot drops
   it entirely. Bots running Katara, the Fearless (the owner's opponent deck) never get their Ally triggers: Ondu
   Cleric, Turntimber Ranger, Earth King's Lieutenant, Haru, South Pole Voyager and so on. That was 459 dropped
   triggers in 60 owner-deck games. Main carried them out once. There are no stalls, but it is a bot regression. Fix:
   for a scoped doubling static, the bot resolves the trigger text once and skips only the extra copy. Keep skipping
   "Check whether this triggers" windows and Torpor-style statics.
6. **packages/core/test/engine/effects/trigger-matrix.test.ts**: add matrix probes for the shapes above. None of 1-4
   is caught today. Probes: "Whenever a creature attacks you or a planeswalker you control", "Whenever ~ or another
   creature you control enters", "Whenever you're dealt combat damage", and a "chosen type" trigger-doubling static.
   Test titles must cite CR 603.2 / 603.2d.

## Not blocking

- "cast … from your hand/graveyard/library" is now Manual for 23 cards. On main these were automated with the zone
  dropped, which was wrong: Secrets of the Dead drew on every spell. So meaning improved. But 14 of them say "from
  your hand", and the stack already records `from: "hand"` (types.ts:381), so they could be automated like
  `notHand` instead of reminding on every spell (Sunbird's Invocation, Jodah, Invasion of Arcavios, Taigam …).
- Terrasymbiosis-like triggers ("you put one or more +1/+1 counters …") never fire. This is **pre-existing**: the
  counters regex in `manualMatch` wants the passive "counters are put", the code is identical on main, and the card
  logged 0 events on main and on the branch in 120 owner-deck games. It needs its own card.
- Bots skip every "Check whether this triggers" window, including their own real ones (Edgar Markov's eminence on its
  own Vampire spells: 340 windows in the corpus fuzz). The card accepted this trade-off; note it for bot strength.
- ops/STATE.md and ops/TASKS.md are not updated (left to the orchestrator merge).

## What I ran (one test process at a time)

- `pnpm check`: ok (6 pre-existing Biome warnings). `pnpm build`: ok.
- Core suite (`pnpm --filter @edh-lab/core test`): 3009 + 11 passed, 104 skipped. test/engine/effects plus corpus:
  20 files, 266 tests passed (trigger-owners 14, trigger-matrix 5).
- `ENGINE_FUZZ=100` engine fuzz: 100/100. `EFFECTS_FUZZ=30` effects fuzz: 30/30.

## Differential (main d40dcf02 vs branch)

**Parser, all 35,132 cards of the data branch's cards.v2.json.gz.** 59 cards and 61 abilities changed. Nothing
else moved: no parsed trigger changed kind, and no parsed trigger drops a "during" qualifier.

- Manual became parsed with `during` on 37 abilities:
  - Cast, during the opponent's turn: 12
  - Cast, during your turn: 6
  - LosesLife: 7
  - Dies: 3
  - Sacrificed: 2
  - Draws: 2
  - one each of EntersBattlefield, LeavesBattlefield, Discards, GainLife and BecomesTapped

  I checked all 37 by hand against oracle text: all correct (Suki, Katara, Foe-liage, Vogar, Hela, Kefka, Witchstalker,
  Hermit of the Natterknolls, Gutmorn, Interface Ace, Starfleet Security …).
- Manual became Cast on 1 ability: Aerial Extortionist. "another player" reads as "an opponent" and goes to the
  existing notHand path. Correct.
- Cast became Manual on 23 abilities ("from your hand/graveyard/library/a graveyard"). Meaning is fixed; automation is
  lost (see above).

**Owner-deck bot fuzz.** Katara, the Fearless and Toph, the First Metalbender, two seats each. Bots basic and
threat-aware, effects runtime, 60 seeds, turn cap 60. Shadow logging covered every `triggersFor` call.

|                        | main                                         | branch          |
| ---------------------- | -------------------------------------------- | --------------- |
| reminders              | 7,225 (4,532 "check whether" + 2,693 static) | 875 (416 + 459) |
| stuck / deadlock / cap | 0                                            | 0               |
| games won              | 52/60                                        | 58/60           |
| refusals               | 404                                          | 270             |

Silenced by the new word checks on the branch:

- **3,635 by plausibility**, all judged correct by hand:
  - Badgermole Cub 1,169: lands and rocks tapped for mana, or another player's Birds.
  - Amulet of Vigor 951 and Tiller Engine 462: untapped entries. A tapped Path of Ancestry or Jetmir's Garden still
    reminds; checked by a probe.
  - Sokka 597: other attackers.
  - Horizon Explorer 456: other players' attacks.
- **10 by `during`**: Suki in other players' turns. Correct.
- **2,222 unscoped statics** (automated instead of a static reminder):
  - Katara, the Fearless on another player's or non-Ally triggers, and Traveling Chocobo on non-land/Bird entries or
    other players' triggers: correct.
  - 670 events where Roaming Throne was in the set: wrong for its controller's creatures (item 4).

**Corpus and effects tests, 107 tests present on both.** Reminders went from 1,805 to 699. Lost ones by card:

- Edgar Markov on other players' casts: correct.
- Roaming Throne-only statics on artifacts (Mana Vault, The One Ring, Herald's Horn, Phyrexian Arena, Smothering
  Tithe, Mystic Remora, Chrome Mox): correct.
- The same on creatures (Niv-Mizzet, Meren, Blood Artist, Solemn Simulacrum, Tireless Provisioner): wrong (item 4).

Also silenced: 1,317 by plausibility and 180 by `during`, all Edgar or the builder's matrix probes. Correct.

**Probes (both versions, 4 seats):** Revenge of Ravens, Isperia, Fecund Greenshell, Contested Game Ball and Roaming
Throne are silenced on the branch and reminded on main (items 1-4). Amulet of Vigor and Tiller Engine with an
enters-tapped land, Hushbringer and Torpor Orb from another seat, and Panharmonicon of the acting player still remind.
An opponent's Panharmonicon is correctly ignored.
