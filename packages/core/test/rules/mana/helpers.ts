/**
 * Test helpers for the payment solver: sources from real cards, an independent checker that replays a payment
 * plan step by step, and a brute-force oracle that tries every activation order and every mana choice.
 */
import {
  type Cost,
  coloursMask,
  type ManaAbility,
  type ManaSourceState,
  type ManaType,
  manaSourceState,
  type PaymentPlan,
  type PayOptions,
  parseManaSource,
  resolveX,
  tokenManaSource,
} from "../../../src/rules/mana/index.ts";
import { MANA } from "../../../src/sim/types.ts";
import { REAL } from "./fixtures.ts";

const TYPES: readonly ManaType[] = ["W", "U", "B", "R", "G", "C"];
const typesOf = (mask: number): ManaType[] => TYPES.filter((t) => mask & MANA[t]);

/** A source from a real card (or a predefined token) by name; id defaults to the name. */
export function src(
  name: string,
  state: Omit<ManaSourceState, "id" | "abilities" | "snow" | "damageWhenTapped"> & { id?: string } = {},
): ManaSourceState {
  const card = REAL[name];
  const profile = card ? parseManaSource(card) : tokenManaSource(name);
  if (!card && profile.abilities.length === 0) throw new Error(`no source ${name}`);
  const { id, ...rest } = state;
  return manaSourceState(id ?? name, profile, rest);
}

/** Sources from names; repeated names get ids "Forest", "Forest#2" … */
export function board(...names: string[]): ManaSourceState[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return src(n, { id: k === 1 ? n : `${n}#${k}` });
  });
}

/** Demands of a cost under announced choices: masks, with snow; 127 = generic. */
function demandsOf(
  cost: Cost,
  phyrexian: readonly string[],
  twoBrid: readonly string[],
): { mask: number; snow: boolean }[] {
  const req = resolveX(cost);
  const out: { mask: number; snow: boolean }[] = [];
  for (const m of req.pips) out.push({ mask: m, snow: false });
  for (let i = 0; i < req.colourless; i++) out.push({ mask: MANA.C, snow: false });
  let generic = req.generic;
  req.twoBrid.forEach((m, j) => {
    if (twoBrid[j] === "colour") out.push({ mask: m, snow: false });
    else generic += 2;
  });
  req.phyrexian.forEach((m, j) => {
    if (phyrexian[j] === "mana") out.push({ mask: m, snow: false });
  });
  for (let i = 0; i < req.snow; i++) out.push({ mask: 63, snow: true });
  for (let i = 0; i < generic; i++) out.push({ mask: 127, snow: false });
  return out;
}

/** Perfect matching of demands onto items (each item: mask it can pay, snow). */
function perfect(
  demands: readonly { mask: number; snow: boolean }[],
  items: readonly { mask: number; snow: boolean }[],
): boolean {
  if (demands.length !== items.length) return false;
  return coversAll(demands, items);
}

/** Every demand gets its own item (items may be left over). */
function coversAll(
  demands: readonly { mask: number; snow: boolean }[],
  items: readonly { mask: number; snow: boolean }[],
): boolean {
  const owner = new Array<number>(items.length).fill(-1);
  const tryD = (d: number, seen: boolean[]): boolean => {
    const dem = demands[d] as { mask: number; snow: boolean };
    for (let i = 0; i < items.length; i++) {
      const it = items[i] as { mask: number; snow: boolean };
      if (seen[i] || (it.mask & dem.mask) === 0 || (dem.snow && !it.snow)) continue;
      seen[i] = true;
      if ((owner[i] ?? -1) < 0 || tryD(owner[i] ?? 0, seen)) {
        owner[i] = d;
        return true;
      }
    }
    return false;
  };
  for (let d = 0; d < demands.length; d++)
    if (!tryD(d, new Array<boolean>(items.length).fill(false))) return false;
  return true;
}

/** Ways an ability's mana can come out: lists of types. */
function productions(a: ManaAbility, s: ManaSourceState, opts: PayOptions): ManaType[][] {
  const p = a.produces;
  const product = (masks: readonly number[]): ManaType[][] =>
    masks.reduce<ManaType[][]>((acc, m) => acc.flatMap((xs) => typesOf(m).map((t) => [...xs, t])), [[]]);
  switch (p.kind) {
    case "fixed":
      return product(p.units);
    case "options":
      return p.options.flatMap(product);
    case "oneType":
      return typesOf(p.mask).map((t) => Array<ManaType>(p.amount).fill(t));
    case "identity":
      return opts.commanderIdentity ? product(Array(p.amount).fill(coloursMask(opts.commanderIdentity))) : [];
    case "landTypes": {
      const m = p.whose === "you" ? opts.ownLandTypes : opts.opponentLandTypes;
      return m === undefined ? [] : product([p.coloursOnly ? m & 31 : m & 63]);
    }
    case "chosenColour": {
      const m = (s.chosenColour ? MANA[s.chosenColour] : 0) | (p.plus ?? 0);
      return m ? product(Array(p.amount).fill(m)) : [];
    }
  }
}

