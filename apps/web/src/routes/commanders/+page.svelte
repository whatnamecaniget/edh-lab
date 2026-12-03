<script lang="ts">
import { base } from "$app/paths";
import EmptyState from "$lib/components/EmptyState.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Commanders" lede="Commanders ranked by how much of the deck you already own." />
<EmptyState
	title="Nothing to rank yet"
	line="Once your collection is in, you will see which commanders you can build today and what the rest would cost."
	core="creature"
	cta={{ href: `${base}/collection/`, label: 'Go to collection' }}
/>
