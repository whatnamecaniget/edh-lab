<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../../LazyPart.svelte";

const lab = browser ? loadChunk(() => import("$lib/goldfish/GoldfishLab.svelte")) : null;
</script>

<PageHead title="Goldfish" lede="Play a deck alone for thousands of games and see how it opens, ramps and casts its commander." />
<DataGate>
	<LazyPart part={lab} />
</DataGate>
