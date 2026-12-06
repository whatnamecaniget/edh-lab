<script lang="ts">
import { onMount } from "svelte";
import { updated } from "$app/state";
import { onStale, STALE_MESSAGE } from "$lib/stale";

let chunkFailed = $state(false);
onMount(() => onStale(() => (chunkFailed = true)));
const show = $derived(updated.current || chunkFailed);
</script>

{#if show}
	<div class="update" role="status" data-testid="update-banner">
		<p>{chunkFailed ? STALE_MESSAGE : "New version available."}</p>
		<button type="button" onclick={() => location.reload()}>Reload</button>
	</div>
{/if}

<style>
	.update {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-4);
		background: var(--surface);
		color: var(--text);
		border-bottom: 2px solid var(--info);
		margin-bottom: var(--space-5, 1.25rem);
		font-size: var(--text-sm);
	}
	p {
		margin: 0;
	}
	button {
		font: inherit;
		font-weight: 650;
		min-height: 2.25rem;
		padding: 0 var(--space-4);
		border-radius: var(--radius-md);
		border: 1px solid var(--line-strong);
		background: var(--surface-3);
		color: var(--text);
		cursor: pointer;
	}
</style>
