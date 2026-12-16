/**
 * T-195 review 2: the unparsed-condition reader (engine/effects/unparsed.ts) against the T-196a trigger oracle,
 * an independent reader written from the Comprehensive Rules (packages/core/src/audit/oracle.ts). For every
 * trigger condition the parser leaves unreadable (Manual) in the data branch's cards and every kind of event the
 * engine raises (each relation of the source's controller to the event's player, object and active player), a
 * "can't happen" from manualPossible must never meet a "fires" from the oracle (CR 603.2: a trigger silenced
 * that did trigger). Skipped unless EDH_DATA_DIR holds cards.v2.json.gz (git show origin/data:cards.v2.json.gz)
 * and the oracle exists (it lands with T-196a). EDH_REPORT=<file> writes the counts and every disagreement.
 *   EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/engine/effects/unparsed-oracle
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { decodeCards } from "../../../src/card-wire.ts";
import type { EventFacts, EventObject, EventShape } from "../../../src/engine/effects/unparsed.ts";
import { manualMatch, manualPossible, selfReferences } from "../../../src/engine/effects/unparsed.ts";
import * as fx from "../../../src/rules/effects/index.ts";

const ORACLE = "../../../src/audit/oracle.ts";
const dir = process.env.EDH_DATA_DIR;
const cardsPath = dir ? join(dir, "cards.v2.json.gz") : "";
const ready =
  existsSync(fileURLToPath(new URL(ORACLE, import.meta.url))) && dir !== undefined && existsSync(cardsPath);

type Verdict = "fires" | "silent" | "unknown";
interface OObject {
  readonly controller: number;
  readonly isSource: boolean;
  readonly hostsSource: boolean;
  readonly types: readonly string[];
  readonly token: boolean;
}
type OEvent =
  | { readonly kind: "enters"; readonly object: OObject; readonly played?: boolean }
  | {
      readonly kind: "leaves";
      readonly object: OObject;
      readonly to: "graveyard" | "exile";
      readonly sacrificed?: boolean;
    }
  | { readonly kind: "attacks"; readonly object: OObject; readonly defender: number; readonly first: boolean }
  | { readonly kind: "blocks"; readonly object: OObject }
  | {
      readonly kind: "damage";
      readonly object: OObject;
      readonly combat: boolean;
      readonly toPlayer: number | null;
      readonly toTypes?: readonly string[];
    }
  | { readonly kind: "cast"; readonly object: OObject; readonly player: number }
  | { readonly kind: "draw"; readonly player: number; readonly drawStep?: boolean }
  | { readonly kind: "gainLife" | "loseLife" | "discard" | "search"; readonly player: number }
  | { readonly kind: "step"; readonly step: "upkeep" | "draw" | "combat" | "end" }
  | { readonly kind: "tappedForMana" | "tapped" | "untapped"; readonly object: OObject };
interface OScenario {
  readonly controller: number;
  readonly active: number;
  readonly event: OEvent;
}
interface OAbility {
  readonly condition: string;
  readonly alternatives: readonly unknown[] | null;
}
interface Oracle {
  readTriggers(card: { name: string; type: string; text: string }): OAbility[];
  verdict(ability: OAbility, s: OScenario): Verdict;
  typeWords(typeLine: string): string[];
}

const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9~]/g, "");

/** One event both ways: as the oracle sees it and as facts for the trigger controller (seat 0). */
interface Case {
  readonly name: string;
  readonly scenario: OScenario;
  readonly facts: EventFacts;
}

