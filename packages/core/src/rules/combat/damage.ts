/**
 * Combat damage (CR 510): who deals damage in which step (510.4 first strike / double strike), how damage is
 * divided (510.1, trample 702.19b, deathtouch 702.2c), what it does (120.3: life, poison, -1/-1 counters,
 * loyalty, defense; lifelink 702.15b; commander damage 903.10a), prevention by protection (702.16e), and the
 * state-based actions checked after each step (704.5a, c, f, g, h, i, v and 704.6c).
 */
import { buildLookup, hasKeyword, type Lookup, playerName, protectedFrom } from "./common.ts";
import type {
  AttackDeclaration,
  CombatAssignedDamage,
  CombatBattle,
  CombatCommanderDamage,
  CombatCreature,
  CombatDamageAssignmentMap,
  CombatDamageEvent,
  CombatDamageInput,
  CombatDamageResult,
  CombatDamageStepKind,
  CombatDamageStepResult,
  CombatDamageTarget,
  CombatDestroyed,
  CombatLifeGain,
  CombatObjectId,
  CombatPlaneswalker,
  CombatPlayer,
  CombatPlayerId,
  CombatPlayerLoss,
  CombatViolation,
} from "./types.ts";

/** Commander damage that makes a player lose (CR 704.6c). */
export const COMMANDER_DAMAGE_TO_LOSE = 21;
/** Poison counters that make a player lose (CR 704.5c). */
export const POISON_TO_LOSE = 10;

const firstStriker = (c: CombatCreature): boolean =>
  hasKeyword(c, "first strike") || hasKeyword(c, "double strike");

function attackOf(input: CombatDamageInput, id: CombatObjectId): AttackDeclaration | undefined {
  return input.attacks.find((a) => a.attackerId === id);
}

/** True if the creature is on the battlefield and hasn't been removed from combat (CR 506.4). */
function present(input: CombatDamageInput, look: Lookup, id: CombatObjectId): CombatCreature | undefined {
  if (input.removedFromCombat?.includes(id)) return undefined;
  return look.creatures.get(id);
}

/** Attackers and blockers still in combat. */
function inCombat(input: CombatDamageInput, look: Lookup): CombatCreature[] {
  const ids = new Set<CombatObjectId>([
    ...input.attacks.map((a) => a.attackerId),
    ...input.blocks.map((b) => b.blockerId),
  ]);
  return [...ids].map((id) => present(input, look, id)).filter((c) => c !== undefined);
}

/**
 * The combat damage steps this combat has: a first-strike step only if an attacking or blocking creature has
 * first strike or double strike as the combat damage step begins (CR 510.4).
 */
export function combatDamageSteps(input: CombatDamageInput): CombatDamageStepKind[] {
  const look = buildLookup(input);
  return inCombat(input, look).some(firstStriker) ? ["first-strike", "regular"] : ["regular"];
}

/** Creatures that deal combat damage in this step (CR 510.4, 702.7b, 702.4b). */
export function damageDealers(input: CombatDamageInput, step: CombatDamageStepKind): CombatCreature[] {
  const look = buildLookup(input);
  const all = inCombat(input, look);
  if (step === "first-strike") return all.filter(firstStriker);
  const dealt = new Set(input.firstStrikeDealers ?? []);
  return all.filter((c) => !dealt.has(c.id) || hasKeyword(c, "double strike"));
}

function attackTargetRef(look: Lookup, a: AttackDeclaration): CombatDamageTarget | null {
  const t = a.target;
  if (t.kind === "player") return look.players.has(t.player) ? { kind: "player", id: t.player } : null;
  if (t.kind === "planeswalker")
    return look.planeswalkers.has(t.id) ? { kind: "planeswalker", id: t.id } : null;
  return look.battles.has(t.id) ? { kind: "battle", id: t.id } : null;
}

/** True if any creature was declared to block it (CR 509.1h: it stays blocked even if they leave). */
function isBlocked(input: CombatDamageInput, attackerId: CombatObjectId): boolean {
  return input.blocks.some((b) => b.attackerIds.includes(attackerId));
}

