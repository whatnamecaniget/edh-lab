<script lang="ts">
import { base } from "$app/paths";
import PageHead from "$lib/components/PageHead.svelte";
import Panel from "$lib/components/Panel.svelte";
</script>

<PageHead title="Lab" lede="Test a deck before you sleeve it: solo runs and nightly matchups." />
<ul class="hub">
	<li>
		<Panel href="{base}/lab/goldfish/">
			<h2 id="gf-h">Goldfish</h2>
			<p>Play a deck alone for up to a million games. See mulligans, land drops, mana, when the commander lands and when combos and kills happen.</p>
			<span class="go">Open goldfish</span>
		</Panel>
	</li>
	<li>
		<Panel href="{base}/lab/matchups/">
			<h2 id="mu-h">Matchups</h2>
			<p>See which decks yours beats and which beat it, from the nightly Forge games, with the evidence behind each claim.</p>
			<span class="go">Open matchups</span>
		</Panel>
	</li>
	<li>
		<Panel href="{base}/lab/optimise/">
			<h2 id="op-h">Optimise</h2>
			<p>Try up to five swaps at a time. Forge plays your deck and each variant against the same opponents and says which is better, with the numbers.</p>
			<span class="go">Open optimise</span>
		</Panel>
	</li>
	<li>
		<Panel href="{base}/lab/table/">
			<h2 id="tb-h">Pod table</h2>
			<p>Play a real game with your group, or alone against bots. Turns, priority, the stack, combat and commander rules are enforced; anything else is resolved by hand.</p>
			<span class="go">Open the table</span>
		</Panel>
	</li>
	<li>
		<Panel href="{base}/lab/replay/">
			<h2 id="rp-h">Replay</h2>
			<p>Watch a nightly Forge game turn by turn, with life totals, boards and the game log. Open a game from the matchups page, or a replay file.</p>
			<span class="go">Open replay</span>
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
