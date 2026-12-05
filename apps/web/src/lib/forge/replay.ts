/**
 * Replay viewer logic: reading a replay file in the browser (gzip or plain JSON, validated, no Node code) and a
 * small playback state machine. The data format is defined in `@edh-lab/core` (`Replay`).
 */
import { REPLAY_SCHEMA_VERSION, type Replay, type ReplayEndReason, type ReplayFrame } from "@edh-lab/core";

export class ReplayError extends Error {}

/** Largest replay file the viewer reads (gzip or plain), in bytes. Real replays are well under 1 MB. */
export const MAX_REPLAY_BYTES = 20 * 1024 * 1024;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isInt = (v: unknown): v is number => isNum(v) && Number.isInteger(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isNumArr = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every(isNum);

const END_REASONS: readonly string[] = [
  "life",
  "commander",
  "poison",
  "decked",
  "concede",
  "altwin",
  "timeout",
  "draw",
  "unknown",
] satisfies ReplayEndReason[];

const bad = (what: string): never => {
  throw new ReplayError(`This is not a valid replay file (${what}).`);
};

function parseFrame(v: unknown, seats: number, at: number): ReplayFrame {
  if (!isObj(v)) return bad(`frame ${at}`);
  if (!isInt(v.i) || !isNum(v.turn) || !isInt(v.seat) || v.seat < 0 || v.seat >= seats || !isStr(v.text))
    return bad(`frame ${at}`);
  if (v.phase !== undefined && !isStr(v.phase)) return bad(`frame ${at} phase`);
  if (!isNumArr(v.life, seats)) return bad(`frame ${at} life`);
  if (
    !Array.isArray(v.battlefield) ||
    v.battlefield.length !== seats ||
    !v.battlefield.every((b) => isStrArr(b))
  )
    return bad(`frame ${at} battlefield`);
  if (!isNumArr(v.graveyard, seats) || !isNumArr(v.exile, seats) || !isNumArr(v.commanderCasts, seats))
    return bad(`frame ${at} counts`);
  if (v.boardConfidence !== "log" && v.boardConfidence !== "estimated") return bad(`frame ${at} confidence`);
  const frame: ReplayFrame = {
    i: v.i,
    turn: v.turn,
    seat: v.seat,
    text: v.text,
    life: v.life,
    battlefield: v.battlefield as string[][],
    graveyard: v.graveyard,
    exile: v.exile,
    commanderCasts: v.commanderCasts,
    boardConfidence: v.boardConfidence,
  };
  if (v.phase !== undefined) frame.phase = v.phase as string;
  if (v.winner === null || isInt(v.winner)) frame.winner = v.winner as number | null;
  if (isStr(v.endReason) && END_REASONS.includes(v.endReason))
    frame.endReason = v.endReason as ReplayEndReason;
  return frame;
}

/** Checks the shape of parsed JSON and returns it as a `Replay`. Throws `ReplayError` with a plain message. */
export function parseReplay(v: unknown): Replay {
  if (!isObj(v)) return bad("not an object");
  if (isNum(v.schemaVersion) && v.schemaVersion > REPLAY_SCHEMA_VERSION)
    throw new ReplayError(
      `This replay uses format ${String(v.schemaVersion)}, which is newer than this app understands. Reload the page to get the latest app.`,
    );
  if (v.schemaVersion !== REPLAY_SCHEMA_VERSION) return bad("format version");
  if (!isStrArr(v.seats) || v.seats.length < 1 || v.seats.length > 8) return bad("seats");
  const n = v.seats.length;
  if (!Array.isArray(v.commanders) || v.commanders.length !== n || !v.commanders.every((c) => isStrArr(c)))
    return bad("commanders");
  if (!isNum(v.turns)) return bad("turns");
  if (!(v.winner === null || (isInt(v.winner) && v.winner >= 0 && v.winner < n))) return bad("winner");
  if (!isStr(v.endReason) || !END_REASONS.includes(v.endReason)) return bad("end reason");
  if (!Array.isArray(v.frames) || v.frames.length === 0) return bad("no frames");
  const frames = v.frames.map((f, i) => parseFrame(f, n, i));
  const replay: Replay = {
    schemaVersion: REPLAY_SCHEMA_VERSION,
    seats: v.seats,
    commanders: v.commanders as string[][],
    turns: v.turns,
    winner: v.winner as number | null,
    endReason: v.endReason as ReplayEndReason,
    frames,
  };
  if (isStr(v.gameId)) replay.gameId = v.gameId;
  if (isInt(v.firstSeat) && v.firstSeat >= 0 && v.firstSeat < n) replay.firstSeat = v.firstSeat;
  return replay;
}

/** Gzip magic number, as `fetch` may hand back plain bytes when the host sends Content-Encoding: gzip. */
const isGzip = (b: Uint8Array): boolean => b[0] === 0x1f && b[1] === 0x8b;

/** Gzipped or plain replay JSON bytes → validated replay. Throws `ReplayError`. */
export async function decodeReplayBytes(bytes: Uint8Array): Promise<Replay> {
  if (bytes.byteLength > MAX_REPLAY_BYTES) throw new ReplayError("This file is too large to be a replay.");
  let text: string;
  try {
    if (isGzip(bytes)) {
      const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
      text = await new Response(stream).text();
    } else text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ReplayError("This file could not be read. A replay is a .json.gz or .json file.");
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ReplayError("This file could not be read. A replay is a .json.gz or .json file.");
  }
  return parseReplay(json);
}

/** Game ids are file names: letters, digits, dot, dash and underscore only. */
export const isGameId = (id: string): boolean => /^[\w.-]{1,120}$/.test(id) && !id.includes("..");

export const replayUrl = (base: string, id: string): string =>
  `${base}/data/forge/replays/${encodeURIComponent(id)}.json.gz`;

/** Fetches `forge/replays/<id>.json.gz`. A 404 means no replay was saved for that game. Throws `ReplayError`. */
export async function fetchReplay(base: string, id: string, f: typeof fetch = fetch): Promise<Replay> {
  if (!isGameId(id)) throw new ReplayError("That is not a valid game id.");
  let res: Response;
  try {
    res = await f(replayUrl(base, id));
  } catch {
    throw new ReplayError("Could not reach the replay. Check your connection and try again.");
  }
  if (res.status === 404)
    throw new ReplayError(
      "No replay was saved for this game. Only some nightly games are kept as replays; you can also open a replay file.",
    );
  if (!res.ok) throw new ReplayError(`Could not load the replay (HTTP ${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  try {
    return await decodeReplayBytes(bytes);
  } catch (e) {
    // A host that answers 200 with its fallback page is the same as nothing saved.
    if (e instanceof ReplayError && new TextDecoder().decode(bytes.slice(0, 15)).trimStart().startsWith("<"))
      throw new ReplayError("No replay was saved for this game.");
    throw e;
  }
}

// ---- playback state machine -------------------------------------------------------------------------------

export const SPEEDS = [0.5, 1, 2, 4, 8] as const;
export type Speed = (typeof SPEEDS)[number];

/** Milliseconds one frame is shown at 1x. */
export const BASE_FRAME_MS = 600;

export interface Playback {
  /** Index of the frame on screen. */
  index: number;
  /** Index of the last frame (frame count - 1). */
  last: number;
  playing: boolean;
  speed: Speed;
}

const clamp = (i: number, last: number): number =>
  Math.min(last, Math.max(0, Math.trunc(Number.isFinite(i) ? i : 0)));

export const initPlayback = (frameCount: number, speed: Speed = 1): Playback => ({
  index: 0,
  last: Math.max(0, frameCount - 1),
  playing: false,
  speed,
});

/**
 * Starts playing. From the last frame it starts over from the first. With reduced motion nothing plays: the
 * viewer only steps.
 */
export function play(s: Playback, reducedMotion = false): Playback {
  if (reducedMotion || s.last === 0) return { ...s, playing: false };
  return { ...s, index: s.index >= s.last ? 0 : s.index, playing: true };
}

export const pause = (s: Playback): Playback => (s.playing ? { ...s, playing: false } : s);

export const toggle = (s: Playback, reducedMotion = false): Playback =>
  s.playing ? pause(s) : play(s, reducedMotion);

/** Moves by whole frames and pauses (stepping is a manual action). */
export const step = (s: Playback, delta: number): Playback => ({
  ...s,
  index: clamp(s.index + delta, s.last),
  playing: false,
});

/** Jumps to a frame. Keeps playing, except on the last frame, where playback ends. */
export function seek(s: Playback, index: number): Playback {
  const i = clamp(index, s.last);
  return { ...s, index: i, playing: s.playing && i < s.last };
}

export const setSpeed = (s: Playback, speed: Speed): Playback => ({ ...s, speed });

/** Advances one frame while playing; stops on the last frame. A paused state does not move. */
export function tick(s: Playback): Playback {
  if (!s.playing) return s;
  const i = Math.min(s.last, s.index + 1);
  return { ...s, index: i, playing: i < s.last };
}

export const atEnd = (s: Playback): boolean => s.index >= s.last;

/** How long to wait before the next tick. */
export const frameDelayMs = (speed: Speed): number => Math.round(BASE_FRAME_MS / speed);

// ---- views over a replay ----------------------------------------------------------------------------------

/** Index of the first frame of a (global) turn; the last frame when the replay never reaches it. */
export function turnStart(frames: readonly ReplayFrame[], turn: number): number {
  const i = frames.findIndex((f) => f.turn >= turn);
  return i < 0 ? Math.max(0, frames.length - 1) : i;
}

/** Names with a count, in order of first appearance: ["Forest", "Forest", "Sol Ring"] → Forest ×2, Sol Ring. */
export function groupNames(names: readonly string[]): { name: string; count: number }[] {
  const out = new Map<string, number>();
  for (const n of names) out.set(n, (out.get(n) ?? 0) + 1);
  return [...out].map(([name, count]) => ({ name, count }));
}

export type SeatStatus = "winner" | "out" | "playing";

/** `out`: life at or below 0 (the replay clears an eliminated player's board). `winner`: only on the last frame. */
export function seatStatus(replay: Replay, frame: ReplayFrame, seat: number): SeatStatus {
  const last = replay.frames.at(-1);
  if (frame.i === last?.i && replay.winner === seat) return "winner";
  return (frame.life[seat] ?? 1) <= 0 ? "out" : "playing";
}

const normName = (s: string): string => s.replace(/[’‘]/g, "'").toLowerCase();

/** Card name → image URL from the loaded card data (Scryfall CDN, unaltered); apostrophes are compared loosely. */
export function imageIndex(cards: readonly { name: string; img: string }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of cards) if (c.img) m.set(normName(c.name), c.img);
  return m;
}

export const imageOf = (index: ReadonlyMap<string, string>, name: string): string | undefined =>
  index.get(normName(name)) ?? index.get(normName(name.split(" // ")[0] ?? name));

const REASONS: Record<ReplayEndReason, string> = {
  life: "life total reached 0",
  commander: "commander damage",
  poison: "poison counters",
  decked: "drew from an empty library",
  concede: "conceded",
  altwin: "alternate win condition",
  timeout: "turn limit",
  draw: "draw",
  unknown: "unknown reason",
};
export const endReasonText = (r: ReplayEndReason): string => REASONS[r];
