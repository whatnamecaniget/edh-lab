/**
 * Combat (CR 506-511) over the table: declarations are checked by the combat module (T-160), damage is dealt
 * by it step by step (first strike, then regular), and the engine writes the results to the table: marked
 * damage, life, poison, loyalty, lifelink and commander damage (CR 903.10a).
 */
import * as combat from "../rules/combat/index.ts";
import * as turn from "../rules/turn/index.ts";
import type { TableCard } from "../table/types.ts";
import { hasHaste, summoningSick } from "./actions.ts";
import { animationOf, cardData, characteristics, liveCharacteristics, modsOf } from "./cards.ts";
import {
  addDecision,
  battlefield,
  type Ctx,
  emit,
  info,
  isLiving,
  locate,
  pid,
  refuse,
  rule,
  seatName,
  seatOf,
  seeCard,
  set,
  tbl,
  turnState,
} from "./core.ts";
import { fireTriggers, runTurn } from "./flow.ts";
import type {
  AttackTargetChoice,
  CombatRecord,
  DamageAssignmentChoice,
  GameState,
  IntentBody,
} from "./types.ts";

type AttackIntent = Extract<IntentBody, { type: "declareAttackers" }>;
type BlockIntent = Extract<IntentBody, { type: "declareBlockers" }>;

const commanderKey = (card: TableCard): string => `${card.owner}:${card.commander ?? 0}`;

function isCreatureCard(g: GameState, card: TableCard): boolean {
  if (card.faceDown) return true;
  // T-193: an animation effect (Earthbend) makes a land a creature (CR 613.1d).
  return liveCharacteristics(g, card, info(g, card.id)?.face ?? 0).types.includes("Creature");
}

/** T-193: the current combat phase lets only land creatures attack (Bumi, Unleashed). */
function landOnlyCombat(g: GameState): boolean {
  const list = g.landAttackOnly;
  if (!list || list.length === 0) return false;
  const now = g.turn?.turn.number ?? 0;
  const index = g.combats?.turn === now ? g.combats.attacked.length - 1 : -1;
  return list.some((x) => x.turn === now && x.combat === index);
}

export function combatCreature(g: GameState, card: TableCard): combat.CombatCreature {
  const data = cardData(g, card);
  const rec = info(g, card.id);
  const ch = liveCharacteristics(g, card, rec?.face ?? 0);
  const mod = modsOf(g, card.id);
  const counters = (card.counters["+1/+1"] ?? 0) - (card.counters["-1/-1"] ?? 0);
  const plus = counters + mod.power;
  const plusT = counters + mod.toughness;
  const granted = mod.keywords.filter((k): k is combat.CombatKeyword =>
    (combat.COMBAT_KEYWORDS as readonly string[]).includes(k),
  );
  const state: Partial<combat.CombatCreature> = {
    // T-193: a combat phase in which only land creatures can attack (Bumi, Unleashed).
    ...(landOnlyCombat(g) && !ch.types.includes("Land") ? { cantAttack: true } : {}),
    owner: pid(card.owner),
    damage: rec?.damage ?? 0,
    counters: card.counters,
    tapped: card.tapped,
    summoningSick: summoningSick(g, card) && !hasHaste(g, card),
    ...(card.commander !== null ? { isCommander: true, commanderId: commanderKey(card) } : {}),
  };
  if (!data || card.faceDown) {
    return {
      id: String(card.id),
      name: card.faceDown ? "Face-down creature" : card.face.name,
      controller: pid(card.controller),
      power: (card.faceDown ? 2 : (ch.power ?? 0)) + plus,
      toughness: (card.faceDown ? 2 : (ch.toughness ?? 0)) + plusT,
      colours: "",
      types: ["Creature"],
      keywords: granted,
      ...state,
    };
  }
  const made = combat.combatCreatureFromCard(data, String(card.id), pid(card.controller), {
    ...state,
    power: (ch.power ?? 0) + plus,
    toughness: (ch.toughness ?? 0) + plusT,
    // T-193: an animated land is a "Land Creature" (CR 613.1d).
    ...(animationOf(g, card.id) ? { types: [...ch.types, ...ch.subtypes] } : {}),
  });
  if (granted.length === 0) return made;
  return { ...made, keywords: [...new Set([...made.keywords, ...granted])] };
}

