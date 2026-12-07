<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../../LazyPart.svelte";

const upgrader = browser ? loadChunk(() => import("$lib/upgrade/Upgrader.svelte")) : null;
</script>

<PageHead title="Upgrade a deck" lede="Set a budget and see which cards are worth buying next, with a Cardmarket Wants list to copy." />
<DataGate>
	<LazyPart part={upgrader} />
</DataGate>
