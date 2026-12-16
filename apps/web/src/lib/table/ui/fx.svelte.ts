/**
 * The board's motion at run time (T-190): turns what changed between two views (fx.ts) into short-lived
 * effects the components show. Everything here is off under prefers-reduced-motion; the state of the game is
 * always on the screen without it. Only `transform` and `opacity` move.
 */
import { tick } from "svelte";
import { cubicIn } from "svelte/easing";
import type { TransitionConfig } from "svelte/transition";
import { diffViews, type FxEvent } from "./fx";
import { type CardView, type GameView, type Located, shortName } from "./model";

type Enter = Extract<FxEvent, { kind: "enter" }>;
type Leaving = { seat: number; owner: number; to: Located["zone"] | null };

const visible = (el: Element | null | undefined): el is HTMLElement =>
  !!el && (el as HTMLElement).getClientRects().length > 0;

const first = (selector: string): HTMLElement | null => {
  if (typeof document === "undefined") return null;
  for (const el of document.querySelectorAll<HTMLElement>(selector)) if (visible(el)) return el;
  return null;
};

/** The card's element on the board (a battlefield or hand tile, or its stack item). */
export const cardElement = (id: number): HTMLElement | null =>
  first(`[data-card="${id}"], [data-spell="${id}"]`);

/** Where a seat is on the board: its medallion, or its summary chip while opponents are folded. */
export const seatElement = (seat: number): HTMLElement | null => first(`[data-seat-anchor="${seat}"]`);

