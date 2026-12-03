<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import DeckChecker from "$lib/deckcheck/DeckChecker.svelte";
</script>

<PageHead title="Decks" lede="Paste a decklist and see if it is a legal Commander deck." />
<DataGate>
	<DeckChecker />
</DataGate>
