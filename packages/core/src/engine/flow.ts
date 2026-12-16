/**
 * The engine loop: turn-based actions from the turn module's events (untap, draw, combat damage, cleanup),
 * state-based actions before anyone gets priority, triggered abilities, resolving the stack through the
 * runtime, and auto-passing players who have nothing to do.
 */
import * as mana from "../rules/mana/index.ts";
import * as targeting from "../rules/targeting/index.ts";
import * as turn from "../rules/turn/index.ts";
import { apply } from "../table/apply.ts";
import type { TableAction } from "../table/types.ts";
import { hasAction, MAX_COPIES, payMana } from "./actions.ts";
import { earthbendReturn, endAnimations, resolveEarthbendReturn } from "./animate.ts";
import {
  cardData,
  characteristics,
  entersTapped,
  entersWithChoice,
  isPermanentFace,
  noUntap,
} from "./cards.ts";
import { canBlockAny, combatDamageStep, hasAttackCandidates } from "./combat.ts";
import { copySpell } from "./copies.ts";
import {
  addDecision,
  bumpTick,
  type Ctx,
  EngineBug,
  emit,
  emptyPools,
  endGame,
  info,
  isLiving,
  locate,
  newCtx,
  pid,
  reconcile,
  seatName,
  seatOf,
  set,
  setInfo,
  tbl,
  turnCtx,
  turnState,
} from "./core.ts";
import { applyEntering, othersEnterTapped } from "./entering.ts";
import type { DecisionDraft, Resolution, RuntimeKit, TriggerEvent, TriggerInstance } from "./runtime.ts";
import { checkSba } from "./sba.ts";
import {
  expandSpecs,
  fromRef,
  sourceFor,
  specHints,
  targetCtx,
  targetStillLegal,
  toTurnRef,
} from "./targets.ts";
import type { GameState, StackDetail, TargetChoice } from "./types.ts";
import { DEFAULT_STOPS } from "./types.ts";

/** Safety cap on loop rounds in one submit (an auto-passed game can run many turns). */
const SETTLE_LIMIT = 50_000;

export function runTurn(c: Ctx, f: (t: turn.TurnState) => turn.TurnResult): void {
  const r = f(turnState(c));
  set(c, { turn: r.state });
  handleTurnEvents(c, r.events);
}

/** Applies what a turn transition says happened (CR 502-514 turn-based actions). */
export function handleTurnEvents(c: Ctx, events: readonly turn.TurnEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case "turnStart": {
        const seat = seatOf(e.player);
        const tick = bumpTick(c);
        set(c, {
          turnStarts: c.g.turnStarts.map((t, i) => (i === seat ? tick : t)),
          table: { ...c.g.table, turn: e.turn, active: seat },
          combat: null,
        });
        emit(c, "turn", `Turn ${e.turn}: ${seatName(c.g, seat)}${e.extra ? " (extra turn)" : ""}.`, {
          seat,
          cr: "500.1",
        });
        break;
      }
      case "untap":
        untapStep(c, seatOf(e.player));
        break;
      case "draw":
        drawCards(c, seatOf(e.player), 1, "504.1");
        break;
      case "stepStart":
        // T-182b: a combat phase begins (CR 506.1): the turn's combat log gets an entry (first, second combat).
        if (e.step === "beginCombat") beginCombatLog(c);
        if (e.step === "upkeep" || e.step === "end") fireDelayed(c, e.step, seatOf(e.player));
        if (e.step === "upkeep" || e.step === "end" || e.step === "beginCombat" || e.step === "draw")
          fireTriggers(c, { kind: "step", step: e.step, active: seatOf(e.player) });
        if (e.step === "main" && e.precombatMain) sagaLore(c, seatOf(e.player));
        // T-197: "at the beginning of your first / postcombat main phase" (CR 505.1a, 505.1b, 603.2), after the
        // Saga's lore counter (a turn-based action, CR 505.4, 715.3c).
        if (e.step === "main")
          fireTriggers(c, {
            kind: "step",
            step: e.precombatMain ? "main1" : "main2",
            active: seatOf(e.player),
          });
        break;
      case "skipped":
        if (e.what === "draw" && e.rule !== "500.11")
          emit(c, "skip", `${seatName(c.g, seatOf(e.player))} skips the first draw.`, { cr: e.rule });
        break;
      case "combatDamage":
        combatDamageStep(c, e.firstStrike ? "first-strike" : "regular");
        break;
      case "combatEnd":
        set(c, { combat: null });
        break;
      case "cleanupDamage":
        clearDamage(c);
        break;
      case "stepEnd":
        emptyPools(c, e.step === "cleanup");
        break;
      case "gameOver":
        endGame(c, e.winner === null ? null : seatOf(e.winner), "last player standing");
        break;
      default:
        break;
    }
  }
}

