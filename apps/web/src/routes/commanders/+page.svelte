<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../LazyPart.svelte";

const board = browser ? loadChunk(() => import("$lib/commanders/Board.svelte")) : null;
</script>

<PageHead title="Commanders" lede="Commanders ranked by how much of the deck you already own." />
<DataGate>
	<LazyPart part={board} />
</DataGate>
