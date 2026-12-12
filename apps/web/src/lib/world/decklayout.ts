import type { CategoryId } from "./deckdata";

/**
 * Where everything of an open deck lies on its table: a flat sheet facing the eye, measured in card widths, x from the
 * middle to the right, y from the top edge downward (so every y is negative), z toward the eye. Two layouts: the
 * categories as fans on shelves, and the mana curve as columns. A wide screen shows all of it at once; an upright one
 * shows it at a readable size and scrolls. No drawing code in here.
 */

export type DeckLayoutMode = "categories" | "curve";
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Turned by this much in the plane of the table (radians, anticlockwise). */
  r: number;
  s: number;
}

/**
 * The character of a category's fan: `bow` arches it, `slant` raises its right end, `turn` opens it like a hand,
 * `lean` tips every card the same way, `zig` sets every other card higher, `loose` scatters them a little.
 */
export interface FanShape {
  bow: number;
  slant: number;
  turn: number;
  lean: number;
  zig: number;
  loose: number;
}
const shape = (s: Partial<FanShape>): FanShape => ({
  bow: 0,
  slant: 0,
  turn: 0,
  lean: 0,
  zig: 0,
  loose: 0,
  ...s,
});
export const FAN_SHAPES: Record<CategoryId, FanShape> = {
  commander: shape({}),
  // a broad rank, shoulder to shoulder
  creatures: shape({ bow: 0.09, turn: 0.035 }),
  // steps that climb
  ramp: shape({ slant: 0.28 }),
  // a hand of cards
  draw: shape({ bow: 0.15, turn: 0.15 }),
  // blades, all leaning one way
  removal: shape({ slant: -0.1, lean: -0.075 }),
  // a burst
  wipes: shape({ bow: 0.08, turn: 0.2 }),
  // filed, every other one pulled up to be found again
  tutors: shape({ zig: 0.13 }),
  // odds and ends, loosely laid
  utility: shape({ loose: 1 }),
  // the ground: flat and level
  lands: shape({}),
};

export interface Shelf {
  id: CategoryId;
  /** Places on it: its cards, and after them one for each pile of basic lands. */
  n: number;
  /** The slot it rests in (the outer edges of its first and last card), and the middle height of its first line. */
  x0: number;
  x1: number;
  y: number;
  lines: number;
  perLine: number;
  /** How far left and right it may reach when it is spread. */
  min: number;
  max: number;
  shape: FanShape;
}

export interface Column {
  label: string;
  /** Cards counted with their copies. */
  count: number;
  /** Places in it. */
  n: number;
  x: number;
  /** Where its heading stands. */
  head: number;
  /** The middle height of its first card, the step down to the next, the size of its cards. */
  top: number;
  step: number;
  s: number;
}

export interface TableLayout {
  mode: DeckLayoutMode;
  width: number;
  /** How far down the content reaches (a positive number). */
  height: number;
  /** The commander's card, and the open box (`s` is the box's width). */
  hero: Pose;
  box: { x: number; y: number; s: number };
  shelves: Shelf[];
  columns: Column[];
}

export interface TableSpec {
  /** The categories that have places, in order, the commander's left out. */
  shelves: { id: CategoryId; n: number }[];
  /** The curve's columns, left to right: lands first, then each mana value. */
  columns: { label: string; n: number; count: number }[];
}

export interface TableForm {
  /** All of it at once (a wide screen), or a strip that scrolls (an upright one). */
  wide: boolean;
  width: number;
  /** A wide table's height. */
  height: number;
  /** A wide table's lower left corner is kept clear (the compass stands there): this wide, this high. */
  clear: [number, number];
}

/** The most of a card that shows beside the next one at rest and when its fan is spread; lines of one fan; the label's room. */
const REST = 0.66;
const SPREAD = 0.94;
const LINE = 1.46;
const GAP = 0.55;
const CARD = 1.396;
/** Rows of shelves on a wide table. */
const ROWS = 5;
const weight = (n: number) => 1 + (n - 1) * 0.5;

