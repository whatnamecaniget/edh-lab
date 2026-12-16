<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import TableCard from "./TableCard.svelte";

/**
 * Your hand. With a mouse and room (tablet width up) it is a fan of full cards that overlap instead of
 * shrinking, and the card under the pointer rises. On a touch screen nothing can rise under a pointer, so the
 * hand is one row of whole cards you swipe through; on a phone that row stays docked above the actions, so
 * the hand is on the screen whatever the battlefield holds.
 */
type Props = {
  ctx: BoardCtx;
  /** A fan (a mouse is there to pick from it) instead of the row to swipe. */
  fan?: boolean;
  /** Phone: the row stays at the bottom of the screen while the table scrolls under it. */
  dock?: boolean;
  /** Card width, in rem. */
  w?: number;
};
let { ctx, fan = false, dock = false, w = 8 }: Props = $props();
const hand = $derived(ctx.me?.hand.cards ?? []);
const hintOf = (id: number): "castable" | "blocked" | null => {
  if (ctx.lands.has(id) || (ctx.casts.get(id) ?? []).some((c) => c.castable)) return "castable";
  if (!ctx.legal?.pass) return null;
  return (ctx.casts.get(id) ?? []).length ? "blocked" : null;
};
</script>

<section class="hand" class:fanned={fan} class:dock aria-labelledby="hand-h" data-testid="hand" data-hand={fan ? "fan" : "row"}>
	<h2 id="hand-h">Your hand <span class="n">{hand.length}</span></h2>
	{#if hand.length === 0}
		<p class="none">No cards in hand.</p>
	{:else}
		<ul style:--hw="{w}rem">
			{#each hand as card, i (card.id)}
				<li style:--i={i - (hand.length - 1) / 2}>
					{#if fan}
						<TableCard {ctx} {card} {w} hint={hintOf(card.id)} onactivate={() => (ctx.sheet = card.id)} />
					{:else}
						<TableCard {ctx} {card} fluid hint={hintOf(card.id)} onactivate={() => (ctx.sheet = card.id)} />
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.hand {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1);
		min-width: 0;
	}
	/* The cards say it is your hand and the count is on your nameplate: the heading is for screen readers. */
	h2 {
		position: absolute;
		left: 0;
		top: 0;
		width: 1px;
		height: 1px;
		margin: 0;
		overflow: hidden;
		white-space: nowrap;
		font-size: var(--text-sm);
		color: transparent;
	}
	/* The row to swipe: whole cards, one line, the next one peeking in at the edge. */
	ul {
		list-style: none;
		margin: 0;
		padding: 0.5rem 0.45rem 0.55rem;
		display: flex;
		gap: 0.45rem;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scroll-snap-type: x proximity;
		scrollbar-width: thin;
	}
	li {
		flex: none;
		width: var(--hw);
		scroll-snap-align: start;
	}
	/* Fewer cards than the row is wide: they sit in the middle. */
	li:first-child {
		margin-left: auto;
	}
	li:last-child {
		margin-right: auto;
	}
	/*
	 * Phone: docked above the actions (and the strip for resolving by hand), over the mat's own colour. A thin
	 * strip: the cards show their name and art and run off its lower edge, like a hand held under the table;
	 * a tap opens the card.
	 */
	.dock {
		position: sticky;
		bottom: calc(var(--sheet-h, 4.5rem) + var(--strip-h, 0px));
		z-index: 40;
		margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--space-2));
		background: linear-gradient(to bottom, var(--mat-a), var(--mat-b));
		border-top: 1px solid var(--mat-edge);
		border-radius: 0 0 var(--radius-lg) var(--radius-lg);
		box-shadow: 0 -12px 22px -12px rgb(0 0 0 / 0.6);
		overflow: hidden;
	}
	.dock ul {
		height: 3.9rem;
		padding-bottom: 0;
		overflow-y: hidden;
	}
	/* The fan: one line, cards overlap from the left, the last one whole. A slight arc, flat under the pointer. */
	.fanned ul {
		justify-content: center;
		gap: 0;
		padding: 0.7rem 0.6rem 0.9rem;
		overflow: visible;
		scroll-snap-type: none;
	}
	.fanned li {
		position: relative;
		flex: 0 1 calc(var(--hw) + 0.35rem);
		width: auto;
		min-width: 2.6rem;
		margin: 0;
		transform: translateY(calc(var(--i) * var(--i) * 0.05rem)) rotate(calc(var(--i) * 1.1deg));
		transform-origin: 50% 140%;
	}
	.fanned li:last-child {
		flex: 0 0 var(--hw);
	}
	/* The card stays under the pointer as it rises. */
	.fanned li::after {
		content: "";
		position: absolute;
		left: 0;
		width: var(--hw);
		top: 100%;
		height: 1.2rem;
	}
	.fanned li:hover,
	.fanned li:focus-within {
		transform: translateY(-0.7rem);
		z-index: 4;
	}
	.none {
		margin: 0;
		padding: 0.6rem;
		font-size: var(--text-sm);
		color: var(--muted);
		text-align: center;
	}
	@media (prefers-reduced-motion: no-preference) {
		.fanned li {
			transition: transform 0.16s ease;
		}
	}
</style>
