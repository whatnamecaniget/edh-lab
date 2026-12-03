<script lang="ts">
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import Panel from "$lib/components/Panel.svelte";
import SetSymbol from "$lib/components/SetSymbol.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import Stat from "$lib/components/Stat.svelte";

let dialogOpen = $state(false);
let name = $state("");
let sort = $state("price");
let owned = $state(true);
let notes = $state("");

const swatches = [
  ["--bg", "Background"],
  ["--surface", "Surface"],
  ["--surface-3", "Surface 3"],
  ["--accent", "Accent"],
  ["--info", "Info"],
  ["--warn", "Warn"],
  ["--danger", "Danger"],
  ["--success", "Success"],
] as const;
</script>

<svelte:head><title>Kit | EDH Lab</title></svelte:head>

<h1 class="page-title">Component kit</h1>
<p class="page-lede">Every shared component in one place. Developer reference, not linked from the menu.</p>

<div class="stack">
	<section aria-labelledby="k-tokens">
		<h2 id="k-tokens">Colour tokens</h2>
		<ul class="swatches">
			{#each swatches as [v, label] (v)}
				<li><span class="sw" style:background="var({v})"></span>{label}</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="k-type">
		<h2 id="k-type">Type scale</h2>
		<Panel>
			<p class="t-hero">Display, hero size</p>
			<p class="t-xl">Heading, 1.5rem</p>
			<p class="t-base">Body text at one rem keeps the paragraph readable on every surface in both themes.</p>
			<p class="t-sm">Muted helper text, 0.9rem</p>
		</Panel>
	</section>

	<section aria-labelledby="k-cards">
		<h2 id="k-cards">Cards</h2>
		<div class="cards">
			<div class="c"><Card name="Sol Ring" type="Artifact" noImage qty={1} priceEur={1.5} /></div>
			<div class="c"><Card name="Atraxa, Praetors' Voice" type="Legendary Creature" colors={['w','u','b','g']} noImage foil qty={1} priceEur={12.4} /></div>
			<div class="c"><Card name="Krenko, Mob Boss" type="Legendary Creature" colors={['r']} noImage qty={3} /></div>
			<div class="c"><Card name="Muldrotha, the Gravetide" type="Legendary Creature" colors={['u','b','g']} priceEur={0.35} /></div>
		</div>
	</section>

	<section aria-labelledby="k-mana">
		<h2 id="k-mana">Mana cost and set symbols</h2>
		<Panel>
			<div class="row">
				<ManaCost cost={'{2}{W}{W}'} size="lg" />
				<ManaCost cost={'{X}{G/U}{G/U}'} size="lg" />
				<ManaCost cost={'{1}{B/P}'} size="lg" />
				<ManaCost cost="" />
			</div>
			<div class="row sets">
				<SetSymbol set="cmd" rarity="rare" name="Commander 2011" />
				<SetSymbol set="2x2" rarity="mythic" name="Double Masters 2022" />
				<SetSymbol set="mh2" rarity="uncommon" name="Modern Horizons 2" />
				<SetSymbol set="lea" rarity="common" name="Alpha" />
			</div>
		</Panel>
	</section>

	<section aria-labelledby="k-btn">
		<h2 id="k-btn">Buttons and chips</h2>
		<div class="row">
			<Button variant="primary">Import collection</Button>
			<Button>Browse commanders</Button>
			<Button variant="ghost">Cancel</Button>
			<Button variant="danger">Delete deck</Button>
			<Button size="sm">Small</Button>
			<Button disabled>Disabled</Button>
			<Button loading>Saving</Button>
		</div>
		<div class="row chips">
			<Chip>Owned</Chip>
			<Chip tone="accent">Foil</Chip>
			<Chip tone="info">Synced</Chip>
			<Chip tone="success">Legal</Chip>
			<Chip tone="warn">Over budget</Chip>
			<Chip tone="danger">Banned</Chip>
		</div>
	</section>

	<section aria-labelledby="k-stat">
		<h2 id="k-stat">Panel and stats</h2>
		<Panel>
			<div class="stats">
				<Stat label="Cards owned" value="4,218" hint="312 foil" />
				<Stat label="Buildable commanders" value="27" />
				<Stat label="Cheapest upgrade" value="€18.40" hint="to finish Edgar Markov" />
			</div>
		</Panel>
	</section>

	<section aria-labelledby="k-banner">
		<h2 id="k-banner">Banners</h2>
		<div class="stack tight">
			<Banner title="Prices are a day old">Cardmarket data refreshes every night.</Banner>
			<Banner tone="warn" title="Two cards are not in your collection">Add them or pick cheaper swaps.</Banner>
			<Banner tone="error" title="Import failed">Row 14 has no card name. Fix the file and import again.</Banner>
			<Banner tone="success">Collection saved on this device.</Banner>
		</div>
	</section>

	<section aria-labelledby="k-states">
		<h2 id="k-states">Loading and empty</h2>
		<div class="two">
			<Panel as="section" aria-busy="true" aria-label="Loading deck">
				<div class="stack tight">
					<Skeleton width="55%" height="1.4rem" />
					<Skeleton height="0.9rem" />
					<Skeleton width="80%" height="0.9rem" />
					<Skeleton height="6rem" radius="var(--radius-md)" />
				</div>
			</Panel>
			<Panel>
				<div class="empty-mini">
					<h3>No decks yet</h3>
					<p>Pick a commander to start your first deck.</p>
					<Button variant="primary" size="sm">Find commanders</Button>
				</div>
			</Panel>
		</div>
	</section>

	<section aria-labelledby="k-forms">
		<h2 id="k-forms">Form inputs</h2>
		<Panel>
			<div class="form">
				<Field label="Deck name" bind:value={name} placeholder="Edgar Markov tribal" hint="Shown in your deck list." />
				<Field label="Sort by" kind="select" bind:value={sort} options={[{ value: 'price', label: 'Price' }, { value: 'name', label: 'Name' }]} />
				<Field label="Budget in EUR" kind="number" value="50" error="Enter a number above 0." />
				<Field label="Notes" kind="textarea" bind:value={notes} rows={3} />
				<Field label="Only cards I own" kind="checkbox" bind:checked={owned} />
			</div>
		</Panel>
	</section>

	<section aria-labelledby="k-dialog">
		<h2 id="k-dialog">Dialog</h2>
		<Button onclick={() => (dialogOpen = true)}>Open dialog</Button>
		<Dialog bind:open={dialogOpen} title="Delete this deck?">
			This removes the deck from this device. Your collection is not changed.
			{#snippet actions()}
				<Button variant="ghost" onclick={() => (dialogOpen = false)}>Keep deck</Button>
				<Button variant="danger" onclick={() => (dialogOpen = false)}>Delete deck</Button>
			{/snippet}
		</Dialog>
	</section>
</div>

<style>
	h2 {
		margin: 0 0 var(--space-4);
		font-size: var(--text-lg);
		font-weight: 600;
	}
	h3 {
		margin: 0;
		font-size: var(--text-lg);
	}
	.stack {
		grid-template-columns: minmax(0, 1fr);
		display: grid;
		gap: var(--space-7);
	}
	.tight {
		gap: var(--space-3);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
	}
	.chips,
	.sets {
		margin-top: var(--space-4);
	}
	.sets {
		font-size: 1.8rem;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		gap: var(--space-3);
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: var(--text-sm);
	}
	.sw {
		display: block;
		height: 3rem;
		margin-bottom: 0.3rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--line-strong);
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: var(--space-5);
		max-width: 52rem;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: var(--space-5);
	}
	.two {
		display: grid;
		gap: var(--space-4);
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
	}
	.form {
		display: grid;
		gap: var(--space-4);
		max-width: 28rem;
	}
	.empty-mini {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
	}
	.empty-mini p {
		margin: 0;
		color: var(--muted);
	}
	.t-hero {
		margin: 0 0 0.5rem;
		font-family: var(--font-display);
		font-size: var(--text-hero);
		line-height: 1.1;
	}
	.t-xl {
		margin: 0 0 0.5rem;
		font-family: var(--font-display);
		font-size: var(--text-xl);
	}
	.t-base {
		margin: 0 0 0.5rem;
		max-width: 60ch;
	}
	.t-sm {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
</style>
