/**
 * Target legality (CR 115, 601.2c, 608.2b): whether a player or object can be chosen for a target spec, which
 * candidates the UI should highlight, whether a spell can be cast or a mode chosen at all, ward triggers, and
 * the check on resolution (a spell or ability whose targets are all illegal doesn't resolve).
 */

import { expandPerPlayer } from "./parse.ts";
import type { Quality, QualitySource, TargetingProfile, WardCost } from "./qualities.ts";
import { restrictionForbids, sourceHasQuality, targetingProfile } from "./qualities.ts";
import type {
  GameView,
  IllegalReason,
  NumberFilter,
  ObjectFilter,
  ParsedAbility,
  PlayerRef,
  TargetCandidate,
  TargetCheck,
  TargetContext,
  TargetObject,
  TargetOption,
  TargetPlayer,
  TargetRef,
  TargetSpec,
} from "./types.ts";

const LEGAL: TargetCheck = { legal: true };
const illegal = (reason: IllegalReason, rule: string, detail: string): TargetCheck => ({
  legal: false,
  reason,
  rule,
  detail,
});

/** Subtypes that are not creature types: a changeling does not get these (CR 702.73a, 205.3). */
const NON_CREATURE_SUBTYPES = new Set([
  "Aura",
  "Cartouche",
  "Case",
  "Class",
  "Curse",
  "Role",
  "Room",
  "Rune",
  "Saga",
  "Shard",
  "Shrine",
  "Equipment",
  "Fortification",
  "Vehicle",
  "Attraction",
  "Contraption",
  "Spacecraft",
  "Blood",
  "Clue",
  "Food",
  "Gold",
  "Incubator",
  "Junk",
  "Map",
  "Powerstone",
  "Treasure",
  "Lander",
  "Plains",
  "Island",
  "Swamp",
  "Mountain",
  "Forest",
  "Desert",
  "Gate",
  "Lair",
  "Locus",
  "Mine",
  "Power-Plant",
  "Tower",
  "Urza's",
  "Cave",
  "Sphere",
  "Town",
  "Planet",
  "Arcane",
  "Adventure",
  "Lesson",
  "Trap",
  "Omen",
  "Siege",
]);

/**
 * Opponents (CR 102.2, 102.3): in free-for-all Commander every other player; in team variants, players on
 * another team.
 */
export function isOpponent(a: string, b: string, players: readonly TargetPlayer[] = []): boolean {
  if (a === b) return false;
  const ta = players.find((p) => p.id === a)?.team;
  const tb = players.find((p) => p.id === b)?.team;
  return !(ta !== undefined && ta === tb);
}

/** Whether a player id satisfies a player reference; unknown (not yet chosen) references pass. */
export function playerMatches(ref: PlayerRef, playerId: string, ctx: TargetContext): boolean {
  const you = ctx.source.controller;
  switch (ref.rel) {
    case "any":
      return true;
    case "you":
      return playerId === you;
    case "notYou":
      return playerId !== you;
    case "opponent":
      return isOpponent(you, playerId, ctx.players);
    case "defending":
      return ctx.defendingPlayer === undefined || ctx.defendingPlayer === playerId;
    case "contextPlayer":
      return ctx.contextPlayer === undefined || ctx.contextPlayer === playerId;
    case "perPlayer":
      return true;
    case "player":
      return playerId === ref.id;
    case "spec": {
      const chosen = ctx.chosen?.[ref.spec]?.filter((r) => r.kind === "player") ?? [];
      return chosen.length === 0 || chosen.some((r) => r.id === playerId);
    }
  }
}

function compare(actual: number | undefined, f: NumberFilter, ctx: TargetContext): boolean {
  if (actual === undefined) return false;
  const v = f.value === "X" ? (ctx.x ?? 0) : f.value;
  switch (f.op) {
    case ">=":
      return actual >= v;
    case "<=":
      return actual <= v;
    case "=":
      return actual === v;
    case "<":
      return actual < v;
    case ">":
      return actual > v;
  }
}

