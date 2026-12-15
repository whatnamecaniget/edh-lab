/** Token bucket: `burst` messages at once, then `perSecond`. Time comes from the caller, so tests need no timers. */
export interface Bucket {
  take(now: number): boolean;
}

/** Bytes the host may send because of one seat: `burst` at once, refilled at `perSecond`. */
export interface ByteBudget {
  /** What is left now; zero or less means over budget. */
  left(now: number): number;
  spend(bytes: number, now: number): void;
}

export function createByteBudget(burst: number, perSecond: number): ByteBudget {
  let level = burst;
  let last: number | null = null;
  const refill = (now: number): void => {
    if (last !== null) level = Math.min(burst, level + (Math.max(0, now - last) / 1000) * perSecond);
    last = now;
  };
  return {
    left(now) {
      refill(now);
      return level;
    },
    spend(bytes, now) {
      refill(now);
      level -= bytes;
    },
  };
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
  /** Presence changes at once, then per second (each one goes to every player). */
  presenceBurst: number;
  presencePerSecond: number;
  /**
   * Bytes the host may send because of one seat's messages (its moves fan out to everyone, its rejoins cost a
   * full view): `seatBytesBurst` at once, then `seatBytesPerSecond`. Over it, the seat's messages get
   * "slow-down" (soft); sending on regardless counts as strikes (hard).
   */
  seatBytesBurst: number;
  seatBytesPerSecond: number;
  /** Shortest time between two full views asked for by one seat (`resync`). */
  resyncMs: number;
  /** Bad messages (garbage, oversized, wrong token, flooding) before the host ignores that connection. */
  strikes: number;
  /** Answers kept per seat for repeated message ids. */
  acks: number;
  /** A player disconnected this long during a game shows as away (and a stand-in bot may play for them). */
  awayMs: number;
}

export const DEFAULT_LIMITS: HostLimits = {
  burst: 40,
  perSecond: 10,
  chatBurst: 5,
  chatPerSecond: 0.5,
  presenceBurst: 3,
  presencePerSecond: 0.2,
  // About 3.6 MB an hour per seat at most: a real game sends far less (500 moves, about 0.5 MB in all).
  seatBytesBurst: 1_000_000,
  seatBytesPerSecond: 1_000,
  resyncMs: 5_000,
  strikes: 20,
  acks: 200,
  awayMs: 60_000,
};
