/** A box on the screen, in CSS pixels (as getBoundingClientRect gives it). */
export type Box = { left: number; top: number; width: number; height: number };
type Size = { width: number; height: number };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** The area two boxes share (0 when they do not touch). */
const shared = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/**
 * Where the hover preview of a card goes: beside, above or below the hovered card (never over it), inside the
 * screen, wherever it covers least. Covering a `hard` box (the turn bar, the actions) counts far more than a
 * `soft` one (the rest of the hand, the log). Ties go to the right, then the left, then above, then below.
 */
export function placePeek(
  anchor: Box,
  size: Size,
  screen: Size,
  hard: Box[] = [],
  soft: Box[] = [],
  gap = 12,
  margin = 8,
): { left: number; top: number } {
  const x = (v: number) => clamp(v, margin, Math.max(margin, screen.width - margin - size.width));
  const y = (v: number) => clamp(v, margin, Math.max(margin, screen.height - margin - size.height));
  const midX = anchor.left + anchor.width / 2 - size.width / 2;
  const midY = anchor.top + anchor.height / 2 - size.height / 2;
  const candidates = [
    { left: x(anchor.left + anchor.width + gap), top: y(midY) },
    { left: x(anchor.left - gap - size.width), top: y(midY) },
    { left: x(midX), top: y(anchor.top - gap - size.height) },
    { left: x(midX), top: y(anchor.top + anchor.height + gap) },
    // Above, flush with either edge of the card: off a side column or the screen edge.
    { left: x(anchor.left + anchor.width - size.width), top: y(anchor.top - gap - size.height) },
    { left: x(anchor.left), top: y(anchor.top - gap - size.height) },
    // Above and to one side: off the row the card is in (the hand) and off what sits right above it.
    { left: x(anchor.left + anchor.width + gap), top: y(anchor.top - gap - size.height) },
    { left: x(anchor.left - gap - size.width), top: y(anchor.top - gap - size.height) },
  ];
  const cost = (c: { left: number; top: number }): number => {
    const box = { ...c, ...size };
    return (
      shared(box, anchor) * 100 +
      hard.reduce((n, b) => n + shared(box, b) * 10, 0) +
      soft.reduce((n, b) => n + shared(box, b), 0)
    );
  };
  let best = candidates[0] as { left: number; top: number };
  let bestCost = cost(best);
  for (const c of candidates.slice(1)) {
    const k = cost(c);
    if (k < bestCost) {
      best = c;
      bestCost = k;
    }
  }
  return best;
}
