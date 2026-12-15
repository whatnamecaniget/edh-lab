<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import TableCard from "./TableCard.svelte";

let { ctx }: { ctx: BoardCtx } = $props();
const hand = $derived(ctx.me?.hand.cards ?? []);
const hintOf = (id: number): "castable" | "blocked" | null => {
  if (ctx.lands.has(id) || (ctx.casts.get(id) ?? []).some((c) => c.castable)) return "castable";
  if (!ctx.legal?.pass) return null;
  return (ctx.casts.get(id) ?? []).length ? "blocked" : null;
};
</script>

<section class="hand" aria-labelledby="hand-h" data-testid="hand">
	<h2 id="hand-h">Your hand <span class="n">{hand.length}</span></h2>
	{#if hand.length === 0}
		<p class="none">No cards in hand.</p>
	{:else}
		<ul style:--n={hand.length}>
			{#each hand as card (card.id)}
				<li><TableCard {ctx} {card} fluid hint={hintOf(card.id)} onactivate={() => (ctx.sheet = card.id)} /></li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.hand {
		display: grid;
		gap: var(--space-2);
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
	/* The hand fills its row: seven across (four on a phone), as wide as the space allows up to a cap. */
	ul {
		/* Seven across when the hand is full; a small hand gets bigger cards (up to a cap), not 1/7 of the row. */
		--cols: clamp(4, var(--n), 7);
		--gap: 0.45rem;
		list-style: none;
		margin: 0;
		padding: 0.35rem 0.25rem 0.5rem;
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap);
	}
	li {
		flex: none;
		width: min(calc((100% - (var(--cols) - 1) * var(--gap)) / var(--cols)), 8.4rem);
	}
	@media (max-width: 599px) {
		ul {
			--cols: 4;
			--gap: 0.4rem;
		}
	}
	.none {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
</style>
