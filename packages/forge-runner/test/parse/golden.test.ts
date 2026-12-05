import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseGameLog } from "../../src/parse/log.ts";
import { parseSimOutput, splitGames } from "../../src/parse/sim.ts";
import type { GameEvent } from "../../src/parse/types.ts";
import { COMMANDERS, RUNS, real, run, VERBOSE_RUNS } from "./helpers.ts";

/**
 * Golden outputs for every real fixture. `<run>.sim.json` is parseSimOutput(stdout + stderr);
 * `<run>.game<N>.events.jsonl` is parseGameLog of game N (one event per line). Regenerate with
 * `UPDATE_GOLDEN=1 pnpm --filter @edh-lab/forge-runner test`, then review the diff by hand against the raw logs.
 */
const DIR = join(import.meta.dirname, "golden");
const UPDATE = process.env.UPDATE_GOLDEN === "1";

function golden(file: string, actual: string): string {
  const path = join(DIR, file);
  if (UPDATE) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, actual);
  }
  if (!existsSync(path)) throw new Error(`missing golden ${file}: run with UPDATE_GOLDEN=1 and review it`);
  return readFileSync(path, "utf8");
}

const jsonl = (events: GameEvent[]): string => `${events.map((e) => JSON.stringify(e)).join("\n")}\n`;

describe("golden: parseSimOutput", () => {
  for (const name of RUNS) {
    it(`${name}.sim.json`, () => {
      const actual = parseSimOutput(run(name));
      expect(actual).toEqual(JSON.parse(golden(`${name}.sim.json`, `${JSON.stringify(actual, null, 2)}\n`)));
    });
  }
});

describe("golden: parseGameLog", () => {
  for (const name of VERBOSE_RUNS) {
    splitGames(real(`${name}.stdout.txt`)).forEach((game, i) => {
      const file = `${name}.game${i + 1}.events.jsonl`;
      it(file, () => {
        const actual = parseGameLog(game, { commanders: COMMANDERS });
        const expected = golden(file, jsonl(actual))
          .split("\n")
          .filter((l) => l !== "")
          .map((l) => JSON.parse(l) as GameEvent);
        expect(actual).toEqual(expected);
      });
    });
  }
});
