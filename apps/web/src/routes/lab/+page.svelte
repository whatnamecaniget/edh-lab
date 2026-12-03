<script lang="ts">
import { base } from "$app/paths";
import EmptyState from "$lib/components/EmptyState.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Lab" lede="Goldfish runs, simulated games and matchup reports." />
<EmptyState
	title="No test runs yet"
	line="Run a deck through thousands of solo turns, then send it to the pod for full games."
	core="instant"
	cta={{ href: `${base}/decks/`, label: 'Go to decks' }}
/>
