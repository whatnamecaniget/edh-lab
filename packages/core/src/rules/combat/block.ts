/**
 * Declare blockers (CR 509): who may block which attacker, evasion and other restrictions (509.1b),
 * group limits (menace, "no more than one"), and requirements (509.1c: Lure, "blocks each combat if able").
 * Multiplayer: a creature may block only an attacker attacking its controller, a planeswalker its controller
 * controls or a battle its controller protects (CR 509.1a).
 */
import { buildLookup, defendingPlayerOf, hasKeyword, hasType, type Lookup, protectedFrom } from "./common.ts";
import type {
  AttackDeclaration,
  BlockDeclaration,
  CombatBoard,
  CombatCreature,
  CombatObjectId,
  CombatValidation,
  CombatViolation,
} from "./types.ts";

function v(code: string, cr: string, message: string, objectId?: CombatObjectId): CombatViolation {
  return objectId === undefined ? { code, cr, message } : { code, cr, message, objectId };
}

/** Restrictions on the blocker alone (CR 509.1a, 509.1b). */
function blockerRestrictions(board: CombatBoard, blocker: CombatCreature): CombatViolation[] {
  const out: CombatViolation[] = [];
  if (blocker.controller === board.activePlayer)
    out.push(v("not-defending", "509.1a", `${blocker.name} belongs to the attacking player.`, blocker.id));
  if (blocker.tapped) out.push(v("tapped", "509.1a", `${blocker.name} is tapped.`, blocker.id));
  if (blocker.cantBlock) out.push(v("cant-block", "509.1b", `${blocker.name} can't block.`, blocker.id));
  return out;
}

/**
 * Reasons this blocker can't block this attacker on its own merits (CR 509.1a-b and the evasion keywords).
 * Group limits (menace, maximum blockers, blocking several attackers) are checked by validateBlockers.
 */
function pairRestrictions(
  board: CombatBoard,
  look: Lookup,
  attacks: readonly AttackDeclaration[],
  blocker: CombatCreature,
  attacker: CombatCreature,
): CombatViolation[] {
  const out: CombatViolation[] = [...blockerRestrictions(board, blocker)];
  const b = blocker.name;
  const a = attacker.name;
  const decl = attacks.find((d) => d.attackerId === attacker.id);
  if (!decl) {
    out.push(v("not-attacking", "509.1a", `${a} isn't attacking.`, blocker.id));
    return out;
  }
  const defender = defendingPlayerOf(look, decl.target);
  if (defender !== blocker.controller)
    out.push(
      v(
        "wrong-defender",
        "509.1a",
        `${b} can only block creatures attacking its controller or their permanents.`,
        blocker.id,
      ),
    );
  if (attacker.cantBeBlocked) out.push(v("unblockable", "509.1b", `${a} can't be blocked.`, blocker.id));
  if (hasKeyword(attacker, "flying") && !hasKeyword(blocker, "flying") && !hasKeyword(blocker, "reach"))
    out.push(v("flying", "702.9b", `${a} has flying; ${b} has neither flying nor reach.`, blocker.id));
  if (hasKeyword(attacker, "shadow") && !hasKeyword(blocker, "shadow"))
    out.push(v("shadow", "702.28b", `${a} has shadow; only creatures with shadow can block it.`, blocker.id));
  if (!hasKeyword(attacker, "shadow") && hasKeyword(blocker, "shadow"))
    out.push(v("shadow", "702.28b", `${b} has shadow and can block only creatures with shadow.`, blocker.id));
  if (hasKeyword(attacker, "horsemanship") && !hasKeyword(blocker, "horsemanship"))
    out.push(v("horsemanship", "702.31b", `${a} has horsemanship; ${b} doesn't.`, blocker.id));
  const artifactCreature = hasType(blocker, "Artifact") && hasType(blocker, "Creature");
  if (hasKeyword(attacker, "intimidate")) {
    const shares = [...attacker.colours].some((col) => blocker.colours.includes(col));
    if (!artifactCreature && !shares)
      out.push(
        v(
          "intimidate",
          "702.13b",
          `${a} has intimidate; ${b} is not an artifact and shares no colour.`,
          blocker.id,
        ),
      );
  }
  if (hasKeyword(attacker, "fear") && !artifactCreature && !blocker.colours.includes("B"))
    out.push(
      v("fear", "702.36b", `${a} has fear; ${b} is neither black nor an artifact creature.`, blocker.id),
    );
  if (hasKeyword(attacker, "skulk") && blocker.power > attacker.power)
    out.push(v("skulk", "702.118b", `${a} has skulk; ${b} has greater power.`, blocker.id));
  if (protectedFrom(attacker.protection, blocker))
    out.push(v("protection", "702.16f", `${a} has protection from ${b}.`, blocker.id));
  if (attacker.landwalk && attacker.landwalk.length > 0) {
    const lands = (look.players.get(blocker.controller)?.landTypes ?? []).map((l) => l.toLowerCase());
    const walked = attacker.landwalk.find((w) => lands.includes(w.toLowerCase()));
    if (walked)
      out.push(
        v(
          "landwalk",
          "702.14c",
          `${a} has ${walked.toLowerCase()}walk and the defender controls one.`,
          blocker.id,
        ),
      );
  }
  if (
    attacker.cantBeBlockedByPowerAtMost !== undefined &&
    blocker.power <= attacker.cantBeBlockedByPowerAtMost
  )
    out.push(
      v(
        "power-restriction",
        "509.1b",
        `${a} can't be blocked by creatures with power ${attacker.cantBeBlockedByPowerAtMost} or less.`,
        blocker.id,
      ),
    );
  const barred = (attacker.cantBeBlockedByTypes ?? []).find((t) => hasType(blocker, t));
  if (barred)
    out.push(v("type-restriction", "509.1b", `${a} can't be blocked by ${barred} creatures.`, blocker.id));
  return out;
}

