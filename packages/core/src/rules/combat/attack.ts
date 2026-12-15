/**
 * Declare attackers (CR 508): which creatures may attack, which players, planeswalkers and battles they may
 * attack, restrictions (508.1c), requirements (508.1d) and attack costs (508.1h). Multiplayer free-for-all:
 * every opponent is a defending player (CR 802.2) and each attacker picks its own target.
 */
import { buildLookup, defendingPlayerOf, hasKeyword, type Lookup } from "./common.ts";
import type {
  AttackDeclaration,
  AttackTarget,
  AttackValidation,
  CombatBoard,
  CombatCreature,
  CombatObjectId,
  CombatPlayerId,
  CombatViolation,
} from "./types.ts";

function violation(code: string, cr: string, message: string, objectId?: CombatObjectId): CombatViolation {
  return objectId === undefined ? { code, cr, message } : { code, cr, message, objectId };
}

/**
 * Reasons this creature cannot attack at all this combat, whatever it would attack (CR 508.1a, 508.1c).
 * Empty list = it can attack.
 */
export function attackRestrictions(board: CombatBoard, creature: CombatCreature): CombatViolation[] {
  const out: CombatViolation[] = [];
  const n = creature.name;
  if (creature.controller !== board.activePlayer)
    out.push(
      violation("not-active-player", "508.1a", `${n} isn't controlled by the active player.`, creature.id),
    );
  if (creature.tapped) out.push(violation("tapped", "508.1a", `${n} is tapped.`, creature.id));
  if (creature.summoningSick && !hasKeyword(creature, "haste"))
    out.push(
      violation(
        "summoning-sick",
        "302.6",
        `${n} came under your control this turn and has no haste.`,
        creature.id,
      ),
    );
  if (hasKeyword(creature, "defender"))
    out.push(violation("defender", "702.3b", `${n} has defender.`, creature.id));
  if (creature.cantAttack) out.push(violation("cant-attack", "508.1c", `${n} can't attack.`, creature.id));
  return out;
}

function targetProblem(look: Lookup, board: CombatBoard, target: AttackTarget): string | null {
  const me = board.activePlayer;
  switch (target.kind) {
    case "player": {
      const p = look.players.get(target.player);
      if (!p) return "that player isn't in the game";
      if (p.id === me) return "you can't attack yourself";
      if (p.cantBeAttacked) return `${p.name ?? p.id} can't be attacked`;
      return null;
    }
    case "planeswalker": {
      const pw = look.planeswalkers.get(target.id);
      if (!pw) return "that planeswalker isn't on the battlefield";
      if (pw.controller === me) return "you can't attack your own planeswalker";
      return null;
    }
    case "battle": {
      const b = look.battles.get(target.id);
      if (!b) return "that battle isn't on the battlefield";
      if (b.protector === me) return "you can't attack a battle you protect";
      return null;
    }
  }
  return "unknown attack target";
}

/** Everything the creature may attack: opponents, their planeswalkers, battles they protect (CR 508.1b). */
export function legalAttackTargets(board: CombatBoard, creatureId: CombatObjectId): AttackTarget[] {
  const look = buildLookup(board);
  const c = look.creatures.get(creatureId);
  if (!c || attackRestrictions(board, c).length > 0) return [];
  const all: AttackTarget[] = [
    ...board.players.map((p): AttackTarget => ({ kind: "player", player: p.id })),
    ...(board.planeswalkers ?? []).map((p): AttackTarget => ({ kind: "planeswalker", id: p.id })),
    ...(board.battles ?? []).map((b): AttackTarget => ({ kind: "battle", id: b.id })),
  ];
  return all.filter((t) => targetProblem(look, board, t) === null);
}

/**
 * Attack tax for one attacker (CR 508.1h): charged by the attacked player (Ghostly Prison), and by a
 * planeswalker's controller only with Sphere of Safety wording; never for battles.
 */
function taxFor(look: Lookup, target: AttackTarget): { player: CombatPlayerId; amount: number } | null {
  if (target.kind === "player") {
    const amount = look.players.get(target.player)?.attackTax ?? 0;
    return amount > 0 ? { player: target.player, amount } : null;
  }
  if (target.kind === "planeswalker") {
    const pw = look.planeswalkers.get(target.id);
    const p = pw ? look.players.get(pw.controller) : undefined;
    if (!p?.attackTaxIncludesPlaneswalkers || !p.attackTax) return null;
    return { player: p.id, amount: p.attackTax };
  }
  return null;
}

/**
 * Checks a full attack declaration: restrictions (508.1c), attack targets (508.1b), requirements (508.1d:
 * "attacks each combat if able", goad) and attack costs (508.1h). Requirements that would need a cost to be
 * paid are not enforced (508.1d).
 */
