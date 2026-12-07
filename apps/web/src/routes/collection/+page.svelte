<script lang="ts">
import { browser } from "$app/environment";
import { base } from "$app/paths";
import Button from "$lib/components/Button.svelte";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../LazyPart.svelte";

// Prices and sets per printing: this page needs the printings as well as the cards. Asked for before
// DataGate mounts, so the gate waits for both instead of showing the collection without them.
if (browser) void cardData.loadPrints();

const collection = browser ? loadChunk(() => import("$lib/collection-view/Browser.svelte")) : null;
</script>

<PageHead title="Collection" lede="Every card you own, with what it is worth." />
<p class="actions"><Button variant="secondary" size="sm" href="{base}/collection/import/">Import or back up</Button></p>
<DataGate>
	<LazyPart part={collection} />
</DataGate>

<style>
	.actions {
		margin: 0 0 var(--space-4);
	}
</style>
