/**
 * The effect runtime: the seam where card text becomes game actions. The engine enforces the rules around a
 * spell or ability (timing, costs, targets, the stack, priority); the runtime says which abilities a card has
 * and what happens when a spell or ability resolves or a trigger condition is met.
 *
 * The default runtime knows permanents entering, lands, Equip, planeswalker loyalty and mana abilities; every
 * other effect opens a manual-resolution window for its controller. The oracle-text interpreter (T-166) plugs
 * in as another AbilityRuntime (usually wrapping this one) without engine changes.
 */
import type { CompactCard } from "../card.ts";
import type { ManaAbility } from "../rules/mana/index.ts";
import * as mana from "../rules/mana/index.ts";
import type { TargetSpec } from "../rules/targeting/index.ts";
import type { TableAction, TableCard } from "../table/types.ts";
import { faceAbilities, manaProfile, typesOf } from "./cards.ts";
import type {
  Animation,
  ContinuousMods,
  Decision,
  DecisionAnswer,
  GameState,
  StackDetail,
  TargetChoice,
} from "./types.ts";

/** An ability a card has, numbered in the order the engine and the UI use. */
export interface Ability {
  readonly index: number;
  /**
   * mana: a mana ability (CR 605), resolved at once; loyalty: a planeswalker ability (CR 606); activated: goes
   * on the stack (CR 602); manual: an ability the engine can't read: activating it opens a manual window.
   */
  readonly kind: "mana" | "loyalty" | "activated" | "manual";
  readonly text: string;
  /** The cost before the colon, "~" for the card itself. */
  readonly cost: string;
  readonly speed: "instant" | "sorcery";
  readonly maxPerTurn?: number;
  /** Loyalty change paid as the cost (CR 606.4). */
  readonly loyalty?: number | "X";
  readonly mana?: ManaAbility;
  readonly targets: readonly TargetSpec[];
  /** Some target phrase was not understood: targets are chosen by hand. */
  readonly targetsUnparsed?: boolean;
  /** How it resolves by default. */
  readonly effect: "manual" | "equip" | "mana";
}

export type DecisionDraft = Decision extends infer D ? (D extends Decision ? Omit<D, "id"> : never) : never;

export interface EventDraft {
  readonly kind: string;
  readonly text: string;
  readonly seat?: number;
  readonly cr?: string;
}

/** What resolving did: the new state, choices to ask (a manual window keeps the object resolving), log lines. */
export interface Resolution {
  readonly state: GameState;
  readonly decisions: readonly DecisionDraft[];
  readonly events: readonly EventDraft[];
}

/** Engine services a runtime may use while resolving. All are pure: they take and return a state. */
export interface RuntimeKit {
  /** The default behaviour for this object (see defaultRuntime). */
  defaultResolve(state: GameState, object: StackDetail): Resolution;
  /** A permanent spell enters: ETB tapped, Aura attached, loyalty counters, choices to a manual window. */
  enterBattlefield(state: GameState, object: StackDetail): Resolution;
  /** CR 702.6a: attach the Equipment to its target, if both are still legal. */
  equip(state: GameState, object: StackDetail): Resolution;
  /** A manual-resolution window for the object's controller. */
  manualWindow(state: GameState, object: StackDetail): DecisionDraft;
  /** A T-141 table action as the engine (allowed). Throws on a refusal: that is a runtime bug. */
  table(state: GameState, action: TableAction, actor: number): GameState;
  /** CR 608.2b: is this announced target still legal? */
  targetLegal(state: GameState, object: StackDetail, choice: TargetChoice): boolean;
  /** CR 603.2: something happened that may trigger abilities (T-172; queued like the engine's own events). */
  fire(state: GameState, event: TriggerEvent): GameState;
  /** T-193: puts triggered abilities in the waiting list (a reflexive trigger, CR 603.12). */
  trigger(state: GameState, instances: readonly TriggerInstance[]): GameState;
  /**
   * T-183a: a permanent an effect put onto the battlefield gets its own entering replacements (CR 614.12): "enters
   * tapped unless …" checked, counters put, the choices asked. `held`: a prompt is open and its "enters" event
   * fires with the last answer (the caller doesn't fire it). `together`: every permanent the same event put onto
   * the battlefield; their conditions see the game before all of them entered ("two or fewer other lands").
   */
  entering(
    state: GameState,
    card: number,
    controller: number,
    together?: readonly number[],
  ): { readonly state: GameState; readonly decisions: readonly DecisionDraft[]; readonly held: boolean };
  /** Pays a mana cost ("{2}") for a seat from its pool and untapped sources; null when it can't (T-172). */
  pay(state: GameState, seat: number, cost: string): GameState | null;
  /**
   * CR 707.10: puts a copy of the instant or sorcery spell `stack` on the stack under `controller`, with the
   * new-targets decision to ask (707.10c) when `newTargets`; null when it can't be copied (T-182b).
   */
  copySpell(
    state: GameState,
    stack: string,
    controller: number,
    opts: { readonly newTargets: boolean; readonly colours?: string },
  ): { readonly state: GameState; readonly decisions: readonly DecisionDraft[] } | null;
}

