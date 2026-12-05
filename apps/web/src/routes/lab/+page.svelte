<script lang="ts">
import { base } from "$app/paths";
import Chip from "$lib/components/Chip.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import Panel from "$lib/components/Panel.svelte";
</script>

<PageHead title="Lab" lede="Test a deck before you sleeve it: solo runs now, full games and matchups later." />
<ul class="hub">
	<li>
		<Panel href="{base}/lab/goldfish/" aria-labelledby="gf-h">
			<h2 id="gf-h">Goldfish</h2>
			<p>Play a deck alone for up to a million games. See mulligans, land drops, mana, when the commander lands and when combos and kills happen.</p>
			<span class="go">Open goldfish</span>
		</Panel>
	</li>
	<li>
		<Panel aria-labelledby="later-h">
			<h2 id="later-h">Forge games and matchups <Chip>Coming soon</Chip></h2>
			<p>Full simulated games against other decks, then reports on how a deck fares against the pod.</p>
		</Panel>
	</li>
</ul>

<style>
	.hub { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-5); grid-template-columns: 1fr; }
	.hub :global(.panel) { display: grid; gap: var(--space-3); height: 100%; align-content: start; }
	h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-xl); display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
	p { margin: 0; color: var(--muted); }
	.go { color: var(--accent-strong); font-weight: 600; }
	@media (min-width: 768px) { .hub { grid-template-columns: repeat(2, 1fr); } }
</style>
