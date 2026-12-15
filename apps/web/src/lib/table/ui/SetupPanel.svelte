<script lang="ts">
import Button from "$lib/components/Button.svelte";
import type { BoardCtx } from "./board.svelte";
import { cardName } from "./model";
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
	<ul class="hand">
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
	.hand {
		list-style: none;
		margin: 0;
		padding: 0.3rem 0.2rem 0.8rem;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		max-width: 62rem;
		gap: 0.5rem;
	}
	@media (min-width: 600px) {
		.hand {
			grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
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