/** Something happened that may trigger abilities (CR 603.2). */
export type TriggerEvent =
  | { readonly kind: "enters"; readonly card: number; readonly controller: number; readonly land: boolean }
  | {
      readonly kind: "leaves";
      readonly card: number;
      readonly controller: number;
      readonly oracleId: string;
      readonly to: string;
      readonly dies: boolean;
      /**
       * T-197: it was sacrificed (CR 701.21a): true when the engine or the effects runtime sacrificed it (a cost, an
       * effect, evoke), false when it left otherwise (destroyed, lethal damage, the legend rule, exiled …); absent
       * when a player moved it by hand in a manual window (it may have been a sacrifice).
       */
      readonly sacrificed?: boolean;
      /** The card as it last existed on the battlefield (CR 603.10a look-back; T-172). */
      readonly lki?: TableCard;
      /** Every permanent that left in the same event, this one included (CR 603.10a; T-172). */
      readonly batch?: readonly TableCard[];
      /** T-193: the animation effects it had as it left (Earthbend's delayed trigger, CR 701.66a). */
      readonly animations?: readonly Animation[];
      /**
       * The permanents attached to it as it left (CR 603.10a look-back; T-195): the table has already detached
       * them when the event fires, so "when enchanted permanent dies" reads this.
       */
      readonly attached?: readonly number[];
    }
  | {
      readonly kind: "attacks";
      readonly card: number;
      readonly controller: number;
      readonly defender: number;
    }
  | {
      readonly kind: "combatDamage";
      readonly source: number;
      readonly controller: number;
      readonly player: number | null;
      readonly amount: number;
      /** The creature or planeswalker dealt the damage, when it isn't a player (T-180). */
      readonly target?: number;
    }
  | {
      readonly kind: "step";
      /** T-197: "main1" / "main2" are the beginnings of the precombat and postcombat main phases (CR 505.1a). */
      readonly step: "upkeep" | "draw" | "main1" | "beginCombat" | "main2" | "end";
      readonly active: number;
    }
  | { readonly kind: "cast"; readonly stack: string; readonly card: number; readonly controller: number }
  | { readonly kind: "draw"; readonly player: number; readonly count: number }
  /** Blockers were declared (CR 509.1; T-180: "whenever ~ blocks" / "becomes blocked"). */
  | {
      readonly kind: "blocks";
      readonly controller: number;
      readonly blocks: readonly { readonly card: number; readonly attackers: readonly number[] }[];
    }
  /** A player gained (delta > 0) or lost life (CR 119.3, 119.4; triggers: 119.9; T-180). */
  | { readonly kind: "life"; readonly player: number; readonly delta: number }
  /**
   * A player discarded cards (CR 701.9a; T-182a): `cards` are their new ids in the graveyard. `byHand`: moved
   * from the hand to the graveyard in a manual window (it may have been cycling, CR 702.29c).
   */
  | {
      readonly kind: "discard";
      readonly player: number;
      readonly cards: readonly number[];
      readonly byHand?: boolean;
    }
  /** A player searched a library (CR 701.23a; T-182a). */
  | { readonly kind: "search"; readonly player: number; readonly library: number }
  /**
   * Permanents became tapped or untapped (CR 701.26; T-182a). Entering tapped isn't becoming tapped (CR 603.2e).
   */
  | { readonly kind: "tap"; readonly cards: readonly number[]; readonly tapped: boolean }
  /**
   * A permanent was tapped to activate a mana ability (CR 605.1b; T-182a). `lki`: the permanent as it was tapped,
   * when a cost also sacrificed it (Treasure).
   */
  | {
      readonly kind: "tappedForMana";
      readonly card: number;
      readonly controller: number;
      readonly lki?: TableCard;
    }
  /** Counters were put on a permanent, entering with them included (CR 122.6; T-182a). */
  | {
      readonly kind: "counters";
      readonly card: number;
      readonly counter: string;
      readonly amount: number;
      /**
       * T-197: the player who put them (CR 122.6a: a permanent entering with counters: its controller; an effect: its
       * controller). Absent when they were put by hand in a manual window.
       */
      readonly player?: number;
    }
  /**
   * T-193: a player earthbended (CR 701.66b: as the delayed trigger is created), waterbended (701.67c: paid a
   * waterbend cost) or airbended (701.65b).
   */
  | { readonly kind: "bend"; readonly player: number; readonly bend: "earthbend" | "waterbend" | "airbend" }
  /**
   * T-197: cards left a player's graveyard (CR 603.2, 603.10a: "Whenever one or more cards leave your graveyard"):
   * `player` owns the graveyard, `cards` as they were in it.
   */
  | { readonly kind: "graveyardLeaves"; readonly player: number; readonly cards: readonly TableCard[] }
  /** A Class's level became `level` (CR 717.2a; T-182a). */
  | {
      readonly kind: "classLevel";
      readonly card: number;
      readonly controller: number;
      readonly level: number;
    };

