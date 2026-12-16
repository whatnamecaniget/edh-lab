# Effect runtime (T-172)

Code: `packages/core/src/engine/runtime-effects.ts` + `packages/core/src/engine/effects/` · tests:
`packages/core/test/engine/effects/` · exported as `engine.effectsRuntime`.

The T-166 oracle-text parser and interpreter (`rules/effects`, see effects.md) plugged into the T-171 engine as
an `AbilityRuntime`: `submit(state, intent, seat, { runtime: effectsRuntime })` (and the same runtime for
`legalIntents` / `viewForSeat`). Everything the parser reads is automated; a Manual clause opens the engine's
manual window with the card text, and what parsed before and after it still runs.

## How a resolution runs

| Step   | File               | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| plan   | runtime-effects.ts | Spell: the face's `Spell` ability. Activated / loyalty: the engine's ability (index) matched to the parsed `Activated` by text. Trigger: the parsed ability carried in `StackDetail.data`. Nothing parsed, or wholly Manual: `kit.defaultResolve` (manual window). Permanent spells: `kit.enterBattlefield` (the engine applies the permanent's entering replacements, T-183a below).                                                                                                                                                                                                                                                                                                               |
| world  | effects/world.ts   | Engine state → `EffectWorld`: every card in every zone, ids = table ids, players `p0`…, spells on the stack, marked damage, combat, durations, monarch; continuous P/T and keywords folded into base values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| run    | rules/effects      | `resolveAbility` (intervening "if" re-checked, CR 603.4) / `resolveDecision`. Context: targets per slot (`t0` → slot 0, `t1@p2` → slot 1), X, kicker, modes, trigger object/player, event amount, source LKI (CR 603.10a), seeded shuffles.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| commit | effects/commit.ts  | Zone changes → T-141 moves (new id per CR 400.7; the interpreter's `base#n` ids are mapped to table ids), tokens → table tokens with card data (Treasure etc. stay predefined), Doubling Season-style doublers (CR 614.1a), taps, counters, damage (as damage counters the engine folds in), deathtouch, attachments, control, life, poison/energy, empty-library draws, mana into the pool, library order (scry, shuffles, put on top/bottom). The owner looks at a library the effect changes only within the step (T-141 moves only visible cards); looks renumber libraries, so cards are followed by position. Then `kit.fire`: enters, leaves (with the whole batch for look-back) and draws. |
| ask    | effects/prompts.ts | An interpreter decision → engine `effect` decision for the deciding seat (scry, surveil, search, dig, choose objects, mana, optional, unless-pays, pay, modes, CR 903.9b commander zone, confirm). A library the prompt shows is opened to that seat with a T-141 look and closed after the answer. A Manual decision → manual window; `{done: true}` continues the effect. Engine actions (copy, transform, extra turn/combat, delayed triggers about more than their source, reflexive triggers not on the whitelist below, emblems …) → a manual window naming them.                                                                                                                             |

The continuation of an effect waiting for an answer lives in `GameState.runtimeData.pending[stackId]` (plain
JSON, in undo snapshots, never in a view). If the deciding seat leaves the game, the resolution goes on with
the choice declined. "Unless … pays" and "may pay" are paid on "yes" (CR 118.12): the mana through `kit.pay`
(rules.mana auto-pay from the payer's pool and untapped sources), life (CR 119.4) and energy (CR 107.14) by the
interpreter (T-198). "You may pay …. If you do, …" is one "pay" prompt. Other costs before "If you do" / "When you
do" (sacrifice, discard, exile from your graveyard, tap an untapped permanent, remove counters) keep the "optional"
prompt with `payable`. The prompt says whether the seat can pay (`payable`); "yes" is refused when it can't
(CR 118.3).

## Safety net (effects/replacements.ts)

Wrong automation is worse than manual. Before an interpreter result is written to the table, the runtime looks at
what it would do (zone changes to each zone, tokens, counters, life gained or lost, damage, draws, countering) and
at every permanent on the battlefield. Clear modifiers are applied: token doublers (scoped: "under your control"
or every player), counter doublers and "plus one" by each one's own filter (also on "enters with N counters",
CR 614.1c, 122.6), damage multipliers (Fiery Emancipation), "you gain twice that much life" (Boon Reflection) and
"can't gain life" (Erebos, CR 101.2). Any other replacement or static ability whose text could change those events
(Manual ones such as Rest in Peace, Primal Vigor, Xorn; parsed ones the runtime doesn't apply), a doubler plus a
"plus one" together (their order is chosen, CR 616.1e), or a damage multiplier with infect, wither or lifelink
turns the event into a manual window naming the card and its text. Triggers under Torpor Orb, Hushbringer or
Panharmonicon-style statics become reminders on the stack instead of automatic resolutions.

Spells run every spell ability of the face in order (Opt, Ponder, Electrolyze, Ice). Damage divided among two or
more targets (CR 601.2d) is resolved by hand until the engine takes a division; with one target it all goes there.

## Triggers (effects/triggers.ts)

Parsed triggered abilities of permanents (and of a spell itself for "when you cast"): enters (landfall
included), dies / leaves the battlefield (the leaving permanents look back, CR 603.10a), attacks and "whenever
you attack", combat damage (to a player, an opponent, any), upkeep / draw / beginning of combat / end step
(yours, each, opponents'), cast (caster, spell filter, "Nth spell"), draws (once per card). Intervening "if" is
checked when the event happens and again on resolution (CR 603.4). Targets come from the targeting parser
(chosen per CR 603.3d; no legal target removes the trigger); a trigger with targets the parser couldn't read
resolves by hand. "Only once each turn" (the ability's own text) is checked when it triggers (resolved, waiting or on the stack this
turn) and again on resolution. "Nth spell each turn" counts only spells matching the filter, read from this
turn's log (Esper Sentinel); "from anywhere other than your hand" covers every zone; "from exile" and triggers the
parser couldn't read (Manual) put a short "check whether this triggers" reminder on the stack when the event's
words match. Abilities that work from the command zone (their text says so: Eminence) count there. APNAP ordering and
`orderTriggers` are the engine's (rules.turn). `oneOrMore` batch damage triggers, "Nth card drawn", "first time
each turn" attacks, life-gained, counters-put, sacrificed and the other T-166 trigger shapes don't trigger yet.

## Reflexive triggers: the whitelist (CR 603.12, T-193)

"When you do, …" is a triggered ability of its own (CR 603.12): its targets are chosen as it goes on the stack,
after the parent did its part. The engine puts one on the stack only when `reflexiveVerdict` (`effects/triggers.ts`)
finds a **closed shape**; every other reflexive stays in the parent's manual window ("Do by hand: a reflexive
triggered ability (\"when you do\")"), with its targets announced with the parent, as on main before T-193. A
reflexive is closed when:

- it is the ability's only "when you do" and its last part: no later sentence outside it changes it ("It gains
  trample" after it is parsed into it, and its "It" then keeps it manual: Inti, Spined Tyrranax);
- the whole ability is parsed (no Manual clause), is not a mana ability nor a Saga chapter (chapters resolve in a
  manual window as a whole, CR 715.2b) and has no part the engine leaves to the players (delayed triggers, copies,
  extra turns, modes, exile until it leaves …);
- its "do" step is one whose outcome the interpreter records exactly: a payment of mana, life or energy (T-198), a
  sacrifice, a discard the player chooses, returning a chosen
  permanent, creating tokens, earthbending, putting counters (done only when a counter was put). Not: tapping
  (counted as done when already tapped), milling and surveilling (done with an empty library), exiling a card that
  left the battlefield (dies triggers: the interpreter doesn't find it), removing counters;
- its effect uses only closed kinds (damage, draw, discard, life, destroy, exile, bounce, put into library, tokens,
  counters, pumps, tap/untap, return from graveyard, fight, mill, search, "you may"; references: its own targets,
  you, players, all …, the source); no "it" (Previous), X, "that much", sacrificed object, trigger object, power of
  …, choice made in the parent. Not "can't block" / "can't be blocked": the interpreter stores them but combat
  doesn't enforce them yet (CR 509.1b, engine-gaps.md), so those reflexives keep the manual window, where the
  players enforce them;
- its target slots are its own (none shared with the parent) and the targeting parser has a spec for each, with the
  same text;
- its text has no word that points back into the parent ("it", "its", "that", "those", "them", "they", X, "this
  way", "equal to", "sacrificed", "exiled", "chosen", "another", "other", kicker …; "its owner's" is read as a
  zone), unless the whole text is one of three proven shapes: Earthbender Ascension's ("if it has four or more quest
  counters on it" is the source, checked as an intervening "if", CR 603.4; "It gains trample" is its own target),
  the New Capenna family lands' search ("put it onto the battlefield tapped": the card found), and "another target
  …" with a single target that the targeting parser reads as "not the source";
- no other trigger of the same card is one the parser couldn't read: it may watch for what the reflexive does
  (Ant-Man, Colony Commander's "whenever you put a +1/+1 counter", Icewrought Sentry's "whenever you tap"), and no
  reminder would open for it; the manual window shows the whole card.

At resolution the runtime matches the `Reflexive` action against the whitelist of its parent ability (the spell's
abilities, the activated ability or the trigger's ability; a reflexive or delayed trigger is never split again) and
keeps it in the manual window when anything else in that resolution is done by hand. The reflexive trigger carries
the parent's context: the source's last known information when it left or when it is a spell (CR 608.2h: Fireblade
Artist sacrificed to itself still deals its 2 damage; Lithobraking from its graveyard), the trigger object and
player, the defending player and the event amount. A source moved by the resolution is followed to its new zone, so
Eden's "another target permanent card" never offers the sacrificed Eden.

**Cards** (all 410 data-branch cards with "when you do", 2026-12-16; `test/engine/corpus/reflexive.test.ts` plays
the fixture's cards through `submit()` and checks every fixture reflexive: whitelisted with a resolution test, or
kept with its parent):

- **Split off (40)**. Closed text: Boilerbilges Ripper; Cavalier of Night; Cornered Crook; Dahar Master; Earth
  Rumble; Eastfarthing Farmer; Faebloom Trick; Felothar, Dawn of the Abzan; Fireblade Artist; Flaxen Intruder //
  Welcome Home; General Traag, Heart of Stone; Generous Plunderer; Glorifier of Suffering; Grist, the Hunger Tide;
  Killmonger, Scourge of Wakanda; Lithobraking; Matt Murdock, Justice Seeker; Nevinyrral, Urborg Tyrant; Pyroclastic
  Hellion; Ruthless Lawbringer; Selfcraft Mechan; Shrapnel Slinger; Skyfisher Spider; Slinza, the Spiked Stampede;
  Sorin, Imperious Bloodlord; Sutina, Speaker of the Tajuru; Terra, Herald of Hope; Terror Ballista; Tether
  Technician; The Falcon, Airship Restored; Thousand Moons Crackshot; Undercity Eliminator; Unscrupulous Contractor.
  Shapes: Earthbender Ascension (its own); Riveteers Overlook; Cabaretti Courtyard; Maestros Theater; Brokers
  Hideout; Obscura Storefront (search); Eden, Seat of the Sanctum ("another target"). Each was read against its
  oracle text.
- **Manual: "when you do" only in reminder text (108)**: madness, casualty, conspire, enlist … No reflexive in the
  rules text, not touched.
- **Manual: no reflexive parsed (60)**: the "when you do" is inside a clause the parser leaves Manual (exert, "say
  Gotcha", replacements, "choose one" after it …), or in an ability an Equipment grants (Sunfire Torch, Spare
  Dagger, Dire Flail), which doesn't trigger yet. As on main.
- **Manual: part of the ability is not parsed (150)**: the parent or the reflexive has a Manual clause (Minsc & Boo,
  Hypothesizzle's "nonland card", Bolg of the North's amass, Behemoth of Vault 0's energy amount …). Ajani, Nacatl
  Pariah // Ajani, Nacatl Avenger; Ambergris, Agent of Balance; Ambergris, Agent of Tyranny; Ancestral Katana;
  Ancient Brass Dragon; Ancient Bronze Dragon; Anthropede; Armix, Filigree Thrasher; Arteeoh, Dread Scavenger;
  Atraxa's Skitterfang; Aurora Shifter; Behemoth of Vault 0; Biting-Palm Ninja; Blaster Hulk; Bolg of the North;
  Bone Rattler; Bullseye, Death Dealer; Cabal Therapist; Campsite Cuisine; Celestine Cave Witch; Chancellor of the
  Mulligan; Claim the Kingdom; Construct a Cosmic Cube; Curious Forager; Curse of the Werefox; Dáin Ironfoot; Death
  to Our Enemies; Dimension X Pizzasaur; Diregraf Horde; Dokuchi Silencer; Doom Reigns Supreme; Dutiful Replicator;
  Edgar's Awakening; Electro, Assaulting Battery; Elektra, Femme Fatale; Escape Protocol; Espers to Magicite; Etched
  Slith; Euru, Acorn Scrounger; Ezio Auditore da Firenze; Fight the _____ Fight; Filigree Racer; Foray of Orcs;
  Forum Filibuster; Gastal Blockbuster; Gilded Ambusher; Glissa's Retriever; Go-Shintai of Boundless Vigor;
  Go-Shintai of Hidden Cruelty; Goblin Girder Gang; Grim Reaper, Lethal Legionnaire; Grishnákh, Brash Instigator;
  Guide of Souls; Halana and Alena and Gisa and Geralf; Halo Forager; Hurska Sweet-Tooth; Hypothesizzle; Ill-Timed
  Explosion; Imoen, Wily Trickster; Incinerator of the Guilty; Invasion of New Phyrexia // Teferi Akosa of Zhalfir;
  Invasion of Tarkir // Defiant Thundermaw; Invasion of the Giants; Invisible Woman; Iroh, Tea Master; Isareth the
  Awakener; Kappa Tech-Wrecker; Kishla Trawlers; Kitt Kanto, Mayhem Diva; Kroxa and Kunoros; Lavabrink Floodgates;
  Leatherhead, Swamp Stalker; Leyline Tyrant; Lich's Relic; Loamcrafter Faun; Lockjaw, Slobbering Teleporter;
  Meanders Guide; Megatron, Tyrant // Megatron, Destructive Force; Memory Vampire; Merry Bards; Miasma Demon; Minsc
  & Boo, Timeless Heroes; Mohiam, Imperial Truthsayer; Mount Velus Manticore; Nihiloor; Nimble Hobbit; Numa, Joraga
  Chieftain; Old Man Willow; Overseer of Vault 76; Oyaminartok, Polar Werebear; Princess Snowfall; Quantum
  Entanglement; Ratchet, Field Medic // Ratchet, Rescue Racer; Ratonhnhaké꞉ton; Red Hulk; Regenerations Restored;
  Resplendent Marshal; Rewrite History; Richlau, Headmaster; Rodolf Duskbringer; Rose Room Treasurer; Saheeli,
  Radiant Creator; Sample Collector; Sandbender Scavengers; Savai Thundermane; Sigil of Myrkul; Slight Malfunction;
  Slumbering Walker; Solitary Study // Endless Corridor; Specter of Mortality; Speed, Young Avenger; Spellbook
  Vendor; Stensia Uprising; Stet, Draconic Proofreader; Surtland Flinger; Swashbuckler Extraordinaire; Sylvia Tilly,
  Joy of Discovery; Territorial Aetherkite; Terror of Towashi; Tester of the Tangential; The Balrog of Moria; The
  Disciple of Nissa; The Fugitive Doctor; The Motherlode, Excavator; The Rise of Sozin // Fire Lord Sozin; The Royal
  Scions; The Thing; The War Games; Throw Shade; Tiger-Tribe Hunter; Tolarian Kraken; Venom, Deadly Devourer; Vhal,
  Scholar of Elements; Vhal, Scholar of Mortality; Vhal, Scholar of Tactics; Villainous Syndication; Warren
  Torchmaster; Weapons Vendor; Wick's Patrol; Windmill Slam; Wishing Well; Wolf in _____ Clothing; Wyll of the
  Celestial Pact; Wyll of the Elder Pact; Wyll of the Fiend Pact; Yannik, Scavenging Sentinel; Yathan Roadwatcher;
  Yotia Declares War; Young Necromancer; Zoraline, Cosmos Caller.
- **Manual: "can't block" / "can't be blocked" (6)**: combat doesn't enforce them yet (CR 509.1b): Labyrinth
  Adversary; Passenger Ferry; Shriek, Treblemaker; Smoke Bomb; Taeko, the Patient Avalanche; Ty Lee, Artful Acrobat.
  (Passenger Ferry's trigger can't happen yet either: the engine has no crew. Shriek's "at the beginning of your
  first main phase" never triggers yet: engine-gaps.md.)
- **Manual: a Saga chapter (5)**: chapter abilities resolve in a manual window as a whole (CR 715.2b), so their
  reflexive never splits: Awaken the Honored Dead; Kardur's Vicious Return; Kraven's Last Hunt; The Last Ronin; The
  Restoration of Eiganjo // Architect of Restoration.
- **Manual: another trigger of the card is unparsed (2)**: Ant-Man, Colony Commander; Icewrought Sentry.
- **Manual: the reflexive refers to the parent**: a creature's power ("that creature's power", "its power": Evereth,
  Viceroy of Plunder; Heart-Piercer Manticore; Itzquinth, Firstborn of Gishath; Ziatora, the Incinerator; Halana,
  Kessig Ranger), the sacrificed creature (Tip the Scales), the trigger object (Anointer of Valor), a choice ("of
  their choice": Winter, Tormented Loner), its words (Go-Shintai of Ancient Wars ("X"); Go-Shintai of Lost Wisdom
  ("X"); Skyrider Patrol ("another"); Snaremaster Sprite ("it"); Sparktongue Dragon ("it")), a second sentence
  (Inti, Seneschal of the Sun; Spined Tyrranax), exile until it leaves (Shire Shirriff).
- **Manual: the "do" step is not tracked exactly**: pay life, energy or X (Ambulatory Edifice; Cyclops
  Superconductor; Jugan Defends the Temple // Remnant of the Rising Star; Rankle, Pitiless Trickster; Riddle Gate
  Gargoyle; Wildborn Preserver), exile a card that left or from a graveyard (Caldera Breaker; Doombot Harbinger;
  Flitting Guerrilla; Paramecia Coloniex; Ugin's Binding; Undead Butler), mill (Primal Witchstalker), surveil (Dream
  Eater), tap (The Fire Nation Drill), remove counters (Forgehammer Centurion), return from graveyard (Back for
  More), attach (Novel Nunchaku).
- **Manual, other**: two reflexives in modes (Teachings of the Kirin // Kirin-Touched Orochi), its targets not
  parsed (Invasion of New Capenna // Holy Frazzle-Cannon), a mana ability (Rubble Rouser; Shaun & Rebecca, Agents),
  a delayed trigger in the parent (U.S.S. Farragut, Bold Explorer: "when you do" is about the end-step action).

**Whose trigger it is (T-195, CR 603.2).** "You", "your turn" and "you control" always mean the trigger's
controller, never the acting or active player. `Triggered.during` ("during your turn" / "during an opponent's
turn", Suki, Courageous Rescuer; Katara, Waterbending Master) is checked against the controller's turn;
"combat damage to one of your opponents" against the controller; "whenever an opponent plays a land" against the
land's controller. A Manual trigger condition becomes a reminder only when the event may satisfy it
(engine/effects/unparsed.ts). The condition is read clause by clause (CR 603.1: "Whenever an opponent casts a spell
during your turn and when ~ dies" has two trigger events), and the reminder is silenced only when every clause is
shown not to match: a clause about another event doesn't match; one the reader can't read keeps the reminder. In a
clause about this event only explicit patterns count: the player right before the event's verb ("you cast", "an
opponent draws", "you attack", "you sacrifice"; not "you or an opponent", not "you're dealt"); "you control" / "an
opponent controls" / "you don't control" only when it follows the subject's own nouns (not after "that", "by",
"with", "of": Killian, Decisive Mentor's "enchanted by an Aura you control", Artful Looter's "another permanent you
control", Revenge of Ravens' "attacks you or a planeswalker you control"); "enters under your control"; "~" is the
source, "~ or another …" the source or the rest, "another" not the source, "enchanted / equipped creature" the
permanent the source is attached to (on a leaves event, what was attached as it left: the leaves event records it,
CR 603.10a, since the table detaches an Aura or Equipment before the event fires; a leaves event without that
record keeps a detached Aura, Equipment or Fortification as a possible host: Kaya's Ghostform); "during your turn" / "during an opponent's turn" closing the clause;
"at the beginning of your upkeep" in the controller's turn; "enters tapped"; "tap a creature for mana" (a land with counters on it keeps the reminder: it may be
earthbent, Badgermole Cub). A second
subject for the same event ("you sacrifice a permanent or a creature dies") switches the subject checks off; the
card's own name left in the text ("General Kudro", "Éomer") reads as "~". The reminder says what happened ("Check
whether this triggers (Arid Mesa of Ann left the battlefield): …"). A static that changes triggering (Torpor Orb,
Panharmonicon, Katara, the Fearless, Traveling Chocobo) affects only the triggers it can change. One that only adds
"an additional time" (CR 603.2d) leaves the trigger automated and adds a reminder for the extra copy; a trigger
that only adds mana gets its extra copies automated instead when the static certainly applies (a parsed filter that
fits as printed, Traveling Chocobo's "land or Bird you control entering": Lotus Cobra asks for two colours); any
other static (Torpor Orb: it may not trigger at all) turns the trigger into a reminder. Which triggers a static
affects: parsed ones by their filter ("an Ally you control"; an unrecorded "chosen type" counts as any type,
Roaming Throne; a permanent that "is the chosen type" or "every creature type" may have any creature type, Titan
of Littjara, Arcane Adaptation), the others by their words (whose permanents, which event, which card types or
subtypes). Card types are the printed ones: the engine has no type-changing effects, so a land animated by hand
counts as a land for these checks as for parsed triggers. Tests: `test/engine/effects/trigger-owners.test.ts` (the
owner's game, acting player in seat 0 and seat 2), `trigger-lookback.test.ts` (Kaya's Ghostform and Badgermole Cub
through submit(), the trigger's controller in seat 0 and seat 2), `trigger-matrix.test.ts` (templates x trigger controller x
event player x active player, plus guard tests with Voice of Resurgence, Kratos, Killian, Artful Looter, Titan of
Littjara, Fecund Greenshell, Revenge of Ravens, Contested Game Ball, Roaming Throne), `unparsed.test.ts` (the
clause reader), `unparsed-oracle.test.ts` (every Manual condition of the data branch against the T-196a oracle:
no "can't happen" where the oracle says it fires; needs EDH_DATA_DIR and the oracle), corpus `triggers.test.ts`
(Toph's lands against Katara, the Fearless's Allies: no manual window). Left: T-197.

## Static abilities (effects/statics.ts)

A minimal continuous-effects pass, recomputed by the engine on every reconcile and once per submit
(`AbilityRuntime.continuous` → `GameState.mods`):

- Anthems without a condition (CR 613.4c, layer 7c, also "for each"), keyword grants (layer 6): read by combat,
  SBAs (toughness) and targeting. Pumps from resolved effects ("+3/+3 until end of turn") last to the end of the
  turn they were made in (an approximation of CR 514.2 cleanup).
- Cost increases / reductions whose spell filter is card types only (Thalia; CR 601.2f), applied by the engine
  with rules.mana `applyCostModifiers` in casting and in the cast hints; self cost reductions counted over the
  battlefield (Blasphemous Act).
- "You may cast … as though they had flash" (CR 702.8a).
- Doublers: see the safety net above.

Everything else stays Manual: conditional statics ("as long as"), layers 1-5 (copy, control, text, type changes),
"can't block / can't be blocked" from other permanents, CantCast, attack taxes, additional land plays.

## Animation effects and Earthbend (T-193)

Owner playtest bug: an Earthbend ability couldn't be used: nothing turned a land into a 0/0 creature with haste
that is still a land.

- **Model** (`engine/animate.ts`, `cards.ts`): a permanent's record (`PermanentInfo.animations`) keeps the
  effects that made it a creature: card types added (layer 4, CR 613.1d), base power and toughness set (layer
  7b, 613.4b; the latest timestamp wins, 613.7), keywords gained (layer 6). `liveCharacteristics` applies them,
  and combat, SBAs (a 0/0 with no counters dies, 704.5f), targeting, the effect world, mana sources (summoning
  sickness applies to the new creature; haste removes it, 302.6, 702.10a) and leaves-the-battlefield look-back
  (it dies as a creature, 603.10a) read it. Counters and pumps still add on top (7c). It isn't a copiable value
  (707.2). The record goes with the object (400.7): bounced or blinked, it comes back a plain land. "Until end of
  turn" ones end in cleanup (514.2). `GameView.animated` reports them (public) for the table.
- **Earthbend N** (CR 701.66a): parsed as `Earthbend` with a "target land you control" slot (the targeting
  parser reads "earthbend N" as that target); "that land" afterwards is the earthbended land. The interpreter
  makes the land a 0/0 creature with haste in its world, then puts the N +1/+1 counters on it (so Hardened
  Scales and Solid Ground apply, 614.1a), and returns the animation as an engine action. The runtime animates
  the land before the counters are written to the table, logs it (701.66a) and fires `bend` (701.66b: "whenever
  you earthbend" triggers as the delayed trigger is created).
- **The delayed trigger** ("When that land dies or is put into exile, return it to the battlefield tapped under
  your control", 603.7) is an engine trigger, whatever the runtime: a `leaves` event carries the animations the
  permanent had; when it died (a creature put into a graveyard) or was exiled, a trigger for the earthbender goes
  on the stack and returns that card (still the same object in that zone, 400.7) tapped under their control,
  as a land only. Under Hushbringer-style statics it is a "check this trigger" reminder (as evoke's).
- **By hand**: the manual window's "Make it a creature" (intent `animate`): base P/T, haste, +1/+1 counters,
  until it leaves or until end of turn, and Earthbend's return. Awaken, Nissa, Animate Land and every Earthbend
  the parser leaves Manual are never blocked. In a window the player asked for it reaches only their own
  permanents (assist: `confirm`); with the rules off, their own permanents.
- **Waterbend** (CR 701.67): an activated ability's "Waterbend {N}" cost is paid by auto-pay, which may tap
  untapped artifacts and creatures you control for its generic mana (as improvise; 701.67a). With other mana in
  the same cost (701.67b) the engine pays all of it with mana and offers no taps; no card on the data branch has such
  a cost today ("{1}{U}, Waterbend {2}"). Paying it fires `bend` (701.67c).
  Waterbend as a spell's additional cost, in ward or "unless you waterbend" is by hand (engine-gaps.md).
- **Airbend** (CR 701.65a): parsed as `Airbend` (permanents and spells, "target creature or spell" too). The
  interpreter exiles them; the runtime records each exiled card in `GameState.airbended` (id → owner), and the
  owner may cast it from exile for {2} rather than its mana cost (`castSpell` with `from: "exile"`, cast hints,
  StackDetail `from: "exile"`, so "whenever you cast a spell from exile" (Appa) triggers). Fires `bend` (701.65b).
  "Whenever you waterbend, earthbend, firebend, or airbend" (Avatar Aang) parses as a `Bends` trigger.
- **Owner's deck follow-up** (Toph, the First Metalbender and the Katara bot deck): "the amount of mana spent to
  cast her" (`ManaSpent`, `PermanentInfo.manaSpent` from the payment), "experience counters you have", "+1/+1
  counters on lands you control" (`CountersAmong`; Toph, the Blind Bandit's characteristic-defining power, layer
  7a), "You get an experience counter", "Nontoken artifacts you control are lands in addition to their other types"
  (`AddTypes`, `ContinuousMods.types`, layer 4), "During your turn, ~ has hexproof" (statics with a whose-turn
  condition), "Whenever you tap a creature for mana" (a triggered mana ability: Badgermole Cub with an earthbended
  land), reflexive triggers (CR 603.12: "When you do, if …", their own targets chosen as they go on the stack:
  Earthbender Ascension's quest counters), Transform (CR 701.27a, `PermanentInfo.face`) and delayed triggers about
  their source only (CR 603.7, `GameState.delayed`: Aang, at the Crossroads), Bumi, Unleashed's extra combat in
  which only land creatures can attack (`GameState.landAttackOnly`). Tests: `test/engine/corpus/owner-deck.test.ts`.

Cards (data branch, 37 with Earthbend): fully automated Earthbend clauses on Earthbending Lesson, Badgermole Cub,
Badgermole, Toph the Blind Bandit, Bumi Unleashed, Bumi Eclectic Earthbender, Earth Village Ruffians, Earthbending
Student, Earth Kingdom General, Solid Ground, Haru, Beifong's Bounty Hunters (X = that creature's power), Dai Li
Agents (twice), Dai Li Indoctrination and Sandbenders' Storm (modes), Cracked Earth Technique, Rockalanche
(X = Forests), The Boulder (X = creatures with power 4 or greater), Earthen Ally and Ba Sing Se (activated), Toph
Hardheaded Teacher and Earth Rumble (the rest partly by hand), Earthshape, The Cave of Two Lovers and The Legend of
Kyoshi (chapters; the Island part by hand), Earthbender Ascension, Toph the First Metalbender, Avatar Kyoshi
(then untap that land), Aang at the Crossroads' back face. By hand (the manual action): Toph Greatest Earthbender
(mana spent), Toph Earthbending Master (experience counters), Bumi's Feast Lecture (twice the Foods), Bumi King of
Three Trials (modes up to X), Fatal Fissure (delayed), and the exhaust abilities (Rebellious Captives, Bitter
Work). Tests: `test/engine/corpus/earthbend.test.ts` (25 scenarios through `submit()`, real cards).

## Entering replacements (T-183a, CR 614.1c-d, 614.12)

Code: `engine/entering.ts`, called from `afterEntering` (a land played, a permanent spell resolving) and from
`kit.entering` in `effects/commit.ts` (a permanent an effect puts onto the battlefield: Nature's Lore fetching a
shockland asks for the 2 life; Farseek's "put it onto the battlefield tapped" asks nothing). The permanent's own
parsed replacements are applied as it enters, with no manual window; a prompt only for a real choice:

- **Conditions** are checked against the game as it was before the permanent entered (CR 614.12): the entering
  object is left out of the battlefield, so "two or fewer other lands" and "a basic land" never count it.
  `EntersTapped.unless` / `.when` ("If you control two or more other lands, this land enters tapped"); new
  conditions `AnyPlayerLifeAtMost`, `StartingPlayer`, `YourTurnNumberAtMost`, `All` (EffectWorld gets
  `startingPlayer` and `turnsTaken` from the turn state).
- **Prompts** (engine `effect` decisions with `entering` set; answered in `submit.ts` by `answerEntering`, not by
  the runtime; they don't keep a resolving spell waiting): `pay` for "you may pay 2 (3) life" (no prompt when the
  player's life is below the payment, CR 119.4), `choose` among matching hand cards for "you may reveal a Forest or
  Island card" (no prompt when none matches, or when "or you control a Dragon" / behold already holds, CR 701.4a),
  `modes` for "choose a color / creature type / card type / basic land type / player / opponent" (recorded in
  `PermanentInfo.chosen`, read by the interpreter as `WObject.chosen` and by mana payment as the source's
  `chosenColour`; creature types: the game's own first, then every other, CR 205.3m). Choices are asked first,
  then the tapped choice, which is skipped once the permanent entered tapped anyway.
- The permanent's **"enters" event waits** for the last answer (`EnteringMark.held`), so "enters tapped" (Amulet
  of Vigor, Tiller Engine: new `EntersBattlefield.tapped` trigger) and "enters untapped" triggers see the result.
- **Counters** ("enters [tapped] with N counters", "If ~ was kicked, it enters with …", counts and X) are put by the
  engine for every runtime, with doublers (CR 614.1c, 122.6) and the `counters` event; the effects runtime no
  longer adds them itself.
- **Other permanents' `OthersEnterTapped`** ("Creatures your opponents control enter tapped": Authority of the
  Consuls, Blind Obedience, Thalia, Heretic Cathar, Archon of Emeria, Frozen Aether; lists with `or`) tap it as
  it enters; the safety net no longer treats them as unapplied.
- What stays by hand (one "enter" manual window with just that text): a condition the reader can't judge, any
  entering line the parser left Manual, copies and control changes (as before). A face with no parsed entering
  replacement keeps the old reading (`cards.ts entersTapped` / `entersWithChoice`).

Shapes on the data branch (cards.v2.json.gz of 2026-12-16; faces; every land of each shape is played in
`test/engine/corpus/entering.test.ts`, 231 scenarios):

| Shape                                                                                                                                 | Faces (lands) | Engine                    |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------- |
| "~ enters tapped" (taplands, guildgates, Triomes)                                                                                     | 586 (475)     | tapped                    |
| check lands "unless you control a Plains or an Island" (basic land types)                                                             | 25 (25)       | condition                 |
| fast lands "two or fewer other lands"                                                                                                 | 11 (11)       | condition                 |
| slow lands "two or more other lands"                                                                                                  | 15 (15)       | condition                 |
| "If you control two or more other lands, ~ enters tapped" (creature lands)                                                            | 5 (5)         | condition                 |
| battle lands "two or more basic lands"                                                                                                | 10 (10)       | condition                 |
| "a basic land" (Ba Sing Se and the Avatar lands)                                                                                      | 5 (5)         | condition                 |
| "three or more other Islands" (and the other basic types)                                                                             | 5 (5)         | condition                 |
| "a planeswalker" (Annexes), "a legendary [green] creature", "a Mount or Vehicle", "an Equipment", "a white, blue, or black permanent" | 24 (24)       | condition                 |
| bond lands "two or more opponents"                                                                                                    | 10 (10)       | condition                 |
| "a player has 13 or less life"                                                                                                        | 10 (10)       | condition                 |
| "your opponents control eight or more lands"                                                                                          | 8 (8)         | condition                 |
| "If you were the starting player" (+ "during your first three turns"), Starting Town                                                  | 5 (5)         | condition                 |
| "unless it's your turn" / "if it's not your turn" (flash creatures)                                                                   | 2 (0)         | condition                 |
| shock lands and Zendikar Rising MDFCs "you may pay 2 (3) life"                                                                        | 26 (26)       | prompt (pay)              |
| reveal lands "you may reveal a Forest or Island card"                                                                                 | 19 (19)       | prompt (choose) or tapped |
| reveal or control / behold (Temple of the Dragon Queen, Fortified Beachhead, Theorist's Sanctum)                                      | 3 (3)         | condition, else prompt    |
| "enters tapped. As it enters, choose a color" (Thriving lands, Gates, Coldsteel Heart)                                                | 23 (22)       | tapped + prompt (modes)   |
| "As ~ enters, choose a creature type / color / player / card type / basic land type"                                                  | 122 (5)       | prompt (modes)            |
| Multiversal Passage: a basic land type, then 2 life                                                                                   | 1 (1)         | two prompts               |
| "enters tapped with N counters" (Vivid lands, depletion lands, stun counters)                                                         | 20 (10)       | tapped + counters         |
| "enters with N counters" (number, X, counts), kicked                                                                                  | 300+          | counters                  |
| "… your opponents control enter tapped" and "Creatures enter tapped"                                                                  | 13            | other permanents tapped   |

Left by hand: Temple of Khonshu ("a Dimension": no such type in the data), Desert Cenote's "choose up to two
colors from among cards in your hand", Fetching Garden ("if it was played from your hand"), Eye of Ojer Taq
(craft), "if you cast it from your hand" (Myojins), "for each color of mana spent", "for each time it was
kicked", raid / morbid / revolt counters (no turn record in the world yet), choosing a card name, a number or a
word: 333 Manual entering lines on the data branch (386 before).

## Engine hooks added (all additive)

- `types.ts`: decision kind `effect` (`EffectPrompt`), answer `{ effect: EffectAnswer }`, `StackDetail.data`,
  `GameState.runtimeData`, `GameState.mods` (`ContinuousMods`, `CostModData`).
- `runtime.ts`: optional `AbilityRuntime.answer` and `continuous`; `RuntimeKit.fire` and `pay`;
  `TriggerInstance.data`; `leaves` events carry `lki` and `batch`.
- `flow.ts`: trigger `data` carried to the stack; `applyResolution` (effect decisions keep the object resolving).
- `submit.ts`: `effect` answers and a manual window's "done" go to `runtime.answer`; continuous pass per submit.
- `core.ts`: `tbl` fires `leaves` triggers for permanents the engine moves (SBA deaths, sacrifice costs, legend
  rule …); `reconcile` runs the continuous pass.
- `actions.ts`: `payMana`; cost modifiers and flash grants in `castable`. `cards.ts` `modsOf`; `combat.ts`,
  `sba.ts`, `targets.ts` add `mods` P/T (and granted combat keywords).
- `intents.ts`: the `effect` answer; `bots/random.ts`, `bots/basic.ts`: answers to effect prompts.
- T-183a: `Decision` (effect) `entering?: EnteringMark`; `PermanentInfo.chosen`; `RuntimeKit.entering`;
  `afterEntering` returns whether the "enters" event is held; `Committed.decisions`; effect answers accept mode
  indexes up to 499 (creature types).
- Fix in `rules/effects/interpret.ts`: `PutIntoLibrary` aliased `memo.previous` with the list it was moving and
  looped forever (Sensei's Divining Top); found by the fuzz harness.

Safety: `submit` still never throws (a runtime failure falls back to a manual window; table refusals such as
token caps skip the action), prompts never name hidden cards, and library cards reach only the seat looking.

## Verification

Prompts: "look at the top N … put one of them" takes exactly that many (Dark Confidant, Impulse); a revealed card
is named in the public log (CR 701.20a); unless-pays cites CR 118.12a. Parsed cards are cached per card data
object (WeakMap).

Tests (real cards from the data branch, `fixtures/cards.json`): Lightning Bolt (player and creature),
Counterspell on the stack, Swords to Plowshares (LKI power), Wrath of God, Abrade (modal), Rampant Growth and
Cultivate (search decisions, looks), Thalia (cost tax), Rhystic Study (cast trigger, unless-pay by the caster,
then "may draw"), Blood Artist (three simultaneous deaths with look-back, trigger targets), Gray Merchant (four
players, devotion), Smothering Tithe (draw trigger, optional pay, Manual clause confirmed), Solemn Simulacrum
(ETB "may" + search), Krenko (activated, X from a count), Doubling Season (token doubling), Sol Ring (mana
ability), Glorious Anthem (combat damage with the anthem).

**Fuzz with the runtime** (`EFFECTS_FUZZ=30`, 30 seeded 4-player games of the four real decks, 40-turn cap,
2026-12-15): every engine invariant held after each of 20 523 steps; no deadlock, no engine error, 0 refusals.
5 821 spells and abilities resolved: **2 161 automated (37.1%)**, 3 660 opened a manual window (62.9%; after the review's safety net, which sends more events to the players rather than risk a wrong result) —
mostly unparsed or partial cards and abilities the engine already left to players (Equip-like costs, mana
abilities with unusual costs on the stack). The default `pnpm test` run plays 4 games.
