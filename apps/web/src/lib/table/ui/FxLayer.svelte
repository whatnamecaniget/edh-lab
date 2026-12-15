<script lang="ts">
import { tick } from "svelte";
import type { BoardCtx } from "./board.svelte";
import { cardElement, seatElement } from "./fx.svelte";
import { type TargetChoice, targetKey } from "./model";

/**
 * Lines over the board (T-190): who attacks whom, what blocks what, what a spell or ability targets. One SVG,
 * measured from where the cards and medallions are after each change; nothing is measured per frame.
 */
let { ctx, host }: { ctx: BoardCtx; host: HTMLElement | undefined } = $props();

type Tone = "attack" | "block" | "target";
type Link = { key: string; from: TargetChoice; to: TargetChoice; tone: Tone };

const links = $derived.by((): Link[] => {
  const v = ctx.view;
  if (v?.phase !== "playing") return [];
  const out = new Map<string, Link>();
  const attack = (card: number, target: { player: number } | { planeswalker: number }) =>
    out.set(`a${card}`, {
      key: `a${card}`,
      from: { card },
      to: "player" in target ? { player: target.player } : { card: target.planeswalker },
      tone: "attack",
    });
  // Declared (CR 508.1), and the ones being chosen right now.
  for (const a of v.combat?.attacks ?? []) attack(a.card, a.target);
  for (const [card, target] of Object.entries(ctx.attackers)) attack(Number(card), target);
  const block = (card: number, attacker: number) =>
    out.set(`b${card}-${attacker}`, {
      key: `b${card}-${attacker}`,
      from: { card },
      to: { card: attacker },
      tone: "block",
    });
  for (const b of v.combat?.blocks ?? []) for (const a of b.attackers) block(b.card, a);
  for (const [card, attacker] of Object.entries(ctx.blocks)) block(Number(card), attacker);
  // Targets of what is on the stack (CR 601.2c), and of the spell being put together.
  for (const s of v.stack)
    for (const t of Object.values(s.targets).flat())
      out.set(`t${s.id}-${targetKey(t)}`, {
        key: `t${s.id}-${targetKey(t)}`,
        from: { stack: s.id },
        to: t,
        tone: "target",
      });
  const b = ctx.building;
  if (b)
    for (const t of Object.values(b.targets).flat())
      out.set(`p${b.card}-${targetKey(t)}`, {
        key: `p${b.card}-${targetKey(t)}`,
        from: { card: b.card },
        to: t,
        tone: "target",
      });
  return [...out.values()];
});

type Path = { key: string; tone: Tone; d: string; ox: number; oy: number };
let svg = $state<SVGSVGElement>();
let paths = $state.raw<Path[]>([]);

/** The element a line ends at: the card, or its controller's medallion when the card is not on screen. */
function endOf(end: TargetChoice): HTMLElement | null {
  if ("player" in end) return seatElement(end.player);
  if ("stack" in end) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-stack="${end.stack}"]`))
      if (el.getClientRects().length) return el;
    return null;
  }
  const seat = ctx.byId.get(end.card)?.seat;
  return cardElement(end.card) ?? (seat === undefined ? null : seatElement(seat));
}

function measure(): void {
  if (!svg) return;
  if (links.length === 0) {
    if (paths.length) paths = [];
    return;
  }
  const o = svg.getBoundingClientRect();
  const next: Path[] = [];
  for (const l of links) {
    const a = endOf(l.from);
    const b = endOf(l.to);
    if (!a || !b || a === b) continue;
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const ax = ra.left + ra.width / 2 - o.left;
    const ay = ra.top + ra.height / 2 - o.top;
    const bx = rb.left + rb.width / 2 - o.left;
    const by = rb.top + rb.height / 2 - o.top;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 24) continue;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    // From the edge of the source to the edge of the target, so neither is covered.
    const lead = Math.min(Math.min(ra.width, ra.height) * 0.32, len * 0.2);
    const stop = Math.min(Math.min(rb.width, rb.height) * 0.46, len * 0.3);
    const sx = ax + ux * lead;
    const sy = ay + uy * lead;
    const ex = bx - ux * stop;
    const ey = by - uy * stop;
    // A target arcs like a thrown spell; a line between two seats' medallions arcs over what lies between.
    const seats = "player" in l.from || !cardElement((l.from as { card: number }).card);
    const bend = l.tone === "target" ? 0.2 : seats && "player" in l.to ? 0.22 : 0.07;
    const mx = (sx + ex) / 2 + uy * len * bend;
    const my = (sy + ey) / 2 - ux * len * bend;
    const f = (n: number) => Math.round(n * 10) / 10;
    next.push({
      key: l.key,
      tone: l.tone,
      d: `M${f(sx)} ${f(sy)} Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}`,
      ox: f(sx),
      oy: f(sy),
    });
  }
  paths = next;
}

// After each change of the game (and once cards have finished moving), and when the board changes size.
$effect(() => {
  void links;
  void ctx.view;
  void ctx.fx.settled;
  let alive = true;
  void tick().then(() => alive && measure());
  const again = setTimeout(measure, 500);
  return () => {
    alive = false;
    clearTimeout(again);
  };
});
$effect(() => {
  if (!host || typeof ResizeObserver !== "function") return;
  let raf = 0;
  const later = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(measure);
  };
  const ro = new ResizeObserver(later);
  ro.observe(host);
  // The side column sticks while the page scrolls: a stack item's place changes against the table.
  addEventListener("scroll", later, { passive: true });
  return () => {
    ro.disconnect();
    removeEventListener("scroll", later);
    cancelAnimationFrame(raf);
  };
});
</script>

<svg class="lines" bind:this={svg} aria-hidden="true" focusable="false" data-testid="fx-lines">
	<defs>
		{#each ["attack", "block", "target"] as tone (tone)}
			<marker id="fx-head-{tone}" viewBox="0 0 10 10" refX="6.5" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
				<path class="head {tone}" d="M0 0.6L10 5L0 9.4z" />
			</marker>
		{/each}
	</defs>
	{#each paths as p (p.key)}
		<g class="link {p.tone}" data-tone={p.tone} style:transform-origin="{p.ox}px {p.oy}px">
			<path class="halo" d={p.d} />
			<path class="core" d={p.d} marker-end="url(#fx-head-{p.tone})" />
		</g>
	{/each}
</svg>

<style>
	.lines {
		position: absolute;
		inset: 0;
		z-index: 6;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	.link {
		--c: var(--info);
	}
	.link.attack {
		--c: var(--attack);
	}
	path {
		fill: none;
		stroke: var(--c);
		stroke-linecap: round;
	}
	.halo {
		stroke-width: 8;
		opacity: 0.18;
	}
	.core {
		stroke-width: 2.5;
		opacity: 0.92;
	}
	.block .core {
		stroke-dasharray: 2 7;
	}
	.head {
		stroke: none;
		fill: var(--info);
	}
	.head.attack {
		fill: var(--attack);
	}
	@media (prefers-reduced-motion: no-preference) {
		.link {
			animation: reach 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
		}
	}
	@keyframes reach {
		0% {
			transform: scale(0.05);
			opacity: 0;
		}
		100% {
			transform: scale(1);
			opacity: 1;
		}
	}
</style>
