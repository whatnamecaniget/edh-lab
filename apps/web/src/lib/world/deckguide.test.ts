import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ProtoCard, ProtoData } from "./cards";
import { breakdown, guessCategory, manaValue, ROLE_TARGETS, roleHealth, sampleDeck } from "./deckdata";
import { checkGuide, deckGuide, finisherWhy, landOdds, MOST_SECTIONS } from "./deckguide";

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

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join("");
const decks = () => data.commanders.map((c, i) => sampleDeck(c, data, i));

describe("the sample guide's accuracy", () => {
  it("no card is named in more than two sections, the commander excepted", () => {
    for (const deck of decks()) {
      const where = new Map<string, Set<string>>();
      for (const s of deckGuide(deck).sections)
        for (const it of s.items)
          for (const n of [it.card, ...it.parts.map((p) => p.card)])
            if (n && n !== deck.commander.card.n) where.set(n, (where.get(n) ?? new Set()).add(s.id));
      for (const [n, sections] of where)
        expect(sections.size, `${deck.title}: ${n} in ${[...sections].join(", ")}`).toBeLessThanOrEqual(
          MOST_SECTIONS,
        );
    }
  });

  it("the key turns only name cards whose mana value fits the turns", () => {
    const reach: Record<string, number> = {
      "Turns 1 to 2": 3,
      "Turns 3 to 4": 5,
      "Turns 5 to 6": 7,
      "Turn 7 and on": 9,
    };
    for (const deck of decks()) {
      const turns = deckGuide(deck).sections.find((s) => s.id === "turns");
      expect(turns?.items.map((it) => it.label)).toEqual(Object.keys(reach));
      for (const it of turns?.items ?? [])
        for (const p of it.parts) {
          if (!p.card || p.card === deck.commander.card.n) continue;
          const card = deck.cards.find((c) => c.card.n === p.card);
          expect(card?.mv, `${deck.title}: ${p.card} in ${it.label}`).toBeLessThanOrEqual(
            reach[it.label ?? ""],
          );
        }
    }
  });

  it("a very expensive commander is not told to land in turns 5 to 6, and the guide says how it gets cast", () => {
    const at = data.commanders.findIndex((c) => manaValue(c.mc) >= 8);
    expect(at, "Ghalta is among the sample commanders").toBeGreaterThanOrEqual(0);
    const deck = sampleDeck(data.commanders[at], data, at);
    const turns = deckGuide(deck).sections.find((s) => s.id === "turns")?.items ?? [];
    const say = (label: string) => text(turns.find((it) => it.label === label)?.parts ?? []);
    expect(say("Turns 5 to 6")).not.toContain(deck.commander.card.n);
    expect(say("Turns 5 to 6")).not.toContain("comes down around now");
    expect(say("Turn 7 and on")).toContain(
      `costs ${deck.commander.mv} mana on paper, but its own text makes it cheaper`,
    );
    // one that fits the middle turns is still told so
    const six = data.commanders.findIndex((c) => manaValue(c.mc) === 6);
    const mid = sampleDeck(data.commanders[six], data, six);
    const midTurns = deckGuide(mid).sections.find((s) => s.id === "turns")?.items ?? [];
    expect(text(midTurns.find((it) => it.label === "Turns 5 to 6")?.parts ?? [])).toContain(
      "comes down around now (6 mana)",
    );
  });

  it("a card is only called a finisher when its type, mana value or rules text say so", () => {
    for (const deck of decks()) {
      const g = deckGuide(deck);
      const closing = g.sections
        .filter((s) => s.id !== "cards")
        .flatMap((s) => s.items)
        .filter((it) => /closes? the game/.test(text(it.parts)) && !it.label?.startsWith("Turns 5"));
      for (const it of closing) {
        // the cards just before the words "close the game"
        const at = it.parts.findIndex((p) => /closes? the game/.test(p.text));
        for (
          let k = at - 1;
          k >= 0 && (it.parts[k].card || /^( and |, | or )$/.test(it.parts[k].text));
          k--
        ) {
          const name = it.parts[k].card;
          if (!name) continue;
          const card = deck.cards.find((c) => c.card.n === name);
          expect(finisherWhy(card as NonNullable<typeof card>), `${deck.title}: ${name}`).not.toBe("");
        }
      }
      for (const note of g.sections.find((s) => s.id === "cards")?.items ?? [])
        if (/ends the game/.test(text(note.parts))) {
          const card = deck.cards.find((c) => c.card.n === note.card);
          expect(finisherWhy(card as NonNullable<typeof card>), `${deck.title}: ${note.card}`).not.toBe("");
        }
    }
    // Etali's Pinnacle Monk is a five-mana creature with no way to end a game in its text
    const monk = decks()
      .flatMap((d) => d.cards)
      .find((c) => c.card.n.startsWith("Pinnacle Monk"));
    expect(monk).toBeDefined();
    expect(finisherWhy(monk as NonNullable<typeof monk>)).toBe("");
  });

  it("the guide counts creatures by type, says so, and the Breakdown's type bar agrees", () => {
    for (const deck of decks()) {
      const plan = deckGuide(deck).sections.find((s) => s.id === "plan");
      const first = text(plan?.items[0].parts ?? []);
      const group = deck.categories.find((c) => c.id === "creatures")?.count ?? 0;
      expect(first).toContain(`${deck.counts.creatures} creature card`);
      if (group !== deck.counts.creatures) expect(first).toContain(`(${group} in the Creatures group)`);
      const bar = breakdown(deck).types.find((t) => t.type === "Creature");
      expect(bar).toMatchObject({ name: "Creature cards", count: deck.counts.creatures });
    }
  });
});

describe("the sample categories", () => {
  const card = (name: string): ProtoCard => {
    const c = data.cards.find((x) => x.n === name);
    if (!c) throw new Error(`${name} is not in the sample pool`);
    return c;
  };
  it("a card is not removal because its text says damage or exile somewhere else", () => {
    expect(guessCategory(card("Aetherflux Reservoir"))).toBe("utility");
    expect(guessCategory(card("Ephemerate"))).toBe("utility");
    expect(guessCategory(card("Conjurer's Closet"))).toBe("utility");
    expect(guessCategory(card("Lightning Bolt"))).toBe("removal");
    expect(guessCategory(card("Swords to Plowshares"))).toBe("removal");
    expect(guessCategory(card("Reclamation Sage"))).toBe("removal");
  });
  it("a spell that is a land on its back is read by its front", () => {
    expect(guessCategory(card("Malakir Rebirth // Malakir Mire"))).not.toBe("ramp");
    expect(guessCategory(card("Fell the Profane // Fell Mire"))).toBe("removal");
  });
  it("treasure from a draw spell, and a wipe that says 'each creature gets', are read by what they do", () => {
    expect(guessCategory(card("Big Score"))).toBe("draw");
    expect(guessCategory(card("The Meathook Massacre"))).toBe("wipes");
    expect(guessCategory(card("Damnation"))).toBe("wipes");
    expect(guessCategory(card("Sol Ring"))).toBe("ramp");
  });
  it("a card that makes the opponent draw is not a way for you to draw", () => {
    // Smothering Tithe: "Whenever an opponent draws a card, that player may pay {2}. If they don't, you create a Treasure"
    expect(guessCategory(card("Smothering Tithe"))).toBe("ramp");
    expect(guessCategory(card("Rhystic Study"))).toBe("draw");
  });
  it("every sample deck still has a hundred cards", () => {
    for (const deck of decks()) expect(deck.counts.cards).toBe(100);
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
