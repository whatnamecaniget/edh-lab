import { describe, expect, it } from "vitest";
import {
  atLeast,
  type ExactMulliganRule,
  hypergeometricPmf,
  mulliganOutcome,
  pColoursCovered,
  pLandsPlayedAtLeast,
  pLandsSeenAtLeast,
  pOnCurveLandDrops,
} from "../../src/sim/exact.ts";

// ---------------------------------------------------------------------------------------------
// BigInt rationals: the independent reference (tests only).

interface Q {
  n: bigint;
  d: bigint;
}

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
};
const q = (n: bigint, d = 1n): Q => {
  const g = gcd(n, d) || 1n;
  return d < 0n ? { n: -n / g, d: -d / g } : { n: n / g, d: d / g };
};
const ZERO = q(0n);
const ONE = q(1n);
const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
const pow = (a: Q, e: number): Q => {
  let r = ONE;
  for (let i = 0; i < e; i++) r = mul(r, a);
  return r;
};
const SCALE = 10n ** 30n;
const num = (a: Q): number => Number((a.n * SCALE) / a.d) / 1e30;

const chooseBig = (n: number, k: number): bigint => {
  if (k < 0 || k > n || n < 0) return 0n;
  let r = 1n;
  for (let i = 1; i <= k; i++) r = (r * BigInt(n - k + i)) / BigInt(i);
  return r;
};
const hyperQ = (N: number, K: number, n: number, k: number): Q =>
  q(chooseBig(K, k) * chooseBig(N - K, n - k), chooseBig(N, n));
const atLeastQ = (N: number, K: number, n: number, k: number): Q => {
  let s = ZERO;
  for (let i = Math.max(0, k); i <= n; i++) s = add(s, hyperQ(N, K, n, i));
  return s;
};

interface Group {
  mask: number;
  count: number;
}

/** Multivariate hypergeometric by enumerating drawn counts per group (no inclusion–exclusion). */
const coloursQ = (N: number, groups: readonly Group[], n: number, required: number): Q => {
  const others = N - groups.reduce((s, g) => s + g.count, 0);
  let total = 0n;
  const walk = (gi: number, left: number, mask: number, ways: bigint): void => {
    const g = groups[gi];
    if (g === undefined) {
      if ((mask & required) === required) total += ways * chooseBig(others, left);
      return;
    }
    for (let x = 0; x <= Math.min(g.count, left); x++) {
      walk(gi + 1, left - x, x > 0 ? mask | g.mask : mask, ways * chooseBig(g.count, x));
    }
  };
  walk(0, n, 0, 1n);
  return q(total, chooseBig(N, n));
};

// ---------------------------------------------------------------------------------------------
// Brute force over every library order of a toy deck. Only land/nonland matters, so each
// arrangement of K lands among N positions is equally likely. Mulligan attempts are independent
// shuffles, so attempt a is reached with probability P(fail)^a.

interface Outcome {
  weight: Q;
  attempt: number;
  handSize: number;
  handLands: number;
  /** Per turn 1..maxTurn (index turn - 1). */
  seen: number[];
  onCurve: boolean[];
  played: number[];
}

function arrangements(N: number, K: number): boolean[][] {
  const out: boolean[][] = [];
  const cur: boolean[] = [];
  const rec = (pos: number, left: number): void => {
    if (pos === N) {
      if (left === 0) out.push([...cur]);
      return;
    }
    if (left > 0) {
      cur.push(true);
      rec(pos + 1, left - 1);
      cur.pop();
    }
    if (N - pos > left) {
      cur.push(false);
      rec(pos + 1, left);
      cur.pop();
    }
  };
  rec(0, K);
  return out;
}

const landsIn = (o: readonly boolean[], hand: number): number => o.slice(0, hand).filter(Boolean).length;

function playOut(
  o: readonly boolean[],
  hand: number,
  m: number,
  rule: ExactMulliganRule,
  maxTurn: number,
  firstDraw: boolean,
) {
  // Bottom m cards: a land while lands > bottomLandsAbove, else a nonland, else a land.
  let lands = landsIn(o, hand);
  let spells = hand - lands;
  const bottom: boolean[] = [];
  for (let b = 0; b < m; b++) {
    const land = (lands > rule.bottomLandsAbove && lands > 0) || spells === 0;
    bottom.push(land);
    if (land) lands--;
    else spells--;
  }
  const library = [...o.slice(hand), ...bottom];
  const handLands = lands;
  let inHand = lands;
  let seen = lands;
  let played = 0;
  let curve = true;
  let next = 0;
  const res = { handLands, seen: [] as number[], onCurve: [] as boolean[], played: [] as number[] };
  for (let t = 1; t <= maxTurn; t++) {
    if (t > 1 || firstDraw) {
      if (library[next++] === true) {
        inHand++;
        seen++;
      }
    }
    if (inHand > 0) {
      inHand--;
      played++;
    } else curve = false;
    res.seen.push(seen);
    res.onCurve.push(curve);
    res.played.push(played);
  }
  return res;
}

