<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import { formatReport } from "../report";
import type { BoardCtx } from "./board.svelte";
import { cardName, seatName, targetKey, targetText } from "./model";
import Refusal from "./Refusal.svelte";

let { ctx, ondecide, onconcede }: { ctx: BoardCtx; ondecide: () => void; onconcede: () => void } = $props();

const view = $derived(ctx.view);
const legal = $derived(ctx.legal);
const b = $derived(ctx.building);
const name = (id: number) => cardName(ctx.byId.get(id)?.card);
/** The window has the only Done button; this brings it into view and moves focus to it. */
function showManual(): void {
  const h = document.getElementById("manual-h");
  h?.scrollIntoView({ block: "start" });
  h?.focus();
}
let copied = $state(false);
/** The "Should be automatic" list as markdown, for FEEDBACK.md. */
async function copyReport(): Promise<void> {
  try {
    await navigator.clipboard.writeText(formatReport(ctx.reports.all()));
    copied = true;
    setTimeout(() => (copied = false), 2000);
  } catch {
    ctx.error = "The browser would not copy the report.";
  }
}
const manualMine = $derived(legal?.decisions.find((d) => d.kind === "manual"));
const myDecisions = $derived(legal?.decisions.filter((d) => d.kind !== "manual") ?? []);

/** Who the game waits on, in words. */
const waitingFor = $derived.by(() => {
  if (!view) return "";
  const seats = new Set<number>();
  for (const d of view.decisions) seats.add(d.seat);
  if (seats.size === 0 && view.turn?.priority !== null && view.turn?.priority !== undefined)
    seats.add(view.turn.priority);
  if (seats.size === 0 && view.setup?.waitingOn != null) seats.add(view.setup.waitingOn);
  const names = [...seats].filter((s) => s !== view.you).map((s) => view.names[s] ?? "");
  return names.length ? `Waiting for ${names.join(" and ")}` : "The game moves on";
});

const attackTargets = (id: number) => legal?.attack?.candidates.find((c) => c.card === id)?.targets ?? [];
const attackLabel = (t: { player: number } | { planeswalker: number }) =>
  "player" in t ? (view ? seatName(view, t.player) : "") : name(t.planeswalker);
const attackValue = (t: { player: number } | { planeswalker: number }) =>
  "player" in t ? `p${t.player}` : `w${t.planeswalker}`;
