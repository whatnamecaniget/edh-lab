<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import { handColumns } from "./model";
import TableCard from "./TableCard.svelte";

let { ctx }: { ctx: BoardCtx } = $props();
const hand = $derived(ctx.me?.hand.cards ?? []);
/** The row's width, so the cards are as wide as the space allows (at least 90 px; a phone keeps four across). */
let width = $state(0);
const cols = $derived(width >= 500 ? handColumns(hand.length, width - 8, 90, 7) : undefined);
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
		<ul bind:clientWidth={width} style:--cols={cols}>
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
	/* The hand fills its row (four across on a phone), as wide as the space allows up to a cap. */
	ul {
		--cols: 7;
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
