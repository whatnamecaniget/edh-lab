import type { CompactCard } from "../../../src/card.ts";
import type { SetupSeatInput } from "../../../src/rules/setup/index.ts";
import * as F from "../../fixtures/cards.ts";
import { card, leg } from "../../fixtures/cards.ts";

/** Unwraps a value the test knows exists, failing loudly otherwise (replaces non-null assertions). */
export function def<T>(v: T | undefined | null): T {
  if (v === undefined || v === null) throw new Error("expected a value");
  return v;
}

export const filler = (n: number): CompactCard =>
  card({
    name: `Filler ${n}`,
    mv: 2,
    mc: "{2}",
    type: "Artifact",
    text: "",
    ci: "",
    colors: "",
    leg: leg(["commander"]),
  });

/** A legal 100-card deck: `commanders` plus colourless singleton filler. */
export function deckOf(commanders: CompactCard[], extra: CompactCard[] = [], tag = 0) {
  const cards = [...extra];
  let n = 0;
  while (cards.length < 100 - commanders.length) cards.push(filler(tag * 1000 + n++));
  return { commanders, cards: cards.map((c) => ({ card: c, qty: 1 })) };
}

export function pod(names: string[] = ["Ann", "Ben", "Cy", "Di"]): SetupSeatInput[] {
  const cmds = [F.atraxa, F.teveshSzat, F.pir, F.toothy];
  return names.map((name, i) => ({
    id: name.toLowerCase(),
    name,
    deck: deckOf([cmds[i % cmds.length] as CompactCard], [], i + 1),
  }));
}