/** True if `blocker` could block `attacker` on its own (no group limits considered). For UI hints. */
export function canBlock(
  board: CombatBoard,
  attacks: readonly AttackDeclaration[],
  blockerId: CombatObjectId,
  attackerId: CombatObjectId,
): CombatValidation {
  const look = buildLookup(board);
  const blocker = look.creatures.get(blockerId);
  const attacker = look.creatures.get(attackerId);
  if (!blocker || !attacker)
    return { ok: false, errors: [v("unknown-creature", "509.1a", "Unknown creature.", blockerId)] };
  const errors = pairRestrictions(board, look, attacks, blocker, attacker);
  return { ok: errors.length === 0, errors };
}

/** Every attacker this creature could block on its own. */
export function blockableAttackers(
  board: CombatBoard,
  attacks: readonly AttackDeclaration[],
  blockerId: CombatObjectId,
): CombatObjectId[] {
  return attacks.map((d) => d.attackerId).filter((id) => canBlock(board, attacks, blockerId, id).ok);
}

function maxBlocked(c: CombatCreature): number {
  if (c.blockAdditional === "any") return Number.POSITIVE_INFINITY;
  return 1 + (c.blockAdditional ?? 0);
}

function minBlockersOf(c: CombatCreature): number {
  return Math.max(c.minBlockers ?? 1, hasKeyword(c, "menace") ? 2 : 1);
}

/**
 * Checks the whole block declaration of every defending player: pair restrictions, group limits
 * (menace 702.111b, "no more than one", blocking several attackers) and requirements (509.1c).
 */
export function validateBlockers(
  board: CombatBoard,
  attacks: readonly AttackDeclaration[],
  blocks: readonly BlockDeclaration[],
): CombatValidation {
  const look = buildLookup(board);
  const errors: CombatViolation[] = [];
  const seen = new Set<CombatObjectId>();
  const blockersOf = new Map<CombatObjectId, CombatObjectId[]>();

  for (const blk of blocks) {
    const blocker = look.creatures.get(blk.blockerId);
    if (!blocker) {
      errors.push(
        v("unknown-creature", "509.1a", `No creature ${blk.blockerId} on the battlefield.`, blk.blockerId),
      );
      continue;
    }
    if (seen.has(blocker.id)) {
      errors.push(v("duplicate", "509.1a", `${blocker.name} is declared as a blocker twice.`, blocker.id));
      continue;
    }
    seen.add(blocker.id);
    const targets = [...new Set(blk.attackerIds)];
    if (targets.length === 0)
      errors.push(v("no-attacker", "509.1a", `${blocker.name} blocks nothing.`, blocker.id));
    if (targets.length > maxBlocked(blocker))
      errors.push(
        v(
          "too-many-blocked",
          "509.1a",
          `${blocker.name} can block only ${maxBlocked(blocker)} creature(s).`,
          blocker.id,
        ),
      );
    for (const aid of targets) {
      const attacker = look.creatures.get(aid);
      if (!attacker) {
        errors.push(v("unknown-attacker", "509.1a", `No attacking creature ${aid}.`, blocker.id));
        continue;
      }
      errors.push(...pairRestrictions(board, look, attacks, blocker, attacker));
      blockersOf.set(aid, [...(blockersOf.get(aid) ?? []), blocker.id]);
    }
  }

  // Group restrictions on each blocked attacker.
  for (const [aid, bs] of blockersOf) {
    const a = look.creatures.get(aid);
    if (!a) continue;
    const min = minBlockersOf(a);
    if (bs.length < min)
      errors.push(
        v(
          hasKeyword(a, "menace") && min === 2 ? "menace" : "min-blockers",
          hasKeyword(a, "menace") && min === 2 ? "702.111b" : "509.1b",
          `${a.name} can't be blocked except by ${min} or more creatures.`,
          aid,
        ),
      );
    if (a.maxBlockers !== undefined && bs.length > a.maxBlockers)
      errors.push(
        v("max-blockers", "509.1b", `${a.name} can't be blocked by more than ${a.maxBlockers}.`, aid),
      );
  }
  if (board.maxBlockers !== undefined && seen.size > board.maxBlockers)
    errors.push(
      v(
        "too-many-blockers",
        "509.1b",
        `No more than ${board.maxBlockers} creature(s) can block each combat.`,
      ),
    );

  errors.push(...blockRequirementViolations(board, look, attacks, blocks, blockersOf, seen));
  return { ok: errors.length === 0, errors };
}

