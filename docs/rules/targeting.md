# Targeting (T-165)

Module: `packages/core/src/rules/targeting/` · tests: `packages/core/test/rules/targeting/`.
Pure TypeScript, no DOM or network, deterministic; every spec and result is plain JSON.

## What it does

1. **Parser** — oracle text → `TargetSpec[]` per ability (`parseOracleTargets`, `parseCardTargets`).
   - Splits a face into abilities: spell text, activated (cost before the colon, CR 602.1a), triggered
     (When/Whenever/At, CR 603.1), keyword abilities, and quoted abilities granted to other objects.
   - Modes (CR 700.2): "Choose one/two/one or both/one or more/up to N/any number —", the commander
     "you may choose both instead" upgrade (`conditionalMax`), "same mode more than once", spree (`+ {1} —`).
   - Reflexive triggers ("When you do, …", CR 603.12) mark their targets `reflexive`.
   - Keyword targets rebuilt from the rules (reminder text is stripped): Enchant on Aura spells (CR 303.4a),
     Equip incl. "Equip legendary creature"/"Equip Knight" (702.6a, can't equip itself 301.5c), Fortify (702.67a),
     Reconfigure (702.151a), Bestow (702.103), Backup (702.165a), Modular (702.43a), Scavenge (702.97a),
     Soulshift (702.46a), Mutate (702.140a), Provoke (702.39a). Overload sets `overload` (702.96b: no targets when overloaded).
   - Each spec: `min`/`max` ("up to two", "any number of", "one or two", "X target" → `variable`), `options`
     (or-alternatives: permanent / player / spell / ability / card-in-zone, each with an `ObjectFilter`),
     `excludeSource` ("another target creature"), `distinctFrom` ("another target" / "other target" after an
     earlier target), `divided` (CR 601.2d), `fromEnchant`, `differentControllers`, `sameOwner`.
   - "any target" = creature, player, planeswalker, battle (CR 115.4). "each opponent" is recorded in
     `affects`, not as a target (CR 115.10a). "becomes the target of", "spells that target", "new targets for
     the copy", "target of" are not targets.
   - Filters: card types, non-types, subtypes (also "non-Human", "Shaman, Warlock, or Wizard creature"),
     supertypes (legendary, basic, nonbasic), colours (red, nonblack, "red or green", colorless, multicolored,
     monocolored, "one or more colors"), power/toughness/mana value with N or X ("4 or greater", "X or less",
     "less than or equal to N", exact), keywords ("with flying", "without flying"), tapped/untapped, attacking,
     blocking, "attacking or blocking", unblocked, "attacking you", face-down, token/nontoken, commander,
     historic (700.6), counters ("with a +1/+1 counter on it"), "of the chosen type/color", "with a single
     target", "that was dealt damage this turn", "that entered this turn", controller ("you control", "you
     don't control", "an opponent controls", "defending player controls", "that player controls" → the earlier
     player target or the trigger's player, "target player controls"), owner, zones for cards ("from your
     graveyard", "in a graveyard", "an opponent's graveyard", "graveyards", "a single graveyard", "target
     player's graveyard", exile, command zone). "permanent card/spell" = not instant/sorcery.
   - **Unparsed is explicit:** anything not understood goes to `unparsed` (phrase, reason, template) and the
     ability's status is "unparsed"; `needsManualTargets(ability)` tells the engine to show "resolve manually".
     A condition after "if" ("Destroy target creature if it has mana value 2 or less") is a resolution check,
     not a targeting restriction, so it parses.

2. **Legality** — `isLegalTarget(spec, candidate, context, {phase})` returns `{legal}` or
   `{legal:false, reason, rule, detail}` (rule is the CR number, for the UI). Enforced:
   kind and zone (115.2: only permanents unless the text says otherwise; command-zone commanders and graveyard
   cards are not permanents), the filter, phased out (702.26b), a spell/ability can't target itself (115.5),
   "another" (not the source), hexproof (702.11b permanents, 702.11c players), hexproof from a quality
   (702.11d), shroud (702.18a), protection incl. "from everything", types and subtypes, "and from" (702.16b,
   702.16g, 702.16j), "can't be the target of [nongreen] spells or abilities [from nongreen sources] [your
opponents control]" (101.2), changeling (702.73a), players who left the game (800.4a). While choosing
   (601.2c): one "target" word can't pick the same object twice, different words may; "another target" must
   differ; "controlled by different players"; "from a single graveyard". Abilities of cards in graveyards or
   spells on the stack don't protect them (113.6).
   Multiplayer: opponents are every other player in free-for-all, other teams in team games (102.3);
   "you don't control" ≠ "an opponent controls" with teams; "defending player" and "attacking you" use
   `AttackInfo` (506.2, 508.1b), so a creature attacking your planeswalker is not "attacking you".
