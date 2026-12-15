/**
 * The board's motion at run time (T-190): turns what changed between two views (fx.ts) into short-lived
 * effects the components show. Everything here is off under prefers-reduced-motion; the state of the game is
 * always on the screen without it. Only `transform` and `opacity` move.
 */
import { tick } from "svelte";
import { cubicIn } from "svelte/easing";
import type { TransitionConfig } from "svelte/transition";
import { diffViews, type FxEvent } from "./fx";
import { type GameView, type Located, shortName } from "./model";

type Enter = Extract<FxEvent, { kind: "enter" }>;

const visible = (el: Element | null | undefined): el is HTMLElement =>
  !!el && (el as HTMLElement).getClientRects().length > 0;

/** The card's element on the board (a battlefield or hand tile, or its stack item). */
export function cardElement(id: number): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-card="${id}"], [data-spell="${id}"]`))
    if (visible(el)) return el;
  return null;
}

/** Where a seat is on the board: its medallion, or its summary chip while opponents are folded. */
export function seatElement(seat: number): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-seat-anchor="${seat}"]`))
    if (visible(el)) return el;
  return null;
}

export class Fx {
  /** The viewer has not asked for reduced motion. */
  motion = $state(false);
  /** The latest life change of each seat (the medallion flashes and floats the difference). */
  life = $state<Record<number, { id: number; delta: number }>>({});
  /** Damage just marked on a permanent, by card id. */
  damage = $state<Record<number, { id: number; amount: number }>>({});
  /** "Your turn" across the middle of the mat. */
  banner = $state<{ id: number; text: string } | null>(null);
  /** Seats that left the game a moment ago. */
  justOut = $state<number[]>([]);
  /** Goes up when cards have finished moving: the lines over the board are measured again. */
  settled = $state(0);
  /** Permanents that are leaving the battlefield right now, and whose battlefield they leave. */
  private leaving = new Map<number, { seat: number; to: Located["zone"] | null }>();
  private n = 0;

  constructor() {
    if (typeof matchMedia !== "function") return;
    const q = matchMedia("(prefers-reduced-motion: no-preference)");
    this.motion = q.matches;
    q.addEventListener("change", () => {
      this.motion = q.matches;
    });
  }

  /** Called with the old and the new view just before the screen changes. */
  observe(prev: GameView | null, next: GameView): void {
    if (!this.motion || typeof document === "undefined") return;
    const events = diffViews(prev, next);
    if (events.length === 0) return;
    const enters: { e: Enter; from: DOMRect | null }[] = [];
    const left: number[] = [];
    for (const e of events) {
      if (e.kind === "life") {
        const id = ++this.n;
        this.life = { ...this.life, [e.seat]: { id, delta: e.delta } };
        // Gone once it has floated away: a medallion drawn later (another width, an opened seat) starts clean.
        setTimeout(() => {
          if (this.life[e.seat]?.id !== id) return;
          const { [e.seat]: _, ...rest } = this.life;
          this.life = rest;
        }, 1400);
      } else if (e.kind === "damage") {
        const id = ++this.n;
        this.damage = { ...this.damage, [e.card]: { id, amount: e.amount } };
        setTimeout(() => {
          if (this.damage[e.card]?.id !== id) return;
          const { [e.card]: _, ...rest } = this.damage;
          this.damage = rest;
        }, 1300);
      } else if (e.kind === "turn") {
        const id = ++this.n;
        const name = shortName(next.names[e.seat] ?? `Seat ${e.seat + 1}`);
        this.banner = { id, text: e.seat === next.you ? "Your turn" : `${name}'s turn` };
        setTimeout(() => {
          if (this.banner?.id === id) this.banner = null;
        }, 1500);
      } else if (e.kind === "out") {
        this.justOut = [...this.justOut, e.seat];
        setTimeout(() => {
          this.justOut = this.justOut.filter((s) => s !== e.seat);
        }, 1300);
      } else if (e.kind === "leave") {
        this.leaving.set(e.card, { seat: e.seat, to: e.to });
        left.push(e.card);
      } else if (e.kind === "enter")
        enters.push({ e, from: e.from ? (cardElement(e.from.card)?.getBoundingClientRect() ?? null) : null });
    }
    // A whole board arriving at once (an undo, a reconnect) does not fly in card by card.
    if (enters.length > 0 && enters.length <= 12) void tick().then(() => this.fly(enters));
    setTimeout(() => {
      for (const id of left) this.leaving.delete(id);
      this.settled += 1;
    }, 520);
  }

  /** First, last, invert, play: the new element starts where its card was and moves into place. */
  private fly(enters: { e: Enter; from: DOMRect | null }[]): void {
    for (const { e, from } of enters) {
      const el = cardElement(e.card);
      if (!el || typeof el.animate !== "function") continue;
      const to = el.getBoundingClientRect();
      const src = from ?? seatElement(e.seat)?.getBoundingClientRect() ?? null;
      if (!src || to.width === 0) continue;
      const dx = src.left + src.width / 2 - (to.left + to.width / 2);
      const dy = src.top + src.height / 2 - (to.top + to.height / 2);
      const scale = from ? Math.max(0.35, Math.min(1.6, src.width / to.width)) : 0.4;
      el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: from ? 1 : 0 }, {}], {
        duration: 380,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      });
    }
  }

  /** Where a permanent that is leaving goes, or undefined when it is not leaving (its tile was only redrawn). */
  leavingOf(ids: readonly number[]): { seat: number; to: Located["zone"] | null } | undefined {
    for (const id of ids) {
      const l = this.leaving.get(id);
      if (l) return l;
    }
    return undefined;
  }
}

/** Out transition of a permanent's tile: it shrinks and fades toward its seat's nameplate (the graveyard). */
export function depart(node: Element, { fx, ids }: { fx: Fx; ids: readonly number[] }): TransitionConfig {
  const gone = fx.motion ? fx.leavingOf(ids) : undefined;
  if (!gone) return { duration: 0 };
  const r = node.getBoundingClientRect();
  const a = seatElement(gone.seat)?.getBoundingClientRect();
  let dx = 0;
  let dy = 0;
  if (a) {
    const vx = a.left + a.width / 2 - (r.left + r.width / 2);
    const vy = a.top + a.height / 2 - (r.top + r.height / 2);
    const len = Math.hypot(vx, vy) || 1;
    const step = Math.min(len * 0.5, 90);
    dx = (vx / len) * step;
    dy = (vy / len) * step;
  }
  return {
    duration: 340,
    easing: cubicIn,
    css: (t, u) => `transform: translate(${dx * u}px, ${dy * u}px) scale(${1 - 0.35 * u}); opacity: ${t};`,
  };
}

/** Out transition of a stack item: it slides aside and fades as it resolves (also the last one on the stack). */
export function resolveOut(_node: Element, { fx }: { fx: Fx }): TransitionConfig {
  if (!fx.motion) return { duration: 0 };
  return {
    duration: 240,
    easing: cubicIn,
    css: (t, u) => `transform: translateX(${-18 * u}px) scale(${1 - 0.04 * u}); opacity: ${t};`,
  };
}
