<script lang="ts">
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import GuideViewer from "$lib/guide/GuideViewer.svelte";
</script>

<PageHead title="Play guide" lede="How to pilot a saved deck: plan, hands, mulligans, turns, combos and mistakes." />
<DataGate>
	<GuideViewer />
</DataGate>
