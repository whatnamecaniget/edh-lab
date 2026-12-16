<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import { depart } from "./fx.svelte";
import { type CardView, groupBattlefield, type PlayerView, pileLands, pileTokens } from "./model";
import TableCard from "./TableCard.svelte";

let {
  ctx,
  player,
  w = 5.2,
  landScale = 0.85,
  mine = false,
  out = false,
  single = false,
}: {
  ctx: BoardCtx;
  player: PlayerView;
  w?: number;
  landScale?: number;
  mine?: boolean;
  out?: boolean;
  /** One line per kind that never wraps: past the width the cards overlap (the table that fits one screen). */
  single?: boolean;
} = $props();

/** What is marked (an attacker, a target, a land chosen to pay) stands apart from its pile. */
const apart = (c: CardView) => ctx.markOf(c) !== null;
const rows = $derived(groupBattlefield(player.battlefield, ctx.cards, ctx.view?.animated));
const creatures = $derived(pileTokens(rows.creatures, apart));
const other = $derived(pileTokens(rows.other, apart));
const lands = $derived(pileLands(rows.lands, apart));
const empty = $derived(player.battlefield.length === 0);
const who = $derived(mine ? "Your" : `${player.name}'s`);
</script>

{#snippet piles(list: { key: string; items: { card: CardView; attached: CardView[] }[] }[], width: number)}
	{#each list as pile (pile.key)}
		{@const top = pile.items[0]}
		{#if top}
			<li class="stack" out:depart|global={{ fx: ctx.fx, ids: pile.items.map((i) => i.card.id) }}>
				<TableCard {ctx} card={top.card} w={width} count={pile.items.length} attached={top.attached} />
				{#each top.attached as a (a.id)}<span class="under"><TableCard {ctx} card={a} w={width * 0.62} /></span>{/each}
			</li>
		{/if}
	{/each}
{/snippet}

<div class="field" class:mine class:single data-testid={mine ? "my-battlefield" : `battlefield-${player.seat}`}>
	{#if empty}
		<p class="none">{mine ? (out ? "Your permanents left with you." : "Nothing here yet. Play a land from your hand.") : "No permanents yet."}</p>
	{:else}
		<!-- Creatures and the rest in front (toward the middle of the table), lands behind. -->
		{#if creatures.length || other.length}
		<div class="main">
		{#if creatures.length}
			<ul class="row" aria-label="{who} creatures">{@render piles(creatures, w)}</ul>
		{/if}
		{#if other.length}
			<ul class="row" aria-label="{who} other permanents">{@render piles(other, w)}</ul>
		{/if}
		</div>
		{/if}
		{#if lands.length}
			<ul class="row lands" aria-label="{who} lands">{@render piles(lands, w * landScale)}</ul>
		{/if}
	{/if}
</div>

<style>
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		min-width: 0;
		--fwd: -1;
	}
	/* Creatures, then the other permanents, in one wrapping row: no half-empty rows when there are few of them. */
	.main {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: center;
		column-gap: var(--space-3);
	}
	.row {
		list-style: none;
		margin: 0;
		padding: 0.45rem 0.2rem 0.25rem 0.4rem;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		min-width: 0;
	}
	.stack {
		position: relative;
		display: flex;
		align-items: flex-end;
		gap: 0.2rem;
	}
	.under {
		margin-left: -0.9rem;
	}
	.none {
		margin: 0;
		padding: var(--space-3);
		font-size: var(--text-sm);
		color: var(--muted);
		text-align: center;
	}
	/*
	 * The one-screen table: each kind is one line. Cards give up their gap, then overlap like a fanned pile;
	 * the last one stays whole and the one under the pointer comes on top.
	 */
	.single .main,
	.single .lands {
		flex-wrap: nowrap;
		gap: 0;
		padding: 0.45rem 0.2rem 0.25rem 0.4rem;
	}
	.single .main > .row {
		display: contents;
	}
	.single .stack {
		flex: 0 1 auto;
		min-width: 2.6rem;
		padding-right: 0.45rem;
	}
	.single .main > .row:last-child > .stack:last-child,
	.single .lands > .stack:last-child {
		flex-shrink: 0;
		padding-right: 0;
	}
	.single .main > .row + .row > .stack:first-child {
		margin-left: 0.7rem;
	}
	.single .stack:hover,
	.single .stack:focus-within {
		z-index: 3;
	}
	@media (max-width: 599px) {
		/* Phone: creatures and the other permanents share the lines, so a line is full before the next starts. */
		.main {
			gap: 0.45rem;
			padding: 0.45rem 0.2rem 0.25rem 0.4rem;
			min-width: 0;
		}
		.main > .row {
			display: contents;
		}
	}
	/*
	 * Phone: your lands come first, right under your nameplate, on one line (they overlap past the width): what
	 * you tap for mana stays on the screen while the rest scrolls under your docked hand.
	 */
	@media (max-width: 767px) {
		.mine .lands {
			order: -1;
			flex-wrap: nowrap;
			justify-content: flex-start;
			gap: 0;
		}
		.mine .lands > .stack {
			flex: 0 1 auto;
			min-width: 2.2rem;
			padding-right: 0.4rem;
		}
		.mine .lands > .stack:last-child {
			flex-shrink: 0;
			padding-right: 0;
		}
	}
</style>
