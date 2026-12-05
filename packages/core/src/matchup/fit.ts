/**
 * Fits matchup weights to Forge pods by regularised maximum likelihood. The model's log-strengths are linear
 * in the weights, so the objective (mean negative log-likelihood of each pod's outcome + L2 penalty) is convex
 * and smooth, and a small projected Newton method finds its minimum: weights held at a bound with the
 * gradient pushing outwards are fixed, a Newton step (Cholesky, 11 x 11) is taken on the rest, projected
 * onto the constraints (interaction weights >= 0, draw weight bounded) and shortened by Armijo
 * backtracking. A projected gradient step is the fallback when the Newton step does not descend.
 */
import type { PodResult } from "../gauntlet/types.ts";
import { NON_NEGATIVE_TERMS, outcomeProbabilities, termValues } from "./model.ts";
import {
  type DeckFeatures,
  type FitOptions,
  type FitResult,
  TERM_NAMES,
  type TermName,
  type TrainingPod,
  type Weights,
} from "./types.ts";

const T = TERM_NAMES.length;
/** Index of the draw weight in the parameter vector (after the term weights). */
const DRAW = T;
/** Parameters: the term weights, then the draw weight. */
const P = T + 1;
const DRAW_BOUND = 12;
const STEP_MIN = 1e-10;
const ARMIJO = 1e-4;
/**
 * Weak L2 prior on the draw weight (precision 0.01, in summed-NLL units). Without it a pod set with no
 * draws sends the draw weight towards -infinity; with it 400 draw-free pods settle near -7 (about 0.02% no
 * winner), while any real draw count dominates the prior.
 */
const DRAW_PRIOR = 0.01;

interface Prepared {
  /** Term values, row-major: deck i, term t at i * T + t. */
  x: Float64Array;
  decks: number;
  /** Winner index, or `decks` for no winner. */
  outcome: number;
}

function prepare(training: readonly TrainingPod[]): Prepared[] {
  return training.map((pod, i) => {
    const n = pod.features.length;
    if (n === 0) throw new Error(`fitWeights: pod ${i} has no decks`);
    const { winner } = pod;
    if (winner !== null && (!Number.isInteger(winner) || winner < 0 || winner >= n)) {
      throw new Error(`fitWeights: pod ${i} winner ${winner} is not a seat 0-${n - 1}`);
    }
    const x = new Float64Array(n * T);
    termValues(pod.features).forEach((terms, d) => {
      TERM_NAMES.forEach((t, k) => {
        x[d * T + k] = terms[t];
      });
    });
    return { x, decks: n, outcome: winner ?? n };
  });
}

/** Box constraints per parameter: interaction weights >= 0, the draw weight within +-DRAW_BOUND. */
const LOWER: readonly number[] = [
  ...TERM_NAMES.map((t) => (NON_NEGATIVE_TERMS.includes(t) ? 0 : Number.NEGATIVE_INFINITY)),
  -DRAW_BOUND,
];
const UPPER: readonly number[] = [...TERM_NAMES.map(() => Number.POSITIVE_INFINITY), DRAW_BOUND];
/** A parameter this close to a bound counts as on it when choosing the Newton step's free set. */
const ACTIVE_EPS = 1e-8;

function project(theta: Float64Array): void {
  for (let k = 0; k < P; k++) {
    theta[k] = Math.min(UPPER[k] as number, Math.max(LOWER[k] as number, theta[k] as number));
  }
}

/** On a bound with the gradient pushing outwards: the Newton step leaves it where it is. */
const pinned = (theta: Float64Array, grad: Float64Array, k: number): boolean =>
  ((theta[k] as number) <= (LOWER[k] as number) + ACTIVE_EPS && (grad[k] as number) > 0) ||
  ((theta[k] as number) >= (UPPER[k] as number) - ACTIVE_EPS && (grad[k] as number) < 0);

/**
 * Sum of negative log-likelihoods. When `grad` / `hess` are given, the gradient and the Hessian (P x P,
 * row-major) are added into them. Each pod is a softmax over outcomes m (decks, then "no winner") whose
 * logit is a_m . theta, with a_m = (term values of deck m, 0) or (0, ..., 0, 1) for no winner; then
 * grad = sum_m (p_m - y_m) a_m and hess = sum_m p_m a_m a_m^T - mu mu^T with mu = sum_m p_m a_m.
 */
