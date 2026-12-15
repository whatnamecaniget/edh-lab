/**
 * checkStateBasedActions: lists every state-based action that applies to a view (CR 704.3, 704.5, 704.6c/d).
 * Pure; the view is never changed. Choices (legend rule, battle protector, commander to the command zone)
 * come back as choice actions for applySbaActions to resolve with the players' decisions.
 */
import {
  canEnchantPermanent,
  canEnchantPlayer,
  hasSubtype,
  hasSupertype,
  hasType,
  matchesFilter,
  playerProtectedFrom,
  protectedFrom,
} from "./matching.ts";
import type { ObjectId, PlayerId, SbaAction, SbaCard, SbaPermanent, SbaPlayer, SbaView } from "./types.ts";

/** Combat damage from one commander that makes a player lose (CR 903.10a). */
export const COMMANDER_DAMAGE_TO_LOSE = 21;
/** Poison counters that make a player lose (CR 704.5c). */
export const POISON_TO_LOSE = 10;

export function inGame(view: SbaView): readonly SbaPlayer[] {
  return view.players.filter((p) => p.left !== true);
}

/** Players in turn order starting after `from` (exclusive), wrapping round, only those still in the game. */
export function turnOrderAfter(view: SbaView, from: PlayerId | null | undefined): readonly PlayerId[] {
  const ids = view.players.map((p) => p.id);
  const start = from === null || from === undefined ? -1 : ids.indexOf(from);
  const rotated = [...ids.slice(start + 1), ...ids.slice(0, start + 1)];
  const active = new Set(inGame(view).map((p) => p.id));
  return rotated.filter((id) => active.has(id) && id !== from);
}

function counter(p: SbaPermanent, kind: string): number {
  return p.counters?.[kind] ?? 0;
}

const groupKey = (...parts: readonly string[]): string => JSON.stringify(parts);

function checkPlayers(view: SbaView, out: SbaAction[]): void {
  for (const p of inGame(view)) {
    if (p.conceded === true) {
      out.push({ id: `104.3a:${p.id}`, kind: "lose", rule: "104.3a", player: p.id, reason: "conceded" });
      continue;
    }
    if (p.cantLose === true) continue;
    // NaN life is unknown (a bad input), not a loss; -Infinity is <= 0 and loses.
    if (!Number.isNaN(p.life) && p.life <= 0)
      out.push({ id: `704.5a:${p.id}`, kind: "lose", rule: "704.5a", player: p.id, reason: "life" });
    if (p.drewFromEmptyLibrary === true) {
      out.push({ id: `704.5b:${p.id}`, kind: "lose", rule: "704.5b", player: p.id, reason: "empty-library" });
    }
    if ((p.poison ?? 0) >= POISON_TO_LOSE) {
      out.push({ id: `704.5c:${p.id}`, kind: "lose", rule: "704.5c", player: p.id, reason: "poison" });
    }
    const lethal = Object.entries(p.commanderDamage ?? {}).find(([, dmg]) => dmg >= COMMANDER_DAMAGE_TO_LOSE);
    if (lethal) {
      out.push({
        id: `704.6c:${p.id}`,
        kind: "lose",
        rule: "704.6c",
        player: p.id,
        reason: "commander-damage",
        commander: lethal[0],
      });
    }
  }
}

function isCommanderChoice(c: SbaCard): boolean {
  return (
    c.isCommander === true &&
    c.enteredSinceLastCheck === true &&
    (c.zone === "graveyard" || c.zone === "exile")
  );
}