/**
 * CR 603.7 (T-193): delayed triggered abilities waiting for this step ("at the beginning of the next upkeep")
 * trigger once and are gone.
 */
function fireDelayed(c: Ctx, step: "upkeep" | "end", active: number): void {
  const list = c.g.delayed ?? [];
  if (list.length === 0 || c.g.ruleMode === "off") return;
  const due = list.filter((x) => x.step === step && (x.whose === "next" || x.controller === active));
  if (due.length === 0) return;
  const rest = list.filter((x) => !due.includes(x));
  if (rest.length > 0) set(c, { delayed: rest });
  else {
    const { delayed: _gone, ...g } = c.g;
    c.g = g;
  }
  queueInstances(
    c,
    due
      .filter((x) => isLiving(c.g, x.controller))
      .map((x) => ({
        controller: x.controller,
        source: x.source,
        name: x.name,
        text: x.text,
        oracleId: x.oracleId,
        data: x.data,
      })),
  );
}

/** T-182b: the turn's combat phases (CR 500.8, 506.1): a new entry as each one begins. */
function beginCombatLog(c: Ctx): void {
  const now = c.g.turn?.turn.number ?? 0;
  const log = c.g.combats?.turn === now ? c.g.combats : { turn: now, attacked: [] };
  set(c, { combats: { turn: now, attacked: [...log.attacked, []] } });
}

/** CR 505.4, 715.3c: as the precombat main phase begins, the active player puts a lore counter on each Saga. */
function sagaLore(c: Ctx, seat: number): void {
  if (c.g.ruleMode === "off" || !isLiving(c.g, seat)) return;
  for (const card of c.g.table.players[seat]?.zones.battlefield ?? []) {
    if (card.controller !== seat || card.faceDown) continue;
    const data = cardData(c.g, card);
    if (!data) continue;
    const face = info(c.g, card.id)?.face ?? 0;
    const ch = characteristics(data, card, face);
    if (!ch.subtypes.includes("Saga")) continue;
    tbl(c, { type: "counter", target: { card: card.id }, kind: "lore", delta: 1 }, seat);
    const lore = locate(c.g.table, card.id)?.card.counters.lore ?? 0;
    const roman = ["I", "II", "III", "IV", "V", "VI"][lore - 1] ?? String(lore);
    const line = ch.lines.find((l) => new RegExp(`^(?:[IVX]+, )*${roman}\\b`).test(l));
    if (!line) continue;
    addDecision(c, {
      kind: "manual",
      seat,
      reason: "resolve",
      cr: "715.2b",
      title: `${ch.name}: chapter ${roman}`,
      text: line,
      card: { id: card.id, name: ch.name },
    });
  }
}

function untapStep(c: Ctx, seat: number): void {
  const p = c.g.table.players[seat];
  if (!p) return;
  const ids = p.zones.battlefield
    .filter((card) => {
      if (!card.tapped) return false;
      const data = cardData(c.g, card);
      return !(data && !card.faceDown && noUntap(data, info(c.g, card.id)?.face ?? 0));
    })
    .map((card) => card.id);
  for (let i = 0; i < ids.length; i += 150)
    tbl(c, { type: "tap", cards: ids.slice(i, i + 150), tapped: false }, seat);
}

export function drawCards(c: Ctx, seat: number, count: number, cr: string): void {
  const empty = (c.g.table.players[seat]?.zones.library.length ?? 0) < count;
  tbl(c, { type: "draw", player: seat, count }, seat);
  emit(
    c,
    "draw",
    `${seatName(c.g, seat)} draws ${count === 1 ? "a card" : `${count} cards`}${empty ? " from an empty library" : ""}.`,
    { seat, cr },
  );
  fireTriggers(c, { kind: "draw", player: seat, count });
}

function clearDamage(c: Ctx): void {
  if (!Object.values(c.g.permanents).some((p) => p.damage > 0 || p.deathtouched)) return;
  const permanents = Object.fromEntries(
    Object.entries(c.g.permanents).map(([k, v]) => [
      k,
      v.damage > 0 || v.deathtouched ? { ...v, damage: 0, deathtouched: false } : v,
    ]),
  );
  set(c, { permanents });
}

// ------------------------------------------------------------------------------------------- triggers

/** CR 603.2: asks the runtime what triggered and queues it until a player would get priority. */
export function fireTriggers(c: Ctx, event: TriggerEvent): void {
  if (c.g.ruleMode === "off" || !c.g.turn || c.g.turn.gameOver) return;
  fireRuntimeTriggers(c, event);
  // T-193: Earthbend's delayed trigger (CR 701.66a), whatever the runtime.
  if (event.kind === "leaves" && event.animations) earthbendReturn(c, event, event.animations);
}