/** Blockers of an attacker still on the battlefield, in the attacker's preferred order. */
function blockersOf(input: CombatDamageInput, look: Lookup, attackerId: CombatObjectId): CombatCreature[] {
  const declared = input.blocks.filter((b) => b.attackerIds.includes(attackerId)).map((b) => b.blockerId);
  const pref = attackOf(input, attackerId)?.damageOrder ?? [];
  const ordered = [
    ...pref.filter((id) => declared.includes(id)),
    ...declared.filter((id) => !pref.includes(id)),
  ];
  return ordered.map((id) => present(input, look, id)).filter((c) => c !== undefined);
}

/** Attackers a blocker blocks that are still attacking and on the battlefield (CR 510.1d). */
function blockedBy(input: CombatDamageInput, look: Lookup, blockerId: CombatObjectId): CombatCreature[] {
  const ids = input.blocks.find((b) => b.blockerId === blockerId)?.attackerIds ?? [];
  return ids
    .filter((id) => attackOf(input, id) !== undefined)
    .map((id) => present(input, look, id))
    .filter((c) => c !== undefined);
}

const ref = (c: CombatCreature): CombatDamageTarget => ({ kind: "creature", id: c.id });
const sameRef = (a: CombatDamageTarget, b: CombatDamageTarget): boolean => a.kind === b.kind && a.id === b.id;

interface SourcePlan {
  readonly source: CombatCreature;
  /** Creatures it must assign damage among (blockers, or attackers for a blocker). */
  readonly creatures: readonly CombatCreature[];
  /** Player, planeswalker or battle it may assign to (unblocked, or trample excess). */
  readonly other: CombatDamageTarget | null;
  readonly isAttacker: boolean;
  readonly blocked: boolean;
}

function planFor(input: CombatDamageInput, look: Lookup, source: CombatCreature): SourcePlan {
  const atk = attackOf(input, source.id);
  if (atk) {
    const target = attackTargetRef(look, atk);
    if (!isBlocked(input, source.id))
      return { source, creatures: [], other: target, isAttacker: true, blocked: false }; // 510.1b
    const bs = blockersOf(input, look, source.id);
    const trample = hasKeyword(source, "trample");
    // 510.1c: blocked with no blockers left deals no damage; trample sends it all on (702.19, see docs).
    return { source, creatures: bs, other: trample ? target : null, isAttacker: true, blocked: true };
  }
  return {
    source,
    creatures: blockedBy(input, look, source.id),
    other: null,
    isAttacker: false,
    blocked: false,
  };
}

/** Damage assigned to each creature so far in this step, and which of them got damage from a deathtouch source. */
interface Assigned {
  readonly amount: Map<CombatObjectId, number>;
  readonly deathtouch: Set<CombatObjectId>;
}

/**
 * Lethal damage still needed for `c` (CR 702.19b): its toughness minus marked damage and damage other sources
 * assign this step. Any damage from a deathtouch source, this one or another, counts as lethal (CR 702.2c).
 */
function lethalNeeded(c: CombatCreature, source: CombatCreature, assigned: Assigned): number {
  if (assigned.deathtouch.has(c.id)) return 0;
  const remaining = Math.max(0, c.toughness - (c.damage ?? 0) - (assigned.amount.get(c.id) ?? 0));
  if (hasKeyword(source, "deathtouch")) return remaining > 0 ? 1 : 0;
  return remaining;
}

function autoAssign(plan: SourcePlan, assigned: Assigned): CombatAssignedDamage[] {
  const power = Math.max(0, plan.source.power); // 510.1a
  if (power === 0) return [];
  if (plan.creatures.length === 0) return plan.other ? [{ target: plan.other, amount: power }] : [];
  const out: CombatAssignedDamage[] = [];
  let left = power;
  for (const c of plan.creatures) {
    const take = Math.min(left, lethalNeeded(c, plan.source, assigned));
    if (take > 0) out.push({ target: ref(c), amount: take });
    left -= take;
  }
  if (left > 0) {
    if (plan.other) out.push({ target: plan.other, amount: left });
    else {
      const first = plan.creatures[0];
      if (first) {
        const existing = out.find((e) => e.target.kind === "creature" && e.target.id === first.id);
        if (existing)
          out[out.indexOf(existing)] = { target: existing.target, amount: existing.amount + left };
        else out.unshift({ target: ref(first), amount: left });
      }
    }
  }
  return out;
}

