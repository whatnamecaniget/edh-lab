<script lang="ts">
import Button from "$lib/components/Button.svelte";
import type { BoardCtx } from "./board.svelte";
import DecisionFrame from "./DecisionFrame.svelte";
import { type EffectDecision, type EffectPrompt, type Frame, manaAnswer, type Send } from "./decisions";
import Refusal from "./Refusal.svelte";
import RulesText from "./RulesText.svelte";

/** Choose mana (CR 106.1): tap a symbol once for each mana wanted. */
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
const count = $derived(prompt.count ?? 1);
let picked = $state<string[]>([]);
let busy = $state(false);

async function confirm(): Promise<void> {
  busy = true;
  await send(manaAnswer(picked));
  busy = false;
}
</script>

<DecisionFrame bind:open {...frame} size="sm" testid="effect-decision">
	<div class="mana" data-testid="mana-choice">
		<blockquote class="quote"><RulesText text={quote(prompt.text)} /></blockquote>
		<p class="ask" id="mana-ask">Choose {count} mana. <span class="count" aria-live="polite">{picked.length} of {count} chosen</span></p>
		<div class="syms" role="group" aria-labelledby="mana-ask">
			{#each options as sym (sym)}
				<button type="button" disabled={picked.length >= count} aria-label="Add {sym.replace(/[{}]/g, '')}" onclick={() => (picked = [...picked, sym])}><RulesText text={sym} /></button>
			{/each}
		</div>
		<p class="mine" data-testid="mana-picked">{#if picked.length}<RulesText text={picked.join("")} />{:else}Nothing chosen yet.{/if}</p>
		<Refusal refusal={ctx.refusal} />
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>See the table</Button>
		<Button variant="secondary" disabled={picked.length === 0} onclick={() => (picked = [])}>Clear</Button>
		<Button variant="primary" disabled={picked.length !== count} loading={busy} onclick={() => void confirm()}>Add the mana</Button>
	{/snippet}
</DecisionFrame>

<style>
	.mana {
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
	}
	.ask {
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
	.syms {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.syms button {
		min-width: 3.4rem;
		min-height: 3.4rem;
		font-size: 1.7rem;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.syms button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.syms button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.mine {
		min-height: 2rem;
		font-size: 1.4rem;
		color: var(--muted);
	}
</style>
