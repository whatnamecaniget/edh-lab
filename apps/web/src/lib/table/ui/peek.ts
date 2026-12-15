/** A box on the screen, in CSS pixels (as getBoundingClientRect gives it). */
export type Box = { left: number; top: number; width: number; height: number };
type Size = { width: number; height: number };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

/**
 * Where the hover preview of a card goes: beside the hovered card (never under the pointer), on the side with
 * room, level with it and inside the screen; then off the boxes that must stay readable (the turn bar and the
 * actions), below or above them.
 */
export function placePeek(
  anchor: Box,
  size: Size,
  screen: Size,
  avoid: Box[] = [],
  gap = 12,
  margin = 8,
): {
  left: number;
  top: number;
} {
  const right = anchor.left + anchor.width + gap;
  const left = anchor.left - gap - size.width;
  const roomRight = screen.width - margin - (right + size.width);
  const roomLeft = left - margin;
  const x = roomRight >= 0 || roomRight >= roomLeft ? right : left;
  const box: Box = {
    left: clamp(x, margin, Math.max(margin, screen.width - margin - size.width)),
    top: clamp(
      anchor.top + anchor.height / 2 - size.height / 2,
      margin,
      Math.max(margin, screen.height - margin - size.height),
    ),
    ...size,
  };
  for (const a of avoid) {
    if (a.width <= 0 || a.height <= 0 || !overlaps(box, a)) continue;
    const below = a.top + a.height + gap;
    const above = a.top - gap - size.height;
    if (below + size.height <= screen.height - margin) box.top = below;
    else if (above >= margin) box.top = above;
  }
  return { left: box.left, top: box.top };
}
