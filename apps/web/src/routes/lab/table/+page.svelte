<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import TableApp from "$lib/table/ui/TableApp.svelte";
</script>

<svelte:head><meta name="robots" content="noindex" /></svelte:head>
<PageHead title="Pod table" lede="Play Commander with your group and bots, with the rules enforced." />
<DataGate>
	<TableApp />
</DataGate>
