/**
 * Plain JSON on the wire: size and shape limits for anything a peer sends, random ids, and the view diff of
 * `@edh-lab/core` used on any JSON view (its algorithm is generic; only its types name the table view).
 */
import { applyViewDiff, type JsonValue, type TableView, type ViewPatch, viewDiff } from "@edh-lab/core";

export type { JsonValue, ViewPatch };

export interface JsonLimits {
  /** Deepest nesting of arrays and objects. */
  depth: number;
  /** Values in total (every array item, object entry and scalar counts one). */
  nodes: number;
  /** Longest string (keys included). */
  chars: number;
}

export const INTENT_LIMITS: JsonLimits = { depth: 8, nodes: 1000, chars: 500 };

export const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw);

/**
 * A fresh copy of `raw` when it is plain JSON within `limits`, else null. Refuses non-finite numbers, functions,
 * cycles and the key "__proto__", so a hostile message cannot reach Object.prototype through a later spread.
 */
export function plainJson(raw: unknown, limits: JsonLimits = INTENT_LIMITS): JsonValue | null {
  let nodes = 0;
  const walk = (x: unknown, depth: number): JsonValue | undefined => {
    if (++nodes > limits.nodes) return undefined;
    if (x === null || typeof x === "boolean") return x;
    if (typeof x === "number") return Number.isFinite(x) ? x : undefined;
    if (typeof x === "string") return x.length <= limits.chars ? x : undefined;
    if (depth >= limits.depth || typeof x !== "object") return undefined;
    if (Array.isArray(x)) {
      const out: JsonValue[] = [];
      for (const item of x) {
        const v = walk(item, depth + 1);
        if (v === undefined) return undefined;
        out.push(v);
      }
      return out;
    }
    if (Object.getPrototypeOf(x) !== Object.prototype && Object.getPrototypeOf(x) !== null) return undefined;
    const out: { [key: string]: JsonValue } = {};
    for (const [k, item] of Object.entries(x)) {
      if (k === "__proto__" || k.length > limits.chars) return undefined;
      const v = walk(item, depth + 1);
      if (v === undefined) return undefined;
      Object.defineProperty(out, k, { value: v, writable: true, enumerable: true, configurable: true });
    }
    return out;
  };
  return walk(raw, 0) ?? null;
}

/** Size of `message` as JSON in UTF-16 units (what a relay carries, near enough), or null when it is not JSON. */
export function wireSize(message: unknown): number | null {
  try {
    const text = JSON.stringify(message);
    return typeof text === "string" ? text.length : null;
  } catch {
    // Cycles, BigInt, or nesting deep enough to overflow the stack.
    return null;
  }
}

/** Operations that turn one JSON view into the next (`viewDiff` of core: arrays by common head and tail). */
export const jsonDiff = (prev: JsonValue, next: JsonValue): ViewPatch =>
  viewDiff(prev as unknown as TableView, next as unknown as TableView);

/** `view` with `patch` applied; throws when the patch does not fit (ask for the full view again). */
export const jsonPatch = (view: JsonValue, patch: ViewPatch): JsonValue =>
  applyViewDiff(view as unknown as TableView, patch) as unknown as JsonValue;

/** Random bytes as base64url, no padding. */
export function randomToken(bytes: number, random: (n: number) => Uint8Array = cryptoBytes): string {
  return toBase64Url(random(bytes));
}

export const cryptoBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const bin = atob(
      text.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (text.length % 4)) % 4),
    );
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Compares two secrets without stopping at the first different character. */
export function sameSecret(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