3. **Highlighting** — `legalTargets(spec, view, ctx)` → `TargetRef[]` of every legal player/object.
4. **Castability** — `canChooseTargets(specs, view, ctx)` (601.2c; triggers without targets are removed,
   603.3d) with distinctness, `legalModes(ability, view, ctx)` (700.2a), `targetCount(spec, {x})`,
   `targetsForModes(ability, modes)`.
5. **Ward** — `wardTriggers(chosen, view, ctx)` → `WardTrigger[]` (permanent, controller, payer, what it
   counters, cost: mana / life / discard / other text); only opponents' spells and abilities trigger it, one
   trigger per ward instance, once per permanent per spell. `resolveWard(trigger, paid)` → counter or not (702.21a).
6. **Resolution** — `checkTargetsOnResolution(specs, chosen, view, ctx)` (608.2b): illegal targets are dropped,
   the spell/ability doesn't resolve only if _every_ chosen target is illegal; a target that changed zones is a
   new object (400.7, by `zcc` or absence); zero chosen targets never fizzles.
7. **Protection DEBT** for other modules: `isDamagePrevented` (702.16e), `canAttachTo` (702.16c/d),
   `canBlockAttacker` (702.16f); targeting is (2). `targetingProfile(abilities)` exposes hexproof, shroud,
   protections, ward costs, restrictions and keywords from ability lines; lines that grant abilities to other
   objects ("Creatures you control have hexproof") are ignored.
8. **Adapter** — `targetObjectFromCard(card, {id, zone, owner, controller})` builds a view from `CompactCard`.

## Review fixes (second commit)

- **For each opponent/player** ("for each opponent, ... up to one target X that player controls": Grasp of
  Fate, Blatant Thievery, Mass Mutiny, ...): the spec has `perPlayer` and "that player" is `{rel: "perPlayer"}`;
  `expandPerPlayer(specs, controller, players)` makes one spec per player (`t0@B`) with the controller fixed.
  `canChooseTargets` and `checkTargetsOnResolution` expand on their own; chosen targets use the expanded ids.
- **Kicker/bargain/gift targets** (CR 601.2c): targets in "If this spell was kicked, ..." carry
  `condition: {cost, paid: true}`; with "instead" the earlier targets get `paid: false` (Bloodchief's Thirst,
  Fight with Fire). `targetsWhenPaid(specs, {kicked, bargained, gift})` keeps the ones that exist. Multikicker
  "another target for each time this spell was kicked" (Comet Storm) is `variable: "kicks"` (context.kicked).
- **Profiles read the whole line:** ward costs with commas (`{kind: "multiple"}`, discard with `what`),
  "from A, B, and C" lists, "hexproof from activated and triggered abilities", protection from noun phrases
  (non-Spirit creatures, God creatures, legendary creatures, snow), "mana value N or greater/less", "spells",
  ability words before keywords. A quality or "can't be the target" line not understood **fails safe**: the
  target is illegal with reason `"unparsed"` (resolve manually) and the text is in `profile.unparsed`.
- **Repeated modes** (CR 700.2d): `targetsForModes(ability, [1, 1, 0])` gives the second pick its own ids
  (`t1#2`), so the same object may be chosen for both.
- Short names: the parser and "X can't be the target" lines accept the name before the first comma and, for
  legendary cards, the first word.

## Inputs the engine provides

`TargetObject` (id, zcc, zone, owner, controller, name, types, subtypes, supertypes, colours, manaValue,
power/toughness, ability lines, stackKind, tapped, attacking: AttackInfo, blocking, blocked, token, faceDown,
phasedOut, isCommander, counters, targetCount, dealtDamageThisTurn, enteredThisTurn), `TargetPlayer` (id,
ability lines, left, team), `TargetContext` (source characteristics and controller, defendingPlayer,
contextPlayer, chosenType, chosenColour, x, chosen so far). Abilities are text lines so the engine passes
current, granted abilities (e.g. "Hexproof" from Swiftfoot Boots) without a separate format.

## Deliberately manual / known gaps

- Comparisons with other objects: "with power less than ~'s power", "with lesser mana value", "with the
  greatest power", "that share a creature type", "with total mana value X or less", "with the same name".
