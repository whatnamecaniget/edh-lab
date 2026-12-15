<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import TableCard from "./TableCard.svelte";

let { ctx }: { ctx: BoardCtx } = $props();
/** Desktop: hand cards wide enough to read (115 px). */
let wide = $state(false);
$effect(() => {
  const q = matchMedia("(min-width: 1100px)");
  wide = q.matches;
  const on = () => (wide = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
/** Phone: the whole hand in rows of four, no sideways scrolling. */
let fluid = $state(false);
$effect(() => {
  const q = matchMedia("(max-width: 599px)");
  fluid = q.matches;
  const on = () => (fluid = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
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
		<ul>
			{#each hand as card (card.id)}
				<li><TableCard {ctx} {card} w={wide ? 7.2 : 5.6} {fluid} hint={hintOf(card.id)} onactivate={() => (ctx.sheet = card.id)} /></li>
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
	ul {
		list-style: none;
		margin: 0;
		padding: 0.3rem 0.2rem 0.4rem;
		display: flex;
		gap: 0.45rem;
		overflow-x: auto;
		scroll-snap-type: x proximity;
		scrollbar-width: thin;
	}
	li {
		scroll-snap-align: start;
	}
	@media (max-width: 599px) {
		ul {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			overflow: visible;
		}
	}
	@media (min-width: 1100px) {
		ul {
			flex-wrap: wrap;
			overflow: visible;
		}
	}
	.none {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
</style>
