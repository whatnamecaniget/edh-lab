/**
 * Costs: the part of an activated ability before ":" (CR 602.1a), and "As an additional cost" / "unless …
 * pays" costs. Mana, {T}, {Q}, loyalty, and the common non-mana parts; anything else is a Manual part.
 */
import { parseFilter } from "./filter.ts";
import { type ParseCtx, parseAmount } from "./refs.ts";
import { parseNumber } from "./text.ts";
import type { Cost, CostPart, Ref } from "./types.ts";

const COST_START =
  /^(?:\{|[+-]?\d+$|[+-]?X$|Sacrifice |Pay |Discard |Exile |Remove |Tap |Untap |Put |Return |Reveal |Collect evidence |Forage$|Mill |Blight |Waterbend |Earthbend |Airbend )/;

/** True when the text before ":" looks like a cost rather than a sentence. */
export function looksLikeCost(text: string): boolean {
  if (text.includes('"')) return false;
  return text.split(", ").every((p) => COST_START.test(p.trim()));
}

function selfOrIt(word: string, ctx: ParseCtx): Ref | null {
  if (word === "~") return { kind: "Self" };
  if (word === "it") return ctx.it;
  return null;
}

/** "a creature", "two lands", "another artifact" → count + filter. */
function chooseObjects(text: string, zone: "battlefield" | "graveyard" | "hand"): Ref | null {
  const m =
    /^(a|an|one|two|three|four|five|six|seven|X) (another |other )?(.+)$/.exec(text) ??
    /^(another) (.+)$/.exec(text);
  if (!m) return null;
  const first = m[1] as string;
  const count = first === "another" ? 1 : parseNumber(first);
  if (count === undefined) return null;
  const desc = first === "another" ? (m[2] as string) : (m[3] as string);
  const other = first === "another" || m[2] !== undefined;
  const f = parseFilter(desc, zone);
  if (f === null) return null;
  const ref: Ref = { kind: "Choose", filter: other ? { ...f, other: true } : f, count };
  return ref;
}

function parsePart(raw: string, ctx: ParseCtx): CostPart {
  const p = raw.trim();
  let m: RegExpExecArray | null;
  m = /^Sacrifice (.+)$/.exec(p);
  if (m) {
    const what = selfOrIt(m[1] as string, ctx) ?? chooseObjects(m[1] as string, "battlefield");
    if (what !== null) return { kind: "Sacrifice", what };
  }
  m = /^Pay (\d+|X) life$/.exec(p);
  if (m) {
    const amount = parseAmount(m[1] as string, ctx);
    if (amount !== null) return { kind: "PayLife", amount };
  }
  if (p === "Discard ~") return { kind: "DiscardSelf" };
  m = /^Discard (a|an|one|two|three) (.*?)(card|cards)( at random)?$/.exec(p);
  if (m) {
    const count = parseNumber(m[1] as string);
    const desc = (m[2] as string).trim();
    const f = desc.length === 0 ? null : parseFilter(`${desc} card`, "hand");
    if (count !== undefined && (desc.length === 0 || f !== null)) {
      return {
        kind: "Discard",
        count,
        ...(f !== null ? { filter: f } : {}),
        ...(m[4] !== undefined ? { random: true } : {}),
      };
    }
  }
  m = /^Exile ~(?: from your (?:graveyard|hand))?$/.exec(p);
  if (m) return { kind: "Exile", what: { kind: "Self" } };
  m = /^Exile (a|an|one|two) (.+?) from your hand$/.exec(p);
  if (m) {
    const what = chooseObjects(`${m[1] as string} ${m[2] as string} from your hand`, "hand");
    if (what !== null && what.kind === "Choose" && what.filter.zone === "hand")
      return { kind: "Exile", what };
  }
  m = /^Exile (.+) from your graveyard$/.exec(p);
  if (m) {
    const what = chooseObjects(`${m[1] as string} from your graveyard`, "graveyard");
    if (what !== null) return { kind: "Exile", what };
  }
  m = /^Remove (a|an|one|two|three|four|five|X|\d+) (\S+) counters? from (~|it)$/.exec(p);
  if (m) {
    const amount = parseAmount(m[1] as string, ctx);
    const from = selfOrIt(m[3] as string, ctx);
    if (amount !== null && from !== null)
      return { kind: "RemoveCounters", counter: m[2] as string, amount, from };
  }
  m = /^Put (a|an|one|two|three) (\S+) counters? on ~$/.exec(p);
  if (m) {
    const amount = parseNumber(m[1] as string);
    if (amount !== undefined)
      return { kind: "AddCounters", counter: m[2] as string, amount, to: { kind: "Self" } };
  }
  m = /^Tap (an|one|two|three|four|five|X) untapped (.+?) you control$/.exec(p);
  if (m) {
    const count = parseNumber(m[1] as string);
    const f = parseFilter(`${m[2] as string} you control`);
    if (count !== undefined && f !== null)
      return { kind: "TapUntapped", filter: { ...f, tapped: false }, count };
  }
  m = /^Tap another untapped (.+?) you control$/.exec(p);
  if (m) {
    const f = parseFilter(`${m[1] as string} you control`);
    if (f !== null) return { kind: "TapUntapped", filter: { ...f, tapped: false, other: true }, count: 1 };
  }
  m = /^Return (.+?) to its owner's hand$/.exec(p);
  if (m) {
    const what = selfOrIt(m[1] as string, ctx) ?? chooseObjects(m[1] as string, "battlefield");
    if (what !== null) return { kind: "ReturnToHand", what };
  }
  m = /^Waterbend ((?:\{\d+\})+|\{X\})$/.exec(p);
  if (m) return { kind: "Waterbend", mana: m[1] as string };
  return { kind: "Manual", text: p };
}

/**
 * Parses an activated ability's cost ("{2}{G}, {T}, Sacrifice a creature") or a loyalty cost ("+1", "-X").
 * Unknown parts become Manual parts; mana symbols are kept in printed order without {T}/{Q}.
 */
export function parseCost(text: string, ctx: ParseCtx): Cost {
  const t = text.trim();
  const loyalty = /^([+-]?)(\d+|X)$/.exec(t);
  if (loyalty) {
    const sign = loyalty[1] === "-" ? -1 : 1;
    const v = loyalty[2] as string;
    const value: number | "X" | "-X" = v === "X" ? (sign < 0 ? "-X" : "X") : sign * Number(v);
    return { mana: "", tap: false, untap: false, loyalty: value, parts: [], text: t };
  }
  let mana = "";
  let tap = false;
  let untap = false;
  const parts: CostPart[] = [];
  for (const raw of t.split(", ")) {
    const piece = raw.trim();
    if (/^(?:\{[^}]+\})+$/.test(piece)) {
      for (const sym of piece.match(/\{[^}]+\}/g) ?? []) {
        if (sym === "{T}") tap = true;
        else if (sym === "{Q}") untap = true;
        else mana += sym;
      }
      continue;
    }
    parts.push(parsePart(piece, ctx));
  }
  return { mana, tap, untap, parts, text: t };
}
