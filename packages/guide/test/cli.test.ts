/** The CLI with a fake SDK module: token handling, inputs from a `data` checkout, nothing secret printed. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { DEFAULT_POLICY, deckKey } from "@edh-lab/core";
import { afterEach, describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import { TOKEN_ENV } from "../src/token.ts";
import { BAD_GUIDE, CARDS, DECK, guide, request } from "./fixtures.ts";

const TOKEN = "sk-ant-oat01-CLI-SECRET-abcdef0123456789";
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup() {
  const root = mkdtempSync(join(tmpdir(), "guide-cli-"));
  dirs.push(root);
  const data = join(root, "data");
  mkdirSync(data);
  writeFileSync(join(data, "cards.json.gz"), gzipSync(JSON.stringify(CARDS)));
  const req = join(root, "request.json");
  writeFileSync(req, JSON.stringify(request()));
  return { root, data, req, out: join(root, "out") };
}

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: { cwd: process.cwd(), out: (s: string) => out.push(s), err: (s: string) => err.push(s) },
    out,
    err,
  };
}

/** A fake SDK module: answers in turn, and leaks the token on stderr to prove it is redacted. */
function fakeSdk(answers: string[]) {
  let calls = 0;
  let loaded = 0;
  return {
    get calls() {
      return calls;
    },
    get loaded() {
      return loaded;
    },
    load: async () => {
      loaded++;
      return {
        query: (p: { prompt: string; options: { stderr?: (d: string) => void } }) => {
          const answer = answers[calls++] ?? "";
          p.options.stderr?.(`auth header Bearer ${TOKEN}`);
          return (async function* () {
            yield {
              type: "result",
              subtype: "success",
              is_error: false,
              result: answer,
              total_cost_usd: 0.5,
            };
          })();
        },
      };
    },
  };
}

describe("guide CLI", () => {
  it("fails with a clear message and never loads the SDK when the token is missing", async () => {
    const s = setup();
    const t = io();
    const sdk = fakeSdk([]);
    const code = await main(["--request", s.req, "--data", s.data, "--out", s.out], t.io, {
      env: {},
      loadSdk: sdk.load,
    });
    expect(code).toBe(1);
    expect(t.err.join("\n")).toContain(TOKEN_ENV);
    expect(t.err.join("\n")).toContain("repository secret");
    expect(sdk.loaded).toBe(0);
  });

  it("reads policy/<deckKey>.json from --data and checks the guide against it", async () => {
    const s = setup();
    mkdirSync(join(s.data, "policy"));
    const policy = { ...DEFAULT_POLICY, mulliganMinLands: 3, mulliganMaxLands: 5 };
    writeFileSync(
      join(s.data, "policy", `${deckKey(DECK)}.json`),
      JSON.stringify({ policy, improved: true }),
    );
    const wrong = guide({ openingHands: [{ text: "Keep any seven with 2 to 4 lands." }] });
    const t = io();
    const sdk = fakeSdk([JSON.stringify(wrong), JSON.stringify(guide())]);
    const code = await main(
      ["--request", s.req, "--data", s.data, "--out", s.out, "--goldfish-games", "20"],
      t.io,
      { env: { [TOKEN_ENV]: TOKEN }, loadSdk: sdk.load },
    );
    expect(code).toBe(0);
    expect(sdk.calls).toBe(2);
    expect(t.out.join("\n")).toContain("tuned policy facts");
    expect(t.err.join("\n")).toContain("2 to 4 lands");
  });

  it("writes the guide and never prints the token", async () => {
    const s = setup();
    const t = io();
    const sdk = fakeSdk([JSON.stringify(BAD_GUIDE), JSON.stringify(guide())]);
    const code = await main(
      ["--request", s.req, "--data", s.data, "--out", s.out, "--goldfish-games", "20"],
      t.io,
      { env: { [TOKEN_ENV]: TOKEN }, loadSdk: sdk.load },
    );
    expect(code).toBe(0);
    expect(sdk.calls).toBe(2);
    expect(readdirSync(join(s.out, "guide"))).toHaveLength(1);
    const all = [...t.out, ...t.err].join("\n");
    expect(all).not.toContain(TOKEN);
    expect(all).toContain("[redacted]");
    expect(all).toMatch(/cost estimate \$1\.00/);
  });

  it("exits 1 and writes nothing after three bad answers", async () => {
    const s = setup();
    const t = io();
    const bad = JSON.stringify(BAD_GUIDE);
    const code = await main(["--request", s.req, "--data", s.data, "--out", s.out], t.io, {
      env: { [TOKEN_ENV]: TOKEN },
      loadSdk: fakeSdk([bad, bad, bad]).load,
    });
    expect(code).toBe(1);
    expect(existsSync(join(s.out, "guide"))).toBe(false);
    expect(t.err.join("\n")).toMatch(/no valid guide after 3 attempts/);
  });

  it("rejects a malformed request with the parser's message (exit 1) and bad arguments (exit 2)", async () => {
    const s = setup();
    writeFileSync(s.req, JSON.stringify({ schema: 1, games: 0 }));
    const t = io();
    const env = { [TOKEN_ENV]: TOKEN };
    expect(
      await main(["--request", s.req, "--data", s.data, "--out", s.out], t.io, {
        env,
        loadSdk: fakeSdk([]).load,
      }),
    ).toBe(1);
    expect(t.err.join("\n")).toMatch(/request: games/);
    const u = io();
    expect(await main(["--bogus"], u.io, { env, loadSdk: fakeSdk([]).load })).toBe(2);
    expect(u.err.join("\n")).toMatch(/Usage/);
  });

  it("ignores a resultsFile that is not a bare file name (leading dot, path) and writes without results", async () => {
    for (const bad of ["..", ".hidden.json", "../cards.json.gz", "a/b.json"]) {
      const s = setup();
      mkdirSync(join(s.data, "forge"));
      writeFileSync(
        join(s.data, "forge", "latest.json"),
        JSON.stringify({ schema: 1, date: "2026-12-05", resultsFile: bad, summary: {} }),
      );
      const t = io();
      const code = await main(["--request", s.req, "--data", s.data, "--out", s.out], t.io, {
        env: { [TOKEN_ENV]: TOKEN },
        loadSdk: fakeSdk([JSON.stringify(guide())]).load,
      });
      expect(code, bad).toBe(0);
      expect(t.err.join("\n"), bad).toMatch(/no valid resultsFile/);
    }
  });

  it("reads the latest Forge results from <data>/forge when they exist", async () => {
    const s = setup();
    mkdirSync(join(s.data, "forge"));
    writeFileSync(
      join(s.data, "forge", "latest.json"),
      JSON.stringify({
        schema: 1,
        date: "2026-12-05",
        resultsFile: "results-2026-12-05.json.gz",
        summary: {},
      }),
    );
    const results = { schema: 1, date: "2026-12-05", pods: [], stats: [], decks: [] };
    writeFileSync(join(s.data, "forge", "results-2026-12-05.json.gz"), gzipSync(JSON.stringify(results)));
    const t = io();
    const code = await main(["--request", s.req, "--data", s.data, "--out", s.out], t.io, {
      env: { [TOKEN_ENV]: TOKEN },
      loadSdk: fakeSdk([JSON.stringify(guide())]).load,
    });
    expect(code).toBe(0);
    expect(t.out.join("\n")).toMatch(/forge results 2026-12-05/);
  });
});