function hasSubtype(obj: TargetObject, sub: string, profile: TargetingProfile): boolean {
  if (obj.subtypes.includes(sub)) return true;
  // CR 702.73a: a changeling is every creature type
  return profile.keywords.includes("changeling") && !NON_CREATURE_SUBTYPES.has(sub);
}

/** Why an object fails a filter, or undefined when it passes. */
export function filterMismatch(
  f: ObjectFilter,
  obj: TargetObject,
  ctx: TargetContext,
  profile: TargetingProfile = targetingProfile(obj.abilities, obj.name),
): string | undefined {
  for (const t of f.types ?? []) if (!obj.types.includes(t)) return `not a ${t.toLowerCase()}`;
  for (const t of f.notTypes ?? []) if (obj.types.includes(t)) return `is a ${t.toLowerCase()}`;
  for (const s of f.subtypes ?? []) if (!hasSubtype(obj, s, profile)) return `not a ${s}`;
  for (const s of f.notSubtypes ?? []) if (hasSubtype(obj, s, profile)) return `is a ${s}`;
  for (const s of f.supertypes ?? []) if (!obj.supertypes.includes(s)) return `not ${s.toLowerCase()}`;
  for (const s of f.notSupertypes ?? []) if (obj.supertypes.includes(s)) return `is ${s.toLowerCase()}`;
  const c = f.colours;
  if (c) {
    if (c.anyOf && ![...c.anyOf].some((x) => obj.colours.includes(x))) return "wrong colour";
    if (c.noneOf && [...c.noneOf].some((x) => obj.colours.includes(x))) return "wrong colour";
    if (c.colourless === true && obj.colours.length > 0) return "not colourless";
    if (c.colourless === false && obj.colours.length === 0) return "colourless";
    if (c.multicoloured && obj.colours.length < 2) return "not multicoloured";
    if (c.monocoloured && obj.colours.length !== 1) return "not monocoloured";
  }
  if (f.power && !compare(obj.power, f.power, ctx)) return "power";
  if (f.toughness && !compare(obj.toughness, f.toughness, ctx)) return "toughness";
  if (f.manaValue && !compare(obj.manaValue, f.manaValue, ctx)) return "mana value";
  for (const k of f.keywords ?? []) if (!profile.keywords.includes(k)) return `no ${k}`;
  for (const k of f.notKeywords ?? []) if (profile.keywords.includes(k)) return `has ${k}`;
  if (f.tapped !== undefined && (obj.tapped ?? false) !== f.tapped) return f.tapped ? "untapped" : "tapped";
  if (f.attacking === true && !obj.attacking) return "not attacking";
  if (
    f.attacking === "you" &&
    !(obj.attacking?.defenderKind === "player" && obj.attacking.defender === ctx.source.controller)
  )
    return "not attacking you";
  if (f.blocking !== undefined && (obj.blocking ?? false) !== f.blocking) return "not blocking";
  if (f.attackingOrBlocking && !obj.attacking && !obj.blocking) return "not attacking or blocking";
  if (f.unblocked && (!obj.attacking || obj.blocked)) return "not unblocked";
  if (f.faceDown !== undefined && (obj.faceDown ?? false) !== f.faceDown) return "face";
  if (f.token !== undefined && (obj.token ?? false) !== f.token) return f.token ? "not a token" : "a token";
  if (f.commander !== undefined && (obj.isCommander ?? false) !== f.commander) return "commander";
  if (
    f.historic &&
    !(obj.types.includes("Artifact") || obj.supertypes.includes("Legendary") || obj.subtypes.includes("Saga"))
  )
    return "not historic";
  if (f.counter) {
    const counts = obj.counters ?? {};
    const ok = f.counter === "any" ? Object.values(counts).some((n) => n > 0) : (counts[f.counter] ?? 0) > 0;
    if (!ok) return "no counter";
  }
  if (f.chosenType && !(ctx.chosenType && hasSubtype(obj, ctx.chosenType, profile)))
    return "not the chosen type";
  if (f.chosenColour && !(ctx.chosenColour && obj.colours.includes(ctx.chosenColour)))
    return "not the chosen colour";
  if (f.singleTarget && obj.targetCount !== 1) return "not a single target";
  if (f.dealtDamageThisTurn && !obj.dealtDamageThisTurn) return "not dealt damage this turn";
  if (f.enteredThisTurn && !obj.enteredThisTurn) return "didn't enter this turn";
  if (f.controller && !playerMatches(f.controller, obj.controller, ctx)) return "wrong controller";
  if (f.owner && !playerMatches(f.owner, obj.owner, ctx)) return "wrong owner";
  return undefined;
}

