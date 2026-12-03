# EDH Lab plan (working copy for agents)

Canonical, human-facing plan: https://claude.ai/artifact/928bWeQRfjH3QZzLusPWZK
(Claude Docs: container `40f1889d-1493-4871-ae4b-92f852fc40b6`, tab file `b40b9300-5081`; export as markdown if you need the full text).
This file holds what agents need day to day. If the two disagree, the owner's latest feedback wins, then this file.

## Bar for done

- Functionality: every feature below works end to end on the owner's real collection.
- 1:1 Commander fidelity: deck rules and simulations follow the Comprehensive Rules (903 and related) exactly; real Oracle text, real card images, real mana symbols. Proven by a rules suite citing CR numbers, golden scenarios, and goldfish-vs-Forge calibration.
- Visual quality: polished game-table app on phone and desktop. Screenshots 390/768/1440 × dark/light scored ≥ 8 avg (none < 7) by a separate reviewer; axe no serious/critical; Lighthouse perf ≥ 90, a11y ≥ 95; initial JS < 250 KB gz.

## Features (done when)

| #   | Feature                                                                                                                          | Done when                                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| F1  | Collection import: ManaBox, Delver Lens, Dragon Shield, Moxfield, Archidekt CSV + text; foils, qty, set, lang; merge/replace     | 200-row fixture per format matches 100%; 5,000 cards import < 3 s      |
| F2  | Collection browser: image grid, filters (identity, type, MV, set, price), Scryfall-syntax subset, EUR total                      | 50 reference queries match Scryfall; smooth at 10k cards               |
| F3  | Legality + Commander deck validator (100, singleton + exceptions, identity, bans, eligibility, partners/backgrounds, companions) | Rules suite ≥ 60 cases citing CR numbers passes                        |
| F4  | Commander ranker: owned staples, synergy, completable combos, EUR cost of missing pieces                                         | Top-10 for a test collection passes an Opus review against EDHREC data |
| F5  | Deck builder: legal 99 from owned cards with role targets; editing; curve + colour-source stats                                  | Every auto-built deck validates; role counts within targets            |
| F6  | Budget upgrader + Cardmarket Wants export                                                                                        | Export in Cardmarket's import format; picks beat random on value score |
| F7  | Goldfish simulator (Web Workers): mulligans, mana consistency, commander turn, combo turn, kill turn                             | Within 1% of exact hypergeometric maths; ≥ 100k games/min in browser   |
| F8  | Pod mode: friends' decks by URL (Archidekt) or paste; bracket/power                                                              | Pod decks validate and join the gauntlet                               |
| F9  | Forge gauntlet in Actions vs pod + ~30 archetypes                                                                                | ≥ 2,000 games/night; win rates with confidence intervals               |
| F10 | Matchup report: counters, beats, pros/cons, threat ranking                                                                       | Every claim links to its simulation data                               |
| F11 | Replay viewer for Forge games                                                                                                    | Any nightly game opens and plays to the end                            |
| F12 | Optimiser: swaps from collection + buy list, Forge-confirmed                                                                     | Variants beat baseline in Forge at p < 0.05                            |
| F13 | Play guide via Agent SDK (owner's `CLAUDE_CODE_OAUTH_TOKEN` secret)                                                              | Every card name in the guide exists in deck/Oracle data                |

## Phases and gates

- P0 Foundations + autopilot — gate: preview URL live, CI green, one unattended orchestrator cycle.
- P1 Card data + collection (F1–F3) — gate: F1–F3 checks pass.
- P2 Commanders, decks, buying (F4–F6, F8) — gate: checks pass; visual review ≥ 8 on new screens.
- P3 Goldfish simulator (F7) — gate: maths within 1%; ≥ 100k games/min.
- P4 Forge gauntlet + matchups (F9–F11, calibration) — gate: ≥ 2,000 games/night free; calibration in tolerance.
- P5 Optimiser + guide (F12–F13) — gate: p < 0.05 gain; card-name check passes.
- P6 Polish + hardening (PWA, perf, onboarding, backup) — gate: weekly audit finds no high-severity issues.

## Commander rules the code must honour

100 cards incl. commander(s); singleton except basics and "any number"/"up to N" cards; colour identity counts mana symbols in costs and rules text (hybrid, Phyrexian), back faces, colour indicators, not reminder text; eligibility: legendary creature, "can be your commander", Partner, Partner with, Friends forever, Choose a Background, Doctor's companion; companion outside the 100; bans + Game Changers feed the bracket; 40 life; 21 combat damage from one commander; commander tax +2 per previous cast from command zone; commander may go to command zone instead of graveyard/exile; London mulligan, first mulligan free in multiplayer; nobody skips the first draw in multiplayer (CR 103.8c).

## Simulation layers

1. Goldfish (TS, seeded): roles from Scryfall otags + hand models for top ~300 cards; Spellbook combos = win when assembled.
2. Forge (Actions): full rules, 4 players; weak AI → compare packages, not single cards.
3. Matchup model: speed vs interaction, calibrated against Forge.

## Data sources (all fetched in Actions)

Scryfall bulk (nightly; bulk files; < 10 req/s), Scryfall otags (weekly), Commander Spellbook (weekly), EDHREC (owned commanders + top ~500, weekly, 1 req/s, personal use), EDHTop16 (weekly), Archidekt (on demand), Forge (pinned release), Comprehensive Rules (monthly). Moxfield and Cardmarket APIs are not used.
