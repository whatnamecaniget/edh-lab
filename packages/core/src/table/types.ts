/**
 * Shared pod table: the state of a manually played Commander game, the actions players send, and the view
 * one player gets. Pure data (JSON-safe), so the host can store it and send views over the wire.
 *
 * Seats are 0-based. Library order is top first (index 0 = top card). Other piles are in arrival order.
 */

/** Zones every player has (CR 400.1). Exile and the command zone are kept per owner for display. */
export const PLAYER_ZONES = ["library", "hand", "battlefield", "graveyard", "exile", "command"] as const;
export type PlayerZone = (typeof PLAYER_ZONES)[number];
/** The stack is one shared pile (CR 405.1), kept as a plain list: nothing resolves it automatically. */
export type TableZone = PlayerZone | "stack";

/** Hidden zones (CR 400.2): their cards never reach another player's view. */
export const HIDDEN_ZONES: readonly TableZone[] = ["library", "hand"];

/** What a card is. Identity is Scryfall `oracle_id`; `printingId` is the Scryfall `id` for the image. */
export interface TableFace {
  oracleId: string;
  name: string;
  printingId?: string;
  /** Colour identity (WUBRG letters); only read on commanders (CR 903.4). */
  ci?: string;
}

/** One object on the table. */
export interface TableCard {
  /** Object id, unique in the game. A card gets a new id each time it changes zone (CR 400.7). */
  readonly id: number;
  readonly owner: number;
  /** Who controls it on the battlefield or the stack; the owner elsewhere. */
  readonly controller: number;
  readonly face: TableFace;
  /** Tokens cease to exist when they leave the battlefield (CR 111.7, 704.5d). */
  readonly token: boolean;
  /** Index into the owner's commanders, or null. The designation survives zone changes (CR 903.3). */
  readonly commander: number | null;
  readonly tapped: boolean;
  /** Face-down cards show no face to players other than their controller (CR 708.2, 708.5). */
  readonly faceDown: boolean;
  /** Counter kind → count (only positive counts are kept). */
  readonly counters: Readonly<Record<string, number>>;
  /** Id of the permanent this one is attached to (Aura, Equipment, Fortification), or null. */
  readonly attachedTo: number | null;
  /**
   * Face down in exile only: the player who exiled it, who may look at it (hideaway, foretell, Gonti). CR 708.5
   * lets nobody else see it, its owner included.
   */
  readonly exiledBy?: number;
}

/** A card shown to every player (CR 708.9: a face-down card leaving the battlefield or the stack). */
export interface TableReveal {
  readonly owner: number;
  readonly face: TableFace;
}

export type Zones = Readonly<Record<PlayerZone, readonly TableCard[]>>;

export interface TablePlayer {
  readonly seat: number;
  readonly name: string;
  readonly life: number;
  /** The designated commanders (one, or two with partner); public. */
  readonly commanders: readonly TableFace[];
  /** Times each commander was cast from the command zone (CR 903.8). */
  readonly commanderCasts: readonly number[];
  /** Combat damage taken from each commander: `commanderDamage[seat][commanderIndex]` (CR 903.10a). */
  readonly commanderDamage: readonly (readonly number[])[];
  /** Player counters (poison, energy, experience, ...). */
  readonly counters: Readonly<Record<string, number>>;
  /** Mulligans taken (CR 103.5). */
  readonly mulligans: number;
  /** Tried to draw from an empty library (CR 704.5b). */
  readonly drewFromEmpty: boolean;
  readonly zones: Zones;
}

/** A player looking at cards in a library (search, scry, "look at the top N"). */
export interface TableLook {
  readonly viewer: number;
  /** Whose library. */
  readonly library: number;
  /** The cards seen when the look started; only those still in that library are shown. */
  readonly ids: readonly number[];
  /**
   * A look at the top N shows those cards in library order (the looker knows it); a search ("all") shows
   * them sorted by name, so it never gives away the order of a whole library.
   */
  readonly inOrder: boolean;
}

/**
 * How one pile changed, splice style: in the newer pile, `count` cards from `at` replaced `cards`. Undo puts
 * `cards` back. A draw stores one card, not the library.
 */
