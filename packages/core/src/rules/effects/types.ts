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
  /** "the number of +1/+1 counters on ~". */
  | { readonly kind: "CountersOn"; readonly what: Ref; readonly counter: string };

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
  | { readonly kind: "CommanderIdentity"; readonly count: number };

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
  /** "If it's a land card, …" after a reveal: the revealed object matches the filter. */
  | { readonly kind: "ItMatches"; readonly filter: Filter }
  /** CR 726: "you're the monarch". */
  | { readonly kind: "YouAreMonarch" }
  /** "If you do, …" after a step that may not happen (a sacrifice, a discard): the previous step was performed (CR 118.12). */
  | { readonly kind: "DidPrevious" }
  | { readonly kind: "LifeAtLeast"; readonly value: number }
  | { readonly kind: "CardsInGraveyardAtLeast"; readonly value: number }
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
  | { readonly kind: "Exile"; readonly what: Ref }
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
  /** "Spend this mana only to cast a creature spell": the spells this mana may pay for (CR 106.6). */
  | { readonly kind: "AddMana"; readonly mana: ManaProduction; readonly spendOnly?: Filter }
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
  | { readonly kind: "ExtraCombat"; readonly untap: boolean }
  /** CR 615: prevent all combat damage that would be dealt this turn (a Fog). */
  | { readonly kind: "PreventCombatDamage" }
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

export type Step = "Upkeep" | "Draw" | "PrecombatMain" | "BeginningOfCombat" | "EndOfCombat" | "End";

export type Trigger =
  /** CR 603.6a: enters the battlefield. Landfall is a land entering under your control. */
  | { readonly kind: "EntersBattlefield"; readonly subject: TriggerSubject }
  /** CR 700.4: "dies" means put into a graveyard from the battlefield. */
  | { readonly kind: "Dies"; readonly subject: TriggerSubject }
  /** CR 603.6c: leaves-the-battlefield abilities "look back in time" (CR 603.10a). */
  | { readonly kind: "LeavesBattlefield"; readonly subject: TriggerSubject }
  | { readonly kind: "Attacks"; readonly subject: TriggerSubject }
  /** CR 508.3: "Whenever you attack" triggers once per combat when you declare one or more attackers. */
  | { readonly kind: "YouAttack" }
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
    }
  | { readonly kind: "Draws"; readonly player: "you" | "opponent" | "any"; readonly nth?: number }
  | { readonly kind: "Discards"; readonly player: "you" | "opponent" | "any" }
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
  | { readonly kind: "CountersPut"; readonly subject: TriggerSubject; readonly counter?: string }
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
    }
  | { readonly kind: "NoMaximumHandSize" }
  /** "Spells you cast cost {1} less" style; kept as data for display, applied by the cost engine. */
  | {
      readonly kind: "CostReduction";
      readonly spells: Filter;
      readonly amount: number;
      readonly who: "you" | "opponents";
    }
  | { readonly kind: "CantBlock"; readonly what: Ref }
  | { readonly kind: "CantBeBlocked"; readonly what: Ref }
  /** "This spell costs {1} less to cast for each creature on the battlefield" (generic mana only, CR 601.2f). */
  | { readonly kind: "SelfCostReduction"; readonly amount: Amount }
  /** "This spell can't be countered." (CR 101.2: "can't" wins over a counter effect.) */
  | { readonly kind: "CantBeCountered" }
  /** CR 305.2: "You may play an additional land on each of your turns." */
  | { readonly kind: "AdditionalLand"; readonly count: number }
  /** "~ doesn't untap during your untap step." (CR 502.3 lists what untaps.) */
  | { readonly kind: "DoesntUntap"; readonly what: Ref }
  /** CR 601.2b, 601.2f: an additional cost to cast this spell. */
  | { readonly kind: "AdditionalCost"; readonly cost: Cost }
  | { readonly kind: "Manual"; readonly text: string };

export type Replacement =
  /** CR 614.1c: "[this] enters tapped [unless …]"; `unlessPay`: "As ~ enters, you may pay 2 life. If you don't, it enters tapped." */
  | { readonly kind: "EntersTapped"; readonly unless?: Condition; readonly unlessPay?: Cost }
  /** CR 614.1c / 122.6: "[this] enters with N [kind] counters on it". */
  | { readonly kind: "EntersWithCounters"; readonly counter: string; readonly amount: Amount }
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
      readonly manaAbility: boolean;
      readonly loyalty: boolean;
      /** Zone the ability works from (CR 113.6): "from your graveyard" abilities, cycling-like hand abilities. */
      readonly zone: "battlefield" | "graveyard" | "hand";
    })
  /** CR 603: When/Whenever/At. `condition` is an intervening "if" (CR 603.4). */
  | (AbilityBase & {
      readonly kind: "Triggered";
      readonly trigger: Trigger;
      readonly condition?: Condition;
      readonly effect: Effect;
      readonly oncePerTurn: boolean;
    })
  | (AbilityBase & { readonly kind: "Static"; readonly effect: StaticEffect })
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
