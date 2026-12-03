<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Field from "$lib/components/Field.svelte";
import { COLOURS, type Filters, MV_BUCKETS, TYPES } from "./pipeline";

let { filters = $bindable(), sets, active }: { filters: Filters; sets: string[]; active: boolean } = $props();

const COLOUR_NAME: Record<string, string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  C: "Colourless",
};

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

let minRaw = $state<string | number>("");
let maxRaw = $state<string | number>("");
const num = (v: string | number): number | null => {
  if (v === "" || v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
$effect(() => {
  const lo = num(minRaw);
  const hi = num(maxRaw);
  if (lo !== filters.minEur || hi !== filters.maxEur) filters = { ...filters, minEur: lo, maxEur: hi };
});

const setOptions = $derived([
  { value: "", label: "Any set" },
  ...sets.map((s) => ({ value: s, label: s.toUpperCase() })),
]);
let setValue = $state<string | number>("");
$effect(() => {
  const s = String(setValue);
  if (s !== filters.set) filters = { ...filters, set: s };
});

const clear = () => {
  filters = { colours: [], types: [], mv: [], set: "", minEur: null, maxEur: null };
  minRaw = "";
  maxRaw = "";
  setValue = "";
};
</script>

<div class="filters" role="group" aria-label="Filters">
	<div class="group" role="group" aria-label="Colour identity">
		<span class="gl" aria-hidden="true">Colour identity</span>
		<div class="chips">
			{#each COLOURS as c (c)}
				<button
					type="button"
					class="fchip colour c-{c}"
					aria-pressed={filters.colours.includes(c)}
					aria-label={COLOUR_NAME[c]}
					title={COLOUR_NAME[c]}
					onclick={() => (filters = { ...filters, colours: toggle(filters.colours, c) })}
				>
					<i class="ms ms-{c.toLowerCase()} ms-cost" aria-hidden="true"></i>
				</button>
			{/each}
		</div>
	</div>
	<div class="group" role="group" aria-label="Mana value">
		<span class="gl" aria-hidden="true">Mana value</span>
		<div class="chips">
			{#each MV_BUCKETS as m (m)}
				<button
					type="button"
					class="fchip mv"
					aria-pressed={filters.mv.includes(m)}
					aria-label="Mana value {m === 7 ? '7 or more' : m}"
					onclick={() => (filters = { ...filters, mv: toggle(filters.mv, m) })}>{m === 7 ? '7+' : m}</button
				>
			{/each}
		</div>
	</div>
	<div class="group wide" role="group" aria-label="Card type">
		<span class="gl" aria-hidden="true">Type</span>
		<div class="chips">
			{#each TYPES as t (t)}
				<button
					type="button"
					class="fchip"
					aria-pressed={filters.types.includes(t)}
					onclick={() => (filters = { ...filters, types: toggle(filters.types, t) })}>{t}</button
				>
			{/each}
		</div>
	</div>
	<div class="row wide">
		<div class="set"><Field kind="select" label="Set" options={setOptions} bind:value={setValue} /></div>
		<div class="price"><Field kind="number" label="Min EUR" placeholder="0" bind:value={minRaw} /></div>
		<div class="price"><Field kind="number" label="Max EUR" placeholder="any" bind:value={maxRaw} /></div>
		<div class="clear">
			<Button variant="ghost" size="sm" disabled={!active} onclick={clear}>Clear filters</Button>
		</div>
	</div>
</div>

<style>
	.filters {
		display: grid;
		gap: var(--space-3);
	}
	.group {
		display: grid;
		gap: var(--space-2);
	}
	@media (min-width: 900px) {
		.filters {
			grid-template-columns: auto 1fr;
			column-gap: var(--space-6);
			justify-content: start;
		}
		.wide {
			grid-column: 1 / -1;
		}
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
	}
	.fchip {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 2.25rem;
		min-width: 2.25rem;
		padding: 0.25rem 0.8rem;
		border-radius: var(--radius-pill);
		font: inherit;
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		cursor: pointer;
	}
	.fchip:hover {
		background: var(--surface-3);
	}
	.fchip[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-ink);
		border-color: var(--accent);
	}
	:global([data-theme='light']) .fchip[aria-pressed='true'] {
		color: #fff;
	}
	.fchip:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.colour,
	.mv {
		padding: 0.25rem;
	}
	.colour i {
		font-size: 1.25rem;
	}
	.row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		align-items: end;
	}
	.set {
		grid-column: 1 / -1;
	}
	.clear {
		grid-column: 1 / -1;
		justify-self: start;
	}
	@media (min-width: 640px) {
		.row {
			grid-template-columns: minmax(8rem, 12rem) 7rem 7rem auto;
		}
		.set,
		.clear {
			grid-column: auto;
		}
	}
</style>
