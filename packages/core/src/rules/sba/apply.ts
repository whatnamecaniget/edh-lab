/**
 * applySbaActions: performs one batch of state-based actions simultaneously (CR 704.3), as a pure reducer
 * over SbaView. leaveGame implements CR 800.4a; runStateBasedActions repeats check + apply to a fixpoint.
 */
import { checkStateBasedActions, inGame, turnOrderAfter } from "./check.ts";
import { hasSubtype } from "./matching.ts";
import type {
  CardZone,
  GameResult,
  LoseAction,
  LossReason,
  ObjectId,
  PlayerId,
  SbaAction,
  SbaCard,
  SbaChoice,
  SbaDecision,
  SbaDecisions,
  SbaEvent,
  SbaPermanent,
  SbaPlayer,
  SbaView,
} from "./types.ts";

export interface SbaApplyResult {
  /** The new view; the input view itself when choices are pending. */
  readonly view: SbaView;
  readonly events: readonly SbaEvent[];
  /** Choices that still need a decision. When non-empty nothing was applied. */
  readonly pending: readonly SbaChoice[];
}

export interface LeaveResult {
  readonly view: SbaView;
  readonly events: readonly SbaEvent[];
}

function isChoice(a: SbaAction): a is SbaChoice {
  return a.kind === "choose-legend" || a.kind === "choose-protector" || a.kind === "command-zone-option";
}

/** The player who has to make a choice. */
function chooser(choice: SbaChoice): PlayerId {
  return choice.player;
}

/** Whether `decision` is a valid answer to `choice`. */
export function isValidDecision(choice: SbaChoice, decision: SbaDecision | undefined): boolean {
  if (!decision) return false;
  switch (choice.kind) {
    case "choose-legend":
      return decision.kind === "keep" && choice.permanents.includes(decision.permanent);
    case "choose-protector":
      return decision.kind === "protector" && choice.options.includes(decision.player);
    case "command-zone-option":
      return decision.kind === "command-zone";
  }
}

/**
 * A sensible default decision, for automation and AI seats: keep the newest legend, protect with the next
 * opponent in turn order, always return a commander to the command zone.
 */
export function autoDecide(choice: SbaChoice, view: SbaView): SbaDecision {
  switch (choice.kind) {
    case "choose-legend": {
      const group = view.permanents.filter((p) => choice.permanents.includes(p.id));
      const newest = group.reduce<SbaPermanent | undefined>(
        (best, p) => (best === undefined || p.timestamp >= best.timestamp ? p : best),
        undefined,
      );
      return { kind: "keep", permanent: newest?.id ?? choice.permanents[0] ?? "" };
    }
    case "choose-protector":
      return { kind: "protector", player: choice.options[0] ?? "" };
    case "command-zone-option":
      return { kind: "command-zone", move: true };
  }
}

/**
 * Clears the "since state-based actions were last checked" flags (CR 704.5b, 704.5h, 704.6d).
 * applySbaActions does this itself; call it after a check that found nothing.
 */
export function markChecked(view: SbaView): SbaView {
  const players = view.players.some((p) => p.drewFromEmptyLibrary === true)
    ? view.players.map((p) => (p.drewFromEmptyLibrary === true ? { ...p, drewFromEmptyLibrary: false } : p))
    : view.players;
  const permanents = view.permanents.some((p) => p.deathtouchDamaged === true)
    ? view.permanents.map((p) => (p.deathtouchDamaged === true ? { ...p, deathtouchDamaged: false } : p))
    : view.permanents;
  const cards = view.cards.some((c) => c.enteredSinceLastCheck === true)
    ? view.cards.map((c) => (c.enteredSinceLastCheck === true ? { ...c, enteredSinceLastCheck: false } : c))
    : view.cards;
  if (players === view.players && permanents === view.permanents && cards === view.cards) return view;
  return { ...view, players, permanents, cards };
}

function withoutKey<T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> {
  const copy = { ...obj };
  delete copy[key];
  return copy;
}

