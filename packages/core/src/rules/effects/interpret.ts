/**
 * A small pure interpreter for parsed effects (T-166): applyEffect(world, effect, ctx) → new world, log,
 * events and, when a player must choose (scry, search, sacrifice, "you may"), a pending decision that
 * resolveDecision(world, pending, answer, ctx) continues. Instructions run in printed order (CR 608.2c).
 * Effects outside the world model (copy a spell, transform, extra turns) are returned as actions.
 */
import { createRng } from "../../sim/rng.ts";
import type {
  Ability,
  Amount,
  Condition,
  Cost,
  Effect,
  Filter,
  ManaProduction,
  Ref,
  TokenSpec,
  Zone,
} from "./types.ts";
import type {
  Answer,
  Decision,
  EffectContext,
  EffectResult,
  EffectWorld,
  GameEvent,
  Memo,
  PaySplit,
  Pending,
  WObject,
  WPlayer,
} from "./world.ts";

type DeepMutable<T> = T extends readonly (infer U)[]
  ? DeepMutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T;
type MWorld = DeepMutable<EffectWorld>;
type MObject = DeepMutable<WObject>;
type MPlayer = DeepMutable<WPlayer>;

interface Run {
  readonly w: MWorld;
  readonly ctx: EffectContext;
  readonly log: string[];
  readonly events: GameEvent[];
  readonly actions: Effect[];
  memo: { last: number; previous: string[]; did: boolean };
  lki: Record<string, WObject>;
  rngCalls: number;
}

const START: Memo = { last: 0, previous: [], did: true };

function clone<T>(v: T): DeepMutable<T> {
  return JSON.parse(JSON.stringify(v)) as DeepMutable<T>;
}

// ------------------------------------------------------------------ lookups

function player(run: Run, id: string): MPlayer | undefined {
  return run.w.players.find((p) => p.id === id);
}

function _isPlayer(run: Run, id: string): boolean {
  return player(run, id) !== undefined;
}

/** CR 101.4: active player first, then the others in turn order. Players who left are skipped. */
export function apnapOrder(world: EffectWorld): string[] {
  const ids = world.players.filter((p) => p.lost !== true).map((p) => p.id);
  const start = Math.max(0, ids.indexOf(world.activePlayer));
  return [...ids.slice(start), ...ids.slice(0, start)];
}

function rng(run: Run): () => number {
  const r = createRng((run.ctx.seed ?? 0) + run.rngCalls * 7919);
  run.rngCalls += 1;
  return () => r.next();
}

function shuffleIds(run: Run, ids: string[]): string[] {
  const next = rng(run);
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const t = out[i] as string;
    out[i] = out[j] as string;
    out[j] = t;
  }
  return out;
}

/** Keywords including ones granted until end of turn. */
export function keywordsOf(o: WObject): string[] {
  return [...o.keywords, ...(o.pumps ?? []).flatMap((p) => p.keywords)];
}

function counter(o: WObject, kind: string): number {
  return o.counters[kind] ?? 0;
}

/** Current power: printed + counters (CR 122.1a) + pumps (layer 7c). */
export function powerOf(o: WObject): number {
  return (
    (o.power ?? 0) +
    counter(o, "+1/+1") -
    counter(o, "-1/-1") +
    (o.pumps ?? []).reduce((s, p) => s + p.power, 0)
  );
}

export function toughnessOf(o: WObject): number {
  return (
    (o.toughness ?? 0) +
    counter(o, "+1/+1") -
    counter(o, "-1/-1") +
    (o.pumps ?? []).reduce((s, p) => s + p.toughness, 0)
  );
}

function compare(v: number, c: { op: string; value: number | "X" }, x: number): boolean {
  const n = c.value === "X" ? x : c.value;
  if (c.op === "<=") return v <= n;
  if (c.op === ">=") return v >= n;
  return v === n;
}

const CHANGELING_TYPES_ARE_CREATURE_TYPES = true;

/** Whether an object matches a filter, seen from the effect's controller. */
export function matchesFilter(world: EffectWorld, o: WObject, f: Filter, ctx: EffectContext): boolean {
  if (f.zone !== o.zone) return false;
  const you = ctx.controller;
  if (f.types && !f.types.every((t) => o.types.includes(t))) return false;
  if (f.anyTypes && !f.anyTypes.some((t) => o.types.includes(t))) return false;
  if (f.notTypes?.some((t) => o.types.includes(t))) return false;
  const changeling = CHANGELING_TYPES_ARE_CREATURE_TYPES && keywordsOf(o).includes("changeling");
  if (f.subtypes && !changeling && !f.subtypes.some((s) => o.subtypes.includes(s))) return false;
  if (f.notSubtypes?.some((s) => o.subtypes.includes(s))) return false;
  if (f.supertypes && !f.supertypes.every((s) => o.supertypes.includes(s))) return false;
  if (f.notSupertypes?.some((s) => o.supertypes.includes(s))) return false;
  if (f.colours && ![...f.colours].some((c) => o.colours.includes(c))) return false;
  if (f.notColours && [...f.notColours].some((c) => o.colours.includes(c))) return false;
  if (f.colourless === true && o.colours !== "") return false;
  if (f.multicoloured === true && o.colours.length < 2) return false;
  const opponents = new Set(world.players.filter((p) => p.id !== you && p.lost !== true).map((p) => p.id));
  if (f.controller === "you" && o.controller !== you) return false;
  if (f.controller === "notYou" && o.controller === you) return false;
  if (f.controller === "opponent" && !opponents.has(o.controller)) return false;
  if (f.owner === "you" && o.owner !== you) return false;
  if (f.owner === "opponent" && !opponents.has(o.owner)) return false;
  if (f.other === true && o.id === ctx.source) return false;
  if (f.token !== undefined && o.token !== f.token) return false;
  if (f.tapped !== undefined && o.tapped !== f.tapped) return false;
  if (f.combat === "attacking" && o.combat !== "attacking") return false;
  if (f.combat === "blocking" && o.combat !== "blocking") return false;
  if (f.combat === "attackingOrBlocking" && o.combat === undefined) return false;
  if (f.commander !== undefined && o.commander !== f.commander) return false;
  const x = ctx.x ?? 0;
  if (f.mv && !compare(o.mv, f.mv, x)) return false;
  if (f.power && !compare(powerOf(o), f.power, x)) return false;
  if (f.toughness && !compare(toughnessOf(o), f.toughness, x)) return false;
  if (f.withKeyword && !keywordsOf(o).includes(f.withKeyword)) return false;
  if (f.withoutKeyword && keywordsOf(o).includes(f.withoutKeyword)) return false;
  if (f.withCounter && counter(o, f.withCounter) <= 0) return false;
  if (
    f.historic === true &&
    !o.types.includes("Artifact") &&
    !o.supertypes.includes("Legendary") &&
    !o.subtypes.includes("Saga")
  )
    return false;
  if (f.chosenType === true || f.chosenColour === true) {
    // "of the chosen type/color": what the source's controller chose as it entered (CR 614.12); if the
    // source has left the battlefield, its last known information (CR 113.7a)
    const chosen = world.objects[ctx.source]?.chosen ?? ctx.sourceLki?.chosen;
    if (f.chosenColour === true && (chosen?.colour === undefined || !o.colours.includes(chosen.colour)))
      return false;
    if (f.chosenType === true) {
      const t = chosen?.creatureType ?? chosen?.cardType;
      if (t === undefined) return false;
      const isType = o.subtypes.includes(t) || o.types.includes(t as WObject["types"][number]);
      // CR 702.73a: a changeling is every creature type
      const viaChangeling = chosen?.creatureType !== undefined && changeling && o.types.includes("Creature");
      if (!isType && !viaChangeling) return false;
    }
  }
  return true;
}

function allObjectsIn(run: Run, zone: Zone): MObject[] {
  if (zone === "battlefield") return run.w.battlefield.map((id) => run.w.objects[id] as MObject);
  if (zone === "stack") return run.w.stack.map((id) => run.w.objects[id] as MObject);
  return Object.values(run.w.objects).filter((o) => o.zone === zone);
}

// ------------------------------------------------------------------ references

/**
 * The object as the effect should see it: its last known information if it left the battlefield or the stack
 * during this effect (CR 608.2h), else its current state.
 */
function known(run: Run, id: string): WObject | undefined {
  const now = run.w.objects[id];
  const before = run.lki[id];
  if (now === undefined) return before;
  if (before !== undefined && now.zone !== "battlefield" && now.zone !== "stack") return before;
  return now as WObject;
}

function targetIds(
  run: Run,
  ref: Extract<Ref, { kind: "Target" }>,
): { objects: string[]; players: string[] } {
  const chosen = run.ctx.targets?.[ref.slot] ?? [];
  const objects: string[] = [];
  const players: string[] = [];
  for (const id of chosen) {
    const p = player(run, id);
    if (p !== undefined) {
      const ok =
        p.lost !== true &&
        ref.spec.players !== undefined &&
        (ref.spec.players === "any" || id !== run.ctx.controller) &&
        !untargetable(run, p.keywords ?? [], id === run.ctx.controller);
      if (ok) players.push(id);
      else run.log.push(`Target ${id} is no longer legal (CR 608.2b).`);
      continue;
    }
    const o = run.w.objects[id];
    if (
      o !== undefined &&
      ref.spec.filter !== undefined &&
      matchesFilter(run.w as EffectWorld, o as WObject, ref.spec.filter, run.ctx) &&
      !(
        o.zone === "battlefield" &&
        untargetable(run, keywordsOf(o as WObject), o.controller === run.ctx.controller)
      )
    )
      objects.push(id);
    else run.log.push(`Target ${o?.name ?? id} is no longer legal (CR 608.2b).`);
  }
  return { objects, players };
}

/** The source's colours (its last known information if it has left its zone). */
function sourceColours(run: Run): string {
  return known(run, run.ctx.source)?.colours ?? "";
}