function optionZoneFits(o: TargetOption, obj: TargetObject): boolean {
  switch (o.kind) {
    case "player":
      return false;
    case "permanent":
      return obj.zone === "battlefield";
    case "spell":
      return obj.zone === "stack" && (obj.stackKind ?? "spell") === "spell";
    case "ability":
      return (
        obj.zone === "stack" &&
        obj.stackKind !== undefined &&
        obj.stackKind !== "spell" &&
        o.abilityKinds.includes(obj.stackKind)
      );
    case "card":
      return obj.zone === o.zone;
  }
}

function sourceQualities(ctx: TargetContext): QualitySource {
  return {
    colours: ctx.source.colours,
    types: ctx.source.types,
    subtypes: ctx.source.subtypes ?? [],
    supertypes: ctx.source.supertypes ?? [],
    kind: ctx.source.kind,
    ...(ctx.source.manaValue !== undefined ? { manaValue: ctx.source.manaValue } : {}),
  };
}

/** Hexproof, shroud, protection and "can't be the target" checks shared by players and permanents. */
function protectionCheck(
  profile: TargetingProfile,
  controllerOfTarget: string,
  ctx: TargetContext,
): TargetCheck {
  const src = sourceQualities(ctx);
  const byOpponent = isOpponent(controllerOfTarget, ctx.source.controller, ctx.players);
  if (profile.shroud) return illegal("shroud", "CR 702.18a", "shroud");
  if (profile.hexproof && byOpponent) return illegal("hexproof", "CR 702.11b", "hexproof");
  const known = (q: Quality) => q.kind !== "unknown" && sourceHasQuality(src, q);
  if (byOpponent && profile.hexproofFrom.some(known))
    return illegal("hexproof", "CR 702.11d", "hexproof from a quality the source has");
  if (profile.protections.some(known)) return illegal("protection", "CR 702.16b", "protection");
  const isSpell = ctx.source.kind === "spell";
  if (profile.restrictions.some((r) => !r.unknown && restrictionForbids(r, src, isSpell, byOpponent)))
    return illegal("restriction", "CR 101.2", "can't be the target of this");
  // fail safe: an ability we could not read is assumed to apply; the engine offers "resolve manually"
  const unknownHex = byOpponent ? profile.hexproofFrom.find((q) => q.kind === "unknown") : undefined;
  const unknownProt = profile.protections.find((q) => q.kind === "unknown");
  const unknownLine = profile.restrictions.find((r) => r.unknown);
  if (unknownHex || unknownProt || unknownLine) {
    const what =
      unknownLine?.unknown ?? (unknownProt?.kind === "unknown" ? `protection from ${unknownProt.text}` : "");
    const hex = unknownHex?.kind === "unknown" ? `hexproof from ${unknownHex.text}` : "";
    return illegal(
      "unparsed",
      unknownLine ? "CR 101.2" : unknownProt ? "CR 702.16a" : "CR 702.11d",
      `resolve manually: ${what || hex}`,
    );
  }
  return LEGAL;
}

export interface CheckOptions {
  /** "choose" (casting or putting on the stack, CR 601.2c) or "resolve" (CR 608.2b): duplicates are only checked when choosing. */
  readonly phase?: "choose" | "resolve";
}

function sameRef(a: TargetRef, kind: "player" | "object", id: string): boolean {
  return a.kind === kind && a.id === id;
}

