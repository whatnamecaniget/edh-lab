<script lang="ts">
import {
  type CompactCard,
  type RankedCommander,
  type OwnedCard as RankOwned,
  rankCommanders,
} from "@edh-lab/core";
import { onMount } from "svelte";
import { base } from "$app/paths";
import { CollectionStore } from "$lib/collection/store";
import { formatEur, pipsOf } from "$lib/collection-view/pipeline";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import Breakdown from "./Breakdown.svelte";
import { FeedError, type Feeds, loadFeeds } from "./feeds";
import { applyView, isFiltered, isPlayable, noView, type SortKey, uncoveredMessage } from "./view";

type Phase = "collection" | "feeds" | "ranking" | "ready" | "empty" | "missing" | "failed";

const PAGE = 48;
const COLOURS = [
  ["W", "White"],
  ["U", "Blue"],
  ["B", "Black"],
  ["R", "Red"],
  ["G", "Green"],
] as const;
const BUDGETS = [25, 50, 100, 250];
const SORTS: { value: SortKey; label: string }[] = [
  { value: "score", label: "Best match" },
  { value: "cheapest", label: "Cheapest to finish" },
  { value: "owned", label: "Most owned" },
];

let phase = $state<Phase>("collection");
let error = $state("");
let ranked = $state.raw<RankedCommander[]>([]);
let feeds: Feeds | null = null;
let owned: RankOwned[] = [];
/** Partner pairs (CR 702.124) ranked beside single commanders. */
let includePairs = $state(true);
let view = $state(noView());
let budget = $state("");
let shown = $state(PAGE);
let selected = $state.raw<RankedCommander | null>(null);
let detailOpen = $state(false);

const byOid = $derived(new Map<string, CompactCard>(cardData.cards.map((c) => [c.oid, c])));
const list = $derived(applyView(ranked, { ...view, maxBuyEur: budget === "" ? null : Number(budget) }));
const filtered = $derived(isFiltered({ ...view, maxBuyEur: budget === "" ? null : Number(budget) }));
const visible = $derived(list.slice(0, shown));

// Back to the first page whenever the filters change.
$effect(() => {
  void list;
  shown = PAGE;
});

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

const pairCards = (r: RankedCommander): (CompactCard | undefined)[] =>
  r.pair ? r.pair.map((p) => byOid.get(p.oid)) : [byOid.get(r.oid)];

async function rank(): Promise<void> {
  if (!feeds) return;
  const f = feeds;
  // Paint the loading state first; the ranker takes a few hundred milliseconds.
  await nextFrame();
  ranked = rankCommanders(owned, cardData.cards, f.edhrec, f.combos, f.roles, undefined, { includePairs });
}

async function togglePairs(): Promise<void> {
  includePairs = !includePairs;
  selected = null;
  detailOpen = false;
  await rank();
}

async function run(): Promise<void> {
  phase = "collection";
  error = "";
  const store = new CollectionStore();
  try {
    const sums = new Map<string, number>();
    for (const row of await store.all()) sums.set(row.oid, (sums.get(row.oid) ?? 0) + row.qty);
    owned = [...sums].map(([oid, qty]) => ({ oid, qty }));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    phase = "failed";
    return;
  } finally {
    store.close();
  }
  if (owned.length === 0) {
    phase = "empty";
    return;
  }
  phase = "feeds";
  try {
    feeds = await loadFeeds({ fetch: (i, init) => fetch(i, init), base });
    phase = "ranking";
    await rank();
    phase = "ready";
  } catch (e) {
    if (e instanceof FeedError && e.kind === "missing") {
      phase = "missing";
      return;
    }
    error = e instanceof Error ? e.message : String(e);
    phase = "failed";
  }
}

onMount(() => {
  void run();
});

const open = (r: RankedCommander) => {
  selected = r;
  detailOpen = true;
};
const toggleColour = (c: string) => {
  view = {
    ...view,
    colours: view.colours.includes(c) ? view.colours.filter((x) => x !== c) : [...view.colours, c],
  };
};
const clear = () => {
  view = { ...noView(), sort: view.sort };
  budget = "";
};
</script>