function cases(selfTypes: readonly string[]): Case[] {
  const out: Case[] = [];
  const objects: { readonly name: string; readonly o: OObject }[] = [];
  for (const controller of [0, 1])
    for (const [kind, types] of [
      ["creature", ["creature", "human"]],
      ["land", ["basic", "land", "forest"]],
      ["artifact", ["artifact"]],
      ["enchantment", ["enchantment"]],
    ] as const) {
      objects.push({
        name: `${kind} of seat ${controller}`,
        o: { controller, isSource: false, hostsSource: false, types, token: false },
      });
    }
  objects.push({
    name: "creature token of seat 1",
    o: { controller: 1, isSource: false, hostsSource: false, types: ["creature", "human"], token: true },
  });
  objects.push({
    name: "the host of the source (seat 1)",
    o: { controller: 1, isSource: false, hostsSource: true, types: ["creature", "human"], token: false },
  });
  objects.push({
    name: "the host of the source (seat 0)",
    o: { controller: 0, isSource: false, hostsSource: true, types: ["creature", "human"], token: false },
  });
  objects.push({
    name: "the source",
    o: { controller: 0, isSource: true, hostsSource: false, types: selfTypes, token: false },
  });
  const facts = (event: EventShape, actor: number | null, o: OObject | null, active: number): EventFacts => ({
    event,
    actorIsYou: actor === null ? null : actor === 0,
    object:
      o === null
        ? null
        : ({
            yours: o.controller === 0,
            isSource: o.isSource,
            hostsSource: o.hostsSource,
            tapped: false,
            counters: false,
            types: o.types,
          } satisfies EventObject),
    yourTurn: active === 0,
  });
  const add = (name: string, active: number, event: OEvent, f: EventFacts) =>
    out.push({
      name: `${name}, active seat ${active}`,
      scenario: { controller: 0, active, event },
      facts: f,
    });
  const creature = (o: OObject) => o.types.includes("creature");
  for (const active of [0, 1]) {
    for (const { name, o } of objects) {
      add(
        `${name} enters`,
        active,
        { kind: "enters", object: o },
        facts({ kind: "enters" }, o.controller, o, active),
      );
      if (o.types.includes("land") && !o.isSource && o.controller === active)
        add(
          `${name} is played`,
          active,
          { kind: "enters", object: o, played: true },
          facts({ kind: "enters" }, o.controller, o, active),
        );
      for (const to of ["graveyard", "exile"] as const) {
        const dies = to === "graveyard" && creature(o);
        add(
          `${name} goes to ${to}`,
          active,
          { kind: "leaves", object: o, to },
          facts({ kind: "leaves", dies }, o.controller, o, active),
        );
        if (to === "graveyard")
          add(
            `${name} is sacrificed`,
            active,
            { kind: "leaves", object: o, to, sacrificed: true },
            facts({ kind: "leaves", dies }, o.controller, o, active),
          );
      }
      if (creature(o) && o.controller === active) {
        for (const defender of [0, 1, 2].filter((p) => p !== o.controller)) {
          add(
            `${name} attacks seat ${defender}`,
            active,
            { kind: "attacks", object: o, defender, first: true },
            facts({ kind: "attacks" }, o.controller, o, active),
          );
          add(
            `${name} deals combat damage to seat ${defender}`,
            active,
            { kind: "damage", object: o, combat: true, toPlayer: defender },
            facts({ kind: "combatDamage" }, null, o, active),
          );
        }
        add(
          `${name} deals combat damage to a creature`,
          active,
          { kind: "damage", object: o, combat: true, toPlayer: null, toTypes: ["creature"] },
          facts({ kind: "combatDamage" }, null, o, active),
        );
      }
      if (creature(o) && o.controller !== active)
        add(
          `${name} blocks`,
          active,
          { kind: "blocks", object: o },
          facts({ kind: "blocks" }, null, null, active),
        );
      if (o.types.includes("land") || creature(o))
        add(
          `${name} is tapped for mana`,
          active,
          { kind: "tappedForMana", object: o },
          facts({ kind: "tappedForMana" }, o.controller, o, active),
        );
      add(
        `${name} becomes tapped`,
        active,
        { kind: "tapped", object: o },
        facts({ kind: "tap", tapped: true }, null, null, active),
      );
    }
    for (const player of [0, 1]) {
      for (const [spell, types] of [
        ["an instant", ["instant"]],
        ["a creature spell", ["creature", "human"]],
      ] as const)
        add(
          `seat ${player} casts ${spell}`,
          active,
          {
            kind: "cast",
            player,
            object: { controller: player, isSource: false, hostsSource: false, types, token: false },
          },
          facts({ kind: "cast" }, player, null, active),
        );
      add(
        `seat ${player} draws`,
        active,
        { kind: "draw", player, drawStep: false },
        facts({ kind: "draw" }, player, null, active),
      );
      add(
        `seat ${player} gains life`,
        active,
        { kind: "gainLife", player },
        facts({ kind: "life", delta: 1 }, player, null, active),
      );
      add(
        `seat ${player} loses life`,
        active,
        { kind: "loseLife", player },
        facts({ kind: "life", delta: -1 }, player, null, active),
      );
      add(
        `seat ${player} discards`,
        active,
        { kind: "discard", player },
        facts({ kind: "discard" }, player, null, active),
      );
      add(
        `seat ${player} searches`,
        active,
        { kind: "search", player },
        facts({ kind: "search" }, player, null, active),
      );
    }
    for (const [step, engine] of [
      ["upkeep", "upkeep"],
      ["draw", "draw"],
      ["combat", "beginCombat"],
      ["end", "end"],
    ] as const)
      add(
        `${step} step`,
        active,
        { kind: "step", step },
        facts({ kind: "step", step: engine }, null, null, active),
      );
  }
  return out;
}

