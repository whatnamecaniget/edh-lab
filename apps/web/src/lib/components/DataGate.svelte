<script lang="ts">
import type { Snippet } from "svelte";
import { onMount } from "svelte";
import { cardData } from "$lib/data/cardData.svelte";
import type { Progress } from "$lib/data/loader";
import Banner from "./Banner.svelte";
import Button from "./Button.svelte";
import Panel from "./Panel.svelte";

/**
 * Shows its children once the cards are loaded. With `prints`, it also waits for the printings
 * (per-printing prices); if only those fail, the page still shows, with card-level prices and a note.
 */
let { children, prints = false }: { children: Snippet; prints?: boolean } = $props();

const start = () => (prints ? cardData.loadPrints() : cardData.load());
onMount(() => {
  void start();
});

const waitingForPrints = $derived(
  prints && (cardData.printsStatus === "idle" || cardData.printsStatus === "loading"),
);
const progress = $derived<Progress | null>(
  cardData.status === "ready" ? cardData.printsProgress : cardData.progress,
);

const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;
const what = (p: Progress) => (p.file === "prints.json.gz" ? "printings and prices" : "card data");

const label = $derived.by(() => {
  const p = progress;
  if (!p || p.phase === "meta") return "Checking for new card data…";
  if (p.phase === "parse") return `Unpacking the ${what(p)}. It stays on this device.`;
  const size = p.total ? `${mb(p.loaded)} of ${mb(p.total)}` : mb(p.loaded);
  return `Downloading the ${what(p)}: ${size}`;
});
const pct = $derived.by(() => {
  const p = progress;
  return p?.phase === "download" && p.total ? Math.min(100, Math.round((p.loaded / p.total) * 100)) : null;
});
</script>

{#if cardData.status === 'error'}
	<div data-testid="data-error">
		<Panel as="section" aria-labelledby="data-error-title">
			<h2 id="data-error-title" class="gate-title">Card data did not load</h2>
			<Banner tone="error">{cardData.error}</Banner>
			<div class="actions"><Button variant="primary" onclick={start}>Try again</Button></div>
		</Panel>
	</div>
{:else if cardData.status === 'ready' && !waitingForPrints}
	{#if cardData.stale || (prints && cardData.printsStale)}
		<div class="note" data-testid="data-stale">
			<Banner tone="info" title="You are offline">
				This is the card data from your last visit{#if cardData.meta}, built {new Date(cardData.meta.builtAt).toLocaleDateString()}{/if}.
			</Banner>
		</div>
	{/if}
	{#if prints && cardData.printsStatus === 'error'}
		<div class="note" data-testid="prints-error">
			<Banner tone="warn" title="Prices per printing did not load">
				Showing each card's cheapest price instead. {cardData.printsError}
			</Banner>
			<div class="actions"><Button size="sm" onclick={() => cardData.loadPrints()}>Try again</Button></div>
		</div>
	{/if}
	{@render children()}
{:else}
	<Panel as="section" role="status" aria-live="polite" aria-labelledby="data-loading-title" data-testid="data-loading">
		<h2 id="data-loading-title" class="gate-title">Loading card data</h2>
		<p class="label">{label}</p>
		<div
			class="bar"
			class:busy={pct === null}
			role="progressbar"
			aria-label="Card data progress"
			aria-valuemin="0"
			aria-valuemax="100"
			aria-valuenow={pct ?? undefined}
		>
			<span style:width={pct === null ? undefined : `${pct}%`}></span>
		</div>
		<p class="hint">Only the first visit downloads it. After that it loads from this device, also offline.</p>
	</Panel>
{/if}

<style>
	.gate-title {
		margin: 0 0 var(--space-2);
		font-size: var(--text-xl);
		font-weight: 600;
	}
	.label {
		margin: 0 0 var(--space-4);
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.hint {
		margin: var(--space-3) 0 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.bar {
		position: relative;
		height: 0.6rem;
		border-radius: var(--radius-pill);
		background: var(--surface-3);
		border: 1px solid var(--line-strong);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--accent);
		transition: width 0.2s;
	}
	/* No size known yet: a slow sweep instead of an empty bar. */
	.bar.busy span {
		position: absolute;
		inset: 0 auto 0 0;
		width: 35%;
		animation: sweep 1.4s ease-in-out infinite;
	}
	@keyframes sweep {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(300%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bar.busy span {
			animation: none;
			width: 100%;
			opacity: 0.35;
		}
	}
	.actions {
		margin-top: var(--space-4);
	}
	.note {
		display: grid;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}
	.note .actions {
		margin-top: 0;
	}
</style>