/** Protection from a colour or everything covers the source (CR 702.16a). */
function protectedFrom(run: Run, keywords: readonly string[]): boolean {
  if (keywords.includes("protection from everything")) return true;
  const colours = sourceColours(run);
  if (keywords.includes("protection from each color") && colours.length > 0) return true;
  const names: Readonly<Record<string, string>> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
  return [...colours].some((c) => keywords.includes("protection from " + (names[c] ?? "")));
}

/**
 * CR 608.2b: on resolution a target is illegal if it can no longer be targeted: shroud (CR 702.18a),
 * hexproof against an opponent's source (CR 702.11b), protection from the source (CR 702.16b).
 */
function untargetable(run: Run, keywords: readonly string[], ownedByController: boolean): boolean {
  if (keywords.includes("shroud")) return true;
  if (keywords.includes("hexproof") && !ownedByController) return true;
  return protectedFrom(run, keywords);
}

/**
 * CR 400.7e: an ability that triggered on its source moving to a public zone ("When ~ dies, you may exile it") may
 * find the new object it became there. The trigger's object is that new object when it is still in that zone and
 * is the same card (name and owner) as the source as it last existed. Undefined otherwise.
 */
function sourceFoundAgain(run: Run): string | undefined {
  const lki = run.ctx.sourceLki;
  const id = run.ctx.triggerObject;
  if (!lki || !id || run.w.objects[run.ctx.source]) return undefined;
  const o = run.w.objects[id];
  if (!o || o.zone === "hand" || o.zone === "library" || o.zone === "battlefield" || o.zone === "stack")
    return undefined;
  return o.name === lki.name && o.owner === lki.owner ? id : undefined;
}

/**
 * CR 400.7e, 118.3: a trigger on its source moving to a public zone whose card has left that zone since (Tormod's
 * Crypt in response): the source is gone and can't be found again, so "exile it" can't be done or paid.
 */
function sourceLost(run: Run): boolean {
  return (
    run.ctx.sourceLki !== undefined &&
    run.ctx.triggerObject !== undefined &&
    run.w.objects[run.ctx.source] === undefined &&
    sourceFoundAgain(run) === undefined
  );
}

function objectsOf(run: Run, ref: Ref): string[] {
  switch (ref.kind) {
    case "Self":
      return run.w.objects[run.ctx.source] || run.lki[run.ctx.source] ? [run.ctx.source] : [];
    case "Target":
      return targetIds(run, ref).objects;
    case "All":
      return allObjectsIn(run, ref.filter.zone)
        .filter((o) => matchesFilter(run.w as EffectWorld, o as WObject, ref.filter, run.ctx))
        .map((o) => o.id);
    case "TriggerObject":
      return run.ctx.triggerObject ? [run.ctx.triggerObject] : [];
    case "Attached": {
      const at = run.w.objects[run.ctx.source]?.attachedTo;
      return at ? [at] : [];
    }
    case "Previous":
      return [...run.memo.previous];
    case "Union":
      return ref.refs.flatMap((r) => objectsOf(run, r));
    case "ObjectIds":
      return ref.ids.filter((id) => run.w.objects[id] !== undefined);
    case "ZoneOf": {
      const out: string[] = [];
      for (const pid of playersOf(run, ref.player)) {
        const p = player(run, pid);
        if (p) out.push(...p[ref.zone]);
      }
      return out;
    }
    case "TopOfLibrary": {
      const n = amountOf(run, ref.count);
      const out: string[] = [];
      for (const pid of playersOf(run, ref.player))
        out.push(...(player(run, pid)?.library.slice(0, n) ?? []));
      return out;
    }
    default:
      return [];
  }
}

function playersOf(run: Run, ref: Ref): string[] {
  const order = apnapOrder(run.w as EffectWorld);
  switch (ref.kind) {
    case "You":
      return [run.ctx.controller];
    case "Target":
      return targetIds(run, ref).players;
    case "Players":
      if (ref.who === "each") return order;
      return order.filter((id) => id !== run.ctx.controller);
    case "TriggerPlayer":
      return run.ctx.triggerPlayer ? [run.ctx.triggerPlayer] : [];
    case "DefendingPlayer":
      return run.ctx.defendingPlayer ? [run.ctx.defendingPlayer] : [];
    case "ControllerOf":
      return [
        ...new Set(
          objectsOf(run, ref.of)
            .map((id) => known(run, id)?.controller)
            .filter((c): c is string => c !== undefined),
        ),
      ];
    case "OwnerOf":
      return [...new Set(objectsOf(run, ref.of).map((id) => (run.w.objects[id] as MObject).owner))];
    case "PlayerId":
      return [ref.id];
    case "Union":
      return ref.refs.flatMap((r) => playersOf(run, r));
    default:
      return [];
  }
}

/** Recipients that may be players or objects (damage, counters). */
function recipients(run: Run, ref: Ref): { objects: string[]; players: string[] } {
  if (ref.kind === "Target") return targetIds(run, ref);
  if (ref.kind === "Union") {
    const parts = ref.refs.map((r) => recipients(run, r));
    return { objects: parts.flatMap((p) => p.objects), players: parts.flatMap((p) => p.players) };
  }
  return { objects: objectsOf(run, ref), players: playersOf(run, ref) };
}

function amountOf(run: Run, a: Amount): number {
  if (typeof a === "number") return a;
  switch (a.kind) {
    case "X":
      return run.ctx.x ?? 0;
    case "Count":
      return allObjectsIn(run, a.filter.zone).filter((o) =>
        matchesFilter(run.w as EffectWorld, o as WObject, a.filter, run.ctx),
      ).length;
    case "PowerOf":
    case "ToughnessOf":
    case "ManaValueOf": {
      const id = objectsOf(run, a.of)[0];
      const o = id === undefined ? undefined : known(run, id);
      if (o === undefined) return 0;
      if (a.kind === "PowerOf") return Math.max(0, powerOf(o as WObject));
      if (a.kind === "ToughnessOf") return Math.max(0, toughnessOf(o as WObject));
      return o.mv;
    }
    case "PreviousResult":
      return run.memo.last;
    case "Devotion": {
      let n = 0;
      for (const o of allObjectsIn(run, "battlefield")) {
        if (o.controller !== run.ctx.controller) continue;
        for (const sym of o.manaCost.match(/\{[^}]+\}/g) ?? [])
          if ([...a.colours].some((c) => sym.includes(c))) n += 1;
      }
      return n;
    }
    case "GreatestPower":
      return allObjectsIn(run, a.filter.zone)
        .filter((o) => matchesFilter(run.w as EffectWorld, o as WObject, a.filter, run.ctx))
        .reduce((m, o) => Math.max(m, powerOf(o as WObject)), 0);
    case "Total": {
      const objs = allObjectsIn(run, a.filter.zone).filter((o) =>
        matchesFilter(run.w as EffectWorld, o as WObject, a.filter, run.ctx),
      );
      return objs.reduce((n, o) => n + (a.stat === "power" ? Math.max(0, powerOf(o as WObject)) : o.mv), 0);
    }
    case "ManaSpent": {
      const o = run.w.objects[run.ctx.source] ?? run.ctx.sourceLki;
      return o?.manaSpent ?? 0;
    }
    case "CountersAmong":
      return allObjectsIn(run, a.filter.zone)
        .filter((o) => matchesFilter(run.w as EffectWorld, o as WObject, a.filter, run.ctx))
        .reduce((n, o) => n + counter(o as WObject, a.counter), 0);
    case "CountersOn": {
      if (a.what.kind === "You") return player(run, run.ctx.controller)?.counters[a.counter] ?? 0;
      const id = objectsOf(run, a.what)[0];
      const o = id === undefined ? undefined : known(run, id);
      return o === undefined ? 0 : counter(o, a.counter);
    }
    case "Sacrificed": {
      const o = run.ctx.paidLki?.[0];
      if (o === undefined) {
        run.log.push("No sacrificed object passed (EffectContext.paidLki): the amount is 0.");
        return 0;
      }
      if (a.stat === "power") return Math.max(0, powerOf(o));
      if (a.stat === "toughness") return Math.max(0, toughnessOf(o));
      return o.mv;
    }
    default:
      return 0;
  }
}