function fireRuntimeTriggers(c: Ctx, event: TriggerEvent): void {
  let found: readonly TriggerInstance[] = [];
  try {
    found = c.runtime.triggersFor(c.g, event);
  } catch {
    found = [];
  }
  const live = found.filter((t) => isLiving(c.g, t.controller));
  // CR 605.4a: triggered mana abilities resolve at once, without the stack (T-182a). One that needs a choice
  // (Fertile Ground's colour) goes on the stack, where its prompt adds the mana; one that would add nothing
  // (Utopia Sprawl's colour was chosen by hand and isn't recorded) goes on the stack to be resolved by hand.
  const queued: TriggerInstance[] = [];
  for (const x of live) {
    const how = x.manaAbility ? resolveManaTrigger(c, x) : "stack";
    if (how === "stack") queued.push(x);
    else if (how === "manual") {
      const { data: _data, manaAbility: _mana, ...byHand } = x;
      queued.push(byHand);
    }
  }
  queueInstances(c, queued);
}

/** Puts triggered abilities in the waiting list (CR 603.3): they go on the stack before a player gets priority. */
export function queueInstances(c: Ctx, queued: readonly TriggerInstance[]): void {
  if (queued.length === 0) return;
  runTurn(c, (t) =>
    turn.queueTriggers(
      t,
      queued.map((x) => ({
        controller: pid(x.controller),
        source: String(x.source),
        name: x.name,
        ...(x.oracleId ? { oracleId: x.oracleId } : {}),
        payload: JSON.parse(
          JSON.stringify({
            text: x.text,
            specs: x.targets ?? [],
            ...(x.data !== undefined ? { data: x.data } : {}),
          }),
        ),
      })),
    ),
  );
}

/**
 * CR 605.4a: a triggered mana ability (Wild Growth: "Whenever enchanted land is tapped for mana, its controller
 * adds an additional {G}") resolves right away through the runtime, never on the stack ("resolved"). With nothing
 * changed: "stack" when it needs a choice (a colour) or the runtime can't do it, "manual" when it would add no
 * mana (a reminder, never silence; T-182a).
 */
function resolveManaTrigger(c: Ctx, x: TriggerInstance): "resolved" | "stack" | "manual" {
  const d: StackDetail = {
    id: `mana${c.g.seq}`,
    kind: "ability",
    abilityKind: "triggered",
    card: x.source,
    oracleId: x.oracleId ?? "",
    controller: x.controller,
    name: x.name,
    text: x.text,
    face: info(c.g, x.source)?.face ?? 0,
    targets: {},
    modes: [],
    x: 0,
    kicked: 0,
    from: "trigger",
    commander: false,
    effect: "manual",
    ...(x.data !== undefined ? { data: x.data } : {}),
  };
  let r: Resolution | null;
  try {
    r = c.runtime.resolve(c.g, d, makeKit(c));
  } catch (e) {
    if (e instanceof EngineBug) throw e;
    r = null;
  }
  if (!r || r.decisions.length > 0) return "stack";
  const units = (g: GameState): number => g.pools.reduce((n, p) => n + p.units.length, 0);
  if (units(r.state) <= units(c.g)) return "manual";
  const seq0 = c.g.seq;
  set(c, r.state);
  for (const e of c.g.log) if (e.seq >= seq0) c.events.push(e);
  emit(c, "trigger", `${x.name}: a mana ability, resolved at once.`, { seat: x.controller, cr: "605.4a" });
  for (const e of r.events)
    emit(c, e.kind, e.text, {
      ...(e.seat !== undefined ? { seat: e.seat } : {}),
      ...(e.cr ? { cr: e.cr } : {}),
    });
  reconcile(c);
  return "resolved";
}

