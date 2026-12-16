<script lang="ts">
import Button from "$lib/components/Button.svelte";
import AnimateAction from "./AnimateAction.svelte";
import type { BoardCtx } from "./board.svelte";
import { cardName, seatName, targetText } from "./model";
import ReportButton from "./ReportButton.svelte";
import TableCard from "./TableCard.svelte";

/**
 * `folded`: below the one-screen table the window is a strip docked at the bottom of the screen (its title,
 * a button that opens the actions, Done), so the table and your hand stay in view; opened, it is a sheet.
 */
let { ctx, folded = $bindable(false) }: { ctx: BoardCtx; folded?: boolean } = $props();

const view = $derived(ctx.view);
const mine = $derived(ctx.legal?.decisions.find((d) => d.kind === "manual"));
const anyManual = $derived(view?.decisions.find((d) => d.kind === "manual"));
const off = $derived(view?.ruleMode === "off" && view.phase === "playing");
const detail = $derived(mine ?? (anyManual?.detail?.kind === "manual" ? anyManual.detail : undefined));
const sel = $derived(ctx.manualCard !== null ? ctx.byId.get(ctx.manualCard) : undefined);
const you = $derived(view?.you ?? 0);
const seen = $derived(ctx.me?.library.seen ?? []);

let player = $state(-1);
let counter = $state("+1/+1");
let token = $state("");
let tokens = $state(1);
let look = $state(3);
const who = $derived(player < 0 ? you : player);
// Phone and tablet: it starts as the strip. From 1100 px it is docked in the side column, always open.
$effect(() => {
  const q = matchMedia("(max-width: 1099px)");
  const fold = () => {
    folded = q.matches;
  };
  fold();
  q.addEventListener("change", fold);
  return () => q.removeEventListener("change", fold);
});
$effect(() => {
  // Tapping a card on the table opens the actions for it.
  if (ctx.manualCard !== null) folded = false;
});

const act = (action: Record<string, unknown>) => ctx.send({ type: "manual", action });
const moveSel = (zone: string, at?: number | "last") =>
  ctx.manualCard !== null &&
  act({ type: "move", cards: [ctx.manualCard], to: { zone, ...(at !== undefined ? { at } : {}) } });
</script>

