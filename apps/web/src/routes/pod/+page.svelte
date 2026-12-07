<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../LazyPart.svelte";

const board = browser ? loadChunk(() => import("$lib/pod/PodBoard.svelte")) : null;
</script>

<PageHead title="Pod" lede="Add your friends' decks, check each one and see where it sits on the bracket scale." />
<DataGate>
	<LazyPart part={board} />
</DataGate>
