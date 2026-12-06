# Forge AI experiment: Edgar Markov (2026-12-06)

Forge 2.0.16; deck `41e2790d-49f5-4e98-b8d9-04179f47f13a` (key `46082da933037180`); 8 arms; 2 games a pod.
Planned 216 games per arm (1728 in all; designExperiment with seats 8).
Opponent groups played in full: 108 of 108; 216 games per arm judged.
- warning: the plan gave 864 games per arm, the experiment expected 216.
These games detect a win-rate change of 14.8 points at power 0.8 (2 counted families of comparisons, each at alpha 0.025).
- warning: This budget gives 216 games per deck, enough to detect a gain of 14.8 points, not 5 points. A gain of 5 points needs 1,728 games per deck (13,824 in all). One dispatch is judged on its own.

## Arms

| Arm | Setting | Games | Wins | Win rate (95% CI) | Win rate, decided games | Clock stops | Unread | Mean turns | Forge s/game | Forge s/turn | Time x base |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **ai-base** | none | 216 | 90 | 41.7% (35.3%-48.3%) | 43.7% | 10 (4.6%) | 0 | 37.9 | 60.7 | 1.60 | 1.00x |
| ai-p-cautious | Cautious | 216 | 82 | 38.0% (31.8%-44.6%) | 39.4% | 8 (3.7%) | 0 | 37.5 | 55.9 | 1.49 | 0.92x |
| ai-p-default | Default | 216 | 91 | 42.1% (35.7%-48.8%) | 44.6% | 12 (5.6%) | 0 | 37.9 | 64.5 | 1.70 | 1.06x |
| ai-p-experimental | Experimental | 216 | 103 | 47.7% (41.1%-54.3%) | 50.2% | 11 (5.1%) | 0 | 37.9 | 64.6 | 1.70 | 1.06x |
| ai-p-hard | Hard | 216 | 92 | 42.6% (36.2%-49.3%) | 44.2% | 8 (3.7%) | 0 | 37.7 | 59.0 | 1.57 | 0.97x |
| ai-p-hardest | Hardest | 216 | 93 | 43.1% (36.6%-49.7%) | 44.5% | 7 (3.2%) | 0 | 37.6 | 55.2 | 1.47 | 0.91x |
| ai-p-reckless | Reckless | 216 | 84 | 38.9% (32.6%-45.5%) | 41.4% | 13 (6.0%) | 0 | 37.9 | 64.5 | 1.70 | 1.06x |
| ai-mc-on | mc on | 216 | 90 | 41.7% (35.3%-48.3%) | 46.4% | 22 (10.2%) | 0 | 36.8 | 99.4 | 2.70 | 1.64x |

## Verdicts (core judge)

| Arm | Compared with | Counted | Diff, points (CI) | Adj. p better | Adj. p worse | Verdict |
| --- | --- | --- | --- | ---: | ---: | --- |
| Default | none | yes | +0.5 (-8.8..+9.7) | 0.922 | 1.000 | inconclusive |
| mc on | none | yes | +0.0 (-9.2..+9.2) | 0.922 | 1.000 | inconclusive |
| Cautious | Default | yes | -4.2 (-13.3..+5.0) | 1.000 | 0.942 | inconclusive |
| Experimental | Default | yes | +5.6 (-3.8..+14.8) | 0.614 | 1.000 | inconclusive |
| Hard | Default | yes | +0.5 (-8.8..+9.7) | 1.000 | 1.000 | inconclusive |
| Hardest | Default | yes | +0.9 (-8.3..+10.2) | 1.000 | 1.000 | inconclusive |
| Reckless | Default | yes | -3.2 (-12.4..+6.0) | 1.000 | 0.985 | inconclusive |
| Cautious | none | no (information) | -3.7 (-11.4..+4.0) | 1.000 | 1.000 | inconclusive |
| Experimental | none | no (information) | +6.0 (-1.8..+13.8) | 0.521 | 1.000 | inconclusive |
| Hard | none | no (information) | +0.9 (-6.9..+8.7) | 1.000 | 1.000 | inconclusive |
| Hardest | none | no (information) | +1.4 (-6.4..+9.2) | 1.000 | 1.000 | inconclusive |
| Reckless | none | no (information) | -2.8 (-10.5..+5.0) | 1.000 | 1.000 | inconclusive |

