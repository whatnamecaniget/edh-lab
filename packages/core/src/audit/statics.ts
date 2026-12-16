/**
 * Static abilities that carry a controller (T-196a, part 3), oracle against engine:
 *  - anthems ("Creatures you control get +1/+1", "Creatures your opponents control get -2/-2"): whose creatures
 *    change, read from the text (CR 109.5, 613.4c), against the runtime's continuous effects on each seat's
 *    Grizzly Bears;
 *  - abilities about triggering ("... triggers an additional time", "... don't cause abilities to trigger";
 *    CR 603.2d, 603.2g): whose triggers they may touch, against what the runtime does with another permanent's
 *    trigger (the witness: Soul Warden) while the card is on the battlefield. The runtime turns a trigger it
 *    thinks is affected into a "check this trigger" reminder; doing that to a trigger the card can't affect is
 *    how an opponent's Katara, the Fearless switched off the owner's Lotus Cobra.
 */
import type { CompactCard } from "../card.ts";
import type { GameState } from "../engine/index.ts";
import * as engine from "../engine/index.ts";
import { withCard } from "./audit.ts";
import type { Who } from "./oracle.ts";
import { frontFace, selfText } from "./oracle.ts";
import type { Probes, Tape } from "./tapes.ts";
import { PLACEHOLDER, plainBoard, tapeWitness, WITNESS } from "./tapes.ts";

export interface Anthem {
  readonly text: string;
  readonly scope: Who;
  readonly power: number;
  readonly toughness: number;
  /** Words were skipped ("Elf creatures", "white creatures"): it may reach fewer creatures. */
  readonly narrowed: boolean;
}

const ANTHEM =
  /^(?:(All|Other|Each other) )?((?:[A-Za-z-]+ )*?)creatures (you control |your opponents control |an opponent controls |each opponent controls )?get ([+-]\d+)\/([+-]\d+)(?: and (?:have|gain) [^.]+)?\.$/i;

/** Anthems without a condition or a duration, one per paragraph that is nothing else. */
export function readAnthems(card: CompactCard): Anthem[] {
  const face = frontFace(card);
  const out: Anthem[] = [];
  for (const raw of selfText(face.name, face.text).split("\n")) {
    const line = raw.trim();
    // CR 717.2a: what stands under a Class's level bar isn't there yet.
    if (/: Level \d+$/.test(line)) break;
    const m = ANTHEM.exec(line);
    if (!m || /\b(?:as long as|for each|until|while|if|during)\b/i.test(line)) continue;
    const who = (m[3] ?? "").trim();
    out.push({
      text: line,
      scope: who === "you control" ? "you" : who === "" ? "any" : "opponent",
      power: Number(m[4]),
      toughness: Number(m[5]),
      narrowed: (m[2] ?? "") !== "",
    });
  }
  return out;
}

export interface TriggerStatic {
  readonly text: string;
  /** Whose permanents' triggers it can touch; "unread": it speaks of triggering in a way the oracle doesn't know. */
  readonly scope: Who | "unread";
}