function nll(
  pods: readonly Prepared[],
  theta: Float64Array,
  grad?: Float64Array,
  hess?: Float64Array,
): number {
  let total = 0;
  const draw = theta[DRAW] as number;
  const mu = new Float64Array(P);
  for (const pod of pods) {
    const logits = new Array<number>(pod.decks);
    for (let d = 0; d < pod.decks; d++) {
      let z = 0;
      for (let k = 0; k < T; k++) z += (theta[k] as number) * (pod.x[d * T + k] as number);
      logits[d] = z;
    }
    const { win, draw: pDraw } = outcomeProbabilities(logits, draw);
    const pOut = pod.outcome === pod.decks ? pDraw : (win[pod.outcome] as number);
    total -= Math.log(Math.max(pOut, Number.MIN_VALUE));
    if (grad) {
      for (let d = 0; d < pod.decks; d++) {
        const r = (win[d] as number) - (d === pod.outcome ? 1 : 0);
        if (r === 0) continue;
        for (let k = 0; k < T; k++) grad[k] = (grad[k] as number) + r * (pod.x[d * T + k] as number);
      }
      grad[DRAW] = (grad[DRAW] as number) + pDraw - (pod.outcome === pod.decks ? 1 : 0);
    }
    if (hess) {
      mu.fill(0);
      mu[DRAW] = pDraw;
      hess[DRAW * P + DRAW] = (hess[DRAW * P + DRAW] as number) + pDraw;
      for (let d = 0; d < pod.decks; d++) {
        const p = win[d] as number;
        const o = d * T;
        for (let a = 0; a < T; a++) {
          const xa = pod.x[o + a] as number;
          mu[a] = (mu[a] as number) + p * xa;
          for (let b = 0; b < T; b++)
            hess[a * P + b] = (hess[a * P + b] as number) + p * xa * (pod.x[o + b] as number);
        }
      }
      for (let a = 0; a < P; a++) {
        for (let b = 0; b < P; b++)
          hess[a * P + b] = (hess[a * P + b] as number) - (mu[a] as number) * (mu[b] as number);
      }
    }
  }
  return total;
}

/** Objective per pod: (sum NLL + lambda / 2 * |w|^2 + DRAW_PRIOR / 2 * draw^2) / N, with gradient and Hessian. */
function objective(
  pods: readonly Prepared[],
  theta: Float64Array,
  lambda: number,
  grad?: Float64Array,
  hess?: Float64Array,
): number {
  grad?.fill(0);
  hess?.fill(0);
  let f = nll(pods, theta, grad, hess);
  for (let k = 0; k < P; k++) {
    const w = theta[k] as number;
    const prior = k === DRAW ? DRAW_PRIOR : lambda;
    f += (prior / 2) * w * w;
    if (grad) grad[k] = (grad[k] as number) + prior * w;
    if (hess) hess[k * P + k] = (hess[k * P + k] as number) + prior;
  }
  const n = pods.length;
  if (grad) for (let k = 0; k < P; k++) grad[k] = (grad[k] as number) / n;
  if (hess) for (let k = 0; k < P * P; k++) hess[k] = (hess[k] as number) / n;
  return f / n;
}

/**
 * Solves H x = b for symmetric positive definite H (m x m, row-major) by Cholesky. Returns null when H is
 * not numerically positive definite.
 */
function solveSpd(h: Float64Array, b: Float64Array, m: number): Float64Array | null {
  const l = new Float64Array(m * m);
  for (let i = 0; i < m; i++) {
    for (let j = 0; j <= i; j++) {
      let s = h[i * m + j] as number;
      for (let k = 0; k < j; k++) s -= (l[i * m + k] as number) * (l[j * m + k] as number);
      if (i === j) {
        if (!(s > 0)) return null;
        l[i * m + i] = Math.sqrt(s);
      } else {
        l[i * m + j] = s / (l[j * m + j] as number);
      }
    }
  }
  const y = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let s = b[i] as number;
    for (let k = 0; k < i; k++) s -= (l[i * m + k] as number) * (y[k] as number);
    y[i] = s / (l[i * m + i] as number);
  }
  const x = new Float64Array(m);
  for (let i = m - 1; i >= 0; i--) {
    let s = y[i] as number;
    for (let k = i + 1; k < m; k++) s -= (l[k * m + i] as number) * (x[k] as number);
    x[i] = s / (l[i * m + i] as number);
  }
  return x;
}

/** Feature-free baseline: every seat equally likely, the no-winner share as observed. Mean NLL per pod. */
function baselineLogLoss(pods: readonly Prepared[]): number {
  const draws = pods.filter((p) => p.outcome === p.decks).length;
  const r = draws / pods.length;
  let total = 0;
  for (const p of pods) total -= p.outcome === p.decks ? Math.log(r) : Math.log((1 - r) / p.decks);
  return total / pods.length;
}

/** The baseline's draw weight: exp(d) / (exp(d) + meanDecks) = observed draw share. */
function initialDraw(pods: readonly Prepared[]): number {
  const draws = pods.filter((p) => p.outcome === p.decks).length;
  const meanDecks = pods.reduce((s, p) => s + p.decks, 0) / pods.length;
  const r = Math.min(Math.max(draws / pods.length, 1e-4), 1 - 1e-4);
  return Math.log((r * meanDecks) / (1 - r));
}

/**
 * Armijo backtracking along the projection arc theta -> project(theta + t * dir), t = 1, 1/2, ...
 * Returns the accepted point, or null when no step decreases the objective.
 */
