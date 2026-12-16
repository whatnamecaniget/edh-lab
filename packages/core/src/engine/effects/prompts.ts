/**
 * Interpreter decisions (T-166 `Decision`) as engine `effect` decisions for the right seat, and the seat's
 * answer back as an interpreter `Answer`. Library cards a prompt shows are opened to the deciding seat with a
 * T-141 look (and closed after the answer), so no seat sees a hidden card it may not know (CR 401.2, 701.23).
 */
import type * as fx from "../../rules/effects/index.ts";
import { refuse, seatOf } from "../core.ts";
import type { DecisionDraft } from "../runtime.ts";
import type { EffectAnswer, EffectPrompt } from "../types.ts";

export interface Prompted {
  /** The engine decision, or a manual window for a Manual clause. */
  readonly draft: DecisionDraft;
  /** Libraries to open to the deciding seat: [viewer, library owner, count or "all"]. */
  readonly looks: readonly {
    readonly viewer: number;
    readonly library: number;
    readonly count: number | "all";
  }[];
  readonly manual: boolean;
}

/**
 * How many cards a search must find. CR 701.23b: a search for a stated quality (a basic land, a creature card) may
 * find nothing even when cards match; CR 701.23d: a search simply for a quantity ("a card", "two cards") must find
 * that many, or as many as the library holds. "Up to" always leaves it open.
 */
export function searchMin(
  d: Extract<fx.Decision, { kind: "Search" }>,
  anyCard: boolean,
  text: string,
): number {
  return anyCard && !/\bfor up to\b/i.test(text) ? Math.min(d.max, d.candidates.length) : 0;
}

const nums = (ids: readonly string[]): number[] =>
  ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);

/** The engine decision for an interpreter decision (ids are already table ids as strings). */
export function prompt(
  d: fx.Decision,
  ability: { name: string; text: string; card: number; exactDig?: boolean; anyCardSearch?: boolean },
): Prompted {
  const seat = seatOf(d.player);
  const effect = (type: EffectPrompt["type"], title: string, p: Omit<EffectPrompt, "type">, cr?: string) => ({
    draft: { kind: "effect" as const, seat, title, ...(cr ? { cr } : {}), prompt: { type, ...p } },
    looks: [] as Prompted["looks"],
    manual: false,
  });
  const text = ability.text;
  switch (d.kind) {
    case "Scry":
    case "Surveil": {
      const r = effect(
        d.kind === "Scry" ? "scry" : "surveil",
        `${d.kind} ${d.cards.length}`,
        {
          text:
            d.kind === "Scry"
              ? "Choose the cards to keep on top, in order; the rest go to the bottom."
              : "Choose the cards to keep on top, in order; the rest go to your graveyard.",
          cards: nums(d.cards),
        },
        d.kind === "Scry" ? "701.22a" : "701.25a",
      );
      return { ...r, looks: [{ viewer: seat, library: seat, count: d.cards.length }] };
    }
    case "Search": {
      const owner = seatOf(d.library);
      const min = searchMin(d, ability.anyCardSearch === true, text);
      const r = effect(
        "search",
        owner === seat ? "Search your library" : "Search a library",
        {
          text:
            min === 0
              ? `${text} Choose up to ${d.max} (you may find nothing).`
              : `${text} Choose ${min === d.max ? d.max : `${min} to ${d.max}`}.`,
          candidates: nums(d.candidates),
          min,
          max: d.max,
          purpose: d.to,
        },
        "701.23a",
      );
      return { ...r, looks: [{ viewer: seat, library: owner, count: "all" }] };
    }
    case "Dig": {
      // "Put one of them into your hand" takes exactly that many (as far as there are candidates).
      const min = ability.exactDig ? Math.min(d.max, d.candidates.length) : 0;
      const n = d.cards.length;
      const r = effect(
        "dig",
        n === 1 ? "Look at the top card of your library" : `Look at the top ${n} cards of your library`,
        {
          text: `${text} ${min === d.max ? `Choose ${d.max}.` : `Choose up to ${d.max}.`}`,
          cards: nums(d.cards),
          candidates: nums(d.candidates),
          min,
          max: d.max,
          purpose: d.to,
          rest: d.rest,
        },
        // No keyword for "look at the top N and take some": the choice is made while the effect resolves.
        "608.2d",
      );
      return { ...r, looks: [{ viewer: seat, library: seat, count: d.cards.length }] };
    }
    case "ChooseObjects": {
      const verb: Record<string, string> = {
        Sacrifice: "sacrifice",
        Discard: "discard",
        Bounce: "return to hand",
        PutOntoBattlefield: "put onto the battlefield",
        Proliferate: "proliferate",
        Exile: "exile",
        Tap: "tap",
      };
      const count = d.min === d.max ? `${d.min}` : `${d.min} to ${d.max}`;
      return effect(
        "choose",
        `Choose ${count} to ${verb[d.purpose] ?? d.purpose.toLowerCase()}`,
        { text, candidates: nums(d.candidates), min: d.min, max: d.max, purpose: d.purpose },
        d.purpose === "Sacrifice" ? "701.21a" : "608.2d",
      );
    }
    case "ChooseMana":
      return effect("mana", "Choose mana", { text, options: d.options, count: d.count }, "106.1");
    case "Optional":
      // T-198: a cost before "If you do" says whether it can be paid (CR 118.3); "yes" is refused otherwise
      return d.payable === undefined
        ? effect("optional", `${ability.name}: you may`, { text }, "608.2d")
        : effect("optional", `${ability.name}: you may`, { text, payable: d.payable }, "118.12");
    case "UnlessPays": {
      const cost = d.cost.replace(/^Pay /, "");
      return effect(
        "unless",
        `${ability.name}: pay ${cost}?`,
        { text: `Pay ${cost}, or this happens: ${text}`, cost },
        "118.12a",
      );
    }
    case "Pay": {
      // "Pay 2 life" reads "pay 2 life?", not "pay Pay 2 life?"
      const cost = d.cost.replace(/^Pay /, "");
      return effect("pay", `${ability.name}: pay ${cost}?`, { text, cost }, "118.12");
    }
    case "Modal":
      return effect(
        "modes",
        `${ability.name}: choose ${d.min === d.max ? d.min : `${d.min}-${d.max}`}`,
        { text, options: d.texts, min: d.min, max: d.max },
        "700.2a",
      );
    case "CommanderZone":
      return effect(
        "commanderZone",
        "Put your commander in the command zone?",
        { text: `Your commander would go to your ${d.to}. Put it in the command zone instead?` },
        "903.9b",
      );
    case "Confirm":
      return effect("confirm", `${ability.name}: is this true?`, { text: `${d.text} (${text})` });
    case "Manual":
      return {
        draft: {
          kind: "manual",
          seat,
          reason: "resolve",
          cr: "608.2",
          title: `Resolve by hand: ${ability.name}`,
          text: `${d.text} — ${text}`,
          card: { id: ability.card, name: ability.name },
        },
        looks: [],
        manual: true,
      };
  }
}

