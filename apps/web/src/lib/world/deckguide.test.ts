import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ProtoCard, ProtoData } from "./cards";
import { breakdown, guessCategory, manaValue, ROLE_TARGETS, roleHealth, sampleDeck } from "./deckdata";
import { checkGuide, deckGuide, landOdds } from "./deckguide";

const data = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../static/proto/cards.json", import.meta.url)), "utf8"),
) as ProtoData;
const finite = (v: unknown): boolean =>
  typeof v === "number" ? Number.isFinite(v) : !v || typeof v !== "object" || Object.values(v).every(finite);

describe("the sample play guide", () => {
  it("names only cards that are in the deck, for every sample commander", () => {
    data.commanders.forEach((c, i) => {
      const deck = sampleDeck(c, data, i);
      const guide = deckGuide(deck);
      expect(checkGuide(deck, guide), c.n).toEqual([]);
      const by = Object.fromEntries(guide.sections.map((s) => [s.id, s.items.length]));
      expect(by.tips, c.n).toBeGreaterThanOrEqual(5);
      expect(by.tips, c.n).toBeLessThanOrEqual(7);
      expect(by.watch, c.n).toBe(3);
      expect(by.cards, c.n).toBe(10);
    });
  });

  it("finds a name the deck does not have", () => {
    const deck = sampleDeck(data.commanders[0], data, 0);
    const guide = deckGuide(deck);
    guide.sections[0].items.push({
      parts: [{ text: "Black Lotus of Nowhere", card: "Black Lotus of Nowhere" }],
    });
    expect(checkGuide(deck, guide)).toEqual(["Black Lotus of Nowhere"]);
  });

  it("CR 903.8: the commander costs 2 more for each time it was cast from the command zone", () => {
    const deck = sampleDeck(data.commanders[0], data, 0);
    const tips = deckGuide(deck).sections.find((s) => s.id === "tips");
    const text = (tips?.items ?? []).map((it) => it.parts.map((p) => p.text).join("")).join("\n");
    const mv = deck.commander.mv;
    expect(text).toContain(`The second cast is ${mv + 2} mana, the third ${mv + 4}`);
    expect(text).toContain("costs 2 more each time it is cast from the command zone");
  });

  it("a commander worth one or two mana is cast in turns 1 to 2, not left for turns 3 to 4", () => {
    const at = data.commanders.findIndex((c) => manaValue(c.mc) <= 2);
    expect(at).toBeGreaterThanOrEqual(0);
    const deck = sampleDeck(data.commanders[at], data, at);
    const turns = deckGuide(deck).sections.find((s) => s.id === "turns");
    const say = (label: string) =>
      (turns?.items.find((it) => it.label === label)?.parts ?? []).map((p) => p.text).join("");
    expect(say("Turns 1 to 2")).toContain("cast it as soon as you can");
    expect(say("Turns 3 to 4")).not.toContain(deck.commander.card.n);
    expect(say("Turns 3 to 4").trim().length).toBeGreaterThan(0);
  });

  it("the land odds of an opening hand add up to 1", () => {
    const odds = landOdds(34, 99, 7);
    expect(odds).toHaveLength(8);
    expect(odds.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // 7 * 34 / 99 lands on average
    expect(odds.reduce((a, p, k) => a + p * k, 0)).toBeCloseTo((7 * 34) / 99, 10);
  });
});

describe("a deck's breakdown and guide at the edges", () => {
  it("a colourless commander: no colours, no division by zero, a curve that has cards", () => {
    const wastes: ProtoCard = {
      n: "Test Golem, the Colourless",
      mc: "{6}",
      t: "Legendary Artifact Creature — Golem",
      ci: "",
      e: 1,
      r: 500,
      x: "",
      img: "",
    };
    const deck = sampleDeck(wastes, data, 1);
    const b = breakdown(deck);
    expect(deck.counts.cards).toBe(100);
    expect(b.colours).toEqual([]);
    expect(finite(b)).toBe(true);
    expect(b.curve.reduce((n, c) => n + c.count, 0)).toBeGreaterThan(0);
    expect(checkGuide(deck, deckGuide(deck))).toEqual([]);
  });

  it("a deck with no removal: the role reads 0, short of its target, and the guide says so", () => {
    const pool: ProtoData = { ...data, cards: data.cards.filter((c) => guessCategory(c) !== "removal") };
    const deck = sampleDeck(data.commanders[0], pool, 1);
    const role = breakdown(deck).roles.find((r) => r.id === "removal");
    expect(role).toMatchObject({ count: 0, state: "short", status: "8 short", fill: 0 });
    const guide = deckGuide(deck);
    expect(checkGuide(deck, guide)).toEqual([]);
    const tips = guide.sections.find((s) => s.id === "tips");
    expect((tips?.items ?? []).some((it) => /no (spot )?removal/.test(it.parts[0].text))).toBe(true);
  });

  it("a role is on target, near it or short of it", () => {
    const lands = ROLE_TARGETS.find((t) => t.id === "lands");
    if (!lands) throw new Error("no target for lands");
    expect(roleHealth("lands", 36, lands)).toMatchObject({ state: "ok", status: "On target" });
    expect(roleHealth("lands", 34, lands)).toMatchObject({ state: "near", status: "2 short" });
    expect(roleHealth("lands", 39, lands)).toMatchObject({ state: "near", status: "2 over" });
    expect(roleHealth("lands", 30, lands)).toMatchObject({ state: "short", status: "6 short" });
    expect(roleHealth("ramp", 14, { id: "ramp", min: 10 })).toMatchObject({ state: "ok" });
  });
});
