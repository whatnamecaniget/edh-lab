<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../../LazyPart.svelte";

const optimiser = browser ? loadChunk(() => import("$lib/optimise/Optimiser.svelte")) : null;
</script>

<PageHead title="Optimise" lede="Test swaps against your deck in Forge and see which ones really win more." />
<DataGate>
	<LazyPart part={optimiser} />
</DataGate>
