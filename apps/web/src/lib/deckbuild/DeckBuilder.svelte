<script lang="ts">
import { addCard, type BuiltDeck, type CompactCard, removeCard, swapCards } from "@edh-lab/core";
import { onMount } from "svelte";
import { base } from "$app/paths";
import { CollectionStore } from "$lib/collection/store";
import { pipsOf } from "$lib/collection-view/pipeline";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import CommanderPicker from "./CommanderPicker.svelte";
import DeckView from "./DeckView.svelte";
import { type BuildData, getBuildData } from "./data";
import { EXPORT_FORMATS, type ExportFormat, exportDeck, exportFileName } from "./export";
import { eur } from "./model";
import { canHavePartner, pairsWith } from "./partners";
import { type BuildInputs, generate, restoreDeck, toSavedPicks } from "./session";
import { DeckStore, newDeckId, type SavedDeck } from "./store";
import type { SwapSuggestion } from "./swaps";

let ready = $state(false);
let loadError = $state("");
let storeError = $state("");
let owned = $state.raw<ReadonlyMap<string, number>>(new Map());
let data = $state.raw<BuildData | null>(null);
let saved = $state.raw<SavedDeck[]>([]);
let store: DeckStore | null = null;

let commander = $state.raw<CompactCard | null>(null);
/** Second commander of a partner pair (CR 702.124), or null. */
let partner = $state.raw<CompactCard | null>(null);
let choosingPartner = $state(false);
let budget = $state(0);
let variety = $state("0");
let seed = $state(1);
let deck = $state.raw<BuiltDeck | null>(null);
let deckId = $state<string | null>(null);
let deckName = $state("");
let dirty = $state(false);
let notice = $state("");

let exportOpen = $state(false);
let format = $state<ExportFormat>("text");
let copied = $state(false);

const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));
const inputs = $derived.by((): BuildInputs | null =>
  data
    ? {
        cards: cardMap,
        owned: [...owned].map(([oid, qty]) => ({ oid, qty })),
        edhrec: data.edhrec,
        roles: data.roles,
      }
    : null,
);
const ownedCount = $derived(owned.size);
const leaders = $derived(commander ? (partner ? [commander, partner] : [commander]) : []);
const leaderNames = (a: CompactCard, b?: CompactCard | null): string =>
  b ? `${a.name} + ${b.name}` : a.name;
const shortName = (c: CompactCard): string => c.name.split(",")[0] ?? c.name;
const exportText = $derived(deck ? exportDeck(deck, format) : "");
const formatHint = $derived(EXPORT_FORMATS.find((f) => f.id === format)?.hint ?? "");

onMount(() => {
  void (async () => {
    try {
      const coll = new CollectionStore();
      const [rows, bd] = await Promise.all([
        coll.all().finally(() => coll.close()),
        getBuildData((i, init) => fetch(i, init), base),
      ]);
      const m = new Map<string, number>();
      for (const r of rows) m.set(r.oid, (m.get(r.oid) ?? 0) + r.qty);
      owned = m;
      data = bd;
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
      return;
    }
    try {
      store = new DeckStore();
      saved = await store.all();
    } catch {
      storeError =
        "This browser would not open its local storage, so decks will not be kept after you leave.";
    }
    const q = new URLSearchParams(location.search);
    const wanted = q.get("commander");
    const target = wanted ? cardMap.get(wanted) : undefined;
    if (target) {
      pick(target);
      const wantedPartner = q.get("partner");
      const second = wantedPartner ? cardMap.get(wantedPartner) : undefined;
      if (second && pairsWith(target, second)) partner = second;
      else if (wantedPartner)
        notice =
          "That partner cannot be paired with this commander, so the deck is built with one commander.";
      const keep = notice;
      build();
      notice = keep;
    } else if (saved[0]) {
      open(saved[0]);
    }
    ready = true;
  })();
  return () => store?.close();
});

const rename = (): void => {
  if (commander)
    deckName = `${[commander, partner]
      .filter(Boolean)
      .map((c) => shortName(c as CompactCard))
      .join(" + ")} deck`;
};

const pick = (c: CompactCard): void => {
  commander = c;
  partner = null;
  choosingPartner = false;
  deck = null;
  deckId = null;
  dirty = false;
  notice = "";
  rename();
};

const pickPartner = (c: CompactCard | null): void => {
  partner = c;
  choosingPartner = false;
  rename();
};

const build = (): void => {
  if (!commander || !inputs) return;
  deck = generate(leaders, { seed, variety: Number(variety), budgetEur: budget }, inputs);
  dirty = true;
  notice = "";
  if (deckId) void persist();
};