function setAttackTarget(id: number, value: string): void {
  const t = attackTargets(id).find((x) => attackValue(x) === value);
  if (t) ctx.attackers = { ...ctx.attackers, [id]: t };
}
function setBlock(blocker: number, value: string): void {
  if (value === "") {
    const { [blocker]: _, ...rest } = ctx.blocks;
    ctx.blocks = rest;
  } else ctx.blocks = { ...ctx.blocks, [blocker]: Number(value) };
}
/** Phone: the sheet stays a slim strip so the table stays visible; the lists open on demand. */
let expanded = $state(false);
/** A narrow phone and the half-width tablet bar keep one row of buttons: "Resolve manually" moves into More actions. */
let tight = $state(false);
$effect(() => {
  const q = matchMedia("(max-width: 480px), (min-width: 768px) and (max-width: 1099px)");
  tight = q.matches;
  const on = () => (tight = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
let moreOpen = $state(false);
let moreEl: HTMLDetailsElement | undefined = $state();
/** The open menu floats over the table: a tap elsewhere or Escape closes it. */
$effect(() => {
  if (!moreOpen) return;
  const away = (e: PointerEvent) => {
    if (moreEl && !moreEl.contains(e.target as Node)) moreOpen = false;
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    moreOpen = false;
    moreEl?.querySelector("summary")?.focus();
  };
  document.addEventListener("pointerdown", away);
  document.addEventListener("keydown", esc);
  return () => {
    document.removeEventListener("pointerdown", away);
    document.removeEventListener("keydown", esc);
  };
});
const pickedCount = $derived(Object.values(b?.targets ?? {}).reduce((n, l) => n + l.length, 0));
const attackCount = $derived(Object.keys(ctx.attackers).length);
const blockCount = $derived(Object.keys(ctx.blocks).length);
const passLabel = $derived(
  view?.stack.length ? `Pass: let ${view.stack.at(-1)?.name ?? "it"} resolve` : "Pass priority",
);
</script>

<section class="bar" aria-label="Your actions" data-testid="action-bar">
	{#if ctx.refusal}<div class="err"><Refusal refusal={ctx.refusal} /></div>{/if}

	{#if b}
		<div class="build" data-testid="building">
			<div class="strip">
				<p class="title">{b.kind === "cast" ? "Casting" : "Activating"} <strong>{b.name}</strong></p>
				{#if ctx.specs.length}<p class="cue" data-testid="target-cue">Targets: tap a highlighted card or player on the table ({pickedCount} chosen).</p>{/if}
				{#if b.sources !== null}<p class="cue">Pay: tap your lands and mana rocks ({b.sources.length} chosen).</p>{/if}
			</div>
			<div class="details" class:open={expanded} id="build-details">
				{#if b.cast?.modes}
					{@const m = b.cast.modes}
					<fieldset>
						<legend>Choose {m.min === m.max ? m.min : `${m.min} to ${m.max}`} mode{m.max > 1 ? "s" : ""}</legend>
						{#each m.texts as text, i (i)}
							<label class="opt" class:off={!m.legal.includes(i)}>
								<input type="checkbox" checked={b.modes.includes(i)} disabled={!m.legal.includes(i)} onchange={(e) => {
									const on = e.currentTarget.checked;
									if (ctx.building) ctx.building.modes = on ? [...ctx.building.modes, i].slice(-m.max) : ctx.building.modes.filter((x) => x !== i);
								}} />
								<span>{text}</span>
							</label>
						{/each}
					</fieldset>
				{/if}
				{#if b.cast?.hasX || b.ability?.hasX}
					<label class="x">X <input type="number" min="0" max="99" value={b.x} oninput={(e) => ctx.building && (ctx.building.x = Math.max(0, Math.min(99, Number(e.currentTarget.value) || 0)))} /></label>
				{/if}
				{#each ctx.specs as spec (spec.id)}
					<fieldset>
						<legend>{spec.text} <span class="hint">({b.targets[spec.id]?.length ?? 0} of {spec.max ?? "any"})</span></legend>
						{#if spec.candidates.length === 0}<p class="hint">No legal target.</p>{/if}
						<div class="chips">
							{#each spec.candidates as c (targetKey(c))}
								{@const on = ctx.isPicked(c)}
								<button type="button" class="chip" class:on aria-pressed={on} onclick={() => ctx.pick(c)}>{view ? targetText(view, c, ctx.byId) : ""}</button>
							{/each}
						</div>
					</fieldset>
				{/each}
				{#if b.kind === "cast"}
					<fieldset class="pay">
						<legend>Pay</legend>
						<label class="opt"><input type="radio" name="pay" checked={b.sources === null} onchange={() => ctx.building && (ctx.building.sources = null)} /><span>Auto-pay{b.cast?.preview.length ? `: taps ${b.cast.preview.map(name).join(", ")}` : ""}</span></label>
						<label class="opt"><input type="radio" name="pay" checked={b.sources !== null} onchange={() => ctx.building && (ctx.building.sources = [])} /><span>Choose what to tap{b.sources?.length ? `: ${b.sources.map(name).join(", ")}` : ""}</span></label>
					</fieldset>
				{/if}
			</div>
			<div class="row">
				<Button variant="primary" disabled={!ctx.ready() || ctx.busy} loading={ctx.busy} onclick={() => void ctx.finish()}>{b.kind === "cast" ? "Cast" : "Activate"}</Button>
				<Button variant="ghost" onclick={() => (ctx.building = null)}>Cancel</Button>
				<button type="button" class="toggle" aria-expanded={expanded} aria-controls="build-details" onclick={() => (expanded = !expanded)}>{expanded ? "Fewer options" : "All options"}</button>
			</div>
		</div>
	{:else if legal?.attack}
		<div class="build" data-testid="attacking">
			<div class="strip">
				<p class="title"><strong>Choose attackers</strong></p>
				<p class="cue">Tap your highlighted creatures to attack with them ({attackCount} chosen).</p>
			</div>
			<ul class="list details" class:open={expanded} id="attack-details">
				{#each legal.attack.candidates as c (c.card)}
					{@const on = !!ctx.attackers[c.card]}
					<li>
						<label class="opt"><input type="checkbox" checked={on} onchange={() => ctx.toggleAttacker(c.card)} /><span>{name(c.card)}</span></label>
						{#if on && c.targets.length > 1}
							<select aria-label="Who {name(c.card)} attacks" value={attackValue(ctx.attackers[c.card] ?? c.targets[0] ?? { player: 0 })} onchange={(e) => setAttackTarget(c.card, e.currentTarget.value)}>
								{#each c.targets as t (attackValue(t))}<option value={attackValue(t)}>{attackLabel(t)}</option>{/each}
							</select>
						{:else if on && c.targets[0]}<span class="hint">attacks {attackLabel(c.targets[0])}</span>{/if}
					</li>
				{/each}
			</ul>
			<div class="row">
				<Button variant="primary" disabled={ctx.busy} onclick={() => void ctx.declareAttackers()}>{attackCount ? `Attack with ${attackCount}` : "No attacks"}</Button>
				<button type="button" class="toggle" aria-expanded={expanded} aria-controls="attack-details" onclick={() => (expanded = !expanded)}>{expanded ? "Hide the list" : "Choose from a list"}</button>
			</div>
		</div>
	{:else if legal?.block}
		<div class="build" data-testid="blocking">
			<div class="strip">
				<p class="title"><strong>Choose blockers</strong></p>
				<p class="cue">Tap a highlighted blocker, then the attacker it blocks ({blockCount} chosen).</p>
			</div>
			<ul class="list details" class:open={expanded} id="block-details">
				{#each legal.block.candidates as c (c.card)}
					<li>
						<span>{name(c.card)}</span>
						<select aria-label="What {name(c.card)} blocks" value={ctx.blocks[c.card] !== undefined ? String(ctx.blocks[c.card]) : ""} onchange={(e) => setBlock(c.card, e.currentTarget.value)}>
							<option value="">Doesn't block</option>
							{#each c.attackers as a (a)}<option value={String(a)}>Blocks {name(a)}</option>{/each}
						</select>
					</li>
				{/each}
			</ul>
			<div class="row">
				<Button variant="primary" disabled={ctx.busy} onclick={() => void ctx.declareBlockers()}>{blockCount ? `Block with ${blockCount}` : "No blocks"}</Button>
				<button type="button" class="toggle" aria-expanded={expanded} aria-controls="block-details" onclick={() => (expanded = !expanded)}>{expanded ? "Hide the list" : "Choose from a list"}</button>
			</div>
		</div>
	{:else if manualMine}
		<div class="row pending" data-testid="manual-pending">
			<Chip tone="accent">Resolving by hand</Chip>
			<p class="title"><strong>{manualMine.title}</strong></p>
			<Button onclick={showManual}>Show it</Button>
		</div>
	{:else if myDecisions.length}
		<div class="row" data-testid="decision-pending">
			<Chip tone="warn">Decision pending</Chip>
			<p class="title"><strong>{myDecisions[0]?.title}</strong></p>
			<Button variant="primary" onclick={ondecide}>Decide</Button>
		</div>
	{:else if legal?.pass}
		<div class="row main">
			<Button variant="primary" disabled={ctx.busy} onclick={() => void ctx.send({ type: "passPriority" })}>{passLabel}</Button>
			{#if legal.requestManual && !tight}<Button variant="secondary" disabled={ctx.busy} onclick={() => void ctx.send({ type: "requestManual" })}>Resolve manually</Button>{/if}
		</div>
	{:else}
		<div class="row">
			<p class="wait" data-testid="waiting">{waitingFor}</p>
			{#if legal?.hold}<Button variant="ghost" onclick={() => void ctx.send({ type: "holdPriority" })}>Stop at my next priority</Button>{/if}
		</div>
	{/if}

	{#if legal && !b && (legal.undo.request || legal.concede || ctx.reportCount > 0 || (tight && legal.pass && legal.requestManual))}
		<details class="more" bind:open={moreOpen} bind:this={moreEl}>
			<summary>More actions</summary>
			<div class="more-row">
				{#if tight && legal.pass && legal.requestManual}<Button variant="secondary" disabled={ctx.busy} onclick={() => { moreOpen = false; void ctx.send({ type: "requestManual" }); }}>Resolve manually</Button>{/if}
				{#if legal.undo.request}<Button variant="ghost" onclick={() => { moreOpen = false; void ctx.client.requestUndo(); }}>Ask to undo</Button>{/if}
				{#if ctx.reportCount > 0}<Button variant="ghost" onclick={() => { void copyReport(); }}>{copied ? "Copied" : `Copy report (${ctx.reportCount})`}</Button>{/if}
				{#if legal.concede}<Button variant="ghost" onclick={() => { moreOpen = false; onconcede(); }}>Concede</Button>{/if}
			</div>
		</details>
	{/if}
</section>

<style>
	.bar {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		background: var(--surface);
		border: 1px solid var(--line-strong);
		box-shadow: var(--shadow);
	}
	p {
		margin: 0;
	}
	.err {
		padding: 0.4rem 0.7rem;
		border-left: 3px solid var(--danger);
		color: var(--danger);
		font-size: var(--text-sm);
	}
	.build {
		display: grid;
		gap: var(--space-2);
	}
	.title {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem var(--space-2);
		align-items: baseline;
	}
	.hint {
		font-size: var(--text-xs);
		color: var(--muted);
		font-weight: 400;
	}
	fieldset {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		display: grid;
		gap: 0.35rem;
	}
	legend {
		padding: 0 0.3rem;
		font-size: var(--text-sm);
		font-weight: 600;
	}
	.opt {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		font-size: var(--text-sm);
		min-height: 2rem;
	}
	.opt input {
		margin-top: 0.2rem;
		width: 1.1rem;
		height: 1.1rem;
		accent-color: var(--accent);
	}
	.opt.off {
		opacity: 0.55;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.chip {
		min-height: 2.75rem;
		padding: 0.2rem 0.75rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface-2);
		border: 1px dashed var(--info);
		border-radius: var(--radius-pill);
		cursor: pointer;
	}
	.chip.on {
		border-style: solid;
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 20%, var(--surface-2));
		font-weight: 650;
	}
	.chip:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.x input,
	select {
		min-height: 2.4rem;
		padding: 0.3rem 0.6rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	.x input {
		width: 5rem;
		margin-left: var(--space-2);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	.list li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-sm);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	/* Pass and Resolve manually share a row in the 20rem side column. */
	.row.main :global(.btn) {
		padding: 0 1rem;
	}
	/* On a phone Pass is the main button: it takes the room the others leave. */
	@media (max-width: 767px) {
		.row.main :global(.btn.primary) {
			flex: 1 1 auto;
		}
	}
	.wait {
		color: var(--muted);
		font-size: var(--text-sm);
	}
	.strip {
		display: grid;
		gap: 0.2rem;
	}
	.cue {
		font-size: var(--text-sm);
		color: var(--info);
		font-weight: 600;
	}
	.toggle {
		min-height: 2.75rem;
		margin-left: auto;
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
	.toggle:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.details {
		display: grid;
		gap: var(--space-2);
	}
	@media (max-width: 1099px) {
		.details:not(.open) {
			display: none;
		}
	}
	@media (min-width: 1100px) {
		.toggle {
			display: none;
		}
		/* The window is docked right under the bar, with its own title and Done: the bar keeps only More actions. */
		.pending {
			display: none;
		}
	}
	@media (max-width: 1099px) {
		.bar {
			position: relative;
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
			gap: var(--space-2) var(--space-3);
			padding: var(--space-2) var(--space-3);
		}
		.bar > :not(.more) {
			grid-column: 1;
		}
		.bar > .more {
			grid-column: 2;
			grid-row: 1;
			align-self: start;
		}
		.bar > .build {
			grid-column: 1 / -1;
		}
		.bar > .build ~ .more {
			display: none;
		}
		/* The open menu floats under the bar (over the table): the main button keeps its width. */
		.more[open] > .more-row {
			position: absolute;
			z-index: 5;
			top: calc(100% + 0.4rem);
			right: 0;
			width: max-content;
			max-width: 100%;
			padding: var(--space-2);
			background: var(--surface);
			border: 1px solid var(--line-strong);
			border-radius: var(--radius-lg);
			box-shadow: var(--shadow);
		}
	}
	/* Phone: the bar is a bottom sheet, so the menu opens above it. */
	@media (max-width: 767px) {
		.more[open] > .more-row {
			position: fixed;
			top: auto;
			right: 0.5rem;
			bottom: calc(var(--sheet-h, 8rem) + 0.4rem);
			max-width: calc(100vw - 1rem);
		}
	}
	.more summary {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		padding: 0 0.9rem;
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.more summary:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.more-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding-top: var(--space-2);
	}
</style>
