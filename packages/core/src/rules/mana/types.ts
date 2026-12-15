/**
 * Types of the mana, costs and payment module (T-162). Everything is plain, JSON-serialisable data: costs,
 * mana abilities, pools and payment plans cross the relay and are stored in IndexedDB.
 *
 * Mana types are masks over the sim's MANA bits (W 1, U 2, B 4, R 8, G 16, C 32); bit 64 marks supply that
 * pays generic mana only (convoke, improvise, delve as payment helpers).
 */
import type { ColourString } from "../../card.ts";
import type { Colour } from "../../colour.ts";

/** The six types of mana (CR 106.1b). */
export type ManaType = Colour | "C";

/** Bit set of mana types (W 1, U 2, B 4, R 8, G 16, C 32), plus 64 for generic-only payment helpers. */
export type ManaMask = number;

/**
 * The mana part of a cost, one field per kind of symbol (CR 107.4). Each mask is the set of mana types that can
 * pay one symbol: {W} = W, {W/U} = W|U, {C/W} = C|W.
 */
export interface ManaRequirement {
  /** Generic mana from numerical symbols (CR 107.4b); X is added only once its value is chosen. */
  readonly generic: number;
  /** {C} symbols: one colourless mana each (CR 107.4c). */
  readonly colourless: number;
  /** Coloured and hybrid symbols (CR 107.4a, 107.4e). */
  readonly pips: readonly ManaMask[];
  /** Monocoloured hybrid {2/W}: one mana of the colour or two generic (CR 107.4e). */
  readonly twoBrid: readonly ManaMask[];
  /** Phyrexian {W/P} and hybrid Phyrexian {G/U/P}: one mana of a colour or 2 life (CR 107.4f). */
  readonly phyrexian: readonly ManaMask[];
  /** Snow symbols {S}: one mana of any type from a snow source (CR 107.4h). */
  readonly snow: number;
  /** Number of {X} (and {Y}, {Z}) symbols (CR 107.3). */
  readonly x: number;
}

/** A non-mana part of a cost (CR 118.1, 118.8): what the player must do besides paying mana. */
export type AdditionalCost =
  /** {T}: tap this permanent (CR 107.5). */
  | { readonly kind: "tap" }
  /** {Q}: untap this permanent (CR 107.6). */
  | { readonly kind: "untap" }
  /** Pay life (CR 119.4): only with at least that much life. */
  | { readonly kind: "payLife"; readonly amount: number }
  /** Sacrifice: "self" is this object, otherwise the text of what ("a creature", "another Goblin"). */
  | { readonly kind: "sacrifice"; readonly what: string; readonly count: number }
  /** Discard: "hand" is the whole hand, "card" any card, otherwise the text ("a land card"). */
  | { readonly kind: "discard"; readonly what: string; readonly count: number }
  /** Exile: "self" is this object, otherwise the text ("a blue card from your hand"). */
  | { readonly kind: "exile"; readonly what: string; readonly count: number }
  /** Remove counters from this object ("Remove a mining counter from this land"). */
  | { readonly kind: "removeCounters"; readonly counter: string; readonly count: number }
  /** Anything else: the engine shows the text and the player does it by hand. */
  | { readonly kind: "manual"; readonly text: string };

/** Ways a spell's keyword lets permanents or cards pay for it (CR 702.51 convoke, 702.66 delve, 702.126 improvise). */
export type KeywordPayment = "convoke" | "delve" | "improvise";

/** A total cost to pay (CR 601.2f): mana, X, and the other actions. */
export interface Cost {
  readonly mana: ManaRequirement;
  /** The announced value of X (CR 107.3a, 601.2b); 0 when the cost has no X. */
  readonly xValue: number;
  readonly additional: readonly AdditionalCost[];
  /** No mana cost (CR 118.6): it can't be paid unless an alternative cost replaces it. */
  readonly unpayable?: boolean;
  /** Generic reduction beyond the generic part, taken off X once announced (CR 601.2f). */
  readonly xReduction?: number;
  readonly payWith?: readonly KeywordPayment[];
}

/**
 * A change to a total cost (CR 601.2f): `mana` is a symbol string such as "{2}" or "{W}{W}". Increases are added
 * first, then reductions are applied in order (CR 118.7).
 */
export interface CostModifier {
  readonly kind: "increase" | "reduce";
  readonly mana: string;
  /** Where it comes from, for the UI ("Commander tax", "Thalia, Guardian of Thraben"). */
  readonly source?: string;
}

