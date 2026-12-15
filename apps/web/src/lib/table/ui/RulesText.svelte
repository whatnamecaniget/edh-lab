<script lang="ts">
import { textParts } from "./model";

/** Rules text with its {T}, {2}, {W/U} tokens drawn as mana symbols (mana-font), as the card cost is. */
let { text }: { text: string } = $props();
const parts = $derived(textParts(text));
</script>

{#each parts as p, i (i)}{#if p.symbol}<i class="ms ms-cost ms-shadow ms-{p.symbol.cls}" role="img" aria-label={p.symbol.name}></i>{:else}{p.text}{/if}{/each}

<style>
	i {
		font-size: 0.95em;
		vertical-align: -0.1em;
		margin: 0 0.05em;
	}
</style>
