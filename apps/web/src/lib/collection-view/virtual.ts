/** Windowing maths for the grid and list. Pure, so it is unit-testable without a DOM. */

export interface GridLayout {
  cols: number;
  cardWidth: number;
  /** Height of one row including the gap below it. */
  rowHeight: number;
}

/** Card image aspect (Scryfall normal is 488x680). */
export const ASPECT = 680 / 488;

/** Fit as many columns of at least `min` px as the width allows; cards stretch to fill. */
export function gridLayout(width: number, min: number, gap: number): GridLayout {
  const cols = Math.max(1, Math.floor((width + gap) / (min + gap)));
  const cardWidth = (width - gap * (cols - 1)) / cols;
  return { cols, cardWidth, rowHeight: cardWidth * ASPECT + gap };
}

export interface Window {
  /** First and one-past-last item index to render. */
  start: number;
  end: number;
  /** Total scroll height of all rows. */
  height: number;
}

/**
 * Items to render for a scroll position. `top` is how far the viewport top is below the list top
 * (negative while the list is still below the fold).
 */
export function windowRange(o: {
  count: number;
  perRow: number;
  rowHeight: number;
  top: number;
  viewport: number;
  overscan?: number;
}): Window {
  const rows = Math.ceil(o.count / o.perRow);
  const height = rows * o.rowHeight;
  const over = o.overscan ?? 2;
  const first = Math.min(rows, Math.max(0, Math.floor(o.top / o.rowHeight) - over));
  const last = Math.min(rows, Math.max(first, Math.ceil((o.top + o.viewport) / o.rowHeight) + over));
  return { start: first * o.perRow, end: Math.min(o.count, last * o.perRow), height };
}
