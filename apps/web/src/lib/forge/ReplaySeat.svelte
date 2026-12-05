<script lang="ts">
import Chip from "$lib/components/Chip.svelte";
import Panel from "$lib/components/Panel.svelte";
import Stat from "$lib/components/Stat.svelte";
import { groupNames, type SeatStatus } from "./replay";

let {
  index,
  deck,
  commanders,
  art,
  life,
  graveyard,
  exile,
  casts,
  battlefield,
  status,
  acting,
}: {
  index: number;
  deck: string;
  commanders: string[];
  /** Commander image from the card data (Scryfall CDN, unaltered); a letter stands in when absent or broken. */
  art: string | undefined;
  life: number;
  graveyard: number;
  exile: number;
  casts: number;
  battlefield: string[];
  status: SeatStatus;
  /** This seat is the one the current frame is about. */
  acting: boolean;
} = $props();

let failedUrl = $state("");
const showArt = $derived(!!art && failedUrl !== art);
const permanents = $derived(groupNames(battlefield));
const heading = $derived(`Seat ${index + 1}: ${deck}`);
</script>

<Panel as="article" class="seat {status}{acting ? ' acting' : ''}" aria-label={heading} data-testid="seat-{index}" data-status={status}>
	<div class="top">
		<span class="art" aria-hidden="true" data-testid="seat-art-{index}">
			{#if art && showArt}
				<img src={art} alt="" loading="lazy" onerror={() => (failedUrl = art)} />
			{:else}
				<span class="ph">{(commanders[0] ?? deck).slice(0, 1)}</span>
			{/if}
		</span>
		<div class="who">
			<h3>{deck}</h3>
			<p class="cmd">{commanders.length > 0 ? commanders.join(" and ") : "No commander"}</p>
		</div>
		<span class="tags">
			{#if status === "winner"}<Chip tone="success">Winner</Chip>{/if}
			{#if status === "out"}<Chip tone="danger">Out</Chip>{/if}
			{#if acting && status === "playing"}<Chip tone="accent">Acting</Chip>{/if}
		</span>
	</div>
	<div class="nums">
		<Stat label="Life" value={String(life)} />
		<Stat label="Graveyard" value={String(graveyard)} />
		<Stat label="Exiled" value={String(exile)} />
		<Stat label="Commander casts" value={String(casts)} />
	</div>
	<div class="bf">
		<h4>Battlefield ({battlefield.length})</h4>
		{#if permanents.length === 0}
			<p class="none">{status === "out" ? "Cleared when the player lost." : "Nothing yet."}</p>
		{:else}
			<ul>
				{#each permanents as p (p.name)}
					<li>{p.name}{#if p.count > 1}{" "}<span class="n">×{p.count}</span>{/if}</li>
				{/each}
			</ul>
		{/if}
	</div>
</Panel>

<style>
	:global(.seat) { display: grid; gap: var(--space-3); align-content: start; min-width: 0; }
	:global(.seat.acting) { border-color: var(--accent); }
	:global(.seat.winner) { border-color: var(--success); }
	:global(.seat.out) { opacity: 0.8; }
	.top { display: flex; gap: var(--space-3); align-items: flex-start; }
	.art { flex: none; width: 3.5rem; height: 3.5rem; border-radius: var(--radius-md); overflow: hidden; background: var(--surface-3); border: 1px solid var(--line-strong); display: grid; place-items: center; }
	.art img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; transform: scale(1.9); transform-origin: 50% 24%; }
	.ph { font-family: var(--font-display); font-weight: 600; font-size: var(--text-lg); color: var(--muted); }
	.who { min-width: 0; flex: 1; }
	h3 { margin: 0; font-size: var(--text-base); font-weight: 650; overflow-wrap: anywhere; }
	.cmd { margin: 0.1rem 0 0; font-size: var(--text-sm); color: var(--muted); overflow-wrap: anywhere; }
	.tags { display: flex; flex-direction: column; align-items: flex-end; gap: 0.3rem; }
	.nums { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); align-items: end; }
	.bf h4 { margin: 0 0 var(--space-2); font-size: var(--text-sm); font-weight: 600; color: var(--muted); }
	.none { margin: 0; font-size: var(--text-sm); color: var(--muted); }
	ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.35rem; }
	li { padding: 0.15rem 0.55rem; font-size: var(--text-xs); border-radius: var(--radius-pill); background: var(--surface-3); border: 1px solid var(--line); overflow-wrap: anywhere; }
	.n { font-weight: 700; font-variant-numeric: tabular-nums; }
	@media (min-width: 1100px) { .nums { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