function combatPlayers(g: GameState): combat.CombatPlayer[] {
  return g.table.players
    .filter((p) => isLiving(g, p.seat))
    .map((p) => {
      const commanderDamage: Record<string, number> = {};
      for (const [from, row] of (p.commanderDamage ?? []).entries()) {
        for (const [i, d] of row.entries()) if (d > 0) commanderDamage[`${from}:${i}`] = d;
      }
      return { id: pid(p.seat), name: p.name, life: p.life, poison: p.counters.poison ?? 0, commanderDamage };
    });
}

function planeswalkers(g: GameState): combat.CombatPlaneswalker[] {
  return battlefield(g.table)
    .filter((card) => isLiving(g, card.controller) && !card.faceDown)
    .filter((card) =>
      characteristics(cardData(g, card), card, info(g, card.id)?.face ?? 0).types.includes("Planeswalker"),
    )
    .map((card) => ({
      id: String(card.id),
      name: card.face.name,
      controller: pid(card.controller),
      owner: pid(card.owner),
      loyalty: card.counters.loyalty ?? 0,
    }));
}

export function combatBoard(g: GameState, creatures?: readonly TableCard[]): combat.CombatBoard {
  const t = g.turn as turn.TurnState;
  const list = (creatures ?? battlefield(g.table)).filter(
    (card) => isLiving(g, card.controller) && isCreatureCard(g, card),
  );
  return {
    activePlayer: t.turn.active,
    players: combatPlayers(g),
    creatures: list.map((card) => combatCreature(g, card)),
    planeswalkers: planeswalkers(g),
  };
}

function attackTarget(t: AttackTargetChoice): combat.AttackTarget {
  return "player" in t
    ? { kind: "player", player: pid(t.player) }
    : { kind: "planeswalker", id: String(t.planeswalker) };
}

function fromAttackTarget(t: combat.AttackTarget): AttackTargetChoice | null {
  if (t.kind === "player") return { player: seatOf(t.player) };
  if (t.kind === "planeswalker") return { planeswalker: Number(t.id) };
  return null;
}

export function attackCandidates(
  g: GameState,
  seat: number,
): { card: number; targets: AttackTargetChoice[] }[] {
  const board = combatBoard(g);
  const out: { card: number; targets: AttackTargetChoice[] }[] = [];
  for (const cr of board.creatures) {
    if (cr.controller !== pid(seat)) continue;
    if (combat.attackRestrictions(board, cr).length > 0) continue;
    const targets = combat
      .legalAttackTargets(board, cr.id)
      .map(fromAttackTarget)
      .filter((x): x is AttackTargetChoice => x !== null);
    if (targets.length > 0) out.push({ card: Number(cr.id), targets });
  }
  return out;
}

export function hasAttackCandidates(g: GameState, seat: number): boolean {
  return attackCandidates(g, seat).length > 0;
}

function attackDeclarations(record: CombatRecord): combat.AttackDeclaration[] {
  return record.attacks.map((a) => ({ attackerId: String(a.card), target: attackTarget(a.target) }));
}

/** The attackers this seat defends against (attacking it or its planeswalkers). */
function attacksOn(g: GameState, seat: number): CombatRecord["attacks"] {
  return (g.combat?.attacks ?? []).filter((a) =>
    "player" in a.target
      ? a.target.player === seat
      : locate(g.table, a.target.planeswalker)?.card.controller === seat,
  );
}

export function blockCandidates(g: GameState, seat: number): { card: number; attackers: number[] }[] {
  const mine = attacksOn(g, seat);
  if (mine.length === 0) return [];
  const attackers = mine
    .map((a) => locate(g.table, a.card)?.card)
    .filter((x): x is TableCard => x !== undefined);
  const own = battlefield(g.table).filter((card) => card.controller === seat);
  const board = combatBoard(g, [...attackers, ...own]);
  const decl = mine.map((a) => ({ attackerId: String(a.card), target: attackTarget(a.target) }));
  const out: { card: number; attackers: number[] }[] = [];
  for (const cr of board.creatures) {
    if (cr.controller !== pid(seat)) continue;
    const can = combat.blockableAttackers(board, decl, cr.id).map(Number);
    if (can.length > 0) out.push({ card: Number(cr.id), attackers: can });
  }
  return out;
}

export function canBlockAny(g: GameState, seat: number): boolean {
  return blockCandidates(g, seat).length > 0;
}

