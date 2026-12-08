/**
 * Editing a built deck: add, remove and swap cards. Each edit returns a new BuiltDeck (the input is not
 * changed) with validation, stats, role report and shortfalls recomputed. Edits are not refused: an
 * illegal edit (an off-colour card, a second copy) shows up in `validation.errors`.
 */
import type { CompactCard } from "../card.ts";
import { isBasicLand, isLand } from "../card-helpers.ts";
import type { RolesInput } from "../rank/types.ts";
import { finaliseDeck } from "./stats.ts";
import { BUILD_ROLES, cleanRoles, DEFAULT_ROLE_TAGS } from "./targets.ts";
import type { BuildPick, BuildRole, BuiltDeck, PickSource } from "./types.ts";

export interface AddOptions {
  /** Default: "basic" for basic lands, otherwise "owned". */
  source?: PickSource;
  /** EUR per copy; default the card's price (0 for basic lands). */
  eur?: number | null;
  /** Tagger tags per role; roles left out keep DEFAULT_ROLE_TAGS. */
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
}

function rolesOf(oid: string, roles: RolesInput, tags: AddOptions["roleTags"]): BuildRole[] {
  return BUILD_ROLES.filter((role) =>
    (tags?.[role] ?? DEFAULT_ROLE_TAGS[role]).some((t) => roles[t]?.includes(oid)),
  );
}

function rebuild(deck: BuiltDeck, picks: BuildPick[]): BuiltDeck {
  const hasData = Object.fromEntries(deck.roles.map((r) => [r.role, r.status !== "no-data"])) as Record<
    BuildRole,
    boolean
  >;
  const next = finaliseDeck(
    {
      commanders: deck.commanders,
      colourIdentity: deck.colourIdentity,
      picks,
      targets: deck.targets,
      seed: deck.seed,
    },
    hasData,
  );
  // The builder's upgrades (T-149) stay listed while the card is still in the deck.
  if (deck.upgrades) {
    const inDeck = new Set(picks.map((p) => p.card.oid));
    next.upgrades = deck.upgrades.filter((u) => inDeck.has(u.card.oid));
  }
  if (deck.upgradeStop !== undefined) next.upgradeStop = deck.upgradeStop;
  return next;
}

/** Adds one copy of `card`. A basic land already in the deck gets one more copy (CR 903.5b). */
export function addCard(
  deck: BuiltDeck,
  card: CompactCard,
  roles: RolesInput,
  opts: AddOptions = {},
): BuiltDeck {
  const basic = isBasicLand(card);
  const at = basic ? deck.picks.findIndex((p) => p.card.oid === card.oid) : -1;
  const existing = deck.picks[at];
  if (existing) {
    const picks = [...deck.picks];
    picks[at] = { ...existing, qty: existing.qty + 1 };
    return rebuild(deck, picks);
  }
  return rebuild(deck, [...deck.picks, newPick(card, roles, opts)]);
}

/** A new pick for `card`, as added by hand. */
function newPick(card: CompactCard, roles: RolesInput, opts: AddOptions): BuildPick {
  const basic = isBasicLand(card);
  const source = opts.source ?? (basic ? "basic" : "owned");
  const eur = opts.eur !== undefined ? opts.eur : basic ? 0 : card.eur;
  return {
    card,
    qty: 1,
    source,
    why: "manual",
    reason:
      source === "buy"
        ? `Added by you. Buy${eur === null ? "" : ` for €${eur.toFixed(2)}`}.`
        : "Added by you.",
    roles: cleanRoles(rolesOf(card.oid, roles, opts.roleTags), isLand(card), card),
    eur,
    land: isLand(card),
  };
}

/** Removes one copy of the card with this oracle id (a basic land loses one copy). Unknown ids: no change. */
export function removeCard(deck: BuiltDeck, oid: string): BuiltDeck {
  const at = deck.picks.findIndex((p) => p.card.oid === oid);
  const existing = deck.picks[at];
  if (!existing) return rebuild(deck, [...deck.picks]);
  const picks = [...deck.picks];
  if (existing.qty > 1) picks[at] = { ...existing, qty: existing.qty - 1 };
  else picks.splice(at, 1);
  return rebuild(deck, picks);
}

/**
 * Several swaps at once, with one revalidation: each removes one copy of `outOid` and adds `card` (one
 * copy of a basic land more when it is already in the deck). Each new pick is passed to `decorate`.
 */
export function swapMany(
  deck: BuiltDeck,
  swaps: readonly { outOid: string; card: CompactCard; opts?: AddOptions }[],
  roles: RolesInput,
  decorate: (pick: BuildPick, i: number) => BuildPick = (p) => p,
): BuiltDeck {
  const picks = [...deck.picks];
  swaps.forEach((s, i) => {
    const at = picks.findIndex((p) => p.card.oid === s.outOid);
    const out = picks[at];
    if (out) {
      if (out.qty > 1) picks[at] = { ...out, qty: out.qty - 1 };
      else picks.splice(at, 1);
    }
    const basic = isBasicLand(s.card);
    const have = basic ? picks.findIndex((p) => p.card.oid === s.card.oid) : -1;
    const existing = picks[have];
    if (existing) picks[have] = { ...existing, qty: existing.qty + 1 };
    else picks.push(decorate(newPick(s.card, roles, s.opts ?? {}), i));
  });
  return rebuild(deck, picks);
}

/** Removes one copy of `outOid` and adds `card`. */
export function swapCards(
  deck: BuiltDeck,
  outOid: string,
  card: CompactCard,
  roles: RolesInput,
  opts: AddOptions = {},
): BuiltDeck {
  return addCard(removeCard(deck, outOid), card, roles, opts);
}