/** A permanent becoming a card in a zone (a new object, CR 400.7; the id is kept for the engine). */
function toCard(p: SbaPermanent, zone: CardZone): SbaCard {
  const card: SbaCard = { id: p.id, owner: p.owner, zone, name: p.name, enteredSinceLastCheck: true };
  return {
    ...card,
    ...(p.isToken === true ? { isToken: true } : {}),
    ...(p.isCommander === true ? { isCommander: true } : {}),
    ...(p.ref !== undefined ? { ref: p.ref } : {}),
  };
}

function zoneEvent(p: SbaPermanent, to: CardZone | "left-game", rule: string): SbaEvent {
  return {
    type: "zone-change",
    object: p.id,
    from: "battlefield",
    to,
    owner: p.owner,
    controller: p.controller,
    rule,
    name: p.name,
    ...(to === "graveyard" && p.types.some((t) => t.toLowerCase() === "creature") ? { dies: true } : {}),
    ...(p.isToken === true ? { isToken: true } : {}),
    ...(p.isCommander === true ? { isCommander: true } : {}),
    ...(p.ref !== undefined ? { ref: p.ref } : {}),
  };
}

function resultFor(remaining: readonly SbaPlayer[]): GameResult | undefined {
  const [only] = remaining;
  if (remaining.length === 0) return { kind: "draw" };
  if (remaining.length === 1 && only) return { kind: "win", winner: only.id };
  return undefined;
}

/** Who takes over a designation (monarch, initiative) from a leaving player (CR 726.4, 727.4). */
function successor(view: SbaView, leaving: ReadonlySet<PlayerId>, from: PlayerId): PlayerId | null {
  const active = view.activePlayer ?? null;
  if (active !== null && !leaving.has(active) && inGame(view).some((p) => p.id === active)) return active;
  // CR 726.4: with no (remaining) active player, count from the player whose turn it is.
  const order = turnOrderAfter(view, view.turnOwner ?? active ?? from);
  return order.find((id) => !leaving.has(id)) ?? null;
}

/**
 * Players leave the game (CR 800.4a): everything they own leaves; control effects giving them control end;
 * abilities and copies they control on the stack cease to exist; anything else they still control is exiled.
 * Not a state-based action: also used for concession (CR 104.3a). Sets the result when at most one player
 * remains (CR 104.2a, 104.4a).
 */
export function leaveGame(view: SbaView, playerIds: readonly PlayerId[]): LeaveResult {
  const leaving = new Set(playerIds.filter((id) => inGame(view).some((p) => p.id === id)));
  if (leaving.size === 0) return { view, events: [] };
  const events: SbaEvent[] = [];
  const players = view.players.map((p) => (leaving.has(p.id) ? { ...p, left: true } : p));
  for (const p of view.players) if (leaving.has(p.id)) events.push({ type: "player-left", player: p.id });

  const permanents: SbaPermanent[] = [];
  const cards: SbaCard[] = [];
  for (const p of view.permanents) {
    if (leaving.has(p.owner)) {
      events.push(zoneEvent(p, "left-game", "800.4a"));
    } else if (!leaving.has(p.controller)) {
      permanents.push(p);
    } else if (p.defaultController !== undefined && !leaving.has(p.defaultController)) {
      permanents.push({ ...withoutKey(p, "defaultController"), controller: p.defaultController });
      events.push({ type: "control-reverted", permanent: p.id, from: p.controller, to: p.defaultController });
    } else {
      cards.push(toCard(p, "exile"));
      events.push(zoneEvent(p, "exile", "800.4a"));
    }
  }
  const gone = new Map<string, { player: PlayerId; zone: CardZone; objects: ObjectId[] }>();
  for (const c of view.cards) {
    const controller = c.controller ?? c.owner;
    if (leaving.has(c.owner)) {
      const key = JSON.stringify([c.owner, c.zone]);
      const entry = gone.get(key) ?? { player: c.owner, zone: c.zone, objects: [] };
      entry.objects.push(c.id);
      gone.set(key, entry);
      continue;
    }
    if (c.zone === "stack" && leaving.has(controller)) {
      if (c.isAbility === true || c.isCopy === true) {
        events.push({ type: "ceased-to-exist", object: c.id, rule: "800.4a" });
      } else {
        cards.push({ ...withoutKey(c, "controller"), zone: "exile", enteredSinceLastCheck: true });
        events.push({
          type: "zone-change",
          object: c.id,
          from: "stack",
          to: "exile",
          owner: c.owner,
          controller,
          rule: "800.4a",
        });
      }
      continue;
    }
    cards.push(c);
  }

  for (const e of gone.values()) {
    events.push({
      type: "cards-left-game",
      player: e.player,
      zone: e.zone,
      count: e.objects.length,
      objects: e.objects,
    });
  }

  let next: SbaView = { ...view, players, permanents, cards };
  if (view.monarch && leaving.has(view.monarch)) {
    const to = successor(next, leaving, view.monarch);
    next = { ...next, monarch: to };
    events.push({ type: "monarch-changed", from: view.monarch, to });
  }
  if (view.initiative && leaving.has(view.initiative)) {
    const to = successor(next, leaving, view.initiative);
    next = { ...next, initiative: to };
    events.push({ type: "initiative-changed", from: view.initiative, to });
  }
  const result = view.result === undefined ? resultFor(inGame(next)) : undefined;
  if (result) {
    next = { ...next, result };
    events.push({ type: "game-over", result });
  }
  return { view: next, events };
}

