<script lang="ts">
import { onMount } from "svelte";
import { base } from "$app/paths";
import { CollectionStore, type OwnedCard } from "$lib/collection/store";
import Banner from "$lib/components/Banner.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import Detail from "./Detail.svelte";
import Filters from "./Filters.svelte";
import {
  applyView,
  formatEur,
  joinRows,
  noFilters,
  type Row,
  type SortDir,
  type SortKey,
  setsOf,
  totalsOf,
} from "./pipeline";
import Results from "./Results.svelte";

let owned = $state.raw<OwnedCard[] | null>(null);
let failed = $state<string | null>(null);

let showFilters = $state(false);

onMount(() => {
  const store = new CollectionStore();
  store
    .all()
    .then((rows) => {
      owned = rows;
    })
    .catch((e: unknown) => {
      failed = e instanceof Error ? e.message : String(e);
    })
    .finally(() => store.close());
});

const joined = $derived(owned ? joinRows(owned, cardData.cards, cardData.prints) : null);
const all = $derived(joined?.rows ?? []);
const sets = $derived(setsOf(all));
const allTotals = $derived(totalsOf(all));

let filters = $state(noFilters());
let query = $state("");
let applied = $state("");
let sort = $state<SortKey>("name");
let dir = $state<SortDir>("asc");
let mode = $state<"grid" | "list">("grid");
let selected = $state.raw<Row | null>(null);
let detailOpen = $state(false);

// Debounce typing so a 10k-card search does not run on every keystroke.
$effect(() => {
  const q = query;
  const t = setTimeout(() => (applied = q), 120);
  return () => clearTimeout(t);
});

const result = $derived(applyView(all, { filters, query: applied, sort, dir }));
const shown = $derived(totalsOf(result.rows));
const filtersActive = $derived(
  filters.colours.length > 0 ||
    filters.types.length > 0 ||
    filters.mv.length > 0 ||
    filters.set !== "" ||
    filters.minEur !== null ||
    filters.maxEur !== null,
);
const filtering = $derived(applied.trim() !== "" || filtersActive);

const sortOptions = [
  { value: "name", label: "Name" },
  { value: "mv", label: "Mana value" },
  { value: "price", label: "Price" },
  { value: "rank", label: "EDHREC rank" },
];

const open = (row: Row) => {
  selected = row;
  detailOpen = true;
};
</script>