function bruteForce(
  N: number,
  K: number,
  rule: ExactMulliganRule,
  hand: number,
  maxTurn: number,
  firstDraw: boolean,
): Outcome[] {
  const orders = arrangements(N, K);
  const per = q(1n, BigInt(orders.length));
  const free = rule.freeFirst ? 1 : 0;
  // maxMulligans counts every mulligan, the free one included (engine MulliganRule).
  const attempts = Math.min(rule.maxMulligans, hand + free) + 1;
  const keeps = (o: readonly boolean[]): boolean => {
    const l = landsIn(o, hand);
    return l >= rule.minLands && l <= rule.maxLands;
  };
  const fail = q(BigInt(orders.filter((o) => !keeps(o)).length), BigInt(orders.length));
  const out: Outcome[] = [];
  for (let a = 0; a < attempts; a++) {
    const last = a === attempts - 1;
    for (const o of orders) {
      if (!last && !keeps(o)) continue;
      const m = Math.max(0, a - free);
      const r = playOut(o, hand, m, rule, maxTurn, firstDraw);
      out.push({ weight: mul(pow(fail, a), per), attempt: a, handSize: hand - m, ...r });
    }
  }
  return out;
}

const total = (os: readonly Outcome[], pred: (o: Outcome) => boolean): Q =>
  os.filter(pred).reduce((s, o) => add(s, o.weight), ZERO);

const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);

const DEFAULT: ExactMulliganRule = {
  minLands: 2,
  maxLands: 5,
  maxMulligans: 3,
  freeFirst: true,
  bottomLandsAbove: 3,
};
const KEEP_ALL: ExactMulliganRule = {
  minLands: 0,
  maxLands: 99,
  maxMulligans: 0,
  freeFirst: false,
  bottomLandsAbove: 99,
};
const EPS = 1e-12;
const inUnit = (p: number): void => {
  expect(p).toBeGreaterThanOrEqual(0);
  expect(p).toBeLessThanOrEqual(1);
};

// ---------------------------------------------------------------------------------------------

describe("hypergeometric (N = 99, K = 37)", () => {
  const pinned = [0.033035, 0.152788, 0.289493, 0.291156, 0.167785, 0.055369, 0.009682, 0.000692];

  it("pmf for 7 cards matches the pinned values to 6 decimals and BigInt rationals to 1e-12", () => {
    const ps: number[] = [];
    for (let k = 0; k <= 7; k++) {
      const p = hypergeometricPmf(99, 37, 7, k);
      expect(p).toBeCloseTo(pinned[k] as number, 6);
      expect(Math.abs(p - num(hyperQ(99, 37, 7, k)))).toBeLessThan(EPS);
      inUnit(p);
      ps.push(p);
    }
    expect(Math.abs(sum(ps) - 1)).toBeLessThan(EPS);
  });

  it("is 0 outside the support", () => {
    expect(hypergeometricPmf(99, 37, 7, -1)).toBe(0);
    expect(hypergeometricPmf(99, 37, 7, 8)).toBe(0);
    expect(hypergeometricPmf(10, 2, 5, 3)).toBe(0);
    expect(hypergeometricPmf(10, 9, 5, 3)).toBe(0);
    expect(hypergeometricPmf(10, 2, 0, 0)).toBe(1);
  });

  it("P(2 ≤ lands ≤ 5 in 7) = 0.803803", () => {
    const p = atLeast(99, 37, 7, 2) - atLeast(99, 37, 7, 6);
    expect(p).toBeCloseTo(0.803803, 6);
    const exact = sub(atLeastQ(99, 37, 7, 2), atLeastQ(99, 37, 7, 6));
    expect(Math.abs(p - num(exact))).toBeLessThan(EPS);
  });

  it.each([
    [37, 10, 3, 0.80038],
    [37, 11, 4, 0.648804],
    [18, 9, 1, 0.849288],
  ])("atLeast(99, %i, %i, %i) = %f", (K, n, k, expected) => {
    const p = atLeast(99, K, n, k);
    expect(p).toBeCloseTo(expected, 6);
    expect(Math.abs(p - num(atLeastQ(99, K, n, k)))).toBeLessThan(EPS);
    inUnit(p);
  });

  it("atLeast is 1 for k ≤ 0 and 0 beyond the support", () => {
    expect(atLeast(99, 37, 7, 0)).toBe(1);
    expect(atLeast(99, 37, 7, -3)).toBe(1);
    expect(atLeast(99, 37, 7, 8)).toBe(0);
    expect(atLeast(99, 3, 7, 4)).toBe(0);
  });

  it("stays finite and accurate for a library too large for plain doubles (log-space fallback)", () => {
    const p = hypergeometricPmf(2000, 800, 1000, 400);
    expect(Number.isFinite(p)).toBe(true);
    inUnit(p);
    expect(Math.abs(p - num(hyperQ(2000, 800, 1000, 400)))).toBeLessThan(1e-9);
  });
});

