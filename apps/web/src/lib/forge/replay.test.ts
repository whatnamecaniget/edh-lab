import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Replay } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  atEnd,
  decodeReplayBytes,
  endReasonText,
  fetchReplay,
  frameDelayMs,
  groupNames,
  imageIndex,
  imageOf,
  initPlayback,
  isGameId,
  parseReplay,
  pause,
  play,
  ReplayError,
  replayUrl,
  seatStatus,
  seek,
  setSpeed,
  step,
  tick,
  toggle,
  turnStart,
} from "./replay";

const FIXTURE = join(import.meta.dirname, "../../../e2e/fixtures/fixture-game.json.gz");
const bytes = (): Uint8Array => new Uint8Array(readFileSync(FIXTURE));

const frame = (i: number, turn: number, life = [40, 40]) => ({
  i,
  turn,
  seat: 0,
  text: `event ${i}`,
  life,
  battlefield: [[], []],
  graveyard: [0, 0],
  exile: [0, 0],
  commanderCasts: [0, 0],
  boardConfidence: "log" as const,
});
const tiny = (): Replay => ({
  schemaVersion: 1,
  seats: ["A", "B"],
  commanders: [["Cmd A"], ["Cmd B"]],
  turns: 3,
  winner: 1,
  endReason: "life",
  frames: [
    frame(0, 0),
    frame(1, 1),
    frame(2, 2),
    frame(3, 3),
    { ...frame(4, 3, [0, 12]), winner: 1, endReason: "life" },
  ],
});

describe("playback state machine", () => {
  it("starts paused on the first frame", () => {
    expect(initPlayback(5)).toEqual({ index: 0, last: 4, playing: false, speed: 1 });
  });

  it("plays frame by frame and ends on the last frame, stopped", () => {
    let s = play(initPlayback(4));
    expect(s.playing).toBe(true);
    s = tick(tick(tick(s)));
    expect(s).toMatchObject({ index: 3, playing: false });
    expect(atEnd(s)).toBe(true);
    expect(tick(s).index).toBe(3);
  });

  it("does not move while paused", () => {
    const s = initPlayback(4);
    expect(tick(s)).toBe(s);
    expect(tick(pause(play(s)))).toMatchObject({ index: 0 });
  });

  it("playing from the end starts over", () => {
    const s = play(seek(initPlayback(4), 3));
    expect(s).toMatchObject({ index: 0, playing: true });
  });

  it("a one-frame replay cannot play", () => {
    expect(play(initPlayback(1)).playing).toBe(false);
  });

  it("step moves one frame, clamps at both ends and pauses", () => {
    const playing = play(initPlayback(4));
    expect(step(playing, 1)).toMatchObject({ index: 1, playing: false });
    expect(step(initPlayback(4), -1).index).toBe(0);
    expect(step(seek(initPlayback(4), 3), 1).index).toBe(3);
  });

  it("seek clamps, ignores NaN and keeps playing unless it lands on the last frame", () => {
    const p = play(initPlayback(10));
    expect(seek(p, 4)).toMatchObject({ index: 4, playing: true });
    expect(seek(p, 99)).toMatchObject({ index: 9, playing: false });
    expect(seek(p, -3).index).toBe(0);
    expect(seek(p, Number.NaN).index).toBe(0);
    expect(seek(initPlayback(10), 2.9).index).toBe(2);
  });

  it("speed changes keep position and play state; delay shrinks with speed from 0.5x to 8x", () => {
    const s = setSpeed(seek(play(initPlayback(10)), 3), 8);
    expect(s).toMatchObject({ index: 3, playing: true, speed: 8 });
    expect(frameDelayMs(0.5)).toBeGreaterThan(frameDelayMs(1));
    expect(frameDelayMs(8)).toBeLessThan(frameDelayMs(4));
    expect(frameDelayMs(0.5) / frameDelayMs(8)).toBe(16);
  });

  it("toggle plays then pauses", () => {
    const a = toggle(initPlayback(4));
    expect(a.playing).toBe(true);
    expect(toggle(a).playing).toBe(false);
  });

  it("reduced motion: play does nothing, stepping still works", () => {
    const s = initPlayback(4);
    expect(play(s, true).playing).toBe(false);
    expect(toggle(s, true).playing).toBe(false);
    expect(step(s, 1).index).toBe(1);
  });
});