/** What mana an ability adds (CR 106.3). */
export type ManaProduction =
  /** Each mana independently one type of its mask: {C}{C} = [C, C]; "{U} or {B}" = [U|B]; filters [W|U, W|U]. */
  | { readonly kind: "fixed"; readonly units: readonly ManaMask[] }
  /** One of several fixed lists, when the choices are not independent ("{R}{G} or {G}{G}"). */
  | { readonly kind: "options"; readonly options: readonly (readonly ManaMask[])[] }
  /** `amount` mana all of one type in `mask` ("three mana of any one color"). */
  | { readonly kind: "oneType"; readonly amount: number; readonly mask: ManaMask }
  /** Any colour in the commander's colour identity (Command Tower, Arcane Signet; CR 903.4f). */
  | { readonly kind: "identity"; readonly amount: number }
  /** A type a land could produce (CR 106.7): Reflecting Pool ("you", any type), Exotic Orchard ("opponents", colours). */
  | { readonly kind: "landTypes"; readonly whose: "you" | "opponents"; readonly coloursOnly: boolean }
  /** The colour chosen as the permanent entered (Coldsteel Heart), or also `plus` (Thriving lands: "{G} or …"). */
  | { readonly kind: "chosenColour"; readonly amount: number; readonly plus?: ManaMask };

/** What a restricted mana can be spent on (CR 106.6), as data the payment hook reads. */
export interface ManaRestriction {
  /**
   * commander: only to cast your commander (Jeweled Lotus); artifact: not to cast a nonartifact spell
   * (Powerstone); creature, multicoloured, legendary: only to cast such spells; other: anything else (hook).
   */
  readonly code: "commander" | "artifact" | "creature" | "multicoloured" | "legendary" | "other";
  readonly text: string;
}

/** One activated mana ability (CR 605.1a) the engine can activate by itself. */
export interface ManaAbility {
  /** {T} in the cost (CR 107.5): needs the permanent untapped and, on a creature, no summoning sickness (CR 302.6). */
  readonly tap: boolean;
  /** {Q} in the cost (CR 107.6). */
  readonly untap?: boolean;
  /** Mana in the activation cost (Signets, filter lands). */
  readonly manaCost?: ManaRequirement;
  /** Life paid as part of the cost (Mana Confluence). */
  readonly life?: number;
  /** "Sacrifice this …" in the cost (Treasure, Lotus Petal). */
  readonly sacrificeSelf?: boolean;
  /** "Remove a … counter from this …" in the cost (Gemstone Mine). */
  readonly removeCounters?: { readonly counter: string; readonly count: number };
  /** Other costs (sacrifice another, discard, exile from hand): not activated automatically. */
  readonly otherCosts?: readonly AdditionalCost[];
  readonly produces: ManaProduction;
  /** Damage the ability deals to its controller (Talismans, pain lands): an effect, not a cost. */
  readonly damage?: number;
  readonly restriction?: ManaRestriction;
  /** "Activate only if …" (Tainted Field): used automatically only when the caller says it holds. */
  readonly condition?: string;
  /** Text after the mana the parser did not model ("If you control … add {C}{C}{C} instead"). */
  readonly unmodelled?: string;
  /** Where it is activated from: the battlefield, or the hand (Simian Spirit Guide). */
  readonly zone: "battlefield" | "hand";
  /** The rules line it was read from, for the UI. */
  readonly text: string;
}

/** A line that adds mana but that this module cannot read: the UI offers "resolve manually". */
export interface ManualManaLine {
  readonly text: string;
  readonly reason: string;
}

/** What a card does for mana as a permanent: its mana abilities and related static facts. */
export interface ManaSourceProfile {
  readonly abilities: readonly ManaAbility[];
  readonly manual: readonly ManualManaLine[];
  /** Snow supertype: its mana pays {S} (CR 107.4h). */
  readonly snow: boolean;
  /** "This land enters tapped" (always) or a choice/condition (shock lands, check lands). */
  readonly entersTapped?: "always" | "maybe";
  /** "doesn't untap during your untap step" (Mana Vault, Grim Monolith). */
  readonly noUntap?: boolean;
  /** "Whenever this land becomes tapped, it deals N damage to you" (City of Brass). */
  readonly damageWhenTapped?: number;
}

/** A permanent that can make mana, as the payment solver sees it (adapted from the table state). */
export interface ManaSourceState {
  /** Stable id (the permanent's instance id). */
  readonly id: string;
  readonly abilities: readonly ManaAbility[];
  readonly tapped?: boolean;
  /** A creature not continuously controlled since its controller's turn began (CR 302.6). */
  readonly sick?: boolean;
  readonly snow?: boolean;
  /** City of Brass and similar: damage whenever it becomes tapped. */
  readonly damageWhenTapped?: number;
  readonly chosenColour?: Colour;
  readonly counters?: Readonly<Record<string, number>>;
}

/** One mana in a pool (CR 106.4), with what it remembers about where it came from. */
export interface ManaUnit {
  readonly type: ManaType;
  /** Id of the source that made it (CR 106.3). */
  readonly source?: string;
  /** Made by a snow source: can pay {S} (CR 107.4h). */
  readonly snow?: boolean;
  readonly restriction?: ManaRestriction;
  /** Not lost as steps end: until end of turn (Birgi) or at all (Upwelling, Omnath). */
  readonly keep?: "endOfTurn" | "always";
}

/** A player's mana pool (CR 106.4). */
export interface ManaPoolState {
  readonly units: readonly ManaUnit[];
}