const reroll = (): void => {
  seed += 1;
  if (Number(variety) === 0) variety = "0.4";
  build();
};

const newDeck = (): void => {
  commander = null;
  partner = null;
  choosingPartner = false;
  deck = null;
  deckId = null;
  dirty = false;
  notice = "";
};

const open = (s: SavedDeck): void => {
  const inp = inputs;
  const c = cardMap.get(s.commander);
  const restored = inp ? restoreDeck(s, inp) : null;
  if (!c || !restored) {
    notice = `${s.name} uses cards that are no longer in the card data, so it could not be opened.`;
    return;
  }
  commander = c;
  partner = s.partner ? (cardMap.get(s.partner) ?? null) : null;
  choosingPartner = false;
  deck = restored;
  deckId = s.id;
  deckName = s.name;
  seed = s.seed;
  variety = String(s.variety);
  budget = s.budgetEur;
  dirty = false;
  notice = "";
};

const persist = async (): Promise<void> => {
  if (!deck || !commander || !store) return;
  const rec: SavedDeck = {
    id: deckId ?? newDeckId(),
    name: deckName.trim() || `${leaderNames(commander, partner)} deck`,
    commander: commander.oid,
    ...(partner ? { partner: partner.oid } : {}),
    seed,
    variety: Number(variety),
    budgetEur: budget,
    picks: toSavedPicks(deck),
    savedAt: Date.now(),
  };
  try {
    await store.put(rec);
    deckId = rec.id;
    saved = await store.all();
    dirty = false;
    storeError = "";
  } catch {
    storeError = "Could not save the deck on this device.";
  }
};

const removeSaved = async (id: string): Promise<void> => {
  try {
    await store?.remove(id);
    saved = await (store?.all() ?? Promise.resolve([]));
    if (deckId === id) deckId = null;
  } catch {
    storeError = "Could not delete the deck.";
  }
};

/** Edits go through the core editors; a deck that is already saved keeps up with them. */
const edit = (next: BuiltDeck): void => {
  deck = next;
  dirty = true;
  if (deckId) void persist();
};
const onremove = (oid: string): void => {
  if (deck) edit(removeCard(deck, oid));
};
const onadd = (c: CompactCard): void => {
  if (!deck || !data) return;
  const isOwned = owned.has(c.oid);
  edit(addCard(deck, c, data.roles, /^Basic\b/.test(c.type) ? {} : { source: isOwned ? "owned" : "buy" }));
};
const onswap = (s: SwapSuggestion): void => {
  if (!deck || !data) return;
  edit(swapCards(deck, s.out.card.oid, s.card, data.roles, { source: s.source, eur: s.eur }));
};

const copy = async (): Promise<void> => {
  try {
    await navigator.clipboard.writeText(exportText);
    copied = true;
  } catch {
    copied = false;
    notice = "Could not copy. Select the text and copy it by hand.";
  }
};
const download = (): void => {
  if (!deck) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([exportText], { type: "text/plain" }));
  a.download = exportFileName(deck, format);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const fmtDate = (t: number): string =>
  new Date(t).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
</script>

