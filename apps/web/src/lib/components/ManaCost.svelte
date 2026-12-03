<script lang="ts">
import { parseManaCost } from "./mana";

let { cost, size = "md" }: { cost: string; size?: "sm" | "md" | "lg" } = $props();

const symbols = $derived(parseManaCost(cost));
const label = $derived(symbols.length ? `Mana cost ${symbols.map((s) => s.name).join(" ")}` : "No mana cost");
</script>

<span class="cost {size}" role="img" aria-label={label}>
	{#each symbols as s, i (i)}
		<i class="ms ms-cost ms-shadow ms-{s.cls}" aria-hidden="true"></i>
	{/each}
</span>

<style>
	.cost {
		display: inline-flex;
		gap: 0.15rem;
		align-items: center;
		vertical-align: middle;
	}
	.sm {
		font-size: 0.9rem;
	}
	.md {
		font-size: 1.1rem;
	}
	.lg {
		font-size: 1.5rem;
	}
</style>
