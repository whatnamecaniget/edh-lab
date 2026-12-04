<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import DeckBuilder from "$lib/deckbuild/DeckBuilder.svelte";
</script>

<PageHead title="Deck builder" lede="Pick a commander and get a legal 99 from your collection, plus cheap buys if you set a budget." />
<DataGate>
	<DeckBuilder />
</DataGate>