/** A triggered ability that triggered (CR 603.2); it waits, is ordered (603.3b), gets targets (603.3d). */
export interface TriggerInstance {
  readonly controller: number;
  readonly source: number;
  readonly name: string;
  readonly text: string;
  readonly oracleId?: string;
  readonly targets?: readonly TargetSpec[];
  /** Plain JSON the runtime gets back on resolution as `StackDetail.data` (T-172). */
  readonly data?: unknown;
  /**
   * A triggered mana ability (CR 605.1b): it doesn't go on the stack but resolves at once, right after the mana
   * ability that triggered it (CR 605.4a; T-182a).
   */
  readonly manaAbility?: boolean;
}

export interface AbilityRuntime {
  /** The abilities of a face, or "manual" when the runtime can't read the card at all. */
  abilitiesOf(card: CompactCard, face: number): readonly Ability[] | "manual";
  /** Resolve a spell or ability (CR 608). Called once per object; a manual window keeps it resolving. */
  resolve(state: GameState, object: StackDetail, kit: RuntimeKit): Resolution;
  /** Abilities that trigger on an event (CR 603.2). */
  triggersFor(state: GameState, event: TriggerEvent): readonly TriggerInstance[];
  /**
   * Optional (T-172): a seat answered an `effect` decision, or finished a manual window the runtime opened in the
   * middle of a resolution. Returns how the resolution goes on, or null when the decision isn't the runtime's
   * (the engine's default handling applies). Refusals of a malformed answer are thrown as engine refusals.
   */
  answer?(state: GameState, decision: Decision, answer: DecisionAnswer, kit: RuntimeKit): Resolution | null;
  /** Optional (T-172): continuous effects for the current board (CR 613), recomputed as the board changes. */
  continuous?(state: GameState): ContinuousMods | undefined;
  /**
   * Optional (T-180): "until end of turn" effects the runtime keeps end in the cleanup step (CR 514.2), e.g.
   * control gained until end of turn goes back. Returns the state with them undone.
   */
  endOfTurn?(state: GameState, kit: RuntimeKit): GameState;
  /**
   * Optional (T-182b): statics the runtime doesn't apply that change whether abilities trigger (Torpor Orb,
   * Hushbringer, Panharmonicon). The engine's own triggers (evoke's sacrifice) become a "check this trigger"
   * reminder while any is on the battlefield, like the runtime's.
   */
  triggerChecks?(state: GameState): readonly { readonly name: string; readonly text: string }[];
  /**
   * Optional (T-182a): a restriction on activating this ability that only the runtime knows (a Class's
   * "Level N" needs level N-1, CR 717.2a). Null when it may be activated.
   */
  activationProblem?(
    state: GameState,
    card: TableCard,
    ability: Ability,
  ): { readonly reason: string; readonly cr: string } | null;
}

