<script lang="ts">
import { untrack } from "svelte";
import type { Fx } from "./fx.svelte";
import { initial, type SeatKind, seatTone } from "./seats";

/**
 * A seat's medallion (T-190): the commander's art in a ring of the seat colour, with the life total on a plaque.
 * Round for a person, an octagon for a bot. Decoration only: the nameplate beside it carries the words.
 */
type Props = {
  fx: Fx;
  seat: number;
  name: string;
  life: number;
  /** Scryfall art crop of the commander, or "" for the name's initial. */
  art: string;
  kind: SeatKind;
  /** Width in rem. */
  size?: number;
  active?: boolean;
  priority?: boolean;
  waiting?: boolean;
  out?: boolean;
  /** Something that can be chosen as a target right now. */
  target?: boolean;
  picked?: boolean;
  /** The small one on a summary chip: no person-or-bot sign (the shape still tells). */
  bare?: boolean;
};
let {
  fx,
  seat,
  name,
  life,
  art,
  kind,
  size = 3.6,
  active = false,
  priority = false,
  waiting = false,
  out = false,
  target = false,
  picked = false,
  bare = false,
}: Props = $props();

let failed = $state("");
/** The number on the plaque: it counts to the new total instead of jumping. */
let shown = $state(untrack(() => life));
$effect(() => {
  const to = life;
  const from = untrack(() => shown);
  if (from === to) return;
  if (!fx.motion) {
    shown = to;
    return;
  }
  const t0 = performance.now();
  let raf = 0;
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / 480);
    shown = Math.round(from + (to - from) * (1 - (1 - p) ** 3));
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(raf);
    shown = to;
  };
});
const change = $derived(fx.life[seat]);
const shake = $derived(fx.justOut.includes(seat));
</script>

<span
	class="medal {kind}"
	class:active
	class:priority
	class:waiting
	class:out
	class:shake
	class:target
	class:picked
	style:--tone="var(--seat-{seatTone(seat)})"
	style:--d="{size}rem"
	data-seat-anchor={seat}
	data-testid="medallion-{seat}"
	aria-hidden="true"
