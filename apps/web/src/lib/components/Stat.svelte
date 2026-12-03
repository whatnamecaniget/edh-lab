<script lang="ts">
let { label, value, hint }: { label: string; value: string; hint?: string } = $props();
</script>

<dl class="stat">
	<dt>{label}</dt>
	<dd class="value">{value}</dd>
	{#if hint}<dd class="hint">{hint}</dd>{/if}
</dl>

<style>
	.stat {
		margin: 0;
		display: grid;
		gap: 0.15rem;
	}
	dt {
		font-size: var(--text-sm);
		color: var(--muted);
		font-weight: 550;
	}
	.value {
		margin: 0;
		font-family: var(--font-display);
		font-variation-settings: "opsz" 72;
		font-size: var(--text-xl);
		font-weight: 600;
		line-height: 1.15;
		font-variant-numeric: tabular-nums;
	}
	.hint {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--muted);
	}
</style>