/** CR 603.3b, 603.3d: waiting triggers go on the stack in APNAP order, then their targets are chosen. */
function stackTriggers(c: Ctx): void {
  const before = new Set(turnState(c).stack.map((o) => o.id));
  runTurn(c, (t) => turn.stackPendingTriggers(t));
  const added = turnState(c).stack.filter((o) => !before.has(o.id));
  let details = c.g.stack;
  for (const o of added) {
    const payload = (o.payload ?? {}) as { text?: string; specs?: targeting.TargetSpec[]; data?: unknown };
    const controller = seatOf(o.controller);
    const source = Number(o.source);
    const specs = expandSpecs(payload.specs ?? [], controller, c.g, 0);
    const d: StackDetail = {
      id: o.id,
      kind: "ability",
      abilityKind: "triggered",
      card: source,
      oracleId: o.oracleId ?? "",
      controller,
      name: o.name,
      text: payload.text ?? o.name,
      face: info(c.g, source)?.face ?? 0,
      targets: {},
      modes: [],
      x: 0,
      kicked: 0,
      from: "trigger",
      commander: false,
      effect: "manual",
      specs,
      ...(payload.data !== undefined ? { data: payload.data } : {}),
    };
    details = { ...details, [o.id]: d };
    emit(c, "trigger", `${o.name} triggers.`, { seat: controller, cr: "603.3" });
  }
  set(c, { stack: details });
  for (const o of added) {
    const d = c.g.stack[o.id] as StackDetail;
    if (!d.specs || d.specs.length === 0) continue;
    const source = sourceFor(c.g, {
      controller: d.controller,
      card: d.card,
      kind: "ability",
      abilityKind: "triggered",
      face: d.face,
      stackId: d.id,
    });
    const hints = specHints(c.g, d.specs, targetCtx(c.g, source), d.controller);
    if (!targeting.canChooseTargets(d.specs, sbaFreeView(c.g), targetCtx(c.g, source))) {
      // CR 603.3d: no legal targets, the ability is removed from the stack.
      runTurn(c, (t) => turn.counterObject(t, o.id));
      const { [o.id]: _gone, ...rest } = c.g.stack;
      set(c, { stack: rest });
      emit(c, "removed", `${d.name} has no legal targets and is removed.`, { cr: "603.3d" });
      continue;
    }
    addDecision(c, {
      kind: "triggerTargets",
      seat: d.controller,
      cr: "603.3d",
      title: `Choose targets for ${d.name}`,
      stack: o.id,
      specs: hints,
    });
  }
}

const sbaFreeView = (g: GameState) => targetViewOf(g);

import { targetView as targetViewOf } from "./targets.ts";

// ----------------------------------------------------------------------------------------- resolution

function moveOne(c: Ctx, id: number, to: TableAction & { type: "move" }, actor: number): number {
  const next = c.g.table.nextId;
  tbl(c, to, actor);
  void id;
  return next;
}

/** A permanent spell enters the battlefield (CR 608.3): tapped, attached, counters, choices. */
function enter(c: Ctx, d: StackDetail): DecisionDraft[] {
  const w = locate(c.g.table, d.card);
  if (w?.zone !== "stack") return [];
  const newId = moveOne(
    c,
    d.card,
    { type: "move", cards: [d.card], to: { zone: "battlefield", player: d.controller } },
    d.controller,
  );
  const card = locate(c.g.table, newId)?.card;
  if (!card) return [];
  reconcile(c);
  setInfo(c, newId, {
    face: d.face,
    controller: d.controller,
    // CR 601.2h: the mana spent to cast it, for "the amount of mana spent to cast her" (T-193).
    ...(d.payment ? { manaSpent: d.payment.mana.length } : {}),
  });
  const data = cardData(c.g, card);
  const out: DecisionDraft[] = [];
  emit(c, "enters", `${card.faceDown ? "A face-down permanent" : card.face.name} enters the battlefield.`, {
    seat: d.controller,
    cr: "608.3",
  });
  const held = data && !card.faceDown ? afterEntering(c, newId, d.controller, d.face, out, d) : false;
  // T-183a: held back while an entering prompt is open; the last answer fires it (CR 614.12a).
  if (!held) fireTriggers(c, { kind: "enters", card: newId, controller: d.controller, land: false });
  // CR 702.74a: "When this permanent enters, if its evoke cost was paid, its controller sacrifices it." (T-182b)
  if (d.alternative === "evoke" && !card.faceDown && c.g.ruleMode !== "off") {
    const text = "When this permanent enters, if its evoke cost was paid, its controller sacrifices it.";
    // Torpor Orb, Hushbringer, Panharmonicon: the runtime doesn't apply them, so this trigger is a reminder too.
    let checks: readonly { readonly name: string; readonly text: string }[] = [];
    try {
      checks = c.runtime.triggerChecks?.(c.g) ?? [];
    } catch {
      checks = [];
    }
    const why = checks.map((x) => `${x.name}: "${x.text}"`).join("; ");
    runTurn(c, (t) =>
      turn.queueTriggers(t, [
        {
          controller: pid(d.controller),
          source: String(newId),
          name: `${card.face.name} (evoke)`,
          payload:
            checks.length > 0
              ? { text: `${why} — check this trigger: ${text}`, specs: [] }
              : { text, specs: [], data: { engine: "evoke", card: newId } },
        },
      ]),
    );
  }
  return out;
}

