import type { CategoryId } from "./deckdata";

/**
 * The categories' marks: one small picture each, drawn the way a rune is carved. Straight strokes only, one stroke
 * width, squared ends, on a grid ICON_W wide and ICON_H tall (x to the right, y down), tall like the Elder Futhark
 * glyphs of the hall. They are pictures, not letters: no rune of the alphabet is among them. Every place that shows a
 * mark (the medallions on the deck table, the panel) draws it from these lines. No drawing code in here.
 */
export interface CategoryIcon {
  /** What it shows, for whoever reads the code (the interface names the category in words beside it). */
  shows: string;
  /** Open lines, each as x, y, x, y, ... */
  lines: readonly (readonly number[])[];
  /** Outlines: lines that run back to where they began. */
  closed?: readonly (readonly number[])[];
  /** Small shapes filled in. */
  solid?: readonly (readonly number[])[];
}

export const ICON_W = 24;
export const ICON_H = 32;
/** The stroke, in grid units. */
export const ICON_STROKE = 2.4;

export const CATEGORY_ICONS: Readonly<Record<CategoryId, CategoryIcon>> = {
  commander: {
    shows: "a crown",
    lines: [[3, 29, 21, 29]],
    closed: [[3, 24.5, 3, 9, 8, 16, 12, 6, 16, 16, 21, 9, 21, 24.5]],
  },
  creatures: {
    shows: "a horned head",
    lines: [
      [2, 3, 6, 13],
      [22, 3, 18, 13],
      [8, 18, 12, 22, 16, 18],
    ],
    closed: [[6, 13, 18, 13, 20, 20, 12, 29, 4, 20]],
  },
  ramp: {
    shows: "a sprout",
    lines: [
      [12, 30, 12, 16],
      [6, 30, 18, 30],
    ],
    closed: [
      [12, 17, 4, 13, 3, 5, 10, 9],
      [12, 17, 14, 9, 21, 5, 20, 13],
    ],
  },
  draw: {
    shows: "an open eye",
    lines: [
      [12, 3, 12, 7],
      [5, 5.5, 7, 9],
      [19, 5.5, 17, 9],
    ],
    closed: [[1.5, 18, 7, 12, 17, 12, 22.5, 18, 17, 24, 7, 24]],
    solid: [[12, 14.5, 15.5, 18, 12, 21.5, 8.5, 18]],
  },
  removal: {
    shows: "a dagger",
    lines: [
      [4, 20, 20, 20],
      [12, 20, 12, 27.5],
      [9, 28.5, 15, 28.5],
    ],
    closed: [[12, 2, 16, 7, 16, 19, 8, 19, 8, 7]],
  },
  wipes: {
    shows: "a blast",
    lines: [
      [12, 2, 12, 9.5],
      [12, 22.5, 12, 30],
      [1.5, 16, 6.5, 16],
      [17.5, 16, 22.5, 16],
      [16, 11.5, 19.5, 7.5],
      [8, 11.5, 4.5, 7.5],
      [16, 20.5, 19.5, 24.5],
      [8, 20.5, 4.5, 24.5],
    ],
    solid: [[12, 12, 15.5, 16, 12, 20, 8.5, 16]],
  },
  tutors: {
    shows: "a key",
    lines: [
      [12, 14, 12, 30],
      [12, 23, 18, 23],
      [12, 28.8, 18, 28.8],
    ],
    closed: [[12, 2, 18, 8, 12, 14, 6, 8]],
  },
  utility: {
    shows: "a cog",
    lines: [
      [12, 9, 12, 3.5],
      [18, 12.5, 22, 10.2],
      [18, 19.5, 22, 21.8],
      [12, 23, 12, 28.5],
      [6, 19.5, 2, 21.8],
      [6, 12.5, 2, 10.2],
    ],
    closed: [[12, 9, 18, 12.5, 18, 19.5, 12, 23, 6, 19.5, 6, 12.5]],
  },
  lands: {
    shows: "two peaks",
    lines: [],
    closed: [[2, 27, 9, 8, 13.5, 18, 16.5, 13, 22, 27]],
  },
};

const trail = (line: readonly number[], shut: boolean): string => {
  let d = "";
  for (let i = 0; i < line.length; i += 2) d += `${i ? "L" : "M"}${line[i]} ${line[i + 1]}`;
  return shut ? `${d}Z` : d;
};

/** An icon as SVG path data for a viewBox of 0 0 ICON_W ICON_H: what is stroked, and what is filled. */
export function iconPaths(icon: CategoryIcon): { stroke: string; fill: string } {
  return {
    stroke:
      icon.lines.map((l) => trail(l, false)).join("") +
      (icon.closed ?? []).map((l) => trail(l, true)).join(""),
    fill: (icon.solid ?? []).map((l) => trail(l, true)).join(""),
  };
}