describe("pColoursCovered", () => {
  const G = 16;
  const U = 2;
  const groups: Group[] = [
    { mask: G, count: 12 },
    { mask: U, count: 12 },
    { mask: G | U, count: 6 },
  ];

  it("12 G, 12 U, 6 G/U, 69 others: P(≥ 1 G and ≥ 1 U source in 10) = 0.780686", () => {
    const p = pColoursCovered(99, groups, 10, G | U);
    expect(p).toBeCloseTo(0.780686, 6);
    expect(Math.abs(p - num(coloursQ(99, groups, 10, G | U)))).toBeLessThan(EPS);
    inUnit(p);
  });

  it("one required colour reduces to atLeast over its sources", () => {
    expect(Math.abs(pColoursCovered(99, groups, 9, G) - atLeast(99, 18, 9, 1))).toBeLessThan(EPS);
  });

  it("agrees with enumeration on a five-colour, six-group deck", () => {
    const g6: Group[] = [
      { mask: 1, count: 5 },
      { mask: 4, count: 4 },
      { mask: 8 | 16, count: 3 },
      { mask: 1 | 4, count: 2 },
      { mask: 31, count: 2 },
      { mask: 2, count: 6 },
    ];
    for (const n of [0, 1, 7, 12]) {
      const p = pColoursCovered(99, g6, n, 31);
      expect(Math.abs(p - num(coloursQ(99, g6, n, 31)))).toBeLessThan(EPS);
      inUnit(p);
    }
  });

  it("nothing required is certain; an unsupplied colour is impossible", () => {
    expect(pColoursCovered(99, groups, 0, 0)).toBe(1);
    expect(pColoursCovered(99, groups, 10, 4)).toBe(0);
  });

  it("rejects more than six groups or more group cards than the library", () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({ mask: 1 << (i % 5), count: 1 }));
    expect(() => pColoursCovered(99, seven, 7, 1)).toThrow();
    expect(() => pColoursCovered(10, [{ mask: 1, count: 11 }], 7, 1)).toThrow();
  });
});