{#if mine || off}
	<section class="manual" class:folded aria-labelledby="manual-h" data-testid="manual-window">
		<header>
			<div class="title">
				<h2 id="manual-h" tabindex="-1">{off ? "Table actions" : "Resolve by hand"}</h2>
				{#if folded && (sel || detail)}<p class="sub">{sel ? `Selected: ${cardName(sel.card)}` : detail?.title}</p>{/if}
			</div>
			<button type="button" class="fold" aria-expanded={!folded} aria-controls="manual-body" onclick={() => (folded = !folded)}>{folded ? "Show actions" : "Hide actions"}</button>
			{#if mine}<Button variant="primary" disabled={ctx.busy} onclick={() => void ctx.answer(mine.id, { done: true })}>Done</Button>{/if}
		</header>
		<div class="body" id="manual-body">
		{#if detail}
			<p class="what"><strong>{detail.title}</strong>{detail.cr ? ` (rule ${detail.cr})` : ""}</p>
			{#if detail.text}<p class="text">{detail.text}</p>{/if}
			{#if mine}<ReportButton {ctx} card={mine.card?.name ?? ""} reason={`${mine.reason}: ${mine.title}`} text={mine.text} />{/if}
			{#if detail.targets && view && Object.keys(detail.targets).length}
				<p class="hint">Targets: {Object.values(detail.targets).flat().map((t) => targetText(view, t, ctx.byId)).join(", ")}</p>
			{/if}
		{/if}
		<p class="hint">Carry out the text with the actions below, then press Done. Tap a card on the table to act on it.</p>

		<div class="group" aria-label="Selected card">
			<p class="label">{sel ? `Selected: ${cardName(sel.card)} (${sel.zone})` : "No card selected"}</p>
			{#if sel}
				<div class="btns">
					{#if sel.zone === "battlefield"}<Button onclick={() => void act({ type: "tap", cards: [sel.card.id], tapped: !sel.card.tapped })}>{sel.card.tapped ? "Untap" : "Tap"}</Button>{/if}
					<Button onclick={() => void moveSel("graveyard")}>To graveyard</Button>
					<Button onclick={() => void moveSel("exile")}>Exile</Button>
					<Button onclick={() => void moveSel("hand")}>To hand</Button>
					<Button onclick={() => void moveSel("battlefield")}>To battlefield</Button>
					<Button onclick={() => void moveSel("library", 0)}>Library top</Button>
					<Button onclick={() => void moveSel("library", "last")}>Library bottom</Button>
				</div>
				<div class="btns">
					<label class="inline">Counter <input bind:value={counter} maxlength="20" /></label>
					<Button onclick={() => void act({ type: "counter", target: { card: sel.card.id }, kind: counter, delta: 1 })}>Add</Button>
					<Button onclick={() => void act({ type: "counter", target: { card: sel.card.id }, kind: counter, delta: -1 })}>Remove</Button>
					<Button onclick={() => void act({ type: "counter", target: { card: sel.card.id }, kind: "damage", delta: 1 })}>1 damage</Button>
				</div>
				{#if sel.zone === "battlefield"}<AnimateAction {ctx} card={sel.card.id} />{/if}
			{/if}
		</div>

		<div class="group">
			<label class="inline">Player
				<select bind:value={player}>
					<option value={-1}>You</option>
					{#each view?.names ?? [] as n, i (i)}{#if i !== you}<option value={i}>{n}</option>{/if}{/each}
				</select>
			</label>
			<div class="btns">
				<Button onclick={() => void act({ type: "life", player: who, delta: -1 })}>Life −1</Button>
				<Button onclick={() => void act({ type: "life", player: who, delta: 1 })}>Life +1</Button>
				<Button onclick={() => void act({ type: "life", player: who, delta: -5 })}>Life −5</Button>
				<Button onclick={() => void act({ type: "draw", player: who, count: 1 })}>Draw 1</Button>
				<Button onclick={() => void act({ type: "counter", target: { player: who }, kind: "poison", delta: 1 })}>Poison +1</Button>
			</div>
		</div>

		<div class="group">
			<div class="btns">
				<label class="inline">Token <input bind:value={token} placeholder="Goblin 1/1" maxlength="60" /></label>
				<label class="inline">× <input type="number" min="1" max="20" bind:value={tokens} class="num" /></label>
				<Button disabled={!token.trim()} onclick={() => void act({ type: "token", face: { oracleId: `token:${token.trim()}`, name: token.trim() }, count: tokens })}>Create</Button>
			</div>
			<div class="btns">
				<label class="inline">Look at top <input type="number" min="1" max="20" bind:value={look} class="num" /></label>
				<Button onclick={() => void act({ type: "look", count: look })}>Look</Button>
				<Button onclick={() => void act({ type: "look", count: "all" })}>Search library</Button>
				<Button onclick={() => void act({ type: "shuffle" })}>Shuffle</Button>
			</div>
		</div>

		{#if seen.length}
			<div class="group" aria-label="Cards you are looking at">
				<p class="label">{ctx.me?.library.inOrder ? "Top of your library, top first" : "Your library, by name"} (only you see these)</p>
				<ul class="seen">
					{#each seen as c (c.id)}<li><TableCard {ctx} card={c} w={4.2} /></li>{/each}
				</ul>
				<Button variant="ghost" onclick={() => void act({ type: "look", count: 0 })}>Stop looking</Button>
			</div>
		{/if}
		</div>
	</section>
{:else if anyManual && view}
	<p class="others" role="status">{seatName(view, anyManual.seat)} {anyManual.seat === view.you ? "are" : "is"} resolving by hand: {anyManual.title}</p>
{/if}

<style>
	.manual {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--accent) 7%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--accent) 50%, var(--line));
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	/* The body's parts sit in the window's own grid. */
	.body {
		display: contents;
	}
	.folded .body {
		display: none;
	}
	.fold {
		display: none;
		min-height: 2.75rem;
		padding: 0 0.9rem;
		font: inherit;
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--accent-strong);
		background: transparent;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.fold:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	/* Only where the window is a strip or a sheet at the bottom of the screen. */
	@media (max-width: 1099px) {
		.fold {
			display: inline-flex;
			align-items: center;
			flex: none;
		}
		.manual {
			gap: var(--space-2);
			padding: var(--space-2) var(--space-3);
		}
	}
	/* Docked in the side column it is always open. */
	@media (min-width: 1100px) {
		.folded .body {
			display: contents;
		}
	}
	.title {
		display: grid;
		min-width: 0;
		margin-right: auto;
	}
	.sub {
		font-size: var(--text-xs);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--text-lg);
		font-weight: 600;
	}
	p {
		margin: 0;
	}
	.text {
		white-space: pre-line;
		font-size: var(--text-sm);
		padding: var(--space-2) var(--space-3);
		background: var(--surface-2);
		border-radius: var(--radius-md);
	}
	.hint,
	.label {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.group {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-2);
		border-top: 1px solid var(--line);
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}
	.inline {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: var(--text-sm);
	}
	input,
	select {
		min-height: 2.3rem;
		padding: 0.2rem 0.5rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		max-width: 11rem;
	}
	.num {
		width: 4rem;
	}
	.seen {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.others {
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-sm);
		border-left: 3px solid var(--accent);
		background: var(--surface);
		border-radius: var(--radius-sm);
	}
	@media (max-width: 599px) {
		h2 {
			font-size: var(--text-base);
		}
		.fold {
			padding: 0 0.7rem;
		}
	}
</style>