const LOYALTY = /^([+−-]?)(\d+|X)$/;
const SELF =
  /\bthis (?:artifact|creature|land|enchantment|permanent|planeswalker|card|Equipment|Vehicle|Aura)\b/gi;

function selfCost(cost: string, name: string): string {
  const short = name.includes(", ") ? name.slice(0, name.indexOf(", ")) : name;
  return cost.split(name).join("~").split(short).join("~").replace(SELF, "~").trim();
}

/** Per card object (identity, not oracle id), released with the card data. */
const abilityCache = new WeakMap<CompactCard, Map<number, readonly Ability[]>>();

/** The default reading of a face's abilities: mana abilities, loyalty, activated abilities and Equip. */
export function defaultAbilities(card: CompactCard, face: number): readonly Ability[] {
  let perCard = abilityCache.get(card);
  if (!perCard) {
    perCard = new Map();
    abilityCache.set(card, perCard);
  }
  const hit = perCard.get(face);
  if (hit) return hit;
  const out: Ability[] = [];
  const name = card.name.split(" // ")[face] ?? card.name;
  for (const m of manaProfile(card, face).abilities) {
    if (m.zone !== "battlefield") continue;
    out.push({
      index: out.length,
      kind: "mana",
      text: m.text,
      cost: "",
      speed: "instant",
      mana: m,
      targets: [],
      effect: "mana",
    });
  }
  const planeswalker = typesOf(card, face).types.includes("Planeswalker");
  for (const a of faceAbilities(card, face)) {
    // Equip and Fortify come from the targeting parser as "Attach to … target …" with the cost (CR 702.6a).
    const equip = a.kind === "keyword" && a.cost !== undefined && /^(?:Equip\b|Attach to\b)/i.test(a.text);
    if (a.kind !== "activated" && !equip) continue;
    // The targeting parser keeps the cost apart from the text: the mana reading needs the whole line, or every
    // mana ability would also be offered as a stack ability (CR 605.3b).
    const parsedMana =
      a.kind === "activated"
        ? mana.parseManaAbilityLine(
            a.cost !== undefined && !a.text.includes(":") ? `${a.cost}: ${a.text}` : a.text,
          )
        : undefined;
    if (parsedMana && "ability" in parsedMana) continue;
    const rawCost = a.cost ?? /\{[^}]+\}(?:\{[^}]+\})*/.exec(a.text)?.[0] ?? "";
    const cost = selfCost(rawCost, name);
    const loyalty = planeswalker ? LOYALTY.exec(cost.trim()) : null;
    const unparsed = a.unparsed.length > 0;
    // CR 717.2a: a class level bar ("{2}{U}: Level 2") is activated only as a sorcery.
    const classLevel = /^Level \d+$/.test(a.text.trim()) && /\bClass\b/.test(card.type);
    const sorcery = equip || classLevel || /activate only as a sorcery/i.test(a.text);
    const once = /activate only once each turn/i.test(a.text);
    const base = {
      index: out.length,
      text: a.text,
      cost,
      speed: sorcery ? ("sorcery" as const) : ("instant" as const),
      ...(once ? { maxPerTurn: 1 } : {}),
      targets: unparsed ? [] : a.targets,
      ...(unparsed ? { targetsUnparsed: true } : {}),
    };
    if (parsedMana && "manual" in parsedMana) {
      out.push({ ...base, kind: "manual", effect: "manual" });
    } else if (loyalty) {
      const sign = loyalty[1] === "+" ? 1 : loyalty[1] === "" && loyalty[2] === "0" ? 1 : -1;
      const amount = loyalty[2] === "X" ? "X" : sign * Number(loyalty[2]);
      out.push({ ...base, kind: "loyalty", speed: "sorcery", loyalty: amount, effect: "manual" });
    } else {
      out.push({ ...base, kind: "activated", effect: equip ? "equip" : "manual" });
    }
  }
  perCard.set(face, out);
  return out;
}

/** Default runtime: no oracle-text effects (manual windows), no automatic triggers. */
export const defaultRuntime: AbilityRuntime = {
  abilitiesOf: defaultAbilities,
  resolve: (state, object, kit) => kit.defaultResolve(state, object),
  triggersFor: () => [],
};