function hasFirstStrike(g: GameState, ids: readonly number[]): boolean {
  return ids.some((id) => {
    const card = locate(g.table, id)?.card;
    if (!card) return false;
    const k = combatCreature(g, card).keywords;
    return k.includes("first strike") || k.includes("double strike");
  });
}

export function declareAttackers(c: Ctx, seat: number, intent: AttackIntent): void {
  const t = turnState(c);
  if (t.awaiting?.kind !== "declareAttackers" || t.awaiting.player !== pid(seat))
    refuse("not-now", "You can't declare attackers now.", "508.1");
  const seen = new Set<number>();
  for (const a of intent.attackers) {
    const w = seeCard(c, a.card, seat);
    if (w.zone !== "battlefield")
      refuse("wrong-zone", "Only creatures on the battlefield can attack.", "508.1a");
    if (w.card.controller !== seat)
      refuse("not-yours", "You can only attack with creatures you control.", "508.1a");
    if (seen.has(a.card)) refuse("bad-intent", "A creature can attack only once.", "508.1a");
    seen.add(a.card);
    if ("player" in a.target && (!isLiving(c.g, a.target.player) || a.target.player === seat))
      refuse("attack", "You can only attack an opponent still in the game.", "506.2");
    if ("planeswalker" in a.target) {
      const pw = seeCard(c, a.target.planeswalker, seat);
      if (pw.zone !== "battlefield") refuse("attack", "That planeswalker isn't on the battlefield.", "506.2");
    }
  }
  const board = combatBoard(c.g);
  const decls = intent.attackers.map((a) => ({ attackerId: String(a.card), target: attackTarget(a.target) }));
  const v = combat.validateAttackers(board, decls);
  const first = v.errors[0];
  const overridden = rule(c, v.ok, "attack", first?.message ?? "", first?.cr ?? "508.1");
  const tapped = overridden
    ? intent.attackers
        .map((a) => a.card)
        .filter((id) => {
          const cr = board.creatures.find((x) => x.id === String(id));
          return cr !== undefined && !cr.keywords.includes("vigilance");
        })
    : v.tapped.map(Number);
  if (tapped.length > 0) tbl(c, { type: "tap", cards: tapped, tapped: true }, seat);
  const defenders = [
    ...new Set(
      intent.attackers.map((a) =>
        "player" in a.target
          ? a.target.player
          : (locate(c.g.table, a.target.planeswalker)?.card.controller ?? seat),
      ),
    ),
  ].filter((d) => d !== seat && isLiving(c.g, d));
  set(c, {
    combat: {
      attacks: intent.attackers.map((a) => ({ card: a.card, target: a.target })),
      blocks: [],
      firstStrikeDealers: [],
      pendingStep: null,
    },
  });
  const ids = intent.attackers.map((a) => a.card);
  // T-182b: the creatures that attacked in this combat (CR 508.1), for "attacked this turn" and "for the first
  // time each turn" (Relentless Assault, Aurelia).
  const now = c.g.turn?.turn.number ?? 0;
  const log = c.g.combats?.turn === now ? c.g.combats.attacked : [];
  const done = log.length > 0 ? log.slice(0, -1) : [];
  const current = log.length > 0 ? (log[log.length - 1] ?? []) : [];
  set(c, { combats: { turn: now, attacked: [...done, [...current, ...ids]] } });
  runTurn(c, (s) =>
    turn.declareAttackers(
      s,
      pid(seat),
      { defenders: defenders.map(pid) },
      { firstStrike: hasFirstStrike(c.g, ids) },
    ),
  );
  if (intent.attackers.length === 0)
    emit(c, "attack", `${seatName(c.g, seat)} doesn't attack.`, { seat, cr: "508.1" });
  else {
    const names = ids.map((id) => locate(c.g.table, id)?.card.face.name ?? "a creature");
    const whom = defenders.map((d) => seatName(c.g, d)).join(" and ");
    emit(c, "attack", `${seatName(c.g, seat)} attacks ${whom} with ${names.join(", ")}.`, {
      seat,
      cr: "508.1",
    });
  }
  for (const a of intent.attackers) {
    const defender =
      "player" in a.target
        ? a.target.player
        : (locate(c.g.table, a.target.planeswalker)?.card.controller ?? seat);
    fireTriggers(c, { kind: "attacks", card: a.card, controller: seat, defender });
  }
}

