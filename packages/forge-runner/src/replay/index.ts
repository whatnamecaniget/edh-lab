/**
 * Verbose Forge log → `Replay` (T-080). `buildReplay` works on parsed events; `convertLogToReplayFile` is the
 * self-contained file step (gzipped log in, `<gameId>.json.gz` out) that `runShard` will call for sampled games
 * behind a `--replays` option (wiring left to a later task; T-074 owns `src/run/**`).
 */
export { buildReplay, type ReplayMeta, type ReplayResult } from "./build.ts";
export {
  type ConvertLogOptions,
  convertLogToReplayFile,
  decodeReplay,
  encodeReplay,
  type ReplayFileMeta,
  replayFromLog,
} from "./file.ts";
