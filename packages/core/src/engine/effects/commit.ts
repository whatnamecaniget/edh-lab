/**
 * The interpreter's result → the table (T-172). Zone changes become T-141 moves (new ids per CR 400.7), tokens
 * become table tokens (doubled by replacement effects, CR 614.1a), and the rest is diffed: taps, counters,
 * marked damage (as damage counters the engine folds in), attachments, control, life, player counters, mana,
 * library order (scry, shuffles). Durations the table can't hold go to the runtime's data. Then the events that
 * may trigger abilities are fired (enters, leaves with look-back, draws).
 */
import type { CompactCard } from "../../card.ts";
import type * as fx from "../../rules/effects/index.ts";
import * as mana from "../../rules/mana/index.ts";
import type { TableAction, TableCard, TableFace, TableZone } from "../../table/types.ts";
import { cardData, characteristics, liveCharacteristics } from "../cards.ts";
import { attachmentsOf, graveyardLeaves, info, locate, seatName, seatOf } from "../core.ts";
import type { DecisionDraft, EventDraft, RuntimeKit } from "../runtime.ts";
import type { Animation, GameState } from "../types.ts";
import { type ObjectState, readData, turnNumber, writeData } from "./data.ts";
import { counterMod, tokenMod } from "./replacements.ts";

export interface Committed {
  readonly state: GameState;
  /** World id → table id, for every object that exists on the table after the commit. */
  readonly ids: ReadonlyMap<string, number>;
  readonly lines: readonly EventDraft[];
  /** T-183a: prompts of permanents put onto the battlefield (their entering choices, CR 614.12a). */
  readonly decisions: readonly DecisionDraft[];
}

/** A table action as the engine; a refusal (a table cap) skips the action instead of failing the game. */
export function safeTable(kit: RuntimeKit, g: GameState, action: TableAction, actor: number): GameState {
  try {
    return kit.table(g, action, actor);
  } catch {
    return g;
  }
}

const PUBLIC: ReadonlySet<string> = new Set(["battlefield", "graveyard", "exile", "command", "stack"]);

function chainEnd(next: ReadonlyMap<string, string>, id: string): string {
  let at = id;
  for (let i = 0; i < 1000 && next.has(at); i++) at = next.get(at) as string;
  return at;
}

function isCreatureCard(g: GameState, card: TableCard): boolean {
  if (card.faceDown) return true;
  // T-193: an earthbended land dies as a creature (CR 700.4, 603.10a).
  return liveCharacteristics(g, card, info(g, card.id)?.face ?? 0).types.includes("Creature");
}

/** A token's table face; creature and other tokens get card data so the engine reads their characteristics. */
function tokenFace(g: GameState, o: fx.WObject): { face: TableFace; data: CompactCard | null } {
  if (Object.hasOwn(mana.TOKEN_MANA_TEXT, o.name) && !o.types.includes("Creature"))
    return { face: { oracleId: `token:${o.name}`, name: o.name }, data: null };
  const kw = o.keywords.map((k) => k.replace(/^./, (c) => c.toUpperCase()));
  const types = ["Token", ...o.supertypes, ...o.types].join(" ");
  const type = o.subtypes.length > 0 ? `${types} — ${o.subtypes.join(" ")}` : types;
  const oid = `token:${o.name}:${o.power ?? ""}/${o.toughness ?? ""}:${o.colours}:${type}:${kw.join(",")}`;
  const existing = Object.hasOwn(g.cards, oid) ? (g.cards[oid] as CompactCard) : null;
  const data: CompactCard = existing ?? {
    oid,
    name: o.name,
    layout: "token",
    mc: "",
    mv: 0,
    type,
    text: kw.join("\n"),
    ci: o.colours,
    colors: o.colours,
    kw,
    leg: {},
    eur: null,
    img: "",
    set: "",
    ...(o.power !== undefined ? { pow: String(o.power) } : {}),
    ...(o.toughness !== undefined ? { tou: String(o.toughness) } : {}),
  };
  return { face: { oracleId: oid, name: o.name }, data };
}

function where(zone: string, hidden: boolean): string {
  if (hidden) return zone === "hand" ? "a hand" : "a library";
  return zone === "battlefield" ? "the battlefield" : zone === "command" ? "the command zone" : zone;
}

