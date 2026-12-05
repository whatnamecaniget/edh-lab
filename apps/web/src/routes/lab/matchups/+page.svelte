<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import MatchupsLab from "$lib/forge/MatchupsLab.svelte";
</script>

<PageHead title="Matchups" lede="See which decks yours beats, which beat it, and why, from the nightly Forge games." />
<DataGate>
	<MatchupsLab />
</DataGate>
