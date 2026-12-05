import { describe, expect, it } from "vitest";
import { forgeName } from "../../src/dck.ts";
import { deckFiles, doNothingDeck, layoutsFor, toDckDeck } from "../../src/run/decks.ts";
import { pickForgeJar } from "../../src/run/jar.ts";
import { deck, gauntlet, PINNED_JAR } from "./helpers.ts";

describe("forgeName (layouts added after T-070)", () => {
  it("uses the front face of a 'prepare' card (creature with a spell half, keyed like an adventure)", () => {
    expect(forgeName({ name: "Adventurous Eater // Have a Bite", layout: "prepare" })).toBe(
      "Adventurous Eater",
    );
  });

  it("keeps both halves of a room (Scryfall layout split)", () => {
    expect(forgeName({ name: "Bottomless Pool // Locker Room", layout: "split" })).toBe(
      "Bottomless Pool // Locker Room",
    );
  });
});

describe("toDckDeck", () => {
  const d = {
    ...deck("x"),
    companion: { oid: "comp", name: "Lurrus of the Dream-Den" },
    cards: [
      { oid: "split", name: "Fire // Ice", qty: 1 },
      { oid: "room", name: "Unholy Annex // Ritual Chamber", qty: 1 },
      { oid: "dfc", name: "Delver of Secrets // Insectile Aberration", qty: 1 },
      { oid: "prep", name: "Maelstrom Artisan // Rocket Volley", qty: 1 },
      { oid: "forest", name: "Forest", qty: 95 },
    ],
  };
  const layouts = { split: "split", room: "split", dfc: "transform", prep: "prepare" };

  it("maps every name through forgeName with the card's layout", () => {
    const dck = toDckDeck(d, layouts);
    expect(dck.cards.map((c) => c.name)).toEqual([
      "Fire // Ice",
      "Unholy Annex // Ritual Chamber",
      "Delver of Secrets",
      "Maelstrom Artisan",
      "Forest",
    ]);
    expect(dck.commanders).toEqual(["Commander x"]);
    expect(dck.companion).toBe("Lurrus of the Dream-Den");
  });

  it("without a layout a ' // ' name falls back to its front face", () => {
    expect(toDckDeck(d).cards[0]?.name).toBe("Fire");
  });
});

describe("deckFiles", () => {
  it("names files by index and uses the deck id as Name= when the name is taken (a Name= is always a name or an id)", () => {
    const g = gauntlet([deck("a"), { ...deck("b"), name: "Deck a" }, deck("c")]);
    const files = deckFiles(g);
    expect(files.map((f) => f.file)).toEqual(["d001.dck", "d002.dck", "d003.dck"]);
    expect(files[0]?.text).toContain("Name=Deck a\n");
    expect(files[1]?.text).toContain("Name=b\n");
    expect(files[0]?.cardNames).toContain("Commander a");
  });

  it("falls back to '<id> (n)' only when a deck's id is another deck's name", () => {
    const g = gauntlet([
      { ...deck("a"), name: "b" },
      { ...deck("b"), name: "b" },
    ]);
    expect(deckFiles(g).map((f) => /^Name=(.*)$/m.exec(f.text)?.[1])).toEqual(["b", "b (2)"]);
  });

  it("throws on a repeated deck id", () => {
    expect(() => deckFiles(gauntlet([deck("a"), deck("a")]))).toThrow(/twice/);
  });

  it("writes the do-nothing deck: 99 Wastes under a commander they can never pay for", () => {
    const [f] = deckFiles(gauntlet([doNothingDeck("calibration-idle-1", 1)]));
    expect(f?.text).toBe("[metadata]\nName=Do nothing 1\n[Commander]\n1 Progenitus\n[Main]\n99 Wastes\n");
  });
});

describe("layoutsFor", () => {
  it("keeps only non-normal layouts of cards the decks use", () => {
    const g = gauntlet([{ ...deck("a"), cards: [{ oid: "s", name: "Fire // Ice", qty: 1 }] }]);
    const cards = [
      { oid: "s", layout: "split" },
      { oid: "other", layout: "transform" },
      { oid: "cmd-a", layout: "normal" },
    ];
    expect(layoutsFor(g, cards)).toEqual({ s: "split" });
  });
});

describe("pickForgeJar", () => {
  it("prefers the pinned jar over the first desktop jar in the dir", () => {
    const files = ["forge-gui-desktop-1.9.0-jar-with-dependencies.jar", PINNED_JAR, "res"];
    expect(pickForgeJar(files, PINNED_JAR)).toBe(PINNED_JAR);
  });

  it("falls back to the first desktop jar, or null", () => {
    const old = "forge-gui-desktop-1.9.0-jar-with-dependencies.jar";
    expect(pickForgeJar([old, "res"], PINNED_JAR)).toBe(old);
    expect(pickForgeJar(["res"], PINNED_JAR)).toBeNull();
  });
});
