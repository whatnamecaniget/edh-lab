/**
 * Typed abilities parsed from oracle text (T-166). Everything here is plain JSON: abilities travel over the
 * relay and live in IndexedDB. A clause the parser does not understand becomes `{ kind: "Manual", text }`
 * and the ability is marked `partial`, so an engine resolves what it understands and asks a human for the rest.
 */

/** Card types (CR 205.2a), plus "Permanent" never appears here: a permanent is a battlefield object. */
export type CardType =
  | "Artifact"
  | "Battle"
  | "Creature"
  | "Enchantment"
  | "Instant"
  | "Kindred"
  | "Land"
  | "Planeswalker"
  | "Sorcery";

export type Zone = "battlefield" | "graveyard" | "hand" | "library" | "stack" | "exile" | "command";

export interface Compare {
  readonly op: "<=" | ">=" | "==";
  readonly value: number | "X";
}

/**
 * A description of objects ("nonland permanent an opponent controls", "creature card from your graveyard").
 * Every listed field must hold; list fields are as documented. `text` is the source phrase, for display.
 */
export interface Filter {
  readonly zone: Zone;
  /** Every one of these card types. */
  readonly types?: readonly CardType[];
  /** At least one of these card types ("artifact or enchantment"). */
  readonly anyTypes?: readonly CardType[];
  /** None of these card types ("nonland"). */
  readonly notTypes?: readonly CardType[];
  /** At least one of these subtypes ("Elf or Goblin"). */
  readonly subtypes?: readonly string[];
  readonly notSubtypes?: readonly string[];
  /** Every one of these supertypes ("legendary", "basic", "snow"). */
  readonly supertypes?: readonly string[];
  readonly notSupertypes?: readonly string[];
  /** At least one of these colours, WUBRG letters. */
  readonly colours?: string;
  /** None of these colours ("nonblack"). */
  readonly notColours?: string;
  readonly colourless?: boolean;
  readonly multicoloured?: boolean;
  readonly controller?: "you" | "opponent" | "notYou";
  /** Whose graveyard / hand / library ("from your graveyard" → you). */
  readonly owner?: "you" | "opponent" | "any";
  /** "another" / "other": not the source object. */
  readonly other?: boolean;
  readonly token?: boolean;
  readonly tapped?: boolean;
  readonly combat?: "attacking" | "blocking" | "attackingOrBlocking";
  /** Is (or is not) your commander (CR 903.3). */
  readonly commander?: boolean;
  readonly mv?: Compare;
  readonly power?: Compare;
  readonly toughness?: Compare;
  readonly withKeyword?: string;
  readonly withoutKeyword?: string;
  /** Has a counter of this kind on it ("with a +1/+1 counter on it"). */
  readonly withCounter?: string;
  /**
   * "of the chosen type": has the creature type (or card type) chosen as the source entered, read from the
   * source's `chosen` record (a changeling has every creature type, CR 702.73a).
   */
  readonly chosenType?: boolean;
  /** "of the chosen color": has the colour chosen as the source entered. */
  readonly chosenColour?: boolean;
  /** CR 700.6: "historic" (an artifact, a legendary or a Saga). */
  readonly historic?: boolean;
  readonly text: string;
}

/** What a target may be (CR 115.1). `players` set: players may be chosen too ("any target", CR 115.4). */
export interface TargetSpec {
  readonly filter?: Filter;
  readonly players?: "any" | "opponent";
}

/**
 * A reference to objects and/or players. Targets carry a slot: the engine asks for targets per slot when the
 * spell or ability is put on the stack (CR 601.2c, 602.2b, 603.3d) and passes them back by slot.
 */
export type Ref =
  | { readonly kind: "Self" }
  | { readonly kind: "You" }
  | {
      readonly kind: "Target";
      readonly slot: number;
      readonly min: number;
      readonly max: number;
      readonly spec: TargetSpec;
      readonly text: string;
    }
  /** Every object matching the filter as the effect resolves ("each creature", "all lands"). */
  | { readonly kind: "All"; readonly filter: Filter }
  /** Players chosen by role, not targeted (CR 115.10). */
  | { readonly kind: "Players"; readonly who: "each" | "opponents" | "others" }
  /** The object the trigger event was about ("it" in "Whenever a creature you control dies, …"). */
  | { readonly kind: "TriggerObject" }
  /** The player the trigger event was about ("that player"). */
  | { readonly kind: "TriggerPlayer" }
  | { readonly kind: "ControllerOf"; readonly of: Ref }
  | { readonly kind: "OwnerOf"; readonly of: Ref }
  /** The player the source is attacking (CR 506.2), for attack triggers. */
  | { readonly kind: "DefendingPlayer" }
  /** The permanent this Aura/Equipment is attached to ("enchanted creature", "equipped creature"). */
  | { readonly kind: "Attached" }
  /** The objects an earlier step of the same ability created or moved ("it" after "create", "them"). */
  | { readonly kind: "Previous" }
  | { readonly kind: "Union"; readonly refs: readonly Ref[] }
  /**
   * Objects chosen as the effect resolves, not targeted (CR 115.10): "sacrifice a creature", "return a land
   * you control to its owner's hand". The acting player chooses `count` objects matching the filter.
   */
  | { readonly kind: "Choose"; readonly filter: Filter; readonly count: Amount; readonly upTo?: boolean }
  /** All cards in a player's zone: "target player's graveyard", "each opponent's graveyard". */
  | { readonly kind: "ZoneOf"; readonly zone: "graveyard" | "hand" | "library"; readonly player: Ref }
  /** Concrete objects, filled in by an engine or by the interpreter after a choice. */
  | { readonly kind: "ObjectIds"; readonly ids: readonly string[] }
  /** A concrete player. */
  | { readonly kind: "PlayerId"; readonly id: string }
  /** The top \`count\` cards of a player's library ("exile the top card of your library"). */
  | { readonly kind: "TopOfLibrary"; readonly player: Ref; readonly count: Amount };

