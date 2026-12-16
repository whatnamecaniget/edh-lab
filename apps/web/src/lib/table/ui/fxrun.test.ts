import { afterEach, describe, expect, it, vi } from "vitest";
import { Fx } from "./fx.svelte";
import type { GameView } from "./model";

const view = (life: number, active = 0): GameView =>
  ({
    you: 0,
    phase: "playing",
    names: ["Kami", "Robin"],
    turn: { number: active + 1, active, priority: 0, step: "main" },
    left: [null, null],
    result: null,
    combat: null,
    stack: [],
    table: {
      stack: [],
      players: [0, 1].map((seat) => ({
        seat,
        life: seat === 1 ? life : 40,
        hand: { count: 7, cards: null },
        library: { count: 80, seen: [], inOrder: true },
        battlefield: [],
        graveyard: [],
        exile: [],
        command: [],
      })),
    },
  }) as unknown as GameView;

/** A browser's worth of globals, as far as the motion needs them. */
function browser(motion: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: motion,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("matchMedia", () => query);
  vi.stubGlobal("document", { querySelectorAll: () => [], body: { append: () => undefined } });
  return { listeners, query };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the board's motion at run time", () => {
  it("a life change and a new turn show for a moment, then clear themselves", () => {
    vi.useFakeTimers();
    browser(true);
    const fx = new Fx();
    fx.observe(view(40), view(33, 1));
    expect(fx.life[1]).toMatchObject({ delta: -7 });
    expect(fx.banner?.text).toBe("Robin's turn");
    vi.advanceTimersByTime(2000);
    expect(fx.life[1]).toBeUndefined();
    expect(fx.banner).toBeNull();
    fx.dispose();
  });

  it("reduced motion: nothing is shown and no timer is started", () => {
    vi.useFakeTimers();
    browser(false);
    const fx = new Fx();
    fx.observe(view(40), view(33, 1));
    expect(fx.life).toEqual({});
    expect(fx.banner).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    fx.dispose();
  });

  it("leaving the table stops its timers and stops listening to the motion setting", () => {
    vi.useFakeTimers();
    const { listeners } = browser(true);
    const fx = new Fx();
    expect(listeners.size).toBe(1);
    fx.observe(view(40), view(33, 1));
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    fx.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(listeners.size).toBe(0);
    // Nothing is shown any more, and a late view changes nothing.
    expect(fx.banner).toBeNull();
    fx.observe(view(33, 1), view(20, 0));
    expect(fx.life).toEqual({});
    expect(vi.getTimerCount()).toBe(0);
  });
});
