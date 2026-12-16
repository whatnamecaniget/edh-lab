# T-183b review (independent) — CHANGES

Branch t/T-183b @ 263d9bcd, base 95e895a6; merge with origin/main 738e722f is clean (merge-tree).
Reviewer worktrees (scratch, removed): t183b @ 263d9bcd, main95 @ 95e895a6. Probes: own vitest files through submit() with real
cards from cards.v2.json.gz, 4 seats, controller in seat 0 and seat 2, run on branch and main.

## Verdict: CHANGES (3 blockers, 4 minor)

### Blockers

1. **"Whenever you attack a player" triggers once per declaration; the rulings say once per player attacked.**
   packages/core/src/engine/effects/triggers.ts ~1226-1236 (YouAttack branch returns 1 when fitting.length >= min).
   Scryfall rulings: Horizon Explorer "Horizon Explorer's last ability will trigger once for each player you attack";
   identical rulings on Soaring Lightbringer and Long-Range Sensor (CR 508.3e with "a player" as the second player;
   603.2c: one event, several occurrences). Probe: Horizon Explorer seat 0 (and seat 2), Grizzly Bears -> seat 1,
   Llanowar Elves -> seat 3: branch 1 trigger / 1 Lander, expected 2 (main: 2 reminders). The corpus test
   test/engine/corpus/automation.test.ts "CR 508.3e: Horizon Explorer makes a Lander ... once per combat" asserts the
   wrong count (1 for two attacked players). "that player" (defendingPlayer) is also bound to the first attacker's
   defender only (Seifer, Balamb Rival; Karazikar; Ordruun Mentor; Echoing Assault; Soaring Lightbringer).
   Fix: for defender "player" / "you attack <player>", one instance per attacked player, defendingPlayer = that player;
   keep once-per-declaration for bare "you attack", "attack with N or more", "a player attacks [you]".
   (The review brief said "once per attack declaration"; the official rulings contradict it.)
2. **Amazing Alliance gains 0 life automatically.** "Whenever you attack with one or more legendary creatures, you gain
   that much life": trigger now YouAttack, effect GainLife amount PreviousResult with nothing before it. Probe (seat 0
   and 2, Sigarda + Grizzly Bears attack): trigger resolves automatically, life +0; expected +1; main opened a manual
   window. Fix: bind the count of fitting attackers (eventAmount) for YouAttack, or keep such effects manual.
3. **"for each <kind> counter on ~" reads the source after it left (no LKI, CR 608.2h).** New amount CountersOn Self
   (packages/core/src/rules/effects/effect.ts countersOnSelf, evaluated in interpret.ts:433 via known(), which only has
   LKI recorded during the same effect). Probes: Culling Dais with 3 charge counters, "{1}, Sacrifice ~: Draw a card
   for each charge counter on ~" -> draws 0, no window (main: manual window). Private Research (2 page counters,
   enchanted Grizzly Bears bolted) -> the dies trigger resolves automatically and draws 0 (main: manual). Same shape:
   Icatian Moneychanger, Lost Isle Calling (exile cost, saved only because the exile cost is itself a manual window).
   Fix: CountersOn Self falls back to ctx.sourceLki / paidLki when the source is no longer on the battlefield, or stay
   manual when the ability's cost or trigger moves the source.

### Minor

4. Family 5: Horizon Explorer still opens a CR 616.1 window when an OPPONENT's Rampant Growth puts a land onto the
   battlefield (seat 0 and seat 2: 'Horizon Explorer: "Lands you control enter untapped." may change this'). Not a
   regression (main the same), but "a hazard only when an entering object fits it" is not met for another player's
   land (replacements.ts enteredFits; the entered object or its controller is not matched as expected).
5. Trouble in Pairs: "Whenever an opponent attacks you with two or more creatures, draws their second card each turn, or
   casts their second spell each turn" is split at the first comma and now parsed as YouAttack only. The draw/cast
   events are silent on main too (pre-existing), but the new parse moves the card out of the word-matched class; reject
   parseAttack when the effect text continues an event list (", draws ..., or casts ...").