/** A number in effect text. */
export type Amount =
  | number
  | { readonly kind: "X" }
  /** "equal to the number of creatures you control" */
  | { readonly kind: "Count"; readonly filter: Filter }
  | { readonly kind: "PowerOf"; readonly of: Ref }
  | { readonly kind: "ToughnessOf"; readonly of: Ref }
  | { readonly kind: "ManaValueOf"; readonly of: Ref }
  /** "that much" / "the life lost this way" / "the damage dealt this way": the result of the previous step. */
  | { readonly kind: "PreviousResult" }
  /** CR 700.5: devotion to the given colours. */
  | { readonly kind: "Devotion"; readonly colours: string }
  /** "the greatest power among creatures you control" (0 when there are none). */
  | { readonly kind: "GreatestPower"; readonly filter: Filter }
  /** "the total power of creatures you control" / "the total mana value of artifacts you control". */
  | { readonly kind: "Total"; readonly stat: "power" | "manaValue"; readonly filter: Filter }
  /** "the number of +1/+1 counters on ~"; with `You`: "the number of experience counters you have" (T-193). */
  | { readonly kind: "CountersOn"; readonly what: Ref; readonly counter: string }
  /** T-193: "the number of +1/+1 counters on lands you control": the counters on every object matching. */
  | { readonly kind: "CountersAmong"; readonly filter: Filter; readonly counter: string }
  /** T-193, CR 601.2h: "the amount of mana spent to cast her" (the source's `WObject.manaSpent`, the engine sets it). */
  | { readonly kind: "ManaSpent" }
  /**
   * "the sacrificed creature's power": a characteristic of the object sacrificed to pay the cost, from its last
   * known information (CR 608.2h) in `EffectContext.paidLki`.
   */
  | { readonly kind: "Sacrificed"; readonly stat: "power" | "toughness" | "manaValue" };

