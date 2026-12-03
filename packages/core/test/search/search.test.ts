import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import { compileQuery, parseQuery, search } from "../../src/search/index.ts";
import { SEARCH_FIXTURES } from "./fixtures.ts";

const names = (cards: readonly CompactCard[]): string[] => cards.map((c) => c.name).sort();
const run = (q: string): string[] => names(search(SEARCH_FIXTURES, q));

const BASICS = ["Plains", "Island", "Swamp", "Mountain", "Forest"];
const INSTANTS = [
  "Manamorphose",
  "Fire // Ice",
  "Cyclonic Rift",
  "Lightning Bolt",
  "Counterspell",
  "Swords to Plowshares",
  "Booster Tutor",
  "Brazen Borrower // Petty Theft",
];

/** [query, expected matching names over SEARCH_FIXTURES] */
const REFERENCE: ReadonlyArray<readonly [string, readonly string[]]> = [
  // names
  ["sol", ["Sol Ring"]],
  ['!"Sol Ring"', ["Sol Ring"]],
  ["!fire", ["Fire // Ice"]],
  ['"mind sculptor"', ["Jace, the Mind Sculptor"]],
  ["nazgul", ["Nazgûl"]],
  ["NAZGÛL", ["Nazgûl"]],
  ["tyler rose", ["Rose Tyler"]],
  ["name:tide", ["Grist, the Hunger Tide"]],
  ["t:instant -n:e", ["Lightning Bolt", "Cyclonic Rift"]],
  // oracle text
  ['o:"draw a card" mv<=2', ["Thrasios, Triton Hero", "Manamorphose", "Gitaxian Probe"]],
  [
    'oracle:"draw a card"',
    [
      "Thrasios, Triton Hero",
      "Toothy, Imaginary Friend",
      "Manamorphose",
      "Gitaxian Probe",
      "Fire // Ice",
      "Rhystic Study",
      "Keruga, the Macrosage",
    ],
  ],
  ['o:"~ deals 3 damage"', ["Lightning Bolt", "Dragon's Approach", "Mana Crypt"]],
  ['o:"~ can be your commander"', ["Tevesh Szat, Doom of Fools", "Teferi, Temporal Archmage"]],
  ["o:/deals \\d damage/", ["Lightning Bolt", "Dragon's Approach", "Mana Crypt", "Fire // Ice"]],
  // types
  [
    "t:legendary t:planeswalker",
    [
      "Tevesh Szat, Doom of Fools",
      "Grist, the Hunger Tide",
      "Teferi, Temporal Archmage",
      "Jace, the Mind Sculptor",
    ],
  ],
  ['type:"time lord"', ["The Tenth Doctor"]],
  // colour
  [
    "id<=wu t:legendary",
    [
      "Rose Tyler",
      "Hargilde, Kindly Runechanter",
      "Toothy, Imaginary Friend",
      "Teferi, Temporal Archmage",
      "Jace, the Mind Sculptor",
    ],
  ],
  ["c:rg -c:w", ["Jegantha, the Wellspring", "Manamorphose"]],
  ["c:rg", ["Jegantha, the Wellspring", "Manamorphose", "Transguild Courier"]],
  ["c=rg", ["Jegantha, the Wellspring", "Manamorphose"]],
  [
    "c<=rg t:creature",
    [
      "Dryad Arbor",
      "Seven Dwarves",
      "Rograkh, Son of Rohgahh",
      "Dockside Extortionist",
      "Pir, Imaginative Rascal",
      "Wilson, Refined Grizzly",
      "Birds of Paradise",
      "Tarmogoyf",
      "Grizzly Bears",
      "Jegantha, the Wellspring",
    ],
  ],
  ["c>=ub", ["Atraxa, Praetors' Voice", "Transguild Courier"]],
  [
    "c<wu t:instant",
    ["Counterspell", "Cyclonic Rift", "Swords to Plowshares", "Brazen Borrower // Petty Theft"],
  ],
  [
    "color>g t:creature",
    [
      "Atraxa, Praetors' Voice",
      "Thrasios, Triton Hero",
      "Keruga, the Macrosage",
      "Jegantha, the Wellspring",
      "Transguild Courier",
      "Kitchen Finks",
    ],
  ],
  ["c:m t:instant", ["Manamorphose", "Fire // Ice"]],
  ["c:c t:artifact", ["Sol Ring", "Arcane Signet", "Mana Crypt", "Black Lotus"]],
  ["c:colorless -t:land", ["Sol Ring", "Arcane Signet", "Mana Crypt", "Black Lotus"]],
  ["c:white -t:land mv=1", ["Swords to Plowshares"]],
  [
    "c=2 t:creature",
    [
      "Thrasios, Triton Hero",
      "Tymna the Weaver",
      "Wernog, Rider's Chaplain",
      "Hargilde, Kindly Runechanter",
      "The Tenth Doctor",
      "Lutri, the Spellchaser",
      "Keruga, the Macrosage",
      "Jegantha, the Wellspring",
      "Kitchen Finks",
    ],
  ],
  [
    "id:esper t:legendary",
    [
      "Tymna the Weaver",
      "Tevesh Szat, Doom of Fools",
      "Toothy, Imaginary Friend",
      "Wernog, Rider's Chaplain",
      "Hargilde, Kindly Runechanter",
      "Rose Tyler",
      "Teferi, Temporal Archmage",
      "Jace, the Mind Sculptor",
    ],
  ],
  ["id>=esper", ["Atraxa, Praetors' Voice", "Transguild Courier", "Jegantha, the Wellspring"]],
  ["identity=gruul", ["Manamorphose"]],
  [
    "ci:simic t:land",
    ["Island", "Forest", "Snow-Covered Forest", "Wastes", "Command Tower", "Breeding Pool", "Dryad Arbor"],
  ],
  ["id:c", ["Wastes", "Command Tower", "Sol Ring", "Arcane Signet", "Mana Crypt", "Black Lotus"]],
  ["id:m t:land", ["Bayou", "Breeding Pool"]],
  [
    "id<=jeskai t:instant",
    [
      "Fire // Ice",
      "Cyclonic Rift",
      "Lightning Bolt",
      "Counterspell",
      "Swords to Plowshares",
      "Brazen Borrower // Petty Theft",
    ],
  ],
  // mana cost
  // generic mana is a quantity: a {3}{U} cost contains {2}{U}
  [
    "m:{2}{u}",
    [
      "Rhystic Study",
      "Hargilde, Kindly Runechanter",
      "Jace, the Mind Sculptor",
      "Toothy, Imaginary Friend",
      "The Tenth Doctor",
      "Teferi, Temporal Archmage",
    ],
  ],
  ["m=1g", ["Wilson, Refined Grizzly", "Tarmogoyf", "Grizzly Bears"]],
  ["m>{1}{g}", ["Pir, Imaginative Rascal", "Raised by Giants", "Grist, the Hunger Tide", "Cultivate"]],
  ["m:{0}", ["Mana Crypt", "Black Lotus", "Rograkh, Son of Rohgahh"]],
  // multi-face costs match per face
  ["m={1}{u}", ["Persistent Petitioners", "Fire // Ice", "Cyclonic Rift", "Brazen Borrower // Petty Theft"]],
  ["m:{u/g}", ["Keruga, the Macrosage"]],
  ["mana:{r/g}", ["Jegantha, the Wellspring", "Manamorphose"]],
  [
    "m:uu",
    [
      "Teferi, Temporal Archmage",
      "Jace, the Mind Sculptor",
      "Brazen Borrower // Petty Theft",
      "Counterspell",
    ],
  ],
  ["m={u}{u}", ["Counterspell"]],
  ["m:{2/w}", ["Spectral Procession"]],
  ["m:{u/p}", ["Gitaxian Probe"]],
  ["m:x", ["Shatterskull Smashing // Shatterskull, the Hammer Pass"]],
  // mana value
  ["mv=0 -t:land", ["Mana Crypt", "Black Lotus", "Rograkh, Son of Rohgahh"]],
  ["cmc>=6", ["Raised by Giants", "Teferi, Temporal Archmage", "Spectral Procession"]],
  [
    "mv:odd t:instant",
    ["Lightning Bolt", "Swords to Plowshares", "Booster Tutor", "Brazen Borrower // Petty Theft"],
  ],
  ["mv:even t:sorcery", ["Spectral Procession", "Shatterskull Smashing // Shatterskull, the Hammer Pass"]],
  ["mv!=2 t:instant c:u", ["Brazen Borrower // Petty Theft", "Fire // Ice"]],
  // power, toughness, loyalty
  ["pow>=4 tou<pow", ["Keruga, the Macrosage"]],
  ["pow>=4", ["Atraxa, Praetors' Voice", "Keruga, the Macrosage", "Jegantha, the Wellspring"]],
  [
    "tou>pow",
    [
      "Rograkh, Son of Rohgahh",
      "Thrasios, Triton Hero",
      "Persistent Petitioners",
      "Nazgûl",
      "Wernog, Rider's Chaplain",
      "Hargilde, Kindly Runechanter",
      "The Tenth Doctor",
      "Birds of Paradise",
      "Dockside Extortionist",
      "Tarmogoyf",
    ],
  ],
  [
    "power>toughness",
    ["Lutri, the Spellchaser", "Kitchen Finks", "Brazen Borrower // Petty Theft", "Keruga, the Macrosage"],
  ],
  ["pow=0", ["Rograkh, Son of Rohgahh", "Birds of Paradise", "Tarmogoyf"]],
  ["loy>=4", ["Tevesh Szat, Doom of Fools", "Teferi, Temporal Archmage"]],
  ["loyalty=3", ["Grist, the Hunger Tide", "Jace, the Mind Sculptor"]],
  // legality
  ["f:commander t:artifact", ["Sol Ring", "Arcane Signet", "Transguild Courier"]],
  ["banned:commander", ["Mana Crypt", "Black Lotus", "Dockside Extortionist"]],
  ["-format:commander", ["Mana Crypt", "Black Lotus", "Dockside Extortionist", "Booster Tutor"]],
  [
    "legal:pauper t:creature",
    [
      "Shadowborn Apostle",
      "Persistent Petitioners",
      "Seven Dwarves",
      "Rograkh, Son of Rohgahh",
      "Syndic of Tithes",
      "Delver of Secrets // Insectile Aberration",
      "Grizzly Bears",
    ],
  ],
  [
    "f:pdh t:instant",
    [
      "Manamorphose",
      "Fire // Ice",
      "Cyclonic Rift",
      "Lightning Bolt",
      "Counterspell",
      "Swords to Plowshares",
    ],
  ],
  [
    "f:commander -banned:commander is:commander id:bg",
    [
      "Tevesh Szat, Doom of Fools",
      "Pir, Imaginative Rascal",
      "Wilson, Refined Grizzly",
      "Raised by Giants",
      "Grist, the Hunger Tide",
    ],
  ],
  // is:
  [
    "is:commander c:u",
    [
      "Thrasios, Triton Hero",
      "Atraxa, Praetors' Voice",
      "Toothy, Imaginary Friend",
      "Hargilde, Kindly Runechanter",
      "The Tenth Doctor",
      "Teferi, Temporal Archmage",
      "Lutri, the Spellchaser",
      "Keruga, the Macrosage",
    ],
  ],
  ["is:gc", ["Rhystic Study", "Cyclonic Rift", "Smothering Tithe"]],
  ["is:gamechanger c:w", ["Smothering Tithe"]],
  [
    "is:dfc",
    ["Delver of Secrets // Insectile Aberration", "Shatterskull Smashing // Shatterskull, the Hammer Pass"],
  ],
  ["is:split", ["Fire // Ice"]],
  ["is:adventure", ["Brazen Borrower // Petty Theft"]],
  [
    "is:permanent mv>=5",
    [
      "Teferi, Temporal Archmage",
      "Tevesh Szat, Doom of Fools",
      "Raised by Giants",
      "The Tenth Doctor",
      "Keruga, the Macrosage",
      "Jegantha, the Wellspring",
    ],
  ],
  ["is:spell mv=0", ["Mana Crypt", "Black Lotus", "Rograkh, Son of Rohgahh"]],
  ["is:vanilla", ["Grizzly Bears"]],
  ["not:spell -t:basic", ["Command Tower", "Bayou", "Breeding Pool", "Dryad Arbor"]],
  [
    "-is:spell",
    [...BASICS, "Snow-Covered Forest", "Wastes", "Command Tower", "Bayou", "Breeding Pool", "Dryad Arbor"],
  ],
  // keywords, price, set
  [
    "kw:flying",
    [
      "Atraxa, Praetors' Voice",
      "Birds of Paradise",
      "Delver of Secrets // Insectile Aberration",
      "Brazen Borrower // Petty Theft",
    ],
  ],
  [
    "keyword:partner",
    [
      "Thrasios, Triton Hero",
      "Pir, Imaginative Rascal",
      "Toothy, Imaginary Friend",
      "Wernog, Rider's Chaplain",
      "Hargilde, Kindly Runechanter",
      "Tymna the Weaver",
      "Rograkh, Son of Rohgahh",
      "Tevesh Szat, Doom of Fools",
    ],
  ],
  ["eur<1", ["Arcane Signet", "Command Tower", "Cultivate"]],
  ["eur<=1 t:instant", ["Counterspell"]],
  ["eur>=30", ["Mana Crypt", "Rhystic Study", "Dockside Extortionist", "Jace, the Mind Sculptor"]],
  ["set:2xm", ["Lightning Bolt", "Atraxa, Praetors' Voice", "Birds of Paradise", "Jace, the Mind Sculptor"]],
  ["e:CMM -t:land", ["Sol Ring", "Arcane Signet", "Mana Crypt", "Cultivate"]],
  // boolean structure
  [
    "(t:instant or t:sorcery) c:u",
    ["Gitaxian Probe", "Cyclonic Rift", "Counterspell", "Brazen Borrower // Petty Theft", "Fire // Ice"],
  ],
  ["t:instant OR t:sorcery mv>=6", [...INSTANTS, "Spectral Procession"]],
  [
    "-(c:u or c:w) t:legendary t:creature",
    [
      "Rograkh, Son of Rohgahh",
      "Pir, Imaginative Rascal",
      "Wilson, Refined Grizzly",
      "Jegantha, the Wellspring",
    ],
  ],
  ["r:rare t:enchantment", ["Raised by Giants", "Rhystic Study", "Smothering Tithe"]],
];

