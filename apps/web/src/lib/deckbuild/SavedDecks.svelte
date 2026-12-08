<script lang="ts">
import type { CompactCard } from "@edh-lab/core";
import { tick } from "svelte";
import { base } from "$app/paths";
import { pipsOf } from "$lib/collection-view/pipeline";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import { buildHref, cardCount } from "./library";
import { eur } from "./model";
import type { SavedDeck } from "./store";

/** The decks saved on this device: open, rename and delete (after a confirm). The parent owns the store. */
let {
  decks,
  cardMap,
  openId = null,
  onopen,
  onrename,
  ondelete,
}: {
  decks: readonly SavedDeck[];
  cardMap: ReadonlyMap<string, CompactCard>;
  /** The deck already on screen, if any. */
  openId?: string | null;
  /** Opens in place. Without it, Open is a link to the builder. */
  onopen?: (deck: SavedDeck) => void;
  onrename: (id: string, name: string) => Promise<void>;
  ondelete: (id: string) => Promise<void>;
} = $props();

let renaming = $state.raw<SavedDeck | null>(null);
let newName = $state("");
let deleting = $state.raw<SavedDeck | null>(null);
let root = $state<HTMLElement>();

const leadersOf = (d: SavedDeck): CompactCard[] =>
  [d.commander, d.partner].flatMap((oid) => {
    const c = oid ? cardMap.get(oid) : undefined;
    return c ? [c] : [];
  });
const fmtDate = (t: number): string =>
  new Date(t).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" });

const askRename = (d: SavedDeck): void => {
  newName = d.name;
  renaming = d;
};
const confirmRename = async (e: SubmitEvent): Promise<void> => {
  e.preventDefault();
  const d = renaming;
  if (!d || !newName.trim()) return;
  renaming = null;
  await onrename(d.id, newName.trim());
};
const confirmDelete = async (): Promise<void> => {
  const d = deleting;
  if (!d) return;
  deleting = null;
  await ondelete(d.id);
  // The button that opened the dialog is gone with the row; keep keyboard focus in the list.
  await tick();
  root?.focus();
};
</script>

<div class="library" bind:this={root} tabindex="-1">
	{#if decks.length === 0}
		<div class="no-decks" data-testid="saved-empty">
			<span class="slot" aria-hidden="true"></span>
			<div>
				<p class="sname">No saved decks yet</p>
				<p class="muted">Build a deck and save it, and it shows up here. Decks stay on this device.</p>
			</div>
		</div>
	{:else}
		<ul>
			{#each decks as d (d.id)}
				{@const leaders = leadersOf(d)}
				<li data-testid="saved-deck">
					<div class="art" class:pair={!!d.partner} aria-hidden="true">
						{#each leaders as c (c.oid)}
							<Card name={c.name} type={c.type} colors={pipsOf(c.ci)} src={c.img || undefined} />
						{:else}
							<span class="slot"></span>
						{/each}
					</div>
					<div class="text">
						<h3 class="sname">{d.name}</h3>
						<p class="who">{leaders.length ? leaders.map((c) => c.name).join(' + ') : 'Unknown commander'}</p>
						<p class="muted facts">
							{#each leaders as c (c.oid)}<ManaCost cost={c.mc} size="sm" />{/each}
							<span>{cardCount(d)} cards, saved {fmtDate(d.savedAt)}{d.budgetEur > 0 ? `, ${eur(d.budgetEur)} budget` : ''}</span>
						</p>
					</div>
					<div class="actions">
						{#if d.id === openId}
							<Chip tone="accent">Open now</Chip>
						{:else if onopen}
							<Button size="sm" onclick={() => onopen(d)}><span class="sr">Open {d.name}</span><span aria-hidden="true">Open</span></Button>
						{:else}
							<Button size="sm" href={buildHref(base, d.id)}><span class="sr">Open {d.name}</span><span aria-hidden="true">Open</span></Button>
						{/if}
						<Button size="sm" variant="ghost" onclick={() => askRename(d)}><span class="sr">Rename {d.name}</span><span aria-hidden="true">Rename</span></Button>
						<Button size="sm" variant="ghost" onclick={() => (deleting = d)}><span class="sr">Delete {d.name}</span><span aria-hidden="true">Delete</span></Button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<Dialog bind:open={() => renaming !== null, (v) => { if (!v) renaming = null; }} title="Rename deck">
	{#if renaming}
		<form onsubmit={confirmRename}>
			<Field label="New name" bind:value={newName} />
			<div class="dialog-actions">
				<Button variant="ghost" onclick={() => (renaming = null)}>Cancel</Button>
				<Button variant="primary" type="submit" disabled={!newName.trim()}>Save name</Button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={() => deleting !== null, (v) => { if (!v) deleting = null; }} title="Delete this deck?">
	{#if deleting}
		<p class="confirm"><strong>{deleting.name}</strong> is removed from this device. This cannot be undone.</p>
	{/if}
	{#snippet actions()}
		<Button variant="ghost" onclick={() => (deleting = null)}>Keep it</Button>
		<Button variant="danger" onclick={confirmDelete}>Delete deck</Button>
	{/snippet}
</Dialog>

<style>
	.library:focus:not(:focus-visible) { outline: none; }
	ul { list-style: none; margin: 0; padding: 0; display: grid; }
	li { display: grid; grid-template-columns: 5rem minmax(0, 1fr); grid-template-areas: 'art text' 'actions actions'; gap: var(--space-3) var(--space-4); align-items: center; padding: var(--space-4) 0; border-top: 1px solid var(--line); }
	li:last-child { padding-bottom: 0; }
	.art { grid-area: art; display: grid; }
	/* A partner pair shares the same column, one card stepped behind the other. */
	.art.pair > :global(*) { grid-area: 1 / 1; width: 78%; }
	.art.pair > :global(* + *) { justify-self: end; margin-top: 1.4rem; }
	.text { grid-area: text; display: grid; gap: 0.2rem; min-width: 0; }
	.sname { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 600; overflow-wrap: anywhere; }
	.who { margin: 0; font-size: var(--text-sm); overflow-wrap: anywhere; }
	.muted { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.facts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); }
	.actions { grid-area: actions; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
	.no-decks { display: grid; grid-template-columns: 5rem minmax(0, 1fr); gap: var(--space-4); align-items: center; }
	.slot { display: block; aspect-ratio: 488 / 680; border: 2px dashed var(--line-strong); border-radius: 4.75% / 3.4%; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	form { display: grid; gap: var(--space-4); color: var(--text); }
	.dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--space-3); }
	.confirm { margin: 0; overflow-wrap: anywhere; }
	.confirm strong { color: var(--text); }
	@media (min-width: 768px) {
		li { grid-template-columns: 5.5rem minmax(0, 1fr) auto; grid-template-areas: 'art text actions'; }
		.actions { justify-content: flex-end; }
	}
</style>
