<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import type { BoardCtx } from "./board.svelte";
import DecisionFrame from "./DecisionFrame.svelte";
import {
  addPick,
  cardRows,
  countCards,
  countIn,
  type EffectDecision,
  type EffectPrompt,
  type Frame,
  filterRows,
  groupRows,
  pickAnswer,
  pickLabel,
  quoteOf,
  type RowGroup,
  removePick,
  type Send,
  typeFacets,
} from "./decisions";
import Refusal from "./Refusal.svelte";
import RulesText from "./RulesText.svelte";

/**
 * Pick cards from a list: a library search (CR 701.23), "look at the top N, take one" and "choose N of
 * these". A search lists every legal card with its art, counts the matches, filters by words and type, and
 * lets the player find nothing (CR 701.23b) when the prompt allows it. Only the deciding player gets this
 * screen: the engine shows the library cards to that seat alone.
 */
let {
  ctx,
  decision,
  prompt,
  frame,
  quote,
  open = $bindable(false),
  send,
}: {
  ctx: BoardCtx;
  decision: EffectDecision;
  prompt: EffectPrompt;
  frame: Frame;
  quote: (text: string) => string;
  open?: boolean;
  send: Send;
} = $props();

const search = $derived(prompt.type === "search");
const min = $derived(prompt.min ?? 0);
const max = $derived(prompt.max ?? 1);
const candidateIds = $derived(prompt.candidates ?? []);
/** Cards looked at that can't be chosen (look at the top N): shown, not selectable. */
const otherIds = $derived((prompt.cards ?? []).filter((id) => !candidateIds.includes(id)));

// A library search lists by name (the engine hides library order); cards looked at keep the order they lie in.
const groups = $derived(groupRows(cardRows(candidateIds, ctx.byId, ctx.infoOf), search));
const others = $derived(groupRows(cardRows(otherIds, ctx.byId, ctx.infoOf), search));
const total = $derived(countCards(groups));
const facets = $derived(typeFacets(groups));
const filtering = $derived(groups.length > 8);

let query = $state("");
let types = $state<string[]>([]);
let chosen = $state<number[]>([]);
let previewKey = $state("");
let busy = $state(false);

const shown = $derived(filterRows(groups, query, types));
const shownCount = $derived(countCards(shown));
const full = $derived(max > 1 && chosen.length >= max);
const byKey = $derived(new Map([...groups, ...others].map((g) => [g.key, g])));
const preview = $derived(byKey.get(previewKey) ?? shown[0] ?? others[0]);
const chosenNames = $derived(
  chosen.map((id) => [...groups, ...others].find((g) => g.ids.includes(id))?.name ?? "A card"),
);
const needs = $derived(Math.min(min, total));
const noun = (n: number) => (n === 1 ? "card" : "cards");

function toggle(g: RowGroup): void {
  const n = countIn(chosen, g);
  chosen = n > 0 && (g.ids.length === 1 || max === 1) ? removePick(chosen, g) : addPick(chosen, g, max);
}
const toggleType = (t: string) => (types = types.includes(t) ? types.filter((x) => x !== t) : [...types, t]);

async function answer(ids: number[]): Promise<void> {
  busy = true;
  await send(pickAnswer(ids));
  busy = false;
}
/** "up to 2", "exactly 1" is "1", "choose 1 to 3". */
const howMany = $derived(min === 0 ? `up to ${max}` : min === max ? `${max}` : `${min} to ${max}`);
const skipText = $derived(search ? "Find nothing" : "Take nothing");
const lede = $derived(quoteOf(quote(prompt.text)));
</script>