describe("search reference queries", () => {
  it("has at least 50 reference queries", () => {
    expect(REFERENCE.length).toBeGreaterThanOrEqual(50);
  });
  for (const [query, expected] of REFERENCE) {
    it(`search: ${query}`, () => {
      expect(run(query)).toEqual([...expected].sort());
    });
  }
});

describe("parseQuery", () => {
  it("builds an AST with implicit AND and OR precedence", () => {
    const { ast, warnings } = parseQuery("a b or c");
    expect(warnings).toEqual([]);
    expect(ast).toEqual({
      type: "or",
      children: [
        {
          type: "and",
          children: [
            { type: "name", value: "a", exact: false },
            { type: "name", value: "b", exact: false },
          ],
        },
        { type: "name", value: "c", exact: false },
      ],
    });
  });

  it("warns about unsupported keys and ignores them instead of throwing", () => {
    const { warnings } = parseQuery("r:rare -rarity:mythic t:elf");
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/r:/);
    expect(run("-r:rare t:planeswalker")).toHaveLength(4);
  });

  it("warns about invalid values", () => {
    expect(parseQuery("mv>abc").warnings).toHaveLength(1);
    expect(parseQuery("c:xyz").warnings).toHaveLength(1);
    expect(parseQuery("f:notaformat").warnings).toHaveLength(1);
    expect(parseQuery("is:flibbet").warnings).toHaveLength(1);
    expect(parseQuery("o:/(/").warnings).toHaveLength(1);
  });

  it("does not resolve keys or values through Object.prototype", () => {
    expect(parseQuery("constructor:x").warnings).toHaveLength(1);
    expect(parseQuery("pow>constructor").warnings).toHaveLength(1);
    expect(run("constructor:x sol")).toEqual(["Sol Ring"]);
  });

  it("refuses regular expressions that could backtrack catastrophically", () => {
    for (const q of ["o:/.*.*.*z/", "o:/(a+)+$/", "o:/(a|aa)*z/", "n:/(\\w)\\1/", `o:/${"a".repeat(201)}/`]) {
      expect(parseQuery(q).warnings, q).toHaveLength(1);
      expect(run(`${q} sol`), q).toEqual(["Sol Ring"]);
    }
    expect(parseQuery("o:/when .* enters.*draw/").warnings).toEqual([]);
    expect(parseQuery("o:/(first|double) strike/").warnings).toEqual([]);
  });

  it("recovers from unbalanced parentheses and quotes", () => {
    expect(parseQuery("(t:instant c:u").warnings).toHaveLength(1);
    expect(run("(t:instant c:u")).toEqual(run("t:instant c:u"));
    expect(parseQuery("t:instant)").warnings).toHaveLength(1);
    expect(run('o:"draw a card')).toEqual(run('o:"draw a card"'));
  });

  it("an empty query matches everything", () => {
    expect(search(SEARCH_FIXTURES, "  ")).toHaveLength(SEARCH_FIXTURES.length);
    expect(parseQuery("").ast).toEqual({ type: "all" });
  });

  it("treats a dangling or as a no-op", () => {
    expect(run("or sol")).toEqual(["Sol Ring"]);
    expect(run("sol or")).toEqual(["Sol Ring"]);
  });
});

