<script lang="ts">
import Board from "$lib/commanders/Board.svelte";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Commanders" lede="Commanders ranked by how much of the deck you already own." />
<DataGate>
	<Board />
</DataGate>
