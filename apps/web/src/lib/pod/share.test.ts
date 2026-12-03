import { describe, expect, it } from "vitest";
import { decodePod } from "./share";

const raw = async (obj: unknown): Promise<string> => {
  const json = new TextEncoder().encode(typeof obj === "string" ? obj : JSON.stringify(obj));
  const out = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(out).arrayBuffer());
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return `#p=${btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
};

describe("pod share limits", () => {
  it("rejects an over-long hash before decoding", async () => {
    expect(await decodePod(`#p=${"A".repeat(70_000)}`)).toBeUndefined();
  });
  it("rejects a deflate bomb that inflates past the cap", async () => {
    const bomb = await raw(`{"v":1,"d":[{"n":"x","t":"${"a".repeat(3 * 1024 * 1024)}"}]}`);
    expect(bomb.length).toBeLessThan(64 * 1024);
    expect(await decodePod(bomb)).toBeUndefined();
  });
  it("caps decks and list size, and drops non-string picks before slicing", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ n: `d${i}`, t: "1 Forest" }));
    expect((await decodePod(await raw({ v: 1, d: many })))?.length).toBe(12);
    expect(await decodePod(await raw({ v: 1, d: [{ n: "a", t: "x".repeat(20_001) }] }))).toBeUndefined();
    expect(await decodePod(await raw({ v: 1, d: [{ n: "a", t: "1\n".repeat(500) }] }))).toBeUndefined();
    const r = await decodePod(
      await raw({ v: 1, d: [{ n: "a", t: "1 Forest", c: [1, null, "x", "y", "z"] }] }),
    );
    expect(r?.[0]?.c).toEqual(["x", "y"]);
  });
});