function choiceConflicts(
  spec: TargetSpec,
  kind: "player" | "object",
  id: string,
  ctx: TargetContext,
): TargetCheck {
  const chosen = ctx.chosen ?? {};
  if ((chosen[spec.id] ?? []).some((r) => sameRef(r, kind, id)))
    return illegal("duplicate", "CR 115.3", "already chosen for this target");
  for (const other of spec.distinctFrom ?? [])
    if ((chosen[other] ?? []).some((r) => sameRef(r, kind, id)))
      return illegal("duplicate", "CR 115.3", "must be another target");
  return LEGAL;
}

/**
 * Whether a candidate is a legal target for one spec (CR 115, 601.2c). Checks kind and zone (115.2), the
 * filter, phasing (702.26b), a spell targeting itself (115.5), "another" (the source), hexproof, shroud,
 * protection and restrictions, and — while choosing — duplicates within one "target" word and "other target".
 */
export function isLegalTarget(
  spec: TargetSpec,
  candidate: TargetCandidate,
  ctx: TargetContext,
  options: CheckOptions = {},
): TargetCheck {
  const choosing = (options.phase ?? "choose") === "choose";
  if (candidate.kind === "player") {
    const p = candidate.player;
    if (p.left) return illegal("left-game", "CR 800.4a", "left the game");
    const playerOptions = spec.options.filter((o) => o.kind === "player");
    if (playerOptions.length === 0) return illegal("kind", "CR 115.1", "this target is not a player");
    if (!playerOptions.some((o) => o.kind === "player" && playerMatches(o.who, p.id, ctx)))
      return illegal("filter", "CR 115.1", "wrong player");
    const prot = protectionCheck(targetingProfile(p.abilities), p.id, ctx);
    if (!prot.legal) return prot;
    return choosing ? choiceConflicts(spec, "player", p.id, ctx) : LEGAL;
  }

  const obj = candidate.object;
  if (obj.phasedOut) return illegal("phased-out", "CR 702.26b", "phased out");
  if (
    obj.zone === "stack" &&
    (obj.id === ctx.source.stackId || (ctx.source.kind === "spell" && obj.id === ctx.source.id))
  )
    return illegal("self", "CR 115.5", "a spell or ability can't target itself");
  if (spec.excludeSource && obj.id === ctx.source.id)
    return illegal("source", "CR 115.1", "must be another object");

  const fitting = spec.options.filter((o) => optionZoneFits(o, obj));
  if (fitting.length === 0) return illegal("zone", "CR 115.2", `can't target an object in the ${obj.zone}`);
  const profile = targetingProfile(obj.abilities, obj.name);
  let mismatch: string | undefined;
  const matched = fitting.some((o) => {
    if (o.kind === "player") return false;
    const m = filterMismatch(o.filter, obj, ctx, profile);
    if (m && mismatch === undefined) mismatch = m;
    return m === undefined;
  });
  if (!matched) return illegal("filter", "CR 115.1", mismatch ?? "does not match");

  // abilities of permanents work on the battlefield only (CR 113.6): hexproof etc. don't apply to cards or spells
  if (obj.zone === "battlefield") {
    const prot = protectionCheck(profile, obj.controller, ctx);
    if (!prot.legal) return prot;
  }
  if (!choosing) return LEGAL;
  const conflict = choiceConflicts(spec, "object", obj.id, ctx);
  if (!conflict.legal) return conflict;
  const chosenHere = (ctx.chosen?.[spec.id] ?? []).filter((r) => r.kind === "object");
  if (spec.differentControllers || spec.sameOwner) {
    for (const r of chosenHere) {
      const other = ctx.view?.objects.find((o) => o.id === r.id);
      if (!other) continue;
      if (spec.differentControllers && other.controller === obj.controller)
        return illegal("filter", "CR 115.1", "needs a different controller");
      if (spec.sameOwner && other.owner !== obj.owner)
        return illegal("filter", "CR 115.1", "must share a graveyard");
    }
  }
  return LEGAL;
}

/** Every player and object in the view that is a legal choice for the spec, for highlighting. */
export function legalTargets(spec: TargetSpec, view: GameView, ctx: TargetContext): TargetRef[] {
  const c: TargetContext = { ...ctx, players: ctx.players ?? view.players, view };
  const out: TargetRef[] = [];
  for (const p of view.players) {
    if (isLegalTarget(spec, { kind: "player", player: p }, c).legal) out.push({ kind: "player", id: p.id });
  }
  for (const o of view.objects) {
    if (isLegalTarget(spec, { kind: "object", object: o }, c).legal) {
      out.push(o.zcc === undefined ? { kind: "object", id: o.id } : { kind: "object", id: o.id, zcc: o.zcc });
    }
  }
  return out;
}