export function declareBlockers(c: Ctx, seat: number, intent: BlockIntent): void {
  const t = turnState(c);
  if (t.awaiting?.kind !== "declareBlockers" || t.awaiting.players[0] !== pid(seat))
    refuse("not-now", "You can't declare blockers now.", "509.1");
  const record = c.g.combat as CombatRecord;
  const mine = attacksOn(c.g, seat);
  const seen = new Set<number>();
  for (const b of intent.blockers) {
    const w = seeCard(c, b.card, seat);
    if (w.zone !== "battlefield")
      refuse("wrong-zone", "Only creatures on the battlefield can block.", "509.1a");
    if (w.card.controller !== seat)
      refuse("not-yours", "You can only block with creatures you control.", "509.1a");
    if (seen.has(b.card)) refuse("bad-intent", "List each blocker once.", "509.1a");
    seen.add(b.card);
    if (b.attackers.length === 0) refuse("bad-intent", "A blocker must block an attacker.", "509.1a");
    for (const a of b.attackers) {
      if (!mine.some((m) => m.card === a))
        refuse("block", "That creature isn't attacking you or your planeswalkers.", "509.1a");
    }
  }
  const attackers = mine
    .map((a) => locate(c.g.table, a.card)?.card)
    .filter((x): x is TableCard => x !== undefined);
  const own = battlefield(c.g.table).filter((card) => card.controller === seat);
  const board = combatBoard(c.g, [...attackers, ...own]);
  const decl = mine.map((a) => ({ attackerId: String(a.card), target: attackTarget(a.target) }));
  const blocks = intent.blockers.map((b) => ({
    blockerId: String(b.card),
    attackerIds: b.attackers.map(String),
  }));
  const v = combat.validateBlockers(board, decl, blocks);
  const first = v.errors[0];
  rule(c, v.ok, "block", first?.message ?? "", first?.cr ?? "509.1");
  const all = [
    ...record.blocks,
    ...intent.blockers.map((b) => ({ card: b.card, attackers: [...b.attackers] })),
  ];
  set(c, { combat: { ...record, blocks: all } });
  const fs = hasFirstStrike(c.g, [...record.attacks.map((a) => a.card), ...all.map((b) => b.card)]);
  runTurn(c, (s) => turn.declareBlockers(s, pid(seat), { firstStrike: fs }));
  if (intent.blockers.length === 0)
    emit(c, "block", `${seatName(c.g, seat)} doesn't block.`, { seat, cr: "509.1" });
  else {
    const text = intent.blockers
      .map(
        (b) =>
          `${locate(c.g.table, b.card)?.card.face.name ?? "a creature"} blocks ${b.attackers.map((a) => locate(c.g.table, a)?.card.face.name ?? "an attacker").join(" and ")}`,
      )
      .join("; ");
    emit(c, "block", `${seatName(c.g, seat)}: ${text}.`, { seat, cr: "509.1" });
    // CR 509.1i, 509.3: blocking triggers ("whenever ~ blocks", "whenever ~ becomes blocked").
    fireTriggers(c, {
      kind: "blocks",
      controller: seat,
      blocks: intent.blockers.map((b) => ({ card: b.card, attackers: [...b.attackers] })),
    });
  }
}

function damageInput(
  g: GameState,
  record: CombatRecord,
  step: combat.CombatDamageStepKind,
): combat.CombatDamageInput {
  const present = new Set(
    battlefield(g.table)
      .filter((card) => isLiving(g, card.controller))
      .map((card) => card.id),
  );
  const ids = new Set<number>([...record.attacks.map((a) => a.card), ...record.blocks.map((b) => b.card)]);
  const creatures = [...ids]
    .filter((id) => present.has(id))
    .map((id) => locate(g.table, id)?.card)
    .filter((card): card is TableCard => card !== undefined && isCreatureCard(g, card))
    .map((card) => combatCreature(g, card));
  const alive = new Set(creatures.map((cr) => cr.id));
  return {
    players: combatPlayers(g),
    creatures,
    planeswalkers: planeswalkers(g),
    attacks: attackDeclarations(record).filter((a) => alive.has(a.attackerId)),
    blocks: record.blocks.map((b) => ({ blockerId: String(b.card), attackerIds: b.attackers.map(String) })),
    ...(step === "regular" ? { firstStrikeDealers: record.firstStrikeDealers.map(String) } : {}),
    ...(g.mods?.preventCombatDamage ? { preventAllCombatDamage: true } : {}),
  };
}