function addAssigned(
  assigned: Assigned,
  list: readonly CombatAssignedDamage[],
  source: CombatCreature,
): void {
  const dt = hasKeyword(source, "deathtouch");
  for (const e of list) {
    if (e.target.kind !== "creature") continue;
    assigned.amount.set(e.target.id, (assigned.amount.get(e.target.id) ?? 0) + e.amount);
    if (dt && e.amount > 0) assigned.deathtouch.add(e.target.id);
  }
}

const newAssigned = (): Assigned => ({ amount: new Map(), deathtouch: new Set() });

/**
 * A complete damage division for the step: explicit choices where given, otherwise the automatic division
 * (lethal damage to each blocker in the preferred order, the rest to the attacked player/permanent with
 * trample, else to the first blocker).
 */
export function defaultDamageAssignment(
  input: CombatDamageInput,
  step: CombatDamageStepKind,
  explicit: CombatDamageAssignmentMap = {},
): CombatDamageAssignmentMap {
  const look = buildLookup(input);
  const dealers = damageDealers(input, step);
  const assigned = newAssigned();
  const out: Record<CombatObjectId, readonly CombatAssignedDamage[]> = {};
  for (const d of dealers) {
    const e = explicit[d.id];
    if (e) {
      out[d.id] = e;
      addAssigned(assigned, e, d);
    }
  }
  // Deathtouch sources go first so their 1 lethal damage frees others' damage to trample over (702.2c).
  const auto = [
    ...dealers.filter((d) => hasKeyword(d, "deathtouch")),
    ...dealers.filter((d) => !hasKeyword(d, "deathtouch")),
  ];
  for (const d of auto) {
    if (out[d.id]) continue;
    const list = autoAssign(planFor(input, look, d), assigned);
    addAssigned(assigned, list, d);
    out[d.id] = list;
  }
  // Keep the dealers' order in the result.
  return Object.fromEntries(dealers.map((d) => [d.id, out[d.id] ?? []]));
}

function v(code: string, cr: string, message: string, objectId?: CombatObjectId): CombatViolation {
  return objectId === undefined ? { code, cr, message } : { code, cr, message, objectId };
}

/**
 * Checks a damage division for the step (CR 510.1a-d, 702.19b, 702.2c). Sources missing from `map` are
 * not checked; pass the output of defaultDamageAssignment to check a full division.
 */
export function validateDamageAssignment(
  input: CombatDamageInput,
  step: CombatDamageStepKind,
  map: CombatDamageAssignmentMap,
): CombatViolation[] {
  const look = buildLookup(input);
  const dealers = new Map(damageDealers(input, step).map((c) => [c.id, c]));
  const full = defaultDamageAssignment(input, step, map);
  const totals = newAssigned();
  for (const [sid, list] of Object.entries(full)) {
    const s = dealers.get(sid);
    if (s) addAssigned(totals, list, s);
  }
  const errors: CombatViolation[] = [];

  for (const [id, list] of Object.entries(map)) {
    const src = dealers.get(id);
    if (!src) {
      errors.push(v("not-dealing", "510.4", `${id} doesn't deal combat damage in this step.`, id));
      continue;
    }
    const plan = planFor(input, look, src);
    const allowed: CombatDamageTarget[] = [...plan.creatures.map(ref), ...(plan.other ? [plan.other] : [])];
    const power = Math.max(0, src.power);
    const expected = allowed.length === 0 ? 0 : power;
    let sum = 0;
    for (const e of list) {
      if (!Number.isInteger(e.amount) || e.amount < 0)
        errors.push(
          v("bad-amount", "510.1", `${src.name}: damage amounts must be whole and not negative.`, id),
        );
      if (!allowed.some((a) => sameRef(a, e.target)) && e.amount > 0)
        errors.push(
          v(
            "bad-target",
            plan.isAttacker ? (plan.blocked ? "510.1c" : "510.1b") : "510.1d",
            `${src.name} can't assign damage to that.`,
            id,
          ),
        );
      sum += e.amount;
    }
    if (sum !== expected)
      errors.push(
        v("wrong-total", "510.1a", `${src.name} must assign exactly ${expected} damage (got ${sum}).`, id),
      );
    const toOther = list.filter((e) => e.target.kind !== "creature").reduce((a, e) => a + e.amount, 0);
    if (plan.blocked && toOther > 0) {
      for (const b of plan.creatures) {
        // Lethal counts every source's assignment this step, and any deathtouch damage (702.2c).
        const lethal =
          totals.deathtouch.has(b.id) || (totals.amount.get(b.id) ?? 0) + (b.damage ?? 0) >= b.toughness;
        if (!lethal)
          errors.push(
            v(
              "trample-lethal",
              "702.19b",
              `${src.name} must assign lethal damage to ${b.name} before assigning any to the player or permanent.`,
              id,
            ),
          );
      }
    }
  }
  return errors;
}

