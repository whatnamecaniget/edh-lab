<script lang="ts">
import { browser } from "$app/environment";
import { base } from "$app/paths";
import Button from "$lib/components/Button.svelte";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../LazyPart.svelte";

const yours = browser ? loadChunk(() => import("$lib/deckbuild/YourDecks.svelte")) : null;
const checker = browser ? loadChunk(() => import("$lib/deckcheck/DeckChecker.svelte")) : null;
</script>

{#snippet links()}
	<p class="build"><Button href="{base}/decks/build/" variant="primary">Build a deck from your collection</Button> <Button href="{base}/decks/upgrade/">Upgrade a saved deck</Button> <Button href="{base}/decks/guide/">Play guide</Button></p>
{/snippet}

<PageHead title="Decks" lede="Open a saved deck, or paste a decklist and see if it is a legal Commander deck." />
<DataGate>
	<LazyPart part={yours} />
	{@render links()}
	<LazyPart part={checker} />
</DataGate>
<!-- The links need no card data, so they are also there while it loads or if it fails. -->
{#if cardData.status !== 'ready'}{@render links()}{/if}

<style>
	.build { display: flex; flex-wrap: wrap; gap: var(--space-3); margin: var(--space-5) 0; }
</style>