/** CR 510.1c: the attacking player divides damage when an attacker is blocked by several creatures or tramples. */
function needsDivision(input: combat.CombatDamageInput, step: combat.CombatDamageStepKind): string[] {
  const dealers = new Set(combat.damageDealers(input, step).map((cr) => cr.id));
  const alive = new Set(input.creatures.map((cr) => cr.id));
  const out: string[] = [];
  for (const a of input.attacks) {
    if (!dealers.has(a.attackerId)) continue;
    const blockers = input.blocks.filter(
      (b) => b.attackerIds.includes(a.attackerId) && alive.has(b.blockerId),
    );
    const cr = input.creatures.find((x) => x.id === a.attackerId);
    if (!cr || cr.power <= 0) continue;
    if (blockers.length >= 2 || (blockers.length >= 1 && cr.keywords.includes("trample")))
      out.push(a.attackerId);
  }
  return out;
}

/** Entering a combat damage step (CR 510.1): ask for a division when the rules leave one, else deal it. */
export function combatDamageStep(c: Ctx, step: combat.CombatDamageStepKind): void {
  const record = c.g.combat;
  if (!record || record.attacks.length === 0) return;
  const input = damageInput(c.g, record, step);
  const split = needsDivision(input, step);
  const active = seatOf(turnState(c).turn.active);
  if (split.length > 0 && isLiving(c.g, active) && c.g.ruleMode !== "off") {
    const suggested = combat.defaultDamageAssignment(input, step);
    set(c, { combat: { ...record, pendingStep: step } });
    addDecision(c, {
      kind: "combatDamage",
      seat: active,
      cr: "510.1c",
      title: "Divide combat damage",
      step,
      attackers: split.map((id) => {
        const cr = input.creatures.find((x) => x.id === id) as combat.CombatCreature;
        return {
          card: Number(id),
          power: cr.power,
          blockers: input.blocks.filter((b) => b.attackerIds.includes(id)).map((b) => Number(b.blockerId)),
          trample: cr.keywords.includes("trample"),
          suggested: (suggested[id] ?? []).map(toChoice),
        };
      }),
    });
    return;
  }
  dealDamage(c, step, {});
}

function toChoice(a: combat.CombatAssignedDamage): DamageAssignmentChoice {
  return {
    target: a.target.kind === "player" ? { player: seatOf(a.target.id) } : { card: Number(a.target.id) },
    amount: a.amount,
  };
}

export function toAssignment(
  map: Readonly<Record<string, readonly DamageAssignmentChoice[]>>,
  g: GameState,
): combat.CombatDamageAssignmentMap {
  const out: Record<string, combat.CombatAssignedDamage[]> = {};
  for (const [id, list] of Object.entries(map)) {
    out[id] = list.map((a) => {
      if ("player" in a.target)
        return { target: { kind: "player", id: pid(a.target.player) }, amount: a.amount };
      const card = locate(g.table, a.target.card)?.card;
      const isPw =
        card && characteristics(cardData(g, card), card, 0).types.includes("Planeswalker") && !card.faceDown;
      return {
        target: { kind: isPw ? "planeswalker" : "creature", id: String(a.target.card) },
        amount: a.amount,
      };
    });
  }
  return out;
}

/** Checks a division the attacking player sent (CR 510.1c, 702.19b). */
export function checkDivision(
  c: Ctx,
  step: combat.CombatDamageStepKind,
  map: Readonly<Record<string, readonly DamageAssignmentChoice[]>>,
): void {
  const record = c.g.combat;
  if (!record) refuse("not-now", "There is no combat.", "506.1");
  const input = damageInput(c.g, record, step);
  const errors = combat.validateDamageAssignment(input, step, toAssignment(map, c.g));
  if (errors.length > 0)
    refuse("damage", errors[0]?.message ?? "That division isn't allowed.", errors[0]?.cr ?? "510.1c");
}