describe("unsupported Scryfall syntax warns (T-048)", () => {
  const unsupported = [
    "r:mythic",
    "rarity:rare",
    "r>=rare",
    "is:reprint",
    "not:reprint",
    "is:foil",
    "is:funny",
    "is:fetchland",
    "block:ISD",
    "a:christopher",
    "ft:flying",
    "cn:123",
    "usd>1",
    "tix<1",
    "lang:ja",
    "year>=2020",
    "produces:g",
    "art:squirrel",
  ];
  for (const q of unsupported) {
    it(`warns about ${q} and matches every card`, () => {
      const { warnings } = parseQuery(q);
      expect(warnings, q).toHaveLength(1);
      expect(warnings[0]).toMatch(/ignored/);
      expect(run(q)).toEqual(run(""));
    });
  }

  const supported = [
    "t:creature",
    "c>=r",
    "id<=wu",
    "mv>=3",
    "pow>=2",
    "o:draw",
    "kw:flying",
    "is:commander",
    "is:gc",
    "eur<5",
    "s:mh3",
    "f:commander",
    "-is:dfc",
    "legal:commander",
  ];
  for (const q of supported) {
    it(`no warning for supported ${q}`, () => {
      expect(parseQuery(q).warnings, q).toEqual([]);
    });
  }
});

