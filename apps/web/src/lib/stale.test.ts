import { describe, expect, it, vi } from "vitest";
import { isChunkError, loadChunk, STALE_MESSAGE, StaleAppError } from "./stale";

function deps(initial: Record<string, string> = {}) {
  const store = { ...initial };
  const reload = vi.fn();
  return {
    store,
    reload,
    d: {
      storage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
      },
      reload,
      now: () => 1_000_000,
    },
  };
}
const chunkErr = () => new TypeError("Failed to fetch dynamically imported module: https://x/_app/a.js");

describe("stale chunk recovery", () => {
  it("recognises the chunk-load error texts of Chrome, Firefox and Safari", () => {
    expect(isChunkError(chunkErr())).toBe(true);
    expect(isChunkError(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isChunkError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkError(new Error("boom"))).toBe(false);
  });

  it("passes a successful import through without reloading", async () => {
    const { d, reload } = deps();
    await expect(loadChunk(async () => 7, d)).resolves.toBe(7);
    expect(reload).not.toHaveBeenCalled();
  });

  it("rethrows errors that are not chunk failures", async () => {
    const { d, reload } = deps();
    await expect(
      loadChunk(async () => {
        throw new Error("boom");
      }, d),
    ).rejects.toThrow("boom");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once on the first chunk failure", async () => {
    const { d, reload } = deps();
    const p = loadChunk(async () => Promise.reject(chunkErr()), d);
    const settled = vi.fn();
    void p.then(settled, settled);
    await new Promise((r) => setTimeout(r, 10));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled(); // page is going away; never resolves
  });

  it("does not loop: a second failure inside the window throws the stale message", async () => {
    const { d, reload } = deps({ "edh-lab:stale-reload": "999000" });
    const err = await loadChunk(async () => Promise.reject(chunkErr()), d).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StaleAppError);
    expect((err as Error).message).toBe(STALE_MESSAGE);
    expect(reload).not.toHaveBeenCalled();
  });

  it("allows a new reload once the guard window has passed", async () => {
    const { d, reload } = deps({ "edh-lab:stale-reload": "1" });
    void loadChunk(async () => Promise.reject(chunkErr()), d);
    await new Promise((r) => setTimeout(r, 10));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
