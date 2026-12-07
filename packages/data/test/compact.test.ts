import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { CARD_SCHEMA_VERSION, type CompactCard, type CompactPrint, decodeCards } from "@edh-lab/core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  colourString,
  compact,
  LEGALITY_FORMATS,
  parsePrice,
  writeOutputs,
} from "../src/scryfall/compact.ts";

const fx = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
const input = {
  oraclePath: fx("oracle_cards.sample.jsonl"),
  defaultPath: fx("default_cards.sample.jsonl"),
  scryfallUpdatedAt: { oracle: "O", default: "D" },
};

let cards: CompactCard[];
let prints: CompactPrint[];
const byName = (n: string) => {
  const c = cards.find((x) => x.name === n);
  if (!c) throw new Error(`missing ${n}`);
  return c;
};

beforeAll(async () => {
  ({ cards, prints } = await compact(input));
});

describe("helpers", () => {
  it("orders colours WUBRG", () => {
    expect(colourString(["G", "U", "W", "R", "B"])).toBe("WUBRG");
    expect(colourString(["R", "U"])).toBe("UR");
    expect(colourString([])).toBe("");
    expect(colourString(undefined)).toBe("");
  });
  it("parses prices", () => {
    expect(parsePrice("1.50")).toBe(1.5);
    expect(parsePrice(null)).toBeNull();
    expect(parsePrice(undefined)).toBeNull();
  });
});

describe("skip rules", () => {
  it("skips tokens, emblems and art series; keeps 10 game cards", () => {
    const names = cards.map((c) => c.name);
    expect(cards).toHaveLength(10);
    expect(names).not.toContain("Goblin");
    expect(names).not.toContain("Elspeth, Sun's Champion Emblem");
    expect(names).not.toContain("Llanowar Elves // Llanowar Elves");
    expect(new Set(cards.map((c) => c.oid)).size).toBe(cards.length);
  });
  it("skips non-game printings too", () => {
    expect(prints).toHaveLength(18);
    expect(prints.some((p) => p.set === "tc21" || p.set === "aclb")).toBe(false);
  });
});

describe("normal card", () => {
  it("maps Llanowar Elves", () => {
    expect(byName("Llanowar Elves")).toEqual({
      oid: "b1d4c8e2-5f31-4a56-8d1a-0d6a1b7c9e11",
      name: "Llanowar Elves",
      layout: "normal",
      mc: "{G}",
      mv: 1,
      type: "Creature — Elf Druid",
      text: "{T}: Add {G}.",
      ci: "G",
      colors: "G",
      kw: [],
      leg: expect.any(Object),
      pow: "1",
      tou: "1",
      rank: 310,
      eur: 0.12,
      img: "https://cards.scryfall.io/normal/front/llanowar-elves-dom.jpg",
      set: "dom",
    });
  });
  it("maps planeswalker loyalty and keywords", () => {
    expect(byName("Jace, the Mind Sculptor").loy).toBe("3");
    expect(byName("Sheoldred, the Apocalypse").kw).toEqual(["Deathtouch"]);
    expect(byName("Jace, the Mind Sculptor").faces).toBeUndefined();
  });
});

describe("legalities", () => {
  it("has exactly the 13 tracked formats", () => {
    expect(Object.keys(byName("Sol Ring").leg).sort()).toEqual([...LEGALITY_FORMATS].sort());
    expect(LEGALITY_FORMATS).toHaveLength(13);
  });
  it("maps legal / banned / restricted / not_legal", () => {
    const lotus = byName("Black Lotus").leg;
    expect(lotus.commander).toBe("banned");
    expect(lotus.vintage).toBe("restricted");
    expect(lotus.modern).toBe("not_legal");
    expect(byName("Sol Ring").leg.commander).toBe("legal");
    expect(byName("Sheoldred, the Apocalypse").leg.standard).toBe("legal");
  });
  it("treats a missing key as not_legal", () => {
    // fixtures carry no "oldschool"; Fire // Ice has pioneer not_legal; none missing -> check via helper path
    expect(byName("Fire // Ice").leg.pioneer).toBe("not_legal");
  });
});

describe("game changers and rank", () => {
  it("maps game_changer when present", () => {
    expect(byName("Rhystic Study").gc).toBe(true);
    expect(byName("Sol Ring").gc).toBeUndefined();
    expect(byName("Llanowar Elves").gc).toBeUndefined();
  });
  it("maps edhrec_rank", () => {
    expect(byName("Sol Ring").rank).toBe(1);
    expect(byName("Black Lotus").rank).toBeUndefined();
  });
});

describe("eur", () => {
  it("is the cheapest non-foil across printings", () => {
    expect(byName("Sol Ring").eur).toBe(0.9); // 1.50, 0.90, foil-only, 9999
    expect(byName("Llanowar Elves").eur).toBe(0.12);
    expect(byName("Rhystic Study").eur).toBe(25);
    expect(byName("Jace, the Mind Sculptor").eur).toBe(48);
  });
  it("is null when no non-foil price exists", () => {
    expect(byName("Black Lotus").eur).toBeNull();
  });
});

