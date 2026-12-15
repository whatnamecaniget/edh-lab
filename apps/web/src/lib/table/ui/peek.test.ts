import { describe, expect, it } from "vitest";
import { placePeek } from "./peek";

const screen = { width: 1100, height: 900 };
const size = { width: 256, height: 420 };

describe("placePeek", () => {
  it("goes to the right of a card on the left half, level with it", () => {
    const p = placePeek({ left: 100, top: 300, width: 100, height: 140 }, size, screen);
    expect(p.left).toBe(212);
    expect(p.top).toBe(300 + 70 - 210);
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

  it("moves off the turn bar", () => {
    const turn = { left: 0, top: 0, width: 1100, height: 200 };
    const p = placePeek({ left: 100, top: 120, width: 100, height: 140 }, size, screen, [turn]);
    expect(p.top).toBeGreaterThanOrEqual(212);
  });

  it("ignores boxes that are not on the screen", () => {
    const p = placePeek({ left: 100, top: 300, width: 100, height: 140 }, size, screen, [
      { left: 0, top: 0, width: 0, height: 0 },
    ]);
    expect(p.top).toBe(160);
  });
});