describe("views", () => {
  it("turnStart finds the first frame of a turn, or the last frame past the end", () => {
    const { frames } = tiny();
    expect(turnStart(frames, 2)).toBe(2);
    expect(turnStart(frames, 3)).toBe(3);
    expect(turnStart(frames, 99)).toBe(4);
  });

  it("groupNames counts repeats in order of first appearance", () => {
    expect(groupNames(["Forest", "Sol Ring", "Forest"])).toEqual([
      { name: "Forest", count: 2 },
      { name: "Sol Ring", count: 1 },
    ]);
  });

  it("seatStatus marks the winner on the last frame and eliminated seats", () => {
    const r = tiny();
    const last = r.frames[4];
    const mid = r.frames[2];
    if (!last || !mid) throw new Error("fixture");
    expect(seatStatus(r, last, 1)).toBe("winner");
    expect(seatStatus(r, last, 0)).toBe("out");
    expect(seatStatus(r, mid, 1)).toBe("playing");
  });

  it("looks up card images with curly or straight apostrophes and front faces", () => {
    const idx = imageIndex([
      { name: "Atraxa, Praetors’ Voice", img: "https://cards.scryfall.io/a.jpg" },
      { name: "Delver of Secrets // Insectile Aberration", img: "https://cards.scryfall.io/d.jpg" },
      { name: "No image", img: "" },
    ]);
    expect(imageOf(idx, "Atraxa, Praetors' Voice")).toBe("https://cards.scryfall.io/a.jpg");
    expect(imageOf(idx, "Delver of Secrets")).toBeUndefined();
    expect(imageOf(idx, "Delver of Secrets // Insectile Aberration")).toBe("https://cards.scryfall.io/d.jpg");
    expect(imageOf(idx, "No image")).toBeUndefined();
  });
});

