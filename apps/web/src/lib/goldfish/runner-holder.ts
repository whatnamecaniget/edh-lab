import type { GoldfishRunner } from "./runner";

/**
 * Creates a runner on first use and disposes it with the page. After `dispose` the holder is closed: `get`
 * returns null, so a start that was still loading when the page went away does not leak a worker pool.
 */
export interface RunnerHolder {
  get(): GoldfishRunner | null;
  dispose(): void;
}

export function createRunnerHolder(create: () => GoldfishRunner): RunnerHolder {
  let runner: GoldfishRunner | null = null;
  let closed = false;
  return {
    get() {
      if (closed) return null;
      runner ??= create();
      return runner;
    },
    dispose() {
      closed = true;
      runner?.dispose();
      runner = null;
    },
  };
}