6. Eminence cost reductions (The Ur-Dragon, The Ur-Sphinx, Efteekay) are now parsed (CostReduction + SelfInZones) but
   engine/effects/statics.ts continuousMods skips any condition other than YourTurn and never scans the command zone:
   The Ur-Dragon (command zone or battlefield) + Shivan Dragon with 5 Mountains is refused ("Needs 6"). Same as main;
   the coverage numbers now count it as read.
7. doublesCertainly (triggers.ts ~717) never checks that the trigger's source is a permanent (CR 603.2d "a triggered
   ability of a permanent you control"): now that every trigger gets automated copies, a graveyard/command-zone source
   would be doubled. Not reachable in my probes (Bloodghast / Warcry Phoenix don't trigger from the graveyard in this
   engine), so only a guard to add.

## Probes that pass (branch; seat 0 and seat 2)

- Horizon Explorer: no trigger, no reminder when another player attacks (controller or a third player); no trigger
  when attacking only a planeswalker (main reminded). Aurelia: controller attacking with 3 draws 1; opponent with 2: none.
  Battlegrace Angel: opponent attacking alone: none; own creature alone: 1. Revenge of Ravens: attack on its
  controller's planeswalker triggers, on another player's planeswalker not. Frontline Medic: 3 attackers at 3 players: 1.
- Legendary first names: all 748 new short names scanned against their own text; only false matches are Alchemy/Un
  (Mitotic Ultimus "Mitotic Slime" -> "~ Slime", Space Beleren). "The ..." names keep no short name. Edgar Markov
  eminence: opponent's Vampire spell no token; casting Edgar from the command zone no token; own Vampire 1 token.
- Mana Vault: damage (DealDamage from Self) only at its controller's draw step while tapped. The One Ring: draws 1 then 2,
  burden 2, upkeep loses 1 then 2.
- Doublers: Panharmonicon + Flametongue Kavu: two triggers, two separate target choices, both opposing creatures die.
  Panharmonicon + Soul Warden: opponent's creature entering -> 2 Soul Warden triggers for its controller, 1 for the
  opponent's own Soul Warden. Katara + Momo: two copies, two target prompts; opponent's Ally not doubled. Torpor Orb /
  Hushbringer / Elesh Norn, Mother of Machines (opponent's): triggers become reminders, never automated.
- Metallic Mimic: no window for a Treasure token. The Ozolith: opponent's creature with counters: no trigger; own
  creature bounced with +1/+1 x2 and flying: counters copied, no window; combat move with no target removed.

## Differential: owner's decks, 60 bot games (seeds 1-60, basic bots), main vs branch

main: 3175 automatic / 306 reminders (179 false-condition), 1398 manual windows; branch: 3415 / 0 / 0, 830 manual;
0 violations both. Per card (games diverge, so counts are indicative): Horizon Explorer 225 -> 69 (other players'
attacks removed, plus the per-player under-trigger of blocker 1), The Ozolith 94 -> 19 (opponents' creatures and
counterless creatures no longer trigger: correct), The Great Henge 7 -> 0 (divergence: probe triggers correctly).
No new trigger that should not exist found (sweep oracle: 0 violations).

## Tests and commands

- Changed tests: earthbend Hushbringer (Murder resolves by itself; justified, the dies trigger is the reminder),
  triggers Panharmonicon (tightened: exactly 2 triggers, no manual), trigger-matrix (attack templates now automated;
  the "~ and at least one other attack, self" case now expects 0 because the matrix attacks alone: fine, coverage in
  the corpus), Revenge of Ravens guard (not a reminder), trigger-owners Katara (second copy auto); fuzz.test/play.ts only
  add reporting. None weakened or skipped, except the Horizon Explorer corpus test asserting the wrong count (blocker 1).
- audit:cards --check: passed (fires-wrong 0, window-wrong 346, silent-wrong 179, no-event 68, fallback 2177);
  baseline diff = removals only. pnpm check exit 0. core vitest --maxWorkers=1: 3643 passed, 105 skipped.
  ENGINE_FUZZ=100: 100 passed. EFFECTS_FUZZ=30: 2832/3042 = 93.1% automated, top manual Meren 0.9%. apps/web: 624
  passed. pnpm build exit 0.
