<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../../LazyPart.svelte";

const viewer = browser ? loadChunk(() => import("$lib/guide/GuideViewer.svelte")) : null;
</script>

<PageHead title="Play guide" lede="How to pilot a saved deck: plan, hands, mulligans, turns, combos and mistakes." />
<DataGate>
	<LazyPart part={viewer} />
</DataGate>
