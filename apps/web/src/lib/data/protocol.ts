import type { NameKeys } from "./index-builder";
import type { CachedFile } from "./loader";

export type FileKind = "cards" | "prints";

/** Messages between the page and the data worker (data.worker.ts). */
export type WorkerRequest =
  | { id: number; op: "get"; name: string }
  | { id: number; op: "put"; file: CachedFile }
  | { id: number; op: "delete"; name: string }
  | { id: number; op: "parse"; kind: FileKind; bytes: ArrayBuffer; chunk: number }
  /** Stop parse `target`: no more chunks are sent for it. */
  | { id: number; op: "cancel"; target: number };

/**
 * A parse answers with several `chunk` messages and then one `done`. Each message is its own task on
 * the page, so taking in 35k cards never blocks the main thread for long (one big message would).
 * Card chunks carry their name keys, computed in the worker.
 */
export type WorkerReply =
  | { id: number; kind: "chunk"; items: unknown[]; names?: NameKeys }
  | { id: number; kind: "done"; value?: CachedFile }
  | { id: number; kind: "error"; error: string };