// ---- Resolution -------------------------------------------------------------------------------------------

interface MutCreature {
  c: CombatCreature;
  damage: number;
  minus: number;
  deathtouched: boolean;
  touched: boolean;
}
interface MutPlayer {
  p: CombatPlayer;
  life: number;
  poison: number;
  cmd: Record<string, number>;
  touched: boolean;
}

export interface CombatDamageStepOutcome {
  /** Non-empty when the explicit division was illegal; nothing was dealt then and `next` is the input. */
  readonly errors: readonly CombatViolation[];
  readonly result: CombatDamageStepResult;
  readonly destroyed: readonly CombatDestroyed[];
  readonly planeswalkersDied: readonly CombatObjectId[];
  readonly battlesDefeated: readonly CombatObjectId[];
  readonly losses: readonly CombatPlayerLoss[];
  readonly lifelinkGains: Readonly<Record<CombatPlayerId, number>>;
  /** One life-gain event per lifelink source (CR 702.15e). */
  readonly lifelinkEvents: readonly CombatLifeGain[];
  readonly commanderDamage: readonly CombatCommanderDamage[];
  /** Every player after this step, including any who just lost. */
  readonly playersAfter: readonly CombatPlayer[];
  /** The input for the next step: damage, counters and life applied, dead objects and lost players removed. */
  readonly next: CombatDamageInput;
}

function describeRef(look: Lookup, t: CombatDamageTarget): string {
  switch (t.kind) {
    case "creature":
      return look.creatures.get(t.id)?.name ?? t.id;
    case "player":
      return playerName(look, t.id);
    case "planeswalker":
      return look.planeswalkers.get(t.id)?.name ?? t.id;
    case "battle":
      return look.battles.get(t.id)?.name ?? t.id;
  }
  return "";
}

function protectionOf(look: Lookup, t: CombatDamageTarget) {
  switch (t.kind) {
    case "creature":
      return look.creatures.get(t.id)?.protection;
    case "player":
      return look.players.get(t.id)?.protection;
    case "planeswalker":
      return look.planeswalkers.get(t.id)?.protection;
    case "battle":
      return look.battles.get(t.id)?.protection;
  }
  return undefined;
}