/** How many targets the spec needs, with X filled in. */
export function targetCount(
  spec: TargetSpec,
  ctx: Pick<TargetContext, "x" | "kicked">,
): { min: number; max: number } {
  if (spec.variable === "X") return { min: ctx.x ?? 0, max: ctx.x ?? 0 };
  if (spec.variable === "upToX") return { min: 0, max: ctx.x ?? 0 };
  if (spec.variable === "kicks") return { min: ctx.kicked ?? 0, max: ctx.kicked ?? 0 };
  return { min: spec.min, max: spec.max ?? Number.POSITIVE_INFINITY };
}

/**
 * Whether legal targets exist for every required target at once (CR 601.2c; a spell can't be cast and a
 * mode can't be chosen without them, CR 700.2a; a triggered ability without them is removed, CR 603.3d).
 * Respects "another target" and one-object-per-word; searches with a small budget.
 */
export function canChooseTargets(specs: readonly TargetSpec[], view: GameView, ctx: TargetContext): boolean {
  const all = expandPerPlayer(specs, ctx.source.controller, ctx.players ?? view.players);
  const base = new Map(all.map((s) => [s.id, legalTargets(s, view, { ...ctx, chosen: {} })]));
  const objects = new Map(view.objects.map((o) => [o.id, o]));
  const slots: TargetSpec[] = [];
  for (const s of all) for (let k = 0; k < targetCount(s, ctx).min; k++) slots.push(s);
  if (slots.length === 0) return true;
  const key = (r: TargetRef) => `${r.kind}:${r.id}`;
  const chosen = new Map<string, TargetRef[]>();
  const has = (specId: string, k: string) => (chosen.get(specId) ?? []).some((r) => key(r) === k);
  let budget = 50000;
  const search = (n: number, from: number): boolean => {
    if (n === slots.length) return true;
    if (--budget < 0) return true; // too many combinations to rule out: let the player try
    const spec = slots[n] as TargetSpec;
    const sameAsPrev = n > 0 && slots[n - 1] === spec;
    const list = base.get(spec.id) ?? [];
    for (let i = sameAsPrev ? from : 0; i < list.length; i++) {
      const ref = list[i] as TargetRef;
      const k = key(ref);
      if (has(spec.id, k)) continue;
      if ((spec.distinctFrom ?? []).some((d) => has(d, k))) continue;
      if (ref.kind === "object" && (spec.differentControllers || spec.sameOwner)) {
        const o = objects.get(ref.id);
        const prev = (chosen.get(spec.id) ?? []).map((r) => objects.get(r.id));
        if (spec.differentControllers && prev.some((p) => p?.controller === o?.controller)) continue;
        if (spec.sameOwner && prev.some((p) => p?.owner !== o?.owner)) continue;
      }
      chosen.set(spec.id, [...(chosen.get(spec.id) ?? []), ref]);
      const ok = search(n + 1, i + 1);
      chosen.set(spec.id, (chosen.get(spec.id) ?? []).slice(0, -1));
      if (ok) return true;
    }
    return false;
  };
  return search(0, 0);
}

/** Modes that can be chosen (CR 700.2a: a mode whose targets can't all be chosen can't be chosen). */
export function legalModes(ability: ParsedAbility, view: GameView, ctx: TargetContext): number[] {
  return (ability.modes?.modes ?? [])
    .filter((m) => canChooseTargets([...ability.targets, ...m.targets], view, ctx))
    .map((m) => m.index);
}

export interface ResolutionCheck {
  /** CR 608.2b: every target is illegal, so the spell or ability doesn't resolve. */
  readonly fizzles: boolean;
  /** Targets that are still legal, by spec id; the effect only uses these. */
  readonly legal: Readonly<Record<string, readonly TargetRef[]>>;
  readonly illegal: readonly {
    readonly spec: string;
    readonly ref: TargetRef;
    readonly check: TargetCheck;
  }[];
}

