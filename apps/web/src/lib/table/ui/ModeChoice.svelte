<script lang="ts">
import Button from "$lib/components/Button.svelte";
import type { BoardCtx } from "./board.svelte";
import DecisionFrame from "./DecisionFrame.svelte";
import {
  type EffectDecision,
  type EffectPrompt,
  type Frame,
  modeAnswer,
  type Send,
  toggleMode,
} from "./decisions";
import Refusal from "./Refusal.svelte";
import RulesText from "./RulesText.svelte";

/** Modes (CR 700.2): every mode's own text with its symbols; one replaces, several are ticked up to the maximum. */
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

const options = $derived(prompt.options ?? []);
const min = $derived(prompt.min ?? 1);
const max = $derived(prompt.max ?? 1);
const single = $derived(max === 1);
let chosen = $state<number[]>([]);
let busy = $state(false);
const ask = $derived(
  min === max ? (max === 1 ? "Choose one mode." : `Choose ${max} modes.`) : `Choose ${min} to ${max} modes.`,
);
const ready = $derived(chosen.length >= min && chosen.length <= max);

async function confirm(): Promise<void> {
  busy = true;
  await send(modeAnswer(chosen));
  busy = false;
}
</script>

<DecisionFrame bind:open {...frame} size="md" testid="effect-decision">
	<div class="modes" data-testid="mode-choice">
		<fieldset>
			<legend id="mode-ask">{ask} <span class="count" aria-live="polite">{chosen.length} chosen</span></legend>
			<ul>
				{#each options as text, i (i)}
					{@const on = chosen.includes(i)}
					{@const locked = !single && !on && chosen.length >= max}
					<li>
						<label class:on class:locked>
							<input type={single ? "radio" : "checkbox"} name="mode" checked={on} disabled={locked} onchange={() => (chosen = toggleMode(chosen, i, max))} />
							<span class="mark" aria-hidden="true"></span>
							<span class="t"><RulesText text={quote(text)} /></span>
						</label>
					</li>
				{/each}
			</ul>
		</fieldset>
		<Refusal refusal={ctx.refusal} />
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>See the table</Button>
		<Button variant="primary" disabled={!ready} loading={busy} onclick={() => void confirm()}>{chosen.length === 0 ? "Choose a mode" : chosen.length === 1 ? "Use this mode" : `Use ${chosen.length} modes`}</Button>
	{/snippet}
</DecisionFrame>

<style>
	.modes {
		display: grid;
		gap: var(--space-3);
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}
	legend {
		padding: 0;
		margin-bottom: var(--space-2);
		font-family: var(--font-display);
		font-size: var(--text-lg);
		font-weight: 600;
	}
	.count {
		font-family: var(--font-body);
		font-size: var(--text-xs);
		font-weight: 500;
		color: var(--muted);
		margin-left: 0.4rem;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-2);
	}
	label {
		position: relative;
		display: flex;
		gap: var(--space-3);
		align-items: flex-start;
		min-height: 3.4rem;
		padding: var(--space-3);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		background: var(--surface-2);
		cursor: pointer;
		line-height: 1.5;
	}
	label:hover:not(.locked) {
		background: var(--surface-3);
	}
	label.on {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 11%, var(--surface-2));
		box-shadow: 0 0 0 1px var(--accent);
	}
	label.locked {
		opacity: 0.5;
		cursor: default;
	}
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: inherit;
	}
	.mark {
		flex: none;
		width: 1.35rem;
		height: 1.35rem;
		margin-top: 0.15rem;
		border: 2px solid var(--line-strong);
		border-radius: 0.35rem;
		background: var(--surface);
	}
	input[type="radio"] ~ .mark {
		border-radius: 50%;
	}
	label.on .mark {
		border-color: var(--accent);
		background: var(--accent);
		box-shadow: inset 0 0 0 3px var(--surface-2);
	}
	input:focus-visible ~ .mark {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.t {
		min-width: 0;
		overflow-wrap: anywhere;
	}
</style>