/** Evaluates a condition; null for a Manual condition a person must judge. */
function holds(run: Run, c: Condition): boolean | null {
  const you = player(run, run.ctx.controller);
  switch (c.kind) {
    case "YouControl": {
      const f: Filter = { ...c.filter, controller: "you" };
      const n = allObjectsIn(run, "battlefield").filter((o) =>
        matchesFilter(run.w as EffectWorld, o as WObject, f, run.ctx),
      ).length;
      return compare(n, c.count, run.ctx.x ?? 0);
    }
    case "OpponentsAtLeast":
      return apnapOrder(run.w as EffectWorld).filter((id) => id !== run.ctx.controller).length >= c.value;
    case "YourTurn":
      return run.w.activePlayer === run.ctx.controller;
    case "NotYourTurn":
      return run.w.activePlayer !== run.ctx.controller;
    case "Kicked":
      return run.ctx.kicked === true;
    case "SelfTapped":
      return run.w.objects[run.ctx.source]?.tapped === c.tapped;
    case "HasCounters": {
      const o = c.of === "Self" ? run.w.objects[run.ctx.source] : run.ctx.triggerLki;
      if (!o) return c.of === "Self" ? false : null;
      return Object.values(o.counters).some((n) => n > 0);
    }
    case "SelfInZones": {
      const zone = run.w.objects[run.ctx.source]?.zone;
      return zone === "command" || zone === "battlefield" ? c.zones.includes(zone) : false;
    }
    case "YouAreMonarch":
      return run.w.monarch === run.ctx.controller;
    case "ItMatches": {
      const id = run.memo.previous[0];
      const o = id === undefined ? undefined : run.w.objects[id];
      return (
        o !== undefined &&
        matchesFilter(run.w as EffectWorld, o as WObject, { ...c.filter, zone: o.zone }, run.ctx)
      );
    }
    case "DidPrevious":
      return run.memo.did;
    case "LifeAtLeast":
      return (you?.life ?? 0) >= c.value;
    case "CardsInGraveyardAtLeast": {
      const f = c.filter;
      const ids = you?.graveyard ?? [];
      const n =
        f === undefined
          ? ids.length
          : ids.filter((id) => {
              const o = run.w.objects[id];
              return o !== undefined && matchesFilter(run.w as EffectWorld, o as WObject, f, run.ctx);
            }).length;
      return n >= c.value;
    }
    case "ThisTurn": {
      const t = run.w.turn;
      if (t === undefined) return null;
      const me = run.ctx.controller;
      const n =
        c.what === "lifeGained"
          ? (t.lifeGained[me] ?? 0)
          : c.what === "attacked"
            ? t.attacked.includes(me)
              ? 1
              : 0
            : c.what === "creatureDied"
              ? t.creaturesDied
              : (t.tokensCreated[me] ?? 0);
      return n >= c.atLeast;
    }
    case "OpponentMoreLands": {
      const lands = (pid: string) =>
        allObjectsIn(run, "battlefield").filter((o) => o.controller === pid && o.types.includes("Land"))
          .length;
      const mine = lands(run.ctx.controller);
      return apnapOrder(run.w as EffectWorld).some((id) => id !== run.ctx.controller && lands(id) > mine);
    }
    case "CityBlessing":
      return you?.cityBlessing === true;
    case "FirstCombatPhase":
      return run.w.turn === undefined ? null : run.w.turn.combatPhases === 1;
    case "SourceWas":
      return run.ctx.sourceLki === undefined ? null : run.ctx.sourceLki.types.includes(c.type);
    case "GiftPromised":
      return (run.ctx.giftPromised === true) === c.promised;
    case "OpponentsControlAtLeast": {
      const f: Filter = { ...c.filter, controller: "opponent" };
      const n = allObjectsIn(run, "battlefield").filter((o) =>
        matchesFilter(run.w as EffectWorld, o as WObject, f, run.ctx),
      ).length;
      return n >= c.value;
    }
    case "HandSizeAtLeast":
      return (you?.hand.length ?? 0) >= c.value;
    case "XAtLeast":
      return (run.ctx.x ?? 0) >= c.value;
    case "SelfCountersAtLeast": {
      const self = run.w.objects[run.ctx.source] ?? run.ctx.sourceLki;
      return self === undefined ? null : counter(self, c.counter) >= c.value;
    }
    case "CardTypesInGraveyardAtLeast": {
      const types = new Set<string>();
      for (const id of you?.graveyard ?? []) for (const t of run.w.objects[id]?.types ?? []) types.add(t);
      return types.size >= c.value;
    }
    case "AnyPlayerLifeAtMost":
      // CR 800.4a: a player who left the game is no longer a player.
      return run.w.players.some((p) => p.lost !== true && p.life <= c.value);
    case "StartingPlayer":
      return run.w.startingPlayer === undefined ? null : run.w.startingPlayer === run.ctx.controller;
    case "YourTurnNumberAtMost": {
      if (run.w.activePlayer !== run.ctx.controller) return false;
      const n = run.w.turnsTaken?.[run.ctx.controller];
      return n === undefined ? null : n <= c.value;
    }
    case "All": {
      let unknown = false;
      for (const x of c.all) {
        const ok = holds(run, x);
        if (ok === false) return false;
        if (ok === null) unknown = true;
      }
      return unknown ? null : true;
    }
    default:
      return null;
  }
}

// ------------------------------------------------------------------ zone changes

function removeFromZone(run: Run, o: MObject): void {
  const drop = (arr: string[]) => {
    const i = arr.indexOf(o.id);
    if (i >= 0) arr.splice(i, 1);
  };
  if (o.zone === "battlefield") drop(run.w.battlefield);
  else if (o.zone === "stack") drop(run.w.stack);
  else if (o.zone === "library" || o.zone === "hand" || o.zone === "graveyard" || o.zone === "exile") {
    const owner = player(run, o.owner);
    if (owner) drop(owner[o.zone]);
  }
}

/**
 * Moves an object (CR 400.7: it becomes a new object with no memory of its previous existence; counters,
 * damage, pumps and attachments are gone; it enters untapped under its owner's control unless told otherwise).
 */
function move(
  run: Run,
  id: string,
  to: Zone,
  cause: string,
  opts: { tapped?: boolean; controller?: string; position?: "top" | "bottom" } = {},
): string {
  const o = run.w.objects[id];
  if (o === undefined) return id;
  const from = o.zone;
  // CR 400.7: the object in the new zone is a new object with a new id; old ids (and targets) stop resolving
  const newId = newObjectId(run, id);
  if (from === "battlefield" || from === "stack") {
    const snapshot = clone(o) as WObject;
    run.lki[id] = snapshot;
    run.lki[newId] = snapshot;
  }
  removeFromZone(run, o);
  delete run.w.objects[id];
  o.id = newId;
  run.w.objects[newId] = o;
  o.zone = to;
  o.tapped = to === "battlefield" ? opts.tapped === true : false;
  if (from === "battlefield" || to === "battlefield") {
    o.damage = 0;
    o.counters = {};
    o.pumps = [];
    delete o.deathtouched;
    delete o.attachedTo;
    delete o.combat;
    delete o.regenerationShields;
    delete o.goadedBy;
    delete o.controlRevertsTo;
    delete o.restrictions;
  }
  o.controller = to === "battlefield" ? (opts.controller ?? o.owner) : o.owner;
  if (to === "battlefield") run.w.battlefield.push(newId);
  else if (to === "stack") run.w.stack.push(newId);
  else if (to === "library" || to === "hand" || to === "graveyard" || to === "exile") {
    const owner = player(run, o.owner);
    if (owner) {
      if (to === "library" && opts.position !== "bottom") owner.library.unshift(newId);
      else owner[to].push(newId);
    }
  }
  run.events.push({ kind: "ZoneChange", id, newId, from, to, cause });
  return newId;
}

/** A fresh id for an object after a zone change: the card's base id plus a counter ("bear" → "bear#7"). */
function newObjectId(run: Run, id: string): string {
  const base = id.split("#")[0] as string;
  let n = run.w.nextId;
  while (run.w.objects[base + "#" + n] !== undefined) n += 1;
  run.w.nextId = n + 1;
  return base + "#" + n;
}

// ------------------------------------------------------------------ damage

function dealDamage(run: Run, sourceId: string, to: string, amount: number): number {
  if (amount <= 0) return 0;
  const src = run.w.objects[sourceId];
  const kws = src ? keywordsOf(src as WObject) : [];
  const infect = kws.includes("infect");
  const wither = kws.includes("wither");
  const p = player(run, to);
  const target = p === undefined ? run.w.objects[to] : undefined;
  const shield = p !== undefined ? p.preventDamage === true : target?.preventDamage === true;
  const protection = p !== undefined ? (p.keywords ?? []) : target ? keywordsOf(target as WObject) : [];
  const srcColours = src?.colours ?? sourceColours(run);
  const names: Readonly<Record<string, string>> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
  const prot =
    protection.includes("protection from everything") ||
    [...srcColours].some((c) => protection.includes("protection from " + (names[c] ?? "")));
  if (shield || prot) {
    // CR 702.16e: protection prevents the damage; CR 615: an engine-set prevention shield does too
    run.log.push(
      "Damage to " + (target?.name ?? to) + " is prevented (" + (prot ? "CR 702.16e" : "CR 615") + ").",
    );
    return 0;
  }
  if (p !== undefined) {
    if (p.lost === true) return 0;
    if (infect) p.counters.poison = (p.counters.poison ?? 0) + amount;
    else p.life -= amount;
    run.log.push(
      (src?.name ?? "A source") +
        " deals " +
        amount +
        " damage to " +
        to +
        (infect ? " (poison, CR 120.3b)" : "") +
        ".",
    );
  } else {
    const o = run.w.objects[to];
    if (o === undefined || o.zone !== "battlefield") return 0;
    if (o.types.includes("Planeswalker"))
      o.counters.loyalty = Math.max(0, (o.counters.loyalty ?? 0) - amount);
    if (o.types.includes("Battle")) o.counters.defense = Math.max(0, (o.counters.defense ?? 0) - amount);
    if (o.types.includes("Creature")) {
      if (infect || wither) o.counters["-1/-1"] = (o.counters["-1/-1"] ?? 0) + amount;
      else o.damage += amount;
      if (kws.includes("deathtouch")) o.deathtouched = true;
    }
    run.log.push(`${src?.name ?? "A source"} deals ${amount} damage to ${o.name}.`);
  }
  run.events.push({ kind: "Damage", source: sourceId, to, amount, combat: false });
  if (kws.includes("lifelink") && src) gainLife(run, src.controller, amount);
  return amount;
}

function gainLife(run: Run, id: string, amount: number): void {
  const p = player(run, id);
  if (!p || amount <= 0 || p.lost === true) return;
  p.life += amount;
  run.events.push({ kind: "LifeGained", player: id, amount });
}

function loseLife(run: Run, id: string, amount: number): void {
  const p = player(run, id);
  if (!p || amount <= 0 || p.lost === true) return;
  p.life -= amount;
  run.events.push({ kind: "LifeLost", player: id, amount });
}

// ------------------------------------------------------------------ steps

function token(run: Run, spec: TokenSpec, controller: string, tapped: boolean, attacking: boolean): string {
  const id = `t${run.w.nextId}`;
  run.w.nextId += 1;
  const o: MObject = {
    id,
    name: spec.name,
    owner: controller,
    controller,
    zone: "battlefield",
    types: [...spec.types],
    subtypes: [...spec.subtypes],
    supertypes: [...spec.supertypes],
    colours: spec.colours,
    manaCost: "",
    mv: 0,
    keywords: [...spec.keywords],
    tapped,
    damage: 0,
    counters: {},
    token: true,
    commander: false,
  };
  if (spec.power !== undefined) o.power = spec.power === "X" ? (run.ctx.x ?? 0) : spec.power;
  if (spec.toughness !== undefined) o.toughness = spec.toughness === "X" ? (run.ctx.x ?? 0) : spec.toughness;
  if (attacking) o.combat = "attacking";
  run.w.objects[id] = o;
  run.w.battlefield.push(id);
  run.events.push({ kind: "Created", id });
  return id;
}

