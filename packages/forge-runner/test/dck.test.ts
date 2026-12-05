import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type DckDeck, forgeName, writeDck } from "../src/dck.ts";

const fixtures = join(import.meta.dirname, "..", "fixtures");
const golden = (file: string): string => readFileSync(join(import.meta.dirname, "golden", file), "utf8");

describe("writeDck", () => {
  it("writes a 100-card Commander deck exactly as the golden file", () => {
    const deck = JSON.parse(readFileSync(join(fixtures, "decks", "deck-100.json"), "utf8")) as DckDeck;
    const total =
      deck.commanders.length + deck.cards.reduce((n, c) => n + c.qty, 0) + (deck.companion ? 1 : 0);
    expect(total).toBe(100);
    expect(writeDck(deck)).toBe(golden("deck-100.dck"));
  });

  it("writes metadata, commander and main sections in Forge's order", () => {
    const text = writeDck({
      name: "Tiny",
      commanders: ["Krenko, Mob Boss"],
      cards: [{ name: "Sol Ring", qty: 1 }],
    });
    expect(text).toBe("[metadata]\nName=Tiny\n[Commander]\n1 Krenko, Mob Boss\n[Main]\n1 Sol Ring\n");
  });

  it("puts both partners in the commander section", () => {
    const text = writeDck({
      name: "Partners",
      commanders: ["Thrasios, Triton Hero", "Tymna the Weaver"],
      cards: [{ name: "Island", qty: 1 }],
    });
    expect(text).toContain("[Commander]\n1 Thrasios, Triton Hero\n1 Tymna the Weaver\n[Main]\n");
  });

  it("writes a companion to the sideboard", () => {
    const text = writeDck({
      name: "Companion",
      commanders: ["Kaheera, the Orphanguard"],
      companion: "Lurrus of the Dream-Den",
      cards: [{ name: "Plains", qty: 1 }],
    });
    expect(text.endsWith("[Main]\n1 Plains\n[Sideboard]\n1 Lurrus of the Dream-Den\n")).toBe(true);
  });

  it("keeps commas and apostrophes in names untouched", () => {
    const text = writeDck({
      name: "Punctuation",
      commanders: ["Atraxa, Praetors' Voice"],
      cards: [{ name: "Urza's Saga", qty: 1 }],
    });
    expect(text).toContain("1 Atraxa, Praetors' Voice\n");
    expect(text).toContain("1 Urza's Saga\n");
  });

  it("writes qty > 1 for basics and keeps the given order", () => {
    const text = writeDck({
      name: "Basics",
      commanders: ["Krenko, Mob Boss"],
      cards: [
        { name: "Mountain", qty: 30 },
        { name: "Sol Ring", qty: 1 },
      ],
    });
    expect(text).toContain("[Main]\n30 Mountain\n1 Sol Ring\n");
  });

  it("adds |SET in upper case only when a set is given", () => {
    const text = writeDck({
      name: "Sets",
      commanders: ["Krenko, Mob Boss"],
      cards: [
        { name: "Sol Ring", qty: 1, set: "c21" },
        { name: "Mountain", qty: 9 },
        { name: "Island", qty: 1, set: "" },
      ],
    });
    expect(text).toContain("1 Sol Ring|C21\n9 Mountain\n1 Island\n");
    for (const line of text.split("\n").filter((l) => /^\d/.test(l) && !l.includes("Sol Ring"))) {
      expect(line).not.toContain("|");
    }
  });

  it("strips line breaks from the deck name", () => {
    const text = writeDck({ name: "Two\nlines\r", commanders: ["Krenko, Mob Boss"], cards: [] });
    expect(text.startsWith("[metadata]\nName=Two lines\n[Commander]")).toBe(true);
  });

  it("rejects a name that would break the line format", () => {
    expect(() =>
      writeDck({ name: "Bad", commanders: ["Krenko, Mob Boss"], cards: [{ name: "A|B", qty: 1 }] }),
    ).toThrow(/A\|B/);
    expect(() =>
      writeDck({ name: "Bad", commanders: ["Krenko, Mob Boss"], cards: [{ name: "A\nB", qty: 1 }] }),
    ).toThrow();
  });

  it("rejects a quantity that is not a positive integer", () => {
    for (const qty of [0, -1, 1.5, Number.NaN]) {
      expect(() =>
        writeDck({ name: "Bad", commanders: ["Krenko, Mob Boss"], cards: [{ name: "Island", qty }] }),
      ).toThrow(/qty/);
    }
  });

  it("rejects a deck without a commander", () => {
    expect(() => writeDck({ name: "None", commanders: [], cards: [] })).toThrow(/commander/);
  });
});

describe("forgeName", () => {
  it("keeps a normal card name", () => {
    expect(forgeName({ name: "Sol Ring", layout: "normal" })).toBe("Sol Ring");
  });

  it("uses the front face for a transforming double-faced card", () => {
    expect(forgeName({ name: "Delver of Secrets // Insectile Aberration", layout: "transform" })).toBe(
      "Delver of Secrets",
    );
  });

  it("uses the front face for a modal double-faced card", () => {
    expect(forgeName({ name: "Agadeem's Awakening // Agadeem, the Undercrypt", layout: "modal_dfc" })).toBe(
      "Agadeem's Awakening",
    );
  });

  it("uses the front face for adventure, flip and meld cards", () => {
    expect(forgeName({ name: "Bonecrusher Giant // Stomp", layout: "adventure" })).toBe("Bonecrusher Giant");
    expect(forgeName({ name: "Akki Lavarunner // Tok-Tok, Volcano Born", layout: "flip" })).toBe(
      "Akki Lavarunner",
    );
    expect(forgeName({ name: "Bruna, the Fading Light", layout: "meld" })).toBe("Bruna, the Fading Light");
  });

  it("keeps both halves of a split card joined with ' // '", () => {
    expect(forgeName({ name: "Fire // Ice", layout: "split" })).toBe("Fire // Ice");
    expect(forgeName({ name: "Commit // Memory", layout: "split" })).toBe("Commit // Memory");
  });

  it("keeps commas and apostrophes", () => {
    expect(forgeName({ name: "Atraxa, Praetors' Voice", layout: "normal" })).toBe("Atraxa, Praetors' Voice");
  });
});