/**
 * ETB tapped, Aura attachment, loyalty and lore counters, the permanent's own entering replacements (T-183a:
 * conditions checked, prompts for real choices); what the engine can't read goes to a manual window. Returns
 * true when the permanent's "enters" event is held back for an entering prompt (the caller doesn't fire it).
 */
export function afterEntering(
  c: Ctx,
  id: number,
  controller: number,
  face: number,
  out: DecisionDraft[],
  d?: StackDetail,
  land = false,
): boolean {
  const w = locate(c.g.table, id);
  if (!w) return false;
  const data = cardData(c.g, w.card);
  if (!data) return false;
  const ch = characteristics(data, w.card, face);
  // T-183a, CR 614.1c-d, 614.12: the parsed entering replacements, applied as it enters; then other permanents'
  // "… your opponents control enter tapped".
  const applied = applyEntering(c, id, controller, face, out, { d, land });
  othersEnterTapped(c, id, controller);
  const tapped = applied ? "no" : entersTapped(data, face);
  // CR 603.2e: entering tapped isn't becoming tapped.
  if (tapped === "always") tbl(c, { type: "tap", cards: [id], tapped: true }, controller, { entering: true });
  if (ch.types.includes("Planeswalker") && ch.loyalty !== undefined && ch.loyalty > 0) {
    // CR 306.5b: a planeswalker enters with its printed loyalty.
    tbl(c, { type: "counter", target: { card: id }, kind: "loyalty", delta: ch.loyalty }, controller);
  }
  if (ch.subtypes.includes("Aura") && d) {
    const target = Object.values(d.targets)[0]?.[0];
    if (target && "card" in target && locate(c.g.table, target.card)?.zone === "battlefield") {
      tbl(c, { type: "attach", card: id, to: target.card }, controller);
    }
  }
  const lore = ch.subtypes.includes("Saga");
  if (lore) tbl(c, { type: "counter", target: { card: id }, kind: "lore", delta: 1 }, controller);
  const choice = applied ? null : entersWithChoice(data, face);
  if (tapped === "maybe" || choice || lore) {
    const text = lore
      ? `Chapter I: ${ch.lines.find((l) => /^I\b/.test(l)) ?? ch.lines.join(" ")}`
      : (choice ?? ch.lines.find((l) => /enters/i.test(l)) ?? "");
    out.push({
      kind: "manual",
      seat: controller,
      reason: "enter",
      cr: lore ? "715.3a" : "614.12",
      title: `${ch.name} enters`,
      text,
      card: { id, name: ch.name },
    });
  }
  return applied?.held === true;
}

function manualDraft(_g: GameState, d: StackDetail): DecisionDraft {
  return {
    kind: "manual",
    seat: d.controller,
    reason: "resolve",
    cr: "608.2",
    title: `Resolve ${d.name}`,
    text: d.text,
    card: { id: d.card, name: d.name },
    stack: d.id,
    targets: d.targets,
  };
}

function equip(c: Ctx, d: StackDetail): void {
  const target = Object.values(d.targets)[0]?.[0];
  const eq = locate(c.g.table, d.card);
  if (!target || !("card" in target) || eq?.zone !== "battlefield" || eq.card.controller !== d.controller)
    return;
  const host = locate(c.g.table, target.card);
  if (host?.zone !== "battlefield" || target.card === d.card) return;
  tbl(c, { type: "attach", card: d.card, to: target.card }, d.controller);
  emit(
    c,
    "equip",
    `${eq.card.face.name} is attached to ${host.card.faceDown ? "a face-down creature" : host.card.face.name}.`,
    { seat: d.controller, cr: "702.6a" },
  );
}

