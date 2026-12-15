<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import { poolCounts, STEPS, seatName, stepLabel, trackerStep } from "./model";

let { ctx, onstops }: { ctx: BoardCtx; onstops: () => void } = $props();

const view = $derived(ctx.view);
const t = $derived(view?.turn ?? null);
const step = $derived(t ? trackerStep(t.step, t.number, ctx.combatTurn) : "");
const active = $derived(view && t ? seatName(view, t.active) : "");
const priority = $derived(view && t && t.priority !== null ? seatName(view, t.priority) : null);
const pool = $derived(view && view.you >= 0 ? poolCounts(view.pools[view.you] ?? "") : []);
</script>

<section class="turn" aria-label="Turn">
	{#if t && view}
		<div class="line">
			<p class="who">
				<span class="n">Turn {t.number}</span>
				<strong>{active === "You" ? "Your turn" : `${active}'s turn`}</strong>
			</p>
			<p class="step" data-testid="step">{stepLabel(step)}</p>
			<p class="prio" class:mine={priority === "You"} data-testid="priority">
				{#if priority === "You"}You have priority{:else if priority}{priority} has priority{:else}Turn-based action{/if}
			</p>
			{#if pool.length}
				<p class="pool" aria-label="Your mana pool">
					{#each pool as m (m.symbol)}<span class="m"><i class="ms ms-{m.symbol.toLowerCase()} ms-cost ms-shadow" aria-hidden="true"></i><span class="sr">{m.symbol}</span>{#if m.count > 1}×{m.count}{/if}</span>{/each}
				</p>
			{/if}
			<button type="button" class="stops" onclick={onstops}>Stops</button>
		</div>
		<ol class="steps" aria-label="Steps of the turn">
			{#each STEPS as s (s.step)}
				<li class:now={s.step === step} aria-current={s.step === step ? "step" : undefined} title={s.label}>
					<span aria-hidden="true">{s.short}</span><span class="sr">{s.label}</span>
				</li>
			{/each}
		</ol>
	{:else if view?.phase === "setup"}
		<p class="who"><strong>Opening hands</strong> <span class="n">Mulligans (CR 103.5)</span></p>
	{/if}
</section>

<style>
	.turn {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-lg);
		background: var(--surface);
		border: 1px solid var(--line);
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem var(--space-4);
	}
	p {
		margin: 0;
	}
	.who {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.n {
		font-size: var(--text-xs);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	strong {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--text-lg);
	}
	.step {
		font-weight: 650;
		color: var(--accent-strong);
	}
	.prio {
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.prio.mine {
		color: var(--text);
		font-weight: 700;
	}
	.prio.mine::before {
		content: "";
		display: inline-block;
		width: 0.55rem;
		height: 0.55rem;
		margin-right: 0.4rem;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 8px var(--accent);
	}
	.pool {
		display: flex;
		gap: 0.4rem;
		font-weight: 700;
		font-size: var(--text-sm);
	}
	.m {
		display: inline-flex;
		align-items: center;
		gap: 0.1rem;
	}
	.stops {
		margin-left: auto;
		min-height: 2.25rem;
		padding: 0.25rem 0.75rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-pill);
		cursor: pointer;
	}
	.stops:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(13, minmax(0, 1fr));
		gap: 2px;
	}
	.steps li {
		padding: 0.2rem 0;
		text-align: center;
		font-size: 0.62rem;
		color: var(--muted);
		background: var(--surface-2);
		overflow: hidden;
		white-space: nowrap;
	}
	.steps li:first-child {
		border-radius: var(--radius-pill) 0 0 var(--radius-pill);
	}
	.steps li:last-child {
		border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
	}
	.steps li.now {
		color: var(--accent-ink);
		background: var(--accent);
		font-weight: 700;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