describe("compileQuery and search", () => {
  it("compiles once into a reusable predicate", () => {
    const isBlueInstant = compileQuery("t:instant c:u");
    expect(SEARCH_FIXTURES.filter(isBlueInstant).map((c) => c.name)).toContain("Counterspell");
    expect(isBlueInstant(SEARCH_FIXTURES[0] as CompactCard)).toBe(false);
  });

  it("respects limit", () => {
    expect(search(SEARCH_FIXTURES, "t:instant", { limit: 3 })).toHaveLength(3);
    expect(search(SEARCH_FIXTURES, "t:instant", { limit: 0 })).toHaveLength(0);
  });

  it("filters 30,000 cards quickly once compiled", () => {
    const big: CompactCard[] = [];
    for (let i = 0; big.length < 30_000; i++) {
      for (const c of SEARCH_FIXTURES) big.push({ ...c, name: `${c.name} ${i}`, oid: `${c.oid}-${i}` });
    }
    big.length = 30_000;
    const queries = [
      "t:creature c:g mv<=3",
      'o:"draw a card" id<=wu',
      "f:commander -banned:commander is:commander id:bg",
      "(t:instant or t:sorcery) c:u pow>=0",
      "bolt",
      "m:{2}{u} eur<5",
    ];
    for (const q of queries) search(big, q); // warm up (builds the per-card index)
    for (const q of queries) {
      const pred = compileQuery(q);
      // Best of three runs, so one GC pause or noisy CI neighbour does not fail the test.
      let best = Number.POSITIVE_INFINITY;
      for (let run = 0; run < 3; run++) {
        const t0 = performance.now();
        big.filter(pred);
        best = Math.min(best, performance.now() - t0);
      }
      expect(best, q).toBeLessThan(150);
    }
  });
});

