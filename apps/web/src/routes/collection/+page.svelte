<script lang="ts">
import { base } from "$app/paths";
import EmptyState from "$lib/components/EmptyState.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Collection" lede="Every card you own, with what it is worth." />
<EmptyState
	title="No cards yet"
	line="Import a CSV or paste a list from ManaBox, Moxfield or Archidekt. It stays in this browser."
	core="land"
	cta={{ href: `${base}/collection/import/`, label: "Import cards" }}
/>