export interface PileChange {
  readonly at: number;
  readonly count: number;
  readonly cards: readonly TableCard[];
}

/** The player fields an action can change, apart from the zones. */
export type PlayerFields = Pick<
  TablePlayer,
  "life" | "commanderCasts" | "commanderDamage" | "counters" | "mulligans" | "drewFromEmpty"
>;

export interface PlayerChange {
  readonly seat: number;
  /** The fields before the action, when any of them changed. */
  readonly fields?: PlayerFields;
  readonly zones?: Partial<Readonly<Record<PlayerZone, PileChange>>>;
}

/** What one action changed, as the values before it: enough to undo it, and no more. */
export interface TableChange {
  readonly shuffles: number;
  readonly turn: number;
  readonly active: number;
  readonly stack?: PileChange;
  /** The looks before the action, when they changed. */
  readonly looks?: readonly TableLook[];
  /** The reveals before the action, when they changed. */
  readonly revealed?: readonly TableReveal[];
  readonly players: readonly PlayerChange[];
}

/** Everything `apply` needs to undo one action. */
export interface UndoEntry {
  readonly actor: number;
  readonly type: TableAction["type"];
  /** The action showed hidden cards to someone (draw, mulligan, shuffle, look, moves out of a library). */
  readonly reveals: boolean;
  readonly before: TableChange;
}

export interface TableState {
  readonly v: 1;
  /** Seeds every shuffle; never leaves the host (`viewFor` drops it). */
  readonly seed: number;
  /** Shuffles so far: shuffle n uses stream n of `seed`, so the same state and action give the same order. */
  readonly shuffles: number;
  readonly nextId: number;
  /** 0 before the first turn (mulligans); then counts every player's turns. */
  readonly turn: number;
  readonly active: number;
  readonly firstPlayer: number;
  readonly players: readonly TablePlayer[];
  /** Top of the stack is the last card. */
  readonly stack: readonly TableCard[];
  readonly looks: readonly TableLook[];
  /**
   * Public reveals, most recent last, at most `REVEAL_LIMIT`. Face and owner only: never the card's id, since
   * a revealed card may now be in a hidden zone.
   */
  readonly revealed: readonly TableReveal[];
  /** Most recent last; at most `UNDO_LIMIT` entries. */
  readonly undo: readonly UndoEntry[];
}

/** Where a moved card goes. */
export interface Destination {
  zone: TableZone;
  /**
   * Battlefield and stack: the controller. By default a card already on the battlefield or the stack keeps its
   * controller (a spell resolving, a permanent moved about), and a card from any other zone comes under the
   * actor's control (CR 110.2: the player under whose control it entered). Hand, library, graveyard, exile and
   * command zone always belong to the card's owner (CR 400.3), so this is ignored there.
   */
  player?: number;
  /** Position in the pile: 0 = first (the top of a library), "last" = the end (bottom of a library). */
  at?: number | "last";
}

/**
 * What a player asks for. Plain data from the wire: `apply` checks every field. Whether the actor may touch
 * another player's things is not part of the action (see `ApplyOptions`), so a guest cannot grant it.
 */
export type TableAction =
  | { type: "draw"; player?: number; count?: number }
  | { type: "mulligan"; player?: number }
  | { type: "shuffle"; player?: number }
  /** Look at the top `count` cards of a library, or all of it (a search); 0 stops looking at it. */
  | { type: "look"; player?: number; count: number | "all" }
  | {
      type: "move";
      /** Card ids, or the top `count` cards of `library`'s library (top card first). */
      cards: readonly number[] | { library: number; count: number };
      to: Destination;
      faceDown?: boolean;
    }
  | { type: "tap"; cards: readonly number[]; tapped: boolean }
  | { type: "face"; cards: readonly number[]; faceDown: boolean }
  | { type: "attach"; card: number; to: number | null }
  | { type: "counter"; target: { card: number } | { player: number }; kind: string; delta: number }
  | { type: "token"; face: TableFace; player?: number; count?: number; tapped?: boolean }
  | { type: "life"; player?: number; delta: number }
  | { type: "commanderDamage"; player?: number; from: number; commander: number; delta: number }
  | { type: "tax"; player?: number; commander: number; delta: number }
  | { type: "passTurn" }
  | { type: "undo" };