const TRIGGERED = /^(?:[A-Z0-9][A-Za-z0-9',’+. -]{0,40} — )?(?:When|Whenever|At) /;

/** Paragraphs that aren't triggered abilities themselves and speak of abilities triggering. */
export function readTriggerStatics(card: CompactCard): TriggerStatic[] {
  const face = frontFace(card);
  const out: TriggerStatic[] = [];
  for (const raw of selfText(face.name, face.text).split("\n")) {
    const line = raw.trim();
    if (TRIGGERED.test(line) || !/\btrigger/i.test(line)) continue;
    const known = /triggers an additional time|(?:don't|doesn't|can't) (?:cause abilities to )?trigger/i.test(
      line,
    );
    const scope: TriggerStatic["scope"] = !known
      ? "unread"
      : /\byou control\b|under your control/i.test(line)
        ? "you"
        : /your opponents control|an opponent controls/i.test(line)
          ? "opponent"
          : "any";
    out.push({ text: line, scope });
  }
  return out;
}

export type StaticClass =
  /** An anthem changes creatures of a player it doesn't speak of. */
  | "anthem-wrong-player"
  /** An anthem the oracle reads in full isn't applied, or with other numbers. */
  | "anthem-not-applied"
  /** Another player's trigger becomes a reminder although the card can only touch its controller's (or none). */
  | "claims-triggers-wrong"
  /** A trigger the card may touch becomes a reminder (in scope, but by hand). */
  | "claims-triggers";

export interface StaticFinding {
  readonly card: string;
  readonly oid: string;
  readonly cls: StaticClass;
  readonly text: string;
  readonly detail: string;
}

export interface StaticsBoard {
  readonly plain: GameState;
  /** Table ids of each seat's Grizzly Bears on the plain board. */
  readonly bears: readonly number[];
  /** Witness tape: Soul Warden of seat 0, the Bear cast by seat 1 in seat 1's turn. */
  readonly witness: Tape;
  readonly witnessOid: string;
}

export function staticsBoard(p: Probes): StaticsBoard {
  const plain = plainBoard(p);
  const bears = plain.table.players.map(
    (pl) => pl.zones.battlefield.find((c) => c.face.name === "Grizzly Bears")?.id ?? -1,
  );
  return { plain, bears, witness: tapeWitness(p, 0, 1, 1), witnessOid: (p.get(WITNESS) as CompactCard).oid };
}

/** Cards worth the check: a permanent whose text has an anthem shape or speaks of triggering. */
export function staticsCandidate(card: CompactCard): boolean {
  const face = frontFace(card);
  if (!/\b(?:Creature|Artifact|Enchantment|Land|Planeswalker|Battle)\b/.test(face.type)) return false;
  return readAnthems(card).length > 0 || /\btrigger/i.test(face.text);
}

const SEATS = [0, 2] as const;

export function auditStatics(
  card: CompactCard,
  b: StaticsBoard,
  runtime: Pick<engine.AbilityRuntime, "triggersFor" | "continuous"> = engine.effectsRuntime,
): StaticFinding[] {
  const out: StaticFinding[] = [];
  const add = (cls: StaticClass, text: string, detail: string): void => {
    if (!out.some((f) => f.cls === cls && f.text === text))
      out.push({ card: card.name, oid: card.oid, cls, text, detail });
  };
  const anthems = readAnthems(card);
  for (const seat of anthems.length > 0 ? SEATS : []) {
    const mods = runtime.continuous?.(withCard(b.plain, seat, PLACEHOLDER, card));
    b.bears.forEach((id, owner) => {
      const got = mods?.pt[String(id)] ?? { power: 0, toughness: 0 };
      // What the anthems the oracle read give this seat's Bears, at least and at most.
      let min: [number, number] = [0, 0];
      let max: [number, number] = [0, 0];
      for (const a of anthems) {
        const reaches = a.scope === "any" || (a.scope === "you") === (owner === seat);
        if (!reaches) continue;
        if (!a.narrowed) {
          min = [min[0] + a.power, min[1] + a.toughness];
          max = [max[0] + a.power, max[1] + a.toughness];
        } else {
          min = [min[0] + Math.min(0, a.power), min[1] + Math.min(0, a.toughness)];
          max = [max[0] + Math.max(0, a.power), max[1] + Math.max(0, a.toughness)];
        }
      }
      const inRange =
        got.power >= min[0] && got.power <= max[0] && got.toughness >= min[1] && got.toughness <= max[1];
      if (inRange) return;
      const where = `card in seat ${seat}, Grizzly Bears of seat ${owner}`;
      const said = `${got.power}/${got.toughness}`;
      const none = min[0] === 0 && min[1] === 0 && max[0] === 0 && max[1] === 0;
      const text = anthems.map((a) => a.text).join(" / ");
      if (none) add("anthem-wrong-player", text, `${where}: engine ${said}, oracle no change`);
      else
        add(
          "anthem-not-applied",
          text,
          `${where}: engine ${said}, oracle ${min.join("/")} to ${max.join("/")}`,
        );
    });
  }
  if (/\btrigger/i.test(frontFace(card).text)) {
    const statics = readTriggerStatics(card);
    const call = b.witness.calls[b.witness.events[0]?.calls[0] ?? -1];
    for (const seat of call ? SEATS : []) {
      if (!call) break;
      const inst = runtime
        .triggersFor(withCard(call.state, seat, PLACEHOLDER, card), call.event)
        .filter((i) => i.oracleId === b.witnessOid);
      if (!inst.some((i) => / — check this trigger: /.test(i.text))) continue;
      // The witness is seat 0's: a card in seat 2 that only touches its controller's triggers can't affect it.
      const mine = seat === 0;
      const can = statics.some(
        (s) => s.scope === "unread" || s.scope === "any" || (s.scope === "you") === mine,
      );
      const text =
        statics.map((s) => s.text).join(" / ") || "(no ability about triggering outside its own triggers)";
      const detail = `card in seat ${seat}: seat 0's Soul Warden trigger becomes a reminder`;
      add(can ? "claims-triggers" : "claims-triggers-wrong", text, detail);
    }
  }
  return out;
}