Profile arms are compared with the Default arm (under -a every opponent runs Default, so only the deck's profile differs); the Default arm and the -mc arms with the baseline (no -a). Profile arms against the baseline are shown for information. Diff: arm minus reference, judge's one-sided bounds. Adj. p: Holm within a family; counted families split alpha 0.05 between them. A worse verdict is marked (clock) only when the arm is not worse over its decided games and its Forge time per turn is higher.

## Speed of -mc

- mc on: 99.4 s a game vs 60.7 s (1.64x); clock stops 22 of 216 vs 10 of 216.

## Profiles found (res/ai/*.ai)

- Default: 143 properties
- Cautious: 146 properties
- Experimental: 146 properties
- Hard: 143 properties
- Hardest: 143 properties
- Reckless: 146 properties

Properties set by any profile: 146; differing between profiles: 100.

| Property | Default | Cautious | Experimental | Hard | Hardest | Reckless |
| --- | --- | --- | --- | --- | --- | --- |
| ACTIVELY_DESTROY_IMMEDIATELY_UNBLOCKABLE | true | false | true | true | true | false |
| ACTIVELY_PROTECT_VS_CURSE_AURAS | true | true | true | true | true | false |
| AI_IN_DANGER_MAX_THRESHOLD | 4 | 6 | 12 | 5 | 6 | 4 |
| AI_IN_DANGER_THRESHOLD | 4 | 4 | 3 | 5 | 6 | 4 |
| ALSO_TRADE_WHEN_HAVE_A_REPLACEMENT_CREAT | true | false | true | true | true | true |
| ALWAYS_COPY_SPELL_IF_CMC_DIFF | 2 | 4 | 2 | 2 | 2 | 1 |
| ALWAYS_COUNTER_PUMP_SPELLS | true | false | true | true | true | true |
| ATTACK_INTO_TRADE_WHEN_TAPPED_OUT | false | false | false | false | false | true |
| BLINK_RELOAD_PLANESWALKER_CHANCE | 30 | 15 | 70 | 30 | 30 | 60 |
| BLINK_RELOAD_PLANESWALKER_LOYALTY_DIFF | 2 | 2 | 1 | 2 | 2 | 1 |
| BOUNCE_ALL_ELSEWHERE_CREAT_EVAL_DIFF | 200 | 200 | 400 | 200 | 200 | 200 |
| BOUNCE_ALL_ELSEWHERE_NONCREAT_EVAL_DIFF | 3 | 3 | 5 | 3 | 3 | 3 |
| BOUNCE_ALL_TO_HAND_CREAT_EVAL_DIFF | 200 | 200 | 500 | 200 | 200 | 200 |
| BOUNCE_ALL_TO_HAND_NONCREAT_EVAL_DIFF | 3 | 3 | 5 | 3 | 3 | 3 |
| CHANCE_DECREASE_TO_TRADE_VS_EMBALM | 30 | 50 | 30 | 30 | 30 | 10 |
| CHANCE_TO_ATKTRADE_WHEN_OPP_HAS_MANA | 30 | 0 | 30 | 30 | 30 | 100 |
| CHANCE_TO_ATTACK_INTO_TRADE | 0 | 0 | 0 | 0 | 0 | 100 |
| CHANCE_TO_CHAIN_TWO_DAMAGE_SPELLS | 90 | 25 | 100 | 90 | 90 | 75 |
| CHANCE_TO_COPY_OWN_SPELL_WHILE_ON_STACK | 30 | 0 | 30 | 30 | 30 | 50 |
| CHANCE_TO_COUNTER_CMC_1 | 30 | 0 | 30 | 30 | 30 | 80 |
| CHANCE_TO_COUNTER_CMC_2 | 75 | 50 | 75 | 75 | 75 | 100 |
| CHANCE_TO_HOLD_COMBAT_TRICKS_UNTIL_BLOCK | 65 | 75 | 75 | 65 | 65 | 65 |
| CHANCE_TO_TRADE_DOWN_TO_SAVE_PLANESWALKER | 0 | 0 | 40 | 0 | 0 | 0 |
| CHANCE_TO_TRADE_TO_SAVE_PLANESWALKER | 70 | 90 | 70 | 70 | 70 | 80 |
| CHUMP_TO_SAVE_PLANESWALKER_ONLY_ON_LETHAL | true | true | false | true | true | true |
| CONSERVATIVE_ENERGY_PAYMENT_ONLY_DEFENSIVELY | false | true | false | false | false | false |
| CONSERVATIVE_ENERGY_PAYMENT_ONLY_IN_COMBAT | true | true | true | true | true | false |
| DEFAULT_MIN_TURN_TO_ROLL_PLANAR_DIE | 3 | 3 | 3 | 3 | 3 | 1 |
| DEFAULT_PLANAR_DIE_ROLL_CHANCE | 50 | 50 | 50 | 50 | 50 | 100 |
| DESTROY_IMMEDIATELY_UNBLOCKABLE_ONLY_IN_DNGR | true | true | false | true | true | true |
| DESTROY_IMMEDIATELY_UNBLOCKABLE_THRESHOLD | 2 | 2 | 3 | 2 | 2 | 2 |
| DONT_EVAL_KILLSPELLS_ON_STACK_WITH_PERMISSION | true | true | false | true | true | true |
| EXPLORE_MAX_CMC_DIFF_TO_PUT_IN_GRAVEYARD | 2 | 2 | 2 | 2 | 2 | 1 |
| EXPLORE_NUM_LANDS_TO_STILL_NEED_MORE | 2 | 2 | 3 | 2 | 2 | 2 |
| FLASH_BUFF_AURA_CHANCE_CAST_AT_EOT | 5 | 5 | 10 | 5 | 5 | 10 |
| FLASH_BUFF_AURA_CHANCE_TO_CAST_EARLY | 1 | 0 | 0 | 1 | 1 | 3 |
| FLASH_CHANCE_TO_CAST_FOR_ETB_BEFORE_MAIN1 | 10 | 0 | 20 | 10 | 10 | 30 |
| FLASH_CHANCE_TO_RESPOND_TO_STACK_WITH_ETB | 0 | 0 | 15 | 0 | 0 | 10 |
| FLAT_MC_ATTACK | (unset) | false | true | (unset) | (unset) | true |
| FLAT_MC_BROAD_DISCOVERY | (unset) | false | true | (unset) | (unset) | false |
| FLAT_MC_CATEGORY_HOLD | true | true | true | true | true | false |
| FLAT_MC_COMBO_PLAYOUT_PLAYS | 14 | 14 | 16 | 16 | 20 | 14 |
| FLAT_MC_CONSIDER_HOLDING | true | true | true | true | true | false |
| FLAT_MC_DECISION_BUDGET_MS | 450 | 600 | 700 | 800 | 1500 | 350 |
| FLAT_MC_EXTRA_CANDIDATES | 3 | 3 | 5 | 3 | 3 | 3 |
| FLAT_MC_EXTRA_ROUNDS | 2 | 3 | 3 | 3 | 4 | 2 |
| FLAT_MC_HEURISTIC_BONUS | 80 | 110 | 60 | 70 | 60 | 40 |
| FLAT_MC_HOLD_MANA_WEIGHT | 100 | 150 | 100 | 110 | 120 | 30 |
| FLAT_MC_MAX_CANDIDATES | 5 | 5 | 6 | 6 | 7 | 5 |
| FLAT_MC_MAX_PLAYOUT_PLAYS | 6 | 6 | 8 | 8 | 10 | 6 |
| FLAT_MC_OPPONENT_LOOKAHEAD | (unset) | 40 | 25 | (unset) | (unset) | 0 |
| FLAT_MC_OVERRIDE_MAJORITY | 50 | 65 | 45 | 50 | 50 | 40 |
| FLAT_MC_REACTIVE | true | true | true | true | true | false |
| FLAT_MC_RISK_WEIGHT | 100 | 160 | 100 | 120 | 140 | 40 |
| FLAT_MC_ROLLOUTS_PER_CANDIDATE | 4 | 5 | 4 | 5 | 6 | 3 |
| FLAT_MC_STRATEGIC_WEIGHT | 100 | 120 | 130 | 100 | 100 | 70 |
| FLAT_MC_TARGET_VARIANTS | 2 | 2 | 3 | 2 | 2 | 2 |
| FLAT_MC_TURN_BUDGET_MS | 2000 | 2500 | 3000 | 3500 | 6000 | 1500 |
| HOLD_LAND_DROP_FOR_MAIN2_IF_UNUSED | 100 | 100 | 100 | 100 | 100 | 30 |
| HOLD_X_DAMAGE_SPELLS_FOR_MORE_DAMAGE_CHANCE | 100 | 100 | 100 | 100 | 100 | 85 |
| HOLD_X_DAMAGE_SPELLS_THRESHOLD | 5 | 6 | 5 | 5 | 5 | 3 |
| MAX_CHANCE_TO_RANDOMLY_TRADE_ON_BLOCK | 70 | 65 | 70 | 70 | 70 | 50 |
| MAX_DIFF_IN_CREATURE_COUNT_TO_TRADE | 1 | 0 | 1 | 1 | 1 | 0 |
| MAX_DIFF_IN_CREATURE_COUNT_TO_TRADE_WITH_REPL | 1 | 0 | 1 | 1 | 1 | 1 |
| MIN_CHANCE_TO_RANDOMLY_TRADE_ON_BLOCK | 30 | 40 | 30 | 30 | 30 | 0 |
| MIN_COUNT_FOR_STORM_SPELLS | 1 | 1 | 1 | 1 | 1 | 0 |
| MIN_SPELL_CMC_TO_COUNTER | 0 | 2 | 2 | 0 | 0 | 0 |
| MOJHOSTO_CHANCE_TO_USE_JHOIRA_COPY_INSTANT | 20 | 15 | 20 | 20 | 20 | 20 |
| MOJHOSTO_NUM_LANDS_TO_ACTIVATE_JHOIRA | 4 | 5 | 4 | 4 | 4 | 3 |
| MOMIR_BASIC_LAND_STRATEGY | default | preforder:RB | preforder:RB | default | default | random |
| MOVE_EQUIPMENT_CREATURE_EVAL_THRESHOLD | 60 | 60 | 60 | 60 | 60 | 50 |
| MOVE_EQUIPMENT_TO_BETTER_CREATURES | from_useless_only | from_useless_only | always | from_useless_only | from_useless_only | always |
| MULLIGAN_THRESHOLD | 4 | 4 | 4 | 4 | 4 | 3 |
| PLANAR_DIE_ROLL_HESITATION_CHANCE | 10 | 10 | 10 | 10 | 10 | 0 |
| PLAY_AGGRO | false | false | false | false | false | true |
| PRIORITIZE_MOVE_EQUIPMENT_IF_USELESS | true | true | true | true | true | false |
| PRIORITY_REDUCTION_FOR_STORM_SPELLS | 9 | 9 | 9 | 9 | 9 | 0 |
| RANDOMLY_ATKTRADE_ONLY_ON_LOWER_LIFE_PRESSURE | true | true | true | true | true | false |
| SACRIFICE_DEFAULT_PREF_ENABLE | false | false | true | false | false | false |
| SACRIFICE_DEFAULT_PREF_MAX_CMC | 2 | 1 | 1 | 2 | 2 | 3 |
| SAC_TO_REATTACH_TARGET_EVAL_THRESHOLD | 400 | 500 | 350 | 400 | 400 | 300 |
| SCRY_EVALTHR_CMC_THRESHOLD | 3 | 3 | 3 | 3 | 3 | 1 |
| SCRY_IMMEDIATELY_UNCASTABLE_CMC_DIFF | 1 | 3 | 1 | 1 | 1 | 1 |
| SCRY_NUM_LANDS_TO_NOT_NEED_MORE | 7 | 8 | 7 | 7 | 7 | 5 |
| SCRY_NUM_LANDS_TO_STILL_NEED_MORE | 4 | 4 | 4 | 4 | 4 | 3 |
| SIDEBOARDING_CHANCE_ON_WIN | 0 | 0 | 25 | 0 | 0 | 0 |
| SIDEBOARDING_CHANCE_PER_CARD | 50 | 50 | 50 | 50 | 50 | 65 |
| SIDEBOARDING_PLANESWALKER_EQ_CREATURE | false | false | true | false | false | false |
| SIDEBOARDING_SHARED_TYPE_ONLY | false | true | true | false | false | false |
| STRIPMINE_MAX_LANDS_TO_ATTEMPT_MANALOCKING | 3 | 3 | 3 | 3 | 3 | 4 |
| STRIPMINE_MIN_LANDS_FOR_NO_TIMING_CHECK | 9999 | 9999 | 9999 | 9999 | 9999 | 3 |
| STRIPMINE_MIN_LANDS_OTB_FOR_NO_TEMPO_CHECK | 6 | 8 | 6 | 6 | 6 | 4 |
| SURVEIL_LIFEPERC_AFTER_PAYING_LIFE | 60 | 75 | 50 | 60 | 60 | 35 |
| SURVEIL_NUM_CARDS_IN_LIBRARY_TO_BAIL | 10 | 10 | 8 | 10 | 10 | 5 |
| THRESHOLD_NONTOKEN_CHUMP_TO_SAVE_PLANESWALKER | 120 | 110 | 110 | 120 | 120 | 130 |
| TOKEN_GENERATION_ABILITY_CHANCE | 80 | 80 | 100 | 80 | 80 | 80 |
| TRY_TO_AVOID_ATTACKING_INTO_CERTAIN_BLOCK | true | false | true | true | true | true |
| TRY_TO_HOLD_COMBAT_TRICKS_UNTIL_BLOCK | true | false | true | true | true | true |
| TRY_TO_PRESERVE_BUYBACK_SPELLS | true | true | true | true | true | false |
| USE_BERSERK_AGGRESSIVELY | true | false | true | true | true | true |

## Forge probe

```
## res/ai
total 152
drwxr-xr-x  2 runner runner  4096 Dec  5 17:24 .
drwxr-xr-x 28 runner runner  4096 Dec  5 17:24 ..
-rw-r--r--  1 runner runner 21157 Nov 11 01:28 Cautious.ai
-rw-r--r--  1 runner runner 20927 Nov 11 01:28 Default.ai
-rw-r--r--  1 runner runner 21477 Nov 11 01:28 Experimental.ai
-rw-r--r--  1 runner runner 20939 Nov 11 01:28 Hard.ai
-rw-r--r--  1 runner runner 20923 Nov 11 01:28 Hardest.ai
-rw-r--r--  1 runner runner 21061 Nov 11 01:28 Reckless.ai

## sim --help (lines about -a, -mc)
34:Syntax: forge.exe sim -d <deck1[.dck]> ... <deckX[.dck]> -D [D] -n [N] -m [M] -t [T] -p [P] -f [F] -s [S] -a [A] -mc [on|off] -q
45:	A - AI profile per player, in the same order as the decks (e.g. -a Default Experimental)
47:	mc - Flat Monte Carlo AI refinement for this run, on, max or off (default off in simulations; max = desktop strength). Prints timing statistics at the end when on.

## SimulateMatch: strings and calls about AI profiles and simulation
1:Compiled from "SimulateMatch.java"
2:public class forge.view.SimulateMatch {
3:  private static java.lang.Boolean flatMonteCarlo;
5:  private static java.lang.Boolean flatMonteCarloMax;
7:  public forge.view.SimulateMatch();
13:  public static void simulate(java.lang.String[]);
19:       8: ldc           #19                 // String Simulation mode
136:     270: putstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
138:     274: putstatic     #101                // Field flatMonteCarloMax:Ljava/lang/Boolean;
140:     278: ldc           #104                // String mc
144:     289: ldc           #104                // String mc
151:     311: ldc           #110                // String on
158:     329: ldc           #110                // String on
167:     352: putstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
169:     358: ldc           #123                // String max
174:     371: putstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
176:     377: putstatic     #101                // Field flatMonteCarloMax:Ljava/lang/Boolean;
178:     383: ldc           #125                // String off
187:     406: putstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
194:     426: invokestatic  #133                // Method forge/ai/simulation/FlatMonteCarloStats.reset:()V
254:     579: invokestatic  #202                // Method simulateTournament:(Ljava/util/Map;Lforge/game/GameRules;Z)V
269:     611: ldc           #212                // String a
285:     659: invokestatic  #227                // Method forge/ai/AiProfileUtil.getProfilesDisplayList:()Ljava/util/List;
294:     681: ldc           #236                // String Unknown AI profile -
302:     691: ldc           #238                // String . Available profiles:
307:     698: invokestatic  #227                // Method forge/ai/AiProfileUtil.getProfilesDisplayList:()Ljava/util/List;
497:    1141: invokestatic  #350                // Method simulateSingleMatch:(Lforge/game/Match;IZ)V
509:    1169: invokestatic  #350                // Method simulateSingleMatch:(Lforge/game/Match;IZ)V
513:    1181: getstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
517:    1193: invokestatic  #355                // Method forge/ai/simulation/FlatMonteCarloStats.summary:()Ljava/lang/String;
529:      12: ldc_w         #360                // String \tsim - stands for simulation mode
556:      93: ldc_w         #378                // String \tS - RNG seed for simulation
559:     102: ldc_w         #380                // String \tA - AI profile per player, in the same order as the decks (e.g. -a Default Experimental)
565:     120: ldc_w         #384                // String \tmc - Flat Monte Carlo AI refinement for this run, on, max or off (default off in simulations; max = desktop strength). Prints timing statistics at the end when on.
572:  public static void simulateSingleMatch(forge.game.Match, int, boolean);
585:      23: getstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
588:      31: getstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
590:      37: putfield      #406                // Field forge/game/Game.AI_FLAT_MONTE_CARLO:Z
593:      45: getstatic     #101                // Field flatMonteCarloMax:Ljava/lang/Boolean;
595:      51: putfield      #410                // Field forge/game/Game.AI_FLAT_MONTE_CARLO_MAX:Z
741:  private static void simulateTournament(java.util.Map<java.lang.String, java.util.List<java.lang.String>>, forge.game.GameRules, boolean);
770:      70: ldc_w         #523                // String SimulatedTournament
1118:     859: invokestatic  #350                // Method simulateSingleMatch:(Lforge/game/Match;IZ)V
1197:  public static forge.game.Match simulateOffthreadGame(java.util.List<forge.deck.Deck>, forge.game.GameType, int);
1272:  private static boolean lambda$simulateTournament$1(java.io.File, java.lang.String);
1279:  private static void lambda$simulateSingleMatch$0(forge.game.Match, forge.game.Game, org.apache.commons.lang3.time.StopWatch);
1291:       1: putstatic     #97                 // Field flatMonteCarlo:Ljava/lang/Boolean;
1293:       5: putstatic     #101                // Field flatMonteCarloMax:Ljava/lang/Boolean;
```

## Decision

**STOP**: no setting changes the win rate by 14.8 points or more.
