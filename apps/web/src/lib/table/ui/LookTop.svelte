<script lang="ts">
import { tick } from "svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import type { BoardCtx } from "./board.svelte";
import DecisionFrame from "./DecisionFrame.svelte";
import {
  backToTop,
  cardRows,
  type EffectDecision,
  type EffectPrompt,
  type Frame,
  moveCard,
  type Piles,
  type Send,
  scryAnswer,
  sendOut,
} from "./decisions";
import Refusal from "./Refusal.svelte";

/**
 * Scry (CR 701.22a) and surveil (CR 701.25a): the cards looked at as real cards, in the order they will be
 * drawn. Each card can move earlier or later, or go out (the bottom of the library, or the graveyard). Buttons
 * only: they work by touch and by keyboard, and the screen reader hears where the card went.
 */
let {
  ctx,
  decision,
  prompt,
  frame,
  open = $bindable(false),
  send,
}: {
  ctx: BoardCtx;
  decision: EffectDecision;
  prompt: EffectPrompt;
  frame: Frame;
  open?: boolean;
  send: Send;
} = $props();

const order = $derived([...(prompt.cards ?? [])]);
const rows = $derived(new Map(cardRows(order, ctx.byId, ctx.infoOf).map((r) => [r.id, r])));
const surveil = $derived(prompt.type === "surveil");
const outName = $derived(surveil ? "graveyard" : "bottom");

// The screen is keyed by the decision: it starts from the cards as looked at, once.
// svelte-ignore state_referenced_locally
let piles = $state<Piles>({ top: [...(prompt.cards ?? [])], out: [] });
let said = $state("");
let busy = $state(false);

const nameOf = (id: number) => rows.get(id)?.name ?? "A card";
const nth = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

/** Moving a keyed item blurs it in some browsers: put the focus back on the same card's button. */
async function focusBack(id: number, prefer: string): Promise<void> {
  await tick();
  const root = document.querySelector<HTMLElement>('[data-testid="look-top"]');
  const want = root?.querySelector<HTMLButtonElement>(
    `[data-card="${id}"][data-act="${prefer}"]:not(:disabled)`,
  );
  (want ?? root?.querySelector<HTMLButtonElement>(`[data-card="${id}"]:not(:disabled)`))?.focus();
}

function shift(id: number, by: -1 | 1): void {
  piles = { ...piles, top: moveCard(piles.top, id, by) };
  const at = piles.top.indexOf(id) + 1;
  said = `${nameOf(id)} is now ${nth(at)} of ${piles.top.length} on top.`;
  void focusBack(id, by === -1 ? "earlier" : "later");
}
function out(id: number): void {
  piles = sendOut(piles, id, order);
  said = `${nameOf(id)} goes to the ${outName}.`;
  void focusBack(id, "back");
}
function back(id: number): void {
  piles = backToTop(piles, id, order);
  said = `${nameOf(id)} is back on top, ${nth(piles.top.indexOf(id) + 1)}.`;
  void focusBack(id, "out");
}
function all(to: "top" | "out"): void {
  piles = to === "top" ? { top: [...order], out: [] } : { top: [], out: [...order] };
  said = to === "top" ? "All cards stay on top." : `All cards go to the ${outName}.`;
}

async function confirm(): Promise<void> {
  busy = true;
  await send(scryAnswer(piles.top));
  busy = false;
}

const summary = $derived(
  `${piles.top.length} on top${piles.out.length ? `, ${piles.out.length} to the ${outName}` : ""}`,
);
const lede = $derived(
  `${order.length === 1 ? "The top card" : `The top ${order.length} cards`} of your library. Keep the ones you want on top, in the order you will draw them; the rest go ${surveil ? "to your graveyard" : "to the bottom"}.`,
);
</script>

