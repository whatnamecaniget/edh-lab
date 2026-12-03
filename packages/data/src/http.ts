import { type BulkDeps, createThrottle, USER_AGENT } from "./scryfall/bulk.ts";

export type HttpDeps = BulkDeps;

export const defaultHttpDeps: HttpDeps = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

export interface RetryOptions {
  /** Retries after the first attempt on 429/5xx (default 5). */
  retries?: number;
  /** First backoff in ms; doubles each retry (default 1000). */
  baseMs?: number;
  /** Upper bound for any single wait, including Retry-After (default 120000). */
  maxMs?: number;
  /** Called before each retry wait, so slow runs explain themselves in the log. */
  onRetry?: (info: { url: string; status: number; attempt: number; waitMs: number }) => void;
}

/** Wait before retry number `attempt` (0-based): Retry-After (seconds or HTTP date) if larger than the exponential step. */
export function backoffMs(res: Response, attempt: number, nowMs: number, r: RetryOptions = {}): number {
  const base = r.baseMs ?? 1000;
  const max = r.maxMs ?? 120_000;
  const header = res.headers.get("retry-after")?.trim();
  let wait = base * 2 ** attempt;
  if (header) {
    const secs = Number(header);
    const until = Date.parse(header);
    if (Number.isFinite(secs)) wait = Math.max(wait, secs * 1000);
    else if (Number.isFinite(until)) wait = Math.max(wait, until - nowMs);
  }
  return Math.min(Math.max(wait, 0), max);
}

export interface Requester {
  /** Throttled GET with User-Agent and Accept headers; retries 429/5xx with backoff (honours Retry-After). Returns the last Response. */
  get(url: string, accept?: string): Promise<Response>;
}

/** Creates a requester that keeps requests at least `gapMs` apart. */
export function createRequester(
  gapMs: number,
  overrides: Partial<HttpDeps> = {},
  retry: RetryOptions = {},
): Requester {
  const deps = { ...defaultHttpDeps, ...overrides };
  const throttle = createThrottle(gapMs, deps);
  const retries = retry.retries ?? 5;
  return {
    async get(url, accept = "application/json;q=0.9,*/*;q=0.8") {
      let res: Response | undefined;
      for (let attempt = 0; attempt <= retries; attempt++) {
        await throttle();
        res = await deps.fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: accept } });
        if (res.status !== 429 && res.status < 500) return res;
        if (attempt < retries) {
          const waitMs = backoffMs(res, attempt, deps.now(), retry);
          retry.onRetry?.({ url, status: res.status, attempt: attempt + 1, waitMs });
          await deps.sleep(waitMs);
        }
      }
      return res as Response;
    },
  };
}