<DecisionFrame bind:open {...frame} size="lg" testid="effect-decision">
	<div class="pick" data-testid="card-pick" data-type={prompt.type}>
		<blockquote class="quote" data-testid="decision-quote"><RulesText text={lede} /></blockquote>
		{#if search}
			<p class="private"><span aria-hidden="true">◉</span> Only you can see your library. Nothing here is shown to the other players.</p>
		{/if}

		<div class="tools" class:flat={!filtering}>
			{#if filtering}
				<div class="find">
					<label for="pick-q">Filter the list</label>
					<input id="pick-q" type="search" placeholder="Name, type or rules text" autocomplete="off" bind:value={query} data-testid="pick-filter" />
				</div>
				{#if facets.length > 1}
					<div class="facets" role="group" aria-label="Card types">
						{#each facets as f (f.type)}
							<button type="button" class="chip" aria-pressed={types.includes(f.type)} onclick={() => toggleType(f.type)}>{f.type} <span class="n">{f.count}</span></button>
						{/each}
					</div>
				{/if}
			{/if}
			<p class="count" aria-live="polite" data-testid="match-count">
				{#if search}
					<strong>{total}</strong> {noun(total)} in your library {total === 1 ? "matches" : "match"}{#if filtering && (query.trim() !== "" || types.length > 0)}; <strong>{shownCount}</strong> shown{/if}.
				{:else}
					<strong>{total}</strong> {noun(total)} can be chosen{#if max !== 1}, up to {max}{/if}.
				{/if}
			</p>
		</div>

		<div class="cols">
			<div class="lists">
				{#if total === 0}
					<p class="none" data-testid="no-match">
						{#if search}No card in your library matches. You still search, then the library is shuffled if the card says so.{:else}Nothing here can be chosen.{/if}
					</p>
				{:else if shown.length === 0}
					<p class="none" data-testid="no-match">No card matches that filter.</p>
				{:else}
					<ul class="rows" aria-label={search ? "Cards in your library that match" : "Cards you can choose"} data-testid="pick-list">
						{#each shown as g (g.key)}
							{@const n = countIn(chosen, g)}
							{@const locked = full && n === 0}
							<li class="row" class:on={n > 0}>
								<button type="button" class="main" aria-pressed={n > 0} disabled={locked} onfocus={() => (previewKey = g.key)} onmouseenter={() => (previewKey = g.key)} onclick={() => toggle(g)}>
									<span class="thumb" aria-hidden="true"><Card name={g.name} type={g.type} src={g.src} /></span>
									<span class="txt">
										<span class="line"><strong class="name">{g.name}</strong>{#if g.cost}<ManaCost cost={g.cost} size="sm" />{/if}</span>
										<span class="type">{g.type}</span>
										{#if g.text}<span class="rt"><RulesText text={g.text} /></span>{/if}
									</span>
									<span class="badge" class:on={n > 0}>{#if n > 0}{n}{#if g.ids.length > 1} of {g.ids.length}{/if} chosen{:else if g.ids.length > 1}×{g.ids.length}{:else}Choose{/if}</span>
								</button>
								{#if n > 0 && g.ids.length > 1}
									<button type="button" class="minus" aria-label="Choose one fewer {g.name}" onclick={() => (chosen = removePick(chosen, g))}>−</button>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if others.length}
					<h3 class="sub">Also looked at, not chosen</h3>
					<ul class="rows dim" aria-label="Looked at, can't be chosen">
						{#each others as g (g.key)}
							<li class="row">
								<div class="main static">
									<span class="thumb" aria-hidden="true"><Card name={g.name} type={g.type} src={g.src} /></span>
									<span class="txt"><span class="line"><strong class="name">{g.name}</strong>{#if g.cost}<ManaCost cost={g.cost} size="sm" />{/if}</span><span class="type">{g.type}</span></span>
									<span class="badge">Can't be chosen</span>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
			{#if preview}
				<aside class="preview" aria-hidden="true">
					<Card name={preview.name} type={preview.type} src={preview.src} />
					<p class="pn">{preview.name}</p>
					<p class="pt">{preview.type}</p>
				</aside>
			{/if}
		</div>

		<div class="tray" data-testid="chosen">
			{#if chosen.length === 0}
				<p class="none-yet">Chosen: nothing yet ({howMany}).</p>
			{:else}
				<p class="none-yet">Chosen {chosen.length} of {max}:</p>
				<ul class="chips">
					{#each chosen as id, i (id)}
						<li><button type="button" class="chip on" aria-label="Remove {chosenNames[i]}" onclick={() => (chosen = chosen.filter((x) => x !== id))}>{chosenNames[i]} <span aria-hidden="true">×</span></button></li>
					{/each}
				</ul>
			{/if}
		</div>
		{#if search && min === 0}<p class="note" data-testid="find-note">You may find no card, even if some match (CR 701.23b).</p>{/if}
		{#if search && min > 0}<p class="note" data-testid="find-note">This search must find {min === 1 ? "a card" : `${min} cards`}, as long as the library has them (CR 701.23d).</p>{/if}
		{#if prompt.type === "dig" && prompt.rest}<p class="note" data-testid="rest-note">The cards you don't take go {prompt.rest === "bottom" ? "to the bottom of your library" : prompt.rest === "graveyard" ? "into your graveyard" : "back on top"}, in the order shown.</p>{/if}
		<Refusal refusal={ctx.refusal} />
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>See the table</Button>
		{#if min === 0 || total === 0}<Button variant="secondary" loading={busy} onclick={() => void answer([])}>{skipText}</Button>{/if}
		<Button variant="primary" disabled={chosen.length === 0 || chosen.length < needs} loading={busy} onclick={() => void answer(chosen)}>{pickLabel(prompt.purpose, chosenNames, max)}</Button>
	{/snippet}
</DecisionFrame>

<style>
	.pick {
		display: grid;
		gap: var(--space-3);
	}
	p {
		margin: 0;
	}
	.quote {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-left: 3px solid var(--accent);
		background: color-mix(in srgb, var(--accent) 7%, var(--surface-2));
		border-radius: 0 var(--radius-md) var(--radius-md) 0;
		font-size: var(--text-sm);
		line-height: 1.55;
	}
	.private {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.tools {
		position: sticky;
		top: 0;
		z-index: 2;
		display: grid;
		gap: var(--space-2);
		margin: 0 calc(var(--space-4) * -1);
		padding: var(--space-2) var(--space-4);
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}
	.tools.flat {
		position: static;
		border-bottom: 0;
		padding: 0 var(--space-4);
	}
	.find {
		display: grid;
		gap: 0.2rem;
	}
	label[for="pick-q"] {
		font-size: var(--text-xs);
		font-weight: 650;
		color: var(--muted);
	}
	input[type="search"] {
		min-height: 2.9rem;
		padding: 0 0.8rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	input:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 1px;
	}
	.facets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	/* A phone: the filter scrolls away with the page of cards, so the list gets the screen. */
	@media (max-width: 599px) {
		.tools {
			position: static;
			border-bottom: 0;
			padding: 0 var(--space-4);
		}
	}
	.chip {
		min-height: 2.5rem;
		padding: 0 0.8rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-pill);
		cursor: pointer;
	}
	.chip[aria-pressed="true"],
	.chip.on {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
		font-weight: 650;
	}
	.chip .n {
		color: var(--muted);
		font-size: var(--text-xs);
	}
	.chip:focus-visible,
	.main:focus-visible,
	.minus:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.count {
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.count strong {
		color: var(--text);
	}
	.cols {
		display: grid;
		gap: var(--space-4);
	}
	.preview {
		display: none;
		gap: 0.35rem;
	}
	@media (min-width: 900px) {
		.cols {
			grid-template-columns: minmax(0, 1fr) 15rem;
			align-items: start;
		}
		.preview {
			position: sticky;
			top: 7rem;
			display: grid;
		}
	}
	.pn {
		font-weight: 650;
		font-size: var(--text-sm);
	}
	.pt {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.lists {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: var(--space-2);
	}
	.row {
		position: relative;
		display: flex;
		gap: 0.3rem;
		min-width: 0;
	}
	.main {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: 3.4rem minmax(0, 1fr) auto;
		gap: 0.2rem var(--space-2);
		align-items: start;
		text-align: left;
		padding: var(--space-2);
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.main.static {
		cursor: default;
	}
	.main:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.main:hover:not(:disabled):not(.static) {
		border-color: var(--line-strong);
		background: var(--surface-3);
	}
	.row.on .main {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent), 0 0 16px color-mix(in srgb, var(--accent) 30%, transparent);
		background: color-mix(in srgb, var(--accent) 9%, var(--surface-2));
	}
	.dim {
		opacity: 0.75;
	}
	.thumb {
		display: block;
		width: 3.4rem;
	}
	.txt {
		display: grid;
		gap: 0.1rem;
		min-width: 0;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.1rem 0.4rem;
	}
	.name {
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}
	.type {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.rt {
		font-size: var(--text-xs);
		color: var(--muted);
		line-height: 1.35;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.badge {
		font-size: var(--text-xs);
		font-weight: 650;
		color: var(--muted);
		white-space: nowrap;
		padding: 0.1rem 0.5rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-pill);
	}
	.badge.on {
		color: var(--accent-ink);
		background: var(--accent);
		border-color: var(--accent);
	}
	.minus {
		flex: none;
		width: 2.75rem;
		font: inherit;
		font-size: 1.3rem;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.sub {
		margin: var(--space-2) 0 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.none {
		padding: var(--space-4);
		border: 1px dashed var(--line-strong);
		border-radius: var(--radius-md);
		color: var(--muted);
		font-size: var(--text-sm);
		text-align: center;
	}
	.tray {
		display: grid;
		gap: 0.4rem;
	}
	.none-yet {
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.chips {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.note {
		font-size: var(--text-xs);
		color: var(--muted);
	}
</style>