/** Deals one step's combat damage at once (CR 510.2), then checks state-based actions (CR 704.3). */
export function resolveCombatDamageStep(
  input: CombatDamageInput,
  step: CombatDamageStepKind,
  explicit: CombatDamageAssignmentMap = {},
): CombatDamageStepOutcome {
  const look = buildLookup(input);
  const empty = {
    destroyed: [],
    planeswalkersDied: [],
    battlesDefeated: [],
    losses: [],
    lifelinkGains: {},
    lifelinkEvents: [],
    commanderDamage: [],
  };
  const errors = validateDamageAssignment(input, step, explicit);
  if (errors.length > 0)
    return {
      errors,
      result: { step, events: [], assignments: explicit, log: [] },
      ...empty,
      playersAfter: input.players,
      next: input,
    };

  const assignments = defaultDamageAssignment(input, step, explicit);
  const creatures = new Map<CombatObjectId, MutCreature>(
    input.creatures.map((c) => [
      c.id,
      { c, damage: c.damage ?? 0, minus: 0, deathtouched: false, touched: false },
    ]),
  );
  const players = new Map<CombatPlayerId, MutPlayer>(
    input.players.map((p) => [
      p.id,
      { p, life: p.life, poison: p.poison ?? 0, cmd: { ...(p.commanderDamage ?? {}) }, touched: false },
    ]),
  );
  const loyalty = new Map<CombatObjectId, number>((input.planeswalkers ?? []).map((p) => [p.id, p.loyalty]));
  const defense = new Map<CombatObjectId, number>((input.battles ?? []).map((b) => [b.id, b.defense]));
  const events: CombatDamageEvent[] = [];
  const log: string[] = [
    step === "first-strike" ? "First-strike combat damage step:" : "Combat damage step:",
  ];
  const lifelink: Record<CombatPlayerId, number> = {};
  const lifelinkBySource = new Map<CombatObjectId, number>();
  const cmdChanges: CombatCommanderDamage[] = [];

  for (const [srcId, list] of Object.entries(assignments)) {
    const src = look.creatures.get(srcId);
    if (!src) continue;
    const infect = hasKeyword(src, "infect");
    const wither = hasKeyword(src, "wither");
    const dt = hasKeyword(src, "deathtouch");
    const ll = hasKeyword(src, "lifelink");
    for (const e of list) {
      if (e.amount <= 0) continue;
      const prevented =
        input.preventAllCombatDamage === true || protectedFrom(protectionOf(look, e.target), src);
      const dealt = prevented ? 0 : e.amount;
      let result: CombatDamageEvent["result"] = "damage";
      let commander = false;
      let extra = "";
      if (e.target.kind === "creature") {
        const m = creatures.get(e.target.id);
        if (infect || wither) result = "-1/-1 counters";
        if (m && dealt > 0) {
          m.touched = true;
          if (infect || wither)
            m.minus += dealt; // 120.3d
          else m.damage += dealt; // 120.3e
          if (dt) m.deathtouched = true;
        }
        if (infect || wither) extra = " as -1/-1 counters";
      } else if (e.target.kind === "player") {
        const m = players.get(e.target.id);
        result = infect ? "poison" : "life";
        if (m && dealt > 0) {
          m.touched = true;
          if (infect)
            m.poison += dealt; // 702.90b
          else m.life -= dealt; // 120.3a
          if (src.isCommander) {
            // 903.10a: combat damage from a commander, whatever form it takes.
            commander = true;
            const key = src.commanderId ?? src.id;
            m.cmd[key] = (m.cmd[key] ?? 0) + dealt;
            cmdChanges.push({
              commanderId: key,
              sourceId: src.id,
              player: m.p.id,
              amount: dealt,
              total: m.cmd[key] ?? 0,
            });
            extra = ` (commander damage ${m.cmd[key]})`;
          }
          if (infect) extra += ` (poison ${m.poison})`;
        }
      } else if (e.target.kind === "planeswalker") {
        result = "loyalty";
        loyalty.set(e.target.id, (loyalty.get(e.target.id) ?? 0) - dealt); // 120.3c
      } else {
        result = "defense";
        defense.set(e.target.id, (defense.get(e.target.id) ?? 0) - dealt); // 120.3h
      }
      if (ll && dealt > 0) {
        lifelink[src.controller] = (lifelink[src.controller] ?? 0) + dealt; // 702.15b
        lifelinkBySource.set(src.id, (lifelinkBySource.get(src.id) ?? 0) + dealt);
      }
      events.push({
        step,
        sourceId: src.id,
        target: e.target,
        assigned: e.amount,
        dealt,
        result,
        deathtouch: dt && dealt > 0,
        lifelink: ll && dealt > 0,
        commander,
      });
      const why = input.preventAllCombatDamage ? "prevented" : "prevented by protection";
      log.push(
        prevented
          ? `${src.name} would deal ${e.amount} damage to ${describeRef(look, e.target)}, ${why}.`
          : `${src.name} deals ${dealt} damage to ${describeRef(look, e.target)}${extra}.`,
      );
    }
  }
  // Each lifelink source is its own life-gain event (702.15e), all at the same time as the damage.
  const lifelinkEvents: CombatLifeGain[] = [];
  for (const [sourceId, amount] of lifelinkBySource) {
    const src = look.creatures.get(sourceId);
    const m = src ? players.get(src.controller) : undefined;
    if (!src || !m) continue;
    m.life += amount;
    m.touched = true;
    lifelinkEvents.push({ step, sourceId, player: m.p.id, amount });
    log.push(`${playerName(look, m.p.id)} gains ${amount} life from ${src.name} (lifelink).`);
  }

  // State-based actions (704.3), all at once.
  const destroyed: CombatDestroyed[] = [];
  for (const m of creatures.values()) {
    if (!m.touched) continue;
    const toughness = m.c.toughness - m.minus;
    const indestructible = hasKeyword(m.c, "indestructible");
    if (toughness <= 0) destroyed.push({ id: m.c.id, reason: "zero-toughness", cr: "704.5f" });
    else if (m.damage >= toughness && !indestructible)
      destroyed.push({ id: m.c.id, reason: "lethal-damage", cr: "704.5g" });
    else if (m.deathtouched && !indestructible)
      destroyed.push({ id: m.c.id, reason: "deathtouch", cr: "704.5h" });
  }
  for (const d of destroyed) {
    const name = look.creatures.get(d.id)?.name ?? d.id;
    const why = {
      "zero-toughness": "has 0 toughness",
      "lethal-damage": "has lethal damage",
      deathtouch: "was dealt deathtouch damage",
    }[d.reason];
    log.push(`${name} ${why} and goes to the graveyard (CR ${d.cr}).`);
  }
  const planeswalkersDied = (input.planeswalkers ?? [])
    .filter((p) => (loyalty.get(p.id) ?? 0) <= 0 && (loyalty.get(p.id) ?? 0) !== p.loyalty)
    .map((p) => p.id);
  for (const id of planeswalkersDied)
    log.push(
      `${look.planeswalkers.get(id)?.name ?? id} has no loyalty left and goes to the graveyard (CR 704.5i).`,
    );
  const battlesDefeated = (input.battles ?? [])
    .filter((b) => (defense.get(b.id) ?? 0) <= 0 && (defense.get(b.id) ?? 0) !== b.defense)
    .map((b) => b.id);
  for (const id of battlesDefeated) {
    const b = look.battles.get(id);
    // 704.5v: a Siege goes to the graveyard once its defeat trigger has left the stack; 704.5w: other battles.
    const cr = b?.siege ? "704.5v" : "704.5w";
    log.push(`${b?.name ?? id} has no defense left and is defeated (CR ${cr}).`);
  }

  const losses: CombatPlayerLoss[] = [];
  for (const m of players.values()) {
    if (!m.touched) continue;
    const name = m.p.name ?? m.p.id;
    if (m.life <= 0) {
      losses.push({ player: m.p.id, reason: "life", cr: "704.5a" });
      log.push(`${name} is at ${m.life} life and loses the game (CR 704.5a).`);
    } else if (m.poison >= POISON_TO_LOSE) {
      losses.push({ player: m.p.id, reason: "poison", cr: "704.5c" });
      log.push(`${name} has ${m.poison} poison counters and loses the game (CR 704.5c).`);
    } else {
      const [key, amount] = Object.entries(m.cmd).find(([, n]) => n >= COMMANDER_DAMAGE_TO_LOSE) ?? [];
      if (key !== undefined && amount !== undefined) {
        losses.push({ player: m.p.id, reason: "commander-damage", cr: "704.6c", commanderId: key });
        log.push(
          `${name} has taken ${amount} combat damage from one commander and loses the game (CR 704.6c).`,
        );
      }
    }
  }

  // Next state: apply results and remove what left the battlefield. A player who lost leaves the game
  // (800.4a): everything they own leaves with them, control effects giving them other players' permanents end
  // (those return to their owners and, having changed controller, are removed from combat, 506.4), and
  // anything else they still control is exiled.
  const gone = new Set<CombatObjectId>(destroyed.map((d) => d.id));
  const lost = new Set<CombatPlayerId>(losses.map((l) => l.player));
  const ownerOf = (o: { readonly owner?: CombatPlayerId; readonly controller: CombatPlayerId }) =>
    o.owner ?? o.controller;
  const leaves = (o: { readonly owner?: CombatPlayerId; readonly controller: CombatPlayerId }) =>
    lost.has(ownerOf(o)) || (lost.has(o.controller) && !players.has(ownerOf(o)));
  const returned = (o: { readonly owner?: CombatPlayerId; readonly controller: CombatPlayerId }) =>
    !leaves(o) && lost.has(o.controller);
  const removedFromCombat: CombatObjectId[] = [...(input.removedFromCombat ?? [])];
  const nextCreatures: CombatCreature[] = [];
  for (const m of creatures.values()) {
    if (gone.has(m.c.id)) continue;
    if (leaves(m.c)) {
      if (lost.size > 0)
        log.push(`${m.c.name} leaves the game with ${playerName(look, ownerOf(m.c))} (CR 800.4a).`);
      continue;
    }
    const counters = { ...(m.c.counters ?? {}) };
    if (m.minus > 0) counters["-1/-1"] = (counters["-1/-1"] ?? 0) + m.minus;
    const after: CombatCreature = m.touched
      ? {
          ...m.c,
          power: m.c.power - m.minus,
          toughness: m.c.toughness - m.minus,
          damage: m.damage,
          ...(m.minus > 0 ? { counters } : {}),
        }
      : m.c;
    if (returned(m.c)) {
      removedFromCombat.push(m.c.id);
      log.push(
        `${m.c.name} returns to ${playerName(look, ownerOf(m.c))} and is removed from combat (CR 800.4a, 506.4).`,
      );
      nextCreatures.push({ ...after, controller: ownerOf(m.c) });
    } else nextCreatures.push(after);
  }
  const nextPlayers: CombatPlayer[] = [...players.values()]
    .filter((m) => !lost.has(m.p.id))
    .map((m) => (m.touched ? { ...m.p, life: m.life, poison: m.poison, commanderDamage: m.cmd } : m.p));
  const nextPws: CombatPlaneswalker[] = (input.planeswalkers ?? [])
    .filter((p) => !planeswalkersDied.includes(p.id) && !leaves(p))
    .map((p) => ({
      ...p,
      controller: returned(p) ? ownerOf(p) : p.controller,
      loyalty: loyalty.get(p.id) ?? p.loyalty,
    }));
  const nextBattles: CombatBattle[] = (input.battles ?? [])
    .filter((b) => !battlesDefeated.includes(b.id) && !leaves(b))
    .map((b) => ({
      ...b,
      controller: returned(b) ? ownerOf(b) : b.controller,
      defense: defense.get(b.id) ?? b.defense,
    }));
  const firstStrikeDealers =
    step === "first-strike"
      ? inCombat(input, look)
          .filter(firstStriker)
          .map((c) => c.id)
      : input.firstStrikeDealers;

  const next: CombatDamageInput = {
    ...input,
    players: nextPlayers,
    creatures: nextCreatures,
    planeswalkers: nextPws,
    battles: nextBattles,
    ...(firstStrikeDealers ? { firstStrikeDealers } : {}),
    ...(removedFromCombat.length > 0 ? { removedFromCombat } : {}),
  };
  const playersAfter: CombatPlayer[] = [...players.values()].map((m) =>
    m.touched ? { ...m.p, life: m.life, poison: m.poison, commanderDamage: m.cmd } : m.p,
  );
  return {
    errors: [],
    result: { step, events, assignments, log },
    destroyed,
    planeswalkersDied,
    battlesDefeated,
    losses,
    lifelinkGains: lifelink,
    lifelinkEvents,
    commanderDamage: cmdChanges,
    playersAfter,
    next,
  };
}