>
	<span class="glow"></span>
	<span class="rays"></span>
	<span class="pulse"></span>
	<span class="pulse two"></span>
	<span class="halo">
		<span class="ring">
			<span class="portrait">
				{#if art && failed !== art}
					<img src={art} alt="" loading="lazy" decoding="async" onerror={() => (failed = art)} />
				{:else}
					<span class="ini">{initial(name)}</span>
				{/if}
				{#if out}
					<svg class="skull" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" d="M12 3c-4.4 0-8 3.3-8 7.6 0 2.6 1.3 4.7 3.2 6v2.4c0 .6.4 1 1 1h1.3v-1.6h1.5V20h2v-1.6h1.5V20h1.3c.6 0 1-.4 1-1v-2.4c1.9-1.3 3.2-3.4 3.2-6C20 6.3 16.4 3 12 3zM8.8 13.6a1.9 1.9 0 110-3.8 1.9 1.9 0 010 3.8zm6.4 0a1.9 1.9 0 110-3.8 1.9 1.9 0 010 3.8zM12 16.6l-1-1.9h2l-1 1.9z" /></svg>
				{/if}
			</span>
		</span>
	</span>
	{#if !bare}
	<span class="kind">
		{#if kind === "bot"}
			<svg viewBox="0 0 16 16" focusable="false"><path d="M8 1.2a.9.9 0 01.5 1.65V4H11a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2h2.5V2.85A.9.9 0 018 1.2zM6 7.2a1.1 1.1 0 100 2.2 1.1 1.1 0 000-2.2zm4 0a1.1 1.1 0 100 2.2 1.1 1.1 0 000-2.2zM6 10.6v.9h4v-.9H6z" /></svg>
		{:else}
			<svg viewBox="0 0 16 16" focusable="false"><path d="M8 2a2.7 2.7 0 110 5.4A2.7 2.7 0 018 2zm0 6.5c2.7 0 5 1.5 5 3.6V14H3v-1.9c0-2.1 2.3-3.6 5-3.6z" /></svg>
		{/if}
	</span>
	{/if}
	<span class="life" data-testid="life-{seat}">
		{shown}
		{#if change && fx.motion}{#key change.id}<span class="flash" class:up={change.delta > 0}></span>{/key}{/if}
	</span>
	{#if change && fx.motion}
		{#key change.id}<span class="delta" class:up={change.delta > 0} data-testid="life-delta">{change.delta > 0 ? "+" : "−"}{Math.abs(change.delta)}</span>{/key}
	{/if}
</span>

<style>
	.medal {
		--circle: circle(50%);
		--octagon: polygon(29% 0, 71% 0, 100% 29%, 100% 71%, 71% 100%, 29% 100%, 0 71%, 0 29%);
		--shape: var(--circle);
		position: relative;
		flex: none;
		display: block;
		width: var(--d);
		height: var(--d);
		/* Room for the plaque that hangs under the portrait. */
		margin-bottom: calc(var(--d) * 0.16);
	}
	.medal.bot {
		--shape: var(--octagon);
	}
	.halo,
	.ring,
	.portrait {
		display: block;
		width: 100%;
		height: 100%;
		clip-path: var(--shape);
	}
	/* The outer ring is gold while this player has priority. */
	.halo {
		padding: calc(var(--d) * 0.065);
		background: transparent;
	}
	.priority .halo {
		background: var(--halo-ring);
	}
	.ring {
		padding: calc(var(--d) * 0.06);
		background: var(--tone);
	}
	.portrait {
		position: relative;
		display: grid;
		place-items: center;
		background: linear-gradient(160deg, color-mix(in srgb, var(--tone) 42%, #0b1512), #0b1512 85%);
	}
	.portrait > :global(*) {
		grid-area: 1 / 1;
	}
	.portrait img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.ini {
		font-family: var(--font-display);
		font-size: calc(var(--d) * 0.44);
		font-weight: 600;
		line-height: 1;
		color: #f4efe0;
	}
	/* The active player's medallion stands in a bright halo with rays, as a lit seat at the table. */
	.glow {
		position: absolute;
		inset: -42%;
		border-radius: 50%;
		background: radial-gradient(closest-side, var(--halo) 0 38%, color-mix(in srgb, var(--halo) 45%, transparent) 62%, transparent);
		opacity: 0;
		pointer-events: none;
	}
	.rays {
		position: absolute;
		inset: -58%;
		border-radius: 50%;
		background: repeating-conic-gradient(color-mix(in srgb, var(--halo) 85%, transparent) 0 5deg, transparent 5deg 20deg);
		-webkit-mask-image: radial-gradient(closest-side, transparent 0 54%, #000 60%, transparent 96%);
		mask-image: radial-gradient(closest-side, transparent 0 54%, #000 60%, transparent 96%);
		opacity: 0;
		pointer-events: none;
	}
	.active .glow {
		opacity: 0.95;
	}
	.active .rays {
		opacity: 0.8;
	}
	/* The game waits on this seat: rings go out from the medallion (a still dashed ring when motion is off). */
	.pulse {
		position: absolute;
		inset: -10%;
		border-radius: 50%;
		border: 3px dashed var(--halo-ring);
		opacity: 0;
		pointer-events: none;
	}
	.bot .pulse {
		border-radius: 30%;
	}
	.waiting .pulse:not(.two) {
		opacity: 1;
	}
	.target .ring {
		background: repeating-conic-gradient(var(--info) 0 8deg, transparent 8deg 16deg), var(--surface);
	}
	.picked .ring {
		background: var(--info);
	}
	.out .ring {
		background: var(--muted);
	}
	.out .portrait img,
	.out .ini {
		filter: grayscale(1) brightness(0.55);
	}
	.skull {
		position: relative;
		width: 62%;
		height: 62%;
		fill: #f1eee4;
		filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.8));
	}
	/* Person or bot, as a small sign on the rim. */
	.kind {
		position: absolute;
		left: -6%;
		top: -6%;
		display: grid;
		place-items: center;
		width: calc(var(--d) * 0.34);
		height: calc(var(--d) * 0.34);
		min-width: 1.05rem;
		min-height: 1.05rem;
		border-radius: 50%;
		background: #0b1512;
		border: 1.5px solid var(--tone);
	}
	.bot .kind {
		border-radius: 28%;
	}
	.kind svg {
		width: 70%;
		height: 70%;
		fill: #f4efe0;
	}
	/* The life total: gold numerals on dark enamel, in both themes (an object on the table, like a card). */
	.life {
		position: absolute;
		left: 50%;
		bottom: calc(var(--d) * -0.16);
		transform: translateX(-50%);
		min-width: calc(var(--d) * 0.62);
		padding: 0.02em 0.32em 0.06em;
		font-family: var(--font-display);
		font-size: calc(var(--d) * 0.4);
		font-weight: 650;
		line-height: 1.05;
		text-align: center;
		font-variant-numeric: tabular-nums;
		color: #f6dc98;
		background: #0b1512;
		border: 1.5px solid #e6c068;
		border-radius: 0.5em;
		box-shadow: 0 2px 6px rgb(0 0 0 / 0.5);
		overflow: hidden;
	}
	.out .life {
		color: #c9d3cd;
		border-color: #8a978f;
	}
	.flash {
		position: absolute;
		inset: 0;
		background: #ff5a48;
		opacity: 0;
		pointer-events: none;
	}
	.flash.up {
		background: #46d18a;
	}
	.delta {
		position: absolute;
		left: 50%;
		top: 18%;
		transform: translateX(-50%);
		padding: 0.05em 0.35em;
		font-family: var(--font-display);
		font-size: calc(var(--d) * 0.36);
		font-weight: 700;
		line-height: 1.1;
		white-space: nowrap;
		color: #fff;
		background: #a3251b;
		border-radius: 0.45em;
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.55);
		opacity: 0;
		pointer-events: none;
		z-index: 2;
	}
	.delta.up {
		background: #14703f;
	}
	@media (prefers-reduced-motion: no-preference) {
		.glow,
		.rays,
		.halo {
			transition: opacity 0.3s ease;
		}
		.active .rays {
			animation: turn 40s linear infinite;
		}
		.waiting .pulse,
		.waiting .pulse:not(.two) {
			border-style: solid;
			opacity: 0;
			animation: sonar 1.7s ease-out infinite;
		}
		.waiting .pulse.two {
			animation-delay: 0.85s;
		}
		.flash {
			animation: flash 0.7s ease-out;
		}
		.delta {
			animation: rise 1.25s ease-out;
		}
		.shake .halo {
			animation: shake 0.6s ease-in-out;
		}
		.shake .skull {
			animation: appear 0.9s ease-out;
		}
	}
	@keyframes sonar {
		0% {
			transform: scale(0.86);
			opacity: 1;
		}
		80%,
		100% {
			transform: scale(1.45);
			opacity: 0;
		}
	}
	@keyframes turn {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes flash {
		0% {
			opacity: 0.85;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes rise {
		0% {
			transform: translate(-50%, 30%) scale(0.7);
			opacity: 0;
		}
		15% {
			transform: translate(-50%, 0) scale(1.1);
			opacity: 1;
		}
		70% {
			opacity: 1;
		}
		100% {
			transform: translate(-50%, -130%) scale(1);
			opacity: 0;
		}
	}
	@keyframes shake {
		0%,
		100% {
			transform: translateX(0) rotate(0);
		}
		20% {
			transform: translateX(-8%) rotate(-6deg);
		}
		40% {
			transform: translateX(7%) rotate(5deg);
		}
		60% {
			transform: translateX(-5%) rotate(-3deg);
		}
		80% {
			transform: translateX(3%) rotate(2deg);
		}
	}
	@keyframes appear {
		0% {
			transform: scale(1.8);
			opacity: 0;
		}
		100% {
			transform: scale(1);
			opacity: 1;
		}
	}
</style>