/** What the mana is being spent on, for restrictions (CR 106.6). */
export interface PaymentPurpose {
  readonly kind: "spell" | "ability";
  /** Card types of the spell ("Artifact", "Creature" …). */
  readonly types?: readonly string[];
  readonly colours?: ColourString;
  readonly legendary?: boolean;
  /** Casting your commander. */
  readonly commander?: boolean;
}

/** Context and preferences for paying. Everything is optional; missing facts are read permissively. */
export interface PayOptions {
  /** Mana already in the pool (spent first: it would be lost as the step ends). */
  readonly pool?: ManaPoolState;
  /** Life total, for Phyrexian mana and life costs (CR 119.4). Unknown: any amount. */
  readonly life?: number;
  /** Cards in hand after the spell left it (CR 601.2a), for discard costs. */
  readonly handSize?: number;
  /** Combined colour identity of the commanders (CR 903.4); null without a commander (CR 903.4f). */
  readonly commanderIdentity?: ColourString | null;
  /** Mana types lands you control could produce (Reflecting Pool, CR 106.7). */
  readonly ownLandTypes?: ManaMask;
  /** Mana types lands opponents control could produce (Exotic Orchard, Fellwar Stone). */
  readonly opponentLandTypes?: ManaMask;
  /** Untapped creatures that can convoke (CR 702.51a), with their colours. */
  readonly convoke?: readonly { readonly id: string; readonly colours: ColourString }[];
  /** Untapped artifacts that can improvise (CR 702.126a). */
  readonly improvise?: readonly { readonly id: string }[];
  /** Cards in the graveyard that can be exiled for delve (CR 702.66a). */
  readonly delve?: number;
  /** Sources that must not be used (the permanent whose {T} is part of the cost being paid). */
  readonly exclude?: readonly string[];
  /** "prefer-mana" (default) pays Phyrexian symbols with mana when it can; "prefer-life" with 2 life. */
  readonly phyrexian?: "prefer-mana" | "prefer-life";
  /** Mana types to keep producible if possible (e.g. {U} for a counterspell). */
  readonly keepTypes?: ManaMask;
  /** Let autoPay sacrifice sources (Treasure, Lotus Petal) when needed. Default true. */
  readonly allowSacrifice?: boolean;
  /** Restriction hook (CR 106.6); default: built-in codes against `purpose`, "other" never. */
  readonly canSpend?: (restriction: ManaRestriction, purpose: PaymentPurpose | undefined) => boolean;
  readonly purpose?: PaymentPurpose;
  /** Says whether an "Activate only if …" condition holds; default: it does not (not used automatically). */
  readonly conditionHolds?: (sourceId: string, condition: string) => boolean;
}

/** Mana spent on a cost: its type, and where it came from. */
export interface SpentMana {
  readonly type: ManaType;
  /** "pool" or the id of the source that made it. */
  readonly from: string;
  /** Index into the input pool's units, when `from` is "pool". */
  readonly poolIndex?: number;
}

/** One mana ability activated while paying (CR 601.2g), in activation order. */
export interface ManaActivation {
  readonly source: string;
  /** Index into the source's `abilities`. */
  readonly ability: number;
  /** Mana the ability adds. */
  readonly produced: readonly ManaType[];
  /** Mana spent on the ability's own cost (Signets, filter lands). */
  readonly paidWith?: readonly SpentMana[];
  readonly life?: number;
  readonly damage?: number;
  readonly sacrifice?: boolean;
  readonly removeCounters?: { readonly counter: string; readonly count: number };
}

/** A payment the engine can carry out (CR 601.2g–h). */
export interface PaymentPlan {
  readonly activations: readonly ManaActivation[];
  /** Mana spent on the cost itself. */
  readonly spent: readonly SpentMana[];
  /** Announced choices (CR 601.2b): each Phyrexian symbol paid with "mana" or "life", each {2/C} with "colour" or "generic". */
  readonly phyrexian: readonly ("mana" | "life")[];
  readonly twoBrid: readonly ("colour" | "generic")[];
  readonly convoked: readonly { readonly id: string; readonly type?: ManaType }[];
  readonly improvised: readonly string[];
  readonly delved: number;
  /** Total life paid (Phyrexian symbols, life costs of abilities and of the cost). */
  readonly life: number;
  /** Damage the sources deal while paying (Talismans, pain lands, City of Brass): effects, not costs. */
  readonly damage: number;
  readonly sacrificed: readonly string[];
  /** Additional costs the player still chooses how to pay (sacrifice a creature, discard a card …). */
  readonly choices: readonly AdditionalCost[];
  /** The pool after paying: unspent mana plus mana made but not needed (CR 106.4a). */
  readonly pool: ManaPoolState;
}

/** Why a cost can't be paid, in plain words for the UI. */
export interface PayReason {
  readonly code:
    | "unpayable"
    | "amount"
    | "colour"
    | "colourless"
    | "colours"
    | "snow"
    | "life"
    | "hand"
    | "order"
    | "search";
  readonly need: number;
  readonly have: number;
  readonly mask?: ManaMask;
  readonly message: string;
}

export type PaymentResult =
  | { readonly ok: true; readonly plan: PaymentPlan }
  | { readonly ok: false; readonly reasons: readonly PayReason[] };