/** A player concedes (CR 104.3a): they lose and leave at once, whatever effects say. */
export function concede(view: SbaView, playerId: PlayerId): LeaveResult {
  if (!inGame(view).some((p) => p.id === playerId)) return { view, events: [] };
  const marked = {
    ...view,
    players: view.players.map((p) => (p.id === playerId ? { ...p, conceded: true } : p)),
  };
  const left = leaveGame(marked, [playerId]);
  const lost: SbaEvent = { type: "player-lost", player: playerId, reasons: ["conceded"], rules: ["104.3a"] };
  return { view: left.view, events: [lost, ...left.events] };
}

interface Work {
  players: Map<PlayerId, SbaPlayer>;
  permanents: Map<ObjectId, SbaPermanent>;
  cards: Map<ObjectId, SbaCard>;
  /** Permanents leaving the battlefield to a graveyard, with the rule that sent them. */
  toGraveyard: Map<ObjectId, string>;
  events: SbaEvent[];
}

function update<T>(map: Map<ObjectId, T>, id: ObjectId, change: (v: T) => T): void {
  const v = map.get(id);
  if (v !== undefined) map.set(id, change(v));
}

function applyCounters(w: Work, id: ObjectId, removed: Readonly<Record<string, number>>, rule: string): void {
  update(w.permanents, id, (p) => {
    const counters: Record<string, number> = { ...(p.counters ?? {}) };
    for (const [kind, n] of Object.entries(removed)) {
      const left = (counters[kind] ?? 0) - n;
      if (left > 0) counters[kind] = left;
      else delete counters[kind];
    }
    return { ...p, counters };
  });
  w.events.push({ type: "counters-removed", permanent: id, counters: removed, rule });
}

/** CR 702.89a umbra armor, then CR 701.19a regeneration, else the permanent goes to the graveyard. */
function destroy(w: Work, id: ObjectId, rule: string): void {
  const p = w.permanents.get(id);
  if (!p || w.toGraveyard.has(id) || p.indestructible === true) return;
  const umbra = [...w.permanents.values()]
    .filter(
      (a) =>
        a.umbraArmor === true &&
        a.phasedOut !== true &&
        hasSubtype(a, "Aura") &&
        a.attachedTo?.kind === "permanent" &&
        a.attachedTo.id === id,
    )
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  if (umbra) {
    w.permanents.set(id, { ...p, damage: 0, deathtouchDamaged: false });
    if (umbra.indestructible !== true) w.toGraveyard.set(umbra.id, "702.89a");
    w.events.push({ type: "destruction-replaced", permanent: id, by: "umbra-armor", aura: umbra.id });
    return;
  }
  if ((p.regenerationShields ?? 0) > 0 && p.cantBeRegenerated !== true) {
    w.permanents.set(id, {
      ...p,
      regenerationShields: (p.regenerationShields ?? 0) - 1,
      damage: 0,
      deathtouchDamaged: false,
      tapped: true,
      inCombat: false,
    });
    w.events.push({ type: "destruction-replaced", permanent: id, by: "regeneration" });
    return;
  }
  w.toGraveyard.set(id, rule);
}

