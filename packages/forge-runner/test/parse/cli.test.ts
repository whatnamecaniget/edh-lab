import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../../src/parse/cli.ts";
import { commandersFromDck } from "../../src/parse/dck.ts";
import { FIXTURES, real } from "./helpers.ts";

const io = (files: Record<string, string>) => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      cwd: "/repo",
      read: (p: string) => {
        const f = files[p.replace(/\\/g, "/").replace(/^[A-Za-z]:/, "")];
        if (f === undefined) throw new Error("ENOENT");
        return f;
      },
      out: (s: string) => out.push(s),
      err: (s: string) => err.push(s),
    },
  };
};

describe("parse CLI", () => {
  it("prints the summary of stdout + stderr as JSON, resolving paths from the caller's directory", () => {
    const t = io({
      "/repo/out/g.stdout.txt": real("unknown-cards.stdout.txt"),
      "/repo/out/g.stderr.txt": real("unknown-cards.stderr.txt"),
    });
    expect(main(["out/g.stdout.txt", "out/g.stderr.txt"], t.io)).toBe(0);
    const r = JSON.parse(t.out.join(""));
    expect(r.games).toHaveLength(1);
    expect(r.games[0].winner).toBe(0);
    expect(r.unknownCards).toHaveLength(3);
    expect(r.warnings).toEqual([]);
  });

  it("exits 2 on a missing file or no arguments", () => {
    const t = io({});
    expect(main(["nope.txt"], t.io)).toBe(2);
    expect(t.err[0]).toContain("cannot read");
    expect(main([], io({}).io)).toBe(2);
  });
});

describe("commandersFromDck", () => {
  it("reads the [Commander] section of the fixture decks", () => {
    expect(commandersFromDck(real(join("decks", "1-yshtola-nights-blessed.dck")))).toEqual([
      "Y'shtola, Night's Blessed",
    ]);
    expect(FIXTURES).toContain("real");
  });

  it("reads partners, set codes and CRLF", () => {
    expect(
      commandersFromDck(
        "[metadata]\r\nName=X\r\n[Commander]\r\n1 Thrasios, Triton Hero|C16\r\n1 Tymna the Weaver\r\n[Main]\r\n1 Sol Ring\r\n",
      ),
    ).toEqual(["Thrasios, Triton Hero", "Tymna the Weaver"]);
  });
});
