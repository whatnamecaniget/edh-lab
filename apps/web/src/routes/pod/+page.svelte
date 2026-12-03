<script lang="ts">
import { base } from "$app/paths";
import EmptyState from "$lib/components/EmptyState.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Pod" lede="Set up a four-player table and see how your deck holds up." />
<EmptyState
	title="No pod yet"
	line="Pick three opponents' decks, or let the app fill the seats, to see who wins the table."
	core="planeswalker"
	cta={{ href: `${base}/decks/`, label: 'Go to decks' }}
/>