/** CR 702.103f: the bestowed Aura becomes unattached, stops being bestowed and is an enchantment creature again. */
function endBestow(p: SbaPermanent): SbaPermanent {
  const rest = withoutKey(withoutKey(p, "enchant"), "bestowed");
  return {
    ...rest,
    attachedTo: null,
    types: p.types.some((t) => t.toLowerCase() === "creature") ? p.types : [...p.types, "Creature"],
    subtypes: (p.subtypes ?? []).filter((s) => s.toLowerCase() !== "aura"),
  };
}

function applyOne(w: Work, a: SbaAction, decisions: SbaDecisions): void {
  switch (a.kind) {
    case "lose":
      return; // handled after everything else, together (CR 104.4a).
    case "cease-to-exist":
      w.cards.delete(a.card);
      w.events.push({ type: "ceased-to-exist", object: a.card, rule: a.rule });
      return;
    case "put-into-graveyard":
    case "sacrifice":
      if (!w.toGraveyard.has(a.permanent)) w.toGraveyard.set(a.permanent, a.rule);
      return;
    case "destroy":
      return; // after all other graveyard moves, so one replacement covers 704.5g and 704.5h (CR 704.7).
    case "unattach":
      update(w.permanents, a.permanent, (p) =>
        a.rule === "702.103f" ? endBestow(p) : { ...p, attachedTo: null },
      );
      w.events.push({ type: "unattached", permanent: a.permanent, rule: a.rule });
      return;
    case "remove-counters":
      applyCounters(w, a.permanent, a.counters, a.rule);
      return;
    case "complete-dungeon":
      update(w.players, a.player, (p) => ({ ...p, dungeon: null }));
      w.events.push({ type: "dungeon-completed", player: a.player });
      return;
    case "set-speed":
      update(w.players, a.player, (p) => ({ ...p, speed: a.speed }));
      w.events.push({ type: "speed-set", player: a.player, speed: a.speed });
      return;
    case "set-protector":
      update(w.permanents, a.permanent, (p) => ({ ...p, protector: a.protector }));
      w.events.push({ type: "protector-set", permanent: a.permanent, protector: a.protector, rule: a.rule });
      return;
    case "choose-legend": {
      const d = decisions[a.id];
      if (d?.kind !== "keep") return;
      for (const id of a.permanents)
        if (id !== d.permanent && !w.toGraveyard.has(id)) w.toGraveyard.set(id, a.rule);
      w.events.push({ type: "legend-kept", player: a.player, name: a.name, kept: d.permanent });
      return;
    }
    case "choose-protector": {
      const d = decisions[a.id];
      if (d?.kind !== "protector") return;
      update(w.permanents, a.permanent, (p) => ({ ...p, protector: d.player }));
      w.events.push({ type: "protector-set", permanent: a.permanent, protector: d.player, rule: a.rule });
      return;
    }
    case "command-zone-option": {
      const d = decisions[a.id];
      const c = w.cards.get(a.card);
      if (d?.kind !== "command-zone" || !d.move || !c) return;
      w.cards.set(a.card, { ...c, zone: "command", enteredSinceLastCheck: false });
      w.events.push({
        type: "zone-change",
        object: a.card,
        from: a.from,
        to: "command",
        owner: c.owner,
        controller: c.owner,
        rule: a.rule,
        isCommander: true,
        ...(c.name !== undefined ? { name: c.name } : {}),
        ...(c.ref !== undefined ? { ref: c.ref } : {}),
      });
      return;
    }
  }
}

/**
 * Performs `actions` (from checkStateBasedActions on the same view) simultaneously as one event (CR 704.3).
 * Choices need a valid entry in `decisions` (keyed by action id) unless the choosing player loses in this
 * same batch; if any is missing, nothing is applied and the choices come back in `pending`.
 * Destruction honours indestructible, umbra armor and regeneration; 0 toughness, 0 loyalty, the legend rule
 * and the rest put permanents into their owners' graveyards directly. Losing players then leave (CR 800.4a).
 */
