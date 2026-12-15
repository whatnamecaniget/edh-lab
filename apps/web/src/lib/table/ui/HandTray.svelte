<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import TableCard from "./TableCard.svelte";

/**
 * Your hand. With a pointer and room (tablet width up) it is a fan of full cards that overlap instead of
 * shrinking, and the card under the pointer rises; on a phone it is a grid of four across.
 */
type Props = {
  ctx: BoardCtx;
  /** A fan of full cards (tablet width up) instead of the phone's grid. */
  fan?: boolean;
  /** Card width in the fan, in rem. */
  w?: number;
};
let { ctx, fan = false, w = 8 }: Props = $props();
const hand = $derived(ctx.me?.hand.cards ?? []);
const hintOf = (id: number): "castable" | "blocked" | null => {
  if (ctx.lands.has(id) || (ctx.casts.get(id) ?? []).some((c) => c.castable)) return "castable";
  if (!ctx.legal?.pass) return null;
  return (ctx.casts.get(id) ?? []).length ? "blocked" : null;
};
</script>

<section class="hand" class:fanned={fan} aria-labelledby="hand-h" data-testid="hand">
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
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-1);
		min-width: 0;
	}
	h2 {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 650;
		color: var(--muted);
	}
	.n {
		font-variant-numeric: tabular-nums;
	}
	/* Phone: four across, as wide as the screen allows. */
	ul {
		--gap: 0.4rem;
		list-style: none;
		margin: 0;
		padding: 0.35rem 0.25rem 0.5rem;
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap);
	}
	li {
		flex: none;
		width: calc((100% - 3 * var(--gap)) / 4);
	}
	/* The fan: one line, cards overlap from the left, the last one whole. A slight arc, flat under the pointer. */
	.fanned ul {
		flex-wrap: nowrap;
		justify-content: center;
		gap: 0;
		padding: 0.7rem 0.6rem 0.9rem;
	}
	.fanned li {
		position: relative;
		flex: 0 1 calc(var(--hw) + 0.35rem);
		width: auto;
		min-width: 2.6rem;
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
	/* The fan says it is your hand; the count is on your nameplate. The heading stays for screen readers. */
	.fanned h2 {
		position: absolute;
		left: 0;
		top: 0;
		width: 1px;
		height: 1px;
		overflow: hidden;
		white-space: nowrap;
		color: transparent;
	}
	.fanned {
		position: relative;
	}
	.none {
		margin: 0;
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