function addMana(run: Run, m: ManaProduction): Decision | null {
  const you = player(run, run.ctx.controller);
  if (!you) return null;
  switch (m.kind) {
    case "Fixed": {
      const times = m.times === undefined ? 1 : amountOf(run, m.times);
      you.manaPool += m.symbols.repeat(times);
      return null;
    }
    case "OneOf":
      return { kind: "ChooseMana", player: you.id, options: m.options, count: m.count };
    case "AnyColour":
      return {
        kind: "ChooseMana",
        player: you.id,
        options: ["{W}", "{U}", "{B}", "{R}", "{G}"],
        count: amountOf(run, m.count),
      };
    case "CommanderIdentity": {
      const ci = you.commanderIdentity ?? "";
      if (ci.length === 0) {
        run.log.push("No commander colour identity: no mana (CR 903.4f).");
        return null;
      }
      if (ci.length === 1) {
        you.manaPool += `{${ci}}`.repeat(m.count);
        return null;
      }
      return {
        kind: "ChooseMana",
        player: you.id,
        options: [...ci].map((c) => `{${c}}`),
        count: m.count,
      };
    }
    case "ChosenColour": {
      // CR 113.7a: a source that left the battlefield uses its last known information
      const colour = (run.w.objects[run.ctx.source]?.chosen ?? run.ctx.sourceLki?.chosen)?.colour;
      if (colour === undefined) {
        // no colour was chosen (CR 614.12): only the fixed alternative, if any
        if (m.plus !== undefined) you.manaPool += m.plus;
        else run.log.push("No colour was chosen as it entered: no mana.");
        return null;
      }
      const sym = `{${colour}}`;
      if (m.plus !== undefined && m.plus !== sym)
        return { kind: "ChooseMana", player: you.id, options: [m.plus, sym], count: m.count };
      you.manaPool += sym.repeat(m.count);
      return null;
    }
    default:
      return null;
  }
}

/** Bounce / tuck with the commander replacement (CR 903.9b). Returns a decision for the first commander met. */
function toHandOrLibrary(
  run: Run,
  ids: string[],
  to: "hand" | "library",
  position: "top" | "bottom" | "shuffle",
  q: Effect[],
): Decision | null {
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i] as string;
    const o = run.w.objects[id];
    if (!o) continue;
    if (o.commander) {
      const rest = ids.slice(i + 1);
      if (rest.length > 0)
        q.unshift(
          to === "hand"
            ? { kind: "Bounce", what: { kind: "ObjectIds", ids: rest } }
            : { kind: "PutIntoLibrary", what: { kind: "ObjectIds", ids: rest }, position },
        );
      return { kind: "CommanderZone", player: o.owner, id, to, position };
    }
    const owner = o.owner;
    const moved = move(run, id, to, to === "hand" ? "bounce" : "library", {
      position: position === "bottom" ? "bottom" : "top",
    });
    run.memo.previous.push(moved);
    if (to === "library" && position === "shuffle") shuffleLibrary(run, owner);
  }
  return null;
}

function shuffleLibrary(run: Run, pid: string): void {
  const p = player(run, pid);
  if (p) p.library = shuffleIds(run, p.library);
}

function draw(run: Run, pid: string, n: number): number {
  const p = player(run, pid);
  if (!p || p.lost === true) return 0;
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const top = p.library[0];
    if (top === undefined) {
      p.drewFromEmpty = true;
      run.log.push(`${pid} tried to draw from an empty library (CR 704.5b).`);
      break;
    }
    const drawnId = move(run, top, "hand", "draw");
    run.events.push({ kind: "Drew", player: pid, id: drawnId });
    drawn += 1;
  }
  return drawn;
}

function discardIds(run: Run, pid: string, ids: readonly string[]): string[] {
  return ids.map((id) => {
    const newId = move(run, id, "graveyard", "discard");
    run.events.push({ kind: "Discarded", player: pid, id: newId });
    return newId;
  });
}

function sacrifice(run: Run, ids: readonly string[]): string[] {
  return ids.map((id) => move(run, id, "graveyard", "sacrifice"));
}

// ------------------------------------------------------------------ costs paid while resolving (T-198)

/**
 * CR 118.12: a cost a resolving ability asks for ("you may pay 2 life", "pay {E}{E}", "pay {1}{G}"), split by who
 * pays it: the engine's auto-pay takes the mana; the interpreter takes life (CR 119.4) and energy (CR 107.14) on
 * "yes". `payable` is false when the life or energy isn't there (CR 118.3). A cost with any other part is left as
 * text (an empty split), as before.
 */
function splitCost(run: Run, cost: Cost, payer: string, x?: number): PaySplit {
  if (cost.tap || cost.untap || cost.loyalty !== undefined) return {};
  let life = 0;
  for (const p of cost.parts) {
    if (p.kind !== "PayLife") return {};
    life += amountOf(run, p.amount);
  }
  const symbols = x === undefined ? cost.mana : cost.mana.replace("{X}", `{${x}}`);
  const energy = (symbols.match(/\{E\}/g) ?? []).length;
  const p = player(run, payer);
  // CR 119.4: life can be paid only up to the life total (0 always); CR 107.14: one energy counter per {E}
  const payable =
    p !== undefined &&
    p.lost !== true &&
    (life <= 0 || p.life >= life) &&
    (energy === 0 || (p.counters.energy ?? 0) >= energy);
  return { mana: symbols.replace(/\{E\}/g, ""), life, energy, payable };
}

/** "[You may] pay [cost]. [If you do, …]": one decision for the payer (T-198, CR 118.12). */
function payDecision(
  run: Run,
  e: Extract<Effect, { kind: "Pay" }>,
  fallback: string,
  branches: { readonly ifDone?: Effect; readonly ifNotDone?: Effect },
): Decision {
  const payer = playersOf(run, e.player)[0] ?? fallback;
  // CR 107.3: an {X} the text gives no value for is chosen by the payer: never paid as 0 (Flameblast Dragon,
  // Primordial Ooze). The payment and what follows it are done by hand.
  if (/\{X\}/.test(e.cost.mana))
    return {
      kind: "Manual",
      player: payer,
      text: `You may pay ${e.cost.text}: choose X, pay it and do what follows by hand`,
    };
  return { kind: "Pay", player: payer, cost: e.cost.text, ...branches, ...splitCost(run, e.cost, payer) };
}

/** Takes the life and energy part of a cost paid on "yes" (the engine has taken the mana). */
function charge(run: Run, d: PaySplit & { readonly player: string }): void {
  // CR 119.4: paying life is losing it
  if ((d.life ?? 0) > 0) loseLife(run, d.player, d.life ?? 0);
  const p = player(run, d.player);
  if (p && (d.energy ?? 0) > 0) p.counters.energy = Math.max(0, (p.counters.energy ?? 0) - (d.energy ?? 0));
}

/**
 * T-198, CR 118.3: whether the player can pay the action before "If you do" fully now: enough objects to sacrifice,
 * cards to discard or exile, untapped permanents to tap, counters to remove. Undefined for an effect that isn't one
 * of these (no check: the effect simply does what it can, as before).
 */
function costPayable(run: Run, e: Effect): boolean | undefined {
  const self = (): MObject | undefined => run.w.objects[run.ctx.source];
  const choosable = (ref: Extract<Ref, { kind: "Choose" }>, extra: (o: MObject) => boolean): boolean =>
    ref.upTo === true ||
    allObjectsIn(run, ref.filter.zone).filter(
      (o) => extra(o) && matchesFilter(run.w as EffectWorld, o as WObject, ref.filter, run.ctx),
    ).length >= amountOf(run, ref.count);
  switch (e.kind) {
    case "Sacrifice": {
      const pids = playersOf(run, e.player);
      if (pids.length === 0) return false;
      if (e.what.kind !== "Choose")
        return objectsOf(run, e.what).some((id) => {
          const o = run.w.objects[id];
          return o?.zone === "battlefield" && pids.includes(o.controller);
        });
      const f: Filter = { ...e.what.filter, controller: undefined, zone: "battlefield" };
      const n = amountOf(run, e.what.count);
      return pids.every(
        (pid) =>
          allObjectsIn(run, "battlefield").filter(
            (o) =>
              o.controller === pid &&
              matchesFilter(run.w as EffectWorld, o as WObject, f, { ...run.ctx, controller: pid }),
          ).length >= n,
      );
    }
    case "Discard": {
      if (e.mode === "hand") return undefined;
      const n = amountOf(run, e.amount);
      const pids = playersOf(run, e.player);
      return (
        pids.length > 0 &&
        pids.every((pid) => {
          const ids = player(run, pid)?.hand ?? [];
          const f = e.filter;
          const fits = f
            ? ids.filter((id) => {
                const o = run.w.objects[id];
                return o !== undefined && matchesFilter(run.w as EffectWorld, o as WObject, f, run.ctx);
              })
            : ids;
          return fits.length >= n;
        })
      );
    }
    case "Exile":
    case "Tap":
    case "Bounce": {
      if (e.what.kind === "Choose")
        return choosable(e.what, (o) => e.kind !== "Tap" || (o.zone === "battlefield" && o.tapped !== true));
      if (e.what.kind !== "Self") return undefined;
      const o = self();
      // CR 400.7e: a dies trigger finds the card in the graveyard; gone from there since: can't pay (CR 118.3);
      // no dies trigger and no object: no check (as before T-198)
      if (!o) {
        if (e.kind !== "Exile") return undefined;
        if (sourceFoundAgain(run) !== undefined) return true;
        return sourceLost(run) ? false : undefined;
      }
      if (e.kind === "Tap") return o.zone === "battlefield" && o.tapped !== true;
      if (e.kind === "Bounce") return o.zone === "battlefield";
      return true;
    }
    case "RemoveCounters": {
      if (e.amount === "all") return undefined;
      const n = amountOf(run, e.amount);
      const ids = objectsOf(run, e.what);
      return (
        ids.length > 0 &&
        ids.every((id) => {
          const o = run.w.objects[id];
          return o?.zone === "battlefield" && (o.counters[e.counter] ?? 0) >= n;
        })
      );
    }
    default:
      return undefined;
  }
}

