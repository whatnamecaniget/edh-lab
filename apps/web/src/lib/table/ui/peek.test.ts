import { describe, expect, it } from "vitest";
import { placePeek } from "./peek";

const screen = { width: 1100, height: 900 };
const size = { width: 256, height: 380 };
const overlaps = (
  a: { left: number; top: number },
  b: { left: number; top: number; width: number; height: number },
) =>
  a.left < b.left + b.width &&
  b.left < a.left + size.width &&
  a.top < b.top + b.height &&
  b.top < a.top + size.height;

describe("placePeek", () => {
  it("goes to the right of a card with room there, level with it", () => {
    const p = placePeek({ left: 100, top: 300, width: 100, height: 140 }, size, screen);
    expect(p).toEqual({ left: 212, top: 300 + 70 - 190 });
  });

  it("goes to the left of a card on the right edge, never over it", () => {
    const anchor = { left: 980, top: 300, width: 100, height: 140 };
    const p = placePeek(anchor, size, screen);
    expect(p.left + size.width).toBeLessThanOrEqual(anchor.left);
  });

  it("stays inside the screen for a card at the bottom", () => {
    const p = placePeek({ left: 100, top: 820, width: 100, height: 140 }, size, screen);
    expect(p.top + size.height).toBeLessThanOrEqual(screen.height - 8);
  });

  it("keeps off the turn bar", () => {
    const turn = { left: 0, top: 0, width: 1100, height: 200 };
    const p = placePeek({ left: 100, top: 120, width: 100, height: 140 }, size, screen, [turn]);
    expect(overlaps(p, turn)).toBe(false);
  });

  it("goes above the last hand card, flush with it, off the side column", () => {
    const hand = { left: 277, top: 540, width: 798, height: 135 };
    const side = { left: 1091, top: 186, width: 320, height: 125 };
    const log = { left: 1091, top: 322, width: 320, height: 450 };
    const anchor = { left: 977, top: 543, width: 95, height: 132 };
    const p = placePeek(anchor, size, { width: 1440, height: 900 }, [side], [hand, log]);
    expect(p.top + size.height).toBeLessThanOrEqual(anchor.top);
    expect(p.left + size.width).toBeLessThanOrEqual(side.left);
  });

  it("goes above a hand card rather than over the rest of the hand", () => {
    const hand = { left: 0, top: 720, width: 1100, height: 170 };
    const anchor = { left: 400, top: 730, width: 100, height: 140 };
    const p = placePeek(anchor, size, screen, [], [hand]);
    expect(p.top + size.height).toBeLessThanOrEqual(anchor.top);
  });
});
