<script lang="ts">
import { browser } from "$app/environment";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { loadChunk } from "$lib/stale";
import LazyPart from "../../LazyPart.svelte";

const lab = browser ? loadChunk(() => import("$lib/forge/MatchupsLab.svelte")) : null;
</script>

<PageHead title="Matchups" lede="See which decks yours beats, which beat it, and why, from the nightly Forge games." />
<DataGate>
	<LazyPart part={lab} />
</DataGate>