/**
 * "Each player sacrifices a creature" / "each opponent discards a card": every player chooses in APNAP order,
 * then all chosen objects are sacrificed or discarded at the same time (CR 101.4). Players with no more
 * candidates than required choose nothing. Returns the next player's decision, or null once all is done.
 */
function batchChoice(
  run: Run,
  purpose: "Sacrifice" | "Discard",
  players: readonly string[],
  filter: Filter | null,
  n: number,
  held: readonly string[],
): Decision | null {
  const chosen = [...held];
  for (let i = 0; i < players.length; i++) {
    const pid = players[i] as string;
    const candidates =
      purpose === "Discard"
        ? (player(run, pid)?.hand ?? []).filter((id) => {
            // a discard with a card type ("discard a creature card") offers only cards of that type
            const o = run.w.objects[id];
            return (
              filter === null ||
              (o !== undefined && matchesFilter(run.w as EffectWorld, o as WObject, filter, run.ctx))
            );
          })
        : allObjectsIn(run, "battlefield")
            .filter(
              (o) =>
                o.controller === pid &&
                filter !== null &&
                matchesFilter(run.w as EffectWorld, o as WObject, filter, { ...run.ctx, controller: pid }),
            )
            .map((o) => o.id);
    if (candidates.length <= n) {
      chosen.push(...candidates);
      continue;
    }
    const d: Decision = {
      kind: "ChooseObjects",
      player: pid,
      purpose,
      candidates,
      min: n,
      max: n,
      held: chosen,
      remaining: players.slice(i + 1),
      count: n,
    };
    return filter === null ? d : { ...d, filter };
  }
  const acted =
    purpose === "Sacrifice"
      ? sacrifice(run, chosen)
      : chosen.flatMap((id) => discardIds(run, run.w.objects[id]?.owner ?? "", [id]));
  run.memo = { last: acted.length, previous: acted, did: acted.length > 0 };
  return null;
}

