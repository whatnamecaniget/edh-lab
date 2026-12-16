# T-183a narrow re-review (fix round, 45f78315 vs finding 1 of ops/reports/T-183a-review.md)

Verdict: APPROVE.

Scope: diff of 45f78315 (commit.ts passes `entered` to kit.entering; entering.ts worldBefore drops id + together; together stored on EnteringMark and used again in nextAsk after a prompt; RuntimeKit/flow.ts/types.ts plumbing; 2 corpus scenarios x 2 seats; engine-gaps row removed).

## Own probes (scratch detached worktree at 45f78315, submit() with effects runtime, 4 seats, real cards from cards.v2.json.gz, seats 0 and 2) - 22/22 pass

Probe file kept at D:/Temp/claude/s/166474038681/scratchpad/rr-zz-rr.test.ts.txt.

- Skyshroud Claim -> Cinder Glade + Forest, with Forest, Command Tower, Sol Ring out: Cinder Glade TAPPED (correct, CR 614.12). With Forest + Mountain out: untapped.
- Lord Windgrace -3 -> Copperline Gorge + Forest: 2 Forests out -> untapped; 3 Forests out -> tapped.
- Lord Windgrace -3 -> Temple of the Dragon Queen + Stomping Ground (Shivan Dragon in hand): colour prompt, pay prompt, reveal prompt; state JSON round-tripped before every answer; marks carry together:[other id] on every prompt, including Temple's step-1 reveal mark after the round trip; result Temple untapped (revealed), Stomping Ground untapped, life 38.
- Ghostly Flicker on Temple of the Dragon Queen + Shivan Dragon (no Dragon in hand): colour prompt, JSON round trip, then Temple TAPPED - the Dragon returning with it is not "a Dragon you control" (together survives the round trip and is applied in nextAsk). Control: Flicker Temple + Sol Ring with Shivan Dragon staying -> untapped.
- Single entries: land drop Copperline Gorge (2 lands untapped / 3 tapped); Rootbound Crag (Forest out untapped / Wastes tapped); Evolving Wilds -> Forest tapped; Wooded Foothills -> Cinder Glade with Forest+Mountain untapped, Forest+Command Tower tapped (fetch land gone, fetched land alone); Nature's Lore -> search prompt -> JSON round trip -> Stomping Ground pay prompt -> untapped, life 38; Windgrace -> Stomping Ground (declined, tapped) + Port Town (revealed Plains, untapped).
- No manual windows and no entering prompts left in any probe.
- Save/load: GameState is plain JSON; together is number[] and survives JSON.parse(JSON.stringify()).

## (b) "one resolution judged as one batch"

`entered` in commit.ts covers every permanent one commit put onto the battlefield, also in separate sequential steps (and tokens). Scanned all 35 132 cards for oracle text with two+ "onto the battlefield" and land-card puts with then/repeat/for-each-opponent. Candidates: Tempt with Discovery (rank 919) - currently a manual window in this engine (probed), so not affected; Rootweaver Druid (rank 7673), Hypergenesis (13509), Cultivator Colossus-style repeats - lands put tapped anyway, or rare. Demolition Field, Entish Restoration, Grow from the Ashes, Far Wanderings, Primal Growth, Verdant Mastery, Dire-Strain Rampage: basics only (no condition) or tapped puts. Warp World/Scapeshift/Splendid Reclamation: truly simultaneous, correct. Spelunking: its land put is its own trigger resolution. Verdict: no common card gets a wrong tapped/untapped state; at worst a rare sequential-put card (Rootweaver Druid fetching a check/battle land after an earlier fetch in the same resolution) enters tapped when it should be untapped. Acceptable; worth one engine-gaps line if Tempt with Discovery is later automated.

## (c) Verification (one heavy process at a time, --maxWorkers=1)

- pnpm check: exit 0 (6 warnings, 8 infos, same as round 1).
- core vitest (perf excluded): 136 files passed / 8 skipped; 3525 passed / 105 skipped (round 1: 3521 -> +4 new scenarios).
- audit:cards --jobs 2 --check: "audit check passed"; fires-wrong 0, window-wrong 400, silent-wrong 179, no-event 68, claims-triggers-wrong 0, fallback 2356 (identical to round 1).
- ENGINE_FUZZ=100 + EFFECTS_FUZZ=30: 130/130 passed.
- pnpm build: ok.

## Findings

None blocking. Note only: (b) above.
