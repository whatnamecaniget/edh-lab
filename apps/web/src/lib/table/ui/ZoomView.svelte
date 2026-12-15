<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import type { BoardCtx } from "./board.svelte";

let { ctx }: { ctx: BoardCtx } = $props();
let wide = $state(false);
$effect(() => {
  const q = matchMedia("(hover: hover) and (pointer: fine)");
  wide = q.matches;
  const on = () => (wide = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
const z = $derived(ctx.zoom);
const getOpen = () => !wide && z !== null;
const setOpen = (v: boolean) => {
  if (!v) ctx.zoom = null;
};
</script>

{#if wide && z}
	<!-- Hover preview on a desktop: beside the table, never over the pointer. -->
	<aside class="peek" aria-hidden="true">
		{#if z.card?.face}<Card name={z.name} type={z.info?.type ?? ""} src={z.info?.img || undefined} priority />{/if}
		{#if z.info?.text}<p>{z.info.text}</p>{/if}
	</aside>
{/if}
<Dialog bind:open={getOpen, setOpen} title={z?.name ?? ""}>
	{#if z}
		<div class="big">
			{#if z.card?.face}<Card name={z.name} type={z.info?.type ?? ""} src={z.info?.img || undefined} priority />{/if}
			{#if z.info}<p>{z.info.type}</p><p class="text">{z.info.text}</p>{/if}
		</div>
	{/if}
	{#snippet actions()}<Button onclick={() => (ctx.zoom = null)}>Close</Button>{/snippet}
</Dialog>

<style>
	.peek {
		position: fixed;
		right: 1rem;
		top: 5rem;
		z-index: 40;
		width: 17rem;
		display: grid;
		gap: var(--space-2);
		pointer-events: none;
	}
	.peek p {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-xs);
		white-space: pre-line;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow);
	}
	.big {
		display: grid;
		gap: var(--space-2);
		justify-items: center;
		color: var(--text);
	}
	.big :global(.mtg-card) {
		width: min(18rem, 75vw);
	}
	.big p {
		margin: 0;
		font-size: var(--text-sm);
		justify-self: stretch;
	}
	.text {
		white-space: pre-line;
		color: var(--muted);
	}
</style>
