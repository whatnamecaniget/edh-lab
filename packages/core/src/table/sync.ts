/**
 * Keeping guests in sync over a metered relay. The host runs `apply` on the full state; after each action it
 * computes every seat's `viewFor` and sends each guest `viewDiff(previousView, nextView)`: small, and built
 * only from what that seat may see. The full view goes only on join or rejoin. Guests never get the state
 * or other players' actions, and cannot run `apply`.
 *
 * A patch is a list of operations on JSON paths (object keys and array indexes):
 * - `{ p, v }` sets the value at `p` (`p` = [] replaces the whole view),
 * - `{ p, del: true }` removes the key at `p`,
 * - `{ p, at, n, ins }` splices the array at `p`: removes `n` items from `at` and inserts `ins`.
 * Arrays are compared by common head and tail, so a card drawn, played or tapped costs one small operation.
 */
import type { TableView } from "./types.ts";

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type ViewPath = (string | number)[];
export type ViewPatchOp =
  | { p: ViewPath; v: JsonValue }
  | { p: ViewPath; del: true }
  | { p: ViewPath; at: number; n: number; ins: JsonValue[] };
export type ViewPatch = ViewPatchOp[];

type JsonObject = { [key: string]: JsonValue };

const isObject = (x: unknown): x is JsonObject => typeof x === "object" && x !== null && !Array.isArray(x);

/** Deep equality of JSON data; a key whose value is undefined counts as absent, as in JSON. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
  }
  return false;
}

function diffArray(a: JsonValue[], b: JsonValue[], path: ViewPath, out: ViewPatch): void {
  const n = Math.min(a.length, b.length);
  let head = 0;
  while (head < n && same(a[head], b[head])) head++;
  let tail = 0;
  while (tail < n - head && same(a[a.length - 1 - tail], b[b.length - 1 - tail])) tail++;
  const removed = a.length - head - tail;
  const added = b.length - head - tail;
  if (removed === added) {
    // Same length: the items changed in place (a card tapped, a counter added).
    for (let i = head; i < head + removed; i++) diff(a[i] as JsonValue, b[i] as JsonValue, [...path, i], out);
    return;
  }
  out.push({ p: path, at: head, n: removed, ins: b.slice(head, b.length - tail) });
}

function diff(a: JsonValue, b: JsonValue, path: ViewPath, out: ViewPatch): void {
  if (same(a, b)) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    diffArray(a, b, path, out);
    return;
  }
  if (isObject(a) && isObject(b)) {
    for (const k of Object.keys(b)) {
      const bv = b[k];
      if (bv === undefined) continue;
      const av = Object.hasOwn(a, k) ? a[k] : undefined;
      if (av === undefined) out.push({ p: [...path, k], v: bv });
      else diff(av, bv, [...path, k], out);
    }
    for (const k of Object.keys(a)) {
      if (a[k] !== undefined && (!Object.hasOwn(b, k) || b[k] === undefined))
        out.push({ p: [...path, k], del: true });
    }
    return;
  }
  out.push({ p: path, v: b });
}

/** The operations that turn `prev` into `next` (empty when they are equal). Pure. */
export function viewDiff(prev: TableView, next: TableView): ViewPatch {
  const out: ViewPatch = [];
  diff(prev as unknown as JsonValue, next as unknown as JsonValue, [], out);
  return out;
}

function badPatch(): never {
  throw new Error("Bad view patch: ask the host for the full view again");
}

function define(obj: JsonObject, key: string, value: JsonValue): void {
  Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}

function patchAt(node: JsonValue, op: ViewPatchOp, i: number): JsonValue {
  const path = op.p;
  if (i === path.length) {
    if ("v" in op) return op.v;
    if (!("at" in op) || !Array.isArray(node)) return badPatch();
    const { at, n, ins } = op;
    if (!Number.isInteger(at) || !Number.isInteger(n) || at < 0 || n < 0 || at + n > node.length) badPatch();
    if (!Array.isArray(ins)) badPatch();
    const copy = node.slice();
    copy.splice(at, n, ...ins);
    return copy;
  }
  const key = path[i];
  if (Array.isArray(node)) {
    if (typeof key !== "number" || !Number.isInteger(key) || key < 0 || key >= node.length) badPatch();
    const copy = node.slice();
    copy[key as number] = patchAt(node[key as number] as JsonValue, op, i + 1);
    return copy;
  }
  // "__proto__" is never a key of a view; refusing it keeps a hostile patch off Object.prototype.
  if (!isObject(node) || typeof key !== "string" || key === "__proto__") return badPatch();
  const copy: JsonObject = { ...node };
  const last = i === path.length - 1;
  if (last && "del" in op) {
    delete copy[key];
  } else if (last && "v" in op) {
    define(copy, key, op.v);
  } else {
    if (!Object.hasOwn(node, key)) badPatch();
    define(copy, key, patchAt(node[key] as JsonValue, op, i + 1));
  }
  return copy;
}

/**
 * `view` with `patch` applied, for the guest. Copy on write: `view` is not changed. Throws on a patch that
 * does not fit the view; the guest should then ask for the full view.
 */
export function applyViewDiff(view: TableView, patch: ViewPatch): TableView {
  if (!Array.isArray(patch)) badPatch();
  let out = view as unknown as JsonValue;
  for (const op of patch) {
    if (!isObject(op) || !Array.isArray(op.p)) badPatch();
    out = patchAt(out, op, 0);
  }
  return out as unknown as TableView;
}