function only(ids: readonly number[] | undefined, allowed: readonly string[], what: string): string[] {
  const out = (ids ?? []).map(String);
  if (new Set(out).size !== out.length || !out.every((id) => allowed.includes(id)))
    refuse("decision", `Choose only from the offered ${what}.`);
  return out;
}

/** Checks a seat's answer against the interpreter decision and turns it into an interpreter answer. */
export interface AnswerFacts {
  exactDig?: boolean;
  anyCardSearch?: boolean;
  /** The ability's text. */
  text?: string;
}

export function toAnswer(d: fx.Decision, a: EffectAnswer, facts: AnswerFacts = {}): fx.Answer {
  const exactDig = facts.exactDig === true;
  switch (d.kind) {
    case "Scry":
    case "Surveil":
      return { top: only(a.top, d.cards, "cards") };
    case "Search": {
      const chosen = only(a.chosen, d.candidates, "cards");
      if (chosen.length > d.max) refuse("decision", `Choose at most ${d.max}.`, "701.23a");
      const min = searchMin(d, facts.anyCardSearch === true, facts.text ?? "");
      if (chosen.length < min)
        refuse(
          "decision",
          `Find ${min === 1 ? "a card" : `${min} cards`}: a search for a quantity must find that many.`,
          "701.23d",
        );
      return { chosen };
    }
    case "Dig": {
      const chosen = only(a.chosen, d.candidates, "cards");
      const min = exactDig ? Math.min(d.max, d.candidates.length) : 0;
      if (chosen.length > d.max || chosen.length < min)
        refuse("decision", min === d.max ? `Choose ${d.max}.` : `Choose at most ${d.max}.`);
      return { chosen, ...(a.top ? { top: only(a.top, d.cards, "cards") } : {}) };
    }
    case "ChooseObjects": {
      const chosen = only(a.chosen, d.candidates, "objects");
      const min = Math.min(d.min, d.candidates.length);
      if (chosen.length < min || chosen.length > d.max)
        refuse("decision", `Choose ${min === d.max ? min : `${min} to ${d.max}`}.`);
      return { chosen };
    }
    case "ChooseMana": {
      const syms = (a.mana ?? "").match(/\{[^}]+\}/g) ?? [];
      if (syms.length !== d.count || !syms.every((s) => d.options.includes(s)))
        refuse("decision", `Choose ${d.count} of ${d.options.join(" ")}.`, "106.1");
      return { mana: syms.join("") };
    }
    case "Modal": {
      const modes = [...new Set(a.modes ?? [])];
      if (
        modes.length !== (a.modes ?? []).length ||
        modes.length < d.min ||
        modes.length > d.max ||
        !modes.every((m) => m >= 0 && m < d.modes.length)
      )
        refuse("decision", `Choose ${d.min === d.max ? d.min : `${d.min} to ${d.max}`} mode(s).`, "700.2a");
      return { modes };
    }
    case "Manual":
      return {};
    default:
      if (typeof a.yes !== "boolean") refuse("decision", "Answer yes or no.");
      return { yes: a.yes };
  }
}

/** The answer when the deciding seat can't answer any more (it left the game, CR 800.4a): decline. */
export function declined(d: fx.Decision): fx.Answer {
  if (d.kind === "Scry" || d.kind === "Surveil") return { top: d.cards };
  if (d.kind === "ChooseObjects") return { chosen: d.candidates.slice(0, d.min) };
  if (d.kind === "Dig") return { chosen: d.candidates.slice(0, d.max) };
  if (d.kind === "Modal") return { modes: Array.from({ length: d.min }, (_, i) => i) };
  return { yes: false, chosen: [] };
}