function findCandidate(ref: TargetRef, view: GameView): TargetCandidate | TargetCheck {
  if (ref.kind === "player") {
    const p = view.players.find((x) => x.id === ref.id);
    return p ? { kind: "player", player: p } : illegal("missing", "CR 800.4a", "player is gone");
  }
  const o = view.objects.find((x) => x.id === ref.id);
  if (!o) return illegal("missing", "CR 400.7", "the object left its zone");
  if (ref.zcc !== undefined && o.zcc !== undefined && o.zcc !== ref.zcc)
    return illegal("new-object", "CR 400.7", "it changed zones and is a new object");
  return { kind: "object", object: o };
}

/**
 * Re-checks chosen targets as the spell or ability resolves (CR 608.2b). It doesn't resolve if all its
 * targets are illegal; otherwise it resolves and the illegal ones are left alone. Nothing to check (no
 * targets chosen) never fizzles.
 */
export function checkTargetsOnResolution(
  specs: readonly TargetSpec[],
  chosen: Readonly<Record<string, readonly TargetRef[]>>,
  view: GameView,
  ctx: TargetContext,
): ResolutionCheck {
  const c: TargetContext = { ...ctx, players: ctx.players ?? view.players, chosen, view };
  const legal: Record<string, TargetRef[]> = {};
  const bad: { spec: string; ref: TargetRef; check: TargetCheck }[] = [];
  let total = 0;
  const all = expandPerPlayer(specs, ctx.source.controller, c.players ?? [], { includeLeft: true });
  for (const spec of all) {
    legal[spec.id] = [];
    for (const ref of chosen[spec.id] ?? []) {
      total++;
      const cand = findCandidate(ref, view);
      const check = "legal" in cand ? cand : isLegalTarget(spec, cand, c, { phase: "resolve" });
      if (check.legal) (legal[spec.id] as TargetRef[]).push(ref);
      else bad.push({ spec: spec.id, ref, check });
    }
  }
  return { fizzles: total > 0 && bad.length === total, legal, illegal: bad };
}

/** A ward trigger (CR 702.21a): counter the spell or ability unless its controller pays the cost. */
export interface WardTrigger {
  /** The permanent with ward. */
  readonly permanent: string;
  /** Who controls the ward trigger. */
  readonly controller: string;
  /** Who must pay: the controller of the targeting spell or ability. */
  readonly payer: string;
  /** What gets countered: the spell, or the ability on the stack. */
  readonly counters: string;
  readonly cost: WardCost;
}

/**
 * Ward triggers caused by these targets (CR 702.21a): each targeted permanent with ward, controlled by an
 * opponent of the spell's or ability's controller, triggers once per ward instance. A permanent targeted
 * through several "target" words triggers once (it "becomes the target" once).
 */
export function wardTriggers(
  chosen: Readonly<Record<string, readonly TargetRef[]>>,
  view: GameView,
  ctx: TargetContext,
): WardTrigger[] {
  const seen = new Set<string>();
  const out: WardTrigger[] = [];
  for (const refs of Object.values(chosen)) {
    for (const ref of refs) {
      if (ref.kind !== "object" || seen.has(ref.id)) continue;
      seen.add(ref.id);
      const obj = view.objects.find((o) => o.id === ref.id);
      if (obj?.zone !== "battlefield") continue;
      if (!isOpponent(obj.controller, ctx.source.controller, ctx.players ?? view.players)) continue;
      for (const cost of targetingProfile(obj.abilities, obj.name).wards) {
        out.push({
          permanent: obj.id,
          controller: obj.controller,
          payer: ctx.source.controller,
          counters: ctx.source.stackId ?? ctx.source.id,
          cost,
        });
      }
    }
  }
  return out;
}

/** Resolves a ward trigger: the spell or ability is countered unless the cost was paid (CR 702.21a). */
export function resolveWard(_trigger: WardTrigger, paid: boolean): { readonly counter: boolean } {
  return { counter: !paid };
}