function usable(a: ManaAbility, s: ManaSourceState, opts: PayOptions): boolean {
  if (a.zone !== "battlefield" || a.otherCosts || a.condition || a.restriction) return false;
  if ((a.tap || a.untap) && s.sick) return false;
  if (a.tap && s.tapped) return false;
  if (a.sacrificeSelf && opts.allowSacrifice === false) return false;
  if (a.removeCounters && (s.counters?.[a.removeCounters.counter] ?? 0) < a.removeCounters.count)
    return false;
  return !(opts.exclude ?? []).includes(s.id);
}

interface Unit {
  type: ManaType;
  snow: boolean;
}

/**
 * Brute force: activate any subset of abilities in any order, every mana choice, then check whether the pool
 * pays the cost under some announced choice. Small boards only.
 */
export function oracleCanPay(cost: Cost, sources: readonly ManaSourceState[], opts: PayOptions): boolean {
  if (cost.unpayable) return false;
  const life = opts.life ?? Number.POSITIVE_INFINITY;
  const req = resolveX(cost);
  const actionLife = cost.additional.reduce((s, a) => s + (a.kind === "payLife" ? a.amount : 0), 0);
  const t = req.twoBrid.length;
  const p = req.phyrexian.length;
  const choiceList: { phy: string[]; two: string[]; life: number }[] = [];
  for (let bits = 0; bits < 1 << (t + p); bits++) {
    const two = req.twoBrid.map((_, j) => (bits & (1 << j) ? "colour" : "generic"));
    const phy = req.phyrexian.map((_, j) => (bits & (1 << (t + j)) ? "mana" : "life"));
    choiceList.push({ phy, two, life: actionLife + 2 * phy.filter((x) => x === "life").length });
  }
  const pays = (pool: readonly Unit[], lifeSpent: number): boolean =>
    choiceList.some(
      (c) =>
        lifeSpent + c.life <= life &&
        coversAll(
          demandsOf(cost, c.phy, c.two),
          pool.map((u) => ({ mask: MANA[u.type], snow: u.snow })),
        ),
    );
  const start: Unit[] = (opts.pool?.units ?? [])
    .filter((u) => !u.restriction)
    .map((u) => ({ type: u.type, snow: u.snow === true }));
  const seen = new Set<string>();
  const key = (used: number, pool: readonly Unit[], l: number): string =>
    `${used}|${l}|${pool
      .map((u) => u.type + (u.snow ? "s" : ""))
      .sort()
      .join("")}`;
  const dfs = (used: number, pool: Unit[], lifeSpent: number): boolean => {
    const k = key(used, pool, lifeSpent);
    if (seen.has(k)) return false;
    seen.add(k);
    if (pays(pool, lifeSpent)) return true;
    for (let i = 0; i < sources.length; i++) {
      if (used & (1 << i)) continue;
      const s = sources[i] as ManaSourceState;
      for (const a of s.abilities) {
        if (!usable(a, s, opts)) continue;
        const l = lifeSpent + (a.life ?? 0);
        if (l > life) continue;
        const outs = productions(a, s, opts);
        if (outs.length === 0) continue;
        const costMasks = a.manaCost
          ? [
              ...a.manaCost.pips,
              ...Array(a.manaCost.colourless).fill(MANA.C),
              ...Array(a.manaCost.generic).fill(63),
            ]
          : [];
        // Every way to pay the ability's cost from the pool.
        const payWays: number[][] = [];
        const pick = (d: number, chosen: number[]): void => {
          if (d === costMasks.length) {
            payWays.push([...chosen]);
            return;
          }
          for (let u = 0; u < pool.length; u++) {
            if (chosen.includes(u) || !(MANA[(pool[u] as Unit).type] & (costMasks[d] as number))) continue;
            chosen.push(u);
            pick(d + 1, chosen);
            chosen.pop();
          }
        };
        pick(0, []);
        for (const way of payWays) {
          const rest = pool.filter((_, u) => !way.includes(u));
          for (const out of outs) {
            const next = [...rest, ...out.map((t) => ({ type: t, snow: s.snow === true }))];
            if (dfs(used | (1 << i), next, l)) return true;
          }
        }
      }
    }
    return false;
  };
  return dfs(0, start, 0);
}

