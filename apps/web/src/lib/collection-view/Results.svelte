<script lang="ts">
import Card from "$lib/components/Card.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import SetSymbol from "$lib/components/SetSymbol.svelte";
import { formatEur, pipsOf, type Row } from "./pipeline";
import { gridLayout, windowRange } from "./virtual";

let { rows, mode, onopen }: { rows: readonly Row[]; mode: "grid" | "list"; onopen: (row: Row) => void } =
  $props();

const GAP = 14;
const MIN_CARD = 150;
const LIST_ROW = 56;
// Render a little beyond the viewport so fast scrolling never shows blanks.
const MARGIN = 300;

let box: HTMLDivElement | undefined = $state();
let width = $state(0);
let top = $state(-10_000);
let viewport = $state(900);

const grid = $derived(gridLayout(width || 320, MIN_CARD, GAP));
const perRow = $derived(mode === "grid" ? grid.cols : 1);
const rowHeight = $derived(mode === "grid" ? grid.rowHeight : LIST_ROW);
const win = $derived(
  windowRange({ count: rows.length, perRow, rowHeight, top: top - MARGIN, viewport: viewport + 2 * MARGIN }),
);
const visible = $derived(rows.slice(win.start, win.end));

let frame = 0;
const measure = () => {
  frame = 0;
  if (!box) return;
  top = -box.getBoundingClientRect().top;
  viewport = window.innerHeight;
};
const schedule = () => {
  if (!frame) frame = requestAnimationFrame(measure);
};

$effect(() => {
  measure();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  return () => {
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    if (frame) cancelAnimationFrame(frame);
  };
});

// A new result set or layout can change the list height; re-measure after it renders.
$effect(() => {
  void rows;
  void mode;
  void width;
  schedule();
});

const pos = (i: number): string => {
  const idx = win.start + i;
  const r = Math.floor(idx / perRow);
  if (mode === "list") return `top:${r * rowHeight}px;height:${LIST_ROW - 6}px`;
  const c = idx % perRow;
  return `top:${r * rowHeight}px;left:${c * (grid.cardWidth + GAP)}px;width:${grid.cardWidth}px`;
};
</script>

<div
	bind:this={box}
	bind:clientWidth={width}
	class="box"
	class:list={mode === 'list'}
	style:height="{win.height}px"
	data-testid="results"
	data-mode={mode}
	data-rendered={visible.length}
	data-total={rows.length}
>
	{#each visible as row, i (row.key)}
		<button
			type="button"
			class="item"
			class:row={mode === 'list'}
			style={pos(i)}
			onclick={() => onopen(row)}
		>
			{#if mode === 'grid'}
				<Card
					name={row.card.name}
					type={row.card.type}
					colors={pipsOf(row.card.ci)}
					src={row.card.img || undefined}
					foil={row.foil}
					qty={row.qty}
					priceEur={row.price ?? undefined}
				/>
			{:else}
				<span class="name">
					<span class="n">{row.card.name}</span>
					{#if row.foil}<span class="foil">Foil</span>{/if}
				</span>
				<span class="cost"><ManaCost cost={row.card.mc} size="sm" /></span>
				<span class="type">{row.card.type}</span>
				<span class="set"><SetSymbol set={row.card.set} name={row.card.set.toUpperCase()} /></span>
				<span class="qty">×{row.qty}</span>
				<span class="price">{row.price === null ? '—' : formatEur(row.price)}</span>
			{/if}
		</button>
	{/each}
</div>

<style>
	.box {
		position: relative;
		width: 100%;
	}
	.item {
		position: absolute;
		padding: 0;
		margin: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		border-radius: 4.75% / 3.4%;
		transition: transform 0.15s ease;
	}
	.item:not(.row):hover {
		transform: translateY(-3px);
	}
	.item:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 3px;
	}
	.row {
		left: 0;
		right: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		grid-template-areas: "name cost qty price";
		align-items: center;
		gap: var(--space-3);
		padding: 0 var(--space-3);
		border-radius: var(--radius-sm);
		background: var(--surface);
		border: 1px solid var(--line);
	}
	.row:hover {
		background: var(--surface-2);
		border-color: var(--line-strong);
	}
	.name {
		grid-area: name;
		display: flex;
		gap: var(--space-2);
		align-items: center;
		min-width: 0;
		font-weight: 600;
	}
	.n {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.foil {
		font-size: var(--text-xs);
		color: var(--accent-strong);
		border: 1px solid var(--accent);
		border-radius: var(--radius-pill);
		padding: 0 0.4rem;
	}
	.cost {
		grid-area: cost;
		display: none;
	}
	.type,
	.set {
		display: none;
	}
	.qty {
		grid-area: qty;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.price {
		grid-area: price;
		min-width: 4.5rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: var(--accent-strong);
		font-weight: 600;
	}
	@media (min-width: 640px) {
		.row {
			grid-template-columns: minmax(0, 1.4fr) minmax(4rem, auto) minmax(0, 1.2fr) 2rem 2.5rem 5rem;
			grid-template-areas: "name cost type set qty price";
		}
		.cost,
		.type,
		.set {
			display: block;
		}
		.type {
			color: var(--muted);
			font-size: var(--text-sm);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			grid-area: type;
		}
		.set {
			grid-area: set;
			text-align: center;
		}
	}
</style>
