# Default matchup weights (comment file for `default-weights.json`)

These weights are set by hand from reasoning, not fitted. They carry `weightsSource: "default"` and
`n: 0`, so `weightsConfidence` reports them as low confidence and "not calibrated against Forge"; the UI
must say so. A Forge fit (`fitWeights` on nightly gauntlet pods) replaces them; below 500 pods a fit is
still shown as low confidence.

Each weight is the change in a deck's log-strength for one scale step of its feature (see
`FEATURE_REFERENCE` in `features.ts`; the reference deck scores 0 everywhere). In a 4-deck pod, +0.5 on
one deck lifts it from 25% to roughly 35% of the decided pods.

| Term                | Weight | Step                                               | Sign and size, reasoning                                                                                 |
| ------------------- | ------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `speed`             | 0.5    | 2 turns faster goldfish kill or combo              | Largest term. Forge's AI interacts poorly, so the deck that wins alone first usually wins the pod.       |
| `commanderSpeed`    | 0.15   | 2 turns earlier commander                          | Positive but small: most of its value already shows up in `speed`.                                       |
| `consistency`       | 0.25   | +20 points of on-curve lands and colours by turn 4 | Stumbling decks lose to everyone; moderate, as speed again captures part of it.                          |
| `removal`           | 0.15   | +4 removal spells                                  | Positive, modest: removal slows one opponent, which helps the other two as much as us.                   |
| `counterspell`      | 0.1    | +3 counterspells                                   | Smaller than removal: the Forge AI holds up mana badly.                                                  |
| `sweeper`           | 0.15   | +2 sweepers                                        | Resets the whole table, which favours the deck that planned for it.                                      |
| `tutor`             | 0.2    | +3 real tutors (land searchers excluded)           | Finds the combo or key piece sooner; partly overlaps `speed`.                                            |
| `protection`        | 0.1    | +3 protection pieces                               | Small: matters only when opponents have removal.                                                         |
| `bracket`           | 0.4    | one bracket                                        | Stands in for card quality the other terms miss (Game Changers, fast mana, combos).                      |
| `interactionVsPace` | 0.3    | (interaction load - 1.2) x mean opponent pace      | Interaction is worth more against fast decks, and a light-interaction deck suffers more at a fast table. |
| `draw`              | -1     | log-strength of "no winner"                        | About 8% of pods between four reference decks end with no winner (Forge timeouts); a guess.              |

Constraints the fit keeps: `removal`, `counterspell`, `sweeper` and `interactionVsPace` stay at or above 0,
so giving an opponent more interaction can never raise our predicted win chance. The other terms may take
any sign a fit finds, so the data can disagree with the reasoning above.
