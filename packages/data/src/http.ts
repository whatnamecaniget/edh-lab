import { type BulkDeps, createThrottle, USER_AGENT } from "./scryfall/bulk.ts";

export type HttpDeps = BulkDeps;

export const defaultHttpDeps: HttpDeps = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

export interface Requester {
  /** Throttled GET with User-Agent and Accept headers; retries 429/5xx up to 3 times. Returns the Response. */
  get(url: string, accept?: string): Promise<Response>;
}

/** Creates a requester that keeps requests at least `gapMs` apart. */
export function createRequester(gapMs: number, overrides: Partial<HttpDeps> = {}): Requester {
  const deps = { ...defaultHttpDeps, ...overrides };
  const throttle = createThrottle(gapMs, deps);
  return {
    async get(url, accept = "application/json;q=0.9,*/*;q=0.8") {
      let res: Response | undefined;
      for (let attempt = 0; attempt < 4; attempt++) {
        await throttle();
        res = await deps.fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: accept } });
        if (res.status !== 429 && res.status < 500) return res;
        await deps.sleep(1000 * 2 ** attempt);
      }
      return res as Response;
    },
  };
}
