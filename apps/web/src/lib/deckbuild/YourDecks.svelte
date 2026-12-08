<script lang="ts">
import { onMount } from "svelte";
import Banner from "$lib/components/Banner.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import SavedDecks from "./SavedDecks.svelte";
import { DeckStore, type SavedDeck } from "./store";

/** The "Your decks" section of the Decks page. Render inside DataGate: commander names come from card data. */
let saved = $state.raw<SavedDeck[] | null>(null);
let error = $state("");
let store: DeckStore | null = null;

const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));

/** Runs a store change, then re-reads the list. */
const apply = async (failed: string, change?: (s: DeckStore) => Promise<unknown>): Promise<void> => {
  if (!store) return;
  try {
    await change?.(store);
    saved = await store.all();
    error = "";
  } catch {
    error = failed;
  }
};

onMount(() => {
  store = new DeckStore();
  void apply("This browser would not open its local storage, so saved decks cannot be shown.");
  return () => store?.close();
});
</script>

<Panel as="section" aria-labelledby="yours-h" data-testid="saved-decks">
	<h2 id="yours-h">Your decks</h2>
	{#if error}<div class="err"><Banner tone="warn">{error}</Banner></div>{/if}
	{#if saved}
		<SavedDecks
			decks={saved}
			{cardMap}
			onrename={(id, name) => apply('Could not rename the deck.', (s) => s.rename(id, name))}
			ondelete={(id) => apply('Could not delete the deck.', (s) => s.remove(id))}
		/>
	{:else if !error}
		<div role="status" aria-label="Loading your decks"><Skeleton height="5rem" /></div>
	{/if}
</Panel>

<style>
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
	.err { margin-bottom: var(--space-3); }
</style>