function lineSearch(
  pods: readonly Prepared[],
  theta: Float64Array,
  lambda: number,
  f: number,
  grad: Float64Array,
  dir: Float64Array,
): Float64Array | null {
  for (let t = 1; t > STEP_MIN; t /= 2) {
    const cand = Float64Array.from(theta, (v, k) => v + t * (dir[k] as number));
    project(cand);
    let slope = 0;
    for (let k = 0; k < P; k++) slope += (grad[k] as number) * ((cand[k] as number) - (theta[k] as number));
    if (slope >= 0) continue;
    if (objective(pods, cand, lambda) <= f + ARMIJO * slope) return cand;
  }
  return null;
}

/** Newton step on the parameters not pinned at a bound; null when it cannot be taken or does not descend. */
function newtonStep(
  pods: readonly Prepared[],
  theta: Float64Array,
  lambda: number,
  f: number,
  grad: Float64Array,
  hess: Float64Array,
): Float64Array | null {
  const free: number[] = [];
  for (let k = 0; k < P; k++) if (!pinned(theta, grad, k)) free.push(k);
  const m = free.length;
  if (m === 0) return null;
  const h = new Float64Array(m * m);
  const b = new Float64Array(m);
  free.forEach((a, i) => {
    b[i] = -(grad[a] as number);
    free.forEach((c, j) => {
      h[i * m + j] = hess[a * P + c] as number;
    });
  });
  const x = solveSpd(h, b, m);
  if (!x) return null;
  const dir = new Float64Array(P);
  free.forEach((a, i) => {
    dir[a] = x[i] as number;
  });
  return lineSearch(pods, theta, lambda, f, grad, dir);
}

/** Projected gradient step (the objective is per pod, so its curvature is of order 1 and t = 1 is a fair start). */
function gradientStep(
  pods: readonly Prepared[],
  theta: Float64Array,
  lambda: number,
  f: number,
  grad: Float64Array,
): Float64Array | null {
  return lineSearch(
    pods,
    theta,
    lambda,
    f,
    grad,
    Float64Array.from(grad, (g) => -g),
  );
}

export function fitWeights(training: readonly TrainingPod[], opts: FitOptions = {}): FitResult {
  if (training.length === 0) throw new Error("fitWeights: no training pods");
  const lambda = opts.lambda ?? 1;
  const maxIter = opts.maxIter ?? 100;
  const tol = opts.tol ?? 1e-9;
  if (!(lambda >= 0)) throw new Error("fitWeights: lambda must be >= 0");
  const pods = prepare(training);

  let theta: Float64Array = new Float64Array(P);
  theta[DRAW] = initialDraw(pods);
  project(theta);
  const grad = new Float64Array(P);
  const hess = new Float64Array(P * P);
  let converged = false;
  let iterations = 0;

  while (iterations < maxIter) {
    const f = objective(pods, theta, lambda, grad, hess);
    if (gradientMappingNorm(theta, grad) < tol) {
      converged = true;
      break;
    }
    iterations++;
    const next = newtonStep(pods, theta, lambda, f, grad, hess) ?? gradientStep(pods, theta, lambda, f, grad);
    if (!next) break; // no decrease possible at machine precision
    theta = next;
  }
  if (!converged) {
    objective(pods, theta, lambda, grad);
    converged = gradientMappingNorm(theta, grad) < tol;
  }

  const coef = {} as Record<TermName, number>;
  TERM_NAMES.forEach((t, k) => {
    coef[t] = theta[k] as number;
  });
  const weights: Weights = { coef, draw: theta[DRAW] as number, weightsSource: "fitted", n: training.length };
  return {
    weights,
    logLoss: nll(pods, theta) / pods.length,
    baselineLogLoss: baselineLogLoss(pods),
    iterations,
    converged,
  };
}

/** Largest move of a unit projected-gradient step: 0 exactly at a constrained minimum. */
function gradientMappingNorm(theta: Float64Array, grad: Float64Array): number {
  const p = Float64Array.from(theta, (v, k) => v - (grad[k] as number));
  project(p);
  let m = 0;
  for (let k = 0; k < P; k++) m = Math.max(m, Math.abs((p[k] as number) - (theta[k] as number)));
  return m;
}

/**
 * Forge pod results -> training pods, using the features of each seated deck. Pods with a deck that has no
 * features are skipped and their ids returned, so nothing is dropped silently.
 */
export function trainingFromPods(
  pods: readonly PodResult[],
  features: ReadonlyMap<string, DeckFeatures>,
): { training: TrainingPod[]; skipped: string[] } {
  const training: TrainingPod[] = [];
  const skipped: string[] = [];
  for (const pod of pods) {
    const seated = pod.seats.map((id) => features.get(id));
    if (seated.some((f) => f === undefined)) {
      skipped.push(pod.podId);
      continue;
    }
    training.push({ features: seated as DeckFeatures[], winner: pod.winner });
  }
  return { training, skipped };
}
