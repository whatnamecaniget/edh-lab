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

  it("first card of the hand, under the command zone: up and to the side, off both and off the hand", () => {
    const hand = { left: 30, top: 700, width: 710, height: 190 };
    const commandZone = { left: 30, top: 380, width: 110, height: 150 };
    const plate = { left: 30, top: 610, width: 280, height: 70 };
    const anchor = { left: 34, top: 712, width: 115, height: 160 };
    const big = { width: 270, height: 376 };
    const p = placePeek(anchor, big, screen, [commandZone], [hand, plate]);
    const box = { ...p, ...big };
    const over = (b: { left: number; top: number; width: number; height: number }) =>
      box.left < b.left + b.width &&
      b.left < box.left + box.width &&
      box.top < b.top + b.height &&
      b.top < box.top + box.height;
    expect(over(commandZone)).toBe(false);
    expect(over(hand)).toBe(false);
    expect(over(anchor)).toBe(false);
  });

  it("goes above a hand card rather than over the rest of the hand", () => {
    const hand = { left: 0, top: 720, width: 1100, height: 170 };
    const anchor = { left: 400, top: 730, width: 100, height: 140 };
    const p = placePeek(anchor, size, screen, [], [hand]);
    expect(p.top + size.height).toBeLessThanOrEqual(anchor.top);
  });
});
