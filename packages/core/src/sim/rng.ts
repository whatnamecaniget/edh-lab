/**
 * Seeded random numbers for the simulator: sfc32 (small fast counting generator, 128-bit state) seeded
 * through splitmix32, plus independent streams per batch (`deriveSeed`) and an in-place Fisher–Yates
 * shuffle over typed arrays. Same seed → same sequence in Node and in every browser.
 */

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in 0..n−1. */
  int(n: number): number;
}

const TWO_32 = 4294967296;

/** One splitmix32 step: advances `state` by the golden ratio and returns a well-mixed 32-bit value. */
function splitmix32(state: number): number {
  let t = state ^ (state >>> 16);
  t = Math.imul(t, 0x21f0aaad);
  t ^= t >>> 15;
  t = Math.imul(t, 0x735a2d97);
  return (t ^ (t >>> 15)) >>> 0;
}

const GOLDEN = 0x9e3779b9;

class Sfc32 implements Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number) {
    let s = seed | 0;
    s = (s + GOLDEN) | 0;
    this.a = splitmix32(s) | 0;
    s = (s + GOLDEN) | 0;
    this.b = splitmix32(s) | 0;
    s = (s + GOLDEN) | 0;
    this.c = splitmix32(s) | 0;
    s = (s + GOLDEN) | 0;
    this.d = splitmix32(s) | 0;
    // Discard the first outputs so nearby seeds have diverged fully.
    for (let i = 0; i < 12; i++) this.next();
  }

  next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) + t;
    this.c |= 0;
    return (t >>> 0) / TWO_32;
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

/** Reduces any number to an unsigned 32-bit seed (non-finite → 0). */
function seed32(seed: number): number {
  return Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0;
}

export function createRng(seed: number): Rng {
  return new Sfc32(seed32(seed));
}

/**
 * The seed of stream `stream` (e.g. batch i) of a run seeded with `seed`: a hash of both, so streams are
 * independent of each other and of how batches are spread over workers.
 */
export function deriveSeed(seed: number, stream: number): number {
  const base = splitmix32((seed32(seed) + GOLDEN) | 0);
  return splitmix32((base + Math.imul(seed32(stream) + 1, GOLDEN)) | 0);
}

/** Fisher–Yates shuffle of `a[from..to)` in place. */
export function shuffle(a: Uint16Array, rng: Rng, from = 0, to: number = a.length): void {
  for (let i = to - 1; i > from; i--) {
    const j = from + rng.int(i - from + 1);
    const t = a[i] as number;
    a[i] = a[j] as number;
    a[j] = t;
  }
}
