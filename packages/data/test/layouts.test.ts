import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compact, oracleIdOf } from "../src/scryfall/compact.ts";
import type { ScryfallCard } from "../src/scryfall/types.ts";

const base = { object: "card", lang: "en", set: "tst", legalities: {}, color_identity: [] };
const card = (o: Partial<ScryfallCard> & { id: string; name: string; layout: string }) =>
  ({ ...base, collector_number: "1", cmc: 2, ...o }) as ScryfallCard;

const FRONT_OID = "11111111-0000-4000-8000-000000000001";
const BACK_OID = "11111111-0000-4000-8000-000000000002";

const reversible = card({
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  name: "Front // Back",
  layout: "reversible_card",
  card_faces: [
    {
      name: "Front",
      oracle_id: FRONT_OID,
      mana_cost: "{1}{R}",
      type_line: "Creature — Goblin",
      oracle_text: "Haste",
      power: "2",
      toughness: "1",
      image_uris: { normal: "https://img/front.jpg" },
    },
    {
      name: "Back",
      oracle_id: BACK_OID,
      mana_cost: "{1}{R}",
      type_line: "Creature — Goblin",
      oracle_text: "Haste",
      image_uris: { normal: "https://img/back.jpg" },
    },
  ],
  prices: { eur: "0.50" },
});
const noId = (layout: string, id: string) => card({ id, name: layout, layout });
const withOid = (layout: string, n: number) =>
  card({
    id: `bbbbbbbb-0000-4000-8000-00000000000${n}`,
    oracle_id: `22222222-0000-4000-8000-00000000000${n}`,
    name: `Card ${layout}`,
    layout,
    type_line: "Creature — Test",
    mana_cost: "{1}",
  });

const rows = [
  reversible,
  withOid("front_card", 1),
  withOid("prepare", 2),
  withOid("host", 3),
  withOid("augment", 4),
  withOid("token", 5),
  withOid("art_series", 6),
  noId("mystery", "cccccccc-0000-4000-8000-000000000001"),
];

async function run(log?: (m: string) => void) {
  const dir = await mkdtemp(join(tmpdir(), "edh-layouts-"));
  const path = join(dir, "x.jsonl");
  await writeFile(path, `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`);
  return compact({
    oraclePath: path,
    defaultPath: path,
    scryfallUpdatedAt: { oracle: "O", default: "D" },
    log,
  });
}

describe("layouts", () => {
  it("takes oracle_id from the first face when there is no top-level one", () => {
    expect(oracleIdOf(reversible)).toBe(FRONT_OID);
    expect(oracleIdOf(withOid("normal", 1))).toBe("22222222-0000-4000-8000-000000000001");
    expect(oracleIdOf(noId("x", "y"))).toBeUndefined();
  });

  it("keeps reversible_card, mapped from its first face", async () => {
    const { cards, prints } = await run();
    const c = cards.find((x) => x.layout === "reversible_card");
    expect(c).toMatchObject({
      oid: FRONT_OID,
      name: "Front // Back",
      mc: "{1}{R}",
      type: "Creature — Goblin",
      text: "Haste\n//\nHaste",
      pow: "2",
      tou: "1",
      img: "https://img/front.jpg",
      eur: 0.5,
    });
    expect(c?.faces?.map((f) => f.name)).toEqual(["Front", "Back"]);
    expect(prints.find((p) => p.id === reversible.id)?.oid).toBe(FRONT_OID);
  });

  it("keeps front_card, prepare, host and augment; skips token and art_series", async () => {
    const { cards } = await run();
    const layouts = cards.map((c) => c.layout).sort();
    expect(layouts).toEqual(["augment", "front_card", "host", "prepare", "reversible_card"]);
  });

  it("reports printings still dropped for lacking any oracle id, none for reversible_card", async () => {
    const msgs: string[] = [];
    const { dropped } = await run((m) => msgs.push(m));
    expect(dropped).toEqual({ mystery: 1 });
    expect(dropped.reversible_card).toBeUndefined();
    expect(msgs[0]).toContain("dropped 1");
  });
});