export interface TokenSpec {
  /** Token name (CR 111.4: the subtypes plus "Token" if none given; predefined tokens keep their name). */
  readonly name: string;
  readonly power?: number | "X";
  readonly toughness?: number | "X";
  readonly colours: string;
  readonly types: readonly CardType[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly string[];
  readonly keywords: readonly string[];
  /** Rules text the token has (quoted abilities, or the predefined token's ability, CR 111.10). */
  readonly abilities: readonly string[];
}

export type ManaProduction =
  /** Exactly these symbols, e.g. "{C}{C}" or "{G}". */
  | { readonly kind: "Fixed"; readonly symbols: string; readonly times?: Amount }
  /** One of the listed symbols, chosen ("{R} or {G}"). */
  | { readonly kind: "OneOf"; readonly options: readonly string[]; readonly count: number }
  /** `count` mana in any one colour (`sameColour`) or any combination of colours. */
  | { readonly kind: "AnyColour"; readonly count: Amount; readonly sameColour: boolean }
  /** CR 903.4f: a colour in your commander's colour identity; none → no mana. */
  | { readonly kind: "CommanderIdentity"; readonly count: number }
  /**
   * `count` mana of the colour chosen as the source entered ("Add one mana of the chosen color", Coldsteel
   * Heart). `plus`: or that fixed symbol instead ("Add {U} or one mana of the chosen color", Thriving lands).
   */
  | { readonly kind: "ChosenColour"; readonly count: number; readonly plus?: string };

export type Condition =
  /** "you control a Forest", "you control two or more other lands", "you control no creatures". */
  | { readonly kind: "YouControl"; readonly filter: Filter; readonly count: Compare }
  /** "you have two or more opponents" (CR 800.4a: players who have left are not opponents). */
  | { readonly kind: "OpponentsAtLeast"; readonly value: number }
  | { readonly kind: "YourTurn" }
  | { readonly kind: "NotYourTurn" }
  /** CR 702.33: the spell was kicked. */
  | { readonly kind: "Kicked" }
  /** "~ is tapped" / "~ is untapped" (Mana Vault, Howling Mine). */
  | { readonly kind: "SelfTapped"; readonly tapped: boolean }
  /** T-183b: "if ~ has counters on it" / "if it had counters on it" (the object that left, CR 603.10a, 122.8). */
  | { readonly kind: "HasCounters"; readonly of: "Self" | "TriggerLki" }
  /** T-183b: "if ~ is in the command zone or on the battlefield" (eminence, CR 903.3): where the source is. */
  | { readonly kind: "SelfInZones"; readonly zones: readonly ("command" | "battlefield")[] }
  /** "If it's a land card, …" after a reveal: the revealed object matches the filter. */
  | { readonly kind: "ItMatches"; readonly filter: Filter }
  /** CR 726: "you're the monarch". */
  | { readonly kind: "YouAreMonarch" }
  /** "If you do, …" after a step that may not happen (a sacrifice, a discard): the previous step was performed (CR 118.12). */
  | { readonly kind: "DidPrevious" }
  | { readonly kind: "LifeAtLeast"; readonly value: number }
  /** "there are seven or more cards in your graveyard"; `filter`: "you have four or more creature cards in your graveyard". */
  | { readonly kind: "CardsInGraveyardAtLeast"; readonly value: number; readonly filter?: Filter }
  /**
   * Something that happened this turn, read from `EffectWorld.turn` (the engine keeps it): life you gained
   * ("you gained 3 or more life this turn"), whether you attacked, whether a creature died, whether you created
   * a token. `atLeast` is the minimum (1 for "you gained life this turn").
   */
  | {
      readonly kind: "ThisTurn";
      readonly what: "lifeGained" | "attacked" | "creatureDied" | "tokenCreated";
      readonly atLeast: number;
    }
  /** "an opponent controls more lands than you" (Land Tax). */
  | { readonly kind: "OpponentMoreLands" }
  /** CR 702.131c: "you have the city's blessing" (a player designation the engine keeps). */
  | { readonly kind: "CityBlessing" }
  /** "it's the first combat phase of the turn" (CR 506.1, extra combats). Read from `EffectWorld.turn`. */
  | { readonly kind: "FirstCombatPhase" }
  /** "if it was a creature" in a leaves-the-battlefield trigger: the source's last known types (CR 603.10a). */
  | { readonly kind: "SourceWas"; readonly type: CardType }
  /** CR 702.174 (gift): "the gift was promised" (`promised`) or "wasn't promised", from `EffectContext.giftPromised`. */
  | { readonly kind: "GiftPromised"; readonly promised: boolean }
  /** "your opponents control eight or more lands": counted over all opponents together. */
  | { readonly kind: "OpponentsControlAtLeast"; readonly filter: Filter; readonly value: number }
  /** "you have seven or more cards in your hand" (threshold-style hand size). */
  | { readonly kind: "HandSizeAtLeast"; readonly value: number }
  /** "~ has ten or more +1/+1 counters on it" (counters on the source). */
  | { readonly kind: "SelfCountersAtLeast"; readonly counter: string; readonly value: number }
  /** "X is 5 or more": the announced X (CR 107.3). */
  | { readonly kind: "XAtLeast"; readonly value: number }
  /** "there are four or more card types among cards in your graveyard" (delirium, CR 207.2c). */
  | { readonly kind: "CardTypesInGraveyardAtLeast"; readonly value: number }
  /** T-183a: "a player has 13 or less life" (any player still in the game, you included; CR 800.4a). */
  | { readonly kind: "AnyPlayerLifeAtMost"; readonly value: number }
  /** T-183a, CR 103.1: "you were the starting player" (read from `EffectWorld.startingPlayer`). */
  | { readonly kind: "StartingPlayer" }
  /**
   * T-183a: "it's your first, second, or third turn of the game": it's your turn and you have taken at most
   * `value` turns, this one included (read from `EffectWorld.turnsTaken`).
   */
  | { readonly kind: "YourTurnNumberAtMost"; readonly value: number }
  /** T-183a: every condition holds ("during your first three turns of the game … if you were the starting player"). */
  | { readonly kind: "All"; readonly all: readonly Condition[] }
  | { readonly kind: "Manual"; readonly text: string };

/** One part of a cost other than mana, tap and loyalty (CR 118, 602.1). */
export type CostPart =
  | { readonly kind: "Sacrifice"; readonly what: Ref }
  | { readonly kind: "PayLife"; readonly amount: Amount }
  | { readonly kind: "Discard"; readonly count: number; readonly filter?: Filter; readonly random?: boolean }
  /** Discard this card (channel, cycling-like costs paid from hand). */
  | { readonly kind: "DiscardSelf" }
  | { readonly kind: "Exile"; readonly what: Ref }
  | { readonly kind: "RemoveCounters"; readonly counter: string; readonly amount: Amount; readonly from: Ref }
  | { readonly kind: "AddCounters"; readonly counter: string; readonly amount: number; readonly to: Ref }
  | { readonly kind: "TapUntapped"; readonly filter: Filter; readonly count: number }
  | { readonly kind: "ReturnToHand"; readonly what: Ref }
  /** T-193, CR 701.67a: "Waterbend {N}": pay the mana; artifacts and creatures may be tapped for its generic mana. */
  | { readonly kind: "Waterbend"; readonly mana: string }
  | { readonly kind: "Manual"; readonly text: string };

export interface Cost {
  /** Mana symbols, e.g. "{2}{G}"; "" when none. */
  readonly mana: string;
  /** {T} (CR 107.5). */
  readonly tap: boolean;
  /** {Q} (CR 107.6). */
  readonly untap: boolean;
  /** Loyalty change of a planeswalker ability (CR 606.4). */
  readonly loyalty?: number | "X" | "-X";
  readonly parts: readonly CostPart[];
  readonly text: string;
}

export type Duration = "EndOfTurn" | "Permanent" | "UntilYourNextTurn";

/**
 * CR 707.9b: exceptions to a copy effect, which become part of the copiable values: "except it isn't legendary",
 * "except it has haste", "except it's an artifact in addition to its other types".
 */
export interface CopyExcept {
  readonly nonLegendary?: boolean;
  readonly addTypes?: readonly CardType[];
  readonly addSubtypes?: readonly string[];
  readonly keywords?: readonly string[];
}

export type Effect =
  | {
      readonly kind: "DealDamage";
      readonly source: Ref;
      readonly amount: Amount;
      readonly to: Ref;
      readonly divided?: boolean;
    }
  | { readonly kind: "Draw"; readonly player: Ref; readonly amount: Amount }
  | {
      readonly kind: "Discard";
      readonly player: Ref;
      readonly amount: Amount;
      /** chosen by the discarding player, at random (CR 701.9b), or the whole hand */
      readonly mode: "choice" | "random" | "hand";
      readonly filter?: Filter;
    }
  | { readonly kind: "GainLife"; readonly player: Ref; readonly amount: Amount }
  | { readonly kind: "LoseLife"; readonly player: Ref; readonly amount: Amount }
  | { readonly kind: "Destroy"; readonly what: Ref; readonly noRegenerate?: boolean }
  /**
   * `until` SourceLeaves: "exile … until ~ leaves the battlefield" (CR 610.3): the interpreter exiles and returns
   * the effect as an action with the exiled ids (`ObjectIds`); the engine returns them when the source leaves.
   */
  | { readonly kind: "Exile"; readonly what: Ref; readonly until?: "SourceLeaves" }
  /** Return to the owner's hand (CR 400.7). */
  | { readonly kind: "Bounce"; readonly what: Ref }
  | { readonly kind: "PutIntoLibrary"; readonly what: Ref; readonly position: "top" | "bottom" | "shuffle" }
  | {
      readonly kind: "Sacrifice";
      readonly player: Ref;
      /** A fixed object (`Self`, "it"), or `Choose`: the player picks objects they control (CR 701.21a). */
      readonly what: Ref;
    }
  | { readonly kind: "Counter"; readonly what: Ref }
  | {
      readonly kind: "CreateToken";
      readonly controller: Ref;
      readonly count: Amount;
      readonly token: TokenSpec;
      readonly tapped?: boolean;
      readonly attacking?: boolean;
    }
  | { readonly kind: "AddCounters"; readonly what: Ref; readonly counter: string; readonly amount: Amount }
  /**
   * T-183b: "move all counters from ~ onto target creature" (\`Self\`: CR 122.5, removed from the source) and "put
   * those counters on ~" after "if it had counters on it" (\`TriggerLki\`: the object that left, CR 122.8: the
   * same number of each kind is put, nothing is removed).
   */
  | { readonly kind: "MoveCounters"; readonly from: "Self" | "TriggerLki"; readonly to: Ref }
  | {
      readonly kind: "RemoveCounters";
      readonly what: Ref;
      readonly counter: string;
      readonly amount: Amount | "all";
    }
  | {
      readonly kind: "Pump";
      readonly what: Ref;
      readonly power: Amount;
      readonly toughness: Amount;
      /** Negative values: "gets -2/-2" has power -2. Amount objects are added (or subtracted when `negative`). */
      readonly negative?: boolean;
      readonly keywords: readonly string[];
      readonly duration: Duration;
    }
  | { readonly kind: "Tap"; readonly what: Ref }
  | { readonly kind: "Untap"; readonly what: Ref }
  | { readonly kind: "Scry"; readonly player: Ref; readonly amount: Amount }
  | { readonly kind: "Surveil"; readonly player: Ref; readonly amount: Amount }
  | { readonly kind: "Mill"; readonly player: Ref; readonly amount: Amount }
  | {
      readonly kind: "SearchLibrary";
      readonly player: Ref;
      readonly filter: Filter;
      readonly count: Amount;
      /** "up to" is implicit: a search may fail to find (CR 701.23b). */
      /** "split": one onto the battlefield tapped, the rest into your hand (Cultivate, Kodama's Reach). */
      readonly to: "hand" | "battlefield" | "top" | "graveyard" | "split";
      readonly tapped: boolean;
      readonly reveal: boolean;
      readonly shuffle: boolean;
    }
  /** Look at the top N, take some, put the rest somewhere (an "impulse"/"dig"; decision for the player). */
  | {
      readonly kind: "Dig";
      readonly player: Ref;
      readonly look: Amount;
      readonly take: Amount;
      readonly takeFilter?: Filter;
      readonly to: "hand" | "battlefield";
      /** Taken cards enter tapped (only with \`to\` battlefield). */
      readonly tapped?: boolean;
      readonly rest: "bottom" | "graveyard" | "top";
      readonly reveal: boolean;
      /** "up to N" / "you may": taking is optional. */
      readonly upTo: boolean;
    }
  | {
      readonly kind: "ReturnFromGraveyard";
      readonly what: Ref;
      readonly to: "hand" | "battlefield";
      readonly tapped?: boolean;
      readonly underYourControl?: boolean;
      /** "It's an enchantment. (It's not a creature.)": its card types on the battlefield (layer 4, CR 613.1d). */
      readonly types?: readonly CardType[];
    }
  /** Put cards from a hand onto the battlefield ("You may put a land card from your hand onto the battlefield"). */
  | {
      readonly kind: "PutOntoBattlefield";
      readonly player: Ref;
      readonly filter: Filter;
      readonly count: Amount;
      readonly tapped: boolean;
    }
  /** Pay a cost as part of resolving ("you may pay {2}. If you do, …"). */
  | { readonly kind: "Pay"; readonly player: Ref; readonly cost: Cost }
  /**
   * "Spend this mana only to cast a creature spell": the spells this mana may pay for (CR 106.6).
   * `uncounterable`: "…, and that spell can't be countered" (Cavern of Souls): a spell this mana pays for
   * can't be countered (CR 101.2). The engine's mana pool tracks both.
   */
  | {
      readonly kind: "AddMana";
      readonly mana: ManaProduction;
      readonly spendOnly?: Filter;
      /** "… or activate abilities of artifacts": the sources whose activated abilities this mana may pay for. */
      readonly spendOnlyAbilities?: Filter;
      readonly uncounterable?: boolean;
      /** Who adds the mana ("its controller adds an additional {G}", Wild Growth); default the controller. */
      readonly player?: Ref;
    }
  /**
   * A delayed triggered ability (CR 603.7): "Exile it at the beginning of the next end step." The engine
   * schedules \`effect\` for the next \`step\` (of \`whose\` turn).
   */
  | {
      readonly kind: "Delayed";
      readonly step: Step;
      readonly whose: "next" | "yourNext";
      readonly effect: Effect;
    }
  /** A reflexive triggered ability (CR 603.12): "When you do, …" after an optional action. */
  | { readonly kind: "Reflexive"; readonly effect: Effect }
  | {
      readonly kind: "GainControl";
      readonly what: Ref;
      readonly duration: Duration;
      readonly untap?: boolean;
      readonly haste?: boolean;
    }
  | {
      readonly kind: "Copy";
      readonly what: Ref;
      readonly object: "Spell" | "Permanent";
      readonly newTargets: boolean;
      /** For a token copy: the "except …" changes to the copiable values (CR 707.9b). */
      readonly except?: CopyExcept;
    }
  /** CR 701.14a: each deals damage equal to its power to the other. */
  | { readonly kind: "Fight"; readonly a: Ref; readonly b: Ref }
  /** CR 701.34a */
  | { readonly kind: "Proliferate" }
  /** CR 701.15a: goad. */
  | { readonly kind: "Goad"; readonly what: Ref }
  | { readonly kind: "Shuffle"; readonly player: Ref }
  /** Reveal (CR 701.20a) or look at (CR 701.20e, \`private\`) cards; later steps refer to them as "it". */
  | { readonly kind: "Reveal"; readonly what: Ref; readonly private: boolean }
  /** CR 305.2: the player may play additional lands this turn. */
  | { readonly kind: "AdditionalLandPlay"; readonly player: Ref; readonly count: number }
  /** CR 104.2b / 104.3e: an effect says a player wins or loses the game. */
  | { readonly kind: "GameResult"; readonly player: Ref; readonly result: "win" | "lose" }
  /** CR 701.19a: the next time it would be destroyed this turn, it is instead tapped, removed from combat and its damage removed. */
  | { readonly kind: "Regenerate"; readonly what: Ref }
  /** "can't be blocked this turn" / "can't block this turn". */
  | {
      readonly kind: "CombatRestriction";
      readonly what: Ref;
      readonly restriction: "CantBeBlocked" | "CantBlock";
      readonly duration: Duration;
    }
  /** CR 701.27 (transform): turn a double-faced permanent over. */
  | { readonly kind: "Transform"; readonly what: Ref }
  /** CR 726.1: the player becomes the monarch. */
  | { readonly kind: "BecomeMonarch"; readonly player: Ref }
  /** CR 500.7: an extra turn after this one. */
  | { readonly kind: "ExtraTurn"; readonly player: Ref }
  /** CR 500.8: an additional combat phase after this one (with `untap`, untap the creatures first). */
  | {
      readonly kind: "ExtraCombat";
      readonly untap: boolean;
      /** T-193: "Only land creatures can attack during that combat phase." (Bumi, Unleashed) */
      readonly onlyLandCreatures?: boolean;
    }
  /** CR 615: prevent all combat damage that would be dealt this turn (a Fog). */
  | { readonly kind: "PreventCombatDamage" }
  /** CR 702.8a: "You may cast spells this turn as though they had flash" (an engine action for this turn). */
  | { readonly kind: "FlashThisTurn"; readonly player: Ref; readonly spells: Filter }
  /** "Your opponents can't cast [noncreature] spells this turn" (Silence; an engine action for this turn, CR 101.2). */
  | { readonly kind: "CantCastThisTurn"; readonly who: "opponents"; readonly spells?: Filter }
  /** CR 114.1: "You get an emblem with \"…\"": the emblem's abilities as text (an engine action). */
  | { readonly kind: "CreateEmblem"; readonly player: Ref; readonly abilities: readonly string[] }
  /** CR 701.57a: discover N (an engine action: exile until a nonland card with mana value N or less, cast it or put it into your hand). */
  | { readonly kind: "Discover"; readonly player: Ref; readonly amount: Amount }
  /** CR 701.3a: attach an Aura or Equipment (`what`) to an object (`to`, the first one). */
  | { readonly kind: "Attach"; readonly what: Ref; readonly to: Ref }
  /** CR 701.36a: populate (an engine action: create a token that's a copy of a creature token you control). */
  | { readonly kind: "Populate" }
  /** CR 702.26: the objects phase out (an engine action; phasing is a status the engine keeps). */
  | { readonly kind: "PhaseOut"; readonly what: Ref }
  /** CR 717.2a: "Level N": the Class becomes level N (an engine action; the engine tracks the level). */
  | { readonly kind: "GainClassLevel"; readonly level: number }
  /**
   * CR 701.66a (T-193): earthbend N: the target land you control becomes a 0/0 land creature with haste in
   * addition to its other types (the engine keeps that animation and its delayed trigger: "when that land dies
   * or is put into exile, return it to the battlefield tapped under your control"), then N +1/+1 counters are
   * put on it. The interpreter makes it a creature in its world, puts the counters on and returns the
   * animation as an engine action with the land (`ObjectIds`).
   */
  | { readonly kind: "Earthbend"; readonly what: Ref; readonly amount: Amount }
  /**
   * CR 701.65a (T-193): airbend: exile the permanents and/or spells; for as long as each card stays exiled, its
   * owner may cast it by paying {2} rather than its mana cost (the engine keeps that permission: the action).
   */
  | { readonly kind: "Airbend"; readonly what: Ref }
  /** CR 701.46a: adapt N: if this permanent has no +1/+1 counters on it, put N +1/+1 counters on it. */
  | { readonly kind: "Adapt"; readonly amount: Amount }
  /**
   * Exile the top N cards of a library; the player may play them until `until` (an "impulse draw").
   * `until` EndOfTurn: "this turn"; NextTurn: "until the end of your next turn".
   */
  | {
      readonly kind: "ImpulseDraw";
      readonly player: Ref;
      readonly amount: Amount;
      readonly until: "EndOfTurn" | "NextTurn";
    }
  | { readonly kind: "Sequence"; readonly steps: readonly Effect[] }
  | {
      readonly kind: "Conditional";
      readonly condition: Condition;
      readonly ifTrue: Effect;
      readonly otherwise?: Effect;
    }
  /** "You may …" — `ifDone` is "If you do, …" (CR 608.2c), `ifNotDone` is "If you don't, …". */
  | {
      readonly kind: "Optional";
      readonly who: Ref;
      readonly effect: Effect;
      readonly ifDone?: Effect;
      readonly ifNotDone?: Effect;
    }
  /** "… unless [player] pays [cost]": `payer` may pay `cost`; if not, `effect` happens. */
  | {
      readonly kind: "UnlessPays";
      readonly payer: Ref;
      readonly cost: Cost;
      readonly effect: Effect;
      /** The value of {X} in the cost ("unless that player pays {X}, where X is ~'s power"). */
      readonly x?: Amount;
    }
  /** "Choose one —" (CR 700.2). */
  | {
      readonly kind: "Modal";
      readonly min: number;
      readonly max: number;
      readonly modes: readonly Effect[];
      readonly texts: readonly string[];
      /** Spree (CR 702.172): the additional mana cost of each chosen mode. */
      readonly modeCosts?: readonly string[];
      /** Escalate (CR 702.120a): this cost is paid once for each mode beyond the first. */
      readonly escalate?: string;
    }
  /** Text the parser could not turn into data. The engine asks a human to resolve it. */
  | { readonly kind: "Manual"; readonly text: string };

/** The Avatar bending actions (CR 701.65-701.67; firebending is a keyword, CR 702.189). */
export type Bend = "earthbend" | "waterbend" | "airbend" | "firebend";

export type TriggerSubject =
  | { readonly kind: "Self" }
  | { readonly kind: "Attached" }
  /** \`orSelf\`: "~ or another creature you control" — the source itself, or another object matching the filter. */
  | {
      readonly kind: "Filter";
      readonly filter: Filter;
      readonly orSelf?: boolean;
      /**
       * "one or more creatures … deal combat damage / attack / enter / die": a batch trigger that triggers once
       * per event however many objects take part (CR 603.2c), not once per object.
       */
      readonly oneOrMore?: boolean;
    };

export type Step =
  | "Upkeep"
  | "Draw"
  | "PrecombatMain"
  | "BeginningOfCombat"
  | "EndOfCombat"
  | "PostcombatMain"
  | "End";

/** T-183b: whom an attacking creature attacks, relative to the trigger's controller (CR 508.1b). */
export type AttackDefender = "you" | "yours" | "player" | "opponent";

export type Trigger =
  /**
   * CR 603.6a: enters the battlefield. Landfall is a land entering under your control. `untapped`: "When ~ enters
   * untapped" triggers only if it entered untapped.
   */
  | {
      readonly kind: "EntersBattlefield";
      readonly subject: TriggerSubject;
      readonly untapped?: boolean;
      /** T-183a: "Whenever a permanent you control enters tapped" (Amulet of Vigor): only if it entered tapped. */
      readonly tapped?: boolean;
    }
  /** CR 700.4: "dies" means put into a graveyard from the battlefield. */
  | { readonly kind: "Dies"; readonly subject: TriggerSubject }
  /** CR 603.6c: leaves-the-battlefield abilities "look back in time" (CR 603.10a). */
  | { readonly kind: "LeavesBattlefield"; readonly subject: TriggerSubject }
  /**
   * `firstEachTurn`: "Whenever ~ attacks for the first time each turn". T-183b (CR 508.1, 506.5): `alone`: "attacks
   * alone" (the only creature declared as an attacker); `defender`: whom it attacks ("you": you, "yours": you or a
   * planeswalker you control, "player": a player, "opponent": one of your opponents); `others`: "~ and at least N
   * other creatures attack".
   */
  | {
      readonly kind: "Attacks";
      readonly subject: TriggerSubject;
      readonly firstEachTurn?: boolean;
      readonly alone?: boolean;
      readonly defender?: AttackDefender;
      readonly others?: number;
    }
  /**
   * CR 508.3: "Whenever you attack" triggers once per combat when you declare one or more attackers. T-183b:
   * `player`: "Whenever a player / an opponent attacks" (default you); `defender`: "attack a player" / "attacks you"
   * (at least one attacker attacks one); `min` and `with`: "attack with two or more [Elves]".
   */
  | {
      readonly kind: "YouAttack";
      readonly player?: "opponent" | "any";
      readonly defender?: "player" | "you";
      readonly min?: number;
      readonly with?: Filter;
    }
  | { readonly kind: "Blocks"; readonly subject: TriggerSubject }
  | { readonly kind: "BecomesBlocked"; readonly subject: TriggerSubject }
  | {
      readonly kind: "DealsDamage";
      readonly subject: TriggerSubject;
      readonly combatOnly: boolean;
      readonly to: "player" | "any" | "opponent" | "creature";
    }
  /** CR 503.1a/513.1a etc.: "At the beginning of [whose] [step]". */
  | { readonly kind: "Step"; readonly step: Step; readonly whose: "you" | "each" | "opponent" }
  /** CR 601.2i: a spell becomes cast. `self`: "When you cast this spell". */
  | {
      readonly kind: "Cast";
      readonly caster: "you" | "opponent" | "any";
      readonly filter?: Filter;
      readonly self: boolean;
      /** "Whenever you cast or copy …" (magecraft) also triggers on copies. */
      readonly orCopy?: boolean;
      /** "their first/second … spell each turn": only the Nth such spell that player casts in a turn. */
      readonly nth?: number;
      /**
       * "a spell from exile" / "from anywhere other than your hand" / T-197 "… from your hand / graveyard / library":
       * the zone it was cast from (CR 601.2a).
       */
      readonly from?: "exile" | "notHand" | "hand" | "graveyard" | "library";
    }
  | { readonly kind: "Draws"; readonly player: "you" | "opponent" | "any"; readonly nth?: number }
  /** `filter`: "discards a creature card". */
  | { readonly kind: "Discards"; readonly player: "you" | "opponent" | "any"; readonly filter?: Filter }
  /** "Whenever an opponent searches their library" (CR 701.23). */
  | { readonly kind: "Searches"; readonly player: "you" | "opponent" | "any" }
  /** "Whenever an opponent plays a land" (CR 305.1; not "puts onto the battlefield"). */
  | { readonly kind: "PlaysLand"; readonly player: "you" | "opponent" | "any" }
  /**
   * CR 605.1b triggered mana abilities: "Whenever enchanted land is tapped for mana" (`Attached`), "Whenever you
   * tap a Swamp for mana" (a filter of permanents you control).
   */
  | { readonly kind: "TappedForMana"; readonly subject: TriggerSubject }
  /** "Whenever ~ becomes untapped". */
  | { readonly kind: "BecomesUntapped"; readonly subject: TriggerSubject }
  /** "Whenever you create a token" / "one or more creature tokens" (`filter`); once per creating event (CR 603.2c). */
  | { readonly kind: "TokensCreated"; readonly creator: "you"; readonly filter?: Filter }
  /** CR 717.2b: "When this Class becomes level N". */
  | { readonly kind: "ClassLevel"; readonly level: number }
  /**
   * T-193: "Whenever you waterbend, earthbend, firebend, or airbend" (CR 701.65b airbend, 701.66b earthbend:
   * when the delayed trigger is created, 701.67c waterbend: paying a waterbend cost).
   */
  | { readonly kind: "Bends"; readonly bends: readonly Bend[] }
  /** "Whenever ~ is dealt damage". */
  | { readonly kind: "DealtDamage"; readonly subject: TriggerSubject }
  /** "Whenever ~ becomes tapped". */
  | { readonly kind: "BecomesTapped"; readonly subject: TriggerSubject }
  /** "When you cycle ~" (CR 702.29). */
  | { readonly kind: "Cycled" }
  /** "When ~ is put into a graveyard from anywhere". */
  | { readonly kind: "PutIntoGraveyard"; readonly subject: TriggerSubject }
  | { readonly kind: "GainLife"; readonly player: "you" | "opponent" | "any" }
  | { readonly kind: "LosesLife"; readonly player: "you" | "opponent" | "any" }
  | { readonly kind: "Sacrificed"; readonly subject: TriggerSubject }
  | { readonly kind: "BecomesTarget"; readonly subject: TriggerSubject }
  | {
      readonly kind: "CountersPut";
      readonly subject: TriggerSubject;
      readonly counter?: string;
      /** T-197: "Whenever you put … counters on …" (Terrasymbiosis): only the counters this player puts (CR 122.6a). */
      readonly by?: "you";
    }
  /**
   * T-197: "Whenever one or more [creature] cards leave your graveyard" (CR 603.2, 603.10a): once per event with
   * "one or more", else once per card that fits.
   */
  | {
      readonly kind: "LeavesGraveyard";
      readonly whose: "you" | "opponent" | "any";
      readonly filter?: Filter;
      readonly oneOrMore: boolean;
    }
  /** Saga chapter abilities (CR 715.2). */
  | { readonly kind: "Chapter"; readonly chapters: readonly number[] }
  /** "Whenever ~ enters or attacks": any of these events. */
  | { readonly kind: "AnyOf"; readonly triggers: readonly Trigger[] }
  | { readonly kind: "Manual"; readonly text: string };

export type StaticEffect =
  /** "Creatures you control get +1/+1 [and have flying]" (CR 613 layer 7c / 6). */
  | {
      readonly kind: "Anthem";
      readonly what: Ref;
      readonly power: number;
      readonly toughness: number;
      readonly keywords: readonly string[];
      /** Quoted abilities granted ("Creatures you control have \"{T}: Add {G}.\""), as text the engine parses. */
      readonly abilities?: readonly string[];
      /**
       * "gets +1/+1 for each artifact you control": `power` and `toughness` are per object matching `per`,
       * counted continuously (layer 7c, CR 613.4c).
       */
      readonly per?: Filter;
      /** CR 701.15a: "and is goaded" (Impetus Auras): the creature is goaded by the source's controller. */
      readonly goaded?: boolean;
    }
  | { readonly kind: "NoMaximumHandSize" }
  /** "Spells you cast cost {1} less" style; kept as data for display, applied by the cost engine. */
  | {
      readonly kind: "CostReduction";
      readonly spells: Filter;
      readonly amount: number;
      /** Whose spells: "each" for every player's ("Spells cost {1} less to cast"). */
      readonly who: "you" | "opponents" | "each";
    }
  | { readonly kind: "CantBlock"; readonly what: Ref }
  | { readonly kind: "CantBeBlocked"; readonly what: Ref }
  /** "This spell costs {1} less to cast for each creature on the battlefield" (generic mana only, CR 601.2f). */
  | { readonly kind: "SelfCostReduction"; readonly amount: Amount }
  /**
   * "This spell can't be countered." (CR 101.2: "can't" wins over a counter effect.) With `spells`: "Creature
   * spells you control can't be countered" (the spells matching it).
   */
  | { readonly kind: "CantBeCountered"; readonly spells?: Filter }
  /** CR 305.2: "You may play an additional land on each of your turns." `each`: every player may. */
  | { readonly kind: "AdditionalLand"; readonly count: number; readonly each?: boolean }
  /** Layer 4 (CR 613.1d): "Each land is a Swamp in addition to its other land types" (Urborg). */
  | { readonly kind: "AddSubtypes"; readonly what: Ref; readonly subtypes: readonly string[] }
  /** T-193, layer 4 (CR 613.1d): "Nontoken artifacts you control are lands in addition to their other types". */
  | { readonly kind: "AddTypes"; readonly what: Ref; readonly types: readonly CardType[] }
  /** "Players can't gain life" / "Your opponents can't gain life" (CR 101.2). */
  | { readonly kind: "CantGainLife"; readonly who: "each" | "opponents" }
  /** CR 508.1d: "~ attacks each combat if able". */
  | { readonly kind: "AttacksEachCombat"; readonly what: Ref }
  /** "~ doesn't untap during your untap step." (CR 502.3 lists what untaps.) */
  | { readonly kind: "DoesntUntap"; readonly what: Ref }
  /** CR 601.2b, 601.2f: an additional cost to cast this spell. */
  | { readonly kind: "AdditionalCost"; readonly cost: Cost }
  /**
   * "Spells your opponents cast cost {1} more to cast" (CR 601.2f). For rules/mana `applyCostModifiers`:
   * `{ kind: "increase", mana: "{amount}" }` on each matching spell its `who` casts ("each": every player).
   */
  | {
      readonly kind: "CostIncrease";
      readonly spells: Filter;
      readonly amount: number;
      readonly who: "you" | "opponents" | "each";
    }
  /**
   * Characteristic-defining P/T (CR 604.3, layer 7a): "~'s power and toughness are each equal to the number of
   * lands you control". A missing side keeps the printed value.
   */
  | { readonly kind: "CharacteristicPT"; readonly power?: Amount; readonly toughness?: Amount }
  /** CR 502.3: "Untap all creatures you control during each other player's untap step" (Seedborn Muse). */
  | { readonly kind: "UntapDuringOthersUntap"; readonly what: Ref }
  /** CR 702.8a: "You may cast [artifact] spells as though they had flash." */
  | { readonly kind: "CastAsThoughFlash"; readonly spells: Filter }
  /**
   * "Your opponents can't cast spells during your turn." (CR 101.2) `orActivateOf`: "or activate abilities of
   * artifacts, creatures, or enchantments" (Grand Abolisher).
   */
  | {
      readonly kind: "CantCast";
      readonly who: "opponents";
      readonly during: "yourTurn";
      readonly orActivateOf?: readonly CardType[];
    }
  /**
   * "You may play lands [and cast creature spells] from the top of your library" (`lands`, `spells`), and "Play
   * with the top card of your library revealed" (`revealed`).
   */
  | { readonly kind: "PlayFromTop"; readonly lands: boolean; readonly spells?: Filter }
  | { readonly kind: "TopCardRevealed" }
  /** CR 302.6 exception: "You may activate abilities of creatures you control as though those creatures had haste." */
  | { readonly kind: "ActivateAsThoughHaste"; readonly what: Filter }
  /** CR 903.3d: "~ can be your commander." */
  | { readonly kind: "CanBeCommander" }
  /** CR 103.6a (leylines): "If ~ is in your opening hand, you may begin the game with it on the battlefield." */
  | { readonly kind: "BeginGameOnBattlefield" }
  /** CR 305.1 (Crucible of Worlds): "You may play lands from your graveyard." */
  | { readonly kind: "PlayLandsFromGraveyard" }
  /** CR 401.2 exception (Bolas's Citadel): "You may look at the top card of your library any time." */
  | { readonly kind: "LookAtTopAnyTime" }
  /**
   * CR 508.1d, 508.1h (Ghostly Prison): "Creatures can't attack you [or planeswalkers you control] unless their
   * controller pays {2} for each …": `cost` is paid per attacking creature.
   */
  | { readonly kind: "AttackTax"; readonly cost: string; readonly planeswalkers: boolean }
  /**
   * CR 603.2d (Panharmonicon, Teysa Karlov): an event involving an object matching `filter` (`event`: it entering,
   * dying or attacking) makes a triggered ability of a permanent you control trigger an additional time.
   */
  | {
      readonly kind: "TriggerAdditional";
      /** Only triggered abilities of permanents this player controls ("a permanent you control"). */
      readonly controller: "you";
      readonly event: "EntersBattlefield" | "Dies" | "Attacks";
      readonly filter: Filter;
    }
  /** "~ is the chosen type in addition to its other types" (layer 4, CR 613.1d). */
  | { readonly kind: "IsChosenType" }
  /**
   * CR 603.2d (Annie Joins Up, Wizard's Staff): "If a triggered ability of a legendary creature you control
   * triggers, that ability triggers an additional time": abilities of permanents matching `source`
   * (`Attached` for "equipped creature").
   */
  | { readonly kind: "TriggerAdditionalFrom"; readonly source: Ref }
  /**
   * CR 602.5 (Collector Ouphe, Linvala): "Activated abilities of artifacts can't be activated"; with `reduce`:
   * "Activated abilities of creatures you control cost {2} less to activate. This effect can't reduce the mana in
   * that cost to less than one mana." (Training Grounds: generic mana only, never below one mana).
   */
  | {
      readonly kind: "ActivatedAbilities";
      readonly of: Filter;
      readonly cantActivate?: boolean;
      readonly reduce?: number;
      /** With `reduce`: the cost can't go below one mana ("can't reduce … to less than one mana"). */
      readonly floorOne?: boolean;
    }
  /** "Creatures your opponents control lose flying and can't have or gain flying." (layer 6, CR 613.1f) */
  | { readonly kind: "LoseKeyword"; readonly what: Ref; readonly keyword: string }
  /**
   * CR 118.9: "[If …,] you may [pay 1 life and exile a blue card from your hand] rather than pay ~'s mana cost";
   * "If you control a commander, you may cast ~ without paying its mana cost" (`cost` with no mana and no parts).
   * `condition` must hold as the spell is cast.
   */
  | { readonly kind: "AlternativeCost"; readonly cost: Cost; readonly condition?: Condition }
  | { readonly kind: "Manual"; readonly text: string };

export type Replacement =
  /**
   * CR 614.1c: "[this] enters tapped [unless …]"; `unlessPay`: "As ~ enters, you may pay 2 life. If you don't, it
   * enters tapped."; `when` (T-183a): "If you control two or more other lands, this land enters tapped." / "This
   * creature enters tapped if it's not your turn." The engine checks a condition as the permanent enters, before
   * it is on the battlefield (CR 614.12).
   */
  | {
      readonly kind: "EntersTapped";
      readonly unless?: Condition;
      readonly unlessPay?: Cost;
      readonly when?: Condition;
    }
  /** CR 614.1c / 122.6: "[this] enters with N [kind] counters on it". */
  | {
      readonly kind: "EntersWithCounters";
      readonly counter: string;
      readonly amount: Amount;
      /** T-183a: "If ~ was kicked, it enters with …", "… if you attacked this turn" (checked as it enters). */
      readonly condition?: Condition;
    }
  /**
   * CR 614.12, 614.1c: "As ~ enters, you may reveal a Forest or Island card from your hand. If you don't, ~ enters
   * tapped." The land enters tapped unless its controller reveals a card matching `reveal`.
   */
  | {
      readonly kind: "EntersTappedUnlessReveal";
      readonly reveal: Filter;
      /**
       * T-183a: "… unless you revealed a Dragon card this way or you control a Dragon" (Temple of the Dragon
       * Queen), or behold (CR 701.4a: choose a permanent you control with that quality or reveal a card from
       * your hand): controlling a match is enough, no reveal is asked.
       */
      readonly orControl?: Filter;
    }
  /** CR 614.1c (Authority of the Consuls): permanents matching `filter` (other players') enter tapped. */
  | {
      readonly kind: "OthersEnterTapped";
      readonly filter: Filter;
      /** T-183a: more kinds in the list ("Creatures and nonbasic lands your opponents control"): any matches. */
      readonly or?: readonly Filter[];
    }
  /**
   * CR 614.12, 614.1c: "As ~ enters, choose a color / creature type / player …". The engine asks the controller
   * as the permanent enters and stores the answer in `WObject.chosen`; `options` lists the allowed answers when
   * the text names them ("choose artifact, creature, …"), `except` a colour that may not be chosen
   * ("a color other than blue", WUBRG letter).
   */
  | {
      readonly kind: "ChooseAsEnters";
      readonly choice: "colour" | "creatureType" | "cardType" | "basicLandType" | "player" | "opponent";
      readonly options?: readonly string[];
      readonly except?: string;
    }
  /**
   * CR 614.1a doublers: "If one or more tokens would be created under your control, twice that many …"
   * (`tokens`); "If one or more +1/+1 counters would be put on a creature you control, twice that many / that
   * many plus one …" (`counters` on `on`); "If you would gain life, you gain twice that much" (`lifeGain`);
   * "If a source you control would deal damage to …, it deals double/triple that damage …" (`damage`, from
   * sources matching `on` to `to`). `multiply`: the amount times `factor`; `plusOne`: the amount plus one.
   */
  | {
      readonly kind: "Modify";
      readonly what: "tokens" | "counters" | "lifeGain" | "damage";
      /** For `tokens`: only tokens created under this player's control. */
      readonly controller?: "you";
      readonly mode: "multiply" | "plusOne";
      readonly factor?: number;
      readonly counter?: string;
      readonly on?: Filter;
      readonly to?: "any" | "opponents";
      /** For `damage`: from sources you control, or any source. */
      readonly sources?: "yours" | "any";
      readonly noncombatOnly?: boolean;
    }
  /** "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead." */
  | { readonly kind: "ShuffleInsteadOfGraveyard" }
  /**
   * CR 707.9, 614.1c (clones): "You may have ~ enter [tapped] as a copy of any creature on the battlefield
   * [, except …]". The engine offers the objects matching `of` as the permanent enters; choosing none is allowed.
   */
  | {
      readonly kind: "EnterAsCopy";
      readonly of: Filter;
      readonly tapped: boolean;
      readonly except?: CopyExcept;
    }
  /** "If you would draw a card while your library has no cards in it, you win the game instead." (CR 614.1a) */
  | { readonly kind: "EmptyLibraryDrawWins" }
  | { readonly kind: "Manual"; readonly text: string };

export type ActivationLimit =
  /** CR 602.5d: "Activate only as a sorcery." */
  | { readonly kind: "SorcerySpeed" }
  | { readonly kind: "OncePerTurn" }
  | { readonly kind: "YourTurnOnly" }
  /** "Activate only if you control a Swamp." */
  | { readonly kind: "Condition"; readonly condition: Condition }
  | { readonly kind: "Manual"; readonly text: string };

interface AbilityBase {
  /** Source text of the ability (reminder text removed, card name kept). */
  readonly text: string;
  /** True when anything in the ability is Manual. */
  readonly partial: boolean;
  /** CR 717.2c: a Class ability that exists only while the Class is at this level or higher. */
  readonly classLevel?: number;
}

export type Ability =
  /** Keyword ability (CR 702), from Scryfall `keywords` plus the line it appears on. */
  | (AbilityBase & { readonly kind: "Keyword"; readonly keyword: string; readonly param?: string })
  /** Instant/sorcery spell ability (CR 113.3a). */
  | (AbilityBase & { readonly kind: "Spell"; readonly effect: Effect })
  /** CR 602: [cost]: [effect]. `manaAbility` per CR 605.1a. */
  | (AbilityBase & {
      readonly kind: "Activated";
      readonly cost: Cost;
      readonly effect: Effect;
      readonly limits: readonly ActivationLimit[];
      /**
       * "This ability costs {1} less to activate for each legendary creature you control": generic mana taken
       * off the activation cost (CR 601.2f, 602.2b); for rules/mana `applyCostModifiers` as a reduction of that
       * many {1}.
       */
      readonly reducedBy?: Amount;
      readonly manaAbility: boolean;
      readonly loyalty: boolean;
      /** Zone the ability works from (CR 113.6): "from your graveyard" abilities, cycling-like hand abilities. */
      readonly zone: "battlefield" | "graveyard" | "hand";
    })
  /**
   * CR 603: When/Whenever/At. `condition` is an intervening "if" (CR 603.4). `during`: the trigger event counts
   * only in its controller's turn ("during your turn") or an opponent's ("during an opponent's turn"); CR 603.2
   * (T-195).
   */
  | (AbilityBase & {
      readonly kind: "Triggered";
      readonly trigger: Trigger;
      readonly condition?: Condition;
      readonly during?: "you" | "opponent";
      readonly effect: Effect;
      readonly oncePerTurn: boolean;
    })
  /** `condition`: "As long as …" — the effect applies only while the condition holds (the engine checks it). */
  | (AbilityBase & { readonly kind: "Static"; readonly effect: StaticEffect; readonly condition?: Condition })
  /** CR 614: replacement effects (entering tapped, entering with counters, "if … would …"). */
  | (AbilityBase & { readonly kind: "Replacement"; readonly replacement: Replacement });

export interface ParsedFace {
  readonly name: string;
  readonly abilities: readonly Ability[];
}

export interface ParsedCard {
  readonly name: string;
  readonly faces: readonly ParsedFace[];
  /** Some ability has a Manual part. */
  readonly partial: boolean;
  /** Every Manual text, in order. */
  readonly manual: readonly string[];
}