/** Runs one effect. Pushes follow-up effects to the front of the queue; returns a decision to stop for one. */
function step(run: Run, e: Effect, q: Effect[]): Decision | null {
  const memo = run.memo;
  const done = (last: number, previous: string[] = memo.previous, did = true) => {
    run.memo = { last, previous, did };
  };
  switch (e.kind) {
    case "Sequence":
      q.unshift(...e.steps);
      return null;
    case "Conditional": {
      const ok = holds(run, e.condition);
      if (ok === null) {
        const text = e.condition.kind === "Manual" ? e.condition.text : e.condition.kind;
        const d: Decision = { kind: "Confirm", player: run.ctx.controller, text, ifTrue: e.ifTrue };
        return e.otherwise ? { ...d, otherwise: e.otherwise } : d;
      }
      if (ok) q.unshift(e.ifTrue);
      else if (e.otherwise) q.unshift(e.otherwise);
      return null;
    }
    case "Optional": {
      const who = playersOf(run, e.who)[0] ?? run.ctx.controller;
      const branches = {
        ...(e.ifDone ? { ifDone: e.ifDone } : {}),
        ...(e.ifNotDone ? { ifNotDone: e.ifNotDone } : {}),
      };
      // T-198, CR 118.12: "you may pay … If you do, …" is one choice: pay or don't (not "you may", then "pay?")
      if (e.effect.kind === "Pay") return payDecision(run, e.effect, who, branches);
      // CR 118.3: a cost before "If you do" can be chosen only when it can be paid fully
      const payable = e.ifDone || e.ifNotDone ? costPayable(run, e.effect) : undefined;
      return {
        kind: "Optional",
        player: who,
        effect: e.effect,
        ...branches,
        ...(payable !== undefined ? { payable } : {}),
      };
    }
    case "UnlessPays": {
      const payer = playersOf(run, e.payer)[0];
      // no payer found (the object left and nobody is known): a person decides, never a silent resolution
      if (payer === undefined)
        return { kind: "Manual", player: run.ctx.controller, text: e.cost.text + " — who may pay?" };
      const x = e.x === undefined ? undefined : amountOf(run, e.x);
      // CR 107.3: an {X} with no value given is chosen by the payer: never paid as 0
      if (x === undefined && /\{X\}/.test(e.cost.mana))
        return {
          kind: "Manual",
          player: run.ctx.controller,
          text: `${e.cost.text}: ${payer} may pay it (choose X)`,
        };
      const cost = x === undefined ? e.cost.text : e.cost.text.replace("{X}", "{" + x + "}");
      return {
        kind: "UnlessPays",
        player: payer,
        cost,
        effect: e.effect,
        ...splitCost(run, e.cost, payer, x),
      };
    }
    case "Modal": {
      const valid =
        run.ctx.modes !== undefined &&
        new Set(run.ctx.modes).size === run.ctx.modes.length &&
        run.ctx.modes.length >= e.min &&
        run.ctx.modes.length <= e.max &&
        run.ctx.modes.every((i) => Number.isInteger(i) && i >= 0 && i < e.modes.length);
      if (run.ctx.modes !== undefined && !valid)
        run.log.push("Chosen modes are not legal for this spell (CR 700.2); asking again.");
      if (run.ctx.modes !== undefined && valid) {
        const chosen = [...run.ctx.modes].sort((a, b) => a - b);
        q.unshift(...chosen.map((i) => e.modes[i]).filter((m): m is Effect => m !== undefined));
        return null;
      }
      return {
        kind: "Modal",
        player: run.ctx.controller,
        min: e.min,
        max: e.max,
        texts: e.texts,
        modes: e.modes,
      };
    }
    case "Manual":
      return { kind: "Manual", player: run.ctx.controller, text: e.text };
    case "Pay":
      return payDecision(run, e, run.ctx.controller, {});
    case "DealDamage": {
      const n = amountOf(run, e.amount);
      const src = objectsOf(run, e.source)[0] ?? run.ctx.source;
      const r = recipients(run, e.to);
      let total = 0;
      for (const id of [...r.objects, ...r.players]) {
        const share = e.divided ? (run.ctx.division?.[id] ?? 0) : n;
        total += dealDamage(run, src, id, share);
      }
      done(total);
      return null;
    }
    case "Draw": {
      let total = 0;
      const n = amountOf(run, e.amount);
      for (const pid of playersOf(run, e.player)) total += draw(run, pid, n);
      done(total);
      return null;
    }
    case "Discard": {
      const pids = playersOf(run, e.player);
      const n = amountOf(run, e.amount);
      if (e.mode === "choice") return batchChoice(run, "Discard", pids, e.filter ?? null, n, []);
      let total = 0;
      for (const pid of pids) {
        const p = player(run, pid);
        if (!p) continue;
        const ids = e.mode === "hand" ? [...p.hand] : shuffleIds(run, [...p.hand]).slice(0, n);
        total += discardIds(run, pid, ids).length;
      }
      done(total);
      return null;
    }
    case "GainLife":
    case "LoseLife": {
      const n = amountOf(run, e.amount);
      const pids = playersOf(run, e.player);
      for (const pid of pids) (e.kind === "GainLife" ? gainLife : loseLife)(run, pid, n);
      done(n * pids.length);
      return null;
    }
    case "Destroy": {
      const moved: string[] = [];
      for (const id of objectsOf(run, e.what)) {
        const o = run.w.objects[id];
        if (o?.zone !== "battlefield") continue;
        if (keywordsOf(o as WObject).includes("indestructible")) {
          run.log.push(`${o.name} is indestructible (CR 702.12b).`);
          continue;
        }
        if ((o.regenerationShields ?? 0) > 0 && e.noRegenerate !== true) {
          o.regenerationShields = (o.regenerationShields ?? 1) - 1;
          o.tapped = true;
          o.damage = 0;
          delete o.combat;
          run.log.push(`${o.name} regenerates (CR 701.19a).`);
          continue;
        }
        moved.push(move(run, id, "graveyard", "destroy"));
      }
      done(moved.length, moved, moved.length > 0);
      return null;
    }
    case "Exile": {
      if (e.what.kind === "Choose") return chooseFor(run, e.what, "Exile", q, e);
      // CR 400.7e: "When ~ dies, you may exile it": the card is found in the graveyard and exiled from there.
      const again = e.what.kind === "Self" ? sourceFoundAgain(run) : undefined;
      // gone from the graveyard since (CR 400.7e): nothing is exiled and "If you do" is skipped
      const lost = e.what.kind === "Self" && again === undefined && sourceLost(run);
      const ids = (again ? [again] : lost ? [] : objectsOf(run, e.what)).map((id) =>
        move(run, id, "exile", "exile"),
      );
      done(ids.length, ids, ids.length > 0);
      // CR 610.3: the engine returns these when the source leaves the battlefield
      if (e.until !== undefined && ids.length > 0)
        run.actions.push({ kind: "Exile", what: { kind: "ObjectIds", ids }, until: e.until });
      return null;
    }
    case "Bounce": {
      if (e.what.kind === "Choose") return chooseFor(run, e.what, "Bounce", q, e);
      const ids = objectsOf(run, e.what);
      done(ids.length, [], ids.length > 0);
      return toHandOrLibrary(run, ids, "hand", "top", q);
    }
    case "PutIntoLibrary": {
      const ids = objectsOf(run, e.what);
      // `previous` collects the moved ids (as for Bounce); passing `ids` itself made the loop grow forever.
      done(ids.length, [], ids.length > 0);
      return toHandOrLibrary(run, ids, "library", e.position, q);
    }
    case "Sacrifice": {
      const pids = playersOf(run, e.player);
      if (e.what.kind !== "Choose") {
        const ids = objectsOf(run, e.what).filter((id) => {
          const o = run.w.objects[id];
          return o !== undefined && o.zone === "battlefield" && pids.includes(o.controller);
        });
        const gone = sacrifice(run, ids);
        done(gone.length, gone, gone.length > 0);
        return null;
      }
      const f: Filter = { ...e.what.filter, controller: undefined, zone: "battlefield" };
      return batchChoice(run, "Sacrifice", pids, f, amountOf(run, e.what.count), []);
    }
    case "Counter": {
      const ids = objectsOf(run, e.what).filter((id) => run.w.objects[id]?.zone === "stack");
      const moved: string[] = [];
      for (const id of ids) {
        if (run.w.objects[id]?.uncounterable === true) {
          run.log.push(`${run.w.objects[id]?.name ?? id} can't be countered (CR 101.2).`);
          continue;
        }
        moved.push(move(run, id, "graveyard", "counter"));
      }
      done(moved.length, moved, moved.length > 0);
      return null;
    }
    case "CreateToken": {
      const n = amountOf(run, e.count);
      const created: string[] = [];
      for (const pid of playersOf(run, e.controller))
        for (let i = 0; i < n; i++)
          created.push(token(run, e.token, pid, e.tapped === true, e.attacking === true));
      run.log.push(`Created ${created.length} ${e.token.name} token${created.length === 1 ? "" : "s"}.`);
      done(created.length, created);
      return null;
    }
    case "AddCounters":
    case "RemoveCounters": {
      const r = recipients(run, e.what);
      const add = e.kind === "AddCounters";
      const n =
        e.kind === "RemoveCounters" && e.amount === "all"
          ? Number.MAX_SAFE_INTEGER
          : amountOf(run, e.amount as Amount);
      // "Double the number of +1/+1 counters on each creature you control": each doubles its own (CR 701.10e)
      const perObject =
        e.kind === "AddCounters" &&
        typeof e.amount === "object" &&
        e.amount.kind === "CountersOn" &&
        JSON.stringify(e.amount.what) === JSON.stringify(e.what);
      let total = 0;
      // CR 603.12: "Put a quest counter on ~. When you do, …" was done only if a counter was put on something.
      let put = 0;
      for (const id of r.objects) {
        const o = run.w.objects[id];
        if (o?.zone !== "battlefield") continue;
        const cur = o.counters[e.counter] ?? 0;
        const k = perObject ? cur : n;
        total += k;
        if (k > 0) put += 1;
        o.counters[e.counter] = add ? cur + k : Math.max(0, cur - k);
        if (add && k > 0) run.events.push({ kind: "CountersPut", on: id, counter: e.counter, amount: k });
      }
      if (perObject) {
        done(total, memo.previous, !add || put > 0);
        return null;
      }
      for (const pid of r.players) {
        const p = player(run, pid);
        if (!p) continue;
        if (n > 0) put += 1;
        const cur = p.counters[e.counter] ?? 0;
        p.counters[e.counter] = add ? cur + n : Math.max(0, cur - n);
        if (add) run.events.push({ kind: "CountersPut", on: pid, counter: e.counter, amount: n });
      }
      done(n, memo.previous, !add || put > 0);
      return null;
    }
    case "MoveCounters": {
      const from = e.from === "Self" ? run.w.objects[run.ctx.source] : run.ctx.triggerLki;
      const to = recipients(run, e.to).objects.filter((id) => run.w.objects[id]?.zone === "battlefield");
      // CR 122.5: moving needs both objects, and not the same one; the source must still be on the battlefield
      const moving = e.from === "Self";
      if (
        !from ||
        to.length === 0 ||
        (moving && (from.zone !== "battlefield" || to.includes(run.ctx.source)))
      ) {
        done(0, memo.previous, false);
        return null;
      }
      const kinds = Object.entries(from.counters).filter(([, n]) => n > 0);
      let total = 0;
      for (const id of to) {
        const o = run.w.objects[id] as MObject;
        for (const [k, n] of kinds) {
          o.counters[k] = (o.counters[k] ?? 0) + n;
          total += n;
          run.events.push({ kind: "CountersPut", on: id, counter: k, amount: n });
        }
      }
      const left = run.w.objects[run.ctx.source];
      if (moving && left) for (const [k] of kinds) delete left.counters[k];
      done(total, memo.previous, total > 0);
      return null;
    }
    case "Pump": {
      const sign = e.negative === true ? -1 : 1;
      const p = sign * amountOf(run, e.power);
      const t = sign * amountOf(run, e.toughness);
      const ids = objectsOf(run, e.what);
      for (const id of ids) {
        const o = run.w.objects[id];
        if (o?.zone !== "battlefield") continue;
        o.pumps = [
          ...(o.pumps ?? []),
          { power: p, toughness: t, keywords: [...e.keywords], duration: e.duration },
        ];
      }
      done(ids.length, ids);
      return null;
    }
    case "Tap":
    case "Untap": {
      if (e.what.kind === "Choose") return chooseFor(run, e.what, "Tap", q, e);
      const ids = objectsOf(run, e.what);
      for (const id of ids) {
        const o = run.w.objects[id];
        if (o?.zone !== "battlefield") continue;
        o.tapped = e.kind === "Tap";
        run.events.push({ kind: e.kind === "Tap" ? "Tapped" : "Untapped", id });
      }
      done(ids.length, ids);
      return null;
    }
    case "Scry":
    case "Surveil": {
      const pid = playersOf(run, e.player)[0];
      const p = pid === undefined ? undefined : player(run, pid);
      const n = amountOf(run, e.amount);
      if (!p || n <= 0 || p.library.length === 0) return null;
      return { kind: e.kind, player: p.id, cards: p.library.slice(0, n) };
    }
    case "Mill": {
      let total = 0;
      const n = amountOf(run, e.amount);
      const milled: string[] = [];
      for (const pid of playersOf(run, e.player)) {
        const p = player(run, pid);
        if (!p) continue;
        for (const id of p.library.slice(0, n)) {
          milled.push(move(run, id, "graveyard", "mill"));
          total += 1;
        }
      }
      done(total, milled);
      return null;
    }
    case "SearchLibrary": {
      const pid = playersOf(run, e.player)[0];
      const p = pid === undefined ? undefined : player(run, pid);
      if (!p) return null;
      const candidates = p.library.filter((id) =>
        matchesFilter(run.w as EffectWorld, run.w.objects[id] as WObject, e.filter, {
          ...run.ctx,
          controller: p.id,
        }),
      );
      return {
        kind: "Search",
        player: p.id,
        candidates,
        max: amountOf(run, e.count),
        to: e.to,
        tapped: e.tapped,
        shuffle: e.shuffle,
        library: p.id,
      };
    }
    case "Dig": {
      const pid = playersOf(run, e.player)[0];
      const p = pid === undefined ? undefined : player(run, pid);
      if (!p) return null;
      const cards = p.library.slice(0, amountOf(run, e.look));
      const candidates = e.takeFilter
        ? cards.filter((id) =>
            matchesFilter(
              run.w as EffectWorld,
              run.w.objects[id] as WObject,
              e.takeFilter as Filter,
              run.ctx,
            ),
          )
        : cards;
      return {
        kind: "Dig",
        player: p.id,
        cards,
        candidates,
        max: amountOf(run, e.take),
        to: e.to,
        tapped: e.tapped === true,
        rest: e.rest,
      };
    }
    case "ReturnFromGraveyard": {
      const ids = objectsOf(run, e.what).map((id) =>
        e.to === "hand"
          ? move(run, id, "hand", "return")
          : move(run, id, "battlefield", "return", {
              tapped: e.tapped === true,
              controller: e.underYourControl ? run.ctx.controller : undefined,
            }),
      );
      // "It's an enchantment. (It's not a creature.)": the returned permanent's card types (layer 4)
      if (e.types !== undefined && e.to === "battlefield")
        for (const id of ids) {
          const o = run.w.objects[id];
          if (o !== undefined && o.zone === "battlefield") o.types = [...e.types];
        }
      done(ids.length, ids, ids.length > 0);
      return null;
    }
    case "PutOntoBattlefield": {
      const pid = playersOf(run, e.player)[0];
      const p = pid === undefined ? undefined : player(run, pid);
      if (!p) return null;
      const candidates = p.hand.filter((id) =>
        matchesFilter(run.w as EffectWorld, run.w.objects[id] as WObject, e.filter, {
          ...run.ctx,
          controller: p.id,
        }),
      );
      return {
        kind: "ChooseObjects",
        player: p.id,
        purpose: "PutOntoBattlefield",
        candidates,
        min: 0,
        max: amountOf(run, e.count),
        tapped: e.tapped,
      };
    }
    case "AddMana":
      if (e.spendOnly !== undefined)
        run.log.push(`This mana can only be spent on: ${e.spendOnly.text} (CR 106.6).`);
      if (e.uncounterable === true) run.log.push("A spell this mana is spent on can't be countered.");
      if (e.player !== undefined) {
        // "its controller adds …": the mana goes to that player (CR 106.4)
        const pid = playersOf(run, e.player)[0];
        if (pid === undefined) return null;
        return addMana({ ...run, ctx: { ...run.ctx, controller: pid } }, e.mana);
      }
      return addMana(run, e.mana);
    case "GainControl": {
      const ids = objectsOf(run, e.what);
      for (const id of ids) {
        const o = run.w.objects[id];
        if (o?.zone !== "battlefield") continue;
        if (e.duration === "EndOfTurn" && o.controlRevertsTo === undefined) o.controlRevertsTo = o.controller;
        o.controller = run.ctx.controller;
      }
      done(ids.length, ids);
      return null;
    }
    case "Fight": {
      const a = objectsOf(run, e.a)[0];
      const b = objectsOf(run, e.b)[0];
      const oa = a === undefined ? undefined : run.w.objects[a];
      const ob = b === undefined ? undefined : run.w.objects[b];
      if (
        !oa ||
        !ob ||
        oa.zone !== "battlefield" ||
        ob.zone !== "battlefield" ||
        !oa.types.includes("Creature") ||
        !ob.types.includes("Creature")
      ) {
        run.log.push("No fight: a creature is missing (CR 701.14b).");
        return null;
      }
      const pa = powerOf(oa as WObject);
      const pb = powerOf(ob as WObject);
      dealDamage(run, oa.id, ob.id, pa);
      dealDamage(run, ob.id, oa.id, pb);
      return null;
    }
    case "Proliferate": {
      const candidates = [
        ...run.w.battlefield.filter((id) =>
          Object.values(run.w.objects[id]?.counters ?? {}).some((n) => n > 0),
        ),
        ...run.w.players
          .filter((p) => p.lost !== true && Object.values(p.counters).some((n) => n > 0))
          .map((p) => p.id),
      ];
      if (candidates.length === 0) return null;
      return {
        kind: "ChooseObjects",
        player: run.ctx.controller,
        purpose: "Proliferate",
        candidates,
        min: 0,
        max: candidates.length,
      };
    }
    case "Attach": {
      const to = recipients(run, e.to);
      const target = to.objects[0] ?? to.players[0];
      const ids = objectsOf(run, e.what).filter((id) => run.w.objects[id]?.zone === "battlefield");
      // CR 701.3b: an object that can't be attached stays where it is; no target left means nothing happens
      if (target === undefined || ids.length === 0) {
        done(0, [], false);
        return null;
      }
      for (const id of ids) {
        const o = run.w.objects[id];
        if (o !== undefined && id !== target) o.attachedTo = target;
      }
      done(ids.length, ids, true);
      return null;
    }
    case "PhaseOut": {
      const ids = objectsOf(run, e.what).filter((id) => run.w.objects[id]?.zone === "battlefield");
      if (ids.length > 0) run.actions.push({ kind: "PhaseOut", what: { kind: "ObjectIds", ids } });
      done(ids.length, ids, ids.length > 0);
      return null;
    }
    case "Adapt": {
      // CR 701.46a: only if it has no +1/+1 counters on it as this resolves
      const self = run.w.objects[run.ctx.source];
      if (self === undefined || self.zone !== "battlefield" || counter(self, "+1/+1") > 0) {
        done(0, [], false);
        return null;
      }
      return step(
        run,
        { kind: "AddCounters", what: { kind: "Self" }, counter: "+1/+1", amount: e.amount },
        q,
      );
    }
    case "Airbend": {
      // CR 701.65a: exile them (permanents or spells); the engine lets their owners cast them for {2}.
      const ids = objectsOf(run, e.what).filter((id) => {
        const z = run.w.objects[id]?.zone;
        return z === "battlefield" || z === "stack";
      });
      const moved = ids.map((id) => move(run, id, "exile", "exile"));
      if (moved.length > 0) run.actions.push({ kind: "Airbend", what: { kind: "ObjectIds", ids: moved } });
      done(moved.length, moved, moved.length > 0);
      return null;
    }
    case "Earthbend": {
      // CR 701.66a: the land becomes a 0/0 land creature with haste in addition to its other types (layers 4,
      // 6, 7b), then N +1/+1 counters are put on it (so "on a creature" counter effects see a creature). The
      // engine keeps the animation and the delayed return trigger (the action).
      const n = amountOf(run, e.amount);
      const ids = objectsOf(run, e.what).filter((id) => {
        const o = run.w.objects[id];
        return o?.zone === "battlefield" && o.types.includes("Land");
      });
      for (const id of ids) {
        const o = run.w.objects[id];
        if (!o) continue;
        if (!o.types.includes("Creature")) o.types = [...o.types, "Creature"];
        o.power = 0;
        o.toughness = 0;
        if (!o.keywords.includes("haste")) o.keywords = [...o.keywords, "haste"];
      }
      if (ids.length === 0) {
        done(0, [], false);
        return null;
      }
      run.actions.push({ kind: "Earthbend", what: { kind: "ObjectIds", ids }, amount: n });
      step(run, { kind: "AddCounters", what: { kind: "ObjectIds", ids }, counter: "+1/+1", amount: n }, q);
      done(ids.length, ids, true);
      return null;
    }
    case "Goad": {
      for (const id of objectsOf(run, e.what)) {
        const o = run.w.objects[id];
        if (o && o.zone === "battlefield")
          o.goadedBy = [...new Set([...(o.goadedBy ?? []), run.ctx.controller])];
      }
      return null;
    }
    case "Shuffle":
      for (const pid of playersOf(run, e.player)) shuffleLibrary(run, pid);
      return null;
    case "Regenerate":
      for (const id of objectsOf(run, e.what)) {
        const o = run.w.objects[id];
        if (o && o.zone === "battlefield") o.regenerationShields = (o.regenerationShields ?? 0) + 1;
      }
      return null;
    case "CombatRestriction":
      for (const id of objectsOf(run, e.what)) {
        const o = run.w.objects[id];
        if (o && o.zone === "battlefield")
          o.restrictions = [...(o.restrictions ?? []), { restriction: e.restriction, duration: e.duration }];
      }
      return null;
    case "BecomeMonarch": {
      const pid = playersOf(run, e.player)[0];
      if (pid !== undefined) run.w.monarch = pid;
      return null;
    }
    case "PreventCombatDamage":
      run.w.combatDamagePrevented = true;
      return null;
    case "ImpulseDraw": {
      const pid = playersOf(run, e.player)[0];
      const p = pid === undefined ? undefined : player(run, pid);
      if (!p) return null;
      const ids = p.library.slice(0, amountOf(run, e.amount)).map((id) => move(run, id, "exile", "impulse"));
      for (const id of ids) {
        const o = run.w.objects[id];
        if (o) o.playableBy = { player: p.id, until: e.until };
      }
      done(ids.length, ids);
      return null;
    }
    case "Copy":
    case "Transform":
    case "ExtraTurn":
    case "ExtraCombat":
    case "Delayed":
    case "AdditionalLandPlay":
    case "GameResult":
    case "FlashThisTurn":
    case "CantCastThisTurn":
    case "CreateEmblem":
    case "GainClassLevel":
    case "Populate":
    case "Discover":
      run.actions.push(e);
      return null;
    case "Reveal": {
      const ids = objectsOf(run, e.what);
      if (ids.length > 0)
        run.log.push(
          (e.private ? "Looked at " : "Revealed ") +
            ids.map((id) => run.w.objects[id]?.name ?? id).join(", ") +
            ".",
        );
      done(ids.length, ids, ids.length > 0);
      return null;
    }
    case "Reflexive":
      // CR 603.12: a reflexive trigger goes on the stack; the engine puts it there
      if (memo.did) run.actions.push(e);
      return null;
    default:
      return null;
  }
}

