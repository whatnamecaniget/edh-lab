<script lang="ts">
import { type CompactCard, canBeCommander } from "@edh-lab/core";
import Chip from "$lib/components/Chip.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import { eur } from "./model";
import { partnerCandidates } from "./partners";

let {
  cards,
  owned,
  onpick,
  lead,
}: {
  cards: readonly CompactCard[];
  owned: ReadonlyMap<string, number>;
  onpick: (card: CompactCard) => void;
  /** When set, the picker lists the cards that can partner with this commander (CR 702.124) instead of every commander. */
  lead?: CompactCard;
} = $props();

let query = $state("");

/** Legal commanders, owned first, then by EDHREC popularity (lower rank = more played), then name. */
const pool = $derived(
  lead
    ? partnerCandidates(lead, cards, owned)
    : cards
        .filter((c) => c.leg.commander === "legal" && canBeCommander(c))
        .sort(
          (a, b) =>
            Number(owned.has(b.oid)) - Number(owned.has(a.oid)) ||
            (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY) ||
            a.name.localeCompare(b.name),
        ),
);
const q = $derived(query.trim().toLowerCase());
const shown = $derived(
  (q === ""
    ? lead
      ? pool
      : pool.filter((c) => owned.has(c.oid))
    : pool.filter((c) => c.name.toLowerCase().includes(q))
  ).slice(0, 8),
);
</script>

<div class="picker">
	<Field
		label={lead ? "Search partners" : "Search commanders"}
		kind="search"
		bind:value={query}
		placeholder={lead ? "Thrasios, Tymna" : "Atraxa, Krenko, Edgar Markov"}
		hint={q === '' ? (lead ? 'Showing cards that can pair with this commander, owned first.' : 'Showing commanders you own. Type to search all legal commanders.') : ''}
	/>
	{#if shown.length === 0}
		<p class="none" data-testid="picker-none">
			{lead ? 'No card matches that.' : q === '' ? 'No owned card can lead a deck yet. Search by name to pick one you would buy.' : 'No legal commander matches that.'}
		</p>
	{:else}
		<ul data-testid="picker-results">
			{#each shown as c (c.oid)}
				<li>
					<button type="button" onclick={() => onpick(c)}>
						<span class="nm"><span class="sr">{lead ? 'Pair with' : 'Build with'} </span>{c.name}</span>
						<ManaCost cost={c.mc} size="sm" />
						{#if owned.has(c.oid)}<Chip tone="success">Owned</Chip>{:else if c.eur !== null}<Chip>{eur(c.eur)}</Chip>{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.picker { display: grid; gap: var(--space-3); }
	ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
	button {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: var(--space-3);
		align-items: center;
		text-align: left;
		padding: 0.65rem 0.9rem;
		min-height: 2.75rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	button:hover { border-color: var(--accent); }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.nm { font-weight: 600; overflow-wrap: anywhere; }
	.none { margin: 0; color: var(--muted); font-size: var(--text-sm); }
</style>