{#if failed}
	<Banner tone="error" title="Your collection did not load">{failed}</Banner>
{:else if owned === null}
	<div class="skeleton" data-testid="collection-loading" role="status" aria-label="Loading your collection">
		<Skeleton height="5rem" radius="var(--radius-lg)" />
		<Skeleton height="3rem" />
		<Skeleton height="12rem" />
	</div>
{:else if all.length === 0}
	<EmptyState
		title="No cards yet"
		line={owned.length > 0
			? 'None of your saved cards are in the current card data. Try importing again.'
			: 'Import a CSV or paste a list from ManaBox, Moxfield or Archidekt. It stays in this browser.'}
		core="land"
		soon={false}
		cta={{ href: `${base}/collection/import/`, label: 'Import cards' }}
	/>
{:else}
	<Panel as="section" aria-label="Collection summary" padded={false}>
		<div class="stats" data-testid="summary">
			<div data-testid="stat-cards">
				<Stat
					label="Cards"
					value={shown.cards.toLocaleString('en-IE')}
					hint={filtering ? `of ${allTotals.cards.toLocaleString('en-IE')} owned` : `${shown.unique.toLocaleString('en-IE')} unique`}
				/>
			</div>
			<div data-testid="stat-value">
				<Stat
					label="Value"
					value={formatEur(shown.eur)}
					hint={filtering ? `of ${formatEur(allTotals.eur)} in total` : 'Cheapest EUR price'}
				/>
			</div>
			<div class="showing" data-testid="stat-lines">
				<Stat label="Showing" value={shown.lines.toLocaleString('en-IE')} hint="lines" />
			</div>
		</div>
	</Panel>

	{#if joined && joined.unknown > 0}
		<Banner tone="warn" title="Some cards are missing from the card data">
			{joined.unknown} saved {joined.unknown === 1 ? 'line is' : 'lines are'} not shown. They may be new releases; the data refreshes nightly.
		</Banner>
	{/if}

	<Panel as="section" aria-label="Collection tools">
		<div class="tools">
			<input
				class="ctl search"
				type="search"
				aria-label="Search"
				aria-describedby="search-hint"
				placeholder="Search: t:creature c:g o:draw"
				bind:value={query}
			/>
			<select class="ctl sortsel" aria-label="Sort by" bind:value={sort}>
				{#each sortOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
			</select>
			<button type="button" class="ctl icon" onclick={() => (dir = dir === 'asc' ? 'desc' : 'asc')}>
				{dir === 'asc' ? 'Ascending' : 'Descending'}
			</button>
			<div class="modes" role="group" aria-label="View">
				<button type="button" class="seg" aria-pressed={mode === 'grid'} onclick={() => (mode = 'grid')}>Grid</button>
				<button type="button" class="seg" aria-pressed={mode === 'list'} onclick={() => (mode = 'list')}>List</button>
			</div>
			<button
				type="button"
				class="toggle"
				aria-expanded={showFilters}
				aria-controls="filters"
				onclick={() => (showFilters = !showFilters)}
			>
				Filters{#if filtersActive}<span class="dot" aria-label="active"></span>{/if}
			</button>
		</div>
		{#if result.warnings.length}
			<p class="warn" role="status" data-testid="search-warnings">{result.warnings.join(" ")}</p>
		{/if}
		<div id="filters" hidden={!showFilters}>
			<p id="search-hint" class="hint">Search uses Scryfall syntax: name, t:, c:, id:, mv:, o:, set:, eur:, is:</p>
			<Filters bind:filters {sets} active={filtersActive} />
		</div>
	</Panel>

	{#if result.rows.length === 0}
		<div data-testid="no-matches">
			<Banner tone="info" title="No cards match">Loosen a filter or change the search.</Banner>
		</div>
	{:else}
		<Results rows={result.rows} {mode} onopen={open} />
	{/if}

	<Detail row={selected} bind:open={detailOpen} />
{/if}

<style>
	.skeleton,
	.stats {
		display: grid;
		gap: var(--space-4);
	}
	.stats {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.ctl {
		font: inherit;
		font-size: var(--text-sm);
		min-height: 2.5rem;
		padding: 0 var(--space-3);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
	}
	.ctl:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.search {
		flex: 1 1 100%;
	}
	.sortsel {
		flex: 1 1 8rem;
	}
	.icon {
		cursor: pointer;
		font-weight: 600;
	}
	.hint {
		margin: var(--space-3) 0 var(--space-2);
		font-size: var(--text-xs);
		color: var(--muted);
	}
	@media (min-width: 900px) {
		.search {
			flex: 1 1 18rem;
		}
		.sortsel {
			flex: 0 0 10rem;
		}
	}
	.warn {
		margin: var(--space-2) 0 0;
		font-size: var(--text-sm);
		color: var(--warn);
	}
	.toggle {
		font: inherit;
		font-size: var(--text-sm);
		font-weight: 600;
		min-height: 2.5rem;
		padding: 0 var(--space-4);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-pill);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.toggle[aria-expanded="true"] {
		background: var(--surface-3);
	}
	.toggle:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 999px;
		background: var(--accent);
	}
	.modes {
		display: inline-flex;
		justify-self: start;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-pill);
		overflow: hidden;
	}
	.seg {
		font: inherit;
		font-size: var(--text-sm);
		font-weight: 600;
		min-height: 2.5rem;
		padding: 0 var(--space-4);
		color: var(--text);
		background: var(--surface-2);
		border: 0;
		cursor: pointer;
	}
	.seg[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-ink);
	}
	:global([data-theme='light']) .seg[aria-pressed='true'] {
		color: #fff;
	}
	.seg:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
	}
	.stats {
		padding: var(--space-3) var(--space-4);
		gap: var(--space-3);
	}
	.stats :global(.hint) {
		display: none;
	}
	.showing {
		display: none;
	}
	@media (min-width: 560px) {
		.stats {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.stats {
			padding: var(--space-4) var(--space-5);
		}
		.stats :global(.hint) {
			display: block;
		}
		.showing {
			display: block;
		}
	}
	:global(section.panel),
	.skeleton {
		margin-bottom: var(--space-4);
	}
</style>
