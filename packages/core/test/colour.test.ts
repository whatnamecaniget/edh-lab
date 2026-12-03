import { describe, expect, it } from "vitest";
import { computeColourIdentity, isSubsetIdentity, normaliseColours } from "../src/colour.ts";
import * as F from "./fixtures/cards.ts";
import { ALL_FIXTURES, card, leg } from "./fixtures/cards.ts";

describe("computeColourIdentity", () => {
  it.each(ALL_FIXTURES.map((c) => [c.name, c] as const))(
    "CR 903.4: computed colour identity of %s agrees with Scryfall ci",
    (_name, c) => {
      expect(computeColourIdentity(c)).toBe(c.ci);
    },
  );

  it("CR 903.4: mana symbols in the mana cost define colour identity (Atraxa is WUBG)", () => {
    expect(computeColourIdentity(F.atraxa)).toBe("WUBG");
  });

  it("CR 903.4: generic and colourless {C} symbols add no colour (Sol Ring, Wastes)", () => {
    expect(computeColourIdentity(F.solRing)).toBe("");
    expect(computeColourIdentity(F.wastes)).toBe("");
  });

  it("CR 903.4: snow {S} and {X} symbols add no colour", () => {
    const snowy = card({
      name: "Test Snow Spell",
      mc: "{X}{S}",
      mv: 1,
      type: "Snow Sorcery",
      text: "{S}: Do nothing.",
      ci: "",
      leg: leg([]),
    });
    expect(computeColourIdentity(snowy)).toBe("");
  });

  it("CR 903.4: mana symbols in rules text count (Jegantha adds {W}{U}{B}{R}{G})", () => {
    expect(computeColourIdentity(F.jegantha)).toBe("WUBRG");
  });

  it("CR 903.4: hybrid symbols count both colours (Kitchen Finks is WG)", () => {
    expect(computeColourIdentity(F.kitchenFinks)).toBe("WG");
  });

  it("CR 903.4: hybrid symbols count both colours (Manamorphose is RG)", () => {
    expect(computeColourIdentity(F.manamorphose)).toBe("RG");
  });

  it("CR 903.4: Phyrexian mana symbols count their colour (Gitaxian Probe is U)", () => {
    expect(computeColourIdentity(F.gitaxianProbe)).toBe("U");
  });

  it("CR 903.4: Phyrexian hybrid symbols count both colours", () => {
    const ph = card({
      name: "Test Phyrexian Hybrid",
      mc: "{1}{G/U/P}",
      mv: 2,
      type: "Instant",
      text: "Draw a card.",
      ci: "UG",
      leg: leg([]),
    });
    expect(computeColourIdentity(ph)).toBe("UG");
  });

  it("CR 903.4: monocoloured hybrid {2/W} counts its colour (Spectral Procession is W)", () => {
    expect(computeColourIdentity(F.spectralProcession)).toBe("W");
  });

  it("CR 903.4: a colour indicator defines colour identity (Rograkh costs {0} and is R)", () => {
    expect(computeColourIdentity(F.rograkh)).toBe("R");
  });

  it("CR 903.4: a colour indicator on a land counts (Dryad Arbor is G)", () => {
    expect(computeColourIdentity(F.dryadArbor)).toBe("G");
  });

  it("CR 903.4: a characteristic-defining ability that sets colour counts (Transguild Courier is WUBRG)", () => {
    expect(computeColourIdentity(F.transguildCourier)).toBe("WUBRG");
  });

  it("CR 903.4c: reminder text is ignored (Syndic of Tithes' extort {W/B} does not add B)", () => {
    expect(computeColourIdentity(F.syndicOfTithes)).toBe("W");
  });

  it("CR 903.4c: reminder text is ignored (overload reminder on Cyclonic Rift)", () => {
    const onlyReminder = card({
      name: "Test Reminder",
      mc: "{1}",
      mv: 1,
      type: "Artifact",
      text: "Test keyword (You may pay {R}{G}.)",
      ci: "",
      leg: leg([]),
    });
    expect(computeColourIdentity(onlyReminder)).toBe("");
    expect(computeColourIdentity(F.cyclonicRift)).toBe("U");
  });

  it("CR 903.4d: the back face of a double-faced card is included (colour indicator on Insectile Aberration)", () => {
    const backOnly = {
      ...F.delver,
      mc: "",
      faces: F.delver.faces?.map((f, i) => (i === 0 ? { ...f, mc: "" } : f)),
    };
    expect(computeColourIdentity(backOnly)).toBe("U");
  });

  it("CR 903.4: both halves of a split card count (Fire // Ice is UR)", () => {
    expect(computeColourIdentity(F.fireIce)).toBe("UR");
  });

  it("CR 903.4: the adventure half counts (Brazen Borrower // Petty Theft is U)", () => {
    const red = {
      ...F.brazenBorrower,
      faces: F.brazenBorrower.faces?.map((f, i) => (i === 1 ? { ...f, mc: "{1}{R}" } : f)),
    };
    expect(computeColourIdentity(F.brazenBorrower)).toBe("U");
    expect(computeColourIdentity(red)).toBe("UR");
  });

  it("CR 903.5d: like Scryfall, basic land types count towards identity (Bayou is BG although its text is reminder text)", () => {
    expect(computeColourIdentity(F.bayou)).toBe("BG");
  });

  it("CR 903.4: strictly, basic land types add no colour (Bayou is colourless, Dryad Arbor is G by its indicator)", () => {
    const strict = { basicLandTypes: false };
    expect(computeColourIdentity(F.bayou, strict)).toBe("");
    expect(computeColourIdentity(F.forest, strict)).toBe("");
    expect(computeColourIdentity(F.dryadArbor, strict)).toBe("G");
  });

  it("CR 903.4: Command Tower's 'commander's color identity' text adds no colour", () => {
    expect(computeColourIdentity(F.commandTower)).toBe("");
    expect(computeColourIdentity(F.arcaneSignet)).toBe("");
  });
});

describe("normaliseColours", () => {
  it("CR 105.1: colours are normalised to WUBRG order without duplicates", () => {
    expect(normaliseColours("GWUBWG")).toBe("WUBG");
    expect(normaliseColours(["R", "U"])).toBe("UR");
  });

  it("CR 105.1: colourless and unknown letters are dropped, case is ignored", () => {
    expect(normaliseColours("cgx")).toBe("G");
    expect(normaliseColours("")).toBe("");
  });
});

describe("isSubsetIdentity", () => {
  it("CR 903.5c: a colour identity is within another when every colour is found in it", () => {
    expect(isSubsetIdentity("WG", "WUBG")).toBe(true);
    expect(isSubsetIdentity("R", "WUBG")).toBe(false);
  });

  it("CR 903.5c: a colourless identity is within every identity, including colourless", () => {
    expect(isSubsetIdentity("", "")).toBe(true);
    expect(isSubsetIdentity("", "B")).toBe(true);
    expect(isSubsetIdentity("B", "")).toBe(false);
  });

  it("CR 903.5c: subset check ignores letter order", () => {
    expect(isSubsetIdentity("GW", "WG")).toBe(true);
  });
});