export function validateAttackers(
  board: CombatBoard,
  declarations: readonly AttackDeclaration[],
): AttackValidation {
  const look = buildLookup(board);
  const errors: CombatViolation[] = [];
  const seen = new Set<CombatObjectId>();
  const defending = new Set<CombatPlayerId>();
  const tax: Record<CombatPlayerId, number> = {};
  const tapped: CombatObjectId[] = [];

  for (const d of declarations) {
    const c = look.creatures.get(d.attackerId);
    if (!c) {
      errors.push(
        violation(
          "unknown-creature",
          "508.1a",
          `No creature ${d.attackerId} on the battlefield.`,
          d.attackerId,
        ),
      );
      continue;
    }
    if (seen.has(c.id)) {
      errors.push(violation("duplicate", "508.1a", `${c.name} is declared as an attacker twice.`, c.id));
      continue;
    }
    seen.add(c.id);
    errors.push(...attackRestrictions(board, c));
    const problem = targetProblem(look, board, d.target);
    if (problem) errors.push(violation("bad-target", "508.1b", `${c.name}: ${problem}.`, c.id));
    const def = defendingPlayerOf(look, d.target);
    if (def !== null && !problem) {
      defending.add(def);
      const t = taxFor(look, d.target);
      if (t) tax[t.player] = (tax[t.player] ?? 0) + t.amount;
    }
    if (!hasKeyword(c, "vigilance")) tapped.push(c.id);
  }

  // Global restrictions (508.1c).
  if (board.maxAttackers !== undefined && seen.size > board.maxAttackers)
    errors.push(
      violation(
        "too-many-attackers",
        "508.1c",
        `No more than ${board.maxAttackers} creature(s) can attack each combat.`,
      ),
    );
  if (seen.size > 1) {
    for (const id of seen) {
      const c = look.creatures.get(id);
      if (c?.attacksAlone)
        errors.push(violation("attacks-alone", "508.1c", `${c.name} can only attack alone.`, c.id));
    }
  }

  errors.push(...requirementViolations(board, look, declarations, seen));

  const totalAttackTax = Object.values(tax).reduce((a, b) => a + b, 0);
  return {
    ok: errors.length === 0,
    errors,
    defendingPlayers: [...defending],
    tapped,
    attackTax: tax,
    totalAttackTax,
  };
}

/**
 * Requirements (CR 508.1d): the declaration must obey as many requirements as possible without breaking a
 * restriction or paying a cost. Checked per creature: an able creature that must attack and doesn't, or a
 * goaded creature that attacks a goading player while it could attack another player for free.
 */
function requirementViolations(
  board: CombatBoard,
  look: Lookup,
  declarations: readonly AttackDeclaration[],
  declared: ReadonlySet<CombatObjectId>,
): CombatViolation[] {
  const out: CombatViolation[] = [];
  const capReached = board.maxAttackers !== undefined && declared.size >= board.maxAttackers;
  // Someone who "can only attack alone" is attacking alone: the others couldn't join without breaking it.
  const aloneAttacking =
    [...declared].some((id) => look.creatures.get(id)?.attacksAlone) && declared.size === 1;

  for (const c of board.creatures) {
    if (c.controller !== board.activePlayer) continue;
    const goaded = (c.goadedBy ?? []).length > 0;
    if (!c.mustAttack && !goaded) continue;
    if (attackRestrictions(board, c).length > 0) continue;
    const free = legalAttackTargets(board, c.id).filter((t) => taxFor(look, t) === null);
    if (free.length === 0) continue;

    const decl = declarations.find((d) => d.attackerId === c.id);
    if (!decl) {
      // If this creature can only attack alone, or the cap is full with other must-attackers, it may stay home.
      if (capReached) {
        const othersAreFree = declarations.some((d) => {
          const o = look.creatures.get(d.attackerId);
          return o !== undefined && !o.mustAttack && (o.goadedBy ?? []).length === 0;
        });
        if (!othersAreFree) continue;
      }
      if (aloneAttacking) continue;
      if (c.attacksAlone && declared.size > 0) continue;
      out.push(
        violation(
          goaded ? "goaded-must-attack" : "must-attack",
          goaded ? "701.15b" : "508.1d",
          `${c.name} ${goaded ? "is goaded and must" : "must"} attack this combat.`,
          c.id,
        ),
      );
      continue;
    }

    if (goaded) {
      const goaders = new Set(c.goadedBy);
      const def = defendingPlayerOf(look, decl.target);
      const attacksOtherPlayer = decl.target.kind === "player" && !goaders.has(decl.target.player);
      const couldAttackOther = free.some((t) => t.kind === "player" && !goaders.has(t.player));
      if (!attacksOtherPlayer && couldAttackOther && def !== null)
        out.push(
          violation(
            "goaded-wrong-target",
            "701.15b",
            `${c.name} is goaded and must attack a player other than the one who goaded it.`,
            c.id,
          ),
        );
    }
  }
  return out;
}
