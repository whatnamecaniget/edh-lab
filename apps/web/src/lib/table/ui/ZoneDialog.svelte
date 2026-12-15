<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import type { BoardCtx } from "./board.svelte";
import { commanderTax } from "./model";
import TableCard from "./TableCard.svelte";

export type ZoneOpen = { seat: number; zone: "graveyard" | "exile" | "command" | "library" } | null;
let { ctx, zone = $bindable(null) }: { ctx: BoardCtx; zone?: ZoneOpen } = $props();

const player = $derived(zone ? ctx.view?.table.players[zone.seat] : undefined);
const cards = $derived(
  !player || !zone ? [] : zone.zone === "library" ? player.library.seen : [...player[zone.zone]].reverse(),
);
const WORDS = { graveyard: "graveyard", exile: "exile", command: "command zone", library: "library" };
const title = $derived(
  player && zone ? `${zone.seat === ctx.view?.you ? "Your" : `${player.name}'s`} ${WORDS[zone.zone]}` : "",
);
const getOpen = () => zone !== null;
const setOpen = (v: boolean) => {
  if (!v) zone = null;
};
</script>

<Dialog bind:open={getOpen, setOpen} {title}>
	{#if player && zone}
		{#if zone.zone === "command"}
			{@const tax = commanderTax(player)}
			<p class="note">Commander tax: {player.commanders.map((c, i) => `${c.name} +${tax[i] ?? 0}`).join(", ")} (CR 903.8).</p>
		{/if}
		{#if zone.zone === "library"}<p class="note">{player.library.count} cards. You see only the cards you are looking at.</p>{/if}
		{#if cards.length === 0}
			<p class="note">Empty.</p>
		{:else}
			<ul>
				{#each cards as c (c.id)}<li><TableCard {ctx} card={c} w={6} /></li>{/each}
			</ul>
		{/if}
	{/if}
	{#snippet actions()}<Button onclick={() => (zone = null)}>Close</Button>{/snippet}
</Dialog>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		max-height: 60vh;
		overflow: auto;
	}
	.note {
		margin: 0 0 var(--space-2);
		font-size: var(--text-sm);
	}
</style>