/** Damage divisions chosen per step; any source left out is divided automatically. */
export interface CombatDamageChoices {
  readonly "first-strike"?: CombatDamageAssignmentMap;
  readonly regular?: CombatDamageAssignmentMap;
}

export interface CombatDamageRun extends CombatDamageResult {
  /** Non-empty when a chosen division was illegal; the steps before it were still applied. */
  readonly errors: readonly CombatViolation[];
  /** State after combat damage, ready for the end of combat step. */
  readonly next: CombatDamageInput;
}

/**
 * Runs every combat damage step in order (CR 510.4: first-strike step, state-based actions, regular step)
 * and sums up the results.
 */
export function resolveCombatDamage(
  input: CombatDamageInput,
  choices: CombatDamageChoices = {},
): CombatDamageRun {
  const steps: CombatDamageStepResult[] = [];
  const destroyed: CombatDestroyed[] = [];
  const losses: CombatPlayerLoss[] = [];
  const planeswalkersDied: CombatObjectId[] = [];
  const battlesDefeated: CombatObjectId[] = [];
  const lifelinkGains: Record<CombatPlayerId, number> = {};
  const lifelinkEvents: CombatLifeGain[] = [];
  const cmd: CombatCommanderDamage[] = [];
  const finalPlayers = new Map<CombatPlayerId, CombatPlayer>(input.players.map((p) => [p.id, p]));
  let state = input;
  let errors: readonly CombatViolation[] = [];
  for (const step of combatDamageSteps(input)) {
    const out = resolveCombatDamageStep(state, step, choices[step] ?? {});
    if (out.errors.length > 0) {
      errors = out.errors;
      break;
    }
    steps.push(out.result);
    destroyed.push(...out.destroyed);
    losses.push(...out.losses);
    planeswalkersDied.push(...out.planeswalkersDied);
    battlesDefeated.push(...out.battlesDefeated);
    for (const [p, n] of Object.entries(out.lifelinkGains)) lifelinkGains[p] = (lifelinkGains[p] ?? 0) + n;
    lifelinkEvents.push(...out.lifelinkEvents);
    cmd.push(...out.commanderDamage);
    for (const p of out.playersAfter) finalPlayers.set(p.id, p);
    state = out.next;
  }

  const events = steps.flatMap((s) => s.events);
  const markedDamage: Record<CombatObjectId, number> = {};
  const minusCounters: Record<CombatObjectId, number> = {};
  const loyaltyLost: Record<CombatObjectId, number> = {};
  const defenseLost: Record<CombatObjectId, number> = {};
  const poisonAdded: Record<CombatPlayerId, number> = {};
  const startDamage = new Map(input.creatures.map((c) => [c.id, c.damage ?? 0]));
  for (const e of events) {
    if (e.dealt <= 0) continue;
    const id = e.target.id;
    if (e.result === "damage") markedDamage[id] = (markedDamage[id] ?? startDamage.get(id) ?? 0) + e.dealt;
    else if (e.result === "-1/-1 counters") minusCounters[id] = (minusCounters[id] ?? 0) + e.dealt;
    else if (e.result === "poison") poisonAdded[id] = (poisonAdded[id] ?? 0) + e.dealt;
    else if (e.result === "loyalty") loyaltyLost[id] = (loyaltyLost[id] ?? 0) + e.dealt;
    else if (e.result === "defense") defenseLost[id] = (defenseLost[id] ?? 0) + e.dealt;
  }
  const lifeChanges: Record<CombatPlayerId, number> = {};
  for (const p of input.players) {
    const delta = (finalPlayers.get(p.id)?.life ?? p.life) - p.life;
    if (delta !== 0) lifeChanges[p.id] = delta;
  }
  // One line per commander and player, with the running total.
  const commanderDamage: CombatCommanderDamage[] = [];
  for (const c of cmd) {
    const i = commanderDamage.findIndex((x) => x.commanderId === c.commanderId && x.player === c.player);
    const prev = commanderDamage[i];
    if (prev) commanderDamage[i] = { ...prev, amount: prev.amount + c.amount, total: c.total };
    else commanderDamage.push(c);
  }
  return {
    steps,
    events,
    markedDamage,
    minusCounters,
    destroyed,
    lifeChanges,
    lifelinkGains,
    lifelinkEvents,
    poisonAdded,
    commanderDamage,
    loyaltyLost,
    defenseLost,
    planeswalkersDied,
    battlesDefeated,
    losses,
    players: input.players.map((p) => finalPlayers.get(p.id) ?? p),
    log: steps.flatMap((s) => s.log),
    errors,
    next: state,
  };
}
