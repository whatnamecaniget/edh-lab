# Decisions

| Date       | Decision                                                                                                                                     | Reason                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 2026-12-03 | Static SvelteKit app on GitHub Pages; GitHub Actions as compute; no server                                                                   | Free hosting and compute; Claude cloud sessions cannot reach card-data sites, Actions can                   |
| 2026-12-03 | TypeScript everywhere (simulator included); Java only to run Forge                                                                           | One language for agents; TS goldfish is fast enough (est. 100k+ games/min in Workers)                       |
| 2026-12-03 | CI results and data published to orphan branches `ci-status` and `data`                                                                      | Sessions have git access but no GitHub API token                                                            |
| 2026-12-03 | Owner feedback via `ops/FEEDBACK.md` or owner-only labelled issues                                                                           | Fresh sessions cannot see chat history                                                                      |
| 2026-12-03 | Moxfield and Cardmarket APIs not used                                                                                                        | Moxfield API not public; Cardmarket API closed to new apps — Wants-list export instead                      |
| 2026-12-05 | Calibration moves out of the nightly into its own dispatch/weekly workflow, cheaper games, pooled judgement                                  | Owner approved; nightly keeps its 2,000-game target, calibration only needs early-game metrics (T-084)      |
| 2026-12-06 | Phase 7 "AI tuning": tune Forge AI settings per deck via the optimiser statistics, plus a goldfish play-policy search; T-110 decides go/stop | Owner asked for a self-learning AI; Forge AI cannot learn, so tuning with A/B tests is the feasible version |

- 2026-12-08 · Shared pod table approved by the owner; build it (T-140..T-143) · public-relay signalling, no server of our own.
- 2026-12-08 · The upgrader never cuts an owned nonbasic land; bought lands replace basics only, keeping at least 10 basics · inclusion alone advised cutting premium lands.
- 2026-12-08 · Upgrades also draw on EDHREC's expensive-decks view; no Moxfield scraping without its permission · owner wants high-value cards considered when the budget allows.
- 2026-12-09 · Pod table uses a free TURN relay account (owner's choice); Metered, with the login pasted into the app and carried in the invite link · nothing secret in the public repo; Cloudflare would need a server.
- 2026-12-09 · Pod table continues: T-141..T-143 right after T-154, before T-147/T-152/T-150 · owner's mobile data test passed with the relay.
- 2026-12-09 · Hold the expensive-deck weight near its 500 EUR level (T-157), then test fast mana packages in Forge · 500 EUR beat 1000 EUR for Edgar and Atraxa; the owner expects fast mana to help and wants it measured.