describe("mulliganOutcome (rule {2, 5, 3, true, 3}, N = 99, K = 37)", () => {
  const out = mulliganOutcome(99, 37, DEFAULT);
  const qKeep = sub(atLeastQ(99, 37, 7, 2), atLeastQ(99, 37, 7, 6));
  const qFail = sub(ONE, qKeep);

  // Engine reading (T-050 MulliganRule): maxMulligans counts every mulligan, the free one included, so
  // the default allows attempts 0..3 and the last one keeps unconditionally. The card's pinned 0.006070
  // for attempt 3 is q(1 − q)^3, the share that would keep on attempt 3 by choice; the engine keeps all
  // of (1 − q)^3 ≈ 0.007552 there.
  it("P(keep on attempt i) = q(1 − q)^i for i = 0..2, the last attempt (3) absorbs the remainder", () => {
    const pinned = [0.803803, 0.157704, 0.030941];
    expect(out.keepAttempt).toHaveLength(4);
    for (let i = 0; i < 3; i++) {
      expect(out.keepAttempt[i]).toBeCloseTo(pinned[i] as number, 6);
      expect(Math.abs((out.keepAttempt[i] as number) - num(mul(qKeep, pow(qFail, i))))).toBeLessThan(EPS);
    }
    expect(num(mul(qKeep, pow(qFail, 3)))).toBeCloseTo(0.00607, 6);
    expect(out.keepAttempt[3]).toBeCloseTo(0.007552, 6);
    expect(Math.abs((out.keepAttempt[3] as number) - num(pow(qFail, 3)))).toBeLessThan(EPS);
  });

  it("each distribution sums to 1 within 1e-12 and every entry is a probability", () => {
    expect(Math.abs(sum(out.keepAttempt) - 1)).toBeLessThan(EPS);
    expect(Math.abs(sum(out.counted) - 1)).toBeLessThan(EPS);
    expect(Math.abs(sum(out.finalLands.map(sum)) - 1)).toBeLessThan(EPS);
    for (const p of [...out.keepAttempt, ...out.counted, ...out.finalLands.flat()]) inUnit(p);
  });

  it("CR 103.5c: the free first mulligan bottoms nothing (final hand size 7 after attempt 1)", () => {
    // Three mulligans in all, the first free: 0, 1 or 2 counted.
    expect(out.counted).toHaveLength(3);
    expect(Math.abs((out.counted[0] as number) - num(sub(ONE, pow(qFail, 2))))).toBeLessThan(EPS);
    const sevens = sum(out.finalLands[7] as number[]);
    expect(Math.abs(sevens - ((out.keepAttempt[0] as number) + (out.keepAttempt[1] as number)))).toBeLessThan(
      EPS,
    );
    // Hand sizes 6 and 5 carry counted mulligans 1 and 2; nothing smaller occurs.
    for (let m = 1; m <= 2; m++) {
      expect(Math.abs(sum(out.finalLands[7 - m] as number[]) - (out.counted[m] as number))).toBeLessThan(EPS);
    }
    for (let h = 0; h <= 4; h++) expect(sum(out.finalLands[h] as number[])).toBe(0);
  });

  it("CR 103.5: without the free mulligan the first mulligan already bottoms a card", () => {
    const strict = mulliganOutcome(99, 37, { ...DEFAULT, freeFirst: false });
    expect(strict.keepAttempt).toHaveLength(4);
    expect(strict.counted).toHaveLength(4);
    expect(strict.counted[1]).toBe(strict.keepAttempt[1]);
    expect(Math.abs(sum(strict.finalLands[6] as number[]) - (strict.counted[1] as number))).toBeLessThan(EPS);
  });

  it("CR 103.5: no further mulligan once the hand would be zero cards (7 counted plus the free one)", () => {
    const many = mulliganOutcome(99, 37, { ...DEFAULT, maxMulligans: 20 });
    expect(many.counted).toHaveLength(8);
    expect(many.keepAttempt).toHaveLength(9);
    expect(Math.abs(sum(many.keepAttempt) - 1)).toBeLessThan(EPS);
    const strict = mulliganOutcome(99, 37, { ...DEFAULT, maxMulligans: 20, freeFirst: false });
    expect(strict.keepAttempt).toHaveLength(8);
  });

  it("bottoming follows the policy: lands go while lands exceed bottomLandsAbove", () => {
    // Five-card hands come only from attempt 3 (always kept, two bottomed). Lands go while > 3:
    // 7 → 5, 6 → 4, 5 → 3, 4 → 3 (then a nonland); 0..3 lands bottom only nonlands.
    const five = out.finalLands[5] as number[];
    const at3 = (k: number): number => num(mul(pow(qFail, 3), hyperQ(99, 37, 7, k)));
    for (const l of [0, 1, 2]) expect(Math.abs((five[l] as number) - at3(l))).toBeLessThan(EPS);
    expect(Math.abs((five[3] as number) - (at3(3) + at3(4) + at3(5)))).toBeLessThan(EPS);
    expect(Math.abs((five[4] as number) - at3(6))).toBeLessThan(EPS);
    expect(Math.abs((five[5] as number) - at3(7))).toBeLessThan(EPS);
  });
});

