import "fake-indexeddb/auto";
import { buildIndex, type CompactCard, viewFor } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { podDeckChecker } from "./deck";
import { DexieHostStore } from "./store";
import { tableGame } from "./table-game";
import { deckOf, offer, room, tableOf, world } from "./test-helpers";

describe("host save in IndexedDB", () => {
  it("restores a game after the host reloads, from Dexie", async () => {
    const store = new DexieHostStore(`edh-lab-table-test-${Math.random()}`);
    const w = world({ store });
    const { host, guests } = await w.game(2);
    host.session.act({ type: "passTurn" });
    await w.settle();
    const before = structuredClone(tableOf(host.session));
    await host.session.idle();
    await host.session.stop();
    await w.settle();
    expect((await store.rooms()).map((r) => r.roomId)).toEqual([room.roomId]);
    const again = await w.host();
    await w.settle();
    expect(tableOf(again.session)).toEqual(before);
    expect(guests[0]?.session.state().view).toEqual(viewFor(before, 1));
    await store.remove(room.roomId);
    expect(await store.load(room.roomId)).toBeNull();
    store.close();
  });
});

describe("browser storage housekeeping", () => {
  it("keeps the open game and the four most recent others", async () => {
    const store = new DexieHostStore(`edh-lab-table-prune-${Math.random()}`);
    const w = world({ store });
    await w.host();
    const saved = await store.load(room.roomId);
    if (!saved) throw new Error("no save");
    for (let i = 0; i < 7; i++) await store.save({ ...saved, roomId: `old-${i}`, savedAt: i });
    await store.prune(5, room.roomId);
    expect((await store.rooms()).map((r) => r.roomId).sort()).toEqual(
      ["old-3", "old-4", "old-5", "old-6", room.roomId].sort(),
    );
    store.close();
  });
});

describe("T-141 adapter", () => {
  it("restores only a save shaped like a table", () => {
    const game = tableGame.create(
      [
        { name: "A", deck: deckOf("A") },
        { name: "B", deck: deckOf("B") },
      ],
      7,
    );
    const again = tableGame.restore(JSON.parse(JSON.stringify(game.serialise())));
    expect(again?.viewFor(1)).toEqual(game.viewFor(1));
    expect(tableGame.restore({ v: 1 })).toBeNull();
    expect(tableGame.restore(null)).toBeNull();
  });

  it("never throws on junk intents", () => {
    const game = tableGame.create([{ name: "A", deck: deckOf("A") }], 1);
    for (const junk of [null, 1, "draw", [], { type: 5 }, { type: "move", cards: { library: "x" } }]) {
      expect(game.apply(junk, 0, { allowed: false }).ok).toBe(false);
    }
  });
});

const card = (name: string, over: Partial<CompactCard> = {}): CompactCard => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...over,
});
const index = buildIndex(
  [
    card("Boss", { type: "Legendary Creature — Human", ci: "G", colors: "G", mc: "{G}", mv: 1 }),
    card("Forest", { type: "Basic Land — Forest", ci: "G" }),
    card("Rock", { ci: "", mv: 2 }),
  ],
  [],
);

describe("lobby deck check (pod evaluate)", () => {
  const check = podDeckChecker(index);

  it("CR 903.5a: a legal 100-card list becomes commanders plus 99 cards", () => {
    const verdict = check(offer("Elves", "Commander\n1 Boss\n\nDeck\n1 Rock\n98 Forest"));
    expect(verdict.status).toBe("legal");
    expect(verdict.label).toEqual({ name: "Elves", commanders: ["Boss"] });
    expect(verdict.payload?.commanders).toEqual([{ oracleId: "oid-Boss", name: "Boss", ci: "G" }]);
    expect(verdict.payload?.deck).toHaveLength(99);
  });

  it("flags a short list and a list with no commander, and never builds a huge one", () => {
    expect(check(offer("Short", "Commander\n1 Boss\n\nDeck\n5 Forest")).status).toBe("illegal");
    expect(check(offer("None", "1 Rock\n1 Forest")).status).toBe("needs-commander");
    const huge = check(offer("Huge", "Commander\n1 Boss\n\nDeck\n999999999 Forest"));
    expect(huge).toMatchObject({ status: "illegal", payload: null });
  });
});