/** The services a runtime gets: each wraps the engine's own steps on a scratch context. */
export function makeKit(c: Ctx): RuntimeKit {
  const scratch = (state: GameState, f: (x: Ctx) => DecisionDraft[]): Resolution => {
    const x = newCtx(state, c.runtime, c.actor, false);
    const decisions = f(x);
    return { state: x.g, decisions, events: [] };
  };
  const kit: RuntimeKit = {
    defaultResolve: (state, d) => {
      if (d.kind === "spell" && d.effect === "permanent") return kit.enterBattlefield(state, d);
      if (d.effect === "equip") return kit.equip(state, d);
      return { state, decisions: [kit.manualWindow(state, d)], events: [] };
    },
    enterBattlefield: (state, d) => scratch(state, (x) => enter(x, d)),
    equip: (state, d) =>
      scratch(state, (x) => {
        equip(x, d);
        return [];
      }),
    manualWindow: (state, d) => manualDraft(state, d),
    table: (state, action, actor) => {
      const r = apply(state.table, action, actor, { allowed: true });
      if (!r.ok) throw new EngineBug(`runtime table action refused: ${r.error}`);
      return { ...state, table: r.state };
    },
    targetLegal: (state, _d, choice: TargetChoice) => {
      const o = state.turn?.awaiting?.kind === "resolving" ? state.turn.awaiting.object : null;
      return o ? targetStillLegal(state, toTurnRef(choice), o) : false;
    },
    fire: (state, event) => {
      const x = newCtx(state, c.runtime, c.actor, false);
      fireTriggers(x, event);
      return x.g;
    },
    trigger: (state, instances) => {
      const x = newCtx(state, c.runtime, c.actor, false);
      if (x.g.ruleMode === "off" || !x.g.turn || x.g.turn.gameOver) return x.g;
      queueInstances(
        x,
        instances.filter((t) => isLiving(x.g, t.controller)),
      );
      return x.g;
    },
    pay: (state, seat, cost) => {
      const x = newCtx(state, c.runtime, c.actor, false);
      return payMana(x, seat, cost) ? x.g : null;
    },
    entering: (state, card, controller, together) => {
      const x = newCtx(state, c.runtime, c.actor, false);
      const w = locate(x.g.table, card);
      const data = w ? cardData(x.g, w.card) : null;
      if (!w || !data || w.zone !== "battlefield") return { state, decisions: [], held: false };
      const face = info(x.g, card)?.face ?? 0;
      const land = characteristics(data, w.card, face).types.includes("Land");
      const out: DecisionDraft[] = [];
      const r = applyEntering(x, card, controller, face, out, { land, together });
      othersEnterTapped(x, card, controller);
      return { state: x.g, decisions: out, held: r?.held === true };
    },
    copySpell: (state, stack, controller, opts) => {
      const x = newCtx(state, c.runtime, c.actor, false);
      const of = Object.hasOwn(x.g.stack, stack) ? x.g.stack[stack] : undefined;
      if (!of || !x.g.turn) return null;
      const made = copySpell(x, of, controller, opts);
      return made ? { state: x.g, decisions: made.ask ? [made.ask] : [] } : null;
    },
  };
  return kit;
}

/** CR 608: the top object resolves through the runtime; a manual window keeps it resolving. */
function resolveTop(c: Ctx, o: turn.StackObject, announcedFizzle: boolean): void {
  let fizzled = announcedFizzle;
  const d = c.g.stack[o.id];
  if (!d) {
    runTurn(c, (t) => turn.finishResolution(t));
    return;
  }
  if (!fizzled && d.kind === "ability" && d.abilityKind === "triggered") {
    // Trigger targets are chosen after the trigger is on the stack (CR 603.3d), so the engine checks them here.
    const chosen = Object.values(d.targets).flat();
    if (chosen.length > 0 && chosen.every((ch) => !targetStillLegal(c.g, toTurnRef(ch), o))) fizzled = true;
  }
  if (fizzled) {
    emit(c, "fizzle", `${d.name} doesn't resolve: every target is illegal.`, {
      seat: d.controller,
      cr: "608.2b",
    });
    finishResolving(c, d);
    return;
  }
  emit(c, "resolve", `${d.name} resolves.`, { seat: d.controller, cr: "608.2" });
  if (engineTrigger(c, d)) return;
  if (resolveEarthbendReturn(c, d)) {
    finishResolving(c, d);
    return;
  }
  const seq0 = c.g.seq;
  let r: Resolution;
  try {
    r = c.runtime.resolve(c.g, d, makeKit(c));
  } catch (e) {
    if (e instanceof EngineBug) throw e;
    // A runtime that fails falls back to the players.
    r = { state: c.g, decisions: [manualDraft(c.g, d)], events: [] };
  }
  applyResolution(c, d, r, seq0);
}

/**
 * The engine's own triggered abilities (T-182b), resolved by the engine whatever the runtime: evoke's sacrifice
 * (CR 702.74a) and storm's copies (CR 702.40a). False: not one of them.
 */