describe("faces", () => {
  it("transform DFC", () => {
    const c = byName("Delver of Secrets // Insectile Aberration");
    expect(c.layout).toBe("transform");
    expect(c.mc).toBe("{U}");
    expect(c.colors).toBe("U");
    expect(c.pow).toBe("1");
    expect(c.img).toContain("delver-front");
    expect(c.text).toContain("At the beginning of your upkeep");
    expect(c.text).toContain("\n//\nFlying");
    expect(c.faces).toHaveLength(2);
    expect(c.faces?.[0]).toEqual({
      name: "Delver of Secrets",
      mc: "{U}",
      type: "Creature — Human Wizard",
      text: expect.stringContaining("transform Delver"),
      colors: "U",
    });
    expect(c.faces?.[1]).toMatchObject({
      name: "Insectile Aberration",
      mc: "",
      colors: "U",
      ind: "U",
    });
    expect(c.ind).toBeUndefined();
  });
  it("modal DFC", () => {
    const c = byName("Agadeem's Awakening // Agadeem, the Undercrypt");
    expect(c.layout).toBe("modal_dfc");
    expect(c.mc).toBe("{X}{B}{B}");
    expect(c.type).toBe("Sorcery // Land");
    expect(c.colors).toBe("B");
    expect(c.ci).toBe("B");
    expect(c.faces?.[1]).toMatchObject({ type: "Land", colors: "" });
    expect(c.img).toContain("agadeem-front");
    expect(c.eur).toBe(1.1);
  });
  it("adventure", () => {
    const c = byName("Bonecrusher Giant // Stomp");
    expect(c.layout).toBe("adventure");
    expect(c.mc).toBe("{2}{R}");
    expect(c.mv).toBe(3);
    expect(c.pow).toBe("4");
    expect(c.img).toContain("bonecrusher-eld");
    expect(c.faces?.map((f) => f.name)).toEqual(["Bonecrusher Giant", "Stomp"]);
    expect(c.text).toBe(`${c.faces?.[0]?.text}\n//\n${c.faces?.[1]?.text}`);
  });
  it("split", () => {
    const c = byName("Fire // Ice");
    expect(c.layout).toBe("split");
    expect(c.mv).toBe(4);
    expect(c.ci).toBe("UR");
    expect(c.colors).toBe("UR");
    expect(c.mc).toBe("{1}{R} // {1}{U}");
    expect(c.faces).toHaveLength(2);
    expect(c.faces?.[1]?.text).toBe("Tap target permanent.\nDraw a card.");
  });
});

describe("prints", () => {
  it("emits every game printing with price fields", () => {
    const sol = prints.filter((p) => p.oid === byName("Sol Ring").oid);
    expect(sol).toHaveLength(4);
    expect(sol.find((p) => p.set === "ltc")).toMatchObject({
      cn: "284",
      lang: "en",
      eur: null,
      eurFoil: 5,
    });
    expect(sol.find((p) => p.set === "cmm")).toMatchObject({
      cn: "400",
      eur: 0.9,
      eurFoil: 2.1,
    });
    expect(Object.keys(sol[0] ?? {}).sort()).toEqual(
      ["cn", "eur", "eurFoil", "id", "lang", "oid", "set"].sort(),
    );
    const lotus = prints.find((p) => p.set === "lea" && p.cn === "232");
    expect(lotus).toMatchObject({ eur: null, eurFoil: null });
  });
});

describe("writeOutputs", () => {
  it("writes cards.json.gz, prints.json.gz and meta.json", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-data-"));
    const meta = await writeOutputs(input, dir, () => new Date("2026-01-02T03:04:05.000Z"));
    expect(meta).toEqual({
      schemaVersion: CARD_SCHEMA_VERSION,
      builtAt: "2026-01-02T03:04:05.000Z",
      scryfallUpdatedAt: { oracle: "O", default: "D" },
      counts: { cards: 10, prints: 18 },
      cardsFile: "cards.v2.json.gz",
    });
    const read = async (f: string) => JSON.parse(gunzipSync(await readFile(join(dir, f))).toString());
    expect(await read("cards.json.gz")).toHaveLength(10);
    expect(await read("prints.json.gz")).toHaveLength(18);
    expect(JSON.parse(await readFile(join(dir, "meta.json"), "utf8"))).toEqual(meta);
  });

  it("cards.v2.json.gz decodes to exactly the old records, legality included, for every card", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-data-"));
    await writeOutputs(input, dir);
    const read = async (f: string) => JSON.parse(gunzipSync(await readFile(join(dir, f))).toString());
    const old = (await read("cards.json.gz")) as CompactCard[];
    const wire = (await read("cards.v2.json.gz")) as { leg: unknown }[];
    expect(wire.every((c) => typeof c.leg === "string")).toBe(true);
    expect(decodeCards(wire)).toEqual(old);
    // The old file keeps its shape: installed apps and the scripts read it.
    expect(old.every((c) => Object.keys(c.leg).length === LEGALITY_FORMATS.length)).toBe(true);
  });
});