<div class="stack">
	{#if loadError}
		<div data-testid="build-error">
			<Banner tone="error" title="Could not load your data">{loadError}</Banner>
		</div>
	{:else if !ready}
		<section class="panel loading" role="status" aria-live="polite" data-testid="build-loading">
			<h2>Getting your collection ready</h2>
			<Skeleton height="1.2rem" width="60%" />
			<Skeleton height="1.2rem" width="40%" />
		</section>
	{:else}
		{#if data && (!data.hasEdhrec || !data.hasRoles)}
			<div data-testid="data-notice">
				<Banner tone="info" title="Some deck data is missing">
					{#if !data.hasEdhrec && !data.hasRoles}EDHREC and role data did not load, so picks use card popularity only and role targets are not checked.
					{:else if !data.hasEdhrec}EDHREC data did not load, so picks are chosen by role and card popularity.
					{:else}Role data did not load, so role targets are not checked.{/if}
				</Banner>
			</div>
		{/if}
		{#if storeError}<Banner tone="warn">{storeError}</Banner>{/if}
		{#if notice}<Banner tone="warn">{notice}</Banner>{/if}

		<Panel as="section" aria-labelledby="setup-h">
			<div class="head">
				<h2 id="setup-h">{commander ? 'Build options' : 'Pick a commander'}</h2>
				{#if commander}<Button variant="ghost" size="sm" onclick={newDeck}>Pick another commander</Button>{/if}
			</div>
			{#if !commander}
				<CommanderPicker cards={cardData.cards} {owned} onpick={pick} />
				{#if ownedCount === 0}
					<div class="gap">
						<Banner tone="info" title="Your collection is empty">Decks will be mostly basic lands until you import cards or set a buy budget.</Banner>
					</div>
				{/if}
			{:else}
				<div class="cmdr" class:compact={!!deck} class:pair={!!partner} data-testid="selected-commander">
					<div class="art">
						{#each leaders as c (c.oid)}
							<Card name={c.name} type={c.type} colors={pipsOf(c.ci)} src={c.img || undefined} priority />
						{/each}
					</div>
					<div class="info">
						<p class="cname">{leaderNames(commander, partner)}</p>
						{#if partner}
							<p class="muted">Partner pair, shared colour identity</p>
						{:else}
							<p class="muted">{commander.type}</p>
						{/if}
						<span class="costs">{#each leaders as c, i (c.oid)}{#if i > 0}<span class="muted" aria-hidden="true">+</span>{/if}<ManaCost cost={c.mc} />{/each}</span>
					</div>
				</div>
				{#if !deck && canHavePartner(commander)}
					<div class="partner" data-testid="partner-section">
						{#if partner}
							<Button variant="ghost" size="sm" onclick={() => pickPartner(null)}>Remove partner {partner.name}</Button>
						{:else if choosingPartner}
							<h3>Choose a partner</h3>
							<CommanderPicker cards={cardData.cards} {owned} onpick={pickPartner} lead={commander} />
							<Button variant="secondary" size="sm" onclick={() => (choosingPartner = false)}>Cancel</Button>
						{:else}
							<Button size="sm" onclick={() => (choosingPartner = true)}>Add a partner</Button>
							<p class="muted">{commander.name} can be paired with a second commander.</p>
						{/if}
					</div>
				{/if}
				<div class="opts">
					<Field label="Budget for buys (EUR)" kind="number" bind:value={budget} hint="Set 0 to build from your collection only." />
					<Field label="Variety" kind="select" bind:value={variety} options={[
						{ value: '0', label: 'Steady: the most played picks' },
						{ value: '0.4', label: 'Some: mix in alternatives' },
						{ value: '0.8', label: 'Wide: take chances' },
					]} />
					<Field label="Seed" kind="number" bind:value={seed} hint="Same seed, same deck." />
				</div>
				<div class="actions">
					<Button variant="primary" onclick={build}>{deck ? 'Build again' : 'Build deck'}</Button>
					{#if deck}<Button onclick={reroll}>Try another seed</Button>{/if}
				</div>
				{#if deck}<p class="muted warnline">Building again replaces your edits.</p>{/if}
			{/if}
		</Panel>

		{#if deck && commander}
			<Panel as="section" aria-labelledby="save-h">
				<div class="head">
					<h2 id="save-h">Your deck</h2>
					<span data-testid="save-state"><Chip tone={deckId && !dirty ? 'success' : 'neutral'}>{deckId ? (dirty ? 'Saving…' : 'Saved on this device') : 'Not saved yet'}</Chip></span>
				</div>
				<div class="savebar">
					<Field label="Deck name" bind:value={deckName} />
					<div class="actions tight">
						<Button variant="primary" onclick={persist}>{deckId ? 'Save changes' : 'Save deck'}</Button>
						<Button onclick={() => { copied = false; exportOpen = true; }}>Export</Button>
					</div>
				</div>
			</Panel>

			<DeckView
				{deck}
				cards={cardData.cards}
				{cardMap}
				{owned}
				edhrec={data?.edhrec ?? { commanders: {} }}
				roles={data?.roles ?? {}}
				budgetEur={budget}
				{onremove}
				{onadd}
				{onswap}
			/>
		{:else if commander}
			<Panel as="section" aria-label="Not built yet">
				<p class="muted">Set a budget if you are happy to buy a few cards, then build the deck.</p>
			</Panel>
		{/if}

		{#if !deck}
			<Panel as="section" aria-labelledby="saved-h" data-testid="saved-decks">
				<h2 id="saved-h">Saved decks</h2>
				{#if saved.length === 0}
					<div data-testid="saved-empty">
						<EmptyState
							title="No saved decks yet"
							line="Pick a commander, build a deck and save it. It stays on this device."
							core="planeswalker"
							soon={false}
						/>
					</div>
				{:else}
					<ul class="saved">
						{#each saved as s (s.id)}
							{@const c = cardMap.get(s.commander)}
							{@const p = s.partner ? cardMap.get(s.partner) : undefined}
							<li data-testid="saved-deck">
								<div>
									<p class="sname">{s.name}</p>
									<p class="muted">{c ? leaderNames(c, p) : 'Unknown commander'} · saved {fmtDate(s.savedAt)}{s.budgetEur > 0 ? ` · ${eur(s.budgetEur)} budget` : ''}</p>
								</div>
								<div class="actions tight">
									<Button size="sm" onclick={() => open(s)}><span class="sr">Open {s.name}</span><span aria-hidden="true">Open</span></Button>
									<Button size="sm" variant="ghost" onclick={() => removeSaved(s.id)}><span class="sr">Delete {s.name}</span><span aria-hidden="true">Delete</span></Button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</Panel>
		{:else if saved.length > 0}
			<p class="muted" data-testid="saved-count">{saved.length} saved {saved.length === 1 ? 'deck' : 'decks'} on this device. <button class="link" type="button" onclick={newDeck}>Start a new deck</button> to see them.</p>
		{/if}
	{/if}
</div>

<Dialog bind:open={exportOpen} title="Export deck">
	<div class="export">
		<Field label="Format" kind="select" bind:value={format} options={EXPORT_FORMATS.map((f) => ({ value: f.id, label: f.label }))} hint={formatHint} />
		<label class="ta" for="export-text">Deck list</label>
		<textarea id="export-text" readonly rows="10" value={exportText} data-testid="export-text"></textarea>
		{#if copied}<p class="ok" role="status">Copied to the clipboard.</p>{/if}
	</div>
	{#snippet actions()}
		<Button variant="ghost" onclick={() => (exportOpen = false)}>Close</Button>
		<Button onclick={download}>Download .txt</Button>
		<Button variant="primary" onclick={copy}>Copy</Button>
	{/snippet}
</Dialog>

<style>
	.stack { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); font-family: var(--font-display); }
	.head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--space-3); margin-bottom: var(--space-3); }
	.head h2 { margin: 0; }
	.muted { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.warnline { margin-top: var(--space-3); }
	.gap { margin-top: var(--space-4); }
	.loading { display: grid; gap: var(--space-3); }
	.cmdr { display: grid; grid-template-columns: 6.5rem 1fr; gap: var(--space-4); align-items: center; margin-bottom: var(--space-5); }
	.cmdr.compact { grid-template-columns: 1fr; margin-bottom: var(--space-4); }
	.cmdr.compact .art { display: none; }
	.art { display: flex; gap: var(--space-2); }
	.art > :global(*) { flex: 1 1 0; min-width: 0; }
	.cmdr.pair { grid-template-columns: 12rem 1fr; }
	.cmdr.pair.compact { grid-template-columns: 1fr; }
	.costs { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
	.partner { display: grid; gap: var(--space-3); justify-items: start; margin-bottom: var(--space-5); }
	.partner :global(.picker) { width: 100%; }
	.partner h3 { margin: 0; font-size: var(--text-base); font-family: var(--font-display); }
	.cname { margin: 0 0 0.2rem; font-family: var(--font-display); font-size: var(--text-xl); overflow-wrap: anywhere; }
	.opts { display: grid; gap: var(--space-4); grid-template-columns: 1fr; }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-4); }
	.actions.tight { margin-top: 0; }
	.savebar { display: grid; gap: var(--space-4); align-items: end; }
	.saved { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
	.saved li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-3); padding: var(--space-3) 0; border-top: 1px solid var(--line); }
	.sname { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.link { font: inherit; color: var(--accent-strong); background: none; border: 0; padding: 0; text-decoration: underline; cursor: pointer; }
	.export { display: grid; gap: var(--space-3); }
	.ta { font-size: var(--text-sm); font-weight: 600; color: var(--text); }
	textarea { width: 100%; font: 0.85rem/1.4 ui-monospace, monospace; color: var(--text); background: var(--surface-2); border: 1px solid var(--line-strong); border-radius: var(--radius-md); padding: 0.6rem 0.8rem; }
	.ok { margin: 0; color: var(--success); font-size: var(--text-sm); }
	@media (min-width: 768px) {
		.opts { grid-template-columns: 2fr 3fr 1fr; align-items: start; }
		.savebar { grid-template-columns: 1fr auto; }
		.cmdr { grid-template-columns: 8rem 1fr; }
		.cmdr.pair { grid-template-columns: 16rem 1fr; }
	}
</style>
