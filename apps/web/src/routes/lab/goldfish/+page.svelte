<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import GoldfishLab from "$lib/goldfish/GoldfishLab.svelte";
</script>

<PageHead title="Goldfish" lede="Play a deck alone for thousands of games and see how it opens, ramps and casts its commander." />
<DataGate>
	<GoldfishLab />
</DataGate>
