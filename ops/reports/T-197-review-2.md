# T-197 review round 2 (independent, narrow): CHANGES

Diff b44351ae..c16c05b1 (builder worktree agent-adf7c6caa2147362d), against ops/reports/T-197-review.md findings 1-5.
Scratch worktrees at c16c05b1 and main 2058e113, probes through submit() with real cards (fixture cards added only in scratch),
controller in seat 0 and seat 2. Probe file and outputs: rv2-branch.json / rv2-main.json in the scratchpad; scan197.json (graveyard scan).

## Findings

1. **Minor, new wrong silence from the finding-3 fix: Traveling Plague's "When enchanted creature leaves the battlefield, that
   creature's controller returns this Aura from its owner's graveyard to the battlefield" no longer triggers.**
   triggers.ts `graveyardOnly` (about line 530): the exemption only looks for "dies / put into a graveyard" in the condition.
   CR 113.6m (the rule the builder cites) has a second exemption: "or, if the object is an Aura, that the object it enchants
   leaves the battlefield". Probe: Traveling Plague on Grizzly Bears, Swords the Bears. Main: "Traveling Plague triggers."
   (seat 0 and seat 2). Branch: silent, no reminder (seat 0: 0 vs 1; seat 2: 2 vs 3, the other two are its upkeep trigger).
   Of the 91 Commander-legal triggered abilities graveyardOnly() is true for, it is the only wrong one (all 91 read by hand).
   Fix: also exempt a condition about the enchanted object leaving the battlefield (e.g. /\benchanted \w+ leaves the battlefield\b/
   on the condition); add the Traveling Plague scenario.

## Verified

- Finding 1 (Saga SBA sacrifice): History of Benalia at chapter III: Korvold, Juri (controller) and Mayhem Devil (other seat)
  each fire once, no reminder, seat 0 and seat 2 (main: 3 reminders). Log cites 704.5s.
  Other paths, none a sacrifice, all silent with no reminder on the branch (main reminded on each):
  legend rule (704.5j, second Isamaru, legend decision kept the new one), lethal damage (Bolt on Bears) and the Aura falling
  off (Pacifism, 704.5m): Mayhem Devil and the host's Korvold 0.
  Saga sacrificed by an effect (Pharika's Libation mode 2 at a seat whose only enchantment is History of Benalia): Mayhem Devil
  and that seat's Juri fire once each, no reminder (seat 0 and seat 2 casters).
  Saga sacrificed by a cost (Teferi's Care, "Sacrifice an enchantment"): a manual cost window (602.2b), by hand as designed;
  the destroyed Glorious Anthem gives no Devil trigger and no reminder (main: a reminder).
  Code: sba.ts passes `{ sacrifice: [704.5s ids] }` in the single SBA move; core.ts flags per card. Looks right.
- Finding 2 (cast face): Forum Necroscribe reminds once for Stomp, Absorb Essence (omen) and Echoing Equation (MDFC back face)
  at a creature, seat 0 and seat 2. Augmenter Pugilist cast as its creature face: silent (main reminded). Gale fires once on
  Stomp, no reminder (main: a reminder too).
- Finding 3 (graveyard-only): Erebos's Titan + Scavenging Ooze: nothing (seat 0 and 2). Bloodghast with a land played and
  Silversmote Ghoul after Healing Salve (3 life): fired on main, silent on the branch (right, CR 113.6m). Prized Amalgam +
  Zombify: nothing on main or branch. Controls still fire: Eternal Witness (ETB, return target card from your graveyard) once,
  Necrotic Plague (enchanted creature dies) once.
  Scan: 763 Commander-legal triggered abilities mention "from your/its owner's/a graveyard"; graveyardOnly() is true for 91
  (all read: 90 right, Traveling Plague wrong, finding 1) and false for 672 (25 sampled by hand: Toluz, Nucklavee, Sigardian
  Savior, Charmbreaker Devils, Emeritus of Ideation, Greenwarden of Murasa, Decaying Soil, Undead Butler, Furious Forebear,
  Archaeomender, Boneclad Necromancer, Sanctum Gargoyle, Roving Actuator, Annie Flash, Avengers Quinjet, Ardyn, Ratonhnhaké:ton,
  Diviner of Mist, The Kenriths' Royal Funeral, Auramancer, The Revelations of Ezio, Harald Unites the Elves, Custodi Soulcaller,
  Inventive Iteration, Burning Vengeance: all battlefield abilities about another card, none silenced). "Return target card from
  your graveyard" never matches (the self pattern needs ~ / this card / the name). Some graveyard-only abilities whose condition
  mentions another creature dying (Furious Forebear) stay considered: lenient, as on main, not a silence.
- Finding 5: the "from your graveyard" matrix template is back (expects no fire, no reminder).
- CR numbers (rules.txt on the data branch, effective 2026-11-06). Every number added or changed in this round:
  113.6m right ("an ability whose cost or effect ... moves the object it's on out of a particular zone functions only in that
  zone"; 113.6k is "a trigger condition that can't trigger from the battlefield", so the builder is right and the round-1
  reviewer wrong). 505.1a, 505.1b ("first main phase ... count the main phases") right for main-phase triggers; 603.2 right
  (603.2b, "at the beginning of" a phase, would be more exact: nit). 505.4 and 715.3c are the Saga lore counter, right; 715.4
  and 704.5s the Saga sacrifice, right (714 is substitute cards). 704.3 (simultaneous SBAs), 701.21a, 704.5f-n, 704.5j (legend
  rule), 700.4, 701.34a (proliferate) right. 712.8b/712.8c (MDFC face chosen / only that face on the stack), 716.2/716.3
  (adventurer cards), 721.2/721.3 (omen cards) right. Nit, pre-existing: flow.ts:190 "714.2b" and flow.ts:522 "714.3a" are
  substitute-card numbers (should be 715.2b / 715.3a); the report says so; worth a line on a follow-up card.
- Finding 4 (relay seed), three runs each, one at a time, RELAY_SEED patched in scratch only:
  c16c05b1 seed 9: 430 moves, phase ended, turn 34, life [0,-1,40,0], "Bot 3 (basic) wins the game." (Blood Artist drain), x3.
  c16c05b1 seed 11: 500 moves, turn 40, life [9,13,10,23], x3.
  main 2058e113 seed 9: 500 moves, turn 41, life [2,10,41,30], x3.  main seed 11: 500, turn 40, [9,13,10,23], x3.
  So the seed does change the game; seed 9's early end is a legitimate win, not a stall or an abort (no "stalled"/"could not
  move" error, phase "ended"). The round-1 reviewer's "seed 9 passes at the tip" did not reproduce. Seed 11 + the new comment are
  acceptable and accurate.
- Commands at c16c05b1 (one heavy process at a time, --maxWorkers=1), all exit 0:
  pnpm check (6 warnings, 8 infos, 0 type errors); core vitest without perf: 3 674 passed, 105 skipped (report says 3 685: a
  count difference only, nothing failed); ENGINE_FUZZ=100: 100 passed; EFFECTS_FUZZ=30: 30 passed;
  audit:cards --jobs 2 --check: passed, fires-wrong 0 / window-wrong 235 / silent-wrong 179 / no-event 0, fallback 2 095
  (baseline.json not in the diff, unchanged; the saga tapes are outside buildTapes and only used by audit.test.ts);
  apps/web: 624 passed; pnpm build: ok.
