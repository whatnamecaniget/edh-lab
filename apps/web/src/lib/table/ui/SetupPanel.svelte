<script lang="ts">
import Button from "$lib/components/Button.svelte";
import type { BoardCtx } from "./board.svelte";
import { cardName, cardsPerRow } from "./model";
import TableCard from "./TableCard.svelte";

let { ctx }: { ctx: BoardCtx } = $props();
const view = $derived(ctx.view);
const setup = $derived(ctx.legal?.setup ?? null);
const hand = $derived(ctx.me?.hand.cards ?? []);
let bottom = $state<number[]>([]);
let keepRow = $state<HTMLDivElement>();
let focused = false;
// The choice is the first thing to do: Keep gets the focus once it is offered.
$effect(() => {
  if (!setup?.keep || !keepRow || focused) return;
  focused = true;
  keepRow.querySelector("button")?.focus();
});
const need = $derived(setup?.bottom ?? 0);
const mulls = $derived(view && view.you >= 0 ? (view.setup?.mulligans[view.you] ?? 0) : 0);
const waiting = $derived(view?.setup?.waitingOn ?? null);
/** Cards per row on a roomy screen: a hand of seven is four and three, never six and one. */
let width = $state(0);
const preferred = $derived(hand.length <= 5 ? Math.max(1, hand.length) : Math.ceil(hand.length / 2));
/** ...but never narrower than 96 px a card where the room is short (the phone has its own three across). */
const cols = $derived(Math.max(1, Math.min(preferred, width ? cardsPerRow(width - 8, 96, 10) : preferred)));
</script>

<section class="setup" aria-labelledby="setup-h" data-testid="setup">
	<h2 id="setup-h">Your opening hand <span class="n">{hand.length} cards</span></h2>
	{#if setup?.keep}
		{#if need > 0}<p class="hint">You took {mulls} mulligan{mulls === 1 ? "" : "s"}: choose {need} card{need === 1 ? "" : "s"} to put on the bottom ({bottom.length} chosen). The first mulligan is free (CR 103.5c).</p>{/if}
		<div class="row" bind:this={keepRow}>
			<Button variant="primary" disabled={bottom.length !== need || ctx.busy} onclick={async () => {
				const r = await ctx.send({ type: "keepHand", ...(need ? { bottom } : {}) });
				if (r.ok) bottom = [];
			}}>Keep this hand</Button>
			{#if setup.mulligan}<Button disabled={ctx.busy} onclick={() => { bottom = []; void ctx.send({ type: "mulligan" }); }}>Mulligan</Button>{/if}
		</div>
	{:else if setup?.pregame.length}
		<p class="hint">You may start with these on the battlefield or reveal them (CR 103.6).</p>
		<div class="row">
			{#each setup.pregame as p (p.card)}<Button onclick={() => void ctx.send({ type: "pregameAction", play: [{ card: p.card }] })}>Use {p.name}</Button>{/each}
			<Button variant="primary" onclick={() => void ctx.send({ type: "pregameAction", play: [] })}>Continue</Button>
		</div>
	{:else}
		<p class="hint" data-testid="waiting">{waiting !== null && view && waiting !== view.you ? `Waiting for ${view.names[waiting]} to keep or mulligan.` : "Waiting for the others."}</p>
	{/if}
	<ul class="hand" bind:clientWidth={width} style:--cols={cols}>
		{#each hand as c (c.id)}
			{@const on = bottom.includes(c.id)}
			<li class:on>
				<TableCard {ctx} card={c} fluid onactivate={() => {
					if (need === 0) ctx.zoom = { card: c, info: ctx.infoOf(c), name: cardName(c) };
					else bottom = on ? bottom.filter((x) => x !== c.id) : [...bottom, c.id].slice(-need);
				}} />
			</li>
		{/each}
	</ul>
</section>

<style>
	.setup {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-width: 0;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-lg);
		background: var(--surface);
		border: 1px solid var(--line-strong);
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--text-xl);
		font-weight: 600;
	}
	/* Big enough to read: the opening hand is the one decision made from the cards alone. Rows are centred. */
	.hand {
		--gap: 0.6rem;
		list-style: none;
		margin: 0 auto;
		padding: 0.3rem 0.2rem 0.8rem;
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--gap);
		width: 100%;
		max-width: 52rem;
	}
	.hand li {
		flex: none;
		width: min(calc((100% - (var(--cols) - 1) * var(--gap)) / var(--cols)), 12.5rem);
	}
	@media (max-width: 599px) {
		.hand {
			--gap: 0.45rem;
		}
		.hand li {
			width: calc((100% - 2 * var(--gap)) / 3);
		}
	}
	.n {
		font-family: var(--font-body);
		font-size: var(--text-sm);
		font-weight: 400;
		color: var(--muted);
	}
	.hand li.on {
		transform: translateY(0.6rem);
		opacity: 0.65;
	}
	.hint {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
</style>
