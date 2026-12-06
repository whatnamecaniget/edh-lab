import type { Accumulator, CompiledDeck, GoldfishOptions, Policy } from "@edh-lab/core";

/**
 * Messages between the runner and a goldfish worker. `deck` is sent with the first batch a worker gets in a
 * run; the worker caches it by `runId`, so later batches of that run omit it.
 */
export interface RunMessage {
  type: "run";
  runId: number;
  deck?: CompiledDeck;
  opts: GoldfishOptions;
  /** A tuned play policy (T-117); absent = the engine's default play. */
  policy?: Policy;
  batchIndex: number;
  games: number;
}

export interface DoneMessage {
  type: "done";
  runId: number;
  batchIndex: number;
  acc: Accumulator;
  ms: number;
}

export interface ErrorMessage {
  type: "error";
  runId: number;
  batchIndex: number;
  message: string;
}

export type WorkerRequest = RunMessage;
export type WorkerResponse = DoneMessage | ErrorMessage;
