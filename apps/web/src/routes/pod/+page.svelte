<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import PodBoard from "$lib/pod/PodBoard.svelte";
</script>

<PageHead title="Pod" lede="Add your friends' decks, check each one and see where it sits on the bracket scale." />
<DataGate>
	<PodBoard />
</DataGate>