describe("lands seen, on-curve drops and lands played", () => {
  const toyRules: [string, ExactMulliganRule][] = [
    ["keep all", { minLands: 0, maxLands: 3, maxMulligans: 0, freeFirst: false, bottomLandsAbove: 3 }],
    [
      "free first then one counted",
      { minLands: 1, maxLands: 2, maxMulligans: 2, freeFirst: true, bottomLandsAbove: 1 },
    ],
    [
      "hand down to zero",
      { minLands: 3, maxLands: 3, maxMulligans: 9, freeFirst: true, bottomLandsAbove: 1 },
    ],
    [
      "two counted, lands bottomed first",
      { minLands: 2, maxLands: 3, maxMulligans: 2, freeFirst: false, bottomLandsAbove: 0 },
    ],
  ];

  describe.each(toyRules)("toy deck (12 cards, 4 lands, hand 3), rule %s", (_name, rule) => {
    for (const firstDraw of [false, true]) {
      const brute = bruteForce(12, 4, rule, 3, 4, firstDraw);

      it(`pOnCurveLandDrops equals brute force over all orders for t ≤ 4 (firstDraw ${firstDraw})`, () => {
        for (let t = 1; t <= 4; t++) {
          const p = pOnCurveLandDrops(12, 4, rule, t, firstDraw, 3);
          expect(Math.abs(p - num(total(brute, (o) => o.onCurve[t - 1] === true)))).toBeLessThan(EPS);
          inUnit(p);
        }
      });

      it(`pLandsSeenAtLeast and pLandsPlayedAtLeast equal brute force (firstDraw ${firstDraw})`, () => {
        for (let t = 1; t <= 4; t++) {
          for (let k = 0; k <= 5; k++) {
            const seen = pLandsSeenAtLeast(12, 4, rule, t, k, firstDraw, 3);
            const played = pLandsPlayedAtLeast(12, 4, rule, t, k, firstDraw, 3);
            expect(Math.abs(seen - num(total(brute, (o) => (o.seen[t - 1] as number) >= k)))).toBeLessThan(
              EPS,
            );
            expect(
              Math.abs(played - num(total(brute, (o) => (o.played[t - 1] as number) >= k))),
            ).toBeLessThan(EPS);
            inUnit(seen);
            inUnit(played);
          }
        }
      });
    }

    it("mulliganOutcome equals brute force", () => {
      const brute = bruteForce(12, 4, rule, 3, 1, true);
      const out = mulliganOutcome(12, 4, rule, 3);
      out.keepAttempt.forEach((p, a) => {
        expect(Math.abs(p - num(total(brute, (o) => o.attempt === a)))).toBeLessThan(EPS);
      });
      out.finalLands.forEach((row, h) => {
        row.forEach((p, l) => {
          expect(Math.abs(p - num(total(brute, (o) => o.handSize === h && o.handLands === l)))).toBeLessThan(
            EPS,
          );
        });
      });
    });
  });

  it("pOnCurveLandDrops is monotone non-increasing in t (N = 99, K = 37)", () => {
    for (const firstDraw of [false, true]) {
      let prev = 1;
      for (let t = 1; t <= 12; t++) {
        const p = pOnCurveLandDrops(99, 37, DEFAULT, t, firstDraw);
        inUnit(p);
        expect(p).toBeLessThanOrEqual(prev);
        prev = p;
      }
    }
  });

  it("CR 103.8a: the player going first in a two-player game skips the turn-1 draw (firstDraw false sees only the kept hand)", () => {
    const out = mulliganOutcome(99, 37, DEFAULT);
    for (let k = 0; k <= 7; k++) {
      let want = 0;
      for (const row of out.finalLands) for (let l = k; l < row.length; l++) want += row[l] as number;
      expect(Math.abs(pLandsSeenAtLeast(99, 37, DEFAULT, 1, k, false) - want)).toBeLessThan(EPS);
    }
  });

  it("CR 103.8c: in multiplayer no one skips the first draw (firstDraw true sees exactly one card more)", () => {
    for (let t = 1; t <= 8; t++) {
      for (let k = 0; k <= 9; k++) {
        const withDraw = pLandsSeenAtLeast(99, 37, DEFAULT, t, k, true);
        const oneTurnLater = pLandsSeenAtLeast(99, 37, DEFAULT, t + 1, k, false);
        expect(Math.abs(withDraw - oneTurnLater)).toBeLessThan(EPS);
      }
    }
    expect(pLandsSeenAtLeast(99, 37, DEFAULT, 1, 3, true)).toBeGreaterThan(
      pLandsSeenAtLeast(99, 37, DEFAULT, 1, 3, false),
    );
  });

  it("CR 305.2: one land drop per turn, so lands played by turn t never exceed t", () => {
    for (let t = 1; t <= 10; t++) {
      expect(pLandsPlayedAtLeast(99, 37, DEFAULT, t, t + 1, true)).toBe(0);
      const played = pLandsPlayedAtLeast(99, 37, DEFAULT, t, t, true);
      expect(Math.abs(played - pOnCurveLandDrops(99, 37, DEFAULT, t, true))).toBeLessThan(EPS);
      expect(played).toBeLessThanOrEqual(pLandsSeenAtLeast(99, 37, DEFAULT, t, t, true) + EPS);
    }
  });

  it("a keep-everything rule reduces lands seen to plain hypergeometric", () => {
    for (let t = 1; t <= 6; t++) {
      for (let k = 0; k <= 8; k++) {
        const p = pLandsSeenAtLeast(99, 37, KEEP_ALL, t, k, true);
        expect(Math.abs(p - num(atLeastQ(99, 37, 7 + t, k)))).toBeLessThan(EPS);
      }
    }
  });
});
