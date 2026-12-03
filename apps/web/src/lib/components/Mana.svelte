<script lang="ts">
import type { Pip } from "$lib/cards";

let { symbols, label }: { symbols: Pip[]; label?: string } = $props();
</script>

<span class="pip-row" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
	{#each symbols as s (s)}
		<i class="ms ms-{s} ms-cost ms-shadow"></i>
	{/each}
</span>
