<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import { groupBattlefield, type PlayerView, pileLands } from "./model";
import TableCard from "./TableCard.svelte";

let {
  ctx,
  player,
  w = 5.2,
  landScale = 0.85,
  mine = false,
  out = false,
}: {
  ctx: BoardCtx;
  player: PlayerView;
  w?: number;
  landScale?: number;
  mine?: boolean;
  out?: boolean;
} = $props();

const rows = $derived(groupBattlefield(player.battlefield, ctx.cards, ctx.view?.animated));
const lands = $derived(pileLands(rows.lands));
const empty = $derived(player.battlefield.length === 0);
const who = $derived(mine ? "Your" : `${player.name}'s`);
</script>

<div class="field" class:mine data-testid={mine ? "my-battlefield" : `battlefield-${player.seat}`}>
	{#if empty}
		<p class="none">{mine ? (out ? "Your permanents left with you." : "Nothing here yet. Play a land from your hand.") : "No permanents yet."}</p>
	{:else}
		<div class="main">
		{#if rows.creatures.length}
			<ul class="row" aria-label="{who} creatures">
				{#each rows.creatures as p (p.card.id)}
					<li class="stack">
						<TableCard {ctx} card={p.card} {w} attached={p.attached} />
						{#each p.attached as a (a.id)}<span class="under"><TableCard {ctx} card={a} w={w * 0.62} /></span>{/each}
					</li>
				{/each}
			</ul>
		{/if}
		{#if rows.other.length}
			<ul class="row" aria-label="{who} other permanents">
				{#each rows.other as p (p.card.id)}
					<li class="stack">
						<TableCard {ctx} card={p.card} {w} attached={p.attached} />
						{#each p.attached as a (a.id)}<span class="under"><TableCard {ctx} card={a} w={w * 0.62} /></span>{/each}
					</li>
				{/each}
			</ul>
		{/if}
		</div>
		{#if lands.length}
			<ul class="row lands" aria-label="{who} lands">
				{#each lands as pile (pile.key)}
					{@const top = pile.items[0]}
					{#if top}
						<li class="stack">
							{#if pile.items.length > 1 && w < 4.5}
								<TableCard {ctx} card={top.card} w={w * landScale} count={pile.items.length} />
							{:else}
								{#each pile.items as p (p.card.id)}<TableCard {ctx} card={p.card} w={w * landScale} attached={p.attached} />{/each}
							{/if}
						</li>
					{/if}
				{/each}
			</ul>
		{/if}
	{/if}
</div>

<style>
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		min-width: 0;
	}
	/* Creatures, then the other permanents, in one wrapping row: no half-empty rows when there are few of them. */
	.main {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		column-gap: var(--space-3);
	}
	.row {
		list-style: none;
		margin: 0;
		padding: 0.25rem 0.2rem;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.lands {
		padding-top: var(--space-2);
		border-top: 1px dashed var(--line);
	}
	.stack {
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
		text-align: left;
	}
	@media (max-width: 599px) {
		/* Phone: creatures and the other permanents share the lines, so a line is full before the next starts. */
		.main {
			gap: 0.4rem;
			padding: 0.25rem 0.2rem;
			min-width: 0;
		}
		.main > .row {
			display: contents;
		}
		/* The lands stay one line that scrolls inside the panel (never wider than the page). */
		.mine .lands {
			flex-wrap: nowrap;
			max-width: 100%;
			min-width: 0;
			overflow-x: auto;
			scrollbar-width: thin;
		}
	}
</style>
