<script lang="ts">
import { base } from "$app/paths";
import EmptyState from "$lib/components/EmptyState.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Decks" lede="Your decklists, checked against the Commander rules." />
<EmptyState
	title="No decks yet"
	line="Build from cards you own, add a few cheap buys, and see legality and colour identity as you go."
	core="enchantment"
	cta={{ href: `${base}/commanders/`, label: 'Go to commanders' }}
/>