/**
 * Why `apply` refused an action; the UI maps each code to its own copy.
 * - not-seated: the actor is not a seat (a spectator).
 * - bad-action: unknown type, or a field of the wrong type or out of range.
 * - no-player, no-card, no-commander: the action names something that is not there. A card the actor cannot
 *   see (another player's hand, a library card they are not looking at) is "no-card" too, checked before
 *   anything else about it, so a refusal never tells hidden cards from missing ones.
 * - wrong-zone: the card is not where the action works (tap off the battlefield, attach to a card in hand).
 * - not-yours: it touches another player's cards, life, counters or library without `allowed`.
 * - attach-loop: an attachment would end up attached to itself.
 * - not-your-turn: pass turn by someone other than the active player.
 * - mulligan-started, mulligan-limit: a mulligan after turn 0, or one more after the hand to keep is already
 *   down to zero cards (seven to put on the bottom).
 * - nothing-to-undo, not-your-undo, undo-reveals: see `apply` on undo.
 * - too-many: past a cap that keeps the state bounded (tokens per action or per player, objects in the game,
 *   counter kinds on one card or player; see apply.ts).
 */
export const TABLE_ERRORS = [
  "not-seated",
  "bad-action",
  "no-player",
  "no-card",
  "no-commander",
  "wrong-zone",
  "not-yours",
  "attach-loop",
  "not-your-turn",
  "mulligan-started",
  "mulligan-limit",
  "nothing-to-undo",
  "not-your-undo",
  "undo-reveals",
  "too-many",
] as const;
export type TableError = (typeof TABLE_ERRORS)[number];

export interface ApplyOptions {
  /**
   * Lets the actor touch another player's cards, life or library, pass the turn for someone, or undo what
   * someone else did or what showed hidden cards. Only the host sets it, after the affected player agreed;
   * it is never read from a guest's message. Only `true` counts.
   */
  allowed?: boolean;
}

export type ApplyResult = { ok: true; state: TableState } | { ok: false; error: TableError };

export interface TablePlayerSetup {
  name: string;
  /** The deck without its commanders. */
  deck: readonly TableFace[];
  commanders: readonly TableFace[];
}

export interface TableSetup {
  seed: number;
  players: readonly TablePlayerSetup[];
  /** Seat that takes the first turn (default 0). */
  firstPlayer?: number;
}

/** A card as one player sees it. `face` is null when that player may not see it (face down). */
export interface CardView {
  id: number;
  owner: number;
  controller: number;
  face: TableFace | null;
  token: boolean;
  commander: number | null;
  tapped: boolean;
  faceDown: boolean;
  counters: Record<string, number>;
  attachedTo: number | null;
}

export interface PlayerView {
  seat: number;
  name: string;
  life: number;
  commanders: TableFace[];
  commanderCasts: number[];
  commanderDamage: number[][];
  counters: Record<string, number>;
  mulligans: number;
  lost: boolean;
  /**
   * Size, plus the cards the viewer is looking at: in library order (top first) after a look at the top,
   * sorted by name after a search (`inOrder` false), never the order of the whole library.
   */
  library: { count: number; seen: CardView[]; inOrder: boolean };
  /** `cards` only in the viewer's own view, otherwise null. */
  hand: { count: number; cards: CardView[] | null };
  battlefield: CardView[];
  graveyard: CardView[];
  exile: CardView[];
  command: CardView[];
}

export interface TableView {
  /** The viewer's seat (-1 or any non-seat: a spectator who sees no hidden cards). */
  you: number;
  turn: number;
  active: number;
  firstPlayer: number;
  players: PlayerView[];
  stack: CardView[];
  /** Cards revealed to everyone (CR 708.9), most recent last; no ids. */
  revealed: TableReveal[];
  /** What undo would take back, or null. */
  undo: { actor: number; type: TableAction["type"] } | null;
}
