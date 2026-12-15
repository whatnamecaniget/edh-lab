<script lang="ts">
import { onMount } from "svelte";
import type { BoardCtx } from "./board.svelte";
import { type CardView, cardName, changedPT, counterBadges } from "./model";
import { portraitSrc } from "./seats";
import { zoomGestures } from "./zoom";

/**
 * An opponent's permanent as a small tile: Scryfall's art crop under a name bar, with power and toughness and
 * counters. A pile of identical ones shows a count. Tap: target, block or open the card; hover or hold: zoom.
 */
let {
  ctx,
  card,
  count = 1,
  tappedCount = -1,
  back = false,
}: {
  ctx: BoardCtx;
  card: CardView;
  count?: number;
  /** A pile that mixes tapped and untapped ones: how many are tapped (-1: the pile is all like `card`). */
  tappedCount?: number;
  /** The smaller tile of the back row (lands and other permanents that are not creatures). */
  back?: boolean;
} = $props();

const info = $derived(ctx.infoOf(card));
const name = $derived(cardName(card));
const mark = $derived(ctx.markOf(card));
const badges = $derived(counterBadges(card.counters));
const pt = $derived(info?.pow !== undefined && info?.tou !== undefined ? `${info.pow}/${info.tou}` : "");
const nowPt = $derived(changedPT(card, info));
const damage = $derived(card.counters.damage ?? 0);
const hit = $derived(ctx.fx.damage[card.id]);
const art = $derived(card.face ? portraitSrc(card.face, info?.img) : "");
/** All of the pile is tapped (or the one card is). */
const tapped = $derived(tappedCount < 0 ? card.tapped : tappedCount >= count);
const someTapped = $derived(tappedCount > 0 && tappedCount < count ? tappedCount : 0);
let failed = $state("");
let thumb = $state<HTMLImageElement>();
// An image that failed before the page woke up never fires onerror here: the placeholder takes over.
onMount(() => {
  if (thumb?.complete && thumb.naturalWidth === 0) failed = art;
});
const MARKS: Record<string, string> = {
  target: "can be targeted",
  picked: "chosen as target",
  attacker: "attacking",
  blocker: "blocking",
  selected: "selected",
};
const label = $derived(
  [
    count > 1 ? `${count} ${name}` : name,
    someTapped ? `${someTapped} tapped` : tapped ? "tapped" : "",
    card.token ? "token" : "",
    nowPt || pt,
    ...badges.map((b) => `${b.kind} counters ${card.counters[b.kind]}`),
    damage ? `${damage} damage` : "",
    mark ? (MARKS[mark] ?? "") : "",
  ]
    .filter(Boolean)
    .join(", "),
);
const show = () => {
  ctx.zoom = { card, info, name };
};
const zoom = zoomGestures(show, () => {
  if (ctx.zoom?.card?.id === card.id) ctx.zoom = null;
});
</script>

<button
	type="button"
	class="perm {mark ?? ''}"
	class:back
	class:tapped
	class:token={card.token}
	data-card={card.id}
	data-testid="opp-card"
	title={name}
	onclick={() => {
		if (!zoom.wasHeld()) ctx.tapCard(card);
	}}
	onpointerdown={zoom.down}
	onpointerup={zoom.clear}
	onpointercancel={zoom.clear}
	onpointerenter={zoom.enter}
	onpointerleave={zoom.leave}
	oncontextmenu={(e) => {
		e.preventDefault();
		show();
	}}
