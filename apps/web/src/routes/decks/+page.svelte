<script lang="ts">
import { browser } from "$app/environment";
import { base } from "$app/paths";
import Button from "$lib/components/Button.svelte";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../LazyPart.svelte";

const checker = browser ? loadChunk(() => import("$lib/deckcheck/DeckChecker.svelte")) : null;
</script>

<PageHead title="Decks" lede="Paste a decklist and see if it is a legal Commander deck." />
<p class="build"><Button href="{base}/decks/build/" variant="primary">Build a deck from your collection</Button> <Button href="{base}/decks/upgrade/">Upgrade a saved deck</Button> <Button href="{base}/decks/guide/">Play guide</Button></p>
<DataGate>
	<LazyPart part={checker} />
</DataGate>

<style>
	.build { margin: 0 0 var(--space-5); }
</style>