/** Deals one step's combat damage at once (CR 510.2) and writes it to the table. */
export function dealDamage(
  c: Ctx,
  step: combat.CombatDamageStepKind,
  explicit: Readonly<Record<string, readonly DamageAssignmentChoice[]>>,
): void {
  const record = c.g.combat;
  if (!record) return;
  const input = damageInput(c.g, record, step);
  const out = combat.resolveCombatDamageStep(input, step, toAssignment(explicit, c.g));
  const events =
    out.errors.length > 0 ? combat.resolveCombatDamageStep(input, step, {}).result.events : out.result.events;
  const gains = new Map<number, number>();
  const lifeChanges: [number, number][] = [];
  const lines: string[] = [];
  for (const e of events) {
    if (e.dealt <= 0) continue;
    const src = locate(c.g.table, Number(e.sourceId))?.card;
    if (!src) continue;
    const name = src.faceDown ? "A face-down creature" : src.face.name;
    if (e.target.kind === "creature") {
      const id = Number(e.target.id);
      const target = locate(c.g.table, id)?.card;
      if (!target) continue;
      if (e.result === "-1/-1 counters")
        // T-197: the damage source's controller puts them (wither, infect: CR 702.80a, 702.90b, 122.6).
        tbl(c, { type: "counter", target: { card: id }, kind: "-1/-1", delta: e.dealt }, src.controller);
      else {
        const rec = info(c.g, id);
        if (rec)
          set(c, {
            permanents: {
              ...c.g.permanents,
              [String(id)]: {
                ...rec,
                damage: rec.damage + e.dealt,
                deathtouched: rec.deathtouched || e.deathtouch,
              },
            },
          });
      }
      lines.push(`${name} deals ${e.dealt} to ${target.face.name}`);
    } else if (e.target.kind === "player") {
      const seat = seatOf(e.target.id);
      const commander = e.commander && src.commander !== null;
      // CR 903.10a: any combat damage a commander deals counts, infect included.
      if (commander)
        tbl(
          c,
          {
            type: "commanderDamage",
            player: seat,
            from: src.owner,
            commander: src.commander as number,
            delta: e.dealt,
          },
          seat,
        );
      if (e.result === "poison") {
        tbl(c, { type: "counter", target: { player: seat }, kind: "poison", delta: e.dealt }, seat);
        // CR 702.90b: infect damage gives poison, not life loss; the table's commander-damage tally moved life.
        if (commander) tbl(c, { type: "life", player: seat, delta: e.dealt }, seat);
      } else if (!commander) tbl(c, { type: "life", player: seat, delta: -e.dealt }, seat);
      if (e.result !== "poison") lifeChanges.push([seat, -e.dealt]);
      lines.push(
        `${name} deals ${e.dealt} to ${seatName(c.g, seat)}${e.commander ? " (commander damage)" : ""}`,
      );
    } else if (e.target.kind === "planeswalker") {
      const id = Number(e.target.id);
      const pw = locate(c.g.table, id)?.card;
      if (pw)
        tbl(c, { type: "counter", target: { card: id }, kind: "loyalty", delta: -e.dealt }, pw.controller);
      lines.push(`${name} deals ${e.dealt} to ${pw?.face.name ?? "a planeswalker"}`);
    }
    if (e.lifelink) gains.set(src.controller, (gains.get(src.controller) ?? 0) + e.dealt);
  }
  for (const [seat, n] of gains) {
    if (!isLiving(c.g, seat)) continue;
    tbl(c, { type: "life", player: seat, delta: n }, seat);
    lifeChanges.push([seat, n]);
  }
  const dealers = combat.damageDealers(input, step).map((cr) => Number(cr.id));
  set(c, {
    combat: {
      ...record,
      pendingStep: null,
      firstStrikeDealers: step === "first-strike" ? dealers : record.firstStrikeDealers,
    },
  });
  if (lines.length > 0)
    emit(c, "damage", `${lines.join("; ")}.`, { cr: step === "first-strike" ? "510.4" : "510.2" });
  for (const e of events) {
    if (e.dealt <= 0) continue;
    const src = locate(c.g.table, Number(e.sourceId))?.card;
    if (!src) continue;
    fireTriggers(c, {
      kind: "combatDamage",
      source: src.id,
      controller: src.controller,
      player: e.target.kind === "player" ? seatOf(e.target.id) : null,
      amount: e.dealt,
      ...(e.target.kind !== "player" ? { target: Number(e.target.id) } : {}),
    });
  }
  // CR 120.3a, 702.15b: life lost to combat damage and gained through lifelink ("whenever you gain life", 119.9).
  for (const [seat, delta] of lifeChanges) fireTriggers(c, { kind: "life", player: seat, delta });
}