>
	<span class="sr">{label}</span>
	<span class="body" aria-hidden="true">
		{#if !back}<span class="name">{name}</span>{/if}
		<span class="art">
			{#if art && failed !== art}<img bind:this={thumb} src={art} alt="" loading="lazy" decoding="async" onerror={() => (failed = art)} />{:else}<span class="ph">{back ? name : name.slice(0, 1)}</span>{/if}
		</span>
		{#if back && art && failed !== art}<span class="name foot">{name}</span>{/if}
		<span class="chips">
			{#each badges as b (b.kind)}<span class="b ctr" class:loyal={b.kind === "loyalty"}>{b.text}</span>{/each}
			{#if damage}<span class="b dmg">{damage} dmg</span>{/if}
		</span>
		{#if !back && (nowPt || pt)}<span class="pt" class:changed={!!nowPt}>{nowPt || pt}</span>{/if}
		<span class="veil"><i class="ms ms-tap"></i></span>
	</span>
	{#if count > 1}<span class="count" aria-hidden="true">x{count}{#if someTapped}<span class="some"><i class="ms ms-tap"></i>{someTapped}</span>{/if}</span>{/if}
	{#if hit && ctx.fx.motion}{#key hit.id}<span class="hit" aria-hidden="true">−{hit.amount}</span>{/key}{/if}
</button>

<style>
	.perm {
		--tw: calc(4.3rem * var(--k, 1));
		--th: calc(3.75rem * var(--k, 1));
		position: relative;
		flex: none;
		display: block;
		width: var(--tw);
		height: var(--th);
		padding: 0;
		font: inherit;
		color: #f4efe0;
		background: none;
		border: 0;
		border-radius: 0.4rem;
		cursor: pointer;
		touch-action: manipulation;
		-webkit-touch-callout: none;
		user-select: none;
	}
	.perm.back {
		--tw: calc(3.5rem * var(--k, 1));
		--th: calc(2.6rem * var(--k, 1));
	}
	.perm:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	/* The tile itself: it tilts when tapped, so its slot never changes size. */
	.body {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border-radius: 0.4rem;
		background: #0b1512;
		border: 1px solid #05080a;
		box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14), 0 4px 9px -4px rgb(0 0 0 / 0.75);
	}
	.tapped .body {
		transform: rotate(13deg) scale(0.94);
	}
	/* The small tiles of the back row only dim: tilted, a crowded row would be a jumble. */
	.back.tapped .body {
		transform: none;
	}
	.name {
		flex: none;
		padding: 0.12rem 0.3rem 0.1rem;
		font-size: 0.72rem;
		font-weight: 650;
		line-height: 1.15;
		text-align: left;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: #f4efe0;
		background: #16211d;
	}
	.token .name {
		font-style: italic;
		background: #2a2313;
	}
	.name.foot {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		padding: 0.08rem 0.25rem;
		font-size: 0.68rem;
		background: rgb(8 14 12 / 0.82);
	}
	.art {
		position: relative;
		flex: 1;
		min-height: 0;
		display: grid;
		place-items: center;
		background: linear-gradient(160deg, #2b4a40, #10201b);
	}
	.art img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.ph {
		max-width: 100%;
		padding: 0 0.2rem;
		font-family: var(--font-display);
		font-size: 1.1rem;
		font-weight: 600;
		color: #d9e6df;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.back .ph {
		font-family: var(--font-body);
		font-size: 0.72rem;
		font-weight: 650;
	}
	/* Tapped: dimmed under a tap sign, as on a real table at a glance. */
	.veil {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-size: 1.25rem;
		color: #fff;
		background: rgb(6 12 10 / 0.5);
		opacity: 0;
		pointer-events: none;
	}
	.tapped .veil {
		opacity: 1;
	}
	/* On the small tiles the sign sits in the corner, clear of the name. */
	.back .veil {
		place-items: start end;
		padding: 0.12rem 0.2rem;
		font-size: 0.85rem;
	}
	.chips {
		position: absolute;
		left: 0.15rem;
		bottom: 0.15rem;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.1rem;
		max-width: 62%;
		z-index: 1;
	}
	.b,
	.pt,
	.count,
	.hit {
		font-size: 0.72rem;
		font-weight: 700;
		line-height: 1;
		padding: 0.14rem 0.26rem;
		border-radius: 0.3rem;
		color: #fff;
		background: rgb(8 14 12 / 0.9);
		border: 1px solid rgb(255 255 255 / 0.3);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.b.ctr {
		background: #12523a;
	}
	.b.loyal {
		background: #3b2d68;
	}
	.b.dmg {
		background: #8a1f17;
	}
	.pt {
		position: absolute;
		right: 0.15rem;
		bottom: 0.15rem;
		z-index: 1;
		color: #111;
		background: #f1eee4;
		border-color: #111;
	}
	.pt.changed {
		background: #f6dc98;
	}
	/* How many are in the pile, on the corner, as a dealer would call it. */
	.count {
		position: absolute;
		left: -0.3rem;
		top: -0.35rem;
		z-index: 2;
		font-size: 0.75rem;
		color: #1c1505;
		background: #f0d284;
		border-color: #1c1505;
		overflow: visible;
	}
	/* Some of the pile are tapped: how many, after the tap sign, on the same badge. */
	.count:has(.some) {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.some {
		display: inline-flex;
		align-items: center;
		gap: 0.1rem;
		padding-left: 0.3rem;
		border-left: 1px solid #1c1505;
	}
	.some i {
		font-size: 0.68rem;
	}
	.perm:has(.count) .body {
		box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14), 2px 2px 0 0 #1b2a25, 4px 4px 0 0 #121d19, 0 6px 10px -4px rgb(0 0 0 / 0.75);
	}
	.perm.target .body {
		outline: 2px dashed var(--info);
		outline-offset: 1px;
	}
	.perm.picked .body,
	.perm.selected .body {
		outline: 2px solid var(--accent-strong);
		outline-offset: 1px;
		box-shadow: 0 0 12px 1px color-mix(in srgb, var(--accent) 60%, transparent);
	}
	.perm.attacker .body {
		outline: 2px solid var(--attack, #ff8a4c);
		outline-offset: 1px;
		box-shadow: 0 0 14px 1px color-mix(in srgb, var(--attack, #ff8a4c) 65%, transparent);
	}
	/* An attacker steps toward the middle of the table. */
	.perm.attacker {
		transform: translateY(calc(var(--fwd, 1) * 0.4rem));
		z-index: 1;
	}
	.perm.blocker .body {
		outline: 2px solid var(--info);
		outline-offset: 1px;
	}
	.hit {
		position: absolute;
		left: 50%;
		top: 10%;
		z-index: 3;
		font-size: 0.95rem;
		background: #a3251b;
		opacity: 0;
		pointer-events: none;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: no-preference) {
		.body {
			transition: transform 0.18s ease;
		}
		.veil {
			transition: opacity 0.18s ease;
		}
		.perm.attacker {
			animation: opp-lunge 0.45s ease-out;
		}
		.hit {
			animation: opp-hit 1.2s ease-out;
		}
	}
	@keyframes opp-lunge {
		0% {
			transform: translateY(0);
		}
		45% {
			transform: translateY(calc(var(--fwd, 1) * 1.1rem)) scale(1.08);
		}
		100% {
			transform: translateY(calc(var(--fwd, 1) * 0.4rem));
		}
	}
	@keyframes opp-hit {
		0% {
			transform: translate(-50%, 40%) scale(0.7);
			opacity: 0;
		}
		15% {
			transform: translate(-50%, 0) scale(1.15);
			opacity: 1;
		}
		70% {
			opacity: 1;
		}
		100% {
			transform: translate(-50%, -140%);
			opacity: 0;
		}
	}
</style>
