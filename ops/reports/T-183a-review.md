# T-183a independent review (b674b7ff, base e6f0fe1e; origin/main 123265f6)

Verdict: CHANGES (one small rules fix, then approve). Everything else passes.

## Verification run (scratch detached worktree, pnpm install --frozen-lockfile, --maxWorkers=1, one heavy process at a time)

- pnpm check: exit 0 (6 warnings, 8 infos, same as main).
- core (vitest, perf excluded): 136 files passed / 8 skipped (env-gated), 3521 tests passed, 105 skipped. trigger-matrix, trigger-owners, trigger-lookback included and green.
- web: 49 files, 585 tests passed.
- ENGINE_FUZZ=100 + EFFECTS_FUZZ=30: 130/130 passed.
- audit:cards --jobs 2 --check: "audit check passed"; fires-wrong 0, window-wrong 400, silent-wrong 179, no-event 68, claims-triggers-wrong 0, fallback 2356 (baseline diff = fallbackCommanderLegal 2358 -> 2356 only: Amulet of Vigor, Tiller Engine).
- pnpm build: ok.
- Merge with origin/main 123265f6 (T-190, T-199): textually clean; on the merge pnpm check exit 0, corpus + rules/effects + trigger-matrix/owners 876 passed, web 616 passed.
- No .skip/.only/.todo added; events.test.ts change replaces the old manual-window steps with the pay prompt and adds stronger asserts (enters event held until the answer) - not weakened.
- "No manual window" corpus assertion: every scenario in test/engine/corpus/entering.test.ts calls automatic() (manual decisions == [] and no entering prompt left). Per-scenario, not an aggregate counter, which is fine.
- Fuzzy line matching in enteringParts (same(): includes either way): ran over all 35 132 cards; only 11 lines match by inclusion, all ability-word prefixes (raid/morbid/undergrowth/ferocious). Safe on current data.

## Own probes (4 seats, acting seat 0 and seat 2, submit() with the effects runtime, cards from cards.v2.json.gz)

All passed in both seats unless noted:

- Woodland Cemetery (Swamp: untapped / Wastes: tapped); Blooming Marsh (2 others untapped / 3 tapped: itself not counted); Deathcap Glade (2 untapped / 1 tapped: itself not counted); Cinder Glade (Forest+Mountain untapped / Forest+Command Tower tapped); Ba Sing Se (Forest untapped / Command Tower tapped / empty board tapped); Zagoth Triome tapped.
- Spire Garden: 3 opponents untapped; after two opponents conceded, tapped (CR 800.4a).
- Stomping Ground: prompt to the right seat; pay -> untapped, life -2; decline -> tapped; life 1 -> tapped, no prompt (CR 119.4).
- Port Town: reveal Plains -> untapped; decline -> tapped; only a Forest in hand -> tapped, no prompt.
- Cavern of Souls: modes prompt, 367 options, game's types first; answer recorded in permanents[id].chosen.creatureType.
- Thriving Grove: tapped + 4 colour options (no Green).
- Coldsteel Heart cast: tapped, colour prompt after resolution; Amulet of Vigor + Panharmonicon: Amulet triggers twice after the colour answer (held enters event works).
- Amulet + Zagoth Triome: trigger, untapped. Amulet + declined Steam Vents (+ Panharmonicon): untapped, no window. Amulet + Thriving Grove: untapped.
- Evolving Wilds: basic tapped; with Amulet: trigger, untapped.
- Nature's Lore -> Stomping Ground: pay prompt (spell already off the stack, priority blocked); -> Cinder Glade with Forest+Mountain untapped / Forest+Command Tower tapped.
- Wooded Foothills -> Stomping Ground: pay prompt; declined -> tapped, life 39.
- Authority of the Consuls + Blind Obedience (seat k+1), Thalia, Heretic Cathar (seat k+3): seat k's Command Tower, Sol Ring, Grizzly Bears all enter tapped; seat k's basic Forest untapped; the Authority/Blind Obedience controller's own Command Tower, Sol Ring, Bears untapped.
- Default runtime (no effects runtime): Stomping Ground gives the same pay prompt, answering works (life 38, untapped).

## Uncertain items, judged

A. Choice asked after the permanent is on the battlefield (CR 614.12a says before). Probed: while the entering prompt is open, pendingActors = [controller] only, legalIntents.abilities = [], casts = 0, pass = false; tapping Stomping Ground or Cavern of Souls for mana is refused ("First: ... pay 2 life?"). So nobody can target it, tap it, or act. Its "enters" event is held until the last answer, so Amulet of Vigor / Panharmonicon / landfall see the final state (probed). No observable rules error found. ACCEPTABLE.

B. Several permanents put onto the battlefield at once count each other. OBSERVABLE RULES ERROR, see finding 1. Must fix (small, in paths).

C. Creature-type prompt with ~300 (actually 367) options on the web: ModeChoice.svelte renders one radio label per option (min-height 3.4rem, ~20 000 px of list). The DecisionFrame body has overflow:auto and max-height 100dvh, long labels wrap: no layout break. Native radio group: arrow keys move, but no type-ahead and no search/filter. Copy says "Choose one mode." / "Use this mode" for a creature type, and EffectScreen derives the card thumbnail from decision.stack, so entering prompts show no card. Usable but poor; outside the card's paths -> follow-up web card (minor).

D. Engine applies entering replacements for every runtime: core tests for the default runtime are green and the probe shows the default runtime gets the same prompts. Acceptable.

## Findings

1. BLOCKER (small). packages/core/src/engine/entering.ts:151 worldBefore() removes only the entering permanent; packages/core/src/engine/effects/commit.ts:502-505 calls kit.entering once per id after all of `entered` are already on the battlefield. Input: seat 0 (and seat 2), battlefield Forest, Command Tower, Sol Ring; cast Skyshroud Claim, find Cinder Glade + Forest. Expected (CR 614.12, battle-land ruling: lands entering at the same time are not counted): one basic before -> Cinder Glade enters tapped. Actual: Cinder Glade untapped (it counts the Forest entering with it). Same class: Kamahl's Druidic Vow, any fast/slow/check land put in with others. Builder filed it in engine-gaps.md:198 (C), but the engine now decides it silently with no window. Fix: pass the ids entering in the same event through kit.entering (e.g. an extra `together` list) and have worldBefore drop all of them; add a CR 614.12 scenario test (Skyshroud Claim + Cinder Glade + Forest with one basic -> tapped; and a fast land case) and remove the engine-gaps row.
2. minor (follow-up, apps/web, outside paths). apps/web/src/lib/table/ui/ModeChoice.svelte:41,56,75: 367-option creature-type prompt has no filter/type-ahead and says "Choose one mode."/"Use this mode"; EffectScreen.svelte:35 shows no card for entering prompts (no decision.stack). Suggest a T-183a-web card: a search box when options > ~12, prompt.text as the legend, a thumb from decision.entering.card.
3. minor (pre-existing, not T-183a). Amulet of Vigor + Panharmonicon + an artifact entering tapped (Guardian Idol, no entering prompt) leaves the second Amulet trigger in a manual "resolve" window (Panharmonicon hazard text). Same with Coldsteel Heart. Not caused by this branch; note for T-183b.
4. note. Report says base e6f0fe1e; main has moved (T-190, T-199). Merge is clean and green (see above).