function checkCards(view: SbaView, out: SbaAction[]): void {
  const active = new Set(inGame(view).map((p) => p.id));
  for (const c of view.cards) {
    if (c.isToken === true) {
      out.push({ id: `704.5d:${c.id}`, kind: "cease-to-exist", rule: "704.5d", card: c.id });
    } else if (c.isCopy === true && c.zone !== "stack") {
      out.push({ id: `704.5e:${c.id}`, kind: "cease-to-exist", rule: "704.5e", card: c.id });
    } else if (isCommanderChoice(c) && active.has(c.owner)) {
      out.push({
        id: `704.6d:${c.id}`,
        kind: "command-zone-option",
        rule: "704.6d",
        player: c.owner,
        card: c.id,
        from: c.zone === "exile" ? "exile" : "graveyard",
      });
    }
  }
}

function checkCreature(p: SbaPermanent, out: SbaAction[]): void {
  if (!hasType(p, "Creature") || p.toughness === undefined) return;
  if (p.toughness <= 0) {
    out.push({ id: `704.5f:${p.id}`, kind: "put-into-graveyard", rule: "704.5f", permanent: p.id });
    return;
  }
  if (p.indestructible === true) return;
  if ((p.damage ?? 0) >= p.toughness) {
    out.push({ id: `704.5g:${p.id}`, kind: "destroy", rule: "704.5g", permanent: p.id });
  }
  if (p.deathtouchDamaged === true) {
    out.push({ id: `704.5h:${p.id}`, kind: "destroy", rule: "704.5h", permanent: p.id });
  }
}

function checkCounters(p: SbaPermanent, out: SbaAction[]): void {
  const loyalty = p.counters?.loyalty;
  if (hasType(p, "Planeswalker") && loyalty !== undefined && loyalty <= 0) {
    out.push({ id: `704.5i:${p.id}`, kind: "put-into-graveyard", rule: "704.5i", permanent: p.id });
  }
  const plus = counter(p, "+1/+1");
  const minus = counter(p, "-1/-1");
  if (plus > 0 && minus > 0) {
    const n = Math.min(plus, minus);
    out.push({
      id: `704.5q:${p.id}`,
      kind: "remove-counters",
      rule: "704.5q",
      permanent: p.id,
      counters: { "+1/+1": n, "-1/-1": n },
    });
  }
  const excess: Record<string, number> = {};
  for (const [kind, limit] of Object.entries(p.counterLimits ?? {})) {
    const have = counter(p, kind);
    if (have > limit) excess[kind] = have - limit;
  }
  if (Object.keys(excess).length > 0) {
    out.push({
      id: `704.5r:${p.id}`,
      kind: "remove-counters",
      rule: "704.5r",
      permanent: p.id,
      counters: excess,
    });
  }
  const finalChapter = p.finalChapter ?? 0;
  if (
    hasSubtype(p, "Saga") &&
    finalChapter > 0 &&
    counter(p, "lore") >= finalChapter &&
    p.abilityPending !== true
  ) {
    out.push({ id: `704.5s:${p.id}`, kind: "sacrifice", rule: "704.5s", permanent: p.id });
  }
}

/** Players who may protect a battle (CR 310.9a, 310.12a), in turn order after its controller. */
function protectorOptions(view: SbaView, battle: SbaPermanent): readonly PlayerId[] {
  if (hasSubtype(battle, "Siege")) return turnOrderAfter(view, battle.controller);
  if ((battle.subtypes ?? []).length === 0) {
    return inGame(view).some((p) => p.id === battle.controller) ? [battle.controller] : [];
  }
  // A battle type the module doesn't know (none exist besides Siege, CR 205.3q): any player in the game.
  return inGame(view).map((p) => p.id);
}

