<script lang="ts">
import type { Component } from "svelte";
import Banner from "$lib/components/Banner.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";

/**
 * The main part of a card-data page, loaded with a dynamic import that starts during hydration. Its code
 * then downloads alongside the card data instead of holding up the page shell and the data (T-133).
 * Pages render this inside DataGate, so it only shows once the data is in.
 */
let { part }: { part: Promise<{ default: Component }> | null } = $props();
</script>

{#if part}
	{#await part}
		<div role="status" aria-label="Loading this page" data-testid="part-loading">
			<Skeleton height="12rem" radius="var(--radius-lg)" />
		</div>
	{:then m}
		<m.default />
	{:catch err}
		<Banner tone="error" title="This part of the page did not load">{err instanceof Error ? err.message : String(err)}</Banner>
	{/await}
{/if}
