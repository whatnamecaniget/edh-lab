<script lang="ts">
import type { Snippet } from "svelte";
import { onMount } from "svelte";
import { cardData } from "$lib/data/cardData.svelte";
import Banner from "./Banner.svelte";
import Button from "./Button.svelte";
import Panel from "./Panel.svelte";

let { children }: { children: Snippet } = $props();

onMount(() => {
  void cardData.load();
});

const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;

const label = $derived.by(() => {
  const p = cardData.progress;
  if (!p) return "Checking for card data…";
  if (p.phase === "meta") return "Checking for card data…";
  if (p.phase === "parse") return "Unpacking cards and printings. This stays on your device.";
  const what = p.file === "cards.json.gz" ? "Card data" : "Printings and prices";
  const size = p.total ? `${mb(p.loaded)} of ${mb(p.total)}` : mb(p.loaded);
  return `Downloading ${what} (${size})`;
});
const pct = $derived.by(() => {
  const p = cardData.progress;
  return p?.phase === "download" && p.total ? Math.round((p.loaded / p.total) * 100) : null;
});
</script>

{#if cardData.status === 'ready'}
	{#if cardData.stale}
		<p class="panel" role="status" data-testid="data-stale">
			You are offline, so this is the card data from your last visit
			{#if cardData.meta}(built {new Date(cardData.meta.builtAt).toLocaleDateString()}){/if}.
		</p>
	{/if}
	{@render children()}
{:else if cardData.status === 'error'}
	<div data-testid="data-error">
		<Panel as="section">
			<Banner tone="error" title="Card data did not load">{cardData.error}</Banner>
			<div class="retry"><Button variant="primary" onclick={() => cardData.reload()}>Try again</Button></div>
		</Panel>
	</div>
{:else}
	<section class="panel" role="status" aria-live="polite" data-testid="data-loading">
		<h2>Loading card data</h2>
		<p>{label}</p>
		<progress max="100" value={pct ?? undefined} aria-label="Download progress"></progress>
	</section>
{/if}

<style>
	.retry { margin-top: var(--space-4); }
</style>