function checkBattle(view: SbaView, p: SbaPermanent, out: SbaAction[]): void {
  if (!hasType(p, "Battle")) return;
  const siege = hasSubtype(p, "Siege");
  const defense = p.counters?.defense;
  if (defense !== undefined && defense <= 0) {
    if (!siege) {
      out.push({ id: `704.5w:${p.id}`, kind: "put-into-graveyard", rule: "704.5w", permanent: p.id });
      return;
    }
    if (p.abilityPending !== true) {
      out.push({ id: `704.5v:${p.id}`, kind: "put-into-graveyard", rule: "704.5v", permanent: p.id });
      return;
    }
  }
  const active = new Set(inGame(view).map((x) => x.id));
  const options = protectorOptions(view, p);
  let rule: "704.5x" | "704.5y" | undefined;
  if (p.protector === null || p.protector === undefined || !active.has(p.protector)) {
    if (p.beingAttacked !== true) rule = "704.5x";
  } else if (!options.includes(p.protector)) {
    rule = "704.5y";
  }
  if (rule === undefined) return;
  const id = `${rule}:${p.id}`;
  const [only] = options;
  if (only === undefined) {
    out.push({ id, kind: "put-into-graveyard", rule, permanent: p.id });
  } else if (options.length === 1) {
    out.push({ id, kind: "set-protector", rule, permanent: p.id, protector: only });
  } else {
    out.push({ id, kind: "choose-protector", rule, player: p.controller, permanent: p.id, options });
  }
}

function auraLegal(view: SbaView, aura: SbaPermanent, byId: ReadonlyMap<ObjectId, SbaPermanent>): boolean {
  const to = aura.attachedTo ?? null;
  if (to === null) return false;
  if (to.kind === "player") {
    const player = inGame(view).find((x) => x.id === to.id);
    return player !== undefined && canEnchantPlayer(aura, to.id) && !playerProtectedFrom(player, aura);
  }
  if (to.id === aura.id) return false;
  const target = byId.get(to.id);
  if (!target) return false;
  if (target.phasedOut === true) return true;
  return canEnchantPermanent(aura, target) && !protectedFrom(target.protectionFrom, aura);
}

function equipmentLegal(eq: SbaPermanent, byId: ReadonlyMap<ObjectId, SbaPermanent>, needs: string): boolean {
  const to = eq.attachedTo ?? null;
  if (to === null) return true;
  if (to.kind === "player" || to.id === eq.id) return false;
  const target = byId.get(to.id);
  if (!target) return false;
  if (target.phasedOut === true) return true;
  return hasType(target, needs) && !protectedFrom(target.protectionFrom, eq);
}

function checkAttachment(
  view: SbaView,
  p: SbaPermanent,
  byId: ReadonlyMap<ObjectId, SbaPermanent>,
  out: SbaAction[],
): void {
  if (p.attachedTo === undefined) return; // attachment not tracked by the engine: left to the players
  const attached = p.attachedTo !== null;
  const isAura = hasSubtype(p, "Aura");
  const isEquipment = hasSubtype(p, "Equipment");
  const isFortification = hasSubtype(p, "Fortification");
  const cannotAttach =
    hasType(p, "Creature") || hasType(p, "Battle") || (!isAura && !isEquipment && !isFortification);
  if (attached && cannotAttach) {
    out.push({ id: `704.5p:${p.id}`, kind: "unattach", rule: "704.5p", permanent: p.id });
    return;
  }
  if (isAura) {
    if (!auraLegal(view, p, byId) && p.bestowed === true) {
      out.push({ id: `702.103f:${p.id}`, kind: "unattach", rule: "702.103f", permanent: p.id });
    } else if (!auraLegal(view, p, byId)) {
      out.push({ id: `704.5m:${p.id}`, kind: "put-into-graveyard", rule: "704.5m", permanent: p.id });
    }
    return;
  }
  if (attached && !equipmentLegal(p, byId, isEquipment ? "Creature" : "Land")) {
    out.push({ id: `704.5n:${p.id}`, kind: "unattach", rule: "704.5n", permanent: p.id });
  }
}

function checkRoles(permanents: readonly SbaPermanent[], out: SbaAction[]): void {
  const groups = new Map<string, SbaPermanent[]>();
  for (const p of permanents) {
    const to = p.attachedTo;
    if (!hasSubtype(p, "Role") || !to || to.kind !== "permanent") continue;
    const key = groupKey(to.id, p.controller);
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const newest = Math.max(...group.map((r) => r.timestamp));
    const keep = group.filter((r) => r.timestamp === newest).at(-1);
    for (const r of group) {
      if (r !== keep)
        out.push({ id: `704.5z:${r.id}`, kind: "put-into-graveyard", rule: "704.5z", permanent: r.id });
    }
  }
}