/**
 * Replays a plan: activations in order (each cost paid from mana already there), then the spend, then checks
 * the spend pays the cost exactly under the announced choices and the pool left matches. Returns problems.
 */
export function checkPlan(
  cost: Cost,
  sources: readonly ManaSourceState[],
  opts: PayOptions,
  plan: PaymentPlan,
): string[] {
  const errors: string[] = [];
  const byId = new Map(sources.map((s) => [s.id, s]));
  type Avail = { type: ManaType; from: string; poolIndex?: number; snow: boolean };
  const avail: Avail[] = (opts.pool?.units ?? []).map((u, i) => ({
    type: u.type,
    from: "pool",
    poolIndex: i,
    snow: u.snow === true,
  }));
  const take = (sm: { type: ManaType; from: string; poolIndex?: number }): Avail | null => {
    const i = avail.findIndex(
      (a) => a.type === sm.type && a.from === sm.from && (sm.from !== "pool" || a.poolIndex === sm.poolIndex),
    );
    if (i < 0) {
      errors.push(`mana not available: ${JSON.stringify(sm)}`);
      return null;
    }
    return avail.splice(i, 1)[0] ?? null;
  };
  const usedSources = new Set<string>();
  let life = 0;
  for (const act of plan.activations) {
    const s = byId.get(act.source);
    const a = s?.abilities[act.ability];
    if (!s || !a) {
      errors.push(`unknown activation ${act.source}/${act.ability}`);
      continue;
    }
    if (usedSources.has(s.id)) errors.push(`${s.id} used twice`);
    usedSources.add(s.id);
    if (!usable(a, s, { ...opts, exclude: [] }) && !a.restriction && !a.condition)
      errors.push(`${s.id} not usable`);
    const paid = (act.paidWith ?? []).map(take).filter((x): x is Avail => x !== null);
    if (a.manaCost) {
      const d = [
        ...a.manaCost.pips.map((m) => ({ mask: m, snow: false })),
        ...Array.from({ length: a.manaCost.colourless }, () => ({ mask: MANA.C, snow: false })),
        ...Array.from({ length: a.manaCost.generic }, () => ({ mask: 63, snow: false })),
      ];
      if (
        !perfect(
          d,
          paid.map((x) => ({ mask: MANA[x.type], snow: x.snow })),
        )
      )
        errors.push(`${s.id} cost not paid`);
    } else if (paid.length > 0) errors.push(`${s.id} paid without a cost`);
    const ways = productions(a, s, opts).map((w) => [...w].sort().join(""));
    if (!ways.includes([...act.produced].sort().join("")))
      errors.push(`${s.id} produced ${act.produced.join("")}`);
    for (const t of act.produced) avail.push({ type: t, from: s.id, snow: s.snow === true });
    life += a.life ?? 0;
  }
  const spentItems: { mask: number; snow: boolean }[] = plan.spent
    .map(take)
    .filter((x): x is Avail => x !== null)
    .map((x) => ({ mask: MANA[x.type], snow: x.snow }));
  for (const c of plan.convoked) {
    const creature = opts.convoke?.find((x) => x.id === c.id);
    if (!creature) errors.push(`convoked unknown ${c.id}`);
    spentItems.push({ mask: c.type ? MANA[c.type] : 64, snow: false });
  }
  for (const _ of plan.improvised) spentItems.push({ mask: 64, snow: false });
  for (let i = 0; i < plan.delved; i++) spentItems.push({ mask: 64, snow: false });
  if (!perfect(demandsOf(cost, plan.phyrexian, plan.twoBrid), spentItems))
    errors.push("spend does not pay the cost exactly");
  life += 2 * plan.phyrexian.filter((x) => x === "life").length;
  life += cost.additional.reduce((s, a) => s + (a.kind === "payLife" ? a.amount : 0), 0);
  if (life !== plan.life) errors.push(`life ${plan.life}, replay ${life}`);
  if (opts.life !== undefined && life > opts.life) errors.push("paid more life than the player has");
  const left = avail
    .map((a) => a.type)
    .sort()
    .join("");
  const planPool = plan.pool.units
    .map((u) => u.type)
    .sort()
    .join("");
  if (left !== planPool) errors.push(`pool left ${left}, plan says ${planPool}`);
  return errors;
}
