import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { parseGameLog } from "../../src/parse/log.ts";
import { parseSimOutput, splitGames } from "../../src/parse/sim.ts";
import { convertLogToReplayFile, decodeReplay, encodeReplay, replayFromLog } from "../../src/replay/index.ts";
import { COMMANDERS, real, run, SEATS, VERBOSE_RUNS } from "../parse/helpers.ts";

/**
 * Replays of every real verbose fixture (Forge 2.0.16). `golden/<run>.game<N>.end.json` is the last frame (the
 * reconstructed end board); regenerate with `UPDATE_GOLDEN=1 pnpm --filter @edh-lab/forge-runner test` and review
 * the diff against the raw log by hand.
 */
const DIR = join(import.meta.dirname, "golden");
const UPDATE = process.env.UPDATE_GOLDEN === "1";
const META = { seats: SEATS, commanders: COMMANDERS };

function golden(file: string, actual: string): string {
  const path = join(DIR, file);
  if (UPDATE) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, actual);
  }
  if (!existsSync(path)) throw new Error(`missing golden ${file}: run with UPDATE_GOLDEN=1 and review it`);
  return readFileSync(path, "utf8");
}

const LIFE = /^Life: (?:Life: )?(.*) (-?\d+) > (-?\d+)$/;

for (const name of VERBOSE_RUNS) {
  const stdout = real(`${name}.stdout.txt`);
  const results = parseSimOutput(run(name)).games;
  splitGames(stdout).forEach((game, g) => {
    const replay = replayFromLog(stdout, META, g + 1);
    const events = parseGameLog(game, { commanders: COMMANDERS });
    const result = results[g];

    describe(`replay of ${name} game ${g + 1}`, () => {
      it("ends on the logged result: the last frame carries winner and end reason, on the last turn", () => {
        const last = replay.frames.at(-1);
        expect(result).toBeDefined();
        expect(last?.winner).toBe(result?.winner);
        expect(last?.endReason).toBe(result?.endReason);
        expect([replay.winner, replay.endReason, replay.turns]).toEqual([
          result?.winner,
          result?.endReason,
          result?.turns,
        ]);
        expect(last?.turn).toBe(result?.turns);
        expect(replay.firstSeat).toBe(result?.firstSeat);
      });

      it("frames are monotone in i and turn", () => {
        replay.frames.forEach((f, i) => {
          expect(f.i).toBe(i);
          if (i > 0) expect(f.turn).toBeGreaterThanOrEqual(replay.frames[i - 1]?.turn ?? 0);
        });
      });

      it("never drops a log entry: every non-phase event is a frame, in order", () => {
        const kept = events.filter(
          (e) => !(e.text.startsWith("Phase: ") && e.phase && e.text.endsWith(e.phase)),
        );
        expect(replay.frames.slice(0, -1).map((f) => f.text)).toEqual(kept.map((e) => e.text));
      });

      it("CR 903.7 / CR 119.3: life starts at 40 and follows every logged life change", () => {
        const life = SEATS.map(() => 40);
        for (const f of replay.frames) {
          const m = LIFE.exec(f.text);
          if (m?.[1] !== undefined && m[3] !== undefined) {
            const seat = SEATS.findIndex((s, i) => m[1] === `Ai(${i + 1})-${s}`);
            expect(seat).toBeGreaterThanOrEqual(0);
            life[seat] = Number(m[3]);
          }
          expect(f.life).toEqual(life);
        }
      });

      it("counts commander casts as logged and keeps boards and counters non-negative", () => {
        const casts = SEATS.map(
          (_, s) => events.filter((e) => e.kind === "commanderCast" && e.seat === s).length,
        );
        expect(replay.frames.at(-1)?.commanderCasts).toEqual(casts);
        for (const f of replay.frames) {
          expect(f.battlefield).toHaveLength(SEATS.length);
          expect([...f.graveyard, ...f.exile].every((n) => n >= 0)).toBe(true);
        }
      });

      it("end board matches the reviewed golden", () => {
        const file = `${name}.game${g + 1}.end.json`;
        const actual = replay.frames.at(-1);
        expect(actual).toEqual(JSON.parse(golden(file, `${JSON.stringify(actual, null, 2)}\n`)));
      });
    });
  });
}

describe("replay size and file conversion", () => {
  const tmp = mkdtempSync(join(tmpdir(), "edh-replay-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it("the largest fixture game (45 log turns) is under 150 KB gzipped", () => {
    const bytes = encodeReplay(replayFromLog(real("verbose.stdout.txt"), META)).length;
    expect(bytes).toBeLessThan(150 * 1024);
  });

  it("convertLogToReplayFile reads a gzipped log and writes <gameId>.json.gz that decodes to the same replay", async () => {
    const log = join(tmp, "run.txt.gz");
    writeFileSync(log, gzipSync(real("verbose-two-clock.stdout.txt")));
    const outPath = join(tmp, "replays", "g-2.json.gz");
    const { bytesGzip } = await convertLogToReplayFile({
      logGzPath: log,
      outPath,
      meta: { ...META, gameId: "g-2" },
      game: 2,
    });
    expect(bytesGzip).toBe(statSync(outPath).size);
    const back = decodeReplay(readFileSync(outPath));
    expect(back).toEqual(replayFromLog(real("verbose-two-clock.stdout.txt"), { ...META, gameId: "g-2" }, 2));
    expect(back.gameId).toBe("g-2");
    expect(back.endReason).toBe("timeout");
  });

  it("convertLogToReplayFile rejects a log without that game", async () => {
    const log = join(tmp, "quiet.txt.gz");
    writeFileSync(log, gzipSync(real("verbose.stdout.txt")));
    await expect(
      convertLogToReplayFile({ logGzPath: log, outPath: join(tmp, "x.json.gz"), meta: META, game: 2 }),
    ).rejects.toThrow(/no game 2/);
  });

  it("decodeReplay rejects an unknown schema version", () => {
    expect(() => decodeReplay(gzipSync(JSON.stringify({ schemaVersion: 99 })))).toThrow(/schema version 99/);
  });
});