function legendRuleApplies(p: SbaPermanent, permanents: readonly SbaPermanent[]): boolean {
  if (p.exemptFromLegendRule === true) return false;
  return !permanents.some((src) => {
    const ex = src.legendRuleExemption;
    if (!ex) return false;
    if (ex.scope === "controller" && src.controller !== p.controller) return false;
    if (ex.tokensOnly === true && p.isToken !== true) return false;
    if (ex.commandersOnly === true && p.isCommander !== true) return false;
    return ex.filter === undefined || matchesFilter(p, ex.filter);
  });
}

function checkLegendRule(permanents: readonly SbaPermanent[], out: SbaAction[]): void {
  const groups = new Map<string, SbaPermanent[]>();
  for (const p of permanents) {
    if (!hasSupertype(p, "Legendary") || p.name === "" || !legendRuleApplies(p, permanents)) continue;
    const key = groupKey(p.controller, p.name);
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const group of groups.values()) {
    const first = group[0];
    if (!first || group.length < 2) continue;
    out.push({
      id: `704.5j:${first.controller}:${first.name}`,
      kind: "choose-legend",
      rule: "704.5j",
      player: first.controller,
      name: first.name,
      permanents: group.map((p) => p.id),
    });
  }
}

function checkWorldRule(permanents: readonly SbaPermanent[], out: SbaAction[]): void {
  const worlds = permanents.filter((p) => hasSupertype(p, "World"));
  if (worlds.length < 2) return;
  const newest = Math.max(...worlds.map((w) => w.timestamp));
  const tied = worlds.filter((w) => w.timestamp === newest).length > 1;
  for (const w of worlds) {
    if (tied || w.timestamp < newest) {
      out.push({ id: `704.5k:${w.id}`, kind: "put-into-graveyard", rule: "704.5k", permanent: w.id });
    }
  }
}

function checkPlayerStatus(view: SbaView, permanents: readonly SbaPermanent[], out: SbaAction[]): void {
  for (const p of inGame(view)) {
    if (p.dungeon?.onBottomRoom === true && p.dungeon.roomAbilityPending !== true) {
      out.push({ id: `704.5t:${p.id}`, kind: "complete-dungeon", rule: "704.5t", player: p.id });
    }
    const noSpeed = p.speed === undefined || p.speed === null;
    if (noSpeed && permanents.some((x) => x.controller === p.id && x.startYourEngines === true)) {
      out.push({ id: `704.5aa:${p.id}`, kind: "set-speed", rule: "704.5aa", player: p.id, speed: 1 });
    }
  }
}

/**
 * Every state-based action that applies to `view`, to be performed simultaneously (CR 704.3).
 * Returns [] once the game has a result. Order: players, then non-battlefield objects, then permanents.
 */
export function checkStateBasedActions(view: SbaView): readonly SbaAction[] {
  if (view.result !== undefined) return [];
  const out: SbaAction[] = [];
  // CR 702.26b: phased-out permanents are treated as though they don't exist.
  const permanents = view.permanents.filter((p) => p.phasedOut !== true);
  const byId = new Map(view.permanents.map((p) => [p.id, p]));
  checkPlayers(view, out);
  checkPlayerStatus(view, permanents, out);
  checkCards(view, out);
  for (const p of permanents) {
    checkCreature(p, out);
    checkCounters(p, out);
    checkBattle(view, p, out);
    checkAttachment(view, p, byId, out);
  }
  checkLegendRule(permanents, out);
  checkWorldRule(permanents, out);
  checkRoles(permanents, out);
  return out;
}
