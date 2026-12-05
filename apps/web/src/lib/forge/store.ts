import { type Readable, writable } from "svelte/store";
import { base } from "$app/paths";
import { type ForgeResults, loadForgeResults } from "./results";

export type ForgeState = ForgeResults | { status: "idle" } | { status: "loading" };

export interface ForgeStore extends Readable<ForgeState> {
  /** Load once; later calls share the result. */
  load(): Promise<void>;
  /** Fetch again (after an error, or to pick up a new night). */
  reload(): Promise<void>;
}

export function createForgeStore(loader: () => Promise<ForgeResults>): ForgeStore {
  const { subscribe, set } = writable<ForgeState>({ status: "idle" });
  let inflight: Promise<void> | null = null;
  const run = async (): Promise<void> => {
    set({ status: "loading" });
    set(await loader());
  };
  return {
    subscribe,
    load: () => {
      inflight ??= run();
      return inflight;
    },
    reload: () => {
      inflight = run();
      return inflight;
    },
  };
}

export const forgeResults = createForgeStore(() => loadForgeResults({ base }));
