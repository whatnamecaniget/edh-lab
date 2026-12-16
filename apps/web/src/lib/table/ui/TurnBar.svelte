<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import { PHASES, poolCounts, seatName, shortName, stepLabel, trackerStep } from "./model";
import { seatTone } from "./seats";

let { ctx, onstops }: { ctx: BoardCtx; onstops: () => void } = $props();

const view = $derived(ctx.view);
const t = $derived(view?.turn ?? null);
const step = $derived(t ? trackerStep(t.step, t.number, ctx.combatTurn) : "");
const active = $derived(view && t ? seatName(view, t.active) : "");
const turnOf = $derived(active === "You" ? "Your turn" : `${shortName(active)}'s turn`);
const priority = $derived(view && t && t.priority !== null ? seatName(view, t.priority) : null);
const prioText = $derived(
  priority === "You"
    ? "You have priority"
    : priority
      ? `${shortName(priority)} has priority`
      : "No one has priority",
);
const pool = $derived(view && view.you >= 0 ? poolCounts(view.pools[view.you] ?? "") : []);
</script>

<section class="turn" aria-label="Turn">
	{#if t && view}
		<div class="head">
			<p class="who"><span class="n">Turn {t.number}</span> <span class="pip" style:--tone="var(--seat-{seatTone(t.active)})" aria-hidden="true"></span><strong title={turnOf}>{turnOf}</strong></p>
			<button type="button" class="stops" onclick={onstops}>Stops</button>
		</div>
		<div class="now">
			<p class="cur" data-testid="step">{stepLabel(step)}</p>
			<p class="prio" class:mine={priority === "You"} data-testid="priority" title={prioText}>{prioText}</p>
		</div>
		<ol class="phases" aria-label="Phases of the turn">
			{#each PHASES as p (p.label)}
				{@const here = p.steps.includes(step)}
				<li class:here aria-current={here ? "step" : undefined}>
					<span class="label">{p.label}</span>
					<span class="dots" aria-hidden="true">
						{#each p.steps as s (s)}<span class="dot" class:on={s === step} title={stepLabel(s)}></span>{/each}
					</span>
				</li>
			{/each}
		</ol>
		{#if pool.length}
			<p class="pool"><span class="n">Your mana pool</span>
				{#each pool as m (m.symbol)}<span class="m"><i class="ms ms-{m.symbol.toLowerCase()} ms-cost ms-shadow" aria-hidden="true"></i><span class="sr">{m.symbol}</span>{#if m.count > 1}×{m.count}{/if}</span>{/each}
			</p>
		{/if}
	{:else if view?.phase === "setup"}
		<p class="who"><strong>Opening hands</strong></p>
		<p class="n">Everyone keeps or takes a mulligan, starting with the first player (CR 103.5).</p>
	{/if}
</section>

<style>
	.turn {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		background: var(--surface);
		border: 1px solid var(--line);
	}
	p {
		margin: 0;
	}
	/* Fixed rows, so the bar keeps its height from turn to turn: a long name or step is cut, not wrapped. */
	.head,
	.now {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}
	.head {
		justify-content: space-between;
	}
	.who {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		min-width: 0;
		white-space: nowrap;
	}
	/* The active player's seat colour, beside the name. */
	.pip {
		flex: none;
		align-self: center;
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		background: var(--tone);
	}
	.who strong {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.now {
		min-height: 1.5rem;
		line-height: 1.3;
	}
	.n {
		flex: none;
		font-size: var(--text-xs);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	strong {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--text-lg);
	}
	/* Not ".step": the app stylesheet has a global class of that name. */
	.cur {
		flex: none;
		white-space: nowrap;
		font-weight: 700;
		color: var(--accent-strong);
	}
	.prio {
		min-width: 0;
		margin-left: auto;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
	.stops {
		flex: none;
		min-height: 2.75rem;
		padding: 0.25rem 0.8rem;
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
	.phases {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: 1.1fr 0.9fr 1.6fr 0.9fr 0.8fr;
		gap: 3px;
	}
	.phases li {
		min-height: 2.75rem;
		align-content: center;
		display: grid;
		gap: 0.25rem;
		justify-items: center;
		padding: 0.3rem 0.15rem;
		background: var(--surface-2);
		font-size: 0.75rem;
		color: var(--muted);
	}
	.phases li:first-child {
		border-radius: var(--radius-md) 0 0 var(--radius-md);
	}
	.phases li:last-child {
		border-radius: 0 var(--radius-md) var(--radius-md) 0;
	}
	.phases li.here {
		color: var(--surface);
		background: var(--accent);
		font-weight: 700;
	}
	.dots {
		display: flex;
		gap: 3px;
	}
	.dot {
		width: 0.38rem;
		height: 0.38rem;
		border-radius: 50%;
		background: currentColor;
		opacity: 0.35;
	}
	.dot.on {
		opacity: 1;
		transform: scale(1.3);
	}
	.pool {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
		font-weight: 700;
		font-size: var(--text-sm);
	}
	.m {
		display: inline-flex;
		align-items: center;
		gap: 0.1rem;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	/* Phone: a shorter bar, so more of the table is on the first screen (the phases are not buttons). */
	@media (max-width: 599px) {
		.turn {
			gap: 0.3rem;
			padding: var(--space-2) var(--space-3);
		}
		.phases li {
			min-height: 2rem;
			gap: 0.15rem;
			padding: 0.2rem 0.15rem;
		}
	}
</style>
