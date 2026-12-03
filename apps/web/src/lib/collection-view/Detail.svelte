<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import { formatEur, pipsOf, type Row } from "./pipeline";

let { row, open = $bindable(false) }: { row: Row | null; open?: boolean } = $props();

const FORMATS = ["commander", "modern", "legacy", "vintage", "pioneer", "standard", "pauper"] as const;
const tone = { legal: "success", banned: "danger", restricted: "warn", not_legal: "neutral" } as const;
const word = { legal: "Legal", banned: "Banned", restricted: "Restricted", not_legal: "Not legal" } as const;
const cap = (s: string) => s[0]?.toUpperCase() + s.slice(1);

const status = (f: string) => row?.card.leg[f] ?? "not_legal";
// Commander always; other formats only when they say something, the rest in one muted line.
const shown = $derived(FORMATS.filter((f) => f === "commander" || status(f) !== "not_legal"));
const hidden = $derived(FORMATS.filter((f) => !shown.includes(f)));
const paragraphs = $derived(row ? row.card.text.split("\n").filter((l) => l.trim() !== "") : []);
</script>

<Dialog bind:open title={row?.card.name ?? 'Card'}>
	{#if row}
		<div class="detail" data-testid="detail">
			<div class="art">
				<Card
					name={row.card.name}
					type={row.card.type}
					colors={pipsOf(row.card.ci)}
					src={row.card.img || undefined}
					foil={row.foil}
					priority
				/>
			</div>
			<div class="info">
				<p class="line">
					<ManaCost cost={row.card.mc} />
					<span class="mv">MV {row.card.mv}</span>
				</p>
				<p class="type">{row.card.type}</p>
				<div class="oracle">
					{#each paragraphs as p, i (i)}
						<p class={p === '//' ? 'sep' : ''}>{p}</p>
					{/each}
					{#if row.card.pow !== undefined}<p class="pt">{row.card.pow}/{row.card.tou}</p>{/if}
				</div>
				<dl class="facts">
					<div><dt>Owned</dt><dd data-testid="detail-qty">×{row.qty}{row.foil ? ' (foil)' : ''}</dd></div>
					<div><dt>Price each</dt><dd data-testid="detail-price">{row.price === null ? 'Unknown' : formatEur(row.price)}</dd></div>
					{#if row.price !== null}
						<div><dt>Line value</dt><dd>{formatEur(row.price * row.qty)}</dd></div>
					{/if}
					{#if row.card.rank !== undefined}<div><dt>EDHREC rank</dt><dd>#{row.card.rank}</dd></div>{/if}
				</dl>
				<h3>Legality</h3>
				<ul class="legal" data-testid="detail-legality">
					{#each shown as f (f)}
						<li><Chip tone={tone[status(f)]}>{cap(f)}: {word[status(f)]}</Chip></li>
					{/each}
					{#if row.card.gc}<li><Chip tone="warn">Game Changer</Chip></li>{/if}
				</ul>
				{#if hidden.length}<p class="muted" data-testid="detail-not-legal">Not legal in {hidden.map(cap).join(", ")}.</p>{/if}
			</div>
		</div>
	{/if}
	{#snippet actions()}
		<Button variant="primary" onclick={() => (open = false)}>Close</Button>
	{/snippet}
</Dialog>

<style>
	.detail {
		display: grid;
		gap: var(--space-4);
		color: var(--text);
	}
	.art {
		width: min(13rem, 60%);
		justify-self: center;
	}
	.info {
		display: grid;
		gap: var(--space-3);
		align-content: start;
	}
	.line {
		margin: 0;
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}
	.mv {
		color: var(--muted);
		font-size: var(--text-sm);
	}
	.type {
		margin: 0;
		font-weight: 600;
	}
	.oracle {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		border: 1px solid var(--line);
		font-size: var(--text-sm);
	}
	.oracle p {
		margin: 0;
	}
	.sep {
		color: var(--muted);
		text-align: center;
	}
	.pt {
		font-weight: 700;
		text-align: right;
	}
	.facts {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
	}
	.facts dt {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.facts dd {
		margin: 0;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	h3 {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
		font-weight: 600;
	}
	.muted {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.legal {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	@media (min-width: 560px) {
		.detail {
			grid-template-columns: 12rem minmax(0, 1fr);
		}
		.art {
			width: 100%;
		}
	}
</style>