describe("reading replay files", () => {
  it("decodes a real gzipped replay and plays it to its winner", async () => {
    const r = await decodeReplayBytes(bytes());
    expect(r.frames.length).toBeGreaterThan(100);
    expect(r.seats).toHaveLength(4);
    const lastFrame = r.frames.at(-1);
    expect(lastFrame?.winner).toBe(r.winner);
    let s = play(initPlayback(r.frames.length));
    for (let n = 0; n < r.frames.length; n++) s = tick(s);
    expect(atEnd(s)).toBe(true);
    expect(s.playing).toBe(false);
  });

  it("reads the same replay as plain JSON", async () => {
    const r = tiny();
    const plain = await decodeReplayBytes(new TextEncoder().encode(JSON.stringify(r)));
    expect(plain.frames).toHaveLength(5);
    expect(plain.winner).toBe(1);
  });

  it("rejects text that is not JSON, and bytes that are not UTF-8 text", async () => {
    await expect(decodeReplayBytes(new TextEncoder().encode("hello"))).rejects.toBeInstanceOf(ReplayError);
    await expect(decodeReplayBytes(new Uint8Array([0xff, 0xfe, 0x00, 0x9c]))).rejects.toBeInstanceOf(
      ReplayError,
    );
    await expect(decodeReplayBytes(new Uint8Array([0x1f, 0x8b, 1, 2, 3]))).rejects.toBeInstanceOf(
      ReplayError,
    );
  });

  it("rejects an unknown or newer schema version with a plain message", () => {
    expect(() => parseReplay({ ...tiny(), schemaVersion: 2 })).toThrow(/newer/);
    expect(() => parseReplay({ ...tiny(), schemaVersion: 0 })).toThrow(/format version/);
    expect(() => parseReplay(null)).toThrow(ReplayError);
    expect(() => parseReplay([])).toThrow(ReplayError);
  });

  it("rejects shapes the viewer cannot draw", () => {
    const r = tiny();
    expect(() => parseReplay({ ...r, frames: [] })).toThrow(/no frames/);
    expect(() => parseReplay({ ...r, seats: [] })).toThrow(/seats/);
    expect(() => parseReplay({ ...r, winner: 7 })).toThrow(/winner/);
    expect(() => parseReplay({ ...r, endReason: "magic" })).toThrow(/end reason/);
    expect(() => parseReplay({ ...r, commanders: [["x"]] })).toThrow(/commanders/);
    expect(() => parseReplay({ ...r, frames: [{ ...frame(0, 0), life: [40] }] })).toThrow(/frame 0 life/);
    expect(() => parseReplay({ ...r, frames: [{ ...frame(0, 0), seat: 5 }] })).toThrow(/frame 0/);
    expect(() => parseReplay({ ...r, frames: [{ ...frame(0, 0), battlefield: [[1], []] }] })).toThrow(
      /battlefield/,
    );
    expect(() => parseReplay({ ...r, frames: [{ ...frame(0, 0), boardConfidence: "maybe" }] })).toThrow(
      /confidence/,
    );
  });

  it("CR 104.2b: an alternate-win replay parses and reads as an alternate win", () => {
    const r = parseReplay({ ...tiny(), endReason: "altwin" });
    expect(r.endReason).toBe("altwin");
    expect(endReasonText(r.endReason)).toBe("alternate win condition");
  });

  it("keeps the optional fields it knows", () => {
    const r = parseReplay({ ...tiny(), gameId: "g1", firstSeat: 1 });
    expect(r.gameId).toBe("g1");
    expect(r.firstSeat).toBe(1);
    expect(r.frames.at(-1)).toMatchObject({ winner: 1, endReason: "life" });
  });
});

describe("loading a replay by id", () => {
  const gz = (r: unknown): Response => new Response(new Uint8Array(gzipSync(JSON.stringify(r))));

  it("accepts plain file-name ids only", () => {
    expect(isGameId("pod-12_a.b")).toBe(true);
    expect(isGameId("")).toBe(false);
    expect(isGameId("../x")).toBe(false);
    expect(isGameId("a/b")).toBe(false);
    expect(isGameId("a..b")).toBe(false);
  });

  it("builds the url under the base path", () => {
    expect(replayUrl("/edh-lab", "g1")).toBe("/edh-lab/data/forge/replays/g1.json.gz");
  });

  it("fetches and decodes", async () => {
    const seen: string[] = [];
    const f = (async (u: RequestInfo | URL) => {
      seen.push(String(u));
      return gz(tiny());
    }) as typeof fetch;
    const r = await fetchReplay("/edh-lab", "g1", f);
    expect(seen).toEqual(["/edh-lab/data/forge/replays/g1.json.gz"]);
    expect(r.frames).toHaveLength(5);
  });

  it("explains a missing replay, a server error, a network error and a fallback page", async () => {
    const mk = (res: () => Response | Promise<Response>): typeof fetch => (async () => res()) as typeof fetch;
    await expect(
      fetchReplay(
        "",
        "g",
        mk(() => new Response("no", { status: 404 })),
      ),
    ).rejects.toThrow(/No replay was saved/);
    await expect(
      fetchReplay(
        "",
        "g",
        mk(() => new Response("x", { status: 500 })),
      ),
    ).rejects.toThrow(/HTTP 500/);
    await expect(
      fetchReplay(
        "",
        "g",
        mk(() => {
          throw new Error("offline");
        }),
      ),
    ).rejects.toThrow(/Could not reach/);
    await expect(
      fetchReplay(
        "",
        "g",
        mk(() => new Response("<!doctype html><html>")),
      ),
    ).rejects.toThrow(/No replay was saved/);
    await expect(fetchReplay("", "../x")).rejects.toThrow(/valid game id/);
  });
});
