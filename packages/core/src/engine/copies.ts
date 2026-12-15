/**
 * Copies of spells (CR 707.10; T-182b): a copy goes on the stack with every choice made for the original (modes,
 * targets, X, kicker, the alternative cost); it has no card of its own (StackDetail.card is the copied spell's card,
 * read for its characteristics) and ceases to exist when it leaves the stack (707.10a). "You may choose new
 * targets for the copy" (707.10c) is a `triggerTargets` decision marked `copy`, where the current targets may be
 * kept even if they are illegal.
 */
import * as turn from "../rules/turn/index.ts";
import { wardCheck } from "./actions.ts";
import { type Ctx, emit, isLiving, pid, seatName, set, turnState } from "./core.ts";
import { runTurn } from "./flow.ts";
import type { DecisionDraft } from "./runtime.ts";
import { sourceFor, specHints, specsOf, targetCtx, toTurnRef } from "./targets.ts";
import type { StackDetail } from "./types.ts";

/** The name of the spell a copy copies ("Lightning Bolt" for "Copy of Lightning Bolt"). */
export function copiedName(d: StackDetail): string {
  return d.copy ? d.name.replace(/^Copy of /, "") : d.name;
}

/**
 * CR 707.10: puts a copy of the spell `of` on the stack under `controller`. Only instant and sorcery spells
 * (a copy of a permanent spell becomes a token, CR 707.10f: left to the players). Returns the new-targets decision
 * to ask (CR 707.10c), or null. Allowed while something resolves (a copy effect) or nothing is awaited.
 */
export function copySpell(
  c: Ctx,
  of: StackDetail,
  controller: number,
  opts: { readonly newTargets: boolean; readonly colours?: string },
): { readonly id: string; readonly ask: DecisionDraft | null } | null {
  if (of.kind !== "spell" || of.effect === "permanent" || !isLiving(c.g, controller)) return null;
  const base = copiedName(of);
  const before = new Set(turnState(c).stack.map((o) => o.id));
  runTurn(c, (t) =>
    turn.putOnStack(t, {
      kind: "spell",
      controller: pid(controller),
      owner: pid(controller),
      source: String(of.card),
      name: `Copy of ${base}`,
      ...(of.oracleId ? { oracleId: of.oracleId } : {}),
      targets: Object.values(of.targets).flat().map(toTurnRef),
      copy: true,
    }),
  );
  const sid = turnState(c).stack.find((o) => !before.has(o.id))?.id;
  if (!sid) return null;
  const specs = of.specs ?? specsOf(c.g, of);
  const { payment: _p, override: _o, data: _d, ...rest } = of;
  const d: StackDetail = {
    ...rest,
    id: sid,
    controller,
    name: `Copy of ${base}`,
    from: "other",
    commander: false,
    copy: true,
    specs,
    ...(opts.colours !== undefined ? { colours: opts.colours } : {}),
  };
  set(c, { stack: { ...c.g.stack, [sid]: d } });
  emit(c, "copy", `${seatName(c.g, controller)} puts a copy of ${base} on the stack.`, {
    seat: controller,
    cr: "707.10",
  });
  if (opts.newTargets && specs.length > 0) {
    const source = sourceFor(c.g, {
      controller,
      card: of.card,
      kind: "spell",
      face: of.face,
      stackId: sid,
      ...(opts.colours !== undefined ? { colours: opts.colours } : {}),
    });
    return {
      id: sid,
      ask: {
        kind: "triggerTargets",
        seat: controller,
        cr: "707.10c",
        title: `New targets for the copy of ${base}? (or keep them)`,
        stack: sid,
        specs: specHints(c.g, specs, targetCtx(c.g, source, { x: of.x, kicked: of.kicked }), controller),
        copy: true,
        current: of.targets,
      },
    };
  }
  wardCheck(c, d, specs);
  return { id: sid, ask: null };
}