describe("T-195: unparsed conditions against the T-196a oracle (data branch)", () => {
  it.skipIf(!ready)(
    "CR 603.2: no unparsed condition is silenced for an event the oracle says triggers it",
    async () => {
      const oracle = (await import(/* @vite-ignore */ ORACLE)) as Oracle;
      const raw = JSON.parse(gunzipSync(readFileSync(cardsPath)).toString("utf8")) as unknown[];
      const first = raw[0] as { leg?: unknown } | undefined;
      const cards = typeof first?.leg === "string" ? decodeCards(raw as never) : (raw as CompactCard[]);
      const disagreements: string[] = [];
      const unproven: string[] = [];
      const gateMisses = new Map<string, number>();
      const counts = {
        conditions: 0,
        matched: 0,
        pairs: 0,
        gate: 0,
        silenced: 0,
        firm: 0,
        unknown: 0,
        extra: 0,
      };
      for (const card of cards) {
        if (!/\b(?:When|Whenever|At)\b/.test(card.text)) continue;
        let parsed: ReturnType<typeof fx.parseCard>;
        try {
          parsed = fx.parseCard(card);
        } catch {
          continue;
        }
        const manuals = (parsed.faces[0]?.abilities ?? []).flatMap((a) =>
          a.kind !== "Triggered"
            ? []
            : (a.trigger.kind === "AnyOf" ? a.trigger.triggers : [a.trigger]).filter(
                (t) => t.kind === "Manual",
              ),
        );
        if (manuals.length === 0) continue;
        const abilities = oracle.readTriggers(card);
        const front = card.faces?.[0]?.type ?? card.type;
        const frontName = card.faces?.[0]?.name ?? card.name;
        const legendary = /\bLegendary\b/.test(front);
        const all = cases(oracle.typeWords(front));
        for (const m of manuals) {
          if (m.kind !== "Manual") continue;
          counts.conditions++;
          const k = squash(m.text);
          const ability = abilities.find((a) => {
            const c = squash(a.condition);
            return c.length > 0 && (c === k || c.includes(k) || k.includes(c));
          });
          if (!ability?.alternatives) continue;
          counts.matched++;
          for (const x of all) {
            counts.pairs++;
            const v = oracle.verdict(ability, x.scenario);
            if (!manualMatch(x.facts.event, m.text)) {
              if (v === "fires")
                gateMisses.set(
                  `${card.name}: ${m.text}`,
                  (gateMisses.get(`${card.name}: ${m.text}`) ?? 0) + 1,
                );
              continue;
            }
            counts.gate++;
            const possible = manualPossible(selfReferences(m.text, frontName, legendary), x.facts);
            if (possible && v === "silent") counts.extra++;
            if (possible) continue;
            counts.silenced++;
            if (v === "silent") counts.firm++;
            else if (v === "unknown") {
              counts.unknown++;
              unproven.push(`${card.name} | ${m.text} | ${x.name}`);
            } else disagreements.push(`${card.name} | ${m.text} | ${x.name}`);
          }
        }
      }
      if (process.env.EDH_REPORT)
        writeFileSync(
          process.env.EDH_REPORT,
          JSON.stringify({ counts, disagreements, unproven, gateMisses: [...gateMisses.keys()] }, null, 1),
        );
      expect(counts.matched).toBeGreaterThan(500);
      expect(disagreements).toEqual([]);
    },
    600_000,
  );
});