/** A seat's graveyard or exile pile on the board; its medallion when the pile has no button on screen. */
export const zoneElement = (seat: number, zone: Located["zone"] | null): HTMLElement | null =>
  (zone === "graveyard" || zone === "exile" ? first(`[data-zone-anchor="${zone}-${seat}"]`) : null) ??
  seatElement(seat);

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
  /** A card by id in the view on screen, and its picture: set by the board, for the card that flies. */
  cardOf: (id: number) => CardView | undefined = () => undefined;
  imageOf: (card: CardView) => string | undefined = () => undefined;
  /** Permanents that are leaving the battlefield right now: whose battlefield, whose card, where to. */
  private leaving = new Map<number, Leaving>();
  private n = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private ghosts = new Set<HTMLElement>();
  private query: MediaQueryList | null = null;
  private gone = false;
  private onQuery = (): void => {
    this.motion = !!this.query?.matches;
  };

  constructor() {
    if (typeof matchMedia !== "function") return;
    this.query = matchMedia("(prefers-reduced-motion: no-preference)");
    this.motion = this.query.matches;
    this.query.addEventListener("change", this.onQuery);
  }

  /** The table is left: nothing more is shown, no timer runs on, nothing listens. */
  dispose(): void {
    this.gone = true;
    this.query?.removeEventListener("change", this.onQuery);
    this.query = null;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const g of this.ghosts) g.remove();
    this.ghosts.clear();
    this.leaving.clear();
    this.motion = false;
    this.life = {};
    this.damage = {};
    this.banner = null;
    this.justOut = [];
  }

  private later(fn: () => void, ms: number): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  /** Called with the old and the new view just before the screen changes. */
  observe(prev: GameView | null, next: GameView): void {
    if (this.gone || !this.motion || typeof document === "undefined") return;
    const events = diffViews(prev, next);
    if (events.length === 0) return;
    const enters: { e: Enter; from: DOMRect | null }[] = [];
    const left: number[] = [];
    for (const e of events) {
      if (e.kind === "life") {
        const id = ++this.n;
        this.life = { ...this.life, [e.seat]: { id, delta: e.delta } };
        // Gone once it has floated away: a medallion drawn later (another width, an opened seat) starts clean.
        this.later(() => {
          if (this.life[e.seat]?.id !== id) return;
          const { [e.seat]: _, ...rest } = this.life;
          this.life = rest;
        }, 1400);
      } else if (e.kind === "damage") {
        const id = ++this.n;
        this.damage = { ...this.damage, [e.card]: { id, amount: e.amount } };
        this.later(() => {
          if (this.damage[e.card]?.id !== id) return;
          const { [e.card]: _, ...rest } = this.damage;
          this.damage = rest;
        }, 1300);
      } else if (e.kind === "turn") {
        const id = ++this.n;
        const name = shortName(next.names[e.seat] ?? `Seat ${e.seat + 1}`);
        this.banner = { id, text: e.seat === next.you ? "Your turn" : `${name}'s turn` };
        this.later(() => {
          if (this.banner?.id === id) this.banner = null;
        }, 1300);
      } else if (e.kind === "out") {
        this.justOut = [...this.justOut, e.seat];
        this.later(() => {
          this.justOut = this.justOut.filter((s) => s !== e.seat);
        }, 1300);
      } else if (e.kind === "leave") {
        this.leaving.set(e.card, { seat: e.seat, owner: e.owner, to: e.to });
        left.push(e.card);
      } else if (e.kind === "enter")
        enters.push({ e, from: e.from ? (cardElement(e.from.card)?.getBoundingClientRect() ?? null) : null });
    }
    // A whole board arriving at once (an undo, a reconnect) does not fly in card by card.
    if (enters.length > 0 && enters.length <= 12) void tick().then(() => this.fly(enters));
    this.later(() => {
      for (const id of left) this.leaving.delete(id);
      this.settled += 1;
    }, 620);
  }

  /**
   * A card travels from where it was (your hand card, or its player's medallion for a zone the viewer cannot
   * see) to where it now is, on the battlefield or the stack; the real one appears as it lands.
   */
  private fly(enters: { e: Enter; from: DOMRect | null }[]): void {
    if (this.gone) return;
    for (const { e, from } of enters) {
      const el = cardElement(e.card);
      if (!el || typeof el.animate !== "function") continue;
      const to = el.getBoundingClientRect();
      const src = from ?? seatElement(e.seat)?.getBoundingClientRect() ?? null;
      if (!src || to.width === 0) continue;
      const card = this.cardOf(e.card);
      // The flying card is a card at the size of a tile on the table (never a speck), whatever the size of
      // the place it lands on; it shrinks onto that place at the very end.
      const w = Math.max(84, Math.min(132, Math.max(to.width, from ? src.width : 0)));
      const h = w * 1.3934;
      const cx = to.left + to.width / 2;
      const cy = to.top + to.height / 2;
      const dx = src.left + src.width / 2 - cx;
      const dy = src.top + src.height / 2 - cy;
      const start = from ? Math.min(1.4, src.width / w) : 0.7;
      const end = Math.min(1, to.width / w);
      const ghost = document.createElement("div");
      ghost.dataset.testid = "fx-ghost";
      ghost.dataset.fly = String(e.card);
      ghost.setAttribute("aria-hidden", "true");
      ghost.style.cssText = `position:fixed;left:${cx - w / 2}px;top:${cy - h / 2}px;width:${w}px;height:${h}px;z-index:70;pointer-events:none;overflow:hidden;border-radius:4.75%/3.4%;background:radial-gradient(ellipse 34% 40% at 50% 50%,#c79a56 0%,#6a4521 58%,transparent 60%),radial-gradient(circle at 50% 50%,#6b4b2a,#2b1a0e 72%);border:3px solid #160d06;box-shadow:inset 0 0 0 1px rgb(230 192 104 / 0.55),0 12px 26px -8px rgb(0 0 0 / 0.8);opacity:0;will-change:transform,opacity;`;
      const src0 = card ? this.imageOf(card) : undefined;
      if (src0) {
        const img = document.createElement("img");
        img.alt = "";
        img.src = src0;
        img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;";
        img.onerror = () => img.remove();
        ghost.append(img);
      }
      document.body.append(ghost);
      this.ghosts.add(ghost);
      const duration = 620;
      const flight = ghost.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${start})`, opacity: from ? 1 : 0.2 },
          { opacity: 1, offset: 0.08 },
          { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 16}px) scale(1.04)`, opacity: 1, offset: 0.5 },
          { transform: `translate(0px, 0px) scale(${Math.max(end, 0.7)})`, opacity: 1, offset: 0.86 },
          { transform: `translate(0px, 0px) scale(${end})`, opacity: 0 },
        ],
        { duration, easing: "cubic-bezier(0.3, 0.1, 0.2, 1)" },
      );
      const done = (): void => {
        ghost.remove();
        this.ghosts.delete(ghost);
      };
      flight.onfinish = done;
      flight.oncancel = done;
      // The card itself shows as the flying one lands.
      el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration });
    }
  }

  /** Where a permanent that is leaving goes, or undefined when it is not leaving (its tile was only redrawn). */
  leavingOf(ids: readonly number[]): Leaving | undefined {
    for (const id of ids) {
      const l = this.leaving.get(id);
      if (l) return l;
    }
    return undefined;
  }
}

/**
 * Out transition of a permanent's tile: it shrinks and fades toward where it goes, its owner's graveyard or
 * exile pile (CR 400.3), or the owner's medallion for a hand or a library.
 */
export function depart(node: Element, { fx, ids }: { fx: Fx; ids: readonly number[] }): TransitionConfig {
  const gone = fx.motion ? fx.leavingOf(ids) : undefined;
  if (!gone) return { duration: 0 };
  // It is no longer on the battlefield: while it fades it takes no pointer, no focus and no screen reader.
  if (node instanceof HTMLElement) node.inert = true;
  const r = node.getBoundingClientRect();
  const a = zoneElement(gone.owner, gone.to)?.getBoundingClientRect();
  let dx = 0;
  let dy = 0;
  if (a) {
    const vx = a.left + a.width / 2 - (r.left + r.width / 2);
    const vy = a.top + a.height / 2 - (r.top + r.height / 2);
    const len = Math.hypot(vx, vy) || 1;
    const step = Math.min(len * 0.6, 120);
    dx = (vx / len) * step;
    dy = (vy / len) * step;
  }
  return {
    duration: 380,
    easing: cubicIn,
    css: (t, u) => `transform: translate(${dx * u}px, ${dy * u}px) scale(${1 - 0.4 * u}); opacity: ${t};`,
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