/**
 * Requirements (CR 509.1c), checked per creature: an untapped creature that must block, or that is able
 * to block a Lure creature, has to do so unless that would break a restriction (509.1c). A creature already
 * blocking another Lure creature is fulfilling a requirement and is not flagged.
 */
function blockRequirementViolations(
  board: CombatBoard,
  look: Lookup,
  attacks: readonly AttackDeclaration[],
  blocks: readonly BlockDeclaration[],
  blockersOf: ReadonlyMap<CombatObjectId, readonly CombatObjectId[]>,
  declared: ReadonlySet<CombatObjectId>,
): CombatViolation[] {
  const out: CombatViolation[] = [];
  if (board.maxBlockers !== undefined && declared.size >= board.maxBlockers) return out;
  const attackers = attacks.map((d) => look.creatures.get(d.attackerId)).filter((c) => c !== undefined);
  const lures = attackers.filter((a) => a.lure);

  // Could this blocker legally add itself to the blocks on this attacker?
  // A group requirement (menace) can be met by every able creature blocking together, so it only excuses
  // a creature when not enough creatures could block that attacker at all.
  const ableCount = new Map<CombatObjectId, number>();
  for (const a of attackers)
    ableCount.set(
      a.id,
      board.creatures.filter((b) => pairRestrictions(board, look, attacks, b, a).length === 0).length,
    );
  const couldJoin = (blocker: CombatCreature, attacker: CombatCreature): boolean => {
    if (pairRestrictions(board, look, attacks, blocker, attacker).length > 0) return false;
    const current = (blockersOf.get(attacker.id) ?? []).filter((id) => id !== blocker.id).length;
    if (attacker.maxBlockers !== undefined && current + 1 > attacker.maxBlockers) return false;
    const min = minBlockersOf(attacker);
    return current + 1 >= min || (ableCount.get(attacker.id) ?? 0) >= min;
  };

  for (const blocker of board.creatures) {
    if (blockerRestrictions(board, blocker).length > 0) continue;
    const mine = blocks.find((b) => b.blockerId === blocker.id)?.attackerIds ?? [];
    if (lures.length > 0) {
      const ableLures = lures.filter((l) => couldJoin(blocker, l) || mine.includes(l.id));
      const blockingALure = ableLures.some((l) => mine.includes(l.id));
      const missing = ableLures.filter((l) => !mine.includes(l.id));
      // It must block every Lure it can, within how many creatures it may block.
      if (missing.length > 0 && (!blockingALure || mine.length < maxBlocked(blocker))) {
        const lure = missing[0];
        if (lure)
          out.push(
            v(
              "must-block-lure",
              "509.1c",
              `${blocker.name} is able to block ${lure.name} and must do so.`,
              blocker.id,
            ),
          );
        continue;
      }
    }
    if (blocker.mustBlock && mine.length === 0 && attackers.some((a) => couldJoin(blocker, a)))
      out.push(v("must-block", "509.1c", `${blocker.name} blocks each combat if able.`, blocker.id));
  }
  return out;
}