function engineTrigger(c: Ctx, d: StackDetail): boolean {
  const data = d.from === "trigger" ? (d.data as { engine?: unknown } | undefined) : undefined;
  if (data?.engine === "evoke") {
    const id = (data as { card?: unknown }).card;
    const w = typeof id === "number" ? locate(c.g.table, id) : null;
    // Only the permanent that entered (CR 400.7: if it left and came back, it's a new object).
    if (w?.zone === "battlefield" && isLiving(c.g, w.card.controller)) {
      tbl(c, { type: "move", cards: [w.card.id], to: { zone: "graveyard" } }, w.card.controller, {
        sacrifice: true,
      });
      emit(c, "sacrifice", `${seatName(c.g, w.card.controller)} sacrifices ${w.card.face.name} (evoke).`, {
        seat: w.card.controller,
        cr: "702.74a",
      });
    }
    finishResolving(c, d);
    return true;
  }
  if (data?.engine === "storm") {
    const s = data as { copies?: unknown; wanted?: unknown; of?: unknown };
    const of = s.of as StackDetail | undefined;
    const n = typeof s.copies === "number" ? Math.max(0, Math.min(MAX_COPIES, Math.floor(s.copies))) : 0;
    const asks: DecisionDraft[] = [];
    if (of && typeof of === "object" && of.kind === "spell") {
      for (let i = 0; i < n; i++) {
        const made = copySpell(c, of, d.controller, { newTargets: true });
        if (!made) break;
        if (made.ask) asks.push(made.ask);
      }
    }
    finishResolving(c, d);
    for (const ask of asks) addDecision(c, ask);
    // The engine makes at most MAX_COPIES copies: the rest are made by hand, never silently dropped.
    const wanted = typeof s.wanted === "number" ? Math.floor(s.wanted) : n;
    if (wanted > n && isLiving(c.g, d.controller)) {
      emit(c, "copy", `Storm: the engine made ${n} copies; ${wanted - n} more are made by hand.`, {
        seat: d.controller,
        cr: "702.40a",
      });
      addDecision(c, {
        kind: "manual",
        seat: d.controller,
        reason: "request",
        cr: "702.40a",
        title: "Storm: the rest of the copies",
        text: `Copy ${of?.name ?? "the spell"} ${wanted - n} more time(s) by hand (the engine makes at most ${MAX_COPIES}).`,
      });
    }
    return true;
  }
  return false;
}

/**
 * Takes a runtime's resolution step into the game: its state, log lines and decisions. A manual "resolve"
 * window or an `effect` decision keeps the object resolving (T-172); otherwise its resolution finishes.
 */
export function applyResolution(c: Ctx, d: StackDetail, r: Resolution, seq0: number): void {
  set(c, r.state);
  for (const e of c.g.log) if (e.seq >= seq0) c.events.push(e);
  for (const e of r.events)
    emit(c, e.kind, e.text, {
      ...(e.seat !== undefined ? { seat: e.seat } : {}),
      ...(e.cr ? { cr: e.cr } : {}),
    });
  reconcile(c);
  let waits = false;
  for (const draft of r.decisions) {
    const isWindow = draft.kind === "manual" && draft.reason === "resolve";
    // T-183a: an entering prompt (a shockland's 2 life) is the permanent's, not the resolving object's.
    const isEffect = draft.kind === "effect" && draft.entering === undefined;
    if ((isWindow || isEffect) && !isLiving(c.g, draft.seat)) continue;
    addDecision(c, isWindow || isEffect ? { ...draft, stack: d.id } : draft);
    if (isWindow || isEffect) waits = true;
  }
  if (!waits) finishResolving(c, d);
}

/** After an object's effect: an instant or sorcery still on the stack goes to the graveyard (CR 608.2n). */
export function finishResolving(c: Ctx, d: StackDetail): void {
  // CR 707.10a: a copy has no card: it just ceases to exist.
  if (d.kind === "spell" && !d.copy) {
    const w = locate(c.g.table, d.card);
    if (w?.zone === "stack")
      tbl(c, { type: "move", cards: [d.card], to: { zone: "graveyard" } }, w.card.controller);
  }
  const { [d.id]: _gone, ...rest } = c.g.stack;
  set(c, { stack: rest });
  reconcile(c);
  const t = turnState(c);
  if (t.awaiting?.kind === "resolving" && !t.gameOver) runTurn(c, (s) => turn.finishResolution(s));
}

// --------------------------------------------------------------------------------------------- cleanup

function cleanupStep(c: Ctx, a: { player: string; maxHandSize: number | null }): boolean {
  const seat = seatOf(a.player);
  const hand = c.g.table.players[seat]?.zones.hand.length ?? 0;
  const over = a.maxHandSize === null || !isLiving(c.g, seat) ? 0 : Math.max(0, hand - a.maxHandSize);
  if (over > 0) {
    if (!c.g.decisions.some((d) => d.kind === "discard")) {
      addDecision(c, {
        kind: "discard",
        seat,
        cr: "514.1",
        title: `Discard ${over === 1 ? "a card" : `${over} cards`} down to ${a.maxHandSize}`,
        count: over,
      });
    }
    return false;
  }
  clearDamage(c);
  // CR 514.2: "until end of turn" animation effects end (T-193).
  endAnimations(c);
  if (c.runtime.endOfTurn) {
    try {
      c.g = c.runtime.endOfTurn(c.g, makeKit(c));
    } catch {
      // A runtime failure leaves the effect to the players (like a failed resolution).
    }
  }
  let did = false;
  for (let i = 0; i < 100 && checkSba(c); i++) did = true;
  runTurn(c, (t) => turn.finishCleanup(t, { stateBasedActions: did }, turnCtx(c)));
  return true;
}

