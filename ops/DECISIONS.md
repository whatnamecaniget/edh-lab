# Decisions

| Date       | Decision                                                                                                    | Reason                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 2026-12-03 | Static SvelteKit app on GitHub Pages; GitHub Actions as compute; no server                                  | Free hosting and compute; Claude cloud sessions cannot reach card-data sites, Actions can              |
| 2026-12-03 | TypeScript everywhere (simulator included); Java only to run Forge                                          | One language for agents; TS goldfish is fast enough (est. 100k+ games/min in Workers)                  |
| 2026-12-03 | CI results and data published to orphan branches `ci-status` and `data`                                     | Sessions have git access but no GitHub API token                                                       |
| 2026-12-03 | Owner feedback via `ops/FEEDBACK.md` or owner-only labelled issues                                          | Fresh sessions cannot see chat history                                                                 |
| 2026-12-03 | Moxfield and Cardmarket APIs not used                                                                       | Moxfield API not public; Cardmarket API closed to new apps — Wants-list export instead                 |
| 2026-12-05 | Calibration moves out of the nightly into its own dispatch/weekly workflow, cheaper games, pooled judgement | Owner approved; nightly keeps its 2,000-game target, calibration only needs early-game metrics (T-084) |