/** "Return a land you control to its owner's hand", "exile a card from your graveyard": the player chooses. */
function chooseFor(
  run: Run,
  ref: Extract<Ref, { kind: "Choose" }>,
  purpose: "Exile" | "Bounce" | "Tap",
  q: Effect[],
  e: Effect,
): Decision | null {
  const candidates = allObjectsIn(run, ref.filter.zone)
    .filter((o) => matchesFilter(run.w as EffectWorld, o as WObject, ref.filter, run.ctx))
    .map((o) => o.id);
  const n = amountOf(run, ref.count);
  if (candidates.length <= n && ref.upTo !== true) {
    q.unshift({ ...e, what: { kind: "ObjectIds", ids: candidates } } as Effect);
    return null;
  }
  q.unshift({ ...e, what: { kind: "ObjectIds", ids: [] } } as Effect);
  return {
    kind: "ChooseObjects",
    player: run.ctx.controller,
    purpose,
    candidates,
    min: ref.upTo === true ? 0 : Math.min(n, candidates.length),
    max: n,
  };
}

function newRun(world: EffectWorld, ctx: EffectContext, memo: Memo): Run {
  return {
    w: clone(world),
    ctx,
    log: [],
    events: [],
    actions: [],
    memo: { last: memo.last, previous: [...memo.previous], did: memo.did },
    lki: { ...(ctx.sourceLki ? { [ctx.source]: ctx.sourceLki } : {}), ...(memo.lki ?? {}) },
    rngCalls: 0,
  };
}

function runQueue(run: Run, queue: readonly Effect[]): EffectResult {
  const q = [...queue];
  while (q.length > 0) {
    const e = q.shift() as Effect;
    const d = step(run, e, q);
    if (d !== null) return result(run, { decision: d, queue: q, memo: { ...run.memo, lki: run.lki } });
  }
  return result(run, null);
}

function result(run: Run, pending: Pending | null): EffectResult {
  return { world: run.w as EffectWorld, log: run.log, events: run.events, actions: run.actions, pending };
}

/** Applies an effect to a world. Pure: the input world is not changed. */
export function applyEffect(world: EffectWorld, effect: Effect, ctx: EffectContext): EffectResult {
  // "that much" in the first step reads the trigger event's amount (life gained, damage dealt)
  return runQueue(newRun(world, ctx, { ...START, last: ctx.eventAmount ?? 0 }), [effect]);
}

