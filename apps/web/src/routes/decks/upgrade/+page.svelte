<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import Upgrader from "$lib/upgrade/Upgrader.svelte";
</script>

<PageHead title="Upgrade a deck" lede="Set a budget and see which cards are worth buying next, with a Cardmarket Wants list to copy." />
<DataGate>
	<Upgrader />
</DataGate>
