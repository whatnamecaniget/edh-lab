import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("../../../", import.meta.url));

describe("WebRTC library boundary", () => {
  it("only the adapter imports trystero, and the adapter is only loaded on demand", () => {
    const files = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(ts|svelte)$/.test(f) && !f.endsWith(".test.ts"))
      .map((f) => ({ name: f.replaceAll("\\", "/"), code: readFileSync(join(src, f), "utf8") }));
    const importers = files.filter((f) => /from ["']trystero|import\(["']trystero/.test(f.code));
    expect(importers.map((f) => f.name)).toEqual(["lib/table/net/trystero.ts"]);
    const eager = files.filter((f) => /^\s*import (?!type )[^;]*\/trystero["'];/m.test(f.code));
    expect(eager.map((f) => f.name)).toEqual([]);
  });
});
