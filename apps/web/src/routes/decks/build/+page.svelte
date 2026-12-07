<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../../LazyPart.svelte";

const builder = browser ? loadChunk(() => import("$lib/deckbuild/DeckBuilder.svelte")) : null;
</script>

<PageHead title="Deck builder" lede="Pick a commander and get a legal 99 from your collection, plus cheap buys if you set a budget." />
<DataGate>
	<LazyPart part={builder} />
</DataGate>