<DecisionFrame bind:open {...frame} size="wide" testid="effect-decision">
	<div class="look" data-testid="look-top" data-type={prompt.type}>
		<p class="lede">{lede}</p>

		<section aria-labelledby="top-h">
			<h3 id="top-h">On top <span class="sub">drawn first to last</span></h3>
			{#if piles.top.length === 0}
				<p class="none">Nothing stays on top.</p>
			{:else}
				<ol class="cards" data-testid="pile-top">
					{#each piles.top as id, i (id)}
						{@const r = rows.get(id)}
						<li class="slot">
							<span class="pos">{i === 0 ? "Next draw" : nth(i + 1)}</span>
							{#if r}<div class="art"><Card name={r.name} type={r.type} src={r.src} /></div>{/if}
							<span class="nm">{nameOf(id)}</span>
							<div class="acts">
								<button type="button" class="ic" data-card={id} data-act="earlier" disabled={i === 0} aria-label="Move {nameOf(id)} earlier" title="Earlier" onclick={() => shift(id, -1)}>←</button>
								<button type="button" class="ic" data-card={id} data-act="later" disabled={i === piles.top.length - 1} aria-label="Move {nameOf(id)} later" title="Later" onclick={() => shift(id, 1)}>→</button>
								<button type="button" class="out" data-card={id} data-act="out" aria-label="{surveil ? 'To graveyard' : 'To bottom'}: {nameOf(id)}" onclick={() => out(id)}>{surveil ? "To graveyard" : "To bottom"}</button>
							</div>
						</li>
					{/each}
				</ol>
			{/if}
		</section>

		<section aria-labelledby="out-h" class="outs">
			<h3 id="out-h">{surveil ? "Into your graveyard" : "On the bottom"}</h3>
			{#if piles.out.length === 0}
				<p class="none">{surveil ? "Nothing goes to the graveyard." : "Nothing goes to the bottom."}</p>
			{:else}
				<ol class="cards small" data-testid="pile-out">
					{#each piles.out as id (id)}
						{@const r = rows.get(id)}
						<li class="slot">
							{#if r}<div class="art"><Card name={r.name} type={r.type} src={r.src} /></div>{/if}
							<span class="nm">{nameOf(id)}</span>
							<div class="acts">
								<button type="button" class="out" data-card={id} data-act="back" aria-label="Back on top: {nameOf(id)}" onclick={() => back(id)}>Back on top</button>
							</div>
						</li>
					{/each}
				</ol>
				{#if !surveil && piles.out.length > 1}<p class="note">They go to the bottom in this order.</p>{/if}
			{/if}
		</section>

		<p class="sr" aria-live="polite" data-testid="look-said">{said}</p>
		<div class="full"><Refusal refusal={ctx.refusal} /></div>
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>See the table</Button>
		{#if order.length > 1}
			<Button variant="secondary" onclick={() => all(piles.out.length === order.length ? "top" : "out")}>{piles.out.length === order.length ? "Keep all on top" : `All to the ${outName}`}</Button>
		{/if}
		<Button variant="primary" loading={busy} onclick={() => void confirm()}>Confirm: {summary}</Button>
	{/snippet}
</DecisionFrame>

<style>
	.look {
		display: grid;
		gap: var(--space-4);
	}
	p {
		margin: 0;
	}
	/* Wide enough: the cards kept on top and the ones that go out sit side by side, nothing to scroll for two cards. */
	@media (min-width: 760px) {
		.look {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
			column-gap: var(--space-5);
		}
		.lede,
		.full,
		.sr {
			grid-column: 1 / -1;
		}
	}
	.lede {
		color: var(--muted);
		font-size: var(--text-sm);
		line-height: 1.5;
	}
	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-base);
		font-weight: 650;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.1rem 0.6rem;
	}
	.sub {
		color: var(--muted);
		font-size: var(--text-xs);
		font-weight: 500;
	}
	.none {
		padding: var(--space-3);
		border: 1px dashed var(--line-strong);
		border-radius: var(--radius-md);
		color: var(--muted);
		font-size: var(--text-sm);
		text-align: center;
	}
	.note {
		margin-top: var(--space-2);
		color: var(--muted);
		font-size: var(--text-xs);
	}
	.cards {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 44%), 1fr));
		gap: var(--space-3);
	}
	.cards.small {
		grid-template-columns: repeat(auto-fill, minmax(min(7.5rem, 44%), 1fr));
		opacity: 0.92;
	}
	.slot {
		display: grid;
		gap: 0.35rem;
		align-content: start;
		justify-items: center;
		padding: var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface-2);
	}
	.pos {
		justify-self: stretch;
		font-size: var(--text-xs);
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--accent-strong);
	}
	.art {
		width: 100%;
	}
	.nm {
		font-size: var(--text-xs);
		line-height: 1.25;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.acts {
		justify-self: stretch;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	button {
		min-height: 2.75rem;
		font: inherit;
		font-size: var(--text-sm);
		font-weight: 620;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	button:hover:not(:disabled) {
		background: var(--surface-3);
	}
	button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.ic {
		flex: 1 1 0;
		min-width: 2.75rem;
		font-size: 1.15rem;
	}
	.out {
		flex: 1 1 100%;
		padding: 0 0.5rem;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
