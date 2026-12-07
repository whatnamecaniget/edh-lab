import type { CompactCard, CompactPrint } from "@edh-lab/core";
import { describe, expect, it, vi } from "vitest";
import { namesOnly, withPrints } from "./index-builder";
import type { CardsResult, DataMeta, LoadOptions, PrintsResult, Progress } from "./loader";

vi.mock("$app/paths", () => ({ base: "/edh-lab" }));

const { CardDataStore } = await import("./cardData.svelte");

const meta: DataMeta = { schemaVersion: 1, builtAt: "t1" };
const card = { oid: "a", name: "Sol Ring", eur: 1 } as CompactCard;
const print = { id: "p1", oid: "a", set: "tst", cn: "1", lang: "en", eur: 2, eurFoil: null } as CompactPrint;

/** A fake loader: each call can be made to fail; meta is reported like the real one. */
function fake() {
  const calls = { cards: 0, prints: 0 };
  const fail = { cards: false, prints: false };
  const progress: string[] = [];
  const deps = async () => ({
    loadCards: async (o: LoadOptions): Promise<CardsResult> => {
      calls.cards++;
      o.onProgress?.({ file: "cards.json.gz", phase: "download", loaded: 1 } as Progress);
      if (fail.cards) throw new Error("cards down");
      o.onMeta?.(meta);
      return { cards: [card], byName: new Map([["sol ring", card]]), meta, stale: false };
    },
    loadPrints: async (o: LoadOptions, m: DataMeta | Promise<DataMeta>): Promise<PrintsResult> => {
      calls.prints++;
      await m;
      o.onProgress?.({ file: "prints.json.gz", phase: "download", loaded: 1 } as Progress);
      if (fail.prints) throw new Error("prints down");
      return { prints: [print], stale: false };
    },
    namesOnly,
    withPrints,
    options: (onProgress: (p: Progress) => void, onMeta: (m: DataMeta) => void) =>
      ({
        onProgress: (p: Progress) => {
          progress.push(p.file);
          onProgress(p);
        },
        onMeta,
      }) as unknown as LoadOptions,
  });
  return { calls, fail, progress, deps };
}

describe("card data store", () => {
  it("loads cards only for card pages", async () => {
    const f = fake();
    const s = new CardDataStore(f.deps);
    await s.load();
    expect(s.status).toBe("ready");
    expect(s.printsStatus).toBe("idle");
    expect(f.calls).toEqual({ cards: 1, prints: 0 });
  });

  it("a printings failure leaves the cards usable, and card pages do not retry printings", async () => {
    const f = fake();
    f.fail.prints = true;
    const s = new CardDataStore(f.deps);
    await s.loadPrints();
    expect(s.status).toBe("ready");
    expect(s.error).toBeNull();
    expect(s.printsStatus).toBe("error");
    expect(s.printsError).toMatch(/prints down/);
    expect(s.cards).toHaveLength(1);

    await s.load(); // e.g. in-app navigation to /pod/
    expect(s.status).toBe("ready");
    expect(f.calls).toEqual({ cards: 1, prints: 1 });
  });

  it("a page that wants printings retries only the printings", async () => {
    const f = fake();
    f.fail.prints = true;
    const s = new CardDataStore(f.deps);
    await s.loadPrints();
    f.fail.prints = false;
    await s.loadPrints();
    expect(s.printsStatus).toBe("ready");
    expect(s.prints).toHaveLength(1);
    expect(s.index?.byPrintId.get("p1")).toBe(print);
    expect(f.calls).toEqual({ cards: 1, prints: 2 });
  });

  it("a cards failure is retried by load()", async () => {
    const f = fake();
    f.fail.cards = true;
    const s = new CardDataStore(f.deps);
    await s.load();
    expect(s.status).toBe("error");
    f.fail.cards = false;
    await s.load();
    expect(s.status).toBe("ready");
    expect(f.calls.cards).toBe(2);
  });

  it("printings asked for while the cards load start as soon as the build is known", async () => {
    const f = fake();
    const s = new CardDataStore(f.deps);
    const cards = s.load();
    const both = s.loadPrints();
    await Promise.all([cards, both]);
    expect(s.status).toBe("ready");
    expect(s.printsStatus).toBe("ready");
    expect(f.calls).toEqual({ cards: 1, prints: 1 });
  });

  it("keeps cards and printings progress apart", async () => {
    const f = fake();
    const s = new CardDataStore(f.deps);
    await s.loadPrints();
    expect(s.progress?.file).toBe("cards.json.gz");
    expect(s.printsProgress?.file).toBe("prints.json.gz");
  });
});