export function applySbaActions(
  view: SbaView,
  actions: readonly SbaAction[],
  decisions: SbaDecisions = {},
): SbaApplyResult {
  const losers = new Set(actions.filter((a): a is LoseAction => a.kind === "lose").map((a) => a.player));
  const pending = actions
    .filter(isChoice)
    .filter((c) => !losers.has(chooser(c)) && !isValidDecision(c, decisions[c.id]));
  if (pending.length > 0) return { view, events: [], pending };

  const checked = markChecked(view);
  const w: Work = {
    players: new Map(checked.players.map((p) => [p.id, p])),
    permanents: new Map(checked.permanents.map((p) => [p.id, p])),
    cards: new Map(checked.cards.map((c) => [c.id, c])),
    toGraveyard: new Map(),
    events: [],
  };
  for (const a of actions) applyOne(w, a, decisions);
  const destroyed = new Map<ObjectId, string>();
  for (const a of actions)
    if (a.kind === "destroy" && !destroyed.has(a.permanent)) destroyed.set(a.permanent, a.rule);
  for (const [id, rule] of destroyed) destroy(w, id, rule);

  // CR 704.8: events carry last known information from before this batch.
  const before = new Map(view.permanents.map((p) => [p.id, p]));
  const permanents: SbaPermanent[] = [];
  for (const p of w.permanents.values()) {
    const rule = w.toGraveyard.get(p.id);
    if (rule === undefined) {
      permanents.push(p);
      continue;
    }
    const lki = before.get(p.id) ?? p;
    w.cards.set(p.id, toCard(p, "graveyard"));
    w.events.push(zoneEvent(lki, "graveyard", rule));
  }
  let next: SbaView = {
    ...checked,
    players: [...w.players.values()],
    permanents,
    cards: [...w.cards.values()],
  };
  let events = w.events;

  const losing = view.players.filter((p) => losers.has(p.id) && p.left !== true);
  if (losing.length > 0) {
    for (const p of losing) {
      const mine = actions.filter((a): a is LoseAction => a.kind === "lose" && a.player === p.id);
      const reasons: LossReason[] = mine.map((a) => a.reason);
      events = [...events, { type: "player-lost", player: p.id, reasons, rules: mine.map((a) => a.rule) }];
    }
    const left = leaveGame(
      next,
      losing.map((p) => p.id),
    );
    next = left.view;
    events = [...events, ...left.events];
  }
  return { view: next, events, pending: [] };
}

export interface RunOptions {
  /** Answers a choice; return undefined to stop and hand the choice to a player. Default: autoDecide. */
  readonly decide?: (choice: SbaChoice, view: SbaView) => SbaDecision | undefined;
  /** Recomputes derived characteristics (toughness from anthems, etc.) before each check. */
  readonly recompute?: (view: SbaView) => SbaView;
  /** Safety cap on check/apply rounds (default 100). */
  readonly maxIterations?: number;
}

export interface RunResult {
  readonly view: SbaView;
  readonly events: readonly SbaEvent[];
  /** Number of batches applied. */
  readonly iterations: number;
  /** Choices left for players when `decide` returned undefined; the view is the state before that batch. */
  readonly pending: readonly SbaChoice[];
  /** True if maxIterations was reached before a fixpoint. */
  readonly exhausted: boolean;
}

/** Checks and applies state-based actions until none apply (CR 704.3). */
export function runStateBasedActions(view: SbaView, options: RunOptions = {}): RunResult {
  const decide = options.decide ?? autoDecide;
  const max = options.maxIterations ?? 100;
  let current = view;
  let events: SbaEvent[] = [];
  let iterations = 0;
  for (;;) {
    if (options.recompute) current = options.recompute(current);
    const actions = checkStateBasedActions(current);
    if (actions.length === 0) {
      return { view: markChecked(current), events, iterations, pending: [], exhausted: false };
    }
    if (iterations >= max) return { view: current, events, iterations, pending: [], exhausted: true };
    const decisions: Record<string, SbaDecision> = {};
    for (const a of actions) {
      if (!isChoice(a)) continue;
      const d = decide(a, current);
      if (d !== undefined) decisions[a.id] = d;
    }
    const result = applySbaActions(current, actions, decisions);
    if (result.pending.length > 0) {
      return { view: current, events, iterations, pending: result.pending, exhausted: false };
    }
    current = result.view;
    events = [...events, ...result.events];
    iterations++;
  }
}