describe("Scryfall parity fixes (T-037)", () => {
  const mk = (over: Partial<CompactCard>): CompactCard => ({
    oid: "x",
    name: "X",
    layout: "normal",
    mc: "",
    mv: 0,
    type: "Creature",
    text: "",
    ci: "",
    colors: "",
    kw: [],
    leg: {},
    eur: null,
    img: "",
    set: "",
    ...over,
  });
  const hit = (c: CompactCard, q: string): boolean => search([c], q).length === 1;

  it("o: ignores reminder text", () => {
    const c = mk({ text: "Cycling {2} ({2}, Discard this card: Draw a card.)" });
    expect(hit(c, "o:cycling")).toBe(true);
    expect(hit(c, "o:draw")).toBe(false);
  });
  it("o:/regex/ anchors per line, after reminder text is removed", () => {
    const c = mk({ text: "({W/B} can be paid with either {W} or {B}.)\nFlying" });
    expect(hit(c, "o:/^Flying/")).toBe(true);
  });
  it("~ matches 'this creature', a short legendary name and the full name", () => {
    expect(hit(mk({ text: "When this creature enters, draw a card." }), 'o:"when ~ enters"')).toBe(true);
    const tourach = mk({ name: "Tourach, Dread Cantor", text: "When Tourach enters, x." });
    expect(hit(tourach, 'o:"when ~ enters"')).toBe(true);
  });
  it("c: matches any face of a transform or modal DFC", () => {
    const dfc = mk({
      layout: "modal_dfc",
      colors: "G",
      ci: "WUBRG",
      faces: [
        { name: "A", mc: "", type: "Creature", text: "", colors: "G" },
        { name: "B", mc: "", type: "Enchantment", text: "", colors: "WUBRG" },
      ],
    });
    expect(hit(dfc, "c:wu")).toBe(true);
    expect(hit(dfc, "c:m")).toBe(true);
  });
  it("m: reads every face's cost", () => {
    const dfc = mk({
      layout: "modal_dfc",
      mc: "{B}",
      faces: [
        { name: "A", mc: "{B}", type: "Creature", text: "" },
        { name: "B", mc: "{2}{G}{G}", type: "Creature", text: "" },
      ],
    });
    expect(hit(dfc, "m:{G}{G}")).toBe(true);
  });
  it("is:phyrexian sees symbols in rules text; is:commander includes Backgrounds", () => {
    expect(hit(mk({ text: "Equip {B/P}{B/P}" }), "is:phyrexian")).toBe(true);
    const bg = mk({
      type: "Legendary Enchantment — Background",
      text: "Commander creatures you own have haste.",
    });
    expect(hit(bg, "is:commander")).toBe(true);
  });
  it("is:vanilla uses the front face and ignores reminder-only text", () => {
    expect(hit(mk({ text: "({S} can be paid with one mana from a snow source.)" }), "is:vanilla")).toBe(true);
    const dfc = mk({
      layout: "transform",
      faces: [
        { name: "A", mc: "", type: "Creature", text: "Trample" },
        { name: "B", mc: "", type: "Creature", text: "" },
      ],
    });
    expect(hit(dfc, "is:vanilla")).toBe(false);
  });
});