/** Library card ids before → after an action that renumbered libraries (same cards in the same order). */
export function renumbered(before: GameState, after: GameState): Map<number, number> {
  const out = new Map<number, number>();
  before.table.players.forEach((p, i) => {
    const now = after.table.players[i]?.zones.library ?? [];
    if (now.length !== p.zones.library.length) return;
    p.zones.library.forEach((c, k) => {
      const n = (now[k] as TableCard).id;
      if (n !== c.id) out.set(c.id, n);
    });
  });
  return out;
}

/** Writes an interpreter result onto the game. `before` is the world the effect ran on. */
/** The seat a temporarily stolen permanent goes back to after this resolution, as an ObjectState patch. */
function controlNow(
  prev: number | undefined,
  temporary: string | undefined,
  changed: boolean,
  lasting: boolean,
): { controlRevertsTo?: number } {
  // CR 613.7: a later control effect without a duration wins over the earlier "until end of turn" one.
  if (lasting) return {};
  if (!changed) return prev !== undefined ? { controlRevertsTo: prev } : {};
  // A new control change: "until end of turn" keeps (or starts) the way back; a lasting one ends it.
  if (temporary === undefined) return {};
  return { controlRevertsTo: prev ?? seatOf(temporary) };
}

export function commit(
  g0: GameState,
  kit: RuntimeKit,
  before: fx.EffectWorld,
  r: fx.EffectResult,
  actor: number,
  sourceId: string,
  opts: {
    readonly reveal?: boolean;
    /** World ids a control change without a duration reached this resolution (CR 613.7; T-180). */
    readonly lastingControl?: readonly string[];
  } = {},
): Committed {
  let g = g0;
  const final = r.world;
  const lines: EventDraft[] = [];
  const tid = new Map<string, number>();
  // Table cards only: a copy of a spell (T-182b) is a world object known by its stack id ("s3"), with no card.
  for (const id of Object.keys(before.objects)) if (/^\d+$/.test(id)) tid.set(id, Number(id));
  const next = new Map<string, string>();
  for (const e of r.events) if (e.kind === "ZoneChange") next.set(e.id, e.newId);
  const entered: number[] = [];
  const left: {
    card: TableCard;
    newId: number;
    to: string;
    dies: boolean;
    /** T-197: sacrificed by the effect (CR 701.21a). */
    sacrificed: boolean;
    attached: number[];
    animations?: readonly Animation[];
  }[] = [];
  const drawn = new Map<number, number>();
  /** T-182a: discards per player (CR 701.9a), taps (CR 701.26) and counters put (CR 122.6), fired at the end. */
  const discarded = new Map<number, number[]>();
  const tapped: number[] = [];
  const untapped: number[] = [];
  const countersPut: { card: number; counter: string; amount: number; player: number }[] = [];
  /** T-197: cards moved out of a graveyard, as they were there (CR 603.10a). */
  const fromGraveyards: { card: TableCard; from: TableZone; seat: number }[] = [];
  const now = turnNumber(g);
  let tokensMade = 0;
  const grouped = new Set<string>();
  // T-141 moves only cards the actor can see: the owner looks at a library the effect changes (opened and
  // closed within this step, so no view ever shows it). A look renumbers the library: follow it by position.
  const touched = final.players
    .filter((p) => {
      const was = before.players.find((q) => q.id === p.id)?.library ?? [];
      return was.length !== p.library.length || was.some((x, i) => x !== p.library[i]);
    })
    .map((p) => seatOf(p.id));
  const follow = (prev: GameState): void => {
    const moved = renumbered(prev, g);
    if (moved.size === 0) return;
    for (const [k, v] of tid) if (moved.has(v)) tid.set(k, moved.get(v) as number);
  };
  for (const seat of touched) {
    const prev = g;
    g = safeTable(kit, g, { type: "look", player: seat, count: "all" }, seat);
    follow(prev);
  }

  for (const e of r.events) {
    if (e.kind === "ZoneChange") {
      const t = tid.get(e.id);
      if (t === undefined) continue;
      if (e.to === "library") {
        // Put into a library: placed by the library sync below (the table renumbers libraries on insert).
        tid.set(e.newId, t);
        const w = locate(g.table, t);
        // T-197: out of a graveyard (CR 603.10a: as it was there).
        if (w?.zone === "graveyard") fromGraveyards.push({ card: w.card, from: "graveyard", seat: w.seat });
        if (w?.zone === "battlefield") {
          left.push({
            card: w.card,
            newId: -1,
            to: "library",
            dies: false,
            sacrificed: false,
            attached: attachmentsOf(g.table, t),
          });
          g = safeTable(kit, g, { type: "move", cards: [t], to: { zone: "exile" } }, actor);
          // Parked in exile until the sync: keep following it by its new id.
          const parked = g.table.nextId - 1;
          if (!w.card.token) tid.set(e.newId, parked);
          else tid.delete(e.newId);
        }
        continue;
      }
      const w = locate(g.table, t);
      if (!w) continue;
      const to = e.to as TableZone;
      if (w.zone === to) {
        tid.set(e.newId, t);
        continue;
      }
      const endObj = final.objects[chainEnd(next, e.newId)];
      const seat = to === "battlefield" && endObj ? seatOf(endObj.controller) : w.card.owner;
      const nextId = g.table.nextId;
      // CR 603.10a: what was attached to it, read before the move detaches it.
      const attached = w.zone === "battlefield" ? attachmentsOf(g.table, t) : [];
      const after = safeTable(
        kit,
        g,
        { type: "move", cards: [t], to: { zone: to, ...(to === "battlefield" ? { player: seat } : {}) } },
        // T-141 moves only cards the actor can see: a card leaves a hand or library as its owner's (T-182a:
        // Mind Rot's discards were refused as the caster's and the cards silently stayed in hand).
        w.zone === "library" || w.zone === "hand" ? w.seat : actor,
      );
      if (after === g) continue;
      g = after;
      if (w.zone === "graveyard") fromGraveyards.push({ card: w.card, from: "graveyard", seat: w.seat });
      const exists = !(w.card.token && to !== "battlefield");
      if (exists) tid.set(e.newId, nextId);
      else tid.delete(e.newId);
      // CR 701.20a: a revealed card is shown to everyone, so the log names it.
      const revealed = opts.reveal === true && w.zone === "library" && !w.card.faceDown;
      const hidden = !revealed && (w.zone === "hand" || w.zone === "library" || w.card.faceDown);
      const name =
        hidden && !PUBLIC.has(to)
          ? "A card"
          : hidden
            ? (locate(g.table, nextId)?.card.face.name ?? "A card")
            : w.card.face.name;
      if (w.zone === "battlefield") {
        const dies = to === "graveyard" && isCreatureCard(g0, w.card);
        // T-193: Earthbend's delayed trigger looks at the animation it had (CR 701.66a, 603.10a).
        const animations = info(g0, w.card.id)?.animations;
        left.push({
          card: w.card,
          newId: exists ? nextId : -1,
          to,
          dies,
          sacrificed: e.cause === "sacrifice",
          attached,
          ...(animations?.length ? { animations } : {}),
        });
        lines.push({
          kind: dies ? "dies" : "leaves",
          text: dies ? `${name} dies.` : `${name} goes from the battlefield to ${where(to, false)}.`,
          cr: dies ? "700.4" : "400.7",
        });
      } else if (revealed && e.cause !== "draw") {
        lines.push({
          kind: "reveal",
          text: `${seatName(g, w.card.owner)} reveals ${name} and puts it into ${where(to, false)}.`,
          seat: w.card.owner,
          cr: "701.20a",
        });
      } else if (e.cause === "draw" && w.zone === "library") {
        drawn.set(w.card.owner, (drawn.get(w.card.owner) ?? 0) + 1);
      } else if (e.cause === "discard" && w.zone === "hand" && to === "graveyard" && exists) {
        discarded.set(w.card.owner, [...(discarded.get(w.card.owner) ?? []), nextId]);
        lines.push({
          kind: "discard",
          text: `${seatName(g, w.card.owner)} discards ${name === "A card" ? "a card" : name}.`,
          seat: w.card.owner,
          cr: "701.9a",
        });
      } else if (to === "battlefield") {
        lines.push({ kind: "enters", text: `${name} enters the battlefield.`, cr: "400.7" });
      } else if (w.zone === "stack" && to === "graveyard" && e.cause !== "resolve") {
        lines.push({ kind: "countered", text: `${name} is countered.`, cr: "701.6a" });
      } else if (PUBLIC.has(to) || PUBLIC.has(w.zone)) {
        lines.push({
          kind: "move",
          text: `${name} goes from ${where(w.zone, hidden)} to ${where(to, false)}.`,
          cr: "400.7",
        });
      }
      if (to === "battlefield" && exists) entered.push(nextId);
      continue;
    }
    if (e.kind === "Created") {
      const o = final.objects[chainEnd(next, e.id)] ?? final.objects[e.id];
      if (!o) continue;
      // One creating event (CR 614.1a: "plus one" counts per event): the run of tokens made alike in a row.
      if (grouped.has(e.id)) continue;
      const group = [e.id];
      for (const x of r.events.slice(r.events.indexOf(e) + 1)) {
        if (x.kind !== "Created") break;
        const y = final.objects[chainEnd(next, x.id)] ?? final.objects[x.id];
        if (!y || y.controller !== o.controller || y.name !== o.name) break;
        group.push(x.id);
      }
      for (const id of group) grouped.add(id);
      const seat = seatOf(o.controller);
      const { factor, plus } = tokenMod(g, seat);
      const count = group.length * factor + plus;
      const made = tokenFace(g, o);
      if (made.data && !Object.hasOwn(g.cards, made.data.oid))
        g = { ...g, cards: { ...g.cards, [made.data.oid]: made.data } };
      for (let k = 0; k < count; k++) {
        const nextId = g.table.nextId;
        const after = safeTable(
          kit,
          g,
          { type: "token", face: made.face, player: seat, ...(o.tapped ? { tapped: true } : {}) },
          seat,
        );
        if (after === g) break;
        g = after;
        const wid = group[k];
        if (wid !== undefined && k < group.length) tid.set(wid, nextId);
        entered.push(nextId);
        tokensMade++;
      }
    }
  }
  if (tokensMade > 0) lines.push({ kind: "token", text: `${tokensMade} token(s) created.`, cr: "111.1" });

  // Library order (scry, surveil, search and shuffles, cards put on top or bottom).
  for (const p of final.players) {
    const seat = seatOf(p.id);
    const desired = p.library.map((id) => tid.get(id));
    if (desired.some((x) => x === undefined)) continue;
    const ids = desired as number[];
    const current = g.table.players[seat]?.zones.library.map((c) => c.id) ?? [];
    const same = ids.length === current.length && ids.every((x, i) => x === current[i]);
    if (!same) {
      for (let i = 0; i < ids.length; i += 150)
        g = safeTable(
          kit,
          g,
          { type: "move", cards: ids.slice(i, i + 150), to: { zone: "library", player: seat, at: i } },
          seat,
        );
    }
    const lib = g.table.players[seat]?.zones.library ?? [];
    if (lib.length === p.library.length)
      p.library.forEach((id, i) => {
        tid.set(id, (lib[i] as TableCard).id);
      });
  }

  for (const seat of touched) {
    const prev = g;
    g = safeTable(kit, g, { type: "look", player: seat, count: 0 }, seat);
    follow(prev);
  }

  // Permanents: taps, counters, damage, attachments, control; durations into the runtime's data.
  const rt = readData(g);
  const objects: Record<string, ObjectState> = { ...rt.objects };
  for (const id of final.battlefield) {
    const o = final.objects[id];
    const t = tid.get(id);
    if (!o || t === undefined) continue;
    const w = locate(g.table, t);
    if (w?.zone !== "battlefield") continue;
    const card = w.card;
    if (o.tapped !== card.tapped) {
      const was = g;
      g = safeTable(kit, g, { type: "tap", cards: [t], tapped: o.tapped }, actor);
      // CR 603.2e: a permanent put onto the battlefield tapped doesn't "become tapped".
      if (g !== was && !entered.includes(t)) (o.tapped ? tapped : untapped).push(t);
    }
    const kinds = new Set([...Object.keys(o.counters), ...Object.keys(card.counters)]);
    for (const k of kinds) {
      if (k === "damage" || k === "deathtouch") continue;
      let delta = (o.counters[k] ?? 0) - (card.counters[k] ?? 0);
      if (delta > 0) {
        const f = counterMod(g, before, o, k);
        delta = delta * f.factor + f.plus;
      }
      if (delta !== 0) {
        const was = g;
        g = safeTable(kit, g, { type: "counter", target: { card: t }, kind: k, delta }, actor);
        // T-197: the effect's controller puts them (CR 122.6).
        if (delta > 0 && g !== was) countersPut.push({ card: t, counter: k, amount: delta, player: actor });
      }
    }
    const sameObject = before.objects[id] !== undefined;
    const marked = sameObject ? (info(g, t)?.damage ?? 0) : 0;
    if (o.damage > marked)
      g = safeTable(
        kit,
        g,
        { type: "counter", target: { card: t }, kind: "damage", delta: o.damage - marked },
        actor,
      );
    if (o.deathtouched && !(sameObject && info(g, t)?.deathtouched))
      g = safeTable(kit, g, { type: "counter", target: { card: t }, kind: "deathtouch", delta: 1 }, actor);
    const host = o.attachedTo !== undefined ? (tid.get(o.attachedTo) ?? null) : null;
    if (host !== card.attachedTo && (host === null || locate(g.table, host)?.zone === "battlefield"))
      g = safeTable(kit, g, { type: "attach", card: t, to: host }, actor);
    if (seatOf(o.controller) !== card.controller)
      g = safeTable(
        kit,
        g,
        { type: "move", cards: [t], to: { zone: "battlefield", player: seatOf(o.controller) } },
        actor,
      );
    const prev = objects[String(t)] ?? {};
    // The world already held this object's pumps and restrictions (effects/world.ts): only the ones this
    // resolution added are new; appending the whole list again doubled every pump on each resolution.
    const had = sameObject ? before.objects[id] : undefined;
    const added = <T>(list: readonly T[] | undefined, old: readonly T[] | undefined): T[] =>
      (list ?? []).slice(old?.length ?? 0);
    const live = <T extends { duration: fx.Duration; turn: number }>(list: readonly T[] | undefined): T[] =>
      (list ?? []).filter((x) => x.duration !== "EndOfTurn" || x.turn === now);
    const pumps = [...live(prev.pumps), ...added(o.pumps, had?.pumps).map((x) => ({ ...x, turn: now }))];
    const restrictions = [
      ...live(prev.restrictions),
      ...added(o.restrictions, had?.restrictions).map((x) => ({ ...x, turn: now })),
    ];
    const goadedBy = [...new Set([...(prev.goadedBy ?? []), ...(o.goadedBy ?? [])])];
    const st: ObjectState = {
      ...(pumps.length > 0 ? { pumps } : {}),
      ...(restrictions.length > 0 ? { restrictions } : {}),
      ...(goadedBy.length > 0 ? { goadedBy } : {}),
      ...(o.regenerationShields ? { regenerationShields: o.regenerationShields, shieldTurn: now } : {}),
      ...(prev.classLevel !== undefined ? { classLevel: prev.classLevel } : {}),
      // CR 514.2, 613.7: control gained until end of turn goes back in cleanup (runtime endOfTurn) to the
      // controller before the first such change; a later control change without a duration replaces it.
      ...controlNow(
        prev.controlRevertsTo,
        o.controlRevertsTo,
        seatOf(o.controller) !== card.controller,
        (opts.lastingControl ?? []).includes(id),
      ),
    };
    if (Object.keys(st).length > 0) objects[String(t)] = st;
    else delete objects[String(t)];
  }
  // Only permanents still on the battlefield keep durations (CR 400.7).
  const onField = new Set(g.table.players.flatMap((p) => p.zones.battlefield.map((c) => String(c.id))));
  for (const k of Object.keys(objects)) if (!onField.has(k)) delete objects[k];

  // Players: life, counters, empty-library draws, mana.
  let pools = g.pools;
  const lifeChanges: [number, number][] = [];
  for (const p of final.players) {
    const seat = seatOf(p.id);
    const tp = g.table.players[seat];
    if (!tp || g.left[seat]) continue;
    const delta = p.life - tp.life;
    if (delta !== 0) {
      lifeChanges.push([seat, delta]);
      g = safeTable(kit, g, { type: "life", player: seat, delta }, actor);
      lines.push({
        kind: "life",
        text: `${seatName(g, seat)} ${delta > 0 ? "gains" : "loses"} ${Math.abs(delta)} life.`,
        seat,
        cr: delta > 0 ? "119.3" : "119.3",
      });
    }
    for (const k of new Set([...Object.keys(p.counters), ...Object.keys(tp.counters)])) {
      const d = (p.counters[k] ?? 0) - (tp.counters[k] ?? 0);
      if (d !== 0)
        g = safeTable(kit, g, { type: "counter", target: { player: seat }, kind: k, delta: d }, actor);
    }
    if (p.drewFromEmpty && !tp.drewFromEmpty && tp.zones.library.length === 0)
      g = safeTable(kit, g, { type: "draw", player: seat, count: 1 }, seat);
    const syms = p.manaPool.match(/\{[WUBRGC]\}/g) ?? [];
    if (syms.length > 0) {
      const units = syms.map((s) => ({ type: s[1] as mana.ManaType, source: sourceId }));
      pools = pools.map((pool, i) => (i === seat ? mana.addMana(pool, units) : pool));
      lines.push({ kind: "mana", text: `${seatName(g, seat)} adds ${syms.join("")}.`, seat, cr: "106.4" });
    }
    const n = drawn.get(seat) ?? 0;
    if (n > 0)
      lines.push({
        kind: "draw",
        text: `${seatName(g, seat)} draws ${n === 1 ? "a card" : `${n} cards`}.`,
        seat,
        cr: "121.1",
      });
  }
  g = { ...g, pools };
  g = writeData(g, {
    ...readData(g),
    objects,
    ...(final.monarch !== undefined ? { monarch: final.monarch } : {}),
    // CR 615.1: "prevent all combat damage that would be dealt this turn" (Fog) reaches combat via the mods.
    ...(final.combatDamagePrevented ? { combatPrevented: now } : {}),
  });

  // CR 603.2: what happened may trigger abilities (leaving ones look back in time, CR 603.10a).
  const batch = left.map((l) => l.card);
  for (const l of left)
    g = kit.fire(g, {
      kind: "leaves",
      card: l.newId,
      controller: l.card.controller,
      oracleId: l.card.face.oracleId,
      to: l.to,
      dies: l.dies,
      sacrificed: l.sacrificed,
      lki: l.card,
      batch,
      attached: l.attached,
      ...(l.animations ? { animations: l.animations } : {}),
    });
  // T-183a, CR 614.12: a permanent put onto the battlefield gets its own entering replacements first ("enters
  // tapped unless …"; a shockland fetched asks for 2 life), so "enters tapped" triggers see the result. The ones
  // put onto the battlefield together don't see each other ("two or fewer other lands", CR 614.12).
  const decisions: DecisionDraft[] = [];
  for (const id of entered) {
    const w = locate(g.table, id);
    if (w?.zone !== "battlefield") continue;
    const e = kit.entering(g, id, w.card.controller, entered);
    g = e.state;
    decisions.push(...e.decisions);
    if (e.held) continue;
    const land = characteristics(cardData(g, w.card), w.card, 0).types.includes("Land");
    g = kit.fire(g, { kind: "enters", card: id, controller: w.card.controller, land });
  }
  for (const [seat, count] of drawn) g = kit.fire(g, { kind: "draw", player: seat, count });
  for (const [seat, delta] of lifeChanges) g = kit.fire(g, { kind: "life", player: seat, delta });
  for (const [seat, cards] of discarded) g = kit.fire(g, { kind: "discard", player: seat, cards });
  if (tapped.length > 0) g = kit.fire(g, { kind: "tap", cards: tapped, tapped: true });
  if (untapped.length > 0) g = kit.fire(g, { kind: "tap", cards: untapped, tapped: false });
  for (const x of countersPut) g = kit.fire(g, { kind: "counters", ...x });
  // T-197: "whenever one or more cards leave your graveyard" (CR 603.2): one event per graveyard.
  for (const e of graveyardLeaves(fromGraveyards, "exile")) g = kit.fire(g, e);
  return { state: g, ids: tid, lines, decisions };
}
