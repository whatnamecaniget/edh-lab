<script lang="ts">
import Card from "$lib/components/Card.svelte";
import type { BoardCtx } from "./board.svelte";
import { resolveOut } from "./fx.svelte";
import { cardImageSrc, cardName, seatName, targetText } from "./model";
import RulesText from "./RulesText.svelte";
import { seatTone } from "./seats";

let { ctx }: { ctx: BoardCtx } = $props();
const view = $derived(ctx.view);
const items = $derived(view ? [...view.stack].reverse() : []);
</script>

{#if view && items.length}
	<section class="stack" aria-labelledby="stack-h" data-testid="stack">
		<h2 id="stack-h">Stack <span class="n">{items.length}</span></h2>
		<!-- A tall stack scrolls inside the side column: the list takes the keyboard, like the log. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<ol tabindex="0" aria-label="The stack, what resolves next first">
			{#each items as s, i (s.id)}
				{@const target = ctx.candidates.has(`s${s.id}`)}
				{@const picked = ctx.isPicked({ stack: s.id })}
				{@const source = s.card ?? ctx.byId.get(s.source)?.card ?? null}
				{@const info = ctx.infoOf(source)}
				<li class:top={i === 0} class:resolving={s.resolving} style:--tone="var(--seat-{seatTone(s.controller)})" data-stack={s.id} out:resolveOut|global={{ fx: ctx.fx }}>
					{#if source?.face}
						<div class="art" aria-hidden="true" data-stack-art data-spell={s.card?.id}><Card name={cardName(source)} type={info?.type ?? ""} src={cardImageSrc(source, info)} /></div>
					{/if}
					<div class="item">
					<div class="head">
						<strong>{s.name}</strong>
						<span class="by">{s.kind === "ability" ? "Ability" : "Spell"} by {seatName(view, s.controller)}{s.resolving ? ", resolving" : i === 0 ? ", resolves next" : ""}</span>
					</div>
					{#if s.text}<p class="text"><RulesText text={s.text} /></p>{/if}
					{#if Object.keys(s.targets).length}
						<p class="tg">Targets: {Object.values(s.targets).flat().map((t) => targetText(view, t, ctx.byId)).join(", ")}</p>
					{/if}
					{#if s.x}<p class="tg">X = {s.x}</p>{/if}
					{#if target || picked}
						<button type="button" class="pick" class:picked aria-pressed={picked} onclick={() => ctx.pick({ stack: s.id })}>{picked ? "Targeted" : "Target this"}</button>
					{/if}
					</div>
				</li>
			{/each}
		</ol>
	</section>
{/if}

<style>
	.stack {
		container-type: inline-size;
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		min-height: 0;
		max-height: 100%;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--info) 8%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--info) 40%, var(--line));
	}
	h2 {
		margin: 0;
		font-size: var(--text-base);
		font-weight: 650;
	}
	.n {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
		align-content: start;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
		border-radius: var(--radius-md);
	}
	ol:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	li {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		background: var(--surface-2);
		/* Whose it is: the controller's seat colour (the line under the name says it in words). */
		border-left: 3px solid var(--tone, var(--line-strong));
	}
	.art {
		flex: none;
		width: 3.6rem;
	}
	.item {
		display: grid;
		gap: 0.25rem;
		flex: 1;
		min-width: 0;
	}
	li.top {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--info) 55%, transparent);
	}
	li.resolving {
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem var(--space-2);
	}
	.by,
	.tg {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	p {
		margin: 0;
	}
	.text {
		font-size: var(--text-sm);
		white-space: pre-line;
	}
	.pick {
		justify-self: start;
		min-height: 2.75rem;
		padding: 0.2rem 0.7rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--info);
		background: transparent;
		border: 1px dashed var(--info);
		border-radius: var(--radius-pill);
		cursor: pointer;
	}
	.pick.picked {
		border-style: solid;
	}
	/* A narrow panel (the side column, or beside the turn bar): smaller art and text, so it stays short. */
	@container (max-width: 34rem) {
		li {
			gap: var(--space-2);
		}
		.art {
			width: 2.6rem;
		}
		.text {
			font-size: var(--text-xs);
			line-height: 1.45;
		}
	}
	/*
	 * Phone: one line an item (its picture, its name, whose it is and what it targets), so the stack takes
	 * little of the first screen. The card's sheet and the log have the rest.
	 */
	@media (max-width: 599px) {
		.stack {
			gap: var(--space-1);
			padding: var(--space-2);
		}
		h2 {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
		}
		ol {
			gap: var(--space-1);
		}
		li {
			align-items: center;
			padding: 0.25rem var(--space-2);
		}
		.art {
			width: 1.7rem;
		}
		.item {
			display: flex;
			align-items: baseline;
			gap: 0.15rem var(--space-2);
			white-space: nowrap;
			overflow: hidden;
		}
		.head {
			flex: 0 1 auto;
			flex-wrap: nowrap;
			min-width: 0;
			overflow: hidden;
		}
		.head strong {
			flex: none;
		}
		.by,
		.tg {
			min-width: 0;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.by {
			flex: 0 1 auto;
		}
		.tg {
			flex: 0 2 auto;
		}
		.text {
			display: none;
		}
		.pick {
			flex: none;
			min-height: 2.2rem;
		}
	}
</style>
