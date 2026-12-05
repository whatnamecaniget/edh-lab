/**
 * Verbose Forge log → `Replay` (T-080). `buildReplay` works on parsed events; `convertLogToReplayFile` is the
 * self-contained file step (gzipped log in, `<gameId>.json.gz` out) that `runShard` calls for sampled games
 * behind its `replays` option (`--replays`, T-083).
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
