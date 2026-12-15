/** Token bucket: `burst` messages at once, then `perSecond`. Time comes from the caller, so tests need no timers. */
export interface Bucket {
  take(now: number): boolean;
}

export function createBucket(burst: number, perSecond: number): Bucket {
  let tokens = burst;
  let last: number | null = null;
  return {
    take(now) {
      if (last !== null) tokens = Math.min(burst, tokens + (Math.max(0, now - last) / 1000) * perSecond);
      last = now;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}

export interface HostLimits {
  /** Messages a guest may send at once, then per second (all kinds together). */
  burst: number;
  perSecond: number;
  /** Chat lines at once, then per second. */
  chatBurst: number;
  chatPerSecond: number;
  /** Shortest time between two full views asked for by one seat (`resync`). */
  resyncMs: number;
  /** Bad messages (garbage, oversized, wrong token, flooding) before the host ignores that connection. */
  strikes: number;
  /** Answers kept per seat for repeated message ids. */
  acks: number;
}

export const DEFAULT_LIMITS: HostLimits = {
  burst: 40,
  perSecond: 10,
  chatBurst: 5,
  chatPerSecond: 0.5,
  resyncMs: 5_000,
  strikes: 20,
  acks: 200,
};