/** Splits the shelves, in order, into rows so that the fullest row (for its room) is as empty as can be. */
function rowsOf(list: TableSpec["shelves"], room: number[]): number[][] {
  const R = room.length;
  const n = list.length;
  if (n <= R) return list.map((_, i) => [i]);
  let best: number[][] = [];
  let bestLoad = Number.POSITIVE_INFINITY;
  const cuts: number[] = [];
  const walk = (from: number, row: number) => {
    if (row === R - 1) {
      const rows = [...cuts, n].map((end, r) =>
        Array.from({ length: end - (r ? cuts[r - 1] : 0) }, (_, k) => (r ? cuts[r - 1] : 0) + k),
      );
      const load = Math.max(
        ...rows.map(
          (ids, r) => (ids.reduce((w, i) => w + weight(list[i].n), 0) + GAP * (ids.length - 1)) / room[r],
        ),
      );
      if (load < bestLoad) {
        bestLoad = load;
        best = rows;
      }
      return;
    }
    for (let end = from + 1; end <= n - (R - 1 - row); end++) {
      cuts[row] = end;
      walk(end, row + 1);
    }
    cuts.length = row;
  };
  walk(0, 0);
  return best;
}

export function layoutTable(spec: TableSpec, mode: DeckLayoutMode, form: TableForm): TableLayout {
  const W = form.width;
  const shelves: Shelf[] = [];
  const columns: Column[] = [];
  if (form.wide) {
    const H = form.height;
    // the commander and the open box stand in a column of their own on the right, beside the panel
    const HERO = 2.15;
    const side = HERO + 0.75;
    const X0 = -W / 2;
    const X1 = W / 2 - side;
    const hero: Pose = { x: W / 2 - side / 2 + 0.1, y: -(0.12 + (HERO * CARD) / 2), z: 0.1, r: 0, s: HERO };
    const box = { x: hero.x, y: -(H - 1.55), s: 1.55 };
    if (mode === "categories") {
      const pitch = H / ROWS;
      const room = Array.from(
        { length: ROWS },
        (_, r) => X1 - X0 - (H - (r + 1) * pitch < form.clear[1] ? form.clear[0] : 0),
      );
      rowsOf(spec.shelves, room).forEach((ids, r) => {
        const left = X1 - room[r];
        const free = room[r] - GAP * (ids.length - 1);
        const sum = ids.reduce((w, i) => w + weight(spec.shelves[i].n), 0);
        let x = left;
        for (const i of ids) {
          const { id, n } = spec.shelves[i];
          const wide = Math.min(1 + (n - 1) * REST, (free * weight(n)) / sum);
          shelves.push({
            id,
            n,
            x0: x,
            x1: x + wide,
            y: -(0.74 + r * pitch),
            lines: 1,
            perLine: n,
            min: left,
            max: X1,
            shape: FAN_SHAPES[id],
          });
          // what a short fan leaves over goes to the gap after it
          x += Math.max(wide, Math.min((free * weight(n)) / sum, wide + 0.9)) + GAP;
        }
      });
    } else {
      const k = spec.columns.length;
      const pitch = (X1 - X0) / k;
      const s = Math.min(1, pitch / 1.1);
      spec.columns.forEach((c, i) => {
        const x = X0 + pitch * (i + 0.5);
        const top = -(0.62 + (CARD * s) / 2);
        const clear = x - pitch / 2 < X0 + form.clear[0] ? form.clear[1] : 0.25;
        const room = H - clear + top - (CARD * s) / 2;
        columns.push({
          ...c,
          x,
          head: -0.08,
          top,
          s,
          step: c.n > 1 ? Math.min(0.36 * s, room / (c.n - 1)) : 0,
        });
      });
    }
    return { mode, width: W, height: H, hero, box, shelves, columns };
  }
  // upright: the commander and the box side by side at the head, then one thing under another
  const HERO = 1.5;
  const head = HERO * CARD + 0.85;
  const hero: Pose = { x: -W / 2 + 0.25 + HERO / 2, y: -(0.5 + (HERO * CARD) / 2), z: 0.1, r: 0, s: HERO };
  // the box's lid stands up behind it: it is set low in the row, clear of the top bar
  const box = { x: W / 2 - 1.5, y: -(head - 0.95), s: 1.2 };
  let y = head + 0.25;
  if (mode === "categories") {
    const list = spec.shelves;
    for (let i = 0; i < list.length; i++) {
      const { id, n } = list[i];
      const lines = Math.max(1, Math.ceil((1 + (n - 1) * 0.36) / W));
      const next = list[i + 1];
      // two short fans share a row
      const pair = lines === 1 && next && weight(n) + weight(next.n) + GAP <= W ? next : null;
      const perLine = Math.ceil(n / lines);
      const wide = pair
        ? Math.min(1 + (n - 1) * REST, ((W - GAP) * weight(n)) / (weight(n) + weight(pair.n)))
        : W;
      shelves.push({
        id,
        n,
        x0: -W / 2,
        x1: -W / 2 + Math.min(wide, 1 + (perLine - 1) * REST),
        y: -(y + 0.7),
        lines,
        perLine,
        min: -W / 2,
        max: W / 2,
        shape: FAN_SHAPES[id],
      });
      if (pair) {
        const x0 = -W / 2 + wide + GAP;
        shelves.push({
          id: pair.id,
          n: pair.n,
          x0,
          x1: Math.min(W / 2, x0 + 1 + (pair.n - 1) * REST),
          y: -(y + 0.7),
          lines: 1,
          perLine: pair.n,
          min: -W / 2,
          max: W / 2,
          shape: FAN_SHAPES[pair.id],
        });
        i++;
      }
      y += (lines - 1) * LINE + CARD + 0.55;
    }
  } else {
    const per = Math.max(3, Math.floor(W / 1.04));
    const bands = Math.ceil(spec.columns.length / per);
    const each = Math.ceil(spec.columns.length / bands);
    const pitch = W / each;
    const s = Math.min(1, pitch / 1.06);
    for (let b = 0; b < bands; b++) {
      const cols = spec.columns.slice(b * each, (b + 1) * each);
      const most = Math.max(...cols.map((c) => c.n));
      const step = 0.3 * s;
      cols.forEach((c, i) => {
        columns.push({
          ...c,
          x: -W / 2 + pitch * (i + 0.5),
          head: -(y + 0.02),
          top: -(y + 0.5 + (CARD * s) / 2),
          s,
          step,
        });
      });
      y += 0.5 + CARD * s + Math.max(0, most - 1) * step + 0.4;
    }
  }
  return { mode, width: W, height: y + 0.2, hero, box, shelves, columns };
}