/** Applies a player's answer to a pending decision, then runs the rest of the effect. */
export function resolveDecision(
  world: EffectWorld,
  pending: Pending,
  answer: Answer,
  ctx: EffectContext,
): EffectResult {
  const run = newRun(world, ctx, pending.memo);
  const q = [...pending.queue];
  const d = pending.decision;
  const chosen = (answer.chosen ?? []).filter((id) =>
    d.kind === "ChooseObjects" || d.kind === "Search" || d.kind === "Dig" ? d.candidates.includes(id) : true,
  );
  switch (d.kind) {
    case "Scry":
    case "Surveil": {
      const p = player(run, d.player);
      if (!p) break;
      const top = (answer.top ?? d.cards).filter((id) => d.cards.includes(id));
      const others = d.cards.filter((id) => !top.includes(id));
      p.library = p.library.filter((id) => !d.cards.includes(id));
      if (d.kind === "Scry") p.library = [...top, ...p.library, ...others];
      else {
        p.library = [...top, ...p.library];
        for (const id of others) move(run, id, "graveyard", "surveil");
      }
      break;
    }
    case "Search": {
      const picked = chosen.slice(0, d.max);
      let found = picked.map((id, i) => {
        if (d.to === "hand" || (d.to === "split" && i > 0)) return move(run, id, "hand", "search");
        if (d.to === "battlefield" || d.to === "split")
          return move(run, id, "battlefield", "search", { tapped: d.tapped });
        if (d.to === "graveyard") return move(run, id, "graveyard", "search");
        return id;
      });
      if (d.shuffle) shuffleLibrary(run, d.library);
      if (d.to === "top")
        found = [...found].reverse().map((id) => move(run, id, "library", "search", { position: "top" }));
      run.memo = { last: found.length, previous: found, did: found.length > 0 };
      break;
    }
    case "Dig": {
      const p = player(run, d.player);
      if (!p) break;
      const picked = chosen.slice(0, d.max);
      const taken = picked.map((id) => move(run, id, d.to, "dig", { tapped: d.tapped }));
      const rest = d.cards.filter((id) => !picked.includes(id));
      const order = (answer.top ?? rest).filter((id) => rest.includes(id));
      const restOrdered = [...order, ...rest.filter((id) => !order.includes(id))];
      p.library = p.library.filter((id) => !rest.includes(id));
      if (d.rest === "top") p.library = [...restOrdered, ...p.library];
      else if (d.rest === "bottom") p.library = [...p.library, ...restOrdered];
      else for (const id of restOrdered) move(run, id, "graveyard", "dig");
      run.memo = { last: taken.length, previous: taken, did: taken.length > 0 };
      break;
    }
    case "ChooseObjects": {
      // a player must choose exactly min..max objects; a short answer is filled from the candidates
      const picked = chosen.slice(0, d.max);
      for (const id of d.candidates) if (picked.length < d.min && !picked.includes(id)) picked.push(id);
      if (d.purpose === "Sacrifice" || d.purpose === "Discard") {
        const next = batchChoice(run, d.purpose, d.remaining ?? [], d.filter ?? null, d.count ?? d.max, [
          ...(d.held ?? []),
          ...picked,
        ]);
        if (next !== null)
          return result(run, { decision: next, queue: q, memo: { ...run.memo, lki: run.lki } });
        break;
      }
      let moved = picked;
      if (d.purpose === "PutOntoBattlefield")
        moved = picked.map((id) =>
          move(run, id, "battlefield", "put", { tapped: d.tapped === true, controller: d.player }),
        );
      else if (d.purpose === "Proliferate") {
        for (const id of picked) {
          const holder = run.w.objects[id] ?? player(run, id);
          if (!holder) continue;
          for (const k of Object.keys(holder.counters))
            if ((holder.counters[k] ?? 0) > 0) holder.counters[k] = (holder.counters[k] ?? 0) + 1;
        }
      } else {
        const next = q.shift();
        if (next !== undefined) q.unshift({ ...next, what: { kind: "ObjectIds", ids: picked } } as Effect);
      }
      run.memo = { last: moved.length, previous: moved, did: moved.length > 0 };
      break;
    }
    case "ChooseMana": {
      const p = player(run, d.player);
      const syms = (answer.mana ?? "").match(/\{[^}]+\}/g) ?? [];
      const ok =
        syms.length === d.count && syms.every((s) => d.options.includes(s) || d.options.some((o) => o === s));
      if (p && ok) p.manaPool += syms.join("");
      break;
    }
    case "Optional":
      // CR 118.3: an unpayable cost is declined (the engine refuses such a "yes" before it gets here)
      if (answer.yes === true && d.payable !== false) q.unshift(d.effect, ...(d.ifDone ? [d.ifDone] : []));
      else if (d.ifNotDone) q.unshift(d.ifNotDone);
      break;
    case "UnlessPays":
      // CR 118.3: a cost that can't be paid isn't paid (the engine refuses such a "yes" before it gets here)
      if (answer.yes !== true || d.payable === false) q.unshift(d.effect);
      else {
        charge(run, d);
        run.log.push(`${d.player} paid ${d.cost}.`);
      }
      break;
    case "Pay": {
      const paid = answer.yes === true && d.payable !== false;
      if (paid) charge(run, d);
      run.memo = { ...run.memo, did: paid };
      if (paid && d.ifDone) q.unshift(d.ifDone);
      else if (!paid && d.ifNotDone) q.unshift(d.ifNotDone);
      break;
    }
    case "Modal": {
      const modes = [...new Set(answer.modes ?? [])]
        .filter((i) => i >= 0 && i < d.modes.length)
        .sort((a, b) => a - b);
      q.unshift(...modes.map((i) => d.modes[i] as Effect));
      break;
    }
    case "CommanderZone": {
      const o = run.w.objects[d.id];
      if (o && answer.yes === true) move(run, d.id, "command", "commander (CR 903.9b)");
      else if (o) {
        move(run, d.id, d.to, d.to === "hand" ? "bounce" : "library", {
          position: d.position === "bottom" ? "bottom" : "top",
        });
        if (d.to === "library" && d.position === "shuffle") shuffleLibrary(run, o.owner);
      }
      break;
    }
    case "Confirm":
      if (answer.yes === true) q.unshift(d.ifTrue);
      else if (d.otherwise) q.unshift(d.otherwise);
      break;
    case "Manual":
      break;
  }
  return runQueue(run, q);
}

/** CR 514.2: at cleanup, "until end of turn" effects end and damage is removed; regeneration shields expire. */
export function endTurnCleanup(world: EffectWorld): EffectWorld {
  const w = clone(world);
  for (const id of w.battlefield) {
    const o = w.objects[id] as MObject;
    o.damage = 0;
    delete o.deathtouched;
    o.pumps = (o.pumps ?? []).filter((p) => p.duration !== "EndOfTurn");
    o.restrictions = (o.restrictions ?? []).filter((r) => r.duration !== "EndOfTurn");
    delete o.regenerationShields;
    if (o.controlRevertsTo !== undefined) {
      o.controller = o.controlRevertsTo;
      delete o.controlRevertsTo;
    }
  }
  delete w.combatDamagePrevented;
  return w as EffectWorld;
}

/** T-183a: an amount's value now ("enters with a +1/+1 counter on it for each creature card in your graveyard"). */
export function amountValue(world: EffectWorld, amount: Amount, ctx: EffectContext): number {
  return amountOf(newRun(world, ctx, START), amount);
}

/** Whether a condition holds now (null: a Manual condition a person must judge). */
export function conditionHolds(
  world: EffectWorld,
  condition: Condition,
  ctx: EffectContext,
  memo: Memo = START,
): boolean | null {
  return holds(newRun(world, ctx, memo), condition);
}

/**
 * Resolves a parsed ability (CR 608.2). A triggered ability's intervening "if" is checked again first: if it
 * no longer holds, the ability does nothing (CR 603.4); a Manual condition is asked of a person. Static,
 * keyword and replacement abilities have nothing to resolve.
 */
export function resolveAbility(world: EffectWorld, ability: Ability, ctx: EffectContext): EffectResult {
  if (ability.kind === "Triggered" && ability.condition !== undefined) {
    const ok = conditionHolds(world, ability.condition, ctx);
    if (ok === false) {
      return {
        world,
        log: ["The trigger's condition is no longer true; it does nothing (CR 603.4)."],
        events: [],
        actions: [],
        pending: null,
      };
    }
    if (ok === null)
      return applyEffect(
        world,
        { kind: "Conditional", condition: ability.condition, ifTrue: ability.effect },
        ctx,
      );
  }
  if (ability.kind === "Triggered" || ability.kind === "Activated" || ability.kind === "Spell") {
    return applyEffect(world, ability.effect, ctx);
  }
  return { world, log: [], events: [], actions: [], pending: null };
}

/** What the engine knows about an activation attempt. */
export interface ActivationState {
  /** The player could cast a sorcery now: their main phase, empty stack (CR 307.1, 602.5d). */
  readonly sorceryTiming: boolean;
  /** Times this ability of this object was activated this turn (CR 602.5b). */
  readonly activationsThisTurn: number;
}

/**
 * Checks an activated ability's limits ("Activate only as a sorcery", "only once each turn", "only during your
 * turn", "only if …"). allowed is null when a limit is Manual and a person must judge.
 */
export function canActivate(
  world: EffectWorld,
  ability: Ability,
  ctx: EffectContext,
  state: ActivationState,
): { allowed: boolean | null; reasons: string[] } {
  if (ability.kind !== "Activated") return { allowed: false, reasons: ["not an activated ability"] };
  const reasons: string[] = [];
  let unknown = false;
  for (const l of ability.limits) {
    if (l.kind === "SorcerySpeed" && !state.sorceryTiming) reasons.push("only as a sorcery (CR 602.5d)");
    if (l.kind === "OncePerTurn" && state.activationsThisTurn > 0)
      reasons.push("only once each turn (CR 602.5b)");
    if (l.kind === "YourTurnOnly" && world.activePlayer !== ctx.controller)
      reasons.push("only during your turn");
    if (l.kind === "Condition") {
      const ok = conditionHolds(world, l.condition, ctx);
      if (ok === false) reasons.push("its condition is not met");
      if (ok === null) unknown = true;
    }
    if (l.kind === "Manual") unknown = true;
  }
  if (reasons.length > 0) return { allowed: false, reasons };
  return { allowed: unknown ? null : true, reasons };
}