{#if phase === 'collection' || phase === 'feeds' || phase === 'ranking'}
	<div class="loading" role="status" aria-live="polite" data-testid="rank-loading">
		<p class="loadnote">{phase === 'ranking' ? 'Ranking commanders against your collection…' : 'Loading your collection and commander data…'}</p>
		<div class="skeleton-grid" aria-hidden="true">
			{#each [0, 1, 2, 3, 4, 5] as i (i)}<Skeleton height="17rem" radius="var(--radius-lg)" />{/each}
		</div>
	</div>
{:else if phase === 'empty'}
	<EmptyState
		title="Nothing to rank yet"
		line="Import your collection and you will see which commanders you can build today and what the rest would cost."
		core="creature"
		soon={false}
		cta={{ href: `${base}/collection/import/`, label: 'Import cards' }}
	/>
{:else if phase === 'missing'}
	<div data-testid="no-edhrec">
		<EmptyState
			title="No EDHREC data yet"
			line="Commanders are ranked with the weekly EDHREC data, which has not been published yet. Check back after the next weekly update."
			core="creature"
			soon={false}
			cta={{ href: `${base}/collection/`, label: 'Browse your collection' }}
		/>
	</div>
{:else if phase === 'failed'}
	<div data-testid="rank-error">
		<Panel as="section">
			<Banner tone="error" title="Commanders did not load">{error}</Banner>
			<div class="retry"><Button variant="primary" onclick={() => run()}>Try again</Button></div>
		</Panel>
	</div>
{:else}
	<Panel as="section" aria-label="Commander filters">
		<div class="tools">
			<input
				class="ctl search"
				type="search"
				aria-label="Search commanders"
				placeholder="Search by name"
				bind:value={view.query}
			/>
			<select class="ctl" aria-label="Sort by" bind:value={view.sort}>
				{#each SORTS as s (s.value)}<option value={s.value}>{s.label}</option>{/each}
			</select>
			<select class="ctl" aria-label="Budget to finish" bind:value={budget}>
				<option value="">Any budget</option>
				{#each BUDGETS as b (b)}<option value={String(b)}>Up to €{b}</option>{/each}
			</select>
		</div>
		<div class="row2">
			<div class="group" role="group" aria-label="Colour identity">
				<span class="gl" aria-hidden="true">Colours</span>
				<div class="chips">
					{#each COLOURS as [c, name] (c)}
						<button
							type="button"
							class="fchip"
							aria-pressed={view.colours.includes(c)}
							aria-label={name}
							title={name}
							onclick={() => toggleColour(c)}
						>
							<i class="ms ms-{c.toLowerCase()} ms-cost" aria-hidden="true"></i>
						</button>
					{/each}
				</div>
			</div>
			<div class="chips toggles" role="group" aria-label="Show only">
				<button type="button" class="tchip" aria-pressed={view.ownedOnly} onclick={() => (view = { ...view, ownedOnly: !view.ownedOnly })}>Commander owned</button>
				<button type="button" class="tchip" aria-pressed={view.playableOnly} onclick={() => (view = { ...view, playableOnly: !view.playableOnly })}>Playable now</button>
				<button type="button" class="tchip" aria-pressed={includePairs} onclick={togglePairs}>Include partner pairs</button>
				{#if filtered}<Button variant="ghost" size="sm" onclick={clear}>Clear filters</Button>{/if}
			</div>
		</div>
		<p class="count" role="status" data-testid="count">
			{#if filtered}Showing {list.length.toLocaleString('en-IE')} of {ranked.length.toLocaleString('en-IE')} commanders
			{:else}{ranked.length.toLocaleString('en-IE')} commanders ranked for your collection{/if}
		</p>
	</Panel>

	{#if ranked.length === 0}
		<Banner tone="info" title="No commanders to rank">None of the commanders in the EDHREC data match the current card data.</Banner>
	{:else if list.length === 0}
		<div data-testid="no-matches">
			<Banner tone="info" title="No commanders match">Loosen a filter, raise the budget or change the search.</Banner>
		</div>
	{:else}
		<ol class="grid" data-testid="commander-grid">
			{#each visible as r (r.oid)}
				{@const cs = pairCards(r)}
				<li class:wide={cs.length > 1}>
					<button type="button" class="tile" data-testid="commander-tile" onclick={() => open(r)}>
						<span class="rank" aria-label="Rank {r.rank}">{r.rank}</span>
						<span class="art" class:pairart={cs.length > 1}>
							{#each cs as c, i (c?.oid ?? i)}
								<Card name={c?.name ?? r.name} type={c?.type ?? 'Legendary Creature'} colors={pipsOf(c?.ci ?? r.colourIdentity)} src={c?.img || undefined} />
							{/each}
						</span>
						<span class="body">
							<span class="name">{r.name}</span>
							<span class="line">
								<span class="pips" aria-hidden="true">
									{#if r.colourIdentity === ''}<i class="ms ms-c ms-cost"></i>{/if}
									{#each pipsOf(r.colourIdentity) as p (p)}<i class="ms ms-{p} ms-cost"></i>{/each}
								</span>
								<span class="score" role="img" aria-label="Score {Math.round(r.score)} out of 100"><strong>{Math.round(r.score)}</strong></span>
							</span>
							<span class="cost">
								{#if r.breakdown.cost.buyEur === 0}Nothing to buy{:else}{formatEur(r.breakdown.cost.buyEur)} to finish{/if}
							</span>
							{#if r.breakdown.coverage?.uncovered}<span class="gap" data-testid="colour-gap">{uncoveredMessage(r.breakdown.coverage.uncovered)}</span>{/if}
							<span class="tags">
								{#if r.commander.owned}<Chip tone="success">Owned</Chip>{/if}
								{#if isPlayable(r)}<Chip tone="info">Playable</Chip>{/if}
								{#if r.breakdown.combos.completeCount > 0}<Chip tone="accent">{r.breakdown.combos.completeCount} {r.breakdown.combos.completeCount === 1 ? 'combo' : 'combos'}</Chip>{/if}
							</span>
						</span>
					</button>
				</li>
			{/each}
		</ol>
		{#if list.length > visible.length}
			<p class="more"><Button variant="secondary" onclick={() => (shown += PAGE)}>Show {Math.min(PAGE, list.length - visible.length)} more</Button></p>
		{/if}
	{/if}

	<Breakdown r={selected} cards={selected ? pairCards(selected) : []} bind:open={detailOpen} />
{/if}

<style>
	.loading {
		display: grid;
		gap: var(--space-4);
	}
	.loadnote {
		margin: 0;
		color: var(--muted);
	}
	.skeleton-grid,
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: var(--space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.retry {
		margin-top: var(--space-4);
	}
	:global(section.panel) {
		margin-bottom: var(--space-4);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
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
		flex: 1 1 9rem;
	}
	.search {
		flex: 1 1 100%;
	}
	@media (min-width: 760px) {
		.search {
			flex: 1 1 16rem;
		}
		.ctl:not(.search) {
			flex: 0 0 12rem;
		}
	}
	.ctl:focus-visible,
	.fchip:focus-visible,
	.tchip:focus-visible,
	.tile:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.row2 {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-5);
		align-items: center;
		margin-top: var(--space-3);
	}
	.group {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.gl {
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--muted);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.fchip {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		padding: 0;
		border-radius: var(--radius-pill);
		border: 1px solid var(--line-strong);
		background: var(--surface-2);
		cursor: pointer;
		opacity: 0.8;
	}
	.fchip[aria-pressed='true'] {
		opacity: 1;
		border-color: var(--accent);
		background: var(--surface-3);
		box-shadow: 0 0 0 2px var(--accent);
	}
	.fchip .ms {
		font-size: 1.35rem;
	}
	.tchip {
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
	}
	.tchip[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-ink);
		border-color: var(--accent);
	}
	:global([data-theme='light']) .tchip[aria-pressed='true'] {
		color: #fff;
	}
	.count {
		margin: var(--space-3) 0 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		width: 100%;
		height: 100%;
		padding: var(--space-3);
		font: inherit;
		text-align: left;
		color: var(--text);
		background: linear-gradient(180deg, var(--panel-top), var(--surface));
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow);
		cursor: pointer;
		transition: border-color 0.2s, transform 0.2s;
	}
	.tile:hover {
		border-color: var(--accent);
		transform: translateY(-2px);
	}
	.rank {
		position: absolute;
		z-index: 3;
		top: calc(var(--space-3) - 0.4rem);
		left: calc(var(--space-3) - 0.4rem);
		min-width: 1.9rem;
		padding: 0.2rem 0.5rem;
		text-align: center;
		font-weight: 700;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		color: var(--accent-ink);
		background: linear-gradient(180deg, var(--gold-top), var(--gold-bottom));
		border: 1px solid rgb(0 0 0 / 0.35);
		border-radius: var(--radius-pill);
	}
	.grid > li.wide {
		grid-column: span 2;
	}
	.art {
		display: block;
	}
	.art.pairart {
		display: flex;
		gap: var(--space-1);
	}
	.art.pairart > :global(*) {
		flex: 1 1 0;
		min-width: 0;
	}
	.body {
		display: grid;
		gap: var(--space-2);
		align-content: start;
		flex: 1;
	}
	.name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--text-base);
		line-height: 1.2;
		overflow-wrap: anywhere;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-2);
	}
	.pips {
		display: inline-flex;
		gap: 0.2rem;
	}
	.pips .ms {
		font-size: 1rem;
	}
	.score {
		margin-left: auto;
		display: inline-flex;
		align-items: baseline;
		gap: 0.1rem;
		font-variant-numeric: tabular-nums;
	}
	.score strong {
		font-family: var(--font-display);
		font-size: var(--text-xl);
		font-weight: 650;
		line-height: 1;
		color: var(--accent-strong);
	}
	:global([data-theme='light']) .score strong {
		color: var(--accent);
	}
	.cost {
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.gap {
		font-size: var(--text-sm);
		color: var(--warn);
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		align-content: start;
	}
	.more {
		display: flex;
		justify-content: center;
		margin: var(--space-5) 0 0;
	}
</style>
