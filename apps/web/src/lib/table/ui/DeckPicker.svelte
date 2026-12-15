<script lang="ts">
import type { CardIndex, CompactCard } from "@edh-lab/core";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import type { SavedDeck } from "$lib/deckbuild/store";
import type { DeckOffer } from "../session/game";
import { pastedOffer, previewDeck, savedDeckOffer } from "./decks";

type Props = {
  /** Unique within the page (two pickers: yours and the bot's). */
  id: string;
  saved: SavedDeck[];
  cards: ReadonlyMap<string, CompactCard>;
  index: CardIndex | null;
  action: string;
  busy?: boolean;
  onoffer: (offer: DeckOffer) => void;
};
let { id, saved, cards, index, action, busy = false, onoffer }: Props = $props();

const PASTE = "paste";
let source = $state(PASTE);
let name = $state("");
let text = $state("");
let pick = $state("");
$effect(() => {
  // Default to the newest saved deck once the list arrives.
  if (source === PASTE && saved.length && text === "") source = saved[0]?.id ?? PASTE;
});

const chosen = $derived(saved.find((d) => d.id === source));
const offer = $derived<DeckOffer | null>(
  chosen ? savedDeckOffer(chosen, cards) : text.trim() ? pastedOffer(name, text, pick) : null,
);
const preview = $derived(offer && index ? previewDeck(offer, index) : null);
const candidates = $derived(preview?.check.candidates ?? []);
const STATUS = { legal: "Legal", illegal: "Not legal", "needs-commander": "Needs a commander" } as const;
const TONE = { legal: "success", illegal: "warn", "needs-commander": "danger" } as const;
</script>

<div class="picker">
	<label for="{id}-src">Deck</label>
	<select id="{id}-src" bind:value={source}>
		{#each saved as d (d.id)}<option value={d.id}>{d.name || "Untitled deck"}</option>{/each}
		<option value={PASTE}>Paste a decklist</option>
	</select>
	{#if source === PASTE}
		<label for="{id}-name">Deck name (optional)</label>
		<input id="{id}-name" bind:value={name} maxlength="80" autocomplete="off" />
		<label for="{id}-text">Decklist</label>
		<textarea id="{id}-text" rows="5" bind:value={text} placeholder={"Commander\n1 Meren of Clan Nel Toth\n\nDeck\n1 Sol Ring\n…"} spellcheck="false"></textarea>
	{/if}
	{#if preview}
		<p class="verdict" data-testid="{id}-verdict">
			<Chip tone={TONE[preview.status]}>{STATUS[preview.status]}</Chip>
			{#if preview.estimate}<Chip tone="accent">Bracket {preview.estimate.bracket}: {preview.estimate.name}</Chip>{/if}
			<span>{preview.check.commanders.map((c) => c.name).join(" and ")}</span>
		</p>
		{#if preview.status === "illegal" && preview.check.validation}
			<ul class="issues">
				{#each preview.check.validation.errors.slice(0, 3) as issue, i (i)}<li>{issue.message}</li>{/each}
			</ul>
		{/if}
		{#if preview.check.unmatched.length}<p class="hint">Not found in the card data: {preview.check.unmatched.slice(0, 4).map((u) => u.name).join(", ")}{preview.check.unmatched.length > 4 ? ` and ${preview.check.unmatched.length - 4} more` : ""}.</p>{/if}
		{#if preview.status === "needs-commander" && candidates.length && source === PASTE}
			<label for="{id}-pick">Commander</label>
			<select id="{id}-pick" bind:value={pick}>
				<option value="">Choose a commander</option>
				{#each candidates as c (c.oid)}<option value={c.oid}>{c.name}</option>{/each}
			</select>
		{/if}
	{/if}
	<Button variant="primary" disabled={!offer || busy || preview?.status === "needs-commander"} onclick={() => offer && onoffer(offer)}>{action}</Button>
</div>

<style>
	.picker {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		justify-items: start;
	}
	label {
		font-weight: 600;
		font-size: var(--text-sm);
	}
	select,
	input,
	textarea {
		justify-self: stretch;
		min-width: 0;
		min-height: 2.6rem;
		padding: 0.45rem 0.8rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	textarea {
		font-size: var(--text-sm);
		resize: vertical;
	}
	.verdict {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-sm);
	}
	.issues,
	.hint {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.issues {
		padding-left: 1.1rem;
	}
</style>