- Stack references: "target spell that targets you / a permanent you control", "spell that wasn't cast from
  its owner's hand", "with {X} in its mana cost"; history: "that dealt damage to you this turn", "that
  attacked this turn", "that was put there from anywhere this turn".
- Linked cards: "card exiled with ~"; "of an opponent's choice"; either-or keywords ("with trample or haste");
  "power or toughness 1 or less"; "non-outlaw"; one-word "worthy"-style custom adjectives.
- "Protection from the chosen player/colour" and "protection from each of your opponents" (True-Name Nemesis):
  qualities that need a choice are not read from text — the engine can pass e.g. "Protection from red" once chosen.
- Legendary names without a comma ("Rosie Cotton of South Lane" → "Rosie Cotton") are not shortened to "~".
- Changing targets (115.7, Redirect/Deflecting Swat) and copying with new targets are engine work; this module
  only answers whether a new choice would be legal.
- `canChooseTargets` gives up optimistically after 50 000 search steps (never seen on real boards).

## Coverage on real cards

`EDH_DATA_DIR=<dir with cards.json(.gz) from origin/data> pnpm --filter @edh-lab/core exec vitest run test/rules/targeting/coverage`
(skipped without the data). Commander-legal cards whose oracle text (no reminder text) says "target",
data snapshot of 2026-12-15:

| set            |  cards | every target parsed |
| -------------- | -----: | ------------------: |
| all            | 12 320 |              96.6 % |
| EDHREC top 100 |    100 |               100 % |
| top 1 000      |  1 000 |              97.6 % |
| top 5 000      |  5 000 |              96.4 % |

The test fails if the top-1000 rate drops under 90 % or the overall rate under 80 %.

### Top unparsed templates (follow-up)

| count | template                                                               | example                   |
| ----: | ---------------------------------------------------------------------- | ------------------------- |
|    12 | target creature with power less than ~'s power                         | Unliving Psychopath       |
|     7 | up to one target creature card … (exiled with / other qualifier)       | Espers to Magicite        |
|     7 | target creature card with mana value less than or equal to …           | Sandbender Scavengers     |
|     7 | up to one target creature that … (history)                             | Huntmaster of the Fells   |
|     6 | target creature of an opponent's choice                                | Volcanic Offering         |
|     6 | target instant or sorcery card with mana value less than or equal to … | Dreadhorde Arcanist       |
|     6 | any number of target creature cards with total mana value …            | Agadeem's Awakening       |
|     5 | two target creatures controlled by the same player                     | Retribution               |
|     5 | target creature blocking or blocked by ~                               | Cromat                    |
|     5 | target spell or ability that targets …                                 | Silver Wyvern             |
|     4 | target creature blocking it                                            | Urborg Panther            |
|     4 | target instant or sorcery spell that targets …                         | Psychic Rebuttal          |
|     4 | target creature an opponent controls with greater power                | The Master, Mesmerist     |
|     4 | target nonland permanent an opponent controls that shares a colour …   | Argentum Masticore        |
|     4 | target creature that dealt damage to you this turn                     | Otherworldly Escort       |
|     3 | target card named ~                                                    | Ozox, the Clattering King |
|     3 | two target creature cards that share a creature type                   | Return from Extinction    |
|     3 | target card in a graveyard other than a basic land card                | Surgical Extraction       |

## Public API (from `rules/targeting/index.ts`)

Parse: `parseOracleTargets`, `parseCardTargets`, `allTargetSpecs`, `targetsForModes`, `needsManualTargets`,
`normaliseNames`, `ANY_TARGET`. Legality: `isLegalTarget`, `legalTargets`, `canChooseTargets`, `legalModes`,
`targetCount`, `filterMismatch`, `playerMatches`, `isOpponent`. Resolution and ward:
`checkTargetsOnResolution`, `wardTriggers`, `resolveWard`. Protection and profiles: `targetingProfile`,
`hasProtectionFrom`, `sourceHasQuality`, `restrictionForbids`, `isDamagePrevented`, `canAttachTo`,
`canBlockAttacker`. Adapter: `targetObjectFromCard`. Types: `TargetSpec`, `TargetOption`, `ObjectFilter`,
`PlayerRef`, `ParsedAbility`, `ParsedTargets`, `ParsedCardTargets`, `TargetObject`, `TargetPlayer`,
`GameView`, `TargetContext`, `TargetSource`, `TargetRef`, `TargetCheck`, `WardTrigger`, `WardCost`, …