const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v) - 0.5;
};

/** How far apart the cards of a line of `m` stand: at rest in the shelf's slot, spread over what room the table has. */
function stepOf(sh: Shelf, m: number, spread: number): number {
  if (m < 2) return 0;
  const rest = Math.min(REST, (sh.x1 - sh.x0 - 1) / (m - 1));
  const wide = Math.max(rest, Math.min(SPREAD, (sh.max - sh.min - 1) / (m - 1)));
  return rest + (wide - rest) * spread;
}

/** Where place j of a shelf is, with its fan spread by `spread` (0 at rest, 1 brought forward). */
export function shelfPose(sh: Shelf, j: number, spread: number, out: Pose): Pose {
  const line = Math.min(sh.lines - 1, Math.floor(j / sh.perLine));
  const k = j - line * sh.perLine;
  const m = Math.max(1, Math.min(sh.perLine, sh.n - line * sh.perLine));
  const step = stepOf(sh, m, spread);
  const total = 1 + (m - 1) * step;
  // it grows from its own left edge, and is pushed back inside the table where it would leave it
  const left = Math.max(sh.min, Math.min(sh.x0, sh.max - total));
  const u = m > 1 ? k / (m - 1) - 0.5 : 0;
  const f = sh.shape;
  // a spread fan is read, not admired: it straightens out most of the way
  const calm = 1 - 0.6 * spread;
  out.x = left + 0.5 + k * step;
  out.y =
    sh.y -
    line * LINE +
    (f.bow * (0.5 - 4 * u * u) + f.slant * u + f.zig * ((k % 2) - 0.5) + f.loose * hash(k + sh.n) * 0.16) *
      calm;
  out.r = (-f.turn * u * 2 + f.lean + f.loose * hash(k * 3 + 1) * 0.09) * calm;
  // each card a hair in front of the one before; no more, or the far end of a fan would stand visibly nearer the eye
  out.z = k * 0.014 + line * 0.1 + spread * 0.22;
  out.s = 1;
  return out;
}

/** The line a shelf's cards stand on, from its left end (0) to its right (1): x and y under the fan at rest. */
export function shelfLine(sh: Shelf, at: number, out: { x: number; y: number }): { x: number; y: number } {
  const m = Math.max(1, Math.min(sh.perLine, sh.n));
  const step = stepOf(sh, m, 0);
  const u = at - 0.5;
  const f = sh.shape;
  out.x = sh.x0 + at * (1 + (m - 1) * step);
  out.y = sh.y - (sh.lines - 1) * LINE - CARD / 2 - 0.07 + f.bow * (0.5 - 4 * u * u) * 0.6 + f.slant * u;
  return out;
}

/** Where place j of a column of the curve is: each card lower than the last and in front of it, so every name shows. */
export function columnPose(c: Column, j: number, out: Pose): Pose {
  out.x = c.x;
  out.y = c.top - j * c.step;
  out.z = j * 0.014;
  out.r = 0;
  out.s = c.s;
  return out;
}