// ------------------------------------------------------------------------------------------- the loop

/**
 * Auto-pass: whether `seat` (holding priority, auto-pass on) stops here. Only at the seat's stop points
 * (own main phases, a non-empty stack, an opponent's end step, the declare attackers step with attackers, or
 * everywhere with `always`) and only when it has something to do.
 */
function stopsHere(c: Ctx, seat: number, t: turn.TurnState): boolean {
  const stops = c.g.autoPassStops?.[seat] ?? DEFAULT_STOPS;
  // Mana floating in the pool that empties at the end of this step (CR 500.5) is not passed away while the
  // seat could still spend it; mana that stays (Upwelling, Omnath) doesn't stop the seat.
  const pool = c.g.pools[seat];
  if (pool && pool.units.length > 0) {
    const kept = mana.emptyManaPool(pool, { endOfTurn: t.turn.step === "cleanup" }).pool.units.length;
    if (kept < pool.units.length && hasAction(c.g, seat, c.runtime, { manual: stops.manualOptions }))
      return true;
  }
  const own = t.turn.active === pid(seat);
  const point =
    stops.always ||
    (stops.stack && t.stack.length > 0) ||
    (stops.ownMain && own && turn.isMainPhase(t)) ||
    (stops.opponentEndStep && !own && t.turn.step === "end") ||
    (stops.attackers && t.turn.step === "declareAttackers" && t.turn.combat?.attackers === true);
  return point && hasAction(c.g, seat, c.runtime, { manual: stops.manualOptions });
}

/** Runs the game forward until some player has to act. */
export function settle(c: Ctx): void {
  for (let guard = 0; guard < SETTLE_LIMIT; guard++) {
    if (c.g.phase !== "playing" || !c.g.turn) return;
    if (c.g.decisions.length > 0) return;
    if (c.g.ruleMode === "off") return;
    const t = c.g.turn;
    const who = turn.whoActs(t);
    if (who.kind === "gameOver" || who.kind === "notStarted") return;
    if (who.kind === "resolving") {
      const a = t.awaiting;
      resolveTop(c, who.object, a?.kind === "resolving" ? a.fizzled : false);
      continue;
    }
    if (who.kind !== "cleanup" && checkSba(c)) continue;
    switch (who.kind) {
      case "orderTriggers": {
        for (const p of who.players) {
          const seat = seatOf(p);
          const mine = t.pendingTriggers.filter((x) => x.controller === p);
          addDecision(c, {
            kind: "orderTriggers",
            seat,
            cr: "603.3b",
            title: "Order your triggered abilities",
            triggers: mine.map((x) => ({ id: x.id, name: x.name })),
          });
        }
        return;
      }
      case "stackTriggers":
        stackTriggers(c);
        continue;
      case "declareAttackers": {
        const seat = seatOf(who.player);
        if (c.g.autoPass[seat] && !hasAttackCandidates(c.g, seat)) {
          runTurn(c, (s) => turn.declareAttackers(s, who.player, { defenders: [] }));
          continue;
        }
        return;
      }
      case "declareBlockers": {
        const seat = seatOf(who.player);
        if (c.g.autoPass[seat] && !canBlockAny(c.g, seat)) {
          runTurn(c, (s) =>
            turn.declareBlockers(s, who.player, { firstStrike: c.g.turn?.turn.combat?.firstStrike ?? false }),
          );
          continue;
        }
        return;
      }
      case "cleanup":
        if (
          !cleanupStep(
            c,
            t.awaiting?.kind === "cleanup" ? t.awaiting : { player: who.player, maxHandSize: 7 },
          )
        )
          return;
        continue;
      case "priority": {
        const seat = seatOf(who.player);
        if (t.priority === null) return;
        if (c.g.holds?.[seat]) {
          // holdPriority: stop here once, whatever the settings.
          set(c, { holds: (c.g.holds ?? []).map((h, i) => (i === seat ? false : h)) });
          return;
        }
        if (!c.g.autoPass[seat] || stopsHere(c, seat, t)) return;
        runTurn(c, (s) => turn.passPriority(s, who.player, turnCtx(c)));
        continue;
      }
    }
  }
}

void mana;
void isPermanentFace;
void fromRef;
