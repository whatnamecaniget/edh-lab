<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import Optimiser from "$lib/optimise/Optimiser.svelte";
</script>

<PageHead title="Optimise" lede="Test swaps against your deck in Forge and see which ones really win more." />
<DataGate>
	<Optimiser />
</DataGate>
